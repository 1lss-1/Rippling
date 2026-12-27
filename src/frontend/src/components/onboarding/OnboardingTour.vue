<script setup lang="ts">
import { useMotionStore } from "../../stores/motion";
import { nextTick } from "vue";
import LayoutPreview from "./LayoutPreview.vue";
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AppSvgIcon from "../layout/AppSvgIcon.vue";
import {
  endTour,
  tourIndex,
  tourOpen,
  tourSteps,
  type TourStep,
} from "../../utils/onboarding";

const router = useRouter();
const route = useRoute();

const hole = ref<{ top: number; left: number; width: number; height: number } | null>(null);
const targetEl = ref<HTMLElement | null>(null);
const locating = shallowRef(false);

const step = computed<TourStep | null>(() => tourSteps.value[tourIndex.value] ?? null);
const total = computed(() => tourSteps.value.length);
const isFirst = computed(() => tourIndex.value <= 0);
const isLast = computed(() => tourIndex.value >= total.value - 1);
const isWelcome = computed(() => step.value?.id === "welcome");
const isFinish = computed(() => step.value?.id === "finish");
const centered = computed(() => !hole.value);
const motion = useMotionStore();
const pointing = ref(false);
const tapping = ref(false);
const heading = computed(() => pointing.value ? step.value?.action : step.value?.title);
const hints: Record<string,string> = {
  "post-detail":"点高亮的帖子，看看在哪里回复。",
  "back-post":"点左上角的返回箭头，回到刚才的信息流。",
  compose:"点发帖按钮，看看帖子、投票和匿名留言分别在哪里。",
  "back-compose":"点返回箭头离开编辑页，这次不会发出帖子。",
  search:"点放大镜，看看大家最近在讨论什么。",
  blocks:"点四格图标，找找感兴趣的社区。",
  apps:"点「校园应用」，投票和私信都在这里。",
  messages:"点铃铛，看看回复、关注和私信在哪里。",
  profile:"点个人主页入口，找找设置和收藏。",
  admin:"点「管理工作台」，查看需要你处理的事项。",
  usage:"点「系统维护」，检查本周用量和备份。",
};
const card = ref<HTMLElement | null>(null);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let epoch = 0;
const visited: { index:number; path:string }[] = [];
const active = (token:number) => token === epoch && tourOpen.value;

function visible(selector:string) {
  return Array.from(document.querySelectorAll<HTMLElement>(selector))
    .find(el => el.offsetWidth && el.offsetHeight && !el.matches(":disabled"));
}

async function locate(selector:string, token:number) {
  for (let n=0; n<32 && active(token); n++) {
    const el = visible(selector);
    if (el) {
      el.scrollIntoView({block:"center", inline:"nearest", behavior:"instant"});
      await sleep(80);
      if (!active(token)) return false;
      if (!el.isConnected) continue;
      targetEl.value = el;
      measure();
      if (hole.value) return true;
    }
    await sleep(65);
  }
  return false;
}

function measure(): void {
  const el = targetEl.value;
  if (!el) {
    hole.value = null;
    return;
  }
  const rect = el.getBoundingClientRect();
  if (rect.bottom < 0 || rect.top > window.innerHeight || rect.width === 0) {
    hole.value = null;
    return;
  }
  const pad = 3;
  const height = Math.min(rect.height, window.innerHeight*.34);
  const top = rect.height > height ? Math.max(60,Math.min(rect.top, window.innerHeight-height-70)) : rect.top;
  hole.value = {
    top: top - pad,
    left: rect.left - pad,
    width: rect.width + pad * 2,
    height: height + pad * 2,
  };
}

function clearSpot() {
  targetEl.value = null;
  hole.value = null;
}

