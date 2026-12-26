/**
 * 私信 API 路由
 *
 * 路由表（挂载前缀 /api/private-message）：
 *   POST /                 发送私信（需要 send_private_message 权限）
 *   GET  /conversations    我的会话列表（含未读数）
 *   GET  /conversation     与某位用户的私信记录（进入即标记对方消息已读）
 *   GET  /unread-count     我的未读私信总数
 *
 * 设计说明：
 *   - 发送私信需要 PERM_SEND_PRIVATE_MESSAGE（第 38 位）权限；权限被收回后
 *     仍可查看自己已有的私信记录，但无法继续发送。
 *   - 仅收发双方可以读取对应会话；其他用户一律 404（不暴露私信是否存在）。
 *   - 学号永不返回；对方资料只给出用户名 / 徽章 / 头像 / 动态名字颜色。
 *   - 新私信会给接收方生成一条 type = "message" 的通知（不包含私信正文）。
 */

import { Hono } from "hono";
import type { CloudflareEnv } from "../auth";
import type { AppContextVars } from "../middleware/auth";
import { requirePermission } from "../middleware/permission";
import { PERM_SEND_PRIVATE_MESSAGE } from "../shared/permissions";
import {
  createPrivateMessage,
  listConversations,
  listConversationMessages,
  countConversationMessages,
  markConversationRead,
  countUnreadPrivateMessages,
  getMessagePeer,
  createNotification,
} from "../db";
import { checkRateLimit } from "../utils/rate-limit";
import {
  UNAUTHORIZED,
  NOT_FOUND,
  VALIDATION_ERROR,
  RATE_LIMITED,
} from "../utils/errors";

// ============================================================
//  类型与常量
// ============================================================

type E = { Bindings: CloudflareEnv; Variables: AppContextVars };

/** 私信内容最大长度 */
const CONTENT_MAX = 1000;

/** 发送频率限制：每用户每 60 秒最多 30 条 */
const SEND_RATE_LIMIT_WINDOW_SEC = 60;
const SEND_RATE_LIMIT_MAX = 30;

/** 除 \t（0x09）与 \n（0x0A）外的控制字符 */
const ILLEGAL_CONTROL_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;

// ============================================================
//  辅助函数
// ============================================================

function jsonError(
  c: any,
  err: { statusCode: number; code: string; message: string },
  message?: string
) {
  return c.json(
    { success: false, error: { code: err.code, message: message ?? err.message } },
    err.statusCode as any
  );
}

function badRequest(c: any, message: string) {
  return jsonError(c, VALIDATION_ERROR, message);
}

