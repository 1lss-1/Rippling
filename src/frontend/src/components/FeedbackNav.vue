<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { getMyPermissions } from "../utils/myPermissions";
import { hasPermission, PERM_VIEW_TICKET, PERM_ACCESS_ADMIN_PANEL, PERM_DELETE_OTHERS_POST } from "../utils/permission";

const route = useRoute();
const permissions = ref("0");
onMounted(async () => { permissions.value = await getMyPermissions(); });
const sections = computed(() => {
  const links = [["我的反馈", "/tickets"], ["内容举报", "/cases"]];
  if (hasPermission(permissions.value, PERM_VIEW_TICKET)) links.push(["工单处理", "/tickets?queue=open"]);
  if (hasPermission(permissions.value, PERM_ACCESS_ADMIN_PANEL) && hasPermission(permissions.value, PERM_DELETE_OTHERS_POST))
    links.push(["内容审核", "/review"]);
  return links;
});
</script>
<template>
  <nav class="flex border-b border-subtle" aria-label="反馈中心">
    <RouterLink replace v-for="[label, to] in sections" :key="to" :to="to"
      class="flex-1 py-3 text-center text-sm font-semibold hover:bg-hover"
      :class="(route.query.queue ? to.includes('?queue') : route.path === to)
        ? 'border-b-[3px] border-current text-ink' : 'text-ink-muted'">{{ label }}</RouterLink>
  </nav>
</template>
