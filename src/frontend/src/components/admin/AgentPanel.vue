<script setup lang="ts">
import {ref,onMounted} from "vue"
import {apiGet,apiPost} from "../../api/client"
type Row={owner:string;username:string;calls:number;disabled:number;reason:string;scopes:number;expires:number}
const path="/api/campus/agent/manage"
const q=ref(""),rows=ref<Row[]>([]),busy=ref(false)
async function load(){
  busy.value=true
  try{rows.value=await apiGet<Row[]>(path+"?q="+encodeURIComponent(q.value.trim()))}
  finally{busy.value=false}
}
onMounted(load)
async function toggle(row:Row){
  const reason=prompt(row.disabled?"解除限制后，学生需重新授权。请填写原因。":"将撤销密钥，清空草稿，不影响学生本人。请填写停用原因。")
  if(!reason?.trim())return
  busy.value=true
  try{await apiPost(path,{owner:row.owner,disabled:!row.disabled,reason});await load()}
  finally{busy.value=false}
}
</script>
<template>
<section class="p-4 space-y-4 text-sm">
  <h2 class="font-bold text-lg">个人 Agent 管理</h2>
  <p class="text-ink-muted">显示最近使用或已停用的助手，最多 50 项。操作会记入管理日志，不影响学生本人登录。</p>
  <form class="flex gap-2" @submit.prevent="load">
    <input v-model="q" maxlength="80" placeholder="昵称或用户 ID" class="min-w-0 flex-1 rounded-full bg-hover px-4"/>
    <button :disabled="busy" class="bg-ink text-canvas rounded-full px-4 py-2">搜索</button>
  </form>
  <article v-for="r in rows" :key="r.owner" class="flex gap-3 items-center border-t border-subtle pt-4">
    <div class="flex-1 min-w-0 break-words">
      <strong>{{r.username}}</strong> · {{r.disabled?'已停用':'已授权'}}
      <p class="text-ink-muted text-xs my-1">{{['读取','发帖','回复'].filter((_,i)=>r.scopes&(1<<i)).join('、')}} · {{r.calls||0}} 次调用</p>
      <p v-if="r.disabled">{{r.reason}}</p>
    </div>
    <button :disabled="busy" class="border rounded-full px-3 py-2" @click="toggle(r)">{{r.disabled?'解除限制':'停用助手'}}</button>
  </article>
  <p v-if="!busy && !rows.length" class="text-ink-muted">暂无符合条件的助手</p>
</section>
</template>
