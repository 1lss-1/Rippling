import { verificationColumn, type VerifiedRole } from "./verification";
/**
 * 私信数据访问层
 *
 * 底层表：private_message
 *   - 一对一私信：senderId 发送给 receiverId
 *   - isRead：接收方是否已读（用于未读数 / 会话红点）
 *   - isDeleted：举报处罚后的软删除（会话与消息流均不再展示）
 *
 * 隐私约定：
 *   - 只有收发双方能读取对应会话（路由层用当前登录用户校验）
 *   - 会话列表只返回对方的公开资料（用户名 / 徽章 / 头像 / 名字颜色），不含学号
 */

import { generateUUID } from "../utils/uuid";
import { nowISO } from "../utils/time";
import { computeNameColor, loadNameColors } from "../utils/userLevel";
import type { CurrentUser } from "../utils/permission";
import { can } from "../utils/permission";
import { PERM_DELETE_OTHERS_POST, PERM_HANDLE_TICKET } from "../shared/permissions";

// ============================================================
//  返回类型
// ============================================================

/** 私信信息（路由层返回给前端的形状） */
export interface PrivateMessageInfo {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  isRead: boolean;
  createdAt: string;
  readAt: string | null;
}

/** 数据库中的私信记录（含软删除标记，仅供服务端内部 / 举报审核使用） */
export interface PrivateMessageRecord extends PrivateMessageInfo {
  isDeleted: boolean;
}

/** 私信对方（公开资料摘要） */
export interface MessagePeerInfo {
  id: string;
  username: string;
  nameColor: string | null;
  verifiedRole: VerifiedRole;
  badge: string | null;
  avatar: string | null;
}

/** 会话列表项 */
export interface ConversationSummary {
  peer: MessagePeerInfo;
  lastMessage: PrivateMessageInfo;
  unreadCount: number;
  lastMessageAt: string;
}

/** 会话列表响应 */
export interface ConversationListData {
  conversations: ConversationSummary[];
  unreadCount: number;
}

// ============================================================
//  内部行结构
// ============================================================

interface PrivateMessageRow {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  isRead: number;
  isDeleted?: number;
  createdAt: string;
  readAt?: string | null;
}

interface ConversationRow {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  isRead: number;
  createdAt: string;
  peerId: string;
  unreadCount: number;
}

function mapMessage(row: PrivateMessageRow): PrivateMessageInfo {
  return {
    id: row.id,
    senderId: row.senderId,
    receiverId: row.receiverId,
    content: row.content,
    isRead: Boolean(row.isRead),
    createdAt: row.createdAt,
    readAt: row.readAt ?? null,
  };
}

// ============================================================
//  写入函数
// ============================================================

/**
 * 创建一条私信
 *
 * @returns 新私信（isRead = false，readAt = null）
 */
export async function createPrivateMessage(
  db: D1Database,
  senderId: string,
  receiverId: string,
  content: string
): Promise<PrivateMessageInfo | null> {
  const id = generateUUID();
  const now = nowISO();

  const sent = await db
    .prepare(
      `INSERT INTO private_message (id, senderId, receiverId, content, isRead, isDeleted, createdAt, readAt)
       SELECT ?, ?, ?, ?, 0, 0, ?, NULL WHERE NOT EXISTS (
        SELECT 1 FROM ly_dm_rule WHERE (account=? AND peer IN ('',?)) OR (account=? AND peer=?)
       )`
    )
    .bind(id, senderId, receiverId, content, now,receiverId,senderId,senderId,receiverId)
    .run();
  if (!sent.meta.changes) return null;

  return {
    id,
    senderId,
    receiverId,
    content,
    isRead: false,
    createdAt: now,
    readAt: null,
  };
}

/**
 * 将对方发给我的未读私信标记为已读
 *
 * @returns 本次标记的条数
 */
export async function markConversationRead(
  db: D1Database,
  userId: string,
  peerId: string
): Promise<number> {
  const now = nowISO();
  const result = await db
    .prepare(
      `UPDATE private_message
       SET isRead = 1, readAt = ?
       WHERE receiverId = ? AND senderId = ? AND isRead = 0 AND isDeleted = 0`
    )
    .bind(now, userId, peerId)
    .run();

  await db.prepare("UPDATE notification SET isRead=1 WHERE userId=? AND type='message' AND targetId=? AND isRead=0")
    .bind(userId,peerId).run();
  return result.meta.changes ?? 0;
}

