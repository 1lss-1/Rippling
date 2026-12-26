<script setup lang="ts">
defineProps<{name:string}>()
</script>
<template>
<svg class="flight" aria-hidden="true" viewBox="0 0 32 32" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
  <g v-if="name==='home'" transform="rotate(32 16 16)">
    <path fill="currentColor" stroke="none" d="M16 1Q18 2 18.2 7L19 12 30 19V22L19 19 18 25 22 28V30L16 29 10 30V28L14 25 13 19 2 22V19L13 12 14 6Q14 2 16 1"/>
    <path d="M16 8v4" stroke="#112145"/>
  </g>
  <g v-else-if="name==='search'">
    <circle cx="14" cy="14" r="11"/><path d="M22 22l7 7M14 14L23 5M20 14a6 6 0 1 1-6-6"/>
    <circle cx="14" cy="14" r="1.6" fill="currentColor"/>
  </g>
  <g v-else-if="name==='blocks'" fill="currentColor" stroke="none">
    <path v-for="x in [6,16,26]" :key="x" :transform="'translate('+x+' '+(x===16?2:12)+')'" d="M0 0L6 14 0 11-6 14Z"/>
    <path d="M16 18v8M6 28v2M26 28v2" stroke="currentColor"/>
  </g>
  <g v-else transform="rotate(-38 16 16)">
    <path d="M11 15h10v9H11zM2 16h9v7H2zM21 16h9v7H21zM6.5 16v7M25.5 16v7M14 24v3h4v-3"/>
    <path d="M12 11q4-4 8 0M8 7q8-8 16 0"/>
  </g>
</svg>
</template>
