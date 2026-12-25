<script setup lang="ts">
import { computed } from "vue";
const props = defineProps<{ objectKey: string }>();
const url = computed(() => "/api/image?key=" + encodeURIComponent(props.objectKey));
</script>
<template>
  <a v-if="objectKey.startsWith('evidence/')" :href="url" target="_blank" rel="noopener noreferrer" class="block py-2 text-sm text-primary">
    <img :src="url" loading="lazy" alt="反馈截图" class="mb-1 max-h-52 rounded-xl border border-subtle" />
    查看原图
  </a>
</template>
