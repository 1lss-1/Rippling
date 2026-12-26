<script setup lang="ts">
import { useRoute } from "vue-router";
const route=useRoute();
</script>
<template>
  <nav class="flex border-b border-subtle" aria-label="反馈中心">
    <RouterLink replace v-for="[label,to] in [['我的反馈','/tickets'],['我的举报','/cases']]" :key="to" :to="to"
      class="flex-1 py-3 text-center text-sm font-semibold hover:bg-hover"
      :class="route.path===to?'border-b-[3px] border-current text-ink':'text-ink-muted'">{{ label }}</RouterLink>
  </nav>
</template>
