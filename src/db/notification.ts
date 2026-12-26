/**
 * 通知数据访问层
 *
 * 通知内容与已读状态分别保存。兼容旧客户端的 DELETE 请求只更新已读标记。
 *
 * 通知类型：
 *   - comment: 评论/回复通知
 *   - follow:  关注通知
 *   - message: 新私信通知
 *   - system:  系统通知
 */

import { generateUUID } from "../utils/uuid";
import { nowISO } from "../utils/time";

// ============================================================
//  返回类型
// ============================================================

/** 通知信息 */
export interface NotificationInfo {
  isRead:boolean;
  id: string;
  type: string;
  targetType: string | null;
  targetId: string | null;
  content: string;
  createdAt: string;
}

/** 创建通知的参数 */
export interface CreateNotificationData {
  userId: string;
  type: "comment" | "follow" | "message" | "system";
  targetType?: string;
  targetId?: string;
  content: string;
}

// ============================================================
//  写入函数
// ============================================================

/**
 * 创建通知
 *
 * @returns 通知 ID
 */
export async function createNotification(
  db: D1Database,
  data: CreateNotificationData
): Promise<string> {
  const id = generateUUID();
  const now = nowISO();

  await db
    .prepare(
      `INSERT INTO notification (id, userId, type, targetType, targetId, content, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      data.userId,
      data.type,
      data.targetType ?? null,
      data.targetId ?? null,
      data.content,
      now
    )
    .run();

  return id;
}

// ============================================================
//  查询函数
// ============================================================

/**
 * 列出全部未读和最近 500 条已读通知
 */
export async function listUserNotifications(
  db: D1Database,
  userId: string
): Promise<NotificationInfo[]> {
  const rows = await db
    .prepare(
      `SELECT id, isRead, type, targetType, targetId, content, createdAt
       FROM notification
       WHERE userId = ?
       AND (isRead=0 OR id IN (SELECT id FROM notification WHERE userId=? AND isRead=1
         ORDER BY createdAt DESC LIMIT 500))
       ORDER BY isRead,createdAt DESC`
    )
    .bind(userId,userId)
    .all<{
      isRead:number;
      id: string;
      type: string;
      targetType: string | null;
      targetId: string | null;
      content: string;
      createdAt: string;
    }>();

  return rows.results.map((r) => ({
    id: r.id,
    isRead: !!r.isRead,
    type: r.type,
    targetType: r.targetType,
    targetId: r.targetId,
    content: r.content,
    createdAt: r.createdAt,
  }));
}

/**
 * 获取用户未读通知数量
 */
export async function getUnreadCount(
  db: D1Database,
  userId: string
): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) as count FROM notification WHERE userId = ? AND isRead=0")
    .bind(userId)
    .first<{ count: number }>();

  return row?.count ?? 0;
}

// ============================================================
//  标记已读
// ============================================================

/**
 * 标记单条通知已读
 *
 * 验证通知属于该 userId，防止越权修改。
 *
 * @returns false 表示通知不存在或不属于该用户
 */
export async function deleteNotification(
  db: D1Database,
  id: string,
  userId: string
): Promise<boolean> {
  const result = await db
    .prepare("UPDATE notification SET isRead=1 WHERE id = ? AND userId = ?")
    .bind(id, userId)
    .run();

  return (result.meta.changes ?? 0) > 0;
}
