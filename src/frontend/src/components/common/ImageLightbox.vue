<!--
  图片放大查看灯箱（基于 reka-ui Dialog）

  行为（保持对外 props / emits 完全兼容）：
    - 由 reka-ui Dialog 托管 Portal、焦点陷阱、ESC 关闭与滚动锁定
    - 点图片在「适应屏幕 ↔ 原始尺寸」之间切换（原始尺寸时容器可拖动/滚动）
    - 多图支持左右箭头按钮 + 键盘 ← → 切换 + 页码计数
-->
<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, watch } from "vue";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from "reka-ui";
import AppSvgIcon from "../layout/AppSvgIcon.vue";

const props = withDefaults(
  defineProps<{
    /** 打开状态 */
    open: boolean;
    author?: string;
    avatar?: string | null;
    caption?: string;
    likes?: number;
    liked?: boolean;
    replies?: number;
    saved?: boolean;
    /** 全部图片地址 */
    urls: string[];
    /** 当前第几张（0 基） */
    index: number;
  }>(),
  { urls: () => [], index: 0, saved: undefined }
);

const emit = defineEmits<{
  (e: "like" | "save" | "share" | "reply"): void;
  (e: "close"): void;
  (e: "update:index", value: number): void;
}>();

/** 是否放大到原始尺寸 */
const zoomed = shallowRef(false);

const current = computed(() => props.urls[props.index] ?? null);
const isVisible = computed(() => props.open && Boolean(current.value));
const hasPrev = computed(() => props.index > 0);
const hasNext = computed(() => props.index < props.urls.length - 1);

function close(): void {
  zoomed.value = false;
  emit("close");
}

function onOpenChange(next: boolean): void {
  if (!next) close();
}

function go(delta: number): void {
  const next = props.index + delta;
  if (next < 0 || next >= props.urls.length) return;
  zoomed.value = false;
  emit("update:index", next);
}

let start: Touch | undefined;
function swipe(e: TouchEvent) {
  const end = e.changedTouches[0];
  if (!start || !end || zoomed.value) return;
  const dx = end.clientX - start.clientX;
  if (Math.abs(dx) > Math.max(48, Math.abs(end.clientY - start.clientY))) go(dx < 0 ? 1 : -1);
}
function toggleZoom(): void {
  zoomed.value = !zoomed.value;
}

function onKeydown(event: KeyboardEvent): void {
  if (!isVisible.value) return;
  if (event.key === "ArrowRight") {
    event.preventDefault();
    go(1);
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    go(-1);
  }
}

watch(
  isVisible,
  (visible) => {
    if (visible) {
      window.addEventListener("keydown", onKeydown);
    } else {
      window.removeEventListener("keydown", onKeydown);
      zoomed.value = false;
    }
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
});
</script>

<template>
  <DialogRoot :open="isVisible" @update:open="onOpenChange">
    <DialogPortal>
      <DialogOverlay class="overlay-fade fixed inset-0 z-[120] bg-black" />
      <DialogContent
        class="fixed inset-0 z-[125] flex flex-col bg-black outline-none"
        @click.self="close"
      >
        <DialogTitle class="sr-only">查看大图</DialogTitle>
        <DialogDescription class="sr-only">
          第 {{ index + 1 }} 张，共 {{ urls.length }} 张，点击图片可切换缩放
        </DialogDescription>

        <div class="absolute inset-x-0 top-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent p-4 text-white"
          style="padding-top:max(1rem,env(safe-area-inset-top))">
          <DialogClose as-child>
            <button class="glass" aria-label="关闭"><AppSvgIcon name="back" :size="21" /></button>
          </DialogClose>
          <span class="text-sm tabular-nums" aria-live="polite">{{ index + 1 }} / {{ urls.length }}</span>
          <button class="glass" @click="toggleZoom">{{ zoomed ? '适应屏幕' : '放大' }}</button>
        </div>
        <div class="flex h-full w-full overflow-auto overscroll-contain" @click.self="close"
          @touchstart.passive="start = $event.touches[0]" @touchend.passive="swipe">
          <img v-if="current" :src="current" :alt="`图片 ${index+1}`" draggable="false"
            class="m-auto select-none object-contain"
            :class="zoomed ? 'w-[180%] max-w-none shrink-0 cursor-zoom-out' : 'h-full w-full cursor-zoom-in'"
            @click.stop="toggleZoom" />
        </div>
        <div v-if="!zoomed" class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/65 to-transparent px-3 pt-10 text-white"
          style="padding-bottom:max(.75rem,env(safe-area-inset-bottom))">
          <div class="mx-auto max-w-xl">
            <div v-if="urls.length > 1" class="flex justify-center gap-1 py-3">
              <button v-for="(url,i) in urls" :key="i" class="min-w-0 overflow-hidden rounded-md border-2"
                :class="i === index ? 'border-white' : 'border-transparent opacity-60'"
                :aria-label="`查看第 ${i+1} 张`" :aria-pressed="i === index" @click="go(i-index)">
                <img :src="url" class="h-9 w-9 object-cover" alt="" />
              </button>
            </div>
            <template v-if="author">
              <div class="flex items-center gap-2">
                <img v-if="avatar" :src="avatar" class="size-9 rounded-full object-cover" alt="" />
                <strong class="mr-auto truncate">{{ author }}</strong>
                <slot />
              </div>
              <p class="my-2 line-clamp-2 text-sm">{{ caption }}</p>
              <div class="flex gap-2">
                <button class="glass grow" aria-label="查看回复" @click="emit('reply')"><AppSvgIcon name="comment" :size="19" />{{ replies ?? 0 }}</button>
                <button class="glass grow" aria-label="点赞" :aria-pressed="liked" @click="emit('like')"><AppSvgIcon name="heart" :size="19" />{{ likes ?? 0 }}</button>
                <button v-if="saved !== undefined" class="glass" aria-label="收藏" :aria-pressed="saved" @click="emit('save')"><AppSvgIcon name="bookmark" :size="19" /></button>
                <button class="glass" aria-label="分享" @click="emit('share')"><AppSvgIcon name="share" :size="19" /></button>
              </div>
              <button class="mt-3 w-full rounded-full bg-white/15 px-4 py-3 text-left text-sm text-white/80" @click="emit('reply')">发布你的回复…</button>
            </template>
          </div>
        </div>
        <!-- 左右切换 -->
        <button
          v-if="hasPrev"
          type="button"
          class="absolute left-3 top-[40%] flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white hover:bg-white/20 pressable"
          aria-label="上一张"
          @click.stop="go(-1)"
        >
          <AppSvgIcon name="back" :size="18" />
        </button>
        <button
          v-if="hasNext"
          type="button"
          class="absolute right-3 top-[40%] flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white hover:bg-white/20 pressable"
          aria-label="下一张"
          @click.stop="go(1)"
        >
          <AppSvgIcon name="chevronRight" :size="18" />
        </button>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.glass { display:flex; align-items:center; justify-content:center; gap:6px; min-height:40px; min-width:40px; padding:0 11px; border-radius:999px; background:#5559; backdrop-filter:blur(14px); font-size:14px }
.glass[aria-pressed=true] { color:#ff80ae; background:#391c2d }
@media(max-height:480px){p,.mt-3{display:none}}
</style>
