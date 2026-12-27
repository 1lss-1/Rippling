<script setup lang="ts">
import AgentPanel from "../components/admin/AgentPanel.vue";
import { computed, onMounted, shallowRef } from "vue";
import CampusView from "./CampusView.vue";
import TicketListView from "./TicketListView.vue";
import { useRoute,useRouter } from "vue-router";
import FeedSkeleton from "../components/common/FeedSkeleton.vue";
import AppTabs, { type TabOption } from "../components/common/AppTabs.vue";
import AdminSummaryPanel from "../components/admin/AdminSummaryPanel.vue";
import ClubGrant from "../components/ClubGrant.vue";
import {buildTourSteps,startTour} from "../utils/onboarding";
async function replay(){startTour(await buildTourSteps(true))}
import Announcement from "../components/admin/Announcement.vue";
import Suspensions from "../components/admin/Suspensions.vue";
import AdminUserPanel from "../components/admin/AdminUserPanel.vue";
import AdminDatabasePanel from "../components/admin/AdminDatabasePanel.vue";
import AdminArchivePanel from "../components/admin/AdminArchivePanel.vue";
import { getMyPermissions } from "../utils/myPermissions";
import {
  hasPermission, PERM_VIEW_ADMIN_LOG, PERM_VIEW_TICKET,
  PERM_ACCESS_ADMIN_PANEL, PERM_DELETE_OTHERS_POST,
  PERM_EDIT_OTHERS_PERMISSION,
  PERM_VIEW_DATABASE,
  PERM_EDIT_DATABASE,
} from "../utils/permission";
import { showToast } from "../utils/toast";

import {apiGet} from "../api/client";
type Workload={posts:number;other:number;tickets:number;privacy?:number;overdue?:number;resolved?:number;withinDay?:number};
const workload=shallowRef<Workload>();
const unavailable=shallowRef(false);
const rate=computed(()=>workload.value?.resolved ? Math.round(100*(workload.value.withinDay??0)/workload.value.resolved):null);
let request=0;
async function refresh(){
  const current=++request;
  unavailable.value=false;
  try{
    const result=await apiGet<Workload>("/api/campus/workload",{silentError:true});
    if(current===request && Number.isInteger(result?.posts))workload.value=result;
  }catch{if(current===request)unavailable.value=true}
}
const route=useRoute();
const canTicket=shallowRef(false);
const canReview = shallowRef(false);
const canViewLog = shallowRef(false);
const router = useRouter();

const permReady = shallowRef(false);
const allowed = shallowRef(false);

const canManageUsers = shallowRef(false);
const canViewDatabase = shallowRef(false);
const canEditDatabase = shallowRef(false);

const TABS = [
  { key: "reports", label: "举报处理", needViewDb:false },
  { key: "tickets", label: "工单处理", needViewDb:false },
  { key: "notice", label: "首页公告", needViewDb: false },
  { key: "users", label: "用户管理", needViewDb: false },
  { key: "agents", label: "个人 Agent", needViewDb:false },
  { key: "summary", label: "统计", needViewDb:false },
  { key: "database", label: "数据库", needViewDb: true },
  { key: "archive", label: "归档查看", needViewDb: true },
] as const;

type TabKey = (typeof TABS)[number]["key"];


const tabOptions = computed<TabOption[]>(() =>
  TABS.filter((tab) => (tab.key!=="agents"||canReview.value) && (tab.key!=="reports"||canReview.value||canTicket.value) && (tab.key!=="tickets"||canTicket.value) && (tab.key!=="notice" || canReview.value) && (!tab.needViewDb || canViewDatabase.value) && (tab.key !== "users" || canManageUsers.value || canReview.value)).map((tab) => ({
    value: tab.key,
    label: tab.label,
    count:!workload.value?undefined:tab.key==="reports"?workload.value.posts+workload.value.other:
      tab.key==="tickets"?workload.value.tickets:undefined,
  }))
);

const activeTab=computed<TabKey>(()=>(tabOptions.value.find(t=>t.value===route.query.tab)??tabOptions.value[0]).value as TabKey);
function onTabChange(val: string): void {
  if (tabOptions.value.some((t) => t.value === val)) {
    void router.replace({path:"/admin",query:{tab:val}});
  }
}

const PANELS: Record<TabKey, unknown> = {
  reports:CampusView, tickets:TicketListView,
  summary: AdminSummaryPanel,
  notice: Announcement,
  users: Suspensions, agents:AgentPanel,
  database: AdminDatabasePanel,
  archive: AdminArchivePanel,
};

onMounted(async () => {
  const mask = await getMyPermissions();

  if (!hasPermission(mask, PERM_ACCESS_ADMIN_PANEL)) {
    showToast("无权访问管理面板", "error");
    void router.replace("/");
    return;
  }

  canReview.value = hasPermission(mask, PERM_DELETE_OTHERS_POST);
  canTicket.value=hasPermission(mask,PERM_VIEW_TICKET);
  allowed.value = true;
  canViewLog.value = hasPermission(mask, PERM_VIEW_ADMIN_LOG);
  canManageUsers.value = hasPermission(mask, PERM_EDIT_OTHERS_PERMISSION);
  canViewDatabase.value = hasPermission(mask, PERM_VIEW_DATABASE);
  canEditDatabase.value = hasPermission(mask, PERM_EDIT_DATABASE);
  permReady.value = true;
  void refresh();
});
</script>

