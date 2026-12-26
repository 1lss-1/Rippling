<script setup lang="ts">
import {useStaff} from "../composables/useStaff";
const staff=useStaff();
import AppSvgIcon from "../components/layout/AppSvgIcon.vue";
const groups = [
  { title: "校园交流", links: [
    ["校园投票", "chart", "/vote"],
    ["匿名留言", "heart", "/confession"],
    ["私信", "message", "/messages"],
  ] },
  { title: "校园服务", links: [
    ["反馈中心", "file", "/tickets", "意见反馈、举报、申诉与申请进度"],
    ["社团认证与创建社区", "users", "/clubs"],
    ["校园档案", "calendar", "/timeline", "查看历年校园档案"],
  ] },
] as const;
</script>

<template>
  <div data-tour="apps-list" class="campus-services pb-16">
    <section v-for="group in groups" :key="group.title">
      <h2 class="px-4 pb-2 pt-5 text-xl font-bold">{{ group.title }}</h2>
      <RouterLink v-for="[name,icon,to,note] in group.links.filter(link=>link[2]!=='/tickets'||staff===false)" :key="to" :to="to"
        class="flex min-h-14 items-center gap-4 border-b border-subtle px-4 py-3 hover:bg-hover pressable">
        <AppSvgIcon :name="icon" :size="23" />
        <span class="flex-1">{{ name }}<small v-if="note" class="block text-sm text-ink-muted">{{ note }}</small></span>
        <AppSvgIcon name="chevronRight" :size="18" class="text-ink-muted" />
      </RouterLink>
      <RouterLink v-if="staff && group.title==='校园服务'" to="/admin" class="flex items-center gap-4 px-4 py-4 font-semibold hover:bg-hover">
        <AppSvgIcon name="shield" :size="23"/>管理工作台
      </RouterLink>
    </section>
  </div>
</template>

<style scoped>
@media(prefers-reduced-motion:no-preference){
 .campus-services {animation: reveal .2s ease-out}
 @keyframes reveal {from {opacity:.4;transform:translateX(12px)}}
}
</style>
