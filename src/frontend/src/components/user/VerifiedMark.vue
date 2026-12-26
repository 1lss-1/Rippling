<script setup lang="ts">
import { computed } from "vue";
import type { PostAuthor } from "../../types";

const props = defineProps<{ role?: PostAuthor["verifiedRole"] }>();
const label = computed(() => props.role === "super" ? "超级管理员认证" : props.role === "admin" ? "管理员认证"
  : props.role === "leader" ? "社团团长认证" : "");
</script>

<template>
  <svg v-if="label" role="img" :aria-label="label" viewBox="0 0 24 24"
    class="verified-mark shrink-0" width="18" height="18">
    <title>{{ label }}</title>
    <path :fill="role==='super'?'#e7a900':'#1d9bf0'" d="M12 1q2 0 3.3 1.7 2.2-.6 3.7 1t1.4 3.5q2.6 1.2 2.6 4.8t-2.6 4.8q.1 2-1.4 3.5t-3.7 1Q14 23 12 23t-3.3-1.7q-2.2.6-3.7-1t-1.4-3.5Q1 15.6 1 12t2.6-4.8Q3.5 5.2 5 3.7t3.7-1Q10 1 12 1Z"/>
    <path d="m7.3 12.1 3.1 3.1 6.5-6.6" stroke="white" stroke-width="2.4"
      stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  </svg>
</template>
