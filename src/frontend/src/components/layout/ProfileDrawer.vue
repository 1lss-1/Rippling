<script setup lang="ts">
import {useSeason} from '../../stores/season'
const season = useSeason()
import Scenery from '../season/Scenery.vue'
import {useStaff} from "../../composables/useStaff";
const staff=useStaff();
import {useThemeStore} from "../../stores/theme";
const theme=useThemeStore();
import {
  DialogRoot,
  DialogTrigger,
  DialogPortal,
  DialogOverlay,
  DialogContent,
  DialogTitle,
  DialogClose,
} from "reka-ui";
import { ref, watch } from "vue";
import { useRoute } from "vue-router";
import AppSvgIcon from "./AppSvgIcon.vue";
import UserAvatar from "../user/UserAvatar.vue";
import { useAuthStore } from "../../stores/auth";
const auth = useAuthStore(),
  opened = ref(false),
  route = useRoute();
watch(
  () => route.fullPath,
  () => (opened.value = false),
);
</script>
<template>
  <DialogRoot v-model:open="opened">
    <DialogTrigger class="shrink-0 rounded-full" aria-label="个人菜单">
      <UserAvatar class="ring-1 ring-black/5" :name="auth.username || '同学'" :src="auth.session?.user?.image" size="md" />
    </DialogTrigger>
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[80] bg-black/30" />
      <DialogContent
        :aria-describedby="undefined"
        class="drawer fixed inset-y-0 left-0 z-[81] w-[min(85vw,320px)] overflow-auto bg-canvas p-5 text-ink shadow-xl"
        style="padding-top: calc(1rem + env(safe-area-inset-top, 0px))"
      >
        <DialogClose class="flex h-10 w-10 items-center" aria-label="返回"><AppSvgIcon name="back" /></DialogClose>
        <div class="mt-3 flex flex-col items-start gap-3 text-xl border-b border-subtle pb-5">
          <UserAvatar
            :name="auth.username || '同学'"
            :src="auth.session?.user?.image"
            size="2xl"
          />
          <DialogTitle class="truncate font-semibold">{{
            auth.username
          }}</DialogTitle>
        </div>
        <div v-if="season.active" class="mt-4 relative aspect-[3/1] overflow-hidden rounded-xl"><Scenery :card="season.active"/></div>
        <nav
          class="mt-2 flex flex-col"
          aria-label="个人快捷入口"
        >
          <RouterLink
            v-for="[label, to, icon] in [
              ['我的主页', '/profile', 'user'],
              ['我的关注', '/user/' + auth.userId + '/following', 'users'],
              ['我的粉丝', '/user/' + auth.userId + '/followers', 'heart'],
              ['我的收藏', '/saved', 'bookmark'],
              ...(staff===undefined?[]:staff?[['管理工作台','/admin','shield']]:[['反馈中心','/tickets','file']]),
              ['校园应用', '/apps', 'blocks'],
              ['设置', '/settings', 'settings'],
            ]"
            :key="to"
            :to="to"
            class="flex items-center gap-5 py-4 text-lg font-semibold hover:text-primary"
            ><AppSvgIcon :name="icon" />{{ label }}</RouterLink
          >
        </nav>
        <button class="flex items-center gap-5 border-t border-subtle w-full py-4 font-semibold" @click="theme.setPreset(theme.preset==='dark'?'light':'dark')">
          <AppSvgIcon :name="theme.preset==='dark'?'sun':'moon'"/>{{theme.preset==='dark'?'日间模式':'夜间模式'}}
        </button>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
<style scoped>
@media (prefers-reduced-motion: no-preference) {
  .drawer[data-state="open"] {
    animation: enter-menu 0.2s ease-out;
  }
}
@keyframes enter-menu {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(0);
  }
}
</style>
