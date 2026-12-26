<!--
  私信对话页（/messages/:peerId — Elk 轻盈对话流）

  - 顶部对方资料条（可点进主页）
  - 消息气泡：我的靠右主色，对方靠左浅底描边；每条都带时间与「举报」入口
  - 底部输入框：Enter 发送 / Shift+Enter 换行；需要 send_private_message 权限
  - 打开对话即把对方发给我的未读消息标为已读；15 秒静默轮询新消息
-->
<script setup lang="ts">
import {reading} from '../stores/reading'
import VerifiedMark from "../components/user/VerifiedMark.vue";
import PrivacyToggle from "../components/PrivacyToggle.vue";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import FeedSkeleton from "../components/common/FeedSkeleton.vue";
import ErrorState from "../components/common/ErrorState.vue";
import AppSvgIcon from "../components/layout/AppSvgIcon.vue";
import UserAvatar from "../components/user/UserAvatar.vue";
import { getConversation, sendPrivateMessage } from "../api/privateMessage";
import { ApiError } from "../api/client";
import { useAuthStore } from "../stores/auth";
import { getMyPermissions } from "../utils/myPermissions";
import { hasPermission, PERM_SEND_PRIVATE_MESSAGE } from "../utils/permission";
import { formatDateTime } from "../utils/format";
import { showToast } from "../utils/toast";
import type { MessagePeer, PrivateMessageInfo } from "../types";

/** 每页拉取的私信条数 */
const PAGE_SIZE = 50;
/** 私信内容最大长度（与后端一致） */
const CONTENT_MAX = 1000;
/** 静默刷新新消息的间隔 */
const POLL_INTERVAL = 15_000;

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const peerId = computed(() => (route.params.peerId as string) ?? "");

const loading = shallowRef(true);
const error = shallowRef(false);
const peer = ref<MessagePeer | null>(null);
const messages = ref<PrivateMessageInfo[]>([]);
const hasMore = shallowRef(false);
const loadingOlder = shallowRef(false);
const draft = shallowRef("");
const sending = shallowRef(false);
/** 当前用户是否拥有「发送私信」权限 */
const blocked=ref(false);
const canSend = shallowRef(false);
const messageEndEl = ref<HTMLElement | null>(null);

let pollTimer: number | null = null;

function isMine(message: PrivateMessageInfo): boolean {
  return message.senderId === auth.userId;
}

/** 滚到底部（新消息 / 进入会话时） */
async function scrollToLatest(smooth = false): Promise<void> {
  await nextTick();
  messageEndEl.value?.scrollIntoView({
    block: "end",
    behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto",
  });
}

/** 加载会话（首次进入 / 切换对方 / 重试） */
let generation=0;
let refreshing = false;
async function load(): Promise<void> {
  const current=++generation;
  refreshing = false;
  sending.value = false;
  loadingOlder.value = false;
  blocked.value=false;
  loading.value = true;
  error.value = false;
  peer.value = null;
  messages.value = [];
  hasMore.value = false;
  try {
    const [thread, mask] = await Promise.all([
      getConversation(peerId.value, PAGE_SIZE, 0),
      getMyPermissions(),
    ]);
    if(current!==generation)return;
    peer.value = thread.peer;
    messages.value = thread.messages;
    hasMore.value = thread.hasMore;
    canSend.value = hasPermission(mask, PERM_SEND_PRIVATE_MESSAGE);
    loading.value = false;
    await scrollToLatest();
  } catch {
    if(current===generation)error.value = true;
  } finally {
    if(current===generation)loading.value = false;
  }
}

/** 加载更早（更旧）的消息，拼接到列表顶部 */
async function loadOlder(): Promise<void> {
  if (loadingOlder.value || !hasMore.value) return;
  loadingOlder.value = true;
  const current=generation;
  try {
    const thread = await getConversation(peerId.value, PAGE_SIZE, messages.value.length);
    if(current!==generation)return;
    const known = new Set(messages.value.map((m) => m.id));
    const older = thread.messages.filter((m) => !known.has(m.id));
    messages.value = older.concat(messages.value);
    hasMore.value = thread.hasMore;
  } catch {
    // client.ts 已自动 Toast
  } finally {
    if (current === generation) loadingOlder.value = false;
  }
}

