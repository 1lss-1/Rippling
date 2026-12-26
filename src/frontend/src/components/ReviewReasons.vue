<script setup lang="ts">
import {ref} from "vue";
import {useAuthStore} from "../stores/auth";
import {showToast} from "../utils/toast";
const selected=defineModel<string>();
const standard=["人身攻击或辱骂","泄露个人隐私","骚扰或威胁","广告或重复刷屏","传播不实信息","未发现违规"];
const key="ly.reasons."+useAuthStore().userId;
const custom=ref<string[]>([]),adding=ref(false),text=ref("");
try{
 const list=JSON.parse(localStorage.getItem(key)||"[]");
 if(Array.isArray(list))custom.value=list.filter(x=>typeof x==="string");
}catch{/* 不影响预置选项 */}
function save(list:string[]){
 try{localStorage.setItem(key,JSON.stringify(list));custom.value=list}
 catch{showToast("此浏览器无法保存常用语","error")}
}
function add(){
 if(!text.value)return;
 if(!standard.includes(text.value))save([...new Set([...custom.value,text.value])]);
 selected.value=text.value;
 text.value="";
 adding.value=false;
}
</script>
<template>
<div class="space-y-2">
 <div class="flex flex-wrap gap-2">
  <span v-for="item in [...standard,...custom]" :key="item" class="flex max-w-full overflow-hidden rounded-2xl border border-subtle text-sm" :class="selected===item?'bg-accent-soft text-primary':'text-ink-secondary'">
    <button type="button" class="break-all px-3 py-2 text-left" :aria-pressed="selected===item" @click="selected=item">{{item}}</button>
    <button v-if="custom.includes(item)" class="pr-3" :aria-label="'移除常用语 '+item" @click="save(custom.filter(x=>x!==item))">×</button>
  </span>
  <button class="px-2 py-1 text-sm text-primary" @click="adding=!adding">＋ 添加常用判定语</button>
 </div>
 <form v-if="adding" @submit.prevent="add">
  <input class="input-base" v-model.trim="text" placeholder="输入常用判定语" maxlength="120" required>
  <div class="mt-2 flex items-center justify-between gap-2 text-xs"><span class="text-ink-muted">仅保存在当前浏览器，请勿填写个人信息。</span><button class="shrink-0 btn-primary">保存并选用</button></div>
 </form>
</div>
</template>
