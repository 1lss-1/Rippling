<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from "vue";
import { useRoute } from "vue-router";
import CampusView from "./CampusView.vue";
import FeedbackNav from "../components/FeedbackNav.vue";
import FeedSkeleton from "../components/common/FeedSkeleton.vue";
import EmptyState from "../components/common/EmptyState.vue";
import ErrorState from "../components/common/ErrorState.vue";
import AppSvgIcon from "../components/layout/AppSvgIcon.vue";
import { getMyTickets, listTickets } from "../api/ticket";
import { getMyPermissions } from "../utils/myPermissions";
import { hasPermission, PERM_VIEW_TICKET } from "../utils/permission";
import { ticketTypeLabel, ticketStatusLabel } from "../utils/ticket";
import { formatRelativeTime } from "../utils/format";
import type { TicketInfo } from "../types";

const PAGE_SIZE = 20;

const route = useRoute();
const ready = ref(false);
const canViewAll = ref(false);
const emit=defineEmits(["refresh"]);
const props=defineProps<{staff?:boolean;reports?:boolean}>();
const queue=computed(()=>props.staff && canViewAll.value);
const section=computed(()=>props.reports?"reports":"feedback");
let version = 0;

const loading = shallowRef(true);
const loadingMore = shallowRef(false);
const error = shallowRef(false);
const tickets = ref<TicketInfo[]>([]);
const hasMore = shallowRef(true);

const emptyText=computed(()=>queue.value?(route.query.queue==="all"?"暂无记录":"已处理完所有待办"):props.reports?"还没有其他举报":"你还没有提交过反馈");
function fetchPage(offset:number){
  return queue.value ? listTickets({section:section.value,status:route.query.queue==="all"?undefined:"open",limit:PAGE_SIZE,offset})
    :getMyTickets(PAGE_SIZE,offset,section.value);
}

async function load(): Promise<void> {
  const current = ++version;
  loadingMore.value = false;
  loading.value = true;
  error.value = false;
  try {
    const data = await fetchPage(0);
    if (version !== current) return;
    tickets.value = data;
    hasMore.value = tickets.value.length === PAGE_SIZE;
  } catch {
    if (version === current) error.value = true;
  } finally {
    if (version === current) loading.value = false;
  }
}

async function loadMore(): Promise<void> {
  if (loadingMore.value || !hasMore.value) return;
  const current = version;
  loadingMore.value = true;
  try {
    const page = await fetchPage(tickets.value.length);
    if (current !== version) return;
    tickets.value.push(...page);
    hasMore.value = page.length === PAGE_SIZE;
  } catch {
    // client.ts 已自动 Toast
  } finally {
    if (current === version) loadingMore.value = false;
  }
}

watch(() => route.query.queue, () => { if (ready.value) void load(); });
onMounted(async () => {
  const mask = await getMyPermissions();
  canViewAll.value = hasPermission(mask, PERM_VIEW_TICKET);
  ready.value = true;
  void load();
});
</script>

<template>
  <div>
    <FeedbackNav v-if="!staff && !reports" />
    <div v-if="queue" class="flex gap-5 border-b border-subtle px-4 py-3 text-sm">
      <RouterLink replace v-for="[key,label] in [['open','待处理'],['all','全部记录']]" :key="key"
        :to="{query:{...route.query,queue:key}}" :class="(route.query.queue||'open') === key ? 'font-bold text-primary' : 'text-ink-muted'">{{ label }}</RouterLink>
      <button class="ml-auto text-primary" :disabled="loading" @click="load();emit('refresh')">刷新</button>
    </div>
    <section v-else-if="ready && !staff && !reports" class="border-b border-subtle p-4">
      <div class="flex items-center justify-between">
        <h2 class="text-lg font-bold">反馈与申请</h2>
        <RouterLink class="btn-primary text-sm" to="/ticket/create?type=feedback">写反馈</RouterLink>
      </div>
      <div class="my-3 flex flex-wrap gap-4 text-sm font-semibold text-primary">
        <RouterLink to="/ticket/create?type=appeal">账号申诉</RouterLink>
        <RouterLink to="/ticket/create?type=permission_request">申请权限</RouterLink>
        <RouterLink to="/ticket/create?type=block_create">申请创建社区</RouterLink>
      </div>
      <p class="text-sm text-ink-muted">举报请打开原内容的「更多」菜单。帖子和评论的处理进度可在「我的举报」查看。</p>
    </section>
    <FeedSkeleton v-if="loading" variant="elk" :count="5" />
    <div v-else-if="error" class="px-4 py-6">
      <ErrorState @retry="load" />
    </div>

    <template v-else-if="tickets.length > 0">
      <ul role="list" class="pb-6">
        <li v-for="ticket in tickets" :key="ticket.id">
          <RouterLink
            :to="{ name: 'ticket-detail', params: { id: ticket.id } }"
            class="flex items-start gap-3 border-b border-subtle px-4 py-3.5 hover:bg-hover pressable sm:px-5"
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
                  {{ queue && ticket.status==='open' && Date.now()-Date.parse(ticket.createdAt)>=86400000 ? '已等满 24 小时' : ticketStatusLabel(ticket.status) }}
                </span>
                <time
                  :datetime="ticket.createdAt"
                  class="ml-auto shrink-0 text-xs tabular-nums text-ink-muted"
                >
                  {{ formatRelativeTime(ticket.createdAt) }}
                </time>
              </div>
              <p class="mt-1.5 truncate text-[15px] font-medium text-ink">
                <span>{{ ticket.title }}</span>
                <span v-if="ticket.content" class="mt-1 block truncate text-sm font-normal text-ink-secondary">{{ ticket.content }}</span>
              </p>
            </div>
            <AppSvgIcon
              name="chevronRight"
              :size="15"
              class="mt-1 shrink-0 text-ink-muted"
            />
          </RouterLink>
        </li>
      </ul>

      <div v-if="hasMore" class="px-4 pb-6 text-center">
        <button
          type="button"
          class="btn-secondary !py-1.5 text-xs"
          :disabled="loadingMore"
          @click="loadMore"
        >
          {{ loadingMore ? "加载中…" : "加载更多" }}
        </button>
      </div>
    </template>

    <div v-else class="px-4 py-6">
      <EmptyState :text="emptyText" icon="file" />
    </div>
    <CampusView v-if="!staff && !reports" appeals />
  </div>
</template>
