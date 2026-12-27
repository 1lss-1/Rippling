<!--
  图片放大查看灯箱（基于 reka-ui Dialog）

  行为（保持对外 props / emits 完全兼容）：
    - 由 reka-ui Dialog 托管 Portal、焦点陷阱、ESC 关闭与滚动锁定
    - 单击隐藏工具栏，双击按落点缩放，原始比例下横滑翻页、下滑退出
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

const current = computed(() => props.urls[props.index] ?? null);
const scale=shallowRef(1), x=shallowRef(0), y=shallowRef(0);
const zoomed=computed(()=>scale.value>1);
const frame=shallowRef<HTMLElement>(), photo=shallowRef<HTMLImageElement>();
const points=new Map<number,{x:number;y:number}>();
let origin={x:0,y:0}, moved=false,pinching=false;
const dragX=shallowRef(0),dragY=shallowRef(0),dragging=shallowRef(false);
const hidden=shallowRef(false), failed=shallowRef(false), ready=shallowRef(false), attempt=shallowRef(0);
let tapTimer=0, lastTap={x:0,y:0};
function cancelDrag(){
  dragging.value=false;
  dragX.value=dragY.value=0;
  points.clear();
}
function thumbnail(url:string){
  return url.startsWith('/api/image?key=photos%2F') ? url+'&size=small' : url;
}
const neighbor=computed(()=>{
  const url=props.urls[props.index+(dragX.value<0?1:-1)];
  return dragX.value && url ? thumbnail(url) : null;
});
function reset(){
  clearTimeout(tapTimer);
  tapTimer=0;
  cancelDrag();
  hidden.value=false;
  x.value=y.value=0;
  scale.value=1;
  points.clear();
}
watch(()=>[props.index,current.value,props.open] as const,()=>{
  reset();
  failed.value=ready.value=false;
  attempt.value=0;
});
function retry(){
  failed.value=ready.value=false;
  attempt.value++;
}
function transform(next:number,cx:number,cy:number,dx=0,dy=0){
 const el=frame.value,img=photo.value;
 if(!el||!img?.naturalWidth)return;
 const rect=el.getBoundingClientRect();
 const fit=Math.min(rect.width/img.naturalWidth,rect.height/img.naturalHeight);
 const z=Math.max(1,Math.min(5,next)), ratio=z/scale.value;
 function clamp(n:number,max:number){return Math.sign(n)*Math.min(Math.abs(n),Math.max(0,max/2))}
 x.value=clamp((x.value+dx)*ratio+(cx-rect.left-rect.width/2)*(1-ratio),img.naturalWidth*fit*z-rect.width);
 y.value=clamp((y.value+dy)*ratio+(cy-rect.top-rect.height/2)*(1-ratio),img.naturalHeight*fit*z-rect.height);
 scale.value=z;
}
function toggleZoom(){
 const r=frame.value?.getBoundingClientRect();
 if(r)transform(zoomed.value?1:2.5,r.left+r.width/2,r.top+r.height/2);
}
function down(e:PointerEvent){
 if(e.button!==0||points.size>=2)return;
 frame.value?.setPointerCapture(e.pointerId);
 if(!points.size){origin={x:e.clientX,y:e.clientY};moved=pinching=false}
 else {
   moved=pinching=true;
   dragX.value=dragY.value=0;
   clearTimeout(tapTimer);
   tapTimer=0;
 }
 dragging.value=true;
 points.set(e.pointerId,{x:e.clientX,y:e.clientY});
}
function move(e:PointerEvent){
 const last=points.get(e.pointerId);
 if(!last)return;
 const next={x:e.clientX,y:e.clientY};
 const other=[...points.values()].find(p=>p!==last);
 if(other){
  const d=Math.hypot(last.x-other.x,last.y-other.y);
  if(d>0)transform(scale.value*Math.hypot(next.x-other.x,next.y-other.y)/d,
    (next.x+other.x)/2,(next.y+other.y)/2,(next.x-last.x)/2,(next.y-last.y)/2);
 }else if(zoomed.value)transform(scale.value,next.x,next.y,next.x-last.x,next.y-last.y);
 const dx=next.x-origin.x,dy=next.y-origin.y;
 if(Math.hypot(dx,dy)>7)moved=true;
 if(moved&&!pinching&&!zoomed.value){
   const horizontal=Math.abs(dx)>Math.abs(dy);
   dragX.value=horizontal?dx*((dx<0?hasNext.value:hasPrev.value)?0.82:0.16):0;
   dragY.value=horizontal?0:Math.max(0,dy);
 }
 points.set(e.pointerId,next);
}
function up(e:PointerEvent){
 if(!points.delete(e.pointerId)||points.size)return;
 const dx=e.clientX-origin.x,dy=e.clientY-origin.y;
 cancelDrag();
 if(pinching)return;
 if(!moved && Math.hypot(dx,dy)<8){
   const twice=tapTimer && Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<40;
   clearTimeout(tapTimer);
   tapTimer=0;
   if(twice){
     hidden.value=false;
     transform(zoomed.value?1:2.5,e.clientX,e.clientY);
   }else{
     lastTap={x:e.clientX,y:e.clientY};
     tapTimer=window.setTimeout(()=>{hidden.value=!hidden.value;tapTimer=0},290);
   }
 }else if(!zoomed.value){
   if(dy>Math.max(88,Math.abs(dx)*1.25))close();
   else if(Math.abs(dx)>Math.max(48,Math.abs(dy)))go(dx<0?1:-1);
 }
}
const isVisible = computed(() => props.open && Boolean(current.value));
const hasPrev = computed(() => props.index > 0);
const hasNext = computed(() => props.index < props.urls.length - 1);

