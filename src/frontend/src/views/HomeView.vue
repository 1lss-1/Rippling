<script setup lang="ts">
import SeasonPass from '../components/season/Pass.vue'
import { layoutEnabled, useFeedLayout } from "../composables/useFeedLayout";
import DiscoveryFeed from "../components/post/DiscoveryFeed.vue";
import { nextTick, onMounted, onBeforeUnmount, ref, shallowRef } from "vue";
import { onBeforeRouteLeave, useRouter } from "vue-router";
import FeedItem from "../components/post/FeedItem.vue";
import AppSvgIcon from "../components/layout/AppSvgIcon.vue";
import Collapse from "../components/common/Collapse.vue";
import FeedSkeleton from "../components/common/FeedSkeleton.vue";
import EmptyState from "../components/common/EmptyState.vue";
import ErrorState from "../components/common/ErrorState.vue";
import { getRecommendFeed } from "../api/recommend";
import { readFeedSnapshot, writeFeedSnapshot } from "../utils/feedCache";
import { useAuthStore } from "../stores/auth";
import type { PinnedItemInfo, RecommendItem } from "../types";

const router = useRouter();
let disposed=false;
let version=0;
const refreshing=ref(false), stale=ref(false);
function anchor(){
  return Array.from(document.querySelectorAll<HTMLElement>('[data-tour="home-feed"] [data-tour-post]'))
    .find(el=>el.getBoundingClientRect().bottom>64);
}
let restore=history.state?.lyReturn;
const channels = [{key: "posts", label: "为你推荐"}, {key: "following", label: "正在关注"}] as const;
type Channel = typeof channels[number]["key"];
const channel = ref<Channel>(restore?.channel === "following" ? "following" : "posts");
function visible(item: RecommendItem) {
  return item.type === "post" && (channel.value === "posts" || (item.data.authorVisible && item.data.followed));
}
onBeforeRouteLeave(()=>{
  const el=anchor();
  history.replaceState({...history.state,lyReturn:{channel:channel.value,top:window.scrollY,
    count:items.value.length,id:el?.dataset.tourPost,offset:el?.getBoundingClientRect().top}}, "");
});
async function restorePosition(){
  if(!restore || disposed) return;
  const {top,count,id,offset}=restore;
  const current=version;
  const findAnchor=()=>id && document.querySelector<HTMLElement>(`[data-tour="home-feed"] [data-tour-post="${CSS.escape(id)}"]`);
  restore=null;
  // 只恢复位置和加载量。重新向服务器请求，避免复用已撤权的正文。
  for(let page=1;page<8 && items.value.length<count && nextCursor.value && !disposed;page++){
    if(current!==version || findAnchor())break;
    await loadMore();
    await nextTick();
    if(loadMoreError.value)break;
  }
  await nextTick();
  requestAnimationFrame(()=>{
    if(disposed||version!==current)return;
    const el=findAnchor();
    const target=el && Number.isFinite(offset)?window.scrollY+el.getBoundingClientRect().top-offset:top;
    window.scrollTo({top:target,behavior:"instant"});
  });
}
const auth = useAuthStore();
const { discovery, setLayout } = useFeedLayout();

/** 已查看置顶 ID 的 localStorage 键 */
const VIEWED_PINNED_KEY = "rippling.viewedPinned";

const loading = shallowRef(true);
const error = shallowRef(false);

const announcement = ref<RecommendItem>();
const pinned = ref<PinnedItemInfo[]>([]);
const items = ref<RecommendItem[]>([]);
const nextCursor = ref<{ lastScore: number; lastId: string } | null>(null);

const loadingMore = shallowRef(false);
const loadMoreError = shallowRef(false);

const pinnedCollapsed = shallowRef(false);
const pinnedTouched = shallowRef(false);

const sentinelEl = ref<HTMLElement | null>(null);
let observer: IntersectionObserver | null = null;

