/**
 * 首次使用引导（onboarding tour）的状态与步骤
 *
 * 状态存 localStorage：unseen / skipped / done。
 *   只有 unseen 会自动弹出欢迎卡片；跳过和走完都记下来，不再打扰。
 *   设置页 → 「重新观看使用引导」可以把状态改回 unseen 并立刻打开。
 *
 * 每一步都可以带：
 *   route  —— 先跳到这个路由
 *   target —— 要高亮的元素（页面里挂 data-tour="xxx"）
 * 目标找不到时（页面结构变了 / 手机上不渲染桌面侧栏）自动跳过这一条，
 * 而不是卡住整段引导。
 */

import { apiGet } from "../api/client";
import { ref } from "vue";
import { getRecommendFeed } from "../api/recommend";

export type TourStatus = "unseen" | "skipped" | "done";

const STORAGE_KEY = "rippling.onboarding.v1";

// ============================================================
//  持久化
// ============================================================

export function readTourStatus(): TourStatus {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === "done" || raw === "skipped") return raw;
    return "unseen";
  } catch {
    // 隐私模式下 localStorage 可能不可用：当作"已看过"，别每次刷新都弹
    return "done";
  }
}

export function writeTourStatus(status: TourStatus): void {
  try {
    localStorage.setItem(STORAGE_KEY, status);
  } catch {
    // 写不进去就算了，不影响使用
  }
}

// ============================================================
//  步骤定义
// ============================================================

export interface TourStep {
  id: string;
  /** 需要先导航到的路由（不写 = 停在当前页） */
  route?: string;
  /** 高亮目标选择器（不写 = 居中的说明卡片） */
  target?: string;
  title: string;
  body: string;
}

export const WELCOME_STEP: TourStep = {
  id: "welcome",
  title: "第一次来？用一分钟熟悉一下",
  body: "先看看怎么浏览校园动态、发帖和查看消息。你可以随时跳过，之后在设置里重新打开引导。",
};

export const FINISH_STEP: TourStep = {
  id: "finish",
  title: "就这些，开始用吧",
  body: "遇到问题或想创建社区？前往「我的主页」里的「反馈中心」。",
};

/** 首页第一条帖子的 id（用于「帖子详情」那一步），由首页加载后回填 */
export const tourContext = { firstPostId: null as string | null };

export function setTourFirstPostId(id: string | null): void {
  tourContext.firstPostId = id;
}

/** 兜底：首页还没加载完时，自己问一次推荐流 */
async function resolveFirstPostId(): Promise<string | null> {
  if (tourContext.firstPostId) return tourContext.firstPostId;
  try {
    const feed = await getRecommendFeed();
    const first = (feed.items ?? []).find((item) => item.type === "post");
    return first ? first.id : null;
  } catch {
    return null;
  }
}

/**
 * 组装步骤序列
 *
 */
