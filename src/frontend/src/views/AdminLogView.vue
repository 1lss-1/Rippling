<!--
  管理日志页（/admin-log — Elk 紧凑分割行 + Collapse 详情折叠）
-->
<script setup lang="ts">
import { onMounted, ref, shallowRef } from "vue";
import AppSvgIcon from "../components/layout/AppSvgIcon.vue";
import {HANDLE_ACTION_LABELS,TICKET_TYPE_LABELS} from "../utils/ticket";
import FeedSkeleton from "../components/common/FeedSkeleton.vue";
import EmptyState from "../components/common/EmptyState.vue";
import ErrorState from "../components/common/ErrorState.vue";
import { listAdminLogs } from "../api/adminLog";
import { formatDateTime } from "../utils/format";
import type { AdminLogInfo } from "../types";

const PAGE_SIZE = 30;

const loading = shallowRef(true);
const error = shallowRef(false);
const logs = ref<AdminLogInfo[]>([]);
const loadingMore = shallowRef(false);
const hasMore = shallowRef(true);

const actions:Record<string,string>={
  edit_permissions:"调整了账号权限",ban_user:"封禁了账号",unban_user:"解除了账号封禁",
  reset_violations:"重置了违规次数",execute_sql:"查询了数据库",handle_ticket:"处理了工单",
  已保留:"保留了被举报的内容",已撤下:"撤下了被举报的内容",已交复审:"将举报交给另一位管理员复审",
  保留内容:"保留了被举报的内容",提交复审:"将举报交给另一位管理员复审",撤下内容:"撤下了被举报的内容",
  恢复内容:"通过申诉并恢复了内容",维持撤下:"驳回申诉，维持撤下",处理反馈:"回复并办结了反馈",
  发布首页公告:"发布了首页公告",取消首页公告:"取消了首页公告展示",限时封禁:"限时封禁了账号",解除封禁:"解除了限时封禁"
};
function describe(log:AdminLogInfo){
  let info:Record<string,unknown>={};
  try {const data=JSON.parse(log.detail||"{}");if(data&&typeof data==="object")info=data}catch{/* 老记录没有结构化详情 */}
  const verb=Object.hasOwn(actions,log.action)?actions[log.action]:/^[一-龥]/.test(log.action)?log.action:"完成了一项管理操作";
  const subject=log.subject?(log.targetType==="user"?" @"+log.subject:"「"+log.subject+"」"):"";
  if(log.action==="handle_ticket"){
    const type=String(info.type),action=String(info.action);
    const task=Object.hasOwn(TICKET_TYPE_LABELS,type)?TICKET_TYPE_LABELS[type]:"工单";
    const decision=Object.hasOwn(HANDLE_ACTION_LABELS,action)?HANDLE_ACTION_LABELS[action]:"已处理";
    return task+" · "+decision;
  }
  const duration=typeof info.hours==="number"&&info.hours>0?"，时长 "+(info.hours%24?info.hours+" 小时":info.hours/24+" 天"):"";
  return verb+subject+duration;
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = false;
  try {
    logs.value = await listAdminLogs({ limit: PAGE_SIZE, offset: 0 });
    hasMore.value = logs.value.length >= PAGE_SIZE;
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
    const more = await listAdminLogs({ limit: PAGE_SIZE, offset: logs.value.length });
    logs.value = [...logs.value, ...more];
    hasMore.value = more.length >= PAGE_SIZE;
  } catch {
    // client.ts 已自动 Toast
  } finally {
    loadingMore.value = false;
  }
}

onMounted(() => {
  void load();
});
</script>

<template>
  <div>
    <p class="border-b border-subtle bg-canvas-soft px-4 py-2.5 text-xs text-ink-muted sm:px-5">
      按操作时间从新到旧排列，仅授权管理员可见。
    </p>

    <FeedSkeleton v-if="loading" variant="elk" :count="6" />
    <div v-else-if="error" class="px-4 py-6">
      <ErrorState @retry="load" />
    </div>

    <template v-else>
      <div v-if="logs.length > 0" class="pb-8">
        <article
          v-for="log in logs"
          :key="log.id"
          class="border-b border-subtle px-4 py-3.5 sm:px-5"
        >
          <div class="flex items-center gap-2 text-sm">
            <AppSvgIcon name="shield" :size="16" class="shrink-0 text-primary"/>
            <strong class="truncate">{{ log.adminUsername || "系统" }}</strong>
            <time class="ml-auto shrink-0 text-xs text-ink-muted" :datetime="log.createdAt">{{ formatDateTime(log.createdAt) }}</time>
          </div>
          <p class="mt-1.5 pl-6 text-[15px] leading-6 break-words">{{ describe(log) }}</p>
        </article>

        <!-- 加载更多 -->
        <div class="py-4 text-center">
          <button
            v-if="hasMore"
            type="button"
            class="btn-secondary !py-1.5 text-xs"
            :disabled="loadingMore"
            @click="loadMore"
          >
            {{ loadingMore ? "加载中…" : "加载更多" }}
          </button>
          <span v-else class="text-xs text-ink-muted">已经到底啦</span>
        </div>
      </div>

      <div v-else class="px-4 py-6">
        <EmptyState text="暂无管理日志" icon="shield" />
      </div>
    </template>
  </div>
</template>
