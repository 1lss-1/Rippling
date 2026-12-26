<!--
  通知中心（Elk 顶部类型筛选 AppTabs + 无边框紧凑分割行）

  通知保留已读记录。私信按联系人显示最新对话。
-->
<script setup lang="ts">
import { computed, onMounted, shallowRef } from "vue";
import { useRouter } from "vue-router";
import type { RouteLocationRaw } from "vue-router";
import FeedSkeleton from "../components/common/FeedSkeleton.vue";
import EmptyState from "../components/common/EmptyState.vue";
import ErrorState from "../components/common/ErrorState.vue";
import AppTabs, { type TabOption } from "../components/common/AppTabs.vue";
import AppSvgIcon from "../components/layout/AppSvgIcon.vue";
import MessagesView from "./MessagesView.vue";
import NotificationItem from "../components/notification/NotificationItem.vue";
import { useNotificationStore } from "../stores/notification";
import { showToast } from "../utils/toast";
import type { NotificationInfo } from "../types";

type NotificationFilter = "all" | "comment" | "follow" | "message" | "system";

const router = useRouter();
const notification = useNotificationStore();

const loading = shallowRef(true);
const error = shallowRef(false);
const markingAll = shallowRef(false);
const activeFilter = shallowRef<NotificationFilter>("all");
const initial=router.currentRoute.value.query.tab;
if(initial==="message"||initial==="follow"||initial==="comment"||initial==="system")activeFilter.value=initial;

/** 按类型统计计数与前端筛选结果 */
const commentItems = computed(() =>
  notification.notifications.filter((n) => n.type === "comment")
);
const followItems = computed(() =>
  notification.notifications.filter((n) => n.type === "follow")
);
const messageItems = computed(() =>
  notification.notifications.filter((n) => n.type === "message")
);
const systemItems = computed(() =>
  notification.notifications.filter(
    (n) => n.type !== "comment" && n.type !== "follow" && n.type !== "message"
  )
);

const filteredNotifications = computed<NotificationInfo[]>(() => {
  switch (activeFilter.value) {
    case "comment":
      return commentItems.value;
    case "follow":
      return followItems.value;
    case "message":
      return messageItems.value;
    case "system":
      return systemItems.value;
    default:
      return notification.notifications;
  }
});

const filterTabs = computed<TabOption[]>(() => [
  {
    value: "all",
    label: "全部",
    count: notification.unreadCount || undefined,
  },
  {
    value: "comment",
    label: "回复",
    count: commentItems.value.filter(n=>!n.isRead).length || undefined,
  },
  {
    value: "follow",
    label: "关注",
    count: followItems.value.filter(n=>!n.isRead).length || undefined,
  },
  {
    value: "message",
    label: "私信",
    count: messageItems.value.filter(n=>!n.isRead).length || undefined,
  },
  {
    value: "system",
    label: "系统",
    count: systemItems.value.filter(n=>!n.isRead).length || undefined,
  },
]);

const emptyHint = computed(() => {
  switch (activeFilter.value) {
    case "comment":
      return "还没有新回复";
    case "follow":
      return "还没有新的关注者";
    case "message":
      return "还没有新私信";
    case "system":
      return "还没有系统通知";
    default:
      return "暂无通知";
  }
});

function onFilterChange(val: string): void {
  if (val === "comment" || val === "follow" || val === "message" || val === "system") {
    activeFilter.value = val;
  } else {
    activeFilter.value = "all";
  }
  void router.replace({query:{...router.currentRoute.value.query,tab:activeFilter.value==="all"?undefined:activeFilter.value}});
}

/** 拉取未读通知列表 */
async function load(): Promise<void> {
  loading.value = true;
  error.value = false;
  try {
    await notification.loadNotifications();
  } catch {
    error.value = true;
  } finally {
    loading.value = false;
  }
}

/**
 * 解析通知跳转目标
 *
 * comment：按 targetType 跳帖子 / 评论 / 大事记详情；
 * follow：后端 targetId 存的是被关注者（即收件人自己），跳本人主页；
 * message：后端 targetId 存的是发送者，跳到与发送者的私信会话；
 * system：工单消息直达对应反馈记录。
 */
function resolveTarget(item: NotificationInfo): RouteLocationRaw | null {
  if (!item.targetId) return null;
  if (item.targetType === "ticket") {
    return { name: "ticket-detail", params: { id: item.targetId } };
  }
  if (item.type === "comment") {
    switch (item.targetType) {
      case "post":
        return { name: "post-detail", params: { id: item.targetId } };
      case "comment":
        return { name: "comment-detail", params: { id: item.targetId } };
      case "timeline":
        return { name: "timeline-detail", params: { id: item.targetId } };
      default:
        return null;
    }
  }
  if (item.type === "follow") {
    return { name: "user-profile", params: { id: item.targetId } };
  }
  if (item.type === "message") {
    return { name: "message-chat", params: { peerId: item.targetId } };
  }
  return null;
}

/** 点击通知：先跳转再标记已读 */
async function handleOpen(item: NotificationInfo): Promise<void> {
  const target = resolveTarget(item);
  if (target) void router.push(target);
  try {
    await notification.markRead(item.id);
  } catch {
    await notification.refreshUnread();
  }
}

/** 单条标记（不跳转） */
async function handleDelete(item: NotificationInfo): Promise<void> {
  try {
    await notification.markRead(item.id);
  } catch {
    await notification.refreshUnread();
  }
}

/** 全部已读 */
async function handleMarkAll(): Promise<void> {
  if (markingAll.value || notification.notifications.length === 0) return;
  markingAll.value = true;
  try {
    await notification.markAllRead();
    showToast("已全部标记为已读", "success");
  } finally {
    markingAll.value = false;
  }
}

onMounted(() => {
  void load();
});
</script>

<template>
  <div>
    <!-- 顶部前端类型筛选 AppTabs -->
    <AppTabs
      :model-value="activeFilter"
      :items="filterTabs"
      variant="underline"
      stretch
      aria-label="通知类型筛选"
      @update:model-value="onFilterChange"
    />

    <FeedSkeleton v-if="loading" variant="elk" :count="5" />
    <div v-else-if="error" class="px-4 py-6">
      <ErrorState @retry="load" />
    </div>

    <template v-else>
      <!-- 工具条：未读汇总 + 全部已读 -->
      <div
        v-if="notification.notifications.length > 0"
        class="flex items-center justify-between border-b border-subtle bg-canvas-soft px-4 py-2 sm:px-5"
      >
        <span class="text-xs tabular-nums text-ink-muted">
          {{ notification.unreadCount ? notification.unreadCount+" 条未读通知" : "通知均已读" }}
        </span>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-primary hover:bg-accent-soft pressable disabled:opacity-50"
          :disabled="markingAll||!notification.unreadCount"
          @click="handleMarkAll"
        >
          <AppSvgIcon name="check" :size="13" />
          <span>{{ markingAll ? "处理中…" : "全部已读" }}</span>
        </button>
      </div>

      <!-- 通知列表（Elk 紧凑分割行） -->
      <MessagesView v-if="activeFilter==='message'" />
      <ul v-else-if="filteredNotifications.length > 0" role="list" class="pb-6">
        <NotificationItem
          v-for="item in filteredNotifications"
          :key="item.id"
          :notification="item"
          @click="handleOpen(item)"
          @delete="handleDelete(item)"
        />
      </ul>

      <div v-else class="px-4 py-6">
        <EmptyState :text="emptyHint" icon="bell" />
      </div>
    </template>
  </div>
</template>
