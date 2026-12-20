<script setup lang="ts">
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
      <UserAvatar
        :name="auth.username || '同学'"
        :src="auth.session?.user?.image"
        size="sm"
      />
    </DialogTrigger>
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[80] bg-black/30" />
      <DialogContent
        :aria-describedby="undefined"
        class="drawer fixed inset-y-0 left-0 z-[81] w-[min(85vw,320px)] overflow-auto bg-canvas p-5 text-ink shadow-xl"
        style="padding-top: calc(1rem + env(safe-area-inset-top, 0px))"
      >
        <DialogClose class="text-sm text-primary py-2">← 返回</DialogClose>
        <div class="mt-4 flex items-center gap-3 border-b border-subtle pb-5">
          <UserAvatar
            :name="auth.username || '同学'"
            :src="auth.session?.user?.image"
            size="2xl"
          />
          <DialogTitle class="truncate font-semibold">{{
            auth.username
          }}</DialogTitle>
        </div>
        <nav
          class="flex flex-col divide-y divide-[var(--border-subtle)]"
          aria-label="个人快捷入口"
        >
          <RouterLink
            v-for="[label, to] in [
              ['我的主页', '/profile'],
              ['我的关注', '/user/' + auth.userId + '/following'],
              ['我的粉丝', '/user/' + auth.userId + '/followers'],
              ['我的收藏', '/saved'],
              ['设置', '/settings'],
            ]"
            :key="to"
            :to="to"
            class="py-4 text-sm hover:text-primary"
            >{{ label }}</RouterLink
          >
        </nav>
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
