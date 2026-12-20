<script setup lang="ts">
import ClubGrant from "./ClubGrant.vue";
import { onMounted, ref } from "vue";
import { apiGet } from "../api/client";
const me = ref<{
  clubs: { id: string; name: string }[];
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
  <div class="flex flex-col gap-4 px-4 py-4 text-sm">
    <RouterLink to="/saved">我的收藏</RouterLink>
    <RouterLink to="/cases">举报与申诉</RouterLink>
    <RouterLink to="/clubs">社团认证与建吧</RouterLink>
    <ClubGrant v-if="me?.maintenance" />
    <RouterLink
      data-tour="review-entry"
      v-if="me?.review"
      class="font-semibold text-primary"
      to="/review"
      >开始审核</RouterLink
    >
    <RouterLink
      data-tour="club-entry"
      v-for="club in me?.clubs"
      :key="club.id"
      :to="'/block/' + club.id"
      class="font-semibold text-primary"
      >管理我的社团 · {{ club.name }}</RouterLink
    >
    <RouterLink
      data-tour="maintenance-entry"
      v-if="me?.maintenance"
      to="/maintenance"
      class="font-semibold text-primary"
      >维护中心</RouterLink
    >
  </div>
</template>
