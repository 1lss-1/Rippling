<!--
  管理面板页（克制工具页：下划线 AppTabs + KeepAlive 子面板）

  - 进入时校验 access_admin_panel 权限，无权限 Toast 提示并跳回首页
  - 保留 data-tour="admin-tabs" 与 KeepAlive 子面板缓存
-->
<script setup lang="ts">
import { computed, onMounted, shallowRef } from "vue";
import { useRouter } from "vue-router";
import FeedSkeleton from "../components/common/FeedSkeleton.vue";
import AppTabs, { type TabOption } from "../components/common/AppTabs.vue";
import AdminSummaryPanel from "../components/admin/AdminSummaryPanel.vue";
import ClubGrant from "../components/ClubGrant.vue";
import {buildTourSteps,startTour} from "../utils/onboarding";
async function replay(){startTour(await buildTourSteps())}
import Announcement from "../components/admin/Announcement.vue";
import Suspensions from "../components/admin/Suspensions.vue";
import AdminUserPanel from "../components/admin/AdminUserPanel.vue";
import AdminDatabasePanel from "../components/admin/AdminDatabasePanel.vue";
import AdminArchivePanel from "../components/admin/AdminArchivePanel.vue";
import { getMyPermissions } from "../utils/myPermissions";
import {
  hasPermission, PERM_VIEW_ADMIN_LOG,
  PERM_ACCESS_ADMIN_PANEL, PERM_DELETE_OTHERS_POST,
  PERM_EDIT_OTHERS_PERMISSION,
  PERM_VIEW_DATABASE,
  PERM_EDIT_DATABASE,
} from "../utils/permission";
import { showToast } from "../utils/toast";

const canReview = shallowRef(false);
const canViewLog = shallowRef(false);
const router = useRouter();

const permReady = shallowRef(false);
const allowed = shallowRef(false);

const canManageUsers = shallowRef(false);
const canViewDatabase = shallowRef(false);
const canEditDatabase = shallowRef(false);

const TABS = [
  { key: "summary", label: "概览", needViewDb: false },
  { key: "notice", label: "首页公告", needViewDb: false },
  { key: "students", label: "限时封禁", needViewDb: false },
  { key: "users", label: "用户管理", needViewDb: false },
  { key: "database", label: "数据库", needViewDb: true },
  { key: "archive", label: "归档查看", needViewDb: true },
] as const;

type TabKey = (typeof TABS)[number]["key"];
const activeTab = shallowRef<TabKey>("summary");

const tabOptions = computed<TabOption[]>(() =>
  TABS.filter((tab) => (!["students","notice"].includes(tab.key) || canReview.value) && (!tab.needViewDb || canViewDatabase.value) && (tab.key !== "users" || canManageUsers.value)).map((tab) => ({
    value: tab.key,
    label: tab.label,
  }))
);

function onTabChange(val: string): void {
  if (tabOptions.value.some((t) => t.value === val)) {
    activeTab.value = val as TabKey;
  }
}

const PANELS: Record<TabKey, unknown> = {
  summary: AdminSummaryPanel,
  notice: Announcement,
  students: Suspensions,
  users: AdminUserPanel,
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
  allowed.value = true;
  canViewLog.value = hasPermission(mask, PERM_VIEW_ADMIN_LOG);
  canManageUsers.value = hasPermission(mask, PERM_EDIT_OTHERS_PERMISSION);
  canViewDatabase.value = hasPermission(mask, PERM_VIEW_DATABASE);
  canEditDatabase.value = hasPermission(mask, PERM_EDIT_DATABASE);
  permReady.value = true;
});
</script>

<template>
  <div>
    <FeedSkeleton v-if="!permReady || !allowed" variant="elk" :count="5" />

    <template v-else>
      <header class="flex items-center justify-between px-4 py-4">
        <div><p class="text-xs font-semibold text-primary">{{ canViewDatabase ? "超级管理员" : "内容管理员" }}</p>
          <h1 class="mt-1 text-2xl font-bold">管理工作台</h1></div>
        <RouterLink v-if="canViewLog" class="rounded-full border border-strong px-4 py-2 text-sm font-bold" to="/admin-log">操作记录</RouterLink>
      </header>
      <nav class="flex flex-wrap gap-2 px-4 pb-3 text-sm font-bold">
        <RouterLink v-if="canReview" data-tour="review-entry" to="/review" class="rounded-full bg-[var(--text-primary)] px-4 py-2 text-[var(--bg-canvas)]">内容审核</RouterLink>
        <button v-if="canReview" class="rounded-full bg-hover px-4 py-2" @click="replay">使用引导</button>
        <RouterLink data-tour="feedback-entry" to="/tickets?queue=open" class="rounded-full bg-hover px-4 py-2">处理反馈</RouterLink>
        <RouterLink v-if="canViewDatabase" data-tour="maintenance-entry" to="/maintenance" class="rounded-full bg-hover px-4 py-2">系统维护</RouterLink>
      </nav>
      <div data-tour="admin-tabs" class="bg-canvas">
        <AppTabs
          :model-value="activeTab"
          :items="tabOptions"
          variant="underline"
          aria-label="管理面板栏目"
          @update:model-value="onTabChange"
        />
      </div>

      <!-- 子面板（KeepAlive 缓存已加载数据） -->
      <div class="pb-10">
        <KeepAlive>
          <component
            :is="PANELS[activeTab]"
            v-if="activeTab === 'users'"
            :can-manage="canManageUsers"
          />
          <component
            :is="PANELS[activeTab]"
            v-else-if="activeTab === 'database'"
            :can-query="canEditDatabase"
          />
          <component :is="PANELS[activeTab]" v-else :key="activeTab" />
        </KeepAlive>
        <div v-if="canManageUsers && activeTab==='users'" class="p-4"><ClubGrant /></div>
      </div>
    </template>
  </div>
</template>
