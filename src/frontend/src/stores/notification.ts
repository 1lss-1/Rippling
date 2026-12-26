/**
 * 通知状态管理
 *
 * 登录后轮询未读数，进入通知页加载通知历史。
 */

import { defineStore } from "pinia";
import {
  getUnreadCount,
  listNotifications,
  deleteNotification, markAllNotificationsRead,
} from "../api/notification";
import { useAuthStore } from "./auth";
import type { NotificationInfo } from "../types";

/** 未读数轮询间隔（毫秒） */
const POLL_INTERVAL = 60_000;

export const useNotificationStore = defineStore("notification", {
  state: () => ({
    /** 未读数量（红点） */
    unreadCount: 0,
    /** 未读通知列表 */
    notifications: [] as NotificationInfo[],
    /** 轮询定时器 */
    _session: 0,
    _countVersion: 0,
    _listVersion: 0,
    _timer: null as number | null,
  }),

  getters: {
    hasUnread: (state) => state.unreadCount > 0,
  },

  actions: {
    /** 刷新未读数（未登录时静默跳过） */
    async refreshUnread(): Promise<void> {
      const auth = useAuthStore();
      if (!auth.isLoggedIn) {
        this.unreadCount = 0;
        return;
      }
      const version = ++this._countVersion;
      try {
        const { count } = await getUnreadCount();
        if (version === this._countVersion) this.unreadCount = count;
      } catch {
        // 静默失败，等待下次轮询
      }
    },

    /** 拉取未读通知列表 */
    async loadNotifications(): Promise<void> {
      const version = ++this._listVersion;
      const items = await listNotifications();
      if (version !== this._listVersion) return;
      this._countVersion++;
      this.notifications = items;
      this.unreadCount = this.notifications.filter(n=>!n.isRead).length;
    },

    async markRead(id:string) {
      const item=this.notifications.find(n=>n.id===id);
      if(!item||item.isRead)return;
      const session = this._session;
      await deleteNotification(id);
      if (session !== this._session) return;
      this._countVersion++;
      this._listVersion++;
      const updated = this.notifications.find(n => n.id === id);
      if (updated) updated.isRead = true;
      this.unreadCount=this.notifications.filter(n=>!n.isRead).length;
    },

    async markAllRead(){
      const session = this._session;
      await markAllNotificationsRead();
      if (session !== this._session) return;
      this._countVersion++;
      this._listVersion++;
      this.notifications.forEach(n=>n.isRead=true);
      this.unreadCount=0;
    },

    /** 启动未读数轮询（登录后可用） */
    startPolling(): void {
      if (this._timer !== null) return;
      document.addEventListener("visibilitychange",this.resume);
      this.resume();
      this._timer = window.setInterval(() => this.resume(), POLL_INTERVAL);
    },

    /** 停止轮询（登出 / 卸载时调用） */
    resume(){if(!document.hidden && navigator.onLine)void this.refreshUnread()},
    stopPolling(): void {
      this._session++;
      this._listVersion++;
      this._countVersion++;
      this.notifications = [];
      this.unreadCount = 0;
      document.removeEventListener("visibilitychange",this.resume);
      if (this._timer !== null) {
        window.clearInterval(this._timer);
        this._timer = null;
      }
    },
  },
});
