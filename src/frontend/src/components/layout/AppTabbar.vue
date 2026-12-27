<!--
  移动端底部导航栏（仅 <768px 显示，平板与桌面由 AppSidebar 承载）

  5 项核心入口：主页 / 搜索 / 我的主页 / 社区 / 消息
  保留 data-tour="tabbar" 供首次使用引导定位。
-->
<script setup lang="ts">
import FlightIcon from "../season/FlightIcon.vue"
import {useSeason} from "../../stores/season"
const season=useSeason()
import { computed } from "vue";
import { useRoute } from "vue-router";
import AppSvgIcon from "./AppSvgIcon.vue";
import { useNotificationStore } from "../../stores/notification";
import { resolveActiveNav, type NavTabName } from "../../utils/navActive";

const TABS: ReadonlyArray<{
  name: NavTabName;
  path: string;
  label: string;
  icon: string;
}> = [
  { name: "home", path: "/", label: "主页", icon: "home" },
  { name: "search", path: "/search", label: "搜索", icon: "search" },
  { name: "profile", path: "/profile", label: "我的主页", icon: "user" },
  { name: "blocks", path: "/blocks", label: "社区", icon: "blocks" },
  { name: "notifications", path: "/notifications", label: "消息", icon: "bell" },
];

const route = useRoute();
const notification = useNotificationStore();

const activeTab = computed<NavTabName | null>(() => route.path==="/apps"?"blocks":resolveActiveNav(route.path));

</script>

<template>
  <nav
    data-tour="tabbar"
    class="fixed inset-x-0 bottom-0 z-40 border-t border-subtle backdrop-blur-md md:hidden"
    style="
      background-color: color-mix(in srgb, var(--bg-surface) 92%, transparent);
      padding-bottom: env(safe-area-inset-bottom);
    "
    aria-label="底部导航"
  >
    <div class="grid grid-cols-5">
      <RouterLink
        v-for="tab in TABS"
        :key="tab.name"
        :to="tab.path" :data-tour-nav="tab.name" :data-tour="tab.name==='profile'?'my-home':undefined"
        class="flex flex-col items-center justify-center h-[52px] text-ink pressable"
        :aria-label="tab.label"
        :aria-current="activeTab === tab.name ? 'page' : undefined"
      >
        <span class="relative flex items-center justify-center">
          <FlightIcon v-if="season.active?.scene==='stage' && tab.name!=='profile'" :name="tab.name"/>
          <AppSvgIcon v-else :name="tab.icon"  :size="20" />
          <span
            v-if="tab.name === 'notifications' && notification.hasUnread"
            class="absolute -right-1 -top-0.5 h-1.5 w-1.5 rounded-full bg-primary"
          />
        </span>
        <span :class="season.active?.scene==='stage'?'nav-caption':'sr-only'">{{ tab.name==='profile'?'我的':tab.label }}</span>
      </RouterLink>
    </div>
  </nav>
</template>
