<!--
  主布局骨架（DESIGN.md 第 5 节：Elk 响应式三栏 + Memos 副模式画布切换）

  断点策略：
    - 宽屏桌面（>=1280px）：max-w-[1200px] 居中三栏（左 232px + 中 660px 两侧 1px 细边 + 右 272px）
    - 常规桌面（1024px–1279px）：隐藏右栏，左 232px + 中 660px（两侧 1px 细边）
    - 平板端（768px–1023px）：左栏折叠为 68px 纯图标栏，中栏自适应填满
    - 移动端（<768px）：隐藏左右栏，顶栏 52px + 满宽内容区 + 底部 5 Tab 栏

  视觉双模式：
    - 匿名留言与提问箱路由自动挂 data-surface="memos"（柔和暖灰画布 --bg-canvas-soft）
    - 其余路由挂 data-surface="elk"（通透主画布 --bg-canvas）
-->
<script setup lang="ts">
import {useMotionStore} from "../../stores/motion";
import AppDialog from "../common/AppDialog.vue";
import { useRouter } from "vue-router";
import { computed, watch,ref, onBeforeUnmount, nextTick } from "vue";
import { useRoute } from "vue-router";
import AppHeader from "./AppHeader.vue";
import AppRightRail from "./AppRightRail.vue";
import AppSidebar from "./AppSidebar.vue";
import AppTabbar from "./AppTabbar.vue";
import OnboardingTour from "../onboarding/OnboardingTour.vue";
import { useAuthStore } from "../../stores/auth";
import { buildTourSteps, readTourStatus, startTour, tourOpen } from "../../utils/onboarding";

const MEMOS_ROUTE_NAMES = new Set([
  "confession",
  "confession-detail",
  "question-box",
]);

const route = useRoute();
const router = useRouter();
const navigating=ref(false);
const motion=useMotionStore();
let position=history.state?.position ?? 0;
let pending="", timer=0;
let animation:Animation|undefined;
function settle(){
  clearTimeout(timer);
  pending="";
  navigating.value=false;
}
const stopStart=router.beforeEach(to=>{
  settle();
  pending=to.fullPath;
  timer=window.setTimeout(()=>{navigating.value=true},180);
});
const stopError=router.onError(settle);
const stopEnd=router.afterEach(async(to,from,failure)=>{
  if(pending===to.fullPath)settle();
  if(failure)return;
  const next=history.state?.position ?? position;
  const back=next<position;
  position=next;
  animation?.cancel();
  if(motion.reduced || to.path===from.path || tourOpen.value)return;
  await nextTick();
  if(route.fullPath!==to.fullPath)return;
  const main=document.getElementById("main-content");
  if(!main?.animate)return;
  const primary=["/","/search","/notifications","/blocks","/profile","/apps"];
  const swap=primary.includes(to.path)&&primary.includes(from.path);
  // A transformed ancestor would temporarily move fixed compose and reply controls.
  const shift=swap || main.querySelector(".fixed,.compose-fab") ? 0 : back?-14:18;
  animation=main.animate([{opacity:.48,transform:shift?`translateX(${shift}px)`:"none"},{opacity:1,transform:"none"}],
    {duration:swap?145:195,easing:"cubic-bezier(.2,.75,.25,1)"});
});
onBeforeUnmount(()=>{stopStart();stopEnd();stopError();settle();animation?.cancel()});

const workspace = computed(() =>
  ["review", "maintenance", "admin", "admin-log", "clubs"].includes(String(route.name))
);
const modal=ref(false);
watch(()=>route.name, name=>{
  modal.value=false;
  try { modal.value=!tourOpen.value && name==="post-create" && localStorage.getItem("ly.composer")==="modal"; } catch {}
},{immediate:true});
function closeEditor(){
  if(history.state?.back) router.back();
  else void router.replace("/");
}
const auth = useAuthStore();

/** 是否显示移动端底部导航（默认显示；详情/编辑页为 false） */
const showTabbar = computed(() => route.meta.showTabbar !== false);

/** 按当前路由自动识别 Elk / Memos 画布模式（零侵入路由定义） */
const surfaceMode = computed<"elk" | "memos">(() =>
  MEMOS_ROUTE_NAMES.has(String(route.name ?? "")) ? "memos" : "elk"
);

/** 首次使用引导：仅对已登录且未看过的用户自动触发一次 */
watch(
  () => [auth.loaded, auth.userId, route.path] as const,
  ([loaded, userId, path], _, onCleanup) => {
    if (!loaded || !userId || path !== "/" || tourOpen.value || readTourStatus() !== "unseen") return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const steps = await buildTourSteps();
      if (!cancelled && !tourOpen.value && readTourStatus() === "unseen") startTour(steps);
    }, 700);
    onCleanup(() => {
      cancelled = true;
      window.clearTimeout(timer);
    });
  },
  { immediate: true }
);
</script>

<template>
  <div
    :class="{ workbench: workspace }"
    :data-surface="surfaceMode"
    class="min-h-screen min-h-dvh w-full transition-colors"
  >
    <a
      href="#main-content"
      class="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[110] focus:rounded-lg focus:bg-primary focus:px-3.5 focus:py-2 focus:text-xs focus:font-medium focus:text-white"
    >
      跳到主内容
    </a>
    <div class="mx-auto flex min-h-screen min-h-dvh w-full max-w-layout justify-center">
      <div v-if="navigating" role="status" class="route-progress fixed inset-x-0 top-0 z-50 h-0.5 bg-accent-soft">
        <span class="sr-only">正在打开页面</span>
      </div>
      <!-- 左侧导航（平板 68px 图标栏 / 桌面 232px 完整导航） -->
      <AppSidebar />

      <!-- 中间主栏：桌面锁定最佳阅读宽度 660px，左右极细 1px 边框 -->
      <div
        :data-surface="surfaceMode"
        class="flex min-w-0 flex-1 flex-col transition-colors md:border-l md:border-subtle lg:max-w-feed lg:border-r"
      >
        <AppHeader v-if="route.name!=='search'" :surface="surfaceMode" />

        <main
          id="main-content"
          :data-page="route.name"
          class="flex-1"
          :class="
            showTabbar
              ? 'pb-[calc(4rem+env(safe-area-inset-bottom,0px))] md:pb-8'
              : 'pb-6'
          "
        >
          <AppDialog v-if="modal" :open="true" hide-close title="发帖" size="lg" @close="closeEditor">
            <template #default>
              <button class="mb-3 text-primary" @click="closeEditor">← 返回</button>
              <RouterView />
            </template>
          </AppDialog>
          <RouterView v-else />
        </main>
      </div>

      <!-- 右侧辅助发现区（仅 >=1280px 显示） -->
      <AppRightRail v-if="!workspace" />
    </div>

    <!-- 移动端底部导航（仅 <768px 显示） -->
    <AppTabbar v-if="showTabbar" />

    <!-- 首次使用引导浮层 -->
    <OnboardingTour />
  </div>
</template>

<style scoped>
.route-progress::before {content:"";display:block;background:#1d9bf0;height:100%;transform-origin:left;animation:advance 3s ease-out forwards}
@keyframes advance {from{transform:scaleX(.12)}to{transform:scaleX(.89)}}
@media(prefers-reduced-motion:reduce){.route-progress::before{animation:none}}
</style>
