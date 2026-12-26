<!--
  板块目录卡片（适配 Elk 2 列轻量目录网格）

  无高饱和度彩虹徽章；极淡中性图标容器 + 板块名 + 一句话简介 + 成员数 + 申请入口。
-->
<script setup lang="ts">
import { useRouter } from "vue-router";
import AppSvgIcon from "../layout/AppSvgIcon.vue";
import type { BlockInfo } from "../../types";

const props = withDefaults(
  defineProps<{
    block: BlockInfo;
    mode?: "mine" | "recommend";
    applied?: boolean;
    applying?: boolean;
  }>(),
  { mode: "mine", applied: false, applying: false }
);

const emit = defineEmits<{ join: [] }>();
const hue = props.block.name.charCodeAt(0) % 360;
const router = useRouter();

function openDetail(): void {
  void router.push({ name: "block-detail", params: { id: props.block.id } });
}

function handleJoin(event: MouseEvent): void {
  event.stopPropagation();
  if (props.applied || props.applying) return;
  emit("join");
}
</script>

<template>
  <article class="flex cursor-pointer items-center gap-3 border-b border-subtle px-4 py-4 hover:bg-hover"
    tabindex="0" @click="openDetail" @keydown.enter.self="openDetail">
    <img v-if="block.icon" :src="block.icon" alt="" class="size-14 shrink-0 rounded-2xl object-cover">
    <span v-else class="grid size-14 shrink-0 place-items-center rounded-2xl text-xl font-black text-white"
      :style="{background:'linear-gradient(135deg,hsl('+hue+' 62% 57%),hsl('+(hue+35)+' 70% 32%))'}">{{ block.name.slice(0,1) }}</span>
    <div class="min-w-0 flex-1">
      <h3 class="flex items-center gap-1 font-bold"><span class="truncate">{{ block.name }}</span></h3>
      <p v-if="block.memberCount != null" class="text-sm text-ink-muted">{{ block.memberCount }} 位成员</p>
      <p v-if="block.description" class="mt-1 line-clamp-2 text-sm">{{ block.description }}</p>
    </div>
    <button v-if="mode==='recommend'" :disabled="applied || applying" @click="handleJoin"
      class="btn-primary shrink-0 !px-4 !py-2 text-sm">{{ applying ? "提交中…" : applied ? "已申请" : "加入" }}</button>
    <AppSvgIcon v-else name="chevronRight" :size="17" class="text-ink-muted"/>
  </article>
</template>