/**
 * 软删除私信（举报处罚用）
 *
 * 仅处理工单的管理员（handle_ticket）或拥有删除他人内容权限的管理员可执行；
 * 写入归档操作链（archive_operation）+ 标记 isDeleted，不物理删除证据。
 *
 * @returns false 表示无权限、私信不存在或已被删除
 */
export async function softDeletePrivateMessage(
  db: D1Database,
  id: string,
  user: CurrentUser | null
): Promise<boolean> {
  if (!user) return false;
  if (!can(user, PERM_HANDLE_TICKET) && !can(user, PERM_DELETE_OTHERS_POST)) return false;

  const row = await db
    .prepare("SELECT id, isDeleted FROM private_message WHERE id = ?")
    .bind(id)
    .first<{ id: string; isDeleted: number }>();

  if (!row || row.isDeleted) return false;

  const now = nowISO();

  await db
    .prepare(
      `INSERT INTO archive_operation (id, targetType, targetId, operation, operatedBy, createdAt)
       VALUES (?, 'private_message', ?, 'delete', ?, ?)`
    )
    .bind(generateUUID(), id, user.id, now)
    .run();

  await db
    .prepare("UPDATE private_message SET isDeleted = 1 WHERE id = ?")
    .bind(id)
    .run();

  return true;
}

// ============================================================
//  查询函数
// ============================================================

/**
 * 按 ID 获取私信（含软删除标记）
 *
 * 不做参与者校验，调用方自行判断权限（如举报工单审核）。
 */
export async function getPrivateMessageById(
  db: D1Database,
  id: string
): Promise<PrivateMessageRecord | null> {
  const row = await db
    .prepare(
      `SELECT id, senderId, receiverId, content, isRead, isDeleted, createdAt, readAt
       FROM private_message WHERE id = ?`
    )
    .bind(id)
    .first<PrivateMessageRow>();

  if (!row) return null;

  return {
    ...mapMessage(row),
    isDeleted: Boolean(row.isDeleted),
  };
}

/**
 * 批量解析私信对方（用户）的公开资料
 *
 * 返回 Map<userId, MessagePeerInfo>，缺失的用户不在 Map 中。
 */
export async function getMessagePeers(
  db: D1Database,
  userIds: string[]
): Promise<Map<string, MessagePeerInfo>> {
  const result = new Map<string, MessagePeerInfo>();
  const unique = Array.from(new Set(userIds.filter(Boolean)));
  if (unique.length === 0) return result;

  const placeholders = unique.map(() => "?").join(",");
  const rows = await db
    .prepare(
      `SELECT p.userId, p.username, p.permissions, ${verificationColumn}, p.badge, u.image AS avatar
       FROM user_profile p
       LEFT JOIN user u ON u.id = p.userId
       WHERE p.userId IN (${placeholders})`
    )
    .bind(...unique)
    .all<{
      userId: string;
      username: string;
      permissions: number;
      verifiedRole: VerifiedRole;
      badge: string | null;
      avatar: string | null;
    }>();

  const nameColors = await loadNameColors(db);

  for (const row of rows.results) {
    result.set(row.userId, {
      id: row.userId,
      username: row.username,
      nameColor: computeNameColor(BigInt(row.permissions), nameColors),
      verifiedRole: row.verifiedRole,
      badge: row.badge,
      avatar: row.avatar,
    });
  }

  return result;
}

/** 获取单个私信对方（用户公开资料） */
export async function getMessagePeer(
  db: D1Database,
  userId: string
): Promise<MessagePeerInfo | null> {
  const map = await getMessagePeers(db, [userId]);
  return map.get(userId) ?? null;
}

/**
 * 获取用户的全部会话（按最后一条消息时间倒序）
 *
 * 使用窗口函数一次查出「每个会话的最新一条私信 + 该会话未读数」，
 * 再批量补齐对方资料，避免 N+1 查询。
 */
