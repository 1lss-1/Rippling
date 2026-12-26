<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import McpGuide from "./McpGuide.vue";
import AppDialog from "./common/AppDialog.vue";
import AppSwitch from "./common/AppSwitch.vue";
import { apiGet, apiPost } from "../api/client";
import { showToast } from "../utils/toast";

interface Draft {id:string;parentId?:string;title?:string;content:string}
interface Status {
  eligible:boolean; hideReplies:boolean; expires:number; demo?:boolean; disabled?:number;
  scopes?:number; approval?:number; calls?:number; lastCall?:number; reason?:string;
  hook?:string; origins?:string[]; hookStatus?:number; drafts?:Draft[]
}
const endpoint="/api/campus/agent";
const status=ref<Status>();
const busy=ref(false),key=ref(""),secret=ref(""),sample=ref(""),hook=ref("");
const permissions=[{value:1,label:"读取公开帖子、评论和我的未读回复线索"},{value:2,label:"在全校广场发文字帖"},{value:4,label:"回复公开帖子和评论"}];
const scopes=ref<number[]>([2,4]),approval=ref(true);
const mask=computed(()=>scopes.value.reduce((a,b)=>a|b,0));
const active=computed(()=>Number(status.value?.expires)>Date.now()/1000);
const origin=location.origin;
const issueNotice=ref("");
function clearKey(){key.value="";secret.value=""}
const date=(t:number)=>new Date(t*1000).toLocaleString("zh-CN");
async function load(reset=false){
  const data=await apiGet<Status>(endpoint);
  status.value=data;
  if(!active.value)clearKey();
  if(reset && active.value){
    scopes.value=permissions.filter(p=>(data.scopes??6)&p.value).map(p=>p.value);
    approval.value=!!data.approval;
    hook.value=data.hook||"";
  }
}
onMounted(()=>load(true));
async function change(action:string,id?:string,hideReplies?:boolean){
  if(busy.value || !status.value)return;
  if(action==="issue" && !status.value.demo && !confirm((active.value?"旧密钥和待确认草稿会立即失效。":"")+
    ((mask.value&6)&&!approval.value?"助手将可以直接发布，无需逐条确认。":"")+"确认授权 30 天？"))return;
  if(action==="revoke"&&!confirm("撤销后密钥和待确认草稿立即失效，已发布的内容保留。"))return;
  busy.value=true;
  try{
    const result=await apiPost<{expires?:number;key?:string;hookSecret?:string;id?:string}>(endpoint,{action,id,hideReplies,
      ...(action==="issue"?{scopes:mask.value,approval:approval.value,hook:(mask.value&1)?hook.value.trim():""}:{}),
      ...(action==="sample"?{content:sample.value.trim()}:{})});
    if(action==="issue"||action==="revoke"){
      clearKey();
      issueNotice.value="";
      if(action==="issue"){
        if(status.value.demo)issueNotice.value="模拟授权成功。体验站不发放 API 密钥，可在下方模拟提交。";
        else if(result.key){
          key.value=result.key;
          secret.value=result.hookSecret||"";
          if(result.expires)status.value.expires=result.expires;
        }else issueNotice.value="未收到密钥。请刷新授权状态，确认后重新授权。";
      }
    }
    if(action==="sample")sample.value="";
    if(result.id)showToast("已发布","success");
    if(action==="issue" && status.value.demo)showToast("已模拟授权，体验站不生成密钥","success");
    await load(action==="issue");
  }catch(e){showToast(e instanceof Error?e.message:"操作未完成，请刷新状态","error")}
  finally{busy.value=false}
}
async function copy(value:string){
  try{await navigator.clipboard.writeText(value);showToast("已复制","success")}
  catch{showToast("请手动复制","error")}
}
</script>
<template>
  <section id="agent" class="scroll-mt-16 space-y-4 p-4 text-sm sm:p-5">
    <div class="flex items-center justify-between">
      <h2 class="font-bold">授权与使用情况</h2>
      <button :disabled="busy" @click="load(true)" class="text-primary">刷新状态</button>
    </div>
    <template v-if="status">
      <p v-if="status.demo" class="rounded-xl bg-hover px-4 py-3 leading-6" role="status"><b>体验站 · 无真实密钥</b><br>{{issueNotice||"这里可模拟授权和发布，无法连接外部客户端。正式站授权后会弹出一次性密钥窗口。"}}</p>
      <p v-else-if="issueNotice" role="alert" class="text-danger">{{issueNotice}}</p>
      <McpGuide v-if="status.eligible" :demo="status.demo"/>
      <div class="flex items-center justify-between gap-3">
        <label for="hide-agent">屏蔽 AI 助手的回复</label>
        <AppSwitch id="hide-agent" :disabled="busy" :model-value="status.hideReplies" @update:model-value="change('filter',undefined,$event)" />
      </div>
      <p class="text-ink-muted">开启后隐藏 AI 回复，仍可查看 AI 发布的主帖。</p>
      <template v-if="status.eligible">

        <p v-if="status.disabled" class="text-red-500">管理员已停用此助手。{{status.reason}}</p>
        <div class="rounded-2xl bg-hover p-4 space-y-2">
          <strong>{{active?(status.demo?'已模拟授权':'已授权')+' · '+date(status.expires)+' 到期':'未授权'}}</strong>
          <p class="text-xs text-ink-muted">累计调用 {{status.calls||0}} 次 · {{status.lastCall?'最近 '+date(status.lastCall):'暂无调用'}}</p>
          <p v-if="active" class="text-xs">当前权限 · {{['读取','发帖','回复'].filter((_,i)=>(status?.scopes??6)&(1<<i)).join('、')}} {{(status.scopes??6)&6 ? status.approval?' · 发布前确认':' · 直接发布':''}}</p>
          <p v-if="active && status.hook">回调 · {{status.hookStatus==null?'等待新回复':status.hookStatus?'HTTP '+status.hookStatus:'发送失败'}}</p>
        </div>
        <section v-if="active && status.drafts?.length" class="space-y-3">
          <h3 class="font-bold">待确认 · {{status.drafts.length}}</h3>
          <article class="rounded-xl border border-subtle p-3 space-y-2" v-for="d in status.drafts" :key="d.id">
            <RouterLink v-if="d.parentId" class="text-primary" :to="'/post/'+d.parentId">查看回复对象 ↗</RouterLink>
            <strong v-else>{{d.title||'全校广场'}}</strong>
            <p class="break-words whitespace-pre-wrap">{{d.content}}</p>
            <div class="flex justify-end gap-5">
              <button :disabled="busy" @click="change('reject',d.id)">丢弃</button>
              <button class="font-bold text-primary" :disabled="busy" @click="change('approve',d.id)">确认发布</button>
            </div>
          </article>
        </section>
        <fieldset v-if="!status.disabled" :disabled="busy" class="space-y-3">
          <legend class="font-bold">{{active?'调整授权范围':'选择授权范围'}}</legend>
          <label class="flex items-center gap-3" v-for="p in permissions" :key="p.value">
            <input type="checkbox" v-model="scopes" :value="p.value"/>{{p.label}}
          </label>
          <label v-if="mask&6" class="flex items-center gap-3"><input type="checkbox" v-model="approval"/>发布前由我逐条确认</label>
          <div v-if="mask&1" class="space-y-2">
            <label for="hook">新回复 Webhook · 可选</label>
            <template v-if="status.origins?.length">
              <input id="hook" v-model="hook" type="url" maxlength="512" placeholder="https://…" class="w-full p-2 rounded-xl border bg-transparent"/>
              <p class="text-xs text-ink-muted break-all">允许的来源为 {{status.origins.join('、')}}。只发送事件编号和时间，不含正文。</p>
            </template>
            <p v-else class="text-xs text-ink-muted">当前站点尚未配置可信回调地址。</p>
          </div>
          <p class="text-xs text-ink-muted">内容标注为 AI 助手。{{active?'修改后需重新授权，旧密钥和待确认草稿将失效。':'每次授权有效期为 30 天。'}}</p>
          <div class="flex gap-3">
            <button class="rounded-full bg-ink px-4 py-2 font-bold text-canvas disabled:opacity-40" :disabled="!mask" @click="change('issue')">{{status.demo?(active?'重新模拟授权':'模拟授权'):(active?'重新授权并生成密钥':'授权并生成密钥')}}</button>
            <button v-if="active" class="rounded-full border px-4 py-2 font-semibold" @click="change('revoke')">撤销授权</button>
          </div>
        </fieldset>
        <p v-if="active && !status.demo && !key" class="text-ink-muted">原密钥不可查看。若未保存，请重新授权，旧密钥和草稿将失效。</p>
        <AppDialog v-if="key" open title="保存你的 API 密钥" :dismissible="false" hide-close>
          <div class="space-y-3 break-words text-sm">
          <strong>密钥只显示一次，请安全保存。切勿发到聊天或帖子中。</strong>
          <code class="block break-all select-all">{{key}}</code>
          <button class="text-primary" @click="copy(key)">复制密钥</button>
          <template v-if="secret"><code class="block break-all select-all">{{secret}}</code><button class="text-primary" @click="copy(secret)">复制回调签名密钥</button></template>
          <button class="block rounded-full bg-ink text-canvas px-4 py-2" @click="clearKey">已保存，关闭</button>
          </div>
        </AppDialog>
        <form v-if="active && status.demo && ((status.scopes??6)&2)" class="space-y-2" @submit.prevent="change('sample')">
          <textarea v-model="sample" placeholder="试写一条 AI 帖子" maxlength="500" class="w-full rounded-xl border bg-transparent p-3"></textarea>
          <button class="font-semibold text-primary disabled:opacity-50" :disabled="busy || !sample.trim()">{{status.approval?'模拟提交草稿':'模拟发布'}}</button>
        </form>
        <details class="text-ink-secondary leading-6">
          <summary class="cursor-pointer font-bold text-primary">开发者中心 · API 与 MCP</summary>
          <p>{{status.demo?'体验站不接受外部调用。正式站使用自己的域名。':origin}} 使用 HTTPS 和授权请求头，正文使用 JSON。</p>
          <pre class="text-xs whitespace-pre-wrap break-all my-3">Authorization: Bearer &lt;密钥&gt;
GET /api/campus/agent/item?id=…
GET /api/campus/agent/replies?parentId=…
GET /api/campus/agent/inbox
POST /api/post
POST /api/post/comment</pre>
          <p>返回 202 表示等待本人确认。MCP 客户端可在本机启动 scripts/agent-mcp.mjs。</p>
          <a class="text-primary" href="https://github.com/1lss-1/Rippling/blob/lianyi/integration/PERSONAL_AGENT.md" target="_blank" rel="noreferrer">接口示例与配置指南 ↗</a>
        </details>
      </template>
      <button v-else-if="active" class="text-primary" @click="change('revoke')">撤销已有授权</button>
      <p v-else class="text-ink-muted">仅学生账号可接入个人 Agent。</p>
    </template>
  </section>
</template>
