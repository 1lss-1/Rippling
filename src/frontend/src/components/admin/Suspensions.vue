<script setup lang="ts">
import {ref,onMounted} from "vue";
import {apiGet,apiPost} from "../../api/client";
import {showToast} from "../../utils/toast";
type Student={userId:string;username:string;suspendUntil:number};
const students=ref<Student[]>([]),query=ref(""),selected=ref(""),hours=ref(24),reason=ref(""),busy=ref(false);
const active=(s:Student)=>s.suspendUntil>Date.now()/1000;
async function load(){
 busy.value=true;
 try{
  students.value=await apiGet("/api/campus/students?search="+encodeURIComponent(query.value));
  selected.value="";
 }catch{students.value=[]}finally{busy.value=false}
}
async function apply(s:Student){
 const duration=hours.value;
 if(busy.value||!reason.value.trim()||!confirm(`确定${duration?"封禁":"解封"}「${s.username}」${duration?duration+" 小时":""}？`))return;
 busy.value=true;
 try{
  await apiPost("/api/campus/suspension",{userId:s.userId,hours:duration,reason:reason.value});
  showToast(duration?"已限时封禁":"已解除封禁","success");
  await load();
 }catch{/* API 提示 */}finally{busy.value=false}
}
onMounted(load)
</script>
<template>
<section class="p-4">
<h2 class="text-lg font-bold">学生账号</h2>
<p class="my-2 text-sm text-ink-muted">封禁期间只能浏览和申诉，到期自动恢复。操作将记入管理记录。</p>
<form class="flex gap-2 mb-3" @submit.prevent="load"><input class="input-base min-w-0 flex-1" v-model.trim="query" placeholder="搜索昵称或用户 ID" maxlength="80"><button class="btn-primary" :disabled="busy">搜索</button></form>
<p v-if="!busy&&!students.length">未找到匹配的学生</p>
<div v-for="s in students" :key="s.userId" class="border-b border-subtle py-3">
<button :disabled="busy" class="flex w-full items-center justify-between text-left gap-2" @click="selected=selected===s.userId?'':s.userId;reason='';hours=active(s)?0:24">
<span class="min-w-0 font-bold break-all">{{s.username}}<small class="block text-ink-muted font-normal">{{s.userId}}</small></span>
<span class="text-sm text-primary shrink-0">{{active(s)?'封禁至 '+new Date(s.suspendUntil*1000).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"}):'限时封禁'}} ›</span></button>
<form v-if="selected===s.userId" class="mt-3 grid gap-2" @submit.prevent="apply(s)">
<select v-model="hours" class="input-base" aria-label="封禁时长"><option v-if="active(s)" :value="0">立即解封</option><option v-for="n in [1,24,72,168,720]" :key="n" :value="n">从现在起封禁 {{n===1?'1 小时':n/24+' 天'}}</option></select>
<input class="input-base" v-model.trim="reason" required maxlength="200" placeholder="填写处理原因（必填）">
<button class="btn-primary justify-self-end" :disabled="busy||!reason">{{hours?'确认封禁':'确认解封'}}</button></form>
</div>
<p v-if="students.length===40" class="text-sm text-ink-muted">仅显示前 40 位，请输入更完整的昵称或 ID。</p>
</section>
</template>