function close(): void {
  reset();
  emit("close");
}

function onOpenChange(next: boolean): void {
  if (!next) close();
}

function go(delta: number): void {
  const next = props.index + delta;
  if (next < 0 || next >= props.urls.length) return;
  reset();
  emit("update:index", next);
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
      reset();
    }
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  clearTimeout(tapTimer);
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
          第 {{ index + 1 }} 张，共 {{ urls.length }} 张，双击缩放，左右滑动切换，向下滑动关闭
        </DialogDescription>

        <div v-show="!hidden" class="absolute inset-x-0 top-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent p-4 text-white"
          style="padding-top:max(1rem,env(safe-area-inset-top))">
          <DialogClose as-child>
            <button class="glass" aria-label="关闭"><AppSvgIcon name="back" :size="21" /></button>
          </DialogClose>
          <span class="text-sm tabular-nums" aria-live="polite">{{ index + 1 }} / {{ urls.length }}</span>
          <button class="glass" @click="toggleZoom">{{ zoomed ? '适应屏幕' : '放大' }}</button>
        </div>
        <div ref="frame" class="relative h-full w-full overflow-hidden touch-none"
          @pointerdown="down" @pointermove="move" @pointerup="up"
          @pointercancel="cancelDrag" @lostpointercapture="points.has($event.pointerId) && cancelDrag()"
          @wheel.prevent="transform(scale*Math.exp(-$event.deltaY*.002),$event.clientX,$event.clientY)">
          <img v-if="neighbor" :src="neighbor" alt="" draggable="false"
            class="absolute inset-0 size-full object-contain pointer-events-none"
            :style="{transform:`translateX(calc(${dragX<0?'100%':'-100%'} + ${dragX}px))`}" />
          <img v-if="current && !failed" :key="current+attempt" ref="photo" decoding="async" @load="ready=true" @error="failed=true;hidden=false" :src="current" :alt="`图片 ${index+1}`" draggable="false"
            class="photo select-none object-contain h-full w-full"
            :class="zoomed?'cursor-grab active:cursor-grabbing':'cursor-zoom-in'"
            :style="{transition:dragging?'none':undefined,opacity:Math.max(.4,1-dragY/600),transform:`translate3d(${x+dragX}px,${y+dragY}px,0) scale(${scale})`}" />
        </div>
        <div v-if="!ready" class="absolute inset-x-0 top-[38%] text-center text-white pointer-events-none" role="status">
          <button class="pointer-events-auto mx-auto glass" v-if="failed" @click="retry">图片加载失败 · 重试</button>
          <span v-else class="text-sm">正在加载图片…</span>
        </div>
        <div v-if="!zoomed && !hidden" class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/65 to-transparent px-3 pt-10 text-white"
          style="padding-bottom:max(.75rem,env(safe-area-inset-bottom))">
          <div class="pointer-events-auto mx-auto max-w-xl">
            <div v-if="urls.length > 1" class="flex justify-center gap-1 py-3">
              <button v-for="(url,i) in urls" :key="i" class="min-w-0 overflow-hidden rounded-md border-2"
                :class="i === index ? 'border-white' : 'border-transparent opacity-60'"
                :aria-label="`查看第 ${i+1} 张`" :aria-pressed="i === index" @click="go(i-index)">
                <img :src="thumbnail(url)" decoding="async" class="h-9 w-9 object-cover" alt="" />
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
          v-if="hasPrev && !hidden"
          type="button"
          class="absolute left-3 top-[40%] flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white hover:bg-white/20 pressable"
          aria-label="上一张"
          @click.stop="go(-1)"
        >
          <AppSvgIcon name="back" :size="18" />
        </button>
        <button
          v-if="hasNext && !hidden"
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
.photo {transition:transform var(--dur-base) ease-out, opacity var(--dur-base) ease-out}
@media(prefers-reduced-motion:reduce){.photo{transition:none}}
.glass { display:flex; align-items:center; justify-content:center; gap:6px; min-height:40px; min-width:40px; padding:0 11px; border-radius:999px; background:#5559; backdrop-filter:blur(14px); font-size:14px }
.glass[aria-pressed=true] { color:#ff80ae; background:#391c2d }
@media(max-height:480px){p,.mt-3{display:none}}
</style>
