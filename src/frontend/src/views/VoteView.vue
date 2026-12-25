<!--
  投票列表页（Elk 无边框信息流 + AppDialog/AppSwitch 创建投票弹窗）
-->
<script setup lang="ts">
import { onMounted, onUnmounted, ref, shallowRef } from "vue";
import { useRouter } from "vue-router";
import AppSvgIcon from "../components/layout/AppSvgIcon.vue";
import FeedSkeleton from "../components/common/FeedSkeleton.vue";
import EmptyState from "../components/common/EmptyState.vue";
import ErrorState from "../components/common/ErrorState.vue";
import { getVoteList } from "../api/vote";
import { formatCountdown, formatDateTime, formatNumber } from "../utils/format";
import type { VoteListItem } from "../types";

const router = useRouter();
const PAGE_SIZE = 20;

const loading = shallowRef(true);
const error = shallowRef(false);
const votes = ref<VoteListItem[]>([]);

const loadingMore = shallowRef(false);
const hasMore = shallowRef(true);

const now = shallowRef(Date.now());
let timer: ReturnType<typeof setInterval> | null = null;

async function load(): Promise<void> {
  loading.value = true;
  error.value = false;
  try {
    votes.value = await getVoteList(PAGE_SIZE, 0);
    hasMore.value = votes.value.length >= PAGE_SIZE;
  } catch {
    error.value = true;
  } finally {
    loading.value = false;
  }
}

async function loadMore(): Promise<void> {
  if (loadingMore.value || !hasMore.value) return;
  loadingMore.value = true;
  try {
    const more = await getVoteList(PAGE_SIZE, votes.value.length);
    votes.value = [...votes.value, ...more];
    hasMore.value = more.length >= PAGE_SIZE;
  } catch {
    // client.ts 已自动 Toast
  } finally {
    loadingMore.value = false;
  }
}

function isEnded(item: VoteListItem): boolean {
  return item.isClosed || new Date(item.endAt).getTime() <= now.value;
}

function openDetail(item: VoteListItem): void {
  void router.push({ name: "vote-detail", params: { id: item.id } });
}

onMounted(() => {
  void load();
  if (router.currentRoute.value.query.compose === "1") void router.replace("/post/create?type=vote");
  timer = setInterval(() => {
    now.value = Date.now();
  }, 30_000);
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
});
</script>

<template>
  <div class="pb-6">
    <!-- 顶部操作栏 -->
    <div class="flex items-center justify-between gap-3 border-b border-subtle px-4 py-3 sm:px-5">
      <p class="text-xs text-ink-muted">查看投票结果或参与投票</p>
      <RouterLink class="btn-primary text-sm" to="/post/create?type=vote">发起投票</RouterLink>
    </div>

    <FeedSkeleton v-if="loading" variant="elk" :count="4" />
    <ErrorState v-else-if="error" @retry="load" />

    <template v-else>
      <div v-if="votes.length > 0">
        <article
          v-for="item in votes"
          :key="item.id"
          class="feed-row-interactive"
          role="button"
          tabindex="0"
          @click="openDetail(item)"
          @keydown.enter="openDetail(item)"
        >
          <div class="flex items-start justify-between gap-2.5">
            <h3 class="text-[15px] font-semibold leading-[22px] text-ink sm:text-base">
              {{ item.title }}
            </h3>
            <span
              class="shrink-0 tabular-nums"
              :class="isEnded(item) ? 'tag-pill' : 'tag-pill-accent'"
            >
              {{ isEnded(item) ? "已结束" : formatCountdown(item.endAt, now) }}
            </span>
          </div>

          <p v-if="item.description" class="mt-1 line-clamp-2 text-sm leading-6 text-ink-secondary">
            {{ item.description }}
          </p>

          <div class="mt-2.5 flex items-center gap-4 text-xs tabular-nums text-ink-muted">
            <span>截止 {{ formatDateTime(item.endAt) }}</span>
            <span v-if="item.totalVotes !== null">共 {{ formatNumber(item.totalVotes) }} 票</span>
          </div>
        </article>

        <div class="py-5 text-center">
          <button
            v-if="hasMore"
            type="button"
            class="btn-secondary !py-1.5 text-xs"
            :disabled="loadingMore"
            @click="loadMore"
          >
            {{ loadingMore ? "加载中…" : "加载更多" }}
          </button>
          <span v-else class="text-xs text-ink-muted">已显示全部投票</span>
        </div>
      </div>

      <EmptyState v-else text="暂时没有可参与的投票" icon="chart" />
    </template>

  </div>
</template>
