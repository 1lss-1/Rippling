/** 按账号保存引导进度。入口和到达后的说明共用一个步骤。 */
import { apiGet } from "../api/client";
import { ref } from "vue";


export type TourStatus = "unseen" | "skipped" | "done";

import { useAuthStore } from "../stores/auth";
import { layoutEnabled } from "../composables/useFeedLayout";
function tourKey(){return "rippling.onboarding.v2."+useAuthStore().userId}

// ============================================================
//  持久化
// ============================================================

export function readTourStatus(): TourStatus {
  try {
    const raw = localStorage.getItem(tourKey());
    if (raw === "done" || raw === "skipped") return raw;
    return "unseen";
  } catch {
    // 隐私模式下 localStorage 可能不可用：当作"已看过"，别每次刷新都弹
    return "done";
  }
}

export function writeTourStatus(status: TourStatus): void {
  try {
    localStorage.setItem(tourKey(), status);
  } catch {
    // 写不进去就算了，不影响使用
  }
}

// ============================================================
//  步骤定义
// ============================================================

export interface TourStep {
  id: string;
  /** 在当前页先展示入口，再导航到 route。 */
  entry?: string;
  action?: string;
  route?: string;
  /** 高亮目标选择器（不写 = 居中的说明卡片） */
  target?: string;
  title: string;
  body: string;
}

const welcome: TourStep = {
  id: "welcome", title: "跟着点一次，记住常用入口",
  body: "点亮起的按钮亲自试试，或选「演示点击」跟着看。随时可以跳过，之后在设置里重看。",
};

const nav = (name: string) => `[data-tour-nav="${name}"]`;
const back = '[data-tour="return"]';

export async function buildTourSteps(workbenchOnly = false): Promise<TourStep[]> {
  const steps: TourStep[] = [welcome];
  if (!workbenchOnly) {
    if (layoutEnabled) steps.push({
      id:"layouts", route:"/", title:"选一个喜欢的首页布局",
      body:"点选下方预览。以后点首页右上角的图标，就能在单列和双列之间切换。"
    });
    steps.push(
      {id:"home-feed",route:"/",target:".stream-tabs",title:"浏览校园动态",body:"「为你推荐」里有全校动态和置顶公告。「正在关注」只看你关注的人。"},
      {id:"post-detail",entry:'[data-tour="home-feed"] [data-tour-post]',action:"打开一条帖子",target:'[data-tour="post-actions"]',title:"参与讨论",body:"在这里点赞、收藏或分享。在底部写下回复，点发送前还可以修改。"},
      {id:"back-post",entry:back,action:"返回首页",route:"/",title:"回到首页",body:"接下来试着打开发帖页。"},
      {id:"compose",entry:'[data-tour="home-fab"],[data-tour-nav="compose"]',action:"打开发帖页",route:"/post/create",target:'[aria-label="发布类型"]',title:"选择发布类型",body:"可以发帖子、投票或匿名留言。发帖默认面向全校，也可以选择已加入的社区或仅自己可见。引导不会发布内容。"},
      {id:"back-compose",entry:back,action:"退出发帖页",route:"/",title:"回到首页",body:"接下来试试搜索。"},
      {id:"search",entry:'[data-tour-nav="search"],[data-tour="header-search"]',action:"打开搜索",route:"/search",target:'[data-tour="search-tabs"]',title:"搜索校园内容",body:"不输入关键词时可以看校园热点。输入关键词后，用这里的分类筛选结果。"},
      {id:"blocks",entry:nav("blocks"),action:"进入社区",route:"/blocks",target:'[data-tour="blocks-list"] > div:first-child',title:"发现社区",body:"你可以浏览各个社区的帖子。加入社区后，就能在里面发帖。"},
      {id:"apps",entry:'[data-tour="blocks-list"] a[href="/apps"]',action:"打开校园应用",route:"/apps",target:'[data-tour="apps-list"] section:first-child',title:"校园应用",body:"在这里查看投票、匿名留言和私信。往下还有校园档案和社团服务。"},
      {id:"messages",entry:nav("notifications"),action:"查看通知",route:"/notifications",target:'[aria-label="通知类型筛选"]',title:"通知与私信",body:"切换到「私信」查看最近的对话。「全部已读」只清除未读标记，会保留消息。"},
      {id:"profile",entry:nav("profile"),action:"打开我的主页",route:"/profile",target:'main a[href="/settings"]',title:"你的个人主页",body:"点「设置」修改个人资料、外观和阅读偏好。切到「更多」可以找到收藏和校园档案。"},
    );
  }
  try {
    const me = await apiGet<{maintenance:boolean;review:boolean;clubs:unknown[]}>("/api/campus/me",{silentError:true});
    if (me.review || me.maintenance) {
      steps.push({id:"admin",route:"/admin",entry:workbenchOnly ? undefined : '[data-tour="admin-entry"]',action:"进入管理工作台",target:'[data-tour="admin-tabs"]',title:"先处理举报和工单",body:"举报处理用于核查违规内容，工单处理用于答复同学。演示只查看页面，不会接单或提交判定。"});
      if (me.review) {
        const tab = (key:string, title:string, body:string):TourStep => ({
          id:key,entry:`[data-tour="admin-tabs"] [data-tour-tab="${key}"]`,action:"查看"+title,
          route:"/admin?tab="+key,target:'[data-tour="admin-panel"]',title,body
        });
        steps.push(
          tab("reports","举报处理","按类别筛选，优先核查隐私风险。核对原帖和举报材料后可选用常用判定语。建议撤下时需要另一位管理员复审。"),
          tab("tickets","工单处理","先阅读申请和附件，再回复提交人。不要在公开页面转发个人信息。"),
          tab("notice","首页公告","确认标题、正文和配图。新公告会替换推荐页首条，旧公告保留为普通帖子。"),
          tab("users","用户管理","核对昵称和用户 ID，再选择封禁时长并说明原因。学生仍可申诉，到期自动恢复。")
        );
      }
      if (me.maintenance) steps.push(
        {id:"usage",entry:'[data-tour="maintenance-entry"]',action:"打开系统维护",route:"/maintenance",target:'[data-tour="usage"]',title:"用量周报",body:"切换上传张数和字节数，选择某周查看记录。"},
        {id:"backup",route:"/maintenance",target:'[data-tour="backup"]',title:"备份与恢复",body:"检查数据库、图片和代码的恢复点。未核实的状态不代表备份成功。"}
      );
      if (me.maintenance && !workbenchOnly) {
        const post = steps.find(s=>s.id==="post-detail");
        if(post) post.body += "展开「推荐管理」可调整公开帖的推荐强度。";
      }
    } else if (me.clubs.length) {
      const apps = steps.find(s=>s.id==="apps");
      if(apps) apps.body = "在「社团认证与创建社区」中管理社团任期。进入自己的社区，可以更新图标、编辑介绍和批量审批加入申请。";
    }
  } catch { /* 权限未确认时仅展示通用步骤 */ }
  steps.push({id:"finish",title:"已经走完了",body:workbenchOnly?"现在可以回到工作台处理待办。":"以后想再看一次，可以在「我的主页」的「设置」里重开引导。",route:workbenchOnly?"/admin":"/"});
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
