<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import { apiGet, apiPost } from "../api/client";
import { useAuthStore } from "../stores/auth";
const auth = useAuthStore();
const topics = ref<{ topic: string }[]>([]),
  text = ref("");
const open = defineModel<boolean>("open", { default:false });
const tag = computed(() => "#" + text.value.trim().replace(/^#/, ""));
const valid = computed(() => /^#[\p{L}\p{N}_]{1,20}$/u.test(tag.value));
async function load() {
  topics.value = await apiGet("/api/campus/topics");
}
async function change(topic: string, follow: boolean) {
  try {
    await apiPost("/api/campus/topics", { topic, follow });
    text.value = "";
    await load();
  } catch {
    /* API 提示 */
  }
}
onMounted(() => {
  if (auth.isLoggedIn) void load().catch(() => {});
});
</script>
<template>
  <nav class="flex border-b border-subtle text-[15px] text-ink-muted">
    <button
      :aria-pressed="!open && $route.path!=='/apps'"
      class="flex-1 py-3" :class="!open && $route.path!=='/apps' ? 'font-bold text-ink border-b-[3px] border-current' : ''"
      @click="$router.replace('/blocks')"
    >
      社区
    </button>
    <button
      :aria-pressed="open"
      class="flex-1 py-3" :class="open ? 'font-bold text-ink border-b-[3px] border-current' : ''"
      @click="open = true"
    >
      话题
    </button>
    <RouterLink replace :class="$route.path==='/apps'?'font-bold text-ink border-b-[3px] border-current':''" class="flex-1 py-3 text-center" to="/apps">校园应用</RouterLink>
  </nav>
  <section
    v-if="open"
    class="mb-4 space-y-3 rounded-xl bg-canvas-soft p-4 text-sm"
  >
    <input
      v-model="text"
      maxlength="21"
      aria-label="话题名称"
      placeholder="输入话题，例如 校园摄影"
      class="input-base"
    />
    <div v-if="valid" class="flex flex-wrap gap-4 text-primary">
      <RouterLink :to="{ path: '/search', query: { q: tag, type: 'post' } }"
        >搜索 {{ tag }}</RouterLink
      >
      <button v-if="auth.isLoggedIn" @click="change(tag, true)">关注</button>
    </div>
    <p class="text-xs text-ink-muted">
      在正文写入 #话题 即可参与，每帖最多三个。搜索只显示你能阅读的帖子。
    </p>
    <div v-for="t in topics" :key="t.topic" class="flex justify-between gap-2">
      <RouterLink
        :to="{ path: '/search', query: { q: t.topic, type: 'post' } }"
        class="break-all text-primary"
        >{{ t.topic }}</RouterLink
      >
      <button class="shrink-0" @click="change(t.topic, false)">取消关注</button>
    </div>
  </section>
</template>
