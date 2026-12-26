/**
 * 通知 API（/api/notification）
 *
 * 保留历史，兼容旧的单条已读接口。
 */

import { apiGet, apiPost, apiDelete } from "./client";
import type { NotificationInfo } from "../types";

/** 未读通知列表 */
export function listNotifications(): Promise<NotificationInfo[]> {
  return apiGet<NotificationInfo[]>("/api/notification/list", {
    silentError: true,
  });
}

/** 未读数量（轮询红点用） */
export function getUnreadCount(): Promise<{ count: number }> {
  return apiGet<{ count: number }>("/api/notification/unread-count", {
    silentError: true,
  });
}

export function markAllNotificationsRead():Promise<void>{
  return apiPost("/api/notification/read-all",{});
}
export function deleteNotification(id: string): Promise<void> {
  return apiDelete<void>("/api/notification", { params: { id } });
}
