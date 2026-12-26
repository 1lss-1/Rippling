<!--
  评论项组件（Elk 扁平时间轴 / 最多 2 层视觉轻量缩进）

  - 保持逻辑上最多 3 层嵌套与子回复懒加载不变
  - 删除确认改用全局 ConfirmDialog（reka-ui AlertDialog），替代原生 window.confirm
-->
<script setup lang="ts">
import VerifiedMark from "../user/VerifiedMark.vue";
import { computed, ref, shallowRef, watch } from "vue";
import { useRouter } from "vue-router";
import AppSvgIcon from "../layout/AppSvgIcon.vue";
import MarkdownRenderer from "../markdown/MarkdownRenderer.vue";
import UserAvatar from "../user/UserAvatar.vue";
import { formatRelativeTime, formatNumber } from "../../utils/format";
import { getComments, deletePost } from "../../api/post";
import { toggleLike } from "../../api/like";
import { showToast } from "../../utils/toast";
import { confirmAction } from "../../composables/useConfirm";
import { useAuthStore } from "../../stores/auth";
import type { PostInfo } from "../../types";

const props = withDefaults(
  defineProps<{
    /** 评论数据（后端已附加 author / likeCount / liked） */
    comment: PostInfo;
    /** 当前嵌套深度（1 起，逻辑 3 为上限；视觉缩进最多 2 层） */
    depth?: number;
    refresh?: { parent: string };
  }>(),
  { depth: 1 }
);

const emit = defineEmits<{
  reply: [comment: PostInfo];
  deleted: [id: string];
}>();

const router = useRouter();
const auth = useAuthStore();

const liked = shallowRef(props.comment.liked ?? false);
const likeCount = shallowRef(props.comment.likeCount ?? 0);
const likeBusy = shallowRef(false);

const children = ref<PostInfo[] | null>(null);
const replyCount = shallowRef(props.comment.commentCount ?? 0);
const childrenLoading = shallowRef(false);
const deleting = shallowRef(false);

const canDelete = computed(
  () => auth.userId != null && props.comment.authorId === auth.userId
);
const childDepth = computed(() => Math.min(props.depth + 1, 3));
const authorName = computed(() => props.comment.author?.username ?? "匿名用户");

const authorProfileLink = computed(() => {
  const author = props.comment.author;
  return author?.id
    ? { name: "user-profile" as const, params: { id: author.id } }
    : null;
});

async function onToggleLike(): Promise<void> {
  if (!auth.isLoggedIn) {
    void router.push({ path: "/login", query: { redirect: router.currentRoute.value.fullPath } });
    return;
  }
  if (likeBusy.value) return;
  likeBusy.value = true;
  try {
    const result = await toggleLike("comment", props.comment.id);
    liked.value = result.liked;
    likeCount.value = result.likeCount;
  } catch {
    showToast("点赞失败，请稍后重试", "error");
  } finally {
    likeBusy.value = false;
  }
}

watch(() => props.refresh, (event) => {
  if (event?.parent === props.comment.id) refreshChildren();
});
function refreshChildren() {
  children.value = null;
  void loadChildren();
}

async function loadChildren(): Promise<void> {
  if (children.value || childrenLoading.value) return;
  childrenLoading.value = true;
  try {
    children.value = await getComments(props.comment.id);
    if (children.value.length < 100) replyCount.value = children.value.length;
  } catch {
    // client.ts 已自动 Toast
  } finally {
    childrenLoading.value = false;
  }
}

function collapseChildren(): void {
  children.value = null;
}

async function onDelete(): Promise<void> {
  if (deleting.value) return;
  const confirmed = await confirmAction({
    title: "确定删除这条评论吗？",
    description: "删除后将无法恢复。",
    confirmText: "删除",
    variant: "danger",
  });
  if (!confirmed) return;

  deleting.value = true;
  try {
    await deletePost(props.comment.id);
    showToast("评论已删除", "success");
    emit("deleted", props.comment.id);
  } catch {
    // client.ts 已自动 Toast
  } finally {
    deleting.value = false;
  }
}

/** 举报评论：跳转工单创建页并预填目标（未登录由路由守卫带回登录页） */
function goReport(): void {
  void router.push({
    path: "/ticket/create",
    query: { type: "report", targetType: "comment", targetId: props.comment.id },
  });
}

function openCommentDetail(): void {
  void router.push({ name: "comment-detail", params: { id: props.comment.id } });
}
</script>

