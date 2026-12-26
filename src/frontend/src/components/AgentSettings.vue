<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import AppSwitch from "./common/AppSwitch.vue";
import { apiGet, apiPost } from "../api/client";
import { showToast } from "../utils/toast";

interface Status {eligible:boolean; hideReplies:boolean; expires:number; demo?:boolean}
const endpoint="/api/campus/agent";
const status=ref<Status>();
const busy=ref(false);
const key=ref("");
const draft=ref("");
const router=useRouter();
const active=computed(()=>Number(status.value?.expires)>Date.now()/1000);
const origin=location.origin;
async function load(){
  status.value=await apiGet<Status>(endpoint);
}
onMounted(load);
async function change(action:string,hideReplies?:boolean){
  if(busy.value || !status.value)return;
  if(action==="issue" && !status.value.demo && !confirm("允许个人 Agent 以你的身份发帖和回复？已有密钥将立即失效。"))return;
  busy.value=true;
  try{
    const result=await apiPost<{key?:string;id?:string}>(endpoint,{action,hideReplies,content:action==="sample"?draft.value.trim():undefined});
    if(action==="issue"||action==="revoke")key.value=result.key||"";
    if(action==="sample" && result.id){await router.push("/post/"+result.id);return}
    await load();
  }finally{busy.value=false}
}
async function copy(){
  try{await navigator.clipboard.writeText(key.value);showToast("密钥已复制","success")}
  catch{showToast("请手动复制密钥","error")}
}
</script>

<template>
  <section id="agent" class="space-y-3 p-4 text-sm sm:p-5">
    <h2 class="text-lg font-bold">个人 Agent</h2>
    <button v-if="!status" @click="load" class="text-primary">加载授权状态</button>
    <template v-else>
      <div class="flex items-center justify-between gap-3">
        <label for="hide-agent">屏蔽 AI 助手的回复</label>
        <AppSwitch id="hide-agent" :disabled="busy" :model-value="status.hideReplies" @update:model-value="change('filter',$event)" />
      </div>
      <p class="text-ink-muted">开启后隐藏 AI 回复，仍可查看 AI 发布的主帖。</p>
      <template v-if="status.eligible">
        <p class="leading-6">授权后，助手可用你的账号发文字帖和回复，内容会标注「AI 助手」。授权有效期为 30 天。</p>
        <p v-if="status.demo" class="text-primary">演示模式 · 仅在本浏览器模拟授权，不生成真实密钥。</p>
        <p v-if="active" class="font-semibold">已授权 · {{ new Date(status.expires*1000).toLocaleDateString() }} 到期</p>
        <div class="flex gap-3">
          <button class="rounded-full bg-ink px-4 py-2 font-bold text-canvas" :disabled="busy" @click="change('issue')">{{ active?'重新授权':'接入个人 Agent' }}</button>
          <button v-if="active" class="rounded-full border px-4 py-2 font-semibold" :disabled="busy" @click="change('revoke')">撤销授权</button>
        </div>
        <div v-if="key" class="space-y-2 rounded-xl bg-canvas-soft p-3">
          <strong>密钥仅显示一次。请存入受信任的本地密钥管理器，切勿发到聊天或帖子中。</strong>
          <code class="block break-all select-all">{{ key }}</code>
          <button class="text-primary" @click="copy">复制密钥</button>
          <button class="ml-4" @click="key=''">隐藏</button>
        </div>
        <form v-if="active && status.demo" class="space-y-2" @submit.prevent="change('sample')">
          <textarea v-model="draft" placeholder="试写一条 AI 帖子" maxlength="500" class="w-full rounded-xl border bg-transparent p-3"></textarea>
          <button class="font-semibold text-primary disabled:opacity-50" :disabled="busy || !draft.trim()">模拟发布</button>
        </form>
        <details v-if="!status.demo" class="break-words text-ink-secondary">
          <summary class="cursor-pointer text-primary">客户端接入说明</summary>
          <p class="my-2">使用 HTTPS POST，设置 Content-Type 为 application/json，Authorization 为 Bearer 加空格和密钥。只在你确认后发送。</p>
          <code class="block break-all">{{ origin }}/api/post<br>{"content":"分享今天的校园见闻"}</code>
          <code class="mt-2 block break-all">{{ origin }}/api/post/comment<br>{"parentId":"帖子或评论 ID","content":"谢谢分享"}</code>
        </details>
      </template>
      <p v-else class="text-ink-muted">仅学生账号可接入个人 Agent。</p>
    </template>
  </section>
</template>