export async function buildTourSteps(): Promise<TourStep[]> {
  const firstPostId = await resolveFirstPostId();

  const steps: TourStep[] = [
    WELCOME_STEP,
    {
      id: "home-feed",
      route: "/",
      target: '[data-tour="home-feed"]',
      title: "首页 · 推荐流",
      body: "这里会推荐近期活跃的帖子。向下滑动可以查看更多。",
    },
    {
      id: "home-pinned",
      route: "/",
      target: '[data-tour="home-pinned"]',
      title: "首页 · 置顶区",
      body: "置顶通知会显示在最上方，读过后会自动折叠。",
    },
    {
      id: "header-search",
      route: "/",
      target: '[data-tour="header-search"]',
      title: "搜索",
      body: "搜索帖子、用户或社区，也可以按类型筛选结果。",
    },
    {
      id: "home-fab",
      route: "/",
      target: '[data-tour="home-fab"]',
      title: "发帖",
      body: "点右下角的发布按钮。帖子默认发到全校广场，也可以选择社区或设为仅自己可见。",
    },
    {
      id: "tabbar",
      route: "/",
      target: '[data-tour="tabbar"]',
      title: "五个主入口",
      body: "从底部切换主页、搜索、个人主页、社区和消息。",
    },
    {
      id: "blocks",
      route: "/blocks",
      target: '[data-tour="blocks-list"]',
      title: "社区",
      body: "这里可以查看已加入的社区，也可以申请加入新社区。",
    },
    {
      id: "apps",
      route: "/apps",
      target: '[data-tour="apps-list"]',
      title: "应用",
      body: "在这里查看校园应用。反馈、举报和申诉统一在反馈中心处理。",
    },
    {
      id: "profile",
      route: "/profile",
      target: '[data-tour="profile-menu"]',
      title: "我的",
      body: "点「编辑资料」更新个人信息，在「更多」中查看收藏、反馈和私信。",
    },
    {
      id: "search",
      route: "/search",
      target: '[data-tour="search-tabs"]',
      title: "搜索页",
      body: "选择上方的分类，快速找到想看的内容。",
    },
  ];

  if (firstPostId) {
    steps.push({
      id: "post-detail",
      route: `/post/${firstPostId}`,
      target: '[data-tour="post-actions"]',
      title: "帖子详情",
      body: "点爱心点赞，在底部写回复。选择匿名后，其他人会看到「匿名用户」。",
    });
  }

  try {
    const me=await apiGet<{maintenance:boolean;review:boolean;clubs:unknown[]}>("/api/campus/me",{silentError:true});
    if(me.maintenance||me.review||me.clubs.length){
      const path:TourStep[]=me.maintenance?[
        {id:"usage",route:"/maintenance",target:'[data-tour="usage"]',title:"用量周报",body:"切换上传张数和字节数，选择某周查看记录。"},
        {id:"backup",route:"/maintenance",target:'[data-tour="backup"]',title:"备份与恢复",body:"确认数据库、图片和代码恢复点。未核实的状态不视为备份成功。"}
      ]:me.review?[
        {id:"case-filter",route:"/review",target:'[data-tour="case-filter"]',title:"自选案件",body:"按类别选择案件，隐私风险优先。初审保留即可结案。复审需要另一位管理员。"},
        {id:"choose-case",route:"/review",target:'[data-tour="choose-case"]',title:"推荐接单",body:"先查看材料与原帖，公开理由不要包含举报人的信息。"}
      ]:[{id:"club-terms",route:"/clubs",title:"社团任期",body:"任职认证通过后可申请建吧或接管。换届后旧授权自动失效。"}];
      steps.splice(1,0,{
        id:"my-home",route:"/",target:innerWidth<768?'[data-tour="my-home"]':'[data-tour="desktop-home"]',
        title:"我的主页",body:"从个人主页进入管理工作台或查看更多个人功能。"
      },{
        id:"role-entry",route:me.maintenance||me.review?"/admin":"/profile",
        target:me.maintenance?'[data-tour="maintenance-entry"]':me.review?'[data-tour="review-entry"]':'[data-tour="club-entry"]',
        title:me.maintenance?"维护中心":me.review?"开始审核":"管理我的社团",
        body:me.maintenance?"管理站点与社团任期。":me.review?"保留可以直接结案，建议撤下需交另一人复审。":"仅在任职社团内补充有来源的批注，不能投删帖票。"
      },...path);
    }
  } catch { /* 没有确认权限时不引导进入管理页 */ }
  steps.push(FINISH_STEP);
  return steps;
}

// ============================================================
//  运行状态（模块级单例：设置页也能触发）
// ============================================================

export const tourOpen = ref(false);
export const tourSteps = ref<TourStep[]>([]);
export const tourIndex = ref(0);

/** 开始引导（status 保持 unseen，走完 / 跳过时再写） */
export function startTour(steps: TourStep[]): void {
  tourSteps.value = steps;
  tourIndex.value = 0;
  tourOpen.value = true;
}

/** 结束引导并记录结果 */
export function endTour(status: Extract<TourStatus, "done" | "skipped">): void {
  writeTourStatus(status);
  tourOpen.value = false;
  tourIndex.value = 0;
}

/** 设置页的「重新观看」：状态改回 unseen 再打开 */
export function restartTour(steps: TourStep[]): void {
  writeTourStatus("unseen");
  startTour(steps);
}