/** 解析分页参数（limit 1-100 默认 50；offset >= 0） */
function parsePagination(limitRaw: string | undefined, offsetRaw: string | undefined): {
  limit: number;
  offset: number;
} {
  const rawLimit = parseInt(limitRaw ?? "", 10);
  const rawOffset = parseInt(offsetRaw ?? "", 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50;
  const offset = Number.isFinite(rawOffset) ? Math.max(rawOffset, 0) : 0;
  return { limit, offset };
}

// ============================================================
//  路由实例
// ============================================================

const privateMessageRoutes = new Hono<E>();

// ------------------------------------------------------------
//  POST /  — 发送私信（需要「发送私信」权限）
// ------------------------------------------------------------

privateMessageRoutes.post(
  "/",
  requirePermission(PERM_SEND_PRIVATE_MESSAGE),
  async (c) => {
    const user = c.get("user")!;

    let body: Record<string, unknown>;
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return badRequest(c, "请求体格式错误");
    }

    const receiverId = typeof body.receiverId === "string" ? body.receiverId.trim() : "";
    const rawContent = typeof body.content === "string" ? body.content : "";
    // 统一换行并去掉首尾空白（保留正文内部的换行）
    const content = rawContent.replace(/\r\n?/g, "\n").trim();

    if (!receiverId) return badRequest(c, "缺少 receiverId");
    if (receiverId === user.id) return badRequest(c, "不能给自己发送私信");
    if (!content) return badRequest(c, "私信内容不能为空");
    if (content.length > CONTENT_MAX) {
      return badRequest(c, `私信内容最多 ${CONTENT_MAX} 字`);
    }
    if (ILLEGAL_CONTROL_CHARS.test(content)) {
      return badRequest(c, "私信内容包含非法控制字符");
    }

    // 接收方必须存在且未注销
    const receiver = await c.env.DB
      .prepare("SELECT userId, username, COALESCE(isDeactivated, 0) AS isDeactivated FROM user_profile WHERE userId = ?")
      .bind(receiverId)
      .first<{ userId: string; username: string; isDeactivated: number }>();

    if (!receiver || receiver.isDeactivated) {
      return jsonError(c, NOT_FOUND, "用户不存在");
    }

    // 防刷：每用户 60 秒最多 30 条
    const rate = checkRateLimit(
      user.id,
      "private_message_send",
      SEND_RATE_LIMIT_WINDOW_SEC,
      SEND_RATE_LIMIT_MAX
    );
    if (rate.limited) {
      return jsonError(c, RATE_LIMITED, "发送太频繁，请稍后再试");
    }

    const message = await createPrivateMessage(c.env.DB, user.id, receiverId, content);

    if (!message) return badRequest(c, "当前无法发送私信");
    // 通知接收方（通知失败不影响私信已发送的事实）
    try {
      const sender = await c.env.DB
        .prepare("SELECT username FROM user_profile WHERE userId = ?")
        .bind(user.id)
        .first<{ username: string }>();
      const senderName = sender?.username ?? "用户";
      await createNotification(c.env.DB, {
        userId: receiverId,
        type: "message",
        targetType: "user",
        // 点击通知时跳到与发送方的会话：/messages/:senderId
        targetId: user.id,
        content: `${senderName} 给你发来一条私信`,
      });
    } catch (err) {
      console.error("[PrivateMessage] 创建私信通知失败:", err);
    }

    return c.json({ success: true, data: { message } });
  }
);

// ------------------------------------------------------------
//  GET /conversations  — 我的会话列表
// ------------------------------------------------------------

privateMessageRoutes.get("/conversations", async (c) => {
  const user = c.get("user");
  if (!user) return jsonError(c, UNAUTHORIZED);

  const data = await listConversations(c.env.DB, user.id);
  return c.json({ success: true, data });
});

// ------------------------------------------------------------
//  GET /unread-count  — 我的未读私信总数
// ------------------------------------------------------------

privateMessageRoutes.get("/unread-count", async (c) => {
  const user = c.get("user");
  if (!user) return jsonError(c, UNAUTHORIZED);

  const count = await countUnreadPrivateMessages(c.env.DB, user.id);
  return c.json({ success: true, data: { count } });
});

// ------------------------------------------------------------
//  GET /conversation  — 与某位用户的私信记录
// ------------------------------------------------------------

privateMessageRoutes.get("/conversation", async (c) => {
  const user = c.get("user");
  if (!user) return jsonError(c, UNAUTHORIZED);

  const peerId = (c.req.query("peerId") ?? "").trim();
  if (!peerId) return badRequest(c, "缺少 peerId 参数");
  if (peerId === user.id) return badRequest(c, "不能与自己的账号私信");

  const peer = await getMessagePeer(c.env.DB, peerId);
  if (!peer) return jsonError(c, NOT_FOUND, "用户不存在");

  const { limit, offset } = parsePagination(c.req.query("limit"), c.req.query("offset"));

  // 翻阅历史不应把此时刚收到的新消息也标为已读。
  if (offset === 0) await markConversationRead(c.env.DB, user.id, peerId);

  // 轮询只需要知道能否翻页，旧客户端仍返回准确的总数。
  if (c.req.query("compact") === "1") {
    const rows = await listConversationMessages(c.env.DB, user.id, peerId, limit + 1, offset);
    return c.json({ success: true, data: {
      peer, messages: rows.slice(-limit), hasMore: rows.length > limit,
    } });
  }

  const [messages, total] = await Promise.all([
    listConversationMessages(c.env.DB, user.id, peerId, limit, offset),
    countConversationMessages(c.env.DB, user.id, peerId),
  ]);

  return c.json({
    success: true,
    data: {
      peer,
      messages,
      total,
      hasMore: offset + messages.length < total,
    },
  });
});

export default privateMessageRoutes;
