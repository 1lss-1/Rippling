<!--
  私信列表页（/messages — Elk 无边框紧凑列表）

  - 展示与每位用户的会话：头像 + 用户名 + 最后一条消息摘要 + 未读角标
  - 没有「发送私信」权限时展示提示（仍可查看已收到的私信）
  - 点击会话进入 /messages/:peerId 对话页
-->
<script setup lang="ts">
import VerifiedMark from "../components/user/VerifiedMark.vue";
import PrivacyToggle from "../components/PrivacyToggle.vue";
import { onMounted, ref, shallowRef } from "vue";
import FeedSkeleton from "../components/common/FeedSkeleton.vue";
import EmptyState from "../components/common/EmptyState.vue";
import ErrorState from "../components/common/ErrorState.vue";
import AppSvgIcon from "../components/layout/AppSvgIcon.vue";
import UserAvatar from "../components/user/UserAvatar.vue";
import { getConversations } from "../api/privateMessage";
import { useAuthStore } from "../stores/auth";
import { getMyPermissions } from "../utils/myPermissions";
import { hasPermission, PERM_SEND_PRIVATE_MESSAGE } from "../utils/permission";
import { formatRelativeTime, truncateText } from "../utils/format";
import type { ConversationSummary } from "../types";

const auth = useAuthStore();

const loading = shallowRef(true);
const error = shallowRef(false);
const conversations = ref<ConversationSummary[]>([]);
const unreadTotal = shallowRef(0);
/** 当前用户是否拥有「发送私信」权限 */
const canSend = shallowRef(true);

/** 最后一条消息的单行摘要（去掉换行、截断） */
function previewOf(conversation: ConversationSummary): string {
  const oneLine = conversation.lastMessage.content.replace(/\s+/g, " ").trim();
  return truncateText(oneLine, 60);
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = false;
  try {
    const [data, mask] = await Promise.all([getConversations(), getMyPermissions()]);
    conversations.value = data.conversations.sort((a,b)=>Number(!!b.unreadCount)-Number(!!a.unreadCount)
      || Date.parse(b.lastMessageAt)-Date.parse(a.lastMessageAt));
    unreadTotal.value = data.unreadCount;
    canSend.value = hasPermission(mask, PERM_SEND_PRIVATE_MESSAGE);
  } catch {
    error.value = true;
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void load();
});
</script>

<template>
  <div class="pb-4">
    <div class="flex items-center justify-between gap-2 px-4 py-2">
      <span class="text-xs text-ink-muted">拒收后仍可查看与举报历史消息</span><PrivacyToggle />
    </div>
    <!-- 顶部汇总 -->
    <div
      v-if="!loading && !error"
      class="flex items-center justify-between gap-3 border-b border-subtle bg-canvas-soft px-4 py-2.5 sm:px-5"
    >
      <p class="text-xs text-ink-muted">
        <template v-if="unreadTotal > 0">
          共
          <span class="font-semibold tabular-nums text-accent-warm">{{ unreadTotal }}</span>
          条未读私信
        </template>
        <template v-else>私信内容仅对话双方可见</template>
      </p>
      <span v-if="conversations.length > 0" class="text-xs tabular-nums text-ink-muted">
        {{ conversations.length }} 个会话
      </span>
    </div>

    <!-- 无发送权限提示 -->
    <div
      v-if="!loading && !error && !canSend"
      class="mx-4 mt-4 flex items-start gap-3 rounded-xl bg-accent-soft p-3.5 sm:mx-5"
      role="status"
    >
      <AppSvgIcon name="lock" :size="17" class="mt-0.5 shrink-0 text-primary" />
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium text-ink">你当前没有「发送私信」权限</p>
        <p class="mt-1 text-xs leading-relaxed text-ink-secondary">
          仍可查看已收到的私信；如需发送，可向管理员申请该权限。
        </p>
        <RouterLink
          :to="{
            path: '/ticket/create',
            query: { type: 'permission_request', permission: 'send_private_message' },
          }"
          class="mt-2 inline-flex text-xs font-medium text-primary hover:underline underline-offset-4"
        >
          申请发送私信权限
        </RouterLink>
      </div>
    </div>

    <FeedSkeleton v-if="loading" variant="elk" :count="5" />
    <div v-else-if="error" class="px-4 py-6">
      <ErrorState @retry="load" />
    </div>

    <template v-else-if="conversations.length > 0">
      <ul role="list" class="divide-y divide-[var(--border-subtle)]">
        <li v-for="conversation in conversations" :key="conversation.peer.id">
          <RouterLink
            :to="{ name: 'message-chat', params: { peerId: conversation.peer.id } }"
            class="flex items-center gap-3 px-4 py-3.5 hover:bg-hover pressable sm:px-5"
          >
            <UserAvatar
              :src="conversation.peer.avatar"
              :name="conversation.peer.username"
              :name-color="conversation.peer.nameColor"
              size="lg"
            />

            <span class="min-w-0 flex-1">
              <span class="flex items-center gap-2">
                <span
                  class="truncate text-[15px] font-medium leading-6"
                  :class="conversation.unreadCount > 0 ? 'text-ink' : 'text-ink-secondary'"
                  :style="conversation.peer.nameColor ? { color: conversation.peer.nameColor } : undefined"
                >
                  {{ conversation.peer.username }}
                </span>
                <VerifiedMark :role="conversation.peer.verifiedRole" />
                <span v-if="conversation.peer.badge" class="tag-pill">
                  {{ conversation.peer.badge }}
                </span>
                <time
                  :datetime="conversation.lastMessageAt"
                  class="ml-auto shrink-0 text-xs tabular-nums text-ink-muted"
                >
                  {{ formatRelativeTime(conversation.lastMessageAt) }}
                </time>
              </span>

              <span class="mt-1 flex items-center gap-2">
                <span
                  class="min-w-0 flex-1 truncate text-sm leading-5"
                  :class="conversation.unreadCount > 0 ? 'font-medium text-ink' : 'text-ink-secondary'"
                >
                  <template v-if="conversation.lastMessage.senderId === auth.userId">我：</template>
                  {{ previewOf(conversation) }}
                </span>
                <span
                  v-if="conversation.unreadCount > 0"
                  class="min-w-[18px] shrink-0 rounded-full bg-accent-warm px-1.5 py-0.5 text-center text-[11px] font-semibold leading-4 text-white tabular-nums"
                  :aria-label="`${conversation.unreadCount} 条未读`"
                >
                  {{ conversation.unreadCount > 99 ? "99+" : conversation.unreadCount }}
                </span>
              </span>
            </span>
          </RouterLink>
        </li>
      </ul>
    </template>

    <div v-else class="px-4 py-6">
      <EmptyState
        text="还没有私信"
        description="到感兴趣的用户主页点击「发私信」，开启一段对话吧。"
        icon="message"
      />
    </div>
  </div>
</template>