export async function listConversations(
  db: D1Database,
  userId: string
): Promise<ConversationListData> {
  const rows = await db
    .prepare(
      `SELECT id, senderId, receiverId, content, isRead, createdAt, peerId, unreadCount
       FROM (
         SELECT
           m.id AS id,
           m.senderId AS senderId,
           m.receiverId AS receiverId,
           m.content AS content,
           m.isRead AS isRead,
           m.createdAt AS createdAt,
           CASE WHEN m.senderId = ? THEN m.receiverId ELSE m.senderId END AS peerId,
           ROW_NUMBER() OVER (
             PARTITION BY CASE WHEN m.senderId = ? THEN m.receiverId ELSE m.senderId END
             ORDER BY m.createdAt DESC, m.rowid DESC
           ) AS rn,
           SUM(CASE WHEN m.receiverId = ? AND m.isRead = 0 THEN 1 ELSE 0 END) OVER (
             PARTITION BY CASE WHEN m.senderId = ? THEN m.receiverId ELSE m.senderId END
           ) AS unreadCount
         FROM private_message m
         WHERE m.isDeleted = 0 AND (m.senderId = ? OR m.receiverId = ?)
       )
       WHERE rn = 1
       ORDER BY createdAt DESC`
    )
    .bind(userId, userId, userId, userId, userId, userId)
    .all<ConversationRow>();

  const peers = await getMessagePeers(
    db,
    rows.results.map((row) => row.peerId)
  );

  const conversations: ConversationSummary[] = [];
  let unreadTotal = 0;

  for (const row of rows.results) {
    const peer = peers.get(row.peerId);
    if (!peer) continue;
    const unreadCount = Number(row.unreadCount ?? 0);
    unreadTotal += unreadCount;
    conversations.push({
      peer,
      lastMessage: {
        id: row.id,
        senderId: row.senderId,
        receiverId: row.receiverId,
        content: row.content,
        isRead: Boolean(row.isRead),
        createdAt: row.createdAt,
        readAt: null,
      },
      unreadCount,
      lastMessageAt: row.createdAt,
    });
  }

  return { conversations, unreadCount: unreadTotal };
}

/** 用户收到的未读私信总数 */
export async function countUnreadPrivateMessages(
  db: D1Database,
  userId: string
): Promise<number> {
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS count FROM private_message WHERE receiverId = ? AND isRead = 0 AND isDeleted = 0"
    )
    .bind(userId)
    .first<{ count: number }>();

  return Number(row?.count ?? 0);
}

/**
 * 获取与某位用户的会话消息（按时间正序返回）
 *
 * @param limit  每页条数（取最近 limit 条，返回时按时间正序）
 * @param offset 从最新一条往前跳过的条数（用于加载更早的消息）
 */
export async function listConversationMessages(
  db: D1Database,
  userId: string,
  peerId: string,
  limit: number,
  offset: number
): Promise<PrivateMessageInfo[]> {
  const rows = await db
    .prepare(
      `SELECT id, senderId, receiverId, content, isRead, createdAt, readAt
       FROM (
         SELECT
           id, senderId, receiverId, content, isRead, createdAt, readAt, rowid AS rid
         FROM private_message
         WHERE isDeleted = 0
           AND ((senderId = ? AND receiverId = ?) OR (senderId = ? AND receiverId = ?))
         ORDER BY createdAt DESC, rowid DESC
         LIMIT ? OFFSET ?
       )
       ORDER BY createdAt ASC, rid ASC`
    )
    .bind(userId, peerId, peerId, userId, limit, offset)
    .all<PrivateMessageRow>();

  return rows.results.map(mapMessage);
}

/** 统计与某位用户的有效会话消息总数（判断是否还有更早的消息） */
export async function countConversationMessages(
  db: D1Database,
  userId: string,
  peerId: string
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS count FROM private_message
       WHERE isDeleted = 0
         AND ((senderId = ? AND receiverId = ?) OR (senderId = ? AND receiverId = ?))`
    )
    .bind(userId, peerId, peerId, userId)
    .first<{ count: number }>();

  return Number(row?.count ?? 0);
}
