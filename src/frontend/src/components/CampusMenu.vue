<script setup lang="ts">
import { onMounted, ref } from "vue";
import { apiGet } from "../api/client";
const me = ref<{
  clubs: { id: string; name: string }[];
  admin:boolean;
  review: boolean;
  maintenance: boolean;
}>();
onMounted(async () => {
  try {
    me.value = await apiGet("/api/campus/me");
  } catch {
    /* 默认隐藏 */
  }
});
</script>
<template>
  <div class="profile-links flex flex-col border-y border-subtle px-4">
    <RouterLink to="/saved">我的收藏</RouterLink>
    <RouterLink to="/timeline">校园档案</RouterLink>
    <RouterLink v-if="me && !me.admin && !me.review && !me.maintenance" to="/tickets">反馈中心</RouterLink>
    <RouterLink to="/clubs">社团认证与创建社区</RouterLink>
    <RouterLink
      data-tour="club-entry"
      v-for="club in me?.clubs"
      :key="club.id"
      :to="'/block/' + club.id"
      class="font-semibold text-primary"
      >管理我的社团 · {{ club.name }}</RouterLink
    >
  </div>
</template>