<template>
  <div>
    <FeedSkeleton v-if="!permReady || !allowed" variant="elk" :count="5" />

    <template v-else>
      <header class="flex items-center gap-3 px-4 py-3 text-xs">
        <strong class="mr-auto text-primary">{{ canViewDatabase ? "超级管理员" : "内容管理员" }}</strong>
        <button v-if="canReview" class="text-ink-muted" @click="replay">使用引导</button>
        <RouterLink v-if="canViewDatabase" data-tour="maintenance-entry" to="/maintenance">系统维护</RouterLink>
        <RouterLink v-if="canViewLog" class="rounded-full border border-strong px-3 py-1.5 font-semibold" to="/admin-log">操作记录</RouterLink>
      </header>
      <div data-tour="admin-tabs" class="bg-canvas" :class="{paired:canReview&&canTicket}">
        <AppTabs
          :model-value="activeTab"
          :items="tabOptions"
          variant="underline"
          aria-label="管理工作台栏目"
          @update:model-value="onTabChange"
        />
      </div>

      <section v-if="['reports','tickets','summary'].includes(activeTab)" class="px-4 pt-4" aria-label="工作台概览">
        <button v-if="unavailable" class="text-sm text-primary" @click="refresh">待办统计加载失败 · 重试</button>
        <div v-else-if="workload && workload.resolved!=null" class="rounded-2xl border border-subtle p-4">
          <div class="flex items-center justify-between text-sm">
            <strong class="text-base">当前待办</strong>
            <span :class="workload.overdue?'text-danger':'text-ink-muted'">{{ workload.overdue ? workload.overdue+' 项已等满 24 小时' : '暂无超时待办' }}</span>
          </div>
          <div class="mt-3 grid gap-2" :class="canReview&&canTicket?'grid-cols-3':canReview?'grid-cols-2':'grid-cols-1'">
            <RouterLink v-if="canReview" replace to="/admin?tab=reports&group=posts" class="stat">内容举报<b>{{workload.posts}}</b></RouterLink>
            <RouterLink v-if="canReview" replace to="/admin?tab=reports&filter=privacy" class="stat" :class="{'text-danger':workload.privacy}">其中涉隐私<b>{{workload.privacy}}</b></RouterLink>
            <RouterLink v-if="canTicket" replace to="/admin?tab=tickets" class="stat">待回工单<b>{{workload.tickets}}</b></RouterLink>
          </div>
          <RouterLink v-if="canTicket" replace to="/admin?tab=reports&group=other" class="mt-2 flex items-center justify-between text-sm text-primary">私信等举报<span>{{workload.other}} 项 ›</span></RouterLink>
          <div class="mt-3 border-t border-subtle pt-3 text-xs text-ink-muted">
            <div class="flex justify-between"><span>近 7 天团队办结 {{workload.resolved}} 项</span><span v-if="rate!=null">24 小时内办结 {{rate}}%</span></div>
            <div v-if="rate!=null" class="mt-2 h-1.5 overflow-hidden rounded-full bg-hover"><div class="h-full bg-primary rounded-full" :style="{width:rate+'%'}"></div></div>
          </div>
        </div>
      </section>
      <div data-tour="admin-panel" class="pb-10">
        <TicketListView v-if="activeTab==='reports' && !canReview && canTicket" staff reports @refresh="refresh" />
        <CampusView v-else-if="activeTab==='reports'" :moderating="true" :other-reports="canTicket" :other-count="workload?.other" @refresh="refresh" />
        <TicketListView v-else-if="activeTab==='tickets'" key="feedback" staff @refresh="refresh" />
        <AdminDatabasePanel v-else-if="activeTab==='database'" :can-query="canEditDatabase"/>
        <component v-else :is="PANELS[activeTab]" :key="activeTab" />
        <div v-if="canManageUsers && activeTab==='users'" class="p-4"><details><summary class="font-bold cursor-pointer mb-3">账号与全站权限</summary><AdminUserPanel :can-manage="true" /><ClubGrant /></details></div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.stat{display:grid;gap:4px;background:var(--bg-hover);padding:10px;border-radius:12px;font-size:13px}
.stat b{font-size:22px;line-height:1.2;font-variant-numeric:tabular-nums}
.stat:hover{box-shadow:inset 0 0 0 1px #1d9bf0}
.paired :deep([role=tablist]) {flex-wrap:wrap;gap:0;padding:0;justify-content:space-evenly}
.paired :deep([role=tab]) {padding:10px 5px;font-size:13px;flex:1 0 auto}
.paired :deep([role=tab]:nth-child(-n+2)) {flex:0 0 50%;font-size:16px;font-weight:700;border-bottom:1px solid var(--border-subtle)}
.paired :deep([role=tab]:nth-child(-n+2) span:nth-child(2)) {color:var(--text-primary);font-size:13px}
@media(max-width:350px){.paired :deep([role=tab]){font-size:12px;padding-inline:2px}}
</style>
