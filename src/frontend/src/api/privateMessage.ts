/**
 * 私信 API（/api/private-message）
 *
 * 发送私信需要 send_private_message 权限；
 * 会话列表 / 私信记录 / 未读数仅需登录。
 */

import { apiGet, apiPost } from "./client";
import type { ConversationListData, PrivateMessageInfo, PrivateMessageThread } from "../types";

/** 发送私信（成功返回新私信） */
export function sendPrivateMessage(
  receiverId: string,
  content: string
): Promise<{ message: PrivateMessageInfo }> {
  return apiPost<{ message: PrivateMessageInfo }>("/api/private-message", {
    receiverId,
    content,
  });
}

/** 我的会话列表（含未读数） */
export function getConversations(): Promise<ConversationListData> {
  return apiGet<ConversationListData>("/api/private-message/conversations");
}

/**
 * 与某位用户的私信记录（进入即把对方发来的未读消息标记为已读）
 *
 * @param limit  每页条数（默认 50）
 * @param offset 从最新一条往前跳过的条数（加载更早的消息）
 */
export function getConversation(
  peerId: string,
  limit = 50,
  offset = 0
): Promise<Omit<PrivateMessageThread, "total">> {
  return apiGet<Omit<PrivateMessageThread, "total">>("/api/private-message/conversation", {
    params: { peerId, limit, offset, compact: 1 },
    silentError: offset === 0,
  });
}

/** 我的未读私信总数 */
export function getUnreadPrivateMessageCount(): Promise<{ count: number }> {
  return apiGet<{ count: number }>("/api/private-message/unread-count", {
    silentError: true,
  });
}