// Keep the two phases separate. Only a highlighted navigation control may advance the route.
async function show(i:number, restore?:string, activate=false) {
  const current = tourSteps.value[i];
  if (!current || locating.value || !tourOpen.value) return;
  const token = ++epoch;
  locating.value = true;
  tourIndex.value = i;
  try {
    if (activate) {
      const el = targetEl.value;
      if (!el?.isConnected || !current.entry || !el.matches(current.entry)) {
        locating.value = false;
        return await show(i);
      }
      tapping.value = true;
      await sleep(motion.reduced ? 80 : 480);
      if (!active(token)) return;
      if (!el.isConnected) {
        locating.value = false;
        return await show(i);
      }
      clearSpot();
      // Reuse the actual link destination without adding each demonstration to browser history.
      const path = el.dataset.tourPost
        ? router.resolve({name:"post-detail",params:{id:el.dataset.tourPost}}).fullPath
        : el.getAttribute("href") || current.route;
      if (path && path !== route.fullPath) await router.replace(path);
    } else {
      clearSpot();
      const path = restore ?? (!current.entry && !isFinish.value ? current.route : undefined);
      if (path && route.fullPath !== path) await router.replace(path);
    }
    if (!active(token)) return;
    tapping.value = false;
    pointing.value = !!current.entry && !activate && !restore;
    await nextTick();
    const selector = pointing.value ? current.entry : current.target;
    const found = !selector || await locate(selector,token);
    if (!active(token)) return;
    if (pointing.value && !found) {
      locating.value = false;
      return await show(i+1);
    }
    if (!pointing.value && !restore) visited.push({index:i,path:route.fullPath});
    if (activate && current.id.startsWith("back-")) {
      visited.pop();
      locating.value = false;
      return await show(i+1);
    }
    await nextTick();
    card.value?.focus({preventScroll:true});
  } catch {
    if (active(token)) skip();
  } finally {
    if (active(token)) {
      tapping.value = false;
      locating.value = false;
    }
  }
}

function nextOrFinish() {
  if (locating.value || !tourOpen.value) return;
  if (isLast.value) return void finish();
  void show(tourIndex.value + (pointing.value ? 0 : 1), undefined, pointing.value);
}

function prev() {
  if (locating.value || isFirst.value) return;
  if (!pointing.value) visited.pop();
  const previous = visited.at(-1);
  if (previous) void show(previous.index, previous.path);
}

function skip() { endTour("skipped"); }

async function finish() {
  const destination = step.value?.route || "/";
  endTour("done");
  if (route.fullPath !== destination) await router.replace(destination);
}

watch(tourOpen, (open) => {
  epoch++;
  clearSpot();
  visited.length = 0;
  pointing.value = tapping.value = locating.value = false;
  if (open) void show(0);
});

let rafId = 0;
function onViewportChange(): void {
  if (!tourOpen.value || !targetEl.value) return;
  if (pointing.value && step.value?.entry && !targetEl.value.offsetWidth) {
    targetEl.value = visible(step.value.entry) ?? null;
  }
  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(measure);
}

