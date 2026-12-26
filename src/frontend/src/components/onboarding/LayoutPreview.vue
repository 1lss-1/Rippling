<script setup lang="ts">
import { useFeedLayout } from "../../composables/useFeedLayout";
const {discovery,setLayout}=useFeedLayout();
</script>
<template>
<div class="mt-3 grid grid-cols-2 gap-2" aria-label="选择首页布局">
 <button v-for="grid in [false,true]" :key="String(grid)" :aria-pressed="discovery===grid"
 class="rounded-xl border-2 p-2 text-xs font-bold" :class="discovery===grid?'border-primary text-primary':'border-subtle'" @click="setLayout(grid)">
  <span class="sample" :class="{gridview:grid}" aria-hidden="true">
    <span v-for="n in 4" :key="n" class="mini"><i></i><b></b><em></em></span>
  </span>
  {{grid?'双列瀑布流':'单列时间线'}}
 </button>
</div>
</template>
<style scoped>
.sample {display:block;height:134px;overflow:hidden;margin-bottom:8px;color:var(--text-primary)}
.mini {display:block;position:relative;padding:7px 3px 7px 26px;border-bottom:1px solid #8997a544}
i {display:block;position:absolute;top:7px;left:2px;width:18px;height:18px;background:#1d9bf044;border-radius:50%}
b,em {display:block;background:currentColor;height:4px;border-radius:3px;width:55%;opacity:.6}
em {width:95%;height:3px;margin-top:5px;opacity:.22;box-shadow:0 5px currentColor;margin-bottom:7px}
.gridview{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:46px 32px 56px;column-gap:5px}
.gridview .mini {break-inside:avoid;padding:0 0 7px;border:0}
.gridview i {position:static;width:100%;height:54px;border-radius:6px;margin-bottom:5px;background:linear-gradient(150deg,#6ac8f7 50%,#127985 51%)}
.gridview .mini:nth-child(2) i,.gridview .mini:nth-child(3) i{height:24px;background:linear-gradient(30deg,#e08c80 40%,#ffc07d 41%)}
.gridview .mini:nth-child(1){grid-row:1/3}
.gridview .mini:nth-child(2){grid-area:3/1}
.gridview .mini:nth-child(3){grid-area:1/2}
.gridview .mini:nth-child(4){grid-area:2/2/4}
.gridview em {box-shadow:none;margin-bottom:0}
@media(prefers-reduced-motion:no-preference){
 .mini{animation:scroll-demo 4.8s ease-in-out infinite alternate}
 .gridview .mini{animation-delay:-2.4s}
 @keyframes scroll-demo{0%,25%{transform:translateY(0)}75%,100%{transform:translateY(-6px)}}
}
</style>
