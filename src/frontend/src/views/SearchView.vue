<!--
  搜索页（Elk 无边框信息流 + reka-ui AppTabs 分类筛选）

  - 支持通过路由 query ?q=&type= 自动触发搜索（衔接桌面端右栏搜索框）
  - 保留 data-tour="search-tabs"
  - 所有用户头像统一使用 UserAvatar 并透传 :name-color
-->
<script setup lang="ts">
import VerifiedMark from "../components/user/VerifiedMark.vue";
import { computed, onMounted, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AppSvgIcon from "../components/layout/AppSvgIcon.vue";
import AppTabs, { type TabOption } from "../components/common/AppTabs.vue";
import FeedSkeleton from "../components/common/FeedSkeleton.vue";
import EmptyState from "../components/common/EmptyState.vue";
import ErrorState from "../components/common/ErrorState.vue";
import PostCard from "../components/post/PostCard.vue";
import UserAvatar from "../components/user/UserAvatar.vue";
import { search } from "../api/search";
import { stripImages } from "../utils/markdownImages";
import { followUser } from "../api/follow";
import { formatRelativeTime, truncateText } from "../utils/format";
import { showToast } from "../utils/toast";
import { useAuthStore } from "../stores/auth";
import type {
  SearchType,
  SearchPostResult,
  SearchUserResult,
  SearchBlockResult,
  SearchTimelineResult,
  SearchConfessionResult,
} from "../types";

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const PAGE_SIZE = 20;

import { apiGet } from "../api/client";
const extra=ref(false);
const categories=[["all","热门"],["post","最新"],["user","用户"],["media","媒体"],["block","社区"]] as const;
function back(){if(history.state?.back)router.back();else void router.replace("/")}
const keyword = shallowRef((route.query.q as string) ?? "");
const activeType = shallowRef<SearchType|"media">(
  ((route.query.type as SearchType) ?? "all") as SearchType
);

const loading = shallowRef(false);
const error = shallowRef(false);
const searched = shallowRef(false);
const loadingMore = shallowRef(false);

const posts = ref<SearchPostResult[]>([]);
const comments = ref<SearchPostResult[]>([]);
const users = ref<SearchUserResult[]>([]);
const blocks = ref<SearchBlockResult[]>([]);
const timeline = ref<SearchTimelineResult[]>([]);
const confessions = ref<SearchConfessionResult[]>([]);

const offset = shallowRef(0);
const hasMore = shallowRef(false);
const followedIds = ref<Set<string>>(new Set());

const TYPE_TABS: readonly TabOption[] = [

  { value: "timeline", label: "校园档案" },
  { value: "confession", label: "匿名留言" },
  { value: "comment", label: "评论" },
];

const hasAnyResult = computed(
  () =>
    posts.value.length > 0 ||
    comments.value.length > 0 ||
    users.value.length > 0 ||
    blocks.value.length > 0 ||
    timeline.value.length > 0 ||
    confessions.value.length > 0
);

function dedupeAppend<T>(
  existing: T[],
  incoming: T[],
  keyOf: (item: T) => string = (item) => (item as { id: string }).id
): T[] {
  if (incoming.length === 0) return existing;
  const keys = new Set(existing.map(keyOf));
  return [...existing, ...incoming.filter((item) => !keys.has(keyOf(item)))];
}

let generation=0;
async function doSearch(append = false): Promise<void> {
  const q=keyword.value.trim(),type=activeType.value,token=++generation;
  searched.value=false;
  if (append)searched.value=true;
  loadingMore.value=false;
  if (append) {
    loadingMore.value = true;
  } else {
    loading.value = true;
    error.value = false;
    offset.value = 0;
    posts.value = [];
    comments.value = [];
    users.value = [];
    blocks.value = [];
    timeline.value = [];
    confessions.value = [];
  }

  try {
    if(type==="all"||type==="post"||type==="media"){
      const rows=await apiGet<SearchPostResult[]>("/api/recommend/trending",{params:{mode:type==="all"?"hot":type,q,offset:offset.value}});
      if(token!==generation)return;
      posts.value=dedupeAppend(posts.value,Array.isArray(rows)?rows:[]);
      offset.value+=PAGE_SIZE;
      hasMore.value=rows?.length===PAGE_SIZE;
      searched.value=true;
      return;
    }
    if(!q)return;
    const data=await search(q,type,PAGE_SIZE,offset.value);
    if(token!==generation)return;
    const r = data.results;
    posts.value = dedupeAppend(posts.value, r.posts ?? []);
    comments.value = dedupeAppend(comments.value, r.comments ?? []);
    users.value = dedupeAppend(users.value, r.users ?? [], (u) => u.userId);
    blocks.value = dedupeAppend(blocks.value, r.blocks ?? []);
    timeline.value = dedupeAppend(timeline.value, r.timeline ?? []);
    confessions.value = dedupeAppend(confessions.value, r.confessions ?? []);

    const returnedCount = Object.values(r).reduce(
      (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
      0
    );
    offset.value += PAGE_SIZE;
    hasMore.value = returnedCount >= PAGE_SIZE;
    searched.value = true;
  } catch {
    if (token===generation&&!append) error.value = true;
  } finally {
    if(token!==generation)return;
    loading.value = false;
    loadingMore.value = false;
  }
}

function onSubmit(){
 void router.replace({query:{q:keyword.value.trim()||undefined,type:activeType.value}});
 void doSearch();
}
function selectType(type:string){
 activeType.value=type as SearchType|"media";
 extra.value=false;
 onSubmit();
}
function previewText(content: string): string {
  return truncateText(stripImages(content), 140);
}

function openComment(comment: SearchPostResult): void {
  void router.push({ name: "comment-detail", params: { id: comment.id } });
}

function openBlock(block: SearchBlockResult): void {
  void router.push({ name: "block-detail", params: { id: block.id } });
}

function openUser(user: SearchUserResult): void {
  void router.push({ name: "user-profile", params: { id: user.userId } });
}

async function onFollow(user: SearchUserResult): Promise<void> {
  if (!auth.isLoggedIn) {
    void router.push({ path: "/login", query: { redirect: route.fullPath } });
    return;
  }
  if (followedIds.value.has(user.userId)) return;
  try {
    await followUser(user.userId);
    followedIds.value.add(user.userId);
    showToast("关注成功", "success");
  } catch {
    // client.ts 已自动 Toast
  }
}

onMounted(()=>void doSearch());
watch(()=>route.query.q,(q)=>{
 if(typeof q==="string"&&q!==keyword.value){keyword.value=q;void doSearch()}
});
</script>

<template>
  <div class="pb-6">
    <div class="sticky top-0 z-30 bg-canvas border-b border-subtle" style="padding-top:env(safe-area-inset-top)">
      <form class="flex items-center gap-2 px-2 py-2" @submit.prevent="onSubmit">
        <button type="button" aria-label="返回" class="grid size-10 place-items-center" @click="back"><AppSvgIcon name="back" :size="21"/></button>
        <div class="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-hover px-3.5 h-10 focus-within:ring-1 focus-within:ring-primary">
          <button type="submit" aria-label="搜索"><AppSvgIcon name="search" :size="18" class="text-ink-muted"/></button>
          <input v-model="keyword" type="text" class="min-w-0 flex-1 bg-transparent text-base outline-none" placeholder="搜索校园" enterkeyhint="search">
          <button type="button" v-if="keyword" aria-label="清空" @click="keyword='';onSubmit()"><AppSvgIcon name="close" :size="16"/></button>
        </div>
        <button class="grid size-10 place-items-center" type="button" aria-label="更多分类" :aria-expanded="extra" @click="extra=!extra"><AppSvgIcon name="sliders" :size="21"/></button>
      </form>
      <nav class="flex text-sm" data-tour="search-tabs" aria-label="搜索结果分类">
        <button v-for="[id,label] in categories" :key="id" class="h-11 flex-1 border-b-[2px] font-semibold hover:bg-hover" :aria-pressed="activeType===id"
         :class="activeType===id?'border-current text-ink':'border-transparent text-ink-muted'" @click="selectType(id)">
          <svg v-if="id==='all'" class="inline mr-1" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10 1Q10 10 1 10Q10 10 10 19Q10 10 19 10Q10 10 10 1Z"/></svg>{{label}}
        </button>
      </nav>
      <AppTabs v-if="extra || ['timeline','confession','comment'].includes(activeType)" :items="TYPE_TABS" :model-value="activeType" variant="underline" stretch @update:model-value="selectType"/>
    </div>

    <!-- 结果区 -->
    <FeedSkeleton v-if="loading" variant="elk" :count="4" />
    <ErrorState v-else-if="error" @retry="onSubmit" />

    <EmptyState
      v-else-if="!searched"
      text="输入关键词开始搜索"
      description="支持搜索帖子、评论、用户、社区、校园档案与匿名留言。"
      icon="search"
    />

    <EmptyState
      v-else-if="!hasAnyResult"
      text="没有找到相关内容"
      description="换个关键词或切换分类再试试。"
      icon="search"
    />

    <template v-else>
      <section v-if="posts.length" aria-label="校园热点">
        <PostCard v-for="post in posts" :post="post" :key="post.id"/>
      </section>

      <!-- 用户 -->
      <section v-if="users.length > 0">
        <h3 class="border-b border-subtle bg-canvas-soft px-4 py-1.5 text-xs font-semibold text-ink-secondary sm:px-5">
          用户
        </h3>
        <div
          v-for="user in users"
          :key="user.userId"
          class="feed-row-interactive flex items-center gap-3"
          role="button"
          tabindex="0"
          @click="openUser(user)"
          @keydown.enter="openUser(user)"
        >
          <UserAvatar
            :src="user.avatar"
            :name="user.username"
            :name-color="user.nameColor"
            size="md"
          />
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5">
              <span
                class="truncate text-sm font-semibold text-ink"
                :style="{ color: user.nameColor ?? undefined }"
              >
                {{ user.username }}
              </span>
              <VerifiedMark :role="user.verifiedRole" />
              <span v-if="user.badge" class="tag-pill-accent !px-2 !py-0 text-[11px]">
                {{ user.badge }}
              </span>
            </div>
          </div>
          <button
            v-if="user.userId !== auth.userId"
            type="button"
            class="shrink-0 rounded-full px-3.5 py-1 text-xs font-medium pressable"
            :class="
              followedIds.has(user.userId)
                ? 'border border-subtle bg-canvas-soft text-ink-muted'
                : 'bg-primary text-white hover:opacity-90'
            "
            :disabled="followedIds.has(user.userId)"
            @click.stop="onFollow(user)"
          >
            {{ followedIds.has(user.userId) ? "已关注" : "关注" }}
          </button>
        </div>
      </section>

      <!-- 社区 -->
      <section v-if="blocks.length > 0">
        <h3 class="border-b border-subtle bg-canvas-soft px-4 py-1.5 text-xs font-semibold text-ink-secondary sm:px-5">
          社区
        </h3>
        <article
          v-for="block in blocks"
          :key="block.id"
          class="feed-row-interactive"
          role="button"
          tabindex="0"
          @click="openBlock(block)"
          @keydown.enter="openBlock(block)"
        >
          <div class="flex items-center gap-2">
            <AppSvgIcon name="blocks" :size="15" class="shrink-0 text-primary" />
            <h4 class="truncate text-[15px] font-semibold text-ink">{{ block.name }}</h4>
          </div>
          <p v-if="block.description" class="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-ink-secondary">
            {{ truncateText(block.description, 100) }}
          </p>
        </article>
      </section>

      <!-- 校园档案 -->
      <section v-if="timeline.length > 0">
        <h3 class="border-b border-subtle bg-canvas-soft px-4 py-1.5 text-xs font-semibold text-ink-secondary sm:px-5">
          校园档案
        </h3>
        <article
          v-for="event in timeline"
          :key="event.id"
          class="feed-row-interactive"
          role="button"
          tabindex="0"
          @click="router.push({ name: 'timeline-detail', params: { id: event.id } })"
          @keydown.enter="router.push({ name: 'timeline-detail', params: { id: event.id } })"
        >
          <div class="flex items-center gap-2">
            <AppSvgIcon name="calendar" :size="15" class="shrink-0 text-primary" />
            <h4 class="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">
              {{ event.title }}
            </h4>
            <span class="shrink-0 text-xs tabular-nums text-ink-muted">
              {{ event.eventDate.slice(0, 10) }}
            </span>
          </div>
          <p class="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-ink-secondary">
            {{ truncateText(event.description, 100) }}
          </p>
        </article>
      </section>

      <!-- 匿名留言 -->
      <section v-if="confessions.length > 0">
        <h3 class="border-b border-subtle bg-canvas-soft px-4 py-1.5 text-xs font-semibold text-ink-secondary sm:px-5">
          匿名留言
        </h3>
        <article
          v-for="confession in confessions"
          :key="confession.id"
          class="feed-row-interactive"
          role="button"
          tabindex="0"
          @click="router.push({ name: 'confession-detail', params: { id: confession.id } })"
          @keydown.enter="router.push({ name: 'confession-detail', params: { id: confession.id } })"
        >
          <div class="flex items-center gap-2 text-xs">
            <span class="tag-pill-warm !px-2 !py-0 text-[11px]">
              <AppSvgIcon name="heart" :size="11" />
              匿名留言
            </span>
            <time class="ml-auto tabular-nums text-ink-muted" :datetime="confession.createdAt">
              {{ formatRelativeTime(confession.createdAt) }}
            </time>
          </div>
          <p class="mt-1.5 line-clamp-3 break-words text-sm leading-6 text-ink">
            {{ truncateText(confession.content, 120) }}
          </p>
        </article>
      </section>

      <!-- 评论 -->
      <section v-if="comments.length > 0">
        <h3 class="border-b border-subtle bg-canvas-soft px-4 py-1.5 text-xs font-semibold text-ink-secondary sm:px-5">
          评论
        </h3>
        <article
          v-for="comment in comments"
          :key="comment.id"
          class="feed-row-interactive"
          role="button"
          tabindex="0"
          @click="openComment(comment)"
          @keydown.enter="openComment(comment)"
        >
          <div class="flex items-center gap-2 text-xs text-ink-muted">
            <span class="inline-flex items-center gap-1 font-medium text-ink-secondary">
              <AppSvgIcon name="comment" :size="13" />
              评论
            </span>
            <time class="ml-auto tabular-nums" :datetime="comment.createdAt">
              {{ formatRelativeTime(comment.createdAt) }}
            </time>
          </div>
          <p class="mt-1.5 line-clamp-3 break-words text-sm leading-6 text-ink">
            {{ truncateText(comment.content, 120) }}
          </p>
        </article>
      </section>

      <!-- 加载更多 -->
      <div class="py-5 text-center">
        <button
          v-if="hasMore"
          type="button"
          class="btn-secondary !py-2 text-xs"
          :disabled="loadingMore"
          @click="doSearch(true)"
        >
          {{ loadingMore ? "加载中…" : "加载更多" }}
        </button>
        <span v-else class="text-xs text-ink-muted">没有更多结果了</span>
      </div>
    </template>
  </div>
</template>