function onKeydown(event: KeyboardEvent): void {
  if (!tourOpen.value) return;
  if (event.key === "Tab" && card.value) {
    const controls = Array.from(card.value.querySelectorAll<HTMLElement>("button:not(:disabled)"));
    const index = controls.indexOf(document.activeElement as HTMLElement);
    event.preventDefault();
    controls[index < 0 ? (event.shiftKey ? controls.length-1 : 0) :
      (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
    return;
  }
  if(event.key==="Enter" && event.target instanceof HTMLButtonElement)return;
  if (event.key === "Escape") {
    event.preventDefault();
    skip();
  } else if (event.key === "ArrowRight" || event.key === "Enter") {
    event.preventDefault();
    nextOrFinish();
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    prev();
  }
}

onMounted(() => {
  window.addEventListener("resize", onViewportChange);
  window.addEventListener("scroll", onViewportChange, true);
  window.addEventListener("keydown", onKeydown);
});

onBeforeUnmount(() => {
  epoch++;
  window.removeEventListener("resize", onViewportChange);
  window.removeEventListener("scroll", onViewportChange, true);
  window.removeEventListener("keydown", onKeydown);
  cancelAnimationFrame(rafId);
});

const tooltipStyle = computed(() => {
  const h = hole.value;
  if (!h) return {};
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(340, vw - 24);
  const left = Math.min(Math.max(12, h.left + h.width / 2 - width / 2), vw - width - 12);
  // 长列表可能覆盖整个视口，优先让操作区留在屏幕内。
  const above = h.top > vh - h.top - h.height;
  const edge = above ? vh - h.top + 10 : h.top + h.height + 10;
  const offset = Math.max(12, Math.min(edge, vh - 240));
  return {
    left: `${left}px`,
    [above ? "bottom" : "top"]: `${offset}px`,
    width: `${width}px`,
    maxHeight: `calc(100dvh - ${offset+16}px - env(safe-area-inset-bottom) - env(safe-area-inset-top))`,
  };
});
</script>

<template>
  <div
    v-if="tourOpen && step"
    class="fixed inset-0 z-[100] overflow-hidden"
    role="dialog"
    aria-modal="true"
    :aria-label="heading" :data-phase="pointing ? 'entry' : 'explain'" :data-step="step.id"
  >
    <!-- 拦截误触：引导期间不让点到底下的页面 -->
    <div class="absolute inset-0 touch-none" @wheel.prevent @click.stop />

    <!-- 高亮洞（大阴影压暗四周；仅对聚光灯几何定位做受控过渡，尊重减少动画 token） -->
    <div
      v-if="hole"
      :aria-label="pointing ? step.action : undefined" :role="pointing ? 'button' : undefined"
      :class="{aim:pointing, tap:tapping}" @click="pointing && nextOrFinish()"
      class="cursor-pointer absolute z-[101] rounded-xl ring-2 ring-white/70 transition-[top,left,width,height] duration-[var(--dur-base)]"
      :style="{
        top: `${hole.top}px`,
        left: `${hole.left}px`,
        width: `${hole.width}px`,
        height: `${hole.height}px`,
        boxShadow: '0 0 0 9999px var(--overlay-scrim)',
      }"
    ><span v-if="pointing" class="finger" aria-hidden="true"></span></div>
    <div v-else class="absolute inset-0" style="background-color: var(--overlay-scrim)" />

    <!-- 引导卡片（收敛圆角 rounded-xl + shadow-popover） -->
    <div
      ref="card" tabindex="-1" :aria-label="heading"
      class="outline-none max-h-[calc(100dvh-40px)] overflow-y-auto overscroll-contain absolute z-[102] rounded-xl border border-subtle bg-surface p-4 shadow-popover"
      :class="
        centered
          ? 'left-1/2 top-1/2 w-[min(360px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2'
          : ''
      "
      :style="centered ? {} : tooltipStyle"
    >
      <div class="flex items-center gap-2">
        <span class="text-[11px] font-medium tabular-nums tracking-wide text-primary">
          {{ tourIndex + 1 }} / {{ total }}
        </span>
        <span class="min-w-0 truncate text-sm font-bold text-ink">{{ heading }}</span>
        <button
          type="button"
          class="ml-auto min-h-8 inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] text-ink-muted hover:bg-hover hover:text-ink pressable"
          @click="skip"
        >
          <span>跳过</span>
          <AppSvgIcon name="close" :size="12" />
        </button>
      </div>

      <p class="mt-2 text-sm leading-relaxed text-ink-secondary" aria-live="polite">{{ locating && !tapping ? "正在定位…" : pointing ? hints[step.id] || `点「${step.title}」查看这个栏目。演示不会更改数据。` : step.body }}</p>
      <LayoutPreview v-if="step.id==='layouts'" />

      <div class="sticky bottom-0 mt-4 flex items-center gap-2 bg-surface">
        <div class="h-1 rounded-full bg-hover flex-1" aria-hidden="true">
          <div class="h-full rounded-full bg-primary transition-all" :style="{width:((tourIndex+1)/total*100)+'%'}"></div>
        </div>
        <button
          v-if="isWelcome"
          type="button"
          class="btn-primary !px-3 !py-2 text-[13px]"
          @click="nextOrFinish"
        >
          开始了解
        </button>
        <template v-else-if="isFinish">
          <button type="button" class="btn-primary !px-3 !py-2 text-[13px]" @click="finish">
            完成
          </button>
        </template>
        <template v-else>
          <button
            v-if="!isFirst"
            type="button"
            class="btn-secondary !px-3 !py-2 text-[13px] disabled:opacity-40"
            :disabled="locating"
            @click="prev"
          >
            上一步
          </button>
          <button
            type="button"
            class="btn-primary !px-3 !py-2 text-[13px] disabled:opacity-60"
            :disabled="locating"
            @click="nextOrFinish"
          >
            {{ locating ? "…" : pointing ? "演示点击" : isLast ? "完成" : "下一步" }}
          </button>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.aim {outline:2px solid var(--text-primary);outline-offset:1px;touch-action:none}
.finger {position:absolute;left:78%;top:82%;width:15px;height:15px;border-radius:50%;border:2px solid white;background:#159bf4;box-shadow:0 1px 6px #00152d66;transform:translate(-50%,-50%);pointer-events:none}
.finger::after {content:"";position:absolute;inset:-5px;border:2px solid #159bf4;border-radius:50%;animation:signal 1.6s ease-out infinite}
.tap .finger {animation:press .46s ease both}
.tap .finger::after {animation:signal .45s ease-out}
@keyframes signal {from{transform:scale(.8);opacity:1}to{transform:scale(2.1);opacity:0}}
@keyframes press {0%{left:78%;top:82%}60%{left:50%;top:50%;transform:translate(-50%,-50%) scale(.6)}100%{left:50%;top:50%}}
@media(prefers-reduced-motion:reduce){.finger,.finger::after,.tap .finger,.tap .finger::after{animation:none}}
:global(html[data-motion=reduced] .aim .finger),:global(html[data-motion=reduced] .aim .finger::after){animation:none}
</style>