/** 静默刷新最新消息（轮询 / 页面回到前台） */
async function refreshSilently(): Promise<void> {
  if (refreshing || !navigator.onLine || loading.value || error.value || typeof document === "undefined" || document.hidden) return;
  const currentPeerId = peerId.value;
  if (!currentPeerId) return;
  const current = generation;
  refreshing = true;
  try {
    const thread = await getConversation(currentPeerId, PAGE_SIZE, 0);
    if (current !== generation || currentPeerId !== peerId.value) return;

    const known = new Set(messages.value.map((m) => m.id));
    const fresh = thread.messages.filter((m) => !known.has(m.id));
    if (fresh.length === 0) return;

    const nearEnd = (messageEndEl.value?.getBoundingClientRect().bottom ?? 0) <= window.innerHeight + 64;
    const merged = messages.value.concat(fresh);
    merged.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    messages.value = merged;
    if (messages.value.length <= PAGE_SIZE) {
      hasMore.value = thread.hasMore;
    }
    if (nearEnd) await scrollToLatest(true);
  } catch {
    // 静默失败：等待下一次轮询
  } finally {
    if (current === generation) refreshing = false;
  }
}

/** 发送私信 */
async function handleSend(): Promise<void> {
  if (sending.value) return;

  const content = draft.value.replace(/\r\n?/g, "\n").trim();
  if (!content) return;

  if (content.length > CONTENT_MAX) {
    showToast(`私信内容最多 ${CONTENT_MAX} 字`, "error");
    return;
  }
  if (!canSend.value) {
    showToast("你没有发送私信的权限", "error");
    return;
  }

  const current = generation;
  const submitted = draft.value;
  sending.value = true;
  try {
    const recipient=peerId.value;
    const { message } = await sendPrivateMessage(recipient, content);
    if(current !== generation || recipient!==peerId.value)return;
    if (!messages.value.some((m) => m.id === message.id)) {
      messages.value.push(message);
    }
    if (draft.value === submitted) draft.value = "";
    await scrollToLatest(true);
  } catch (err) {
    if (current === generation && err instanceof ApiError && err.status === 403) {
      canSend.value = false;
    }
    // 其他错误 client.ts 已自动 Toast
  } finally {
    if (current === generation) sending.value = false;
  }
}

/** Enter 发送，Shift+Enter 换行（输入法组字期间不拦截） */
function onKeydown(event: KeyboardEvent): void {
  if (reading.enterSend && event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    void handleSend();
  }
}

/** 举报私信：跳转工单创建页并预填目标（未登录由路由守卫带回登录页） */
function reportMessage(messageId: string): void {
  void router.push({
    path: "/ticket/create",
    query: { type: "report", targetType: "private_message", targetId: messageId },
  });
}

function startPolling(): void {
  stopPolling();
  pollTimer = window.setInterval(() => {
    void refreshSilently();
  }, POLL_INTERVAL);
}

