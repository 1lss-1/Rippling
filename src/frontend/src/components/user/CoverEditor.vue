<script setup lang="ts">
import {onBeforeUnmount,ref,shallowRef,computed} from "vue";
import AppDialog from "../common/AppDialog.vue";
import {uploadCover} from "../../api/upload";
import {apiDelete} from "../../api/client";
import {showToast} from "../../utils/toast";
const props=defineProps<{current?:string|null}>();
const emit=defineEmits<{saved:[url:string|null]}>();
const open=ref(false),busy=ref(false),file=ref<HTMLInputElement>();
const img=shallowRef<HTMLImageElement>(),zoom=ref(1),x=ref(.5),y=ref(.5);
const frame=computed(()=>{
 const im=img.value;
 if(!im)return {w:1,h:1};
 const scale=Math.max(1500/im.width,500/im.height)*zoom.value;
 return {w:im.width*scale/1500,h:im.height*scale/500};
});
onBeforeUnmount(reset);
function reset(){if(img.value)URL.revokeObjectURL(img.value.src);img.value=undefined;zoom.value=1;x.value=y.value=.5}
async function choose(){
 const f=file.value?.files?.[0];if(!f)return;
 file.value!.value="";
 if(!["image/jpeg","image/png","image/webp"].includes(f.type)||f.size>20*1024*1024)return showToast("请选择 20 MB 以内的 JPG、PNG 或 WebP","error");
 const url=URL.createObjectURL(f),im=new Image();
 busy.value=true;
 try{im.src=url;await im.decode();reset();img.value=im}
 catch{showToast("无法读取图片","error")}
 finally{if(img.value!==im)URL.revokeObjectURL(url);busy.value=false}
}
let last=[0,0];
function down(e:PointerEvent){
 (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);last=[e.clientX,e.clientY];
}
function move(e:PointerEvent){
 const el=e.currentTarget as HTMLElement;
 if(!img.value||!el.hasPointerCapture(e.pointerId))return;
 const shift=(p:number,d:number,n:number)=>n<.01?.5:Math.min(1,Math.max(0,p-d/n));
 x.value=shift(x.value,e.clientX-last[0],el.clientWidth*(frame.value.w-1));
 y.value=shift(y.value,e.clientY-last[1],el.clientHeight*(frame.value.h-1));
 last=[e.clientX,e.clientY];
}
async function save(remove=false){
 if(busy.value)return;
 busy.value=true;
 try{
 let url=null;
 if(remove){await apiDelete("/api/upload/cover")}
 else{
 const canvas=document.createElement("canvas");canvas.width=1500;canvas.height=500;
 const {w,h}=frame.value;
 canvas.getContext("2d")!.drawImage(img.value!,1500*(1-w)*x.value,500*(1-h)*y.value,1500*w,500*h);
 const encode=(q:number)=>new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(),"image/jpeg",q));
 let blob=await encode(.9);if(blob.size>524288)blob=await encode(.72);
 url=(await uploadCover(new File([blob],"cover.jpg",{type:"image/jpeg"}))).url;
 }
 emit("saved",url);open.value=false;reset();showToast("封面已更新","success");
 }catch(e){if(!(e instanceof Error && e.message))showToast("保存失败，请重试","error")}
 finally{busy.value=false}
}
</script>
<template>
<button class="absolute bottom-2 right-3 rounded-full bg-black/65 px-3 py-2 text-xs font-semibold text-white" @click="open=true">更换封面</button>
<AppDialog v-model:open="open" title="主页封面" description="封面对访问主页的人可见。保存计入每周图片额度。" :dismissible="!busy" @close="reset">
  <div class="relative aspect-[3/1] touch-none overflow-hidden rounded-xl bg-canvas-soft" @pointerdown="down" @pointermove="move">
    <img v-if="img" :src="img.src" class="absolute max-w-none pointer-events-none" :style="{width:frame.w*100+'%',left:(1-frame.w)*x*100+'%',top:(1-frame.h)*y*100+'%'}" alt="裁剪预览"/>
    <img v-else-if="props.current" :src="props.current" class="w-full" alt="当前封面"/>
    <button v-else class="h-full w-full text-primary" @click="file?.click()">＋ 选择图片</button>
  </div>
  <label v-if="img" class="mt-4 flex items-center gap-3 text-sm">拖动调整位置<input class="flex-1 min-w-0" type="range" min="1" max="3" step=".01" v-model.number="zoom" aria-label="缩放封面"/></label>
  <input hidden type="file" accept="image/jpeg,image/png,image/webp" ref="file" @change="choose"/>
  <div class="mt-5 flex items-center gap-4 text-sm">
   <button :disabled="busy" @click="file?.click()">选择图片</button>
   <button v-if="current" :disabled="busy" class="text-danger" @click="save(true)">恢复默认</button>
   <button class="btn-primary ml-auto" :disabled="busy||!img" @click="save()">{{busy?'处理中…':'保存封面'}}</button>
  </div>
</AppDialog>
</template>
