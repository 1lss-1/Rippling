<script setup lang="ts">
import { ref,onMounted } from "vue";
import { apiGet,apiPost } from "../../api/client";
import { showToast } from "../../utils/toast";
import {preparePostPhoto} from "../../utils/compressImage";
import {uploadImage} from "../../api/upload";
import {stripImages,extractImageUrls} from "../../utils/markdownImages";
const images=ref<string[]>([]);
async function select(e:Event){
 const el=e.target as HTMLInputElement;
 if(!el.files?.length||busy.value)return;
 busy.value=true;
 try{
  for(const file of Array.from(el.files).slice(0,6-images.value.length)){
   const full=await preparePostPhoto(file,1536*1024);
   const thumb=await preparePostPhoto(file,256*1024,true);
   images.value.push((await uploadImage(full,thumb)).url)
  }
 }catch{showToast("未能添加图片，请检查文件或上传额度","error")}
 finally{busy.value=false;el.value=""}
}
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
  await apiPost("/api/campus/announcement",remove?{remove:current.value?.id}:{title:title.value,content:content.value,images:images.value});
  if(!remove){title.value=content.value="";images.value=[]}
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
  <p class="whitespace-pre-wrap break-words">{{stripImages(current.content)}}</p>
  <img v-for="url in extractImageUrls(current.content)" :key="url" :src="url" class="size-20 rounded-lg inline object-cover m-1" alt="公告配图">
  <button :disabled="busy" @click="publish(true)" class="mt-3 text-sm text-primary">取消首页展示</button>
 </div>
 <form @submit.prevent="publish()" class="grid gap-3">
  <h2 class="text-lg font-bold">发布校园公告</h2>
  <p class="text-sm text-ink-muted">公告以你的身份公开发布，固定在「为你推荐」首条。替换或取消展示后，原帖仍然可见。</p>
  <input class="input-base" v-model.trim="title" required maxlength="60" placeholder="公告标题">
  <textarea class="input-base" rows="6" v-model.trim="content" required maxlength="500" placeholder="写明时间、地点和注意事项"></textarea>
  <div class="flex flex-wrap gap-2">
   <div v-for="(url,i) in images" :key="url" class="relative"><img :src="url" class="size-20 object-cover rounded-xl" alt="配图预览"><button type="button" :disabled="busy" class="absolute top-0 right-0 rounded-full bg-black/70 text-white size-6" aria-label="移除图片" @click="images.splice(i,1)">×</button></div>
   <label v-if="images.length<6" class="cursor-pointer text-primary py-2">＋ 添加图片 {{images.length}} / 6<input type="file" accept="image/jpeg,image/png,image/webp" multiple :disabled="busy" class="sr-only" @change="select"></label>
  </div>
  <div class="flex items-center justify-between"><span class="text-sm text-ink-muted">{{content.length}} / 500</span>
  <button class="btn-primary" :disabled="busy||!title||!content">发布公告</button></div>
 </form>
</section>
</template>