function stopPolling(): void {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

function onVisibilityChange(): void {
  if (!document.hidden) void refreshSilently();
}

watch(
  () => peerId.value,
  (next, prev) => {
    if (next && next !== prev) {
      draft.value = "";
      void load();
    }
  }
);

onMounted(() => {
  void load();
  window.addEventListener("online", onVisibilityChange);
  startPolling();
  document.addEventListener("visibilitychange", onVisibilityChange);
});

onBeforeUnmount(() => {
  generation++;
  window.removeEventListener("online", onVisibilityChange);
  stopPolling();
  document.removeEventListener("visibilitychange", onVisibilityChange);
});
</script>

<template>
  <div class="flex min-h-[calc(100dvh-52px)] flex-col">
    <FeedSkeleton v-if="loading" variant="elk" :count="4" />
    <div v-else-if="error" class="px-4 py-6">
      <ErrorState message="会话不存在或加载失败" @retry="load" />
    </div>

    <template v-else-if="peer">
      <!-- 对方资料条 -->
      <header
        class="sticky top-[52px] z-20 flex items-center gap-3 border-b border-subtle px-4 py-2.5 backdrop-blur-md sm:px-5"
        style="background-color: color-mix(in srgb, var(--bg-canvas) 88%, transparent)"
      >
        <RouterLink :to="{name:'messages'}" class="flex shrink-0 items-center gap-1 border-r border-subtle pr-3 py-2 text-xs font-semibold text-primary">
          <AppSvgIcon name="back" :size="15"/>全部私信
        </RouterLink>
        <RouterLink
          :to="{ name: 'user-profile', params: { id: peer.id } }"
          class="flex min-w-0 flex-1 items-center gap-2.5 hover:opacity-90"
        >
          <UserAvatar
            :src="peer.avatar"
            :name="peer.username"
            :name-color="peer.nameColor"
            size="lg"
          />
          <span class="min-w-0">
            <span class="flex items-center gap-1.5">
              <span
                class="truncate text-[15px] font-semibold leading-5 text-ink"
                :style="peer.nameColor ? { color: peer.nameColor } : undefined"
              >
                {{ peer.username }}
              </span>
              <VerifiedMark :role="peer.verifiedRole" />
              <span v-if="peer.badge" class="tag-pill">{{ peer.badge }}</span>
            </span>
            <span class="mt-0.5 block text-[11px] text-ink-muted">查看主页</span>
          </span>
        </RouterLink>
        <PrivacyToggle :key="peerId" :peer="peerId" @change="blocked=$event" />
      </header>

      <!-- 消息流 -->
      <section class="flex-1 px-4 py-4 sm:px-5" aria-label="私信记录" aria-live="polite">
        <div v-if="hasMore" class="mb-4 text-center">
          <button
            type="button"
            class="btn-secondary !py-1.5 text-xs"
            :disabled="loadingOlder"
            @click="loadOlder"
          >
            {{ loadingOlder ? "加载中…" : "加载更早的消息" }}
          </button>
        </div>

        <p v-if="messages.length === 0" class="py-10 text-center text-sm text-ink-muted">
          还没有消息，发条私信打个招呼吧。
        </p>

        <div v-else class="space-y-3">
          <div
            v-for="message in messages"
            :key="message.id"
            class="flex flex-col"
            :class="isMine(message) ? 'items-end' : 'items-start'"
          >
            <div
              class="max-w-[85%] whitespace-pre-wrap break-words rounded-xl px-3.5 py-2 text-[14.5px] leading-relaxed"
              :class="
                isMine(message)
                  ? 'bg-primary text-white'
                  : 'border border-subtle bg-surface text-ink'
              "
            >{{ message.content }}</div>
            <div class="mt-1 flex items-center gap-1.5 text-[11px] text-ink-muted">
              <time :datetime="message.createdAt" class="tabular-nums">
                {{ formatDateTime(message.createdAt) }}
              </time>
              <span v-if="!isMine(message)" aria-hidden="true">·</span>
              <button v-if="!isMine(message)"
                type="button"
                class="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] text-ink-muted hover:bg-hover hover:text-danger pressable"
                :aria-label="`举报这条私信`"
                title="举报这条私信"
                @click="reportMessage(message.id)"
              >
                <AppSvgIcon name="flag" :size="11" />
                <span>举报</span>
              </button>
            </div>
          </div>
        </div>

        <div ref="messageEndEl" class="scroll-mb-32" aria-hidden="true" />
      </section>

      <!-- 输入区（有发送私信权限） -->
      <form
        v-if="canSend && !blocked"
        class="sticky bottom-0 z-10 border-t border-subtle px-4 py-3 backdrop-blur-md sm:px-5"
        style="background-color: color-mix(in srgb, var(--bg-canvas) 92%, transparent)"
        @submit.prevent="handleSend"
      >
        <div class="flex items-end gap-2">
          <label for="private-message-input" class="sr-only">私信内容</label>
          <textarea
            id="private-message-input"
            v-model="draft"
            rows="2"
            name="content"
            :maxlength="CONTENT_MAX"
            class="input-base min-w-0 max-h-36 min-h-[52px] flex-1 resize-none leading-relaxed"
            placeholder="写一条私信…"
            @keydown="onKeydown"
          />
          <button
            type="submit"
            class="btn-primary h-11 shrink-0 !rounded-full !px-4 disabled:opacity-50"
            :disabled="sending || !draft.trim()"
          >
            <AppSvgIcon name="send" :size="15" />
            <span>{{ sending ? "发送中…" : "发送" }}</span>
          </button>
        </div>
        <div class="mt-1.5 flex items-center justify-between text-[11px] text-ink-muted">
          <span>{{reading.enterSend?'Enter 发送，Shift+Enter 换行':'Enter 换行，点击按钮发送'}}</span>
          <span class="tabular-nums">{{ draft.length }}/{{ CONTENT_MAX }}</span>
        </div>
      </form>

      <!-- 无发送权限提示（仍可查看记录） -->
      <div
        v-else
        class="sticky bottom-0 z-10 border-t border-subtle bg-canvas px-4 py-3.5 text-center text-xs leading-relaxed text-ink-secondary sm:px-5"
        role="status"
      >
        <AppSvgIcon name="lock" :size="13" class="mr-1 inline-block align-[-2px]" />
        {{blocked?'已屏蔽对方，历史消息仍可举报。':'你当前没有发送私信权限。'}}
        <RouterLink
          :to="{
            path: '/ticket/create',
            query: { type: 'permission_request', permission: 'send_private_message' },
          }"
          class="ml-1 font-medium text-primary hover:underline underline-offset-4"
        >
          申请权限
        </RouterLink>
      </div>
    </template>
  </div>
</template>
