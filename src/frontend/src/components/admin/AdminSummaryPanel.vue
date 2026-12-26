<!--
  管理面板 — 概览子面板（克制工具页）

  8 项核心指标（极细网格，tabular-nums） + 最近 5 条工单（Elk 分割行）。
-->
<script setup lang="ts">
import WeeklyReview from "../WeeklyReview.vue";
import { computed, onMounted, ref, shallowRef } from "vue";
import FeedSkeleton from "../common/FeedSkeleton.vue";
import EmptyState from "../common/EmptyState.vue";
import ErrorState from "../common/ErrorState.vue";
import AppSvgIcon from "../layout/AppSvgIcon.vue";
import { getAdminSummary } from "../../api/admin";
import type { AdminSummary } from "../../api/admin";
import { ticketTypeLabel, ticketStatusLabel } from "../../utils/ticket";

const loading = shallowRef(true);
const error = shallowRef(false);
const summary = ref<AdminSummary | null>(null);

const stats = computed(() => {
  const s = summary.value;
  if (!s) return [];
  return [
    { label: "帖子", value: s.totalPosts, color: "#1d9bf0" },
    { label: "回复", value: s.totalComments, color: "#00ba7c" },
    { label: "匿名留言", value: s.totalConfessions, color: "#f91880" },
    { label: "校园档案", value: s.totalTimelineEvents, color: "#7856ff" },
  ];
});

async function load(): Promise<void> {
  loading.value = true;
  error.value = false;
  try {
    summary.value = await getAdminSummary();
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
  <div>
    <FeedSkeleton v-if="loading" variant="elk" :count="4" />
    <div v-else-if="error" class="px-4 py-6">
      <ErrorState @retry="load" />
    </div>

    <template v-else-if="summary">
      <section class="border-b border-subtle p-4">
        <RouterLink class="block rounded-2xl bg-hover p-4" to="/admin?tab=tickets">
          <div class="flex items-center justify-between text-sm font-bold">待处理工单（含其他举报）<AppSvgIcon name="chevronRight" :size="18" /></div>
          <p class="my-2 text-3xl font-bold tabular-nums">{{ summary.openTickets }} <span class="text-sm font-normal text-ink-muted">/ {{ summary.totalTickets }} 条</span></p>
          <div class="h-2 overflow-hidden rounded-full bg-[var(--border-strong)]">
            <div class="h-full rounded-full bg-primary" :style="{width:100*summary.openTickets/Math.max(1,summary.totalTickets)+'%'}" />
          </div>
        </RouterLink>
        <div class="flex items-center justify-between py-5">
          <h2 class="text-lg font-bold">内容分布</h2>
          <span class="text-sm text-ink-muted">{{ summary.totalUsers }} 位用户 · {{ summary.totalBlocks }} 个社区</span>
        </div>
        <div v-for="item in stats" :key="item.label" class="mb-3 flex items-center gap-3 text-sm">
          <span class="w-16">{{ item.label }}</span>
          <div class="flex-1 rounded-full bg-hover"><div class="h-3 rounded-full" :style="{background:item.color,width:100*item.value/Math.max(1,...stats.map(x=>x.value))+'%'}" /></div>
          <strong class="min-w-8 text-right tabular-nums">{{ item.value }}</strong>
        </div>
      </section>
      <WeeklyReview />
      <!-- 最近工单 -->
      <section class="pt-4">
        <div class="flex items-center justify-between px-4 pb-2 sm:px-5">
          <h2 class="text-sm font-semibold text-ink">最近工单</h2>
          <RouterLink
            to="/admin?tab=tickets"
            class="text-xs font-medium text-primary hover:underline underline-offset-4"
          >
            查看全部
          </RouterLink>
        </div>

        <div v-if="summary.recentTickets.length === 0" class="px-4 py-4">
          <EmptyState text="还没有收到反馈" icon="file" />
        </div>

        <ul v-else role="list" class="border-t border-subtle">
          <li v-for="ticket in summary.recentTickets" :key="ticket.id">
            <RouterLink
              :to="{ name: 'ticket-detail', params: { id: ticket.id } }"
              class="flex items-center gap-3 border-b border-subtle px-4 py-3 hover:bg-hover pressable sm:px-5"
            >
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2">
                  <span class="tag-pill-accent">{{ ticketTypeLabel(ticket.type) }}</span>
                  <span
                    class="rounded-full px-2 py-0.5 text-[11px] font-medium"
                    :class="
                      ticket.status === 'open'
                        ? 'bg-accent-warm-soft text-accent-warm'
                        : 'bg-hover text-ink-muted'
                    "
                  >
                    {{ ticketStatusLabel(ticket.status) }}
                  </span>
                </div>
                <p class="mt-1 truncate text-sm font-medium text-ink">
                  {{ ticket.title }}
                </p>
              </div>
              <AppSvgIcon name="chevronRight" :size="15" class="shrink-0 text-ink-muted" />
            </RouterLink>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>