function readViewedPinned(): string[] {
  try {
    const raw = localStorage.getItem(VIEWED_PINNED_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function markPinnedViewed(targetId: string): void {
  const viewed = new Set(readViewedPinned());
  if (viewed.has(targetId)) return;
  viewed.add(targetId);
  try {
    const list = [...viewed].slice(-100);
    localStorage.setItem(VIEWED_PINNED_KEY, JSON.stringify(list));
  } catch {
    // 存储不可用时忽略
  }
}

async function loadFeed(silent = false): Promise<void> {
  const current=++version;
  observer?.disconnect();
  refreshing.value=silent;
  stale.value=false;
  if (!silent) loading.value = true;
  error.value = false;
  loadMoreError.value = false;
  try {
    const feed = await getRecommendFeed(undefined, undefined, channel.value);
    if(disposed||current!==version)return;
    pinned.value = channel.value === "posts" ? (feed.pinned ?? []).filter(p => p.targetType === "post") : [];
    announcement.value=channel.value==="posts"?feed.items.find(i=>i.type==="post"&&i.data.announcement):undefined;
    pinned.value=pinned.value.filter(i=>i.targetId!==announcement.value?.id);
    items.value = (feed.items ?? []).filter(i=>visible(i)&&i.id!==announcement.value?.id);
    nextCursor.value = feed.nextCursor;
    if (!layoutEnabled && channel.value === "posts") writeFeedSnapshot(auth.userId ?? null, {
      pinned: pinned.value,
      items: items.value,
      nextCursor: nextCursor.value,
    });
    if (!pinnedTouched.value) {
      const viewed = new Set(readViewedPinned());
      pinnedCollapsed.value =
        pinned.value.length > 0 && pinned.value.every((p) => viewed.has(p.targetId));
    }
  } catch {
    if(current===version){
      stale.value=silent;
      error.value=!silent;
    }
  } finally {
    if(disposed||current!==version)return;
    loading.value = false;
    refreshing.value=false;
    await nextTick();
    if (!error.value && current===version) await restorePosition();
    if (!disposed && current===version && !stale.value) setupObserver();
  }
}

async function loadMore(): Promise<void> {
  if (disposed || refreshing.value || loading.value || loadingMore.value || !nextCursor.value) return;
  const current=version;
  loadingMore.value = true;
  loadMoreError.value = false;
  try {
    const feed = await getRecommendFeed(nextCursor.value.lastScore, nextCursor.value.lastId, channel.value);
    if(disposed||current!==version)return;
    const seen=new Set(items.value.map(i=>i.id));
    items.value.push(...feed.items.filter(i=>visible(i)&&i.id!==announcement.value?.id&&!seen.has(i.id)));
    nextCursor.value = feed.nextCursor;
    // 旧站返回混合页时，过滤后可能没有新增卡片，允许手动继续。
  } catch {
    loadMoreError.value = true;
  } finally {
    loadingMore.value = false;
  }
}

function selectChannel(next: Channel): void {
  restore=null;
  if(channel.value===next && items.value.length){
    window.scrollTo({top:0,behavior:"instant"});
    void loadFeed(true);
    return;
  }
  observer?.disconnect();
  window.scrollTo({top: 0, behavior: "instant"});
  channel.value = next;
  nextCursor.value = null;
  items.value = [];
  pinned.value = [];
  pinnedTouched.value = false;
  void loadFeed();
}

function togglePinned(): void {
  pinnedTouched.value = true;
  pinnedCollapsed.value = !pinnedCollapsed.value;
}

function toFeedItem(p: PinnedItemInfo): RecommendItem | null {
  if (!p.data) return null;
  const data = { likeCount: 0, ...p.data } as Record<string, unknown>;
  return {
    type: p.targetType,
    id: p.targetId,
    score: 0,
    data,
  } as unknown as RecommendItem;
}

function onPinnedClick(event: MouseEvent): void {
  const target = (event.target as HTMLElement).closest("[data-pinned-id]");
  const id = target?.getAttribute("data-pinned-id");
  if (id) markPinnedViewed(id);
}

function setupObserver(): void {
  observer?.disconnect();
  if (!sentinelEl.value) return;
  observer = new IntersectionObserver(
    (entries) => {
      if (!loadMoreError.value && entries.some((entry) => entry.isIntersecting)) {
        void loadMore();
      }
    },
    { rootMargin: "200px 0px" }
  );
  observer.observe(sentinelEl.value);
}

onMounted(() => {
  const snapshot = channel.value === "posts" && !layoutEnabled && readFeedSnapshot(auth.userId ?? null);
  if (snapshot) {
    pinned.value = (snapshot.pinned ?? []).filter(p => p.targetType === "post");
    items.value = snapshot.items.filter(visible);
    nextCursor.value = snapshot.nextCursor;
    loading.value = false;
  }
  window.addEventListener("online", reconnect);
  void loadFeed(Boolean(snapshot));
});

function reconnect(){
  if(error.value || stale.value)void loadFeed(stale.value);
  else if(loadMoreError.value)void loadMore();
}
onBeforeUnmount(() => {
  window.removeEventListener("online", reconnect);
  disposed=true;
  observer?.disconnect();
  observer = null;
});

function goCreatePost(): void {
  void router.push({ name: "post-create" });
}
</script>

<template>
  <div class="pb-16 md:pb-4">
    <Teleport defer to="#feed-tools">
      <nav aria-label="首页信息流" class="stream-tabs">
        <button v-for="tab in channels" :key="tab.key" type="button"
          :aria-pressed="channel === tab.key" :disabled="loading || loadingMore || refreshing"
          :title="channel === tab.key ? '再次点击刷新' : tab.label" @click="selectChannel(tab.key)">
          {{ tab.label }}
          <AppSvgIcon v-if="channel === tab.key" name="refresh" :size="13" />
        </button>
      </nav>
      <button v-if="layoutEnabled" type="button" class="grid h-11 w-10 place-items-center"
        aria-label="瀑布流" :title="discovery ? '切回单列' : '切换双列'" :aria-pressed="discovery" @click="setLayout(!discovery)">
        <AppSvgIcon :name="discovery ? 'rows' : 'tiles'" :size="19" />
      </button>
    </Teleport>
    <button type="button" data-tour="home-fab" aria-label="发帖" @click="goCreatePost"
      class="compose-fab fixed z-40 flex items-center justify-center rounded-full text-white md:hidden">
      <AppSvgIcon name="compose" :size="24" />
    </button>
    <SeasonPass/>
    <!-- 骨架屏 / 错误态 -->
    <div v-if="refreshing" role="status" class="text-center text-sm text-primary py-2">正在刷新…</div>
    <button v-if="stale" class="w-full py-3 text-sm text-primary bg-hover" @click="loadFeed(true)">刷新失败，已保留当前内容 · 点击重试</button>
    <FeedSkeleton v-if="loading" variant="elk" :count="5" />
    <ErrorState v-else-if="error" @retry="loadFeed" />

    <template v-else>
      <section v-if="announcement" aria-label="校园公告">
        <div class="px-4 pt-3 text-sm font-bold text-primary">校园公告</div>
        <FeedItem :item="announcement" />
      </section>
      <!-- 置顶区（可折叠，保留 Collapse .disclosure 供 check-layout.mjs 验证） -->
      <section v-if="pinned.length > 0" data-tour="home-pinned">
        <button
          type="button"
          class="flex w-full items-center gap-2 border-b border-subtle bg-canvas-soft px-4 py-2.5 text-left text-xs font-semibold text-ink-secondary transition-colors hover:bg-hover sm:px-5"
          @click="togglePinned"
        >
          <AppSvgIcon name="pin" :size="13" class="shrink-0 text-accent-warm" />
          <span>置顶内容</span>
          <span class="rounded-full bg-accent-warm-soft px-2 py-0.5 text-[11px] font-medium tabular-nums text-accent-warm">
            {{ pinned.length }}
          </span>
          <AppSvgIcon
            :name="pinnedCollapsed ? 'chevronDown' : 'chevronUp'"
            :size="14"
            class="ml-auto text-ink-muted"
          />
        </button>
        <Collapse :open="!pinnedCollapsed">
          <div @click="onPinnedClick">
            <div v-for="p in pinned" :key="p.id" :data-pinned-id="p.targetId">
              <FeedItem v-if="toFeedItem(p)" :item="toFeedItem(p)!" />
            </div>
          </div>
        </Collapse>
      </section>

      <!-- 主信息流（Elk 无边框 1px 分割线） -->
      <section v-if="items.length > 0" data-tour="home-feed">
        <DiscoveryFeed v-if="discovery" class="ly-discovery" :items="items" />
        <FeedItem v-else v-for="item in items" :key="`${item.type}-${item.id}`" :item="item" />
      </section>

      <!-- 空状态 -->
      <EmptyState
        v-if="!announcement && pinned.length === 0 && items.length === 0"
        :text="channel === 'following' ? '关注的人还没有发布新动态' : '还没有帖子'"
        :description="channel === 'following' ? '关注同学后，可以在这里查看他们的公开动态。' : '来分享第一篇帖子吧。'"
      >
        <RouterLink v-if="channel === 'following'" to="/search" class="btn-primary">发现同学</RouterLink>
        <button v-else type="button" class="btn-primary !py-2 text-xs" @click="goCreatePost">
          <AppSvgIcon name="penLine" :size="14" />
          发布帖子
        </button>
      </EmptyState>

      <!-- 底部哨兵 + 加载态 -->
      <div ref="sentinelEl" class="py-6 text-center">
        <div v-if="loadingMore" class="text-xs text-ink-muted">正在加载更多…</div>
        <div v-else-if="loadMoreError">
          <button type="button" class="text-xs text-primary hover:underline" @click="loadMore">
            加载失败，点此重试
          </button>
        </div>
        <button v-else-if="nextCursor" type="button" class="text-sm text-primary" @click="loadMore">加载更多</button>
        <div v-else-if="items.length > 0" class="text-xs text-ink-muted">
          已经到底啦
        </div>
      </div>
    </template>

  </div>
</template>

<style>
@media (min-width: 1024px) {
  [data-surface]:has(.ly-discovery) { max-width: none; }
  [data-surface]:has(.ly-discovery) + aside { display: none; }
}
</style>
