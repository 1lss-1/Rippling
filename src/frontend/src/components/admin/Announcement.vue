<script setup lang="ts">
import { ref,onMounted } from "vue";
import { apiGet,apiPost } from "../../api/client";
import { showToast } from "../../utils/toast";
const current=ref<{id:string;title:string;content:string}|null>(null);
const title=ref(""),content=ref(""),busy=ref(false);
async function load(){
 current.value=await apiGet("/api/campus/announcement")
}
onMounted(()=>load().catch(()=>{}));
async function publish(remove=false){
 if(busy.value||!confirm(remove?"取消首页展示？原帖仍会保留。":"向全校发布这条公告并替换当前公告？"))return;
 busy.value=true;
 try{
  await apiPost("/api/campus/announcement",remove?{remove:current.value?.id}:{title:title.value,content:content.value});
  if(!remove)title.value=content.value="";
  showToast(remove?"已取消首页展示":"公告已发布","success");
  await load();
 }catch{/* API 提示 */}finally{busy.value=false}
}
</script>
<template>
<section class="p-4">
 <div v-if="current" class="mb-5 rounded-2xl bg-hover p-4">
  <p class="text-sm text-primary">正在首页展示</p>
  <RouterLink :to="'/post/'+current.id" class="block my-2 font-bold break-words">{{current.title}}</RouterLink>
  <p class="whitespace-pre-wrap break-words">{{current.content}}</p>
  <button :disabled="busy" @click="publish(true)" class="mt-3 text-sm text-primary">取消首页展示</button>
 </div>
 <form @submit.prevent="publish()" class="grid gap-3">
  <h2 class="text-lg font-bold">发布校园公告</h2>
  <p class="text-sm text-ink-muted">公告以你的身份公开发布，固定在「为你推荐」首条。替换或取消展示后，原帖仍然可见。</p>
  <input class="input-base" v-model.trim="title" required maxlength="60" placeholder="公告标题">
  <textarea class="input-base" rows="6" v-model.trim="content" required maxlength="500" placeholder="写明时间、地点和注意事项（仅限文字）"></textarea>
  <div class="flex items-center justify-between"><span class="text-sm text-ink-muted">{{content.length}} / 500</span>
  <button class="btn-primary" :disabled="busy||!title||!content">发布公告</button></div>
 </form>
</section>
</template>
