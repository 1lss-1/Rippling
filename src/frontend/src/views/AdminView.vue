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
const workload=shallowRef<{posts:number;other:number;tickets:number}>();
let request=0;
async function refresh(){
  const current=++request;
  try{
    const result=await apiGet<{posts:number;other:number;tickets:number}>("/api/campus/workload",{silentError:true});
    if(current===request && Number.isInteger(result?.posts))workload.value=result;
  }catch{if(current===request)workload.value=undefined}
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
  TABS.filter((tab) => (tab.key!=="agents"||canReview.value) && (tab.key!=="reports"||canReview.value) && (tab.key!=="tickets"||canTicket.value) && (tab.key!=="notice" || canReview.value) && (!tab.needViewDb || canViewDatabase.value) && (tab.key !== "users" || canManageUsers.value || canReview.value)).map((tab) => ({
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

      <div data-tour="admin-panel" class="pb-10">
        <CampusView v-if="activeTab==='reports'" :moderating="true" :other-reports="canTicket" :other-count="workload?.other" @refresh="refresh" />
        <TicketListView v-else-if="activeTab==='tickets'" staff @refresh="refresh" />
        <AdminDatabasePanel v-else-if="activeTab==='database'" :can-query="canEditDatabase"/>
        <component v-else :is="PANELS[activeTab]" :key="activeTab" />
        <div v-if="canManageUsers && activeTab==='users'" class="p-4"><details><summary class="font-bold cursor-pointer mb-3">账号与全站权限</summary><AdminUserPanel :can-manage="true" /><ClubGrant /></details></div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.paired :deep([role=tablist]) {flex-wrap:wrap;gap:0;padding:0;justify-content:space-evenly}
.paired :deep([role=tab]) {padding:10px 5px;font-size:13px;flex:1 0 auto}
.paired :deep([role=tab]:nth-child(-n+2)) {flex:0 0 50%;font-size:16px;font-weight:700;border-bottom:1px solid var(--border-subtle)}
.paired :deep([role=tab]:nth-child(-n+2) span:nth-child(2)) {color:var(--text-primary);font-size:13px}
@media(max-width:350px){.paired :deep([role=tab]){font-size:12px;padding-inline:2px}}
</style>