<template>
  <div class="relative pt-3 pl-[58px] text-[15px]" :class="depth === 1 ? 'border-b border-subtle pr-3 pb-2' : ''">
    <div v-if="children?.length" class="absolute left-7 top-[52px] bottom-10 w-[2px] bg-[color:var(--border-strong)]" />
    <!-- 作者与时间 -->
    <div class="flex items-center gap-2">
      <RouterLink
        v-if="authorProfileLink"
        :to="authorProfileLink"
        class="flex min-w-0 items-center gap-2 hover:underline"
        @click.stop
      >
        <UserAvatar
          :src="comment.author?.avatar"
          :name="authorName"
          :name-color="comment.author?.nameColor"
          size="lg" class="absolute left-2 top-3 !h-10 !w-10"
        />
        <span
          class="truncate text-[15px] font-bold text-ink"
          :style="{ color: comment.author?.nameColor ?? undefined }"
        >
          {{ authorName }}
        </span>
        <VerifiedMark :role="comment.author?.verifiedRole" />
      </RouterLink>

      <template v-else>
        <UserAvatar :name="authorName" anonymous size="lg" class="absolute left-2 top-3 !h-10 !w-10" />
        <span class="truncate text-[15px] font-bold text-ink-secondary">{{ authorName }}</span>
      </template>

      <time
        class="shrink-0 text-sm tabular-nums text-ink-muted"
        :datetime="comment.createdAt"
      >
        · {{ formatRelativeTime(comment.createdAt) }}
      </time>
    </div>

    <!-- 正文（点击进入评论详情） -->
    <div
      class="cursor-pointer py-0.5 text-ink transition-colors hover:text-ink"
      @click="openCommentDetail"
    >
      <span v-if="comment.isAgent" class="text-xs font-semibold text-primary">AI 助手</span>
      <MarkdownRenderer :content="comment.content" size="compact" />
    </div>

    <!-- 低对比度操作栏 -->
    <div
      class="mt-1 flex min-h-8 items-center justify-between text-sm tabular-nums text-ink-muted"
    >
      <button
        type="button"
        class="inline-flex items-center gap-1 hover:text-primary pressable"
        :class="liked ? 'font-medium text-primary' : ''"
        :disabled="likeBusy"
        aria-label="点赞" :aria-pressed="liked" @click="onToggleLike"
      >
        <AppSvgIcon name="heart" :size="17" />
        {{ formatNumber(likeCount) }}
      </button>

      <button
        type="button"
        class="order-first inline-flex items-center gap-1 hover:text-ink pressable"
        @click="emit('reply', comment)"
      >
        <AppSvgIcon name="comment" :size="17" />
        <span class="sr-only">回复</span>{{ replyCount || "" }}
      </button>

      <button
        v-if="!canDelete"
        type="button"
        class="inline-flex items-center gap-1 hover:text-danger pressable"
        @click="goReport"
      >
        <AppSvgIcon name="flag" :size="13" />
        举报
      </button>

      <button
        v-if="canDelete"
        type="button"
        class="inline-flex items-center gap-1 text-ink-muted hover:text-danger pressable disabled:opacity-50"
        :disabled="deleting"
        @click="onDelete"
      >
        <AppSvgIcon name="trash" :size="13" />
        {{ deleting ? "删除中…" : "删除" }}
      </button>
    </div>

    <!-- 子回复区 -->
    <div
      v-if="replyCount > 0 || children"
      class="-ml-[58px]"
    >
      <button
        v-if="!children"
        type="button"
        class="ml-[58px] inline-flex items-center gap-1 py-2 text-sm font-medium text-primary hover:underline"
        :disabled="childrenLoading"
        @click="loadChildren"
      >
        <AppSvgIcon name="chevronDown" :size="13" />
        {{ childrenLoading ? "加载中…" : `显示 ${replyCount} 条回复` }}
      </button>

      <template v-else>
        <button
          type="button"
          class="ml-[58px] inline-flex items-center gap-1 py-2 text-sm text-ink-muted transition-colors hover:text-ink"
          @click="collapseChildren"
        >
          <AppSvgIcon name="chevronUp" :size="13" />
          收起回复
        </button>
        <div v-if="children.length === 0" class="py-1 text-xs text-ink-muted">暂无回复</div>
        <CommentItem
          v-for="child in children"
          :key="child.id"
          :comment="child"
          :depth="childDepth"
          @reply="emit('reply', $event)"
          :refresh="refresh"
          @deleted="refreshChildren"
        />
      </template>
    </div>
  </div>
</template>
