<!--
  中栏吸顶半透明顶栏（52px）

  特点：
    - 贴合中栏宽度，backdrop-blur-md + 1px 底部分割线
    - 随 Elk / Memos 视觉模式自动匹配半透明底色
    - 左侧：返回按钮或当前页标题（18px/24px font-semibold）
    - 右侧：首页搜索入口（保留 data-tour="header-search"）、布局切换
-->
<script setup lang="ts">
import ProfileDrawer from "./ProfileDrawer.vue";
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AppSvgIcon from "./AppSvgIcon.vue";
import { useAuthStore } from "../../stores/auth";
import { useNotificationStore } from "../../stores/notification";
import { useThemeStore } from "../../stores/theme";

const props = withDefaults(
  defineProps<{
    surface?: "elk" | "memos";
  }>(),
  { surface: "elk" }
);

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const theme = useThemeStore();
const notification = useNotificationStore();


const isHome = computed(() => route.name === "home");
const primary = computed(() => ["/", "/search", "/profile", "/blocks", "/apps", "/notifications"].includes(route.path));
const isProfile = computed(() => route.name === "profile");

const profilePage = computed(() => isProfile.value || route.name === "user-profile");
const aboveCover = ref(true);
watch(profilePage, (active, _, cleanup) => {
  if (!active) return;
  const update = () => { aboveCover.value = window.scrollY < 48; };
  update();
  window.addEventListener("scroll", update, { passive: true });
  cleanup(() => window.removeEventListener("scroll", update));
}, { immediate: true });

import {settingsPage} from '../../utils/settings'
const title = computed(() => (route.name==='settings'?settingsPage(route.hash)?.title:undefined) ?? (route.meta.title as string) ?? theme.siteName);

/** 半透明毛玻璃顶栏背景：跟随主画布（Elk）或柔和画布（Memos） */
const headerBgStyle = computed(() => ({
  backgroundColor:
    props.surface === "memos"
      ? "color-mix(in srgb, var(--bg-canvas-soft) 86%, transparent)"
      : "color-mix(in srgb, var(--bg-canvas) 84%, transparent)",
}));

function goBack(): void {
  if(route.name==="settings" && route.hash && !history.state?.back){void router.replace("/settings");return}
  if (isProfile.value) { if(history.state?.back==="/") router.back(); else void router.replace("/"); return; }
  if (["/review","/tickets","/cases"].includes(route.path)) {
    if (history.state?.back) router.back();
    else void router.replace(route.path==="/review"?"/admin":"/profile");
    return;
  }
  if (route.name==="maintenance" && history.state?.back!=="/admin") { void router.replace("/admin"); return; }
  if (window.history.state?.back || (isHome.value && window.history.length>1)) {
    router.back();
  } else {
    if (!isHome.value) void router.replace("/");
  }
}
</script>

<template>
  <header
    class="sticky top-0 z-30 border-b border-subtle backdrop-blur-md"
    :class="{ 'cover-toolbar': profilePage && aboveCover }"
    :style="headerBgStyle" style="padding-top:env(safe-area-inset-top,0px)"
  >
    <div class="flex h-[52px] items-center" :class="primary ? 'pl-3 pr-1 gap-2' : 'gap-2 px-3 sm:px-5'">
      <!-- 返回按钮 -->
      <button v-if="!primary || !auth.isLoggedIn" type="button"
        class="-ml-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink hover:bg-hover pressable"
        aria-label="返回" data-tour="return"
        @click="goBack"
      >
        <AppSvgIcon name="back" :size="20" />
      </button>

      <ProfileDrawer v-if="primary && auth.isLoggedIn" />
      <h1 v-if="isHome && !auth.isLoggedIn" class="md:sr-only shrink-0">
        <img src="../../assets/school.svg" alt="人大附中深圳学校" width="36" height="36" />
      </h1>

      <!-- 其余页面标题 -->
      <h1 v-else-if="!isHome" class="truncate text-[18px] font-semibold leading-6 text-ink">
        {{ title }}
      </h1>

      <div v-if="!isHome" class="flex-1" />

      <div v-if="isHome" id="feed-tools" class="flex min-w-0 flex-1 items-center" />
      <!-- 右侧：首页搜索入口（保留 data-tour="header-search" 供使用引导定位） -->
      <RouterLink
        v-if="isHome || profilePage"
        to="/search"
        data-tour="header-search"
        :class="profilePage ? 'flex' : 'hidden md:flex'"
        class="h-9 w-9 items-center justify-center rounded-full text-ink-secondary hover:bg-hover hover:text-ink pressable"
        aria-label="搜索"
      >
        <AppSvgIcon name="search" :size="19" />
      </RouterLink>

      <!-- 个人页通知入口，手机首页已有底栏消息 -->
      <RouterLink
        v-if="isProfile"
        to="/notifications"
        class="relative flex h-9 w-9 items-center justify-center rounded-full text-ink-secondary hover:bg-hover hover:text-ink pressable"
        aria-label="通知"
      >
        <AppSvgIcon name="bell" :size="19" />
        <span
          v-if="notification.hasUnread"
          class="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent-warm"
        />
      </RouterLink>
    </div>
  </header>
</template>
