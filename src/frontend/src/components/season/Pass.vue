<script setup lang="ts">
import {ref,computed,watch} from 'vue'
import {useSeason} from '../../stores/season'
import {dayMs} from '../../utils/seasons'
import Scenery from './Scenery.vue'
const s=useSeason()
const card=computed(()=>s.active)
const back=ref(false)
watch(card,()=>{back.value=false})
const seat=computed(()=>String(1+s.day%32).padStart(2,'0'))
const encore=[
 '芙蕾雅的苹果藏在座位下。今天，把好运分一半给同桌吧。',
 '舞台灯亮了。给今天的自己写一句开场白吧。',
 '返场时间到了。哪件开心的小事，值得再来一次？',
 '你的应援色是星空蓝。放学时，记得抬头看一眼天空。',
 '这一站是校园。下一站，交给你来命名。'
]
const date=computed(()=>new Date(s.day*dayMs).toISOString().slice(5,10).replace('-','.'))
</script>
<template>
<section v-if="card" class="pass-wrap" :class="{folded:s.compact,flightpass:card.id==='stage'}">
  <button v-if="s.compact" class="w-full text-left" @click="s.fold()">{{card.colors[4]}}　{{card.name}} · 展开{{card.id==='stage'?'门票':'明信片'}}</button>
  <div v-else class="pass" :style="{background:card.colors[0]}">
    <button type="button" class="face" :aria-expanded="back" @click="back=!back">
      <Scenery :card="card"/>
      <span class="face-text" v-if="!back">
        <small v-if="card.id==='stage'">MACROSS　Δ × F</small>
        <small v-else>{{s.preview?'试穿':s.today?.id===card.id?date:'本周限定'}}　/　{{card.name}}</small>
        <strong>{{card.title}}</strong>
        <span v-if="card.id==='stage'" class="itinerary">
          <span>DATE<b>{{date}}</b></span><i></i><span>SEAT<b>A{{seat}}</b></span>
        </span>
        <span v-else class="hint">翻面读信　↗</span>
      </span>
      <span class="face-text reverse" :class="{ticket:card.id==='stage'}" v-else>
        <small>{{card.name}}　/　{{card.id==='stage'?'ADMIT ONE':'致今天的你'}}</small>
        <span>{{card.id==='stage'?encore[s.day%encore.length]:card.note}}</span><span class="hint">返回正面　↩</span>
      </span>
    </button>
    <div class="stub">
      <button aria-label="收起卡片" @click="s.fold()">−</button>
      <button v-if="s.preview" @click="s.preview=''">退出<br>试穿</button>
      <button v-else class="stamp" :aria-pressed="s.album.includes(card.id)" @click="s.collect()">
        <b>{{card.colors[4]}}</b>{{s.album.includes(card.id)?'已盖章':'盖章'}}
      </button>
    </div>
  </div>
  <div v-if="!s.compact && !s.preview && s.auto && s.available.length>1" class="flex items-center flex-wrap gap-2 py-2" role="group" aria-label="切换本周节日">
    <span class="text-xs text-ink-muted">本周限定</span>
    <button v-for="event in s.available" :key="event.id" type="button" :aria-pressed="event.id===card.id"
      class="rounded-full px-3 py-2 text-xs font-medium" :class="event.id===card.id?'bg-ink text-canvas':'bg-hover'"
      @click="s.selected=event.id">{{event.name}}<span v-if="s.album.includes(event.id)" aria-label="已盖章"> ✓</span></button>
  </div>
</section>
</template>
<style scoped>
.pass-wrap{padding:10px 14px 4px}
.folded{font-size:13px;color:var(--scene-ink);padding-block:12px;border-bottom:1px solid var(--border-subtle)}
.pass{display:flex;position:relative;border-radius:15px;overflow:hidden;color:white;height:clamp(108px,28vw,158px);mask:radial-gradient(circle at calc(100% - 52px) 0,transparent 6px,black 6.5px) intersect,radial-gradient(circle at calc(100% - 52px) 100%,transparent 6px,black 6.5px)}
.face{position:relative;flex:1;text-align:left;overflow:hidden}
.face-text{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:5px;padding:0 5%;background:linear-gradient(90deg,var(--scene-dark),transparent 69%);text-shadow:0 1px 6px #0006}
.face-text small{letter-spacing:1px;font:600 11px monospace;color:var(--scene-bright)}
.face-text strong{font:900 clamp(21px,6vw,34px)/1.3 serif;letter-spacing:.08em}
.hint{font-size:11px}
.reverse{background:color-mix(in srgb,var(--scene-dark) 91%,transparent);font-size:14px}
.ticket{padding-right:22%}
.ticket::after{content:"";position:absolute;right:6%;height:64%;width:12%;background:repeating-linear-gradient(0deg,white 0 1px,transparent 1px 4px,white 4px 7px,transparent 7px 9px,white 9px 11px,transparent 11px 15px);opacity:.7}
@media(max-width:355px){.reverse{font-size:12px;line-height:1.3}}
.stub{display:flex;flex-direction:column;align-items:center;width:52px;border-left:1px dashed #fff7;background:#ffffff10}
.stub button{width:100%;height:34%;font-size:20px}
.stub button+button{font-size:11px;height:66%;line-height:1.6;color:var(--scene-bright)}
.stamp b{display:block;font-size:18px;border:1px dashed;border-radius:50%;width:30px;height:30px;margin:0 auto 3px}
.stamp[aria-pressed=true] b{transform:rotate(-16deg);background:var(--scene-bright);color:var(--scene-dark);border:3px double}
@media(prefers-reduced-motion:no-preference){
  :root:not([data-motion=reduced]) .face-text{animation:open-pass .24s ease-out}
  :root:not([data-motion=reduced]) .stamp[aria-pressed=true] b{animation:seal .28s ease-out}
}
@keyframes open-pass{from{transform:translateY(5px);opacity:.4}}
@keyframes seal{from{transform:scale(1.6) rotate(-32deg);opacity:.2}}
 .flightpass:not(.folded){padding:0}
.flightpass .pass{height:clamp(136px,36vw,204px);mask:none;border-radius:0}
.flightpass .face-text:not(.reverse){gap:6px;background:linear-gradient(90deg,#08112bf7,#101838aa 28%,transparent 63%),linear-gradient(0deg,#0713317a,transparent 32%)}
.flightpass .face-text small{color:#86f3ff;letter-spacing:2px;font:700 10px monospace}
.flightpass .face-text strong{font:900 italic clamp(25px,7vw,38px)/1.18 sans-serif;letter-spacing:.06em}
.itinerary{display:flex;align-items:center;gap:9px;margin-top:6px;font:9px monospace;letter-spacing:1px;color:#abc6e8}
.itinerary b{display:block;font:600 14px monospace;color:white}
.itinerary i{height:20px;border-left:1px solid #ffffff70;transform:skew(-12deg)}
.flightpass .stub{position:absolute;right:8px;inset-block:8px;width:44px;border:none;background:none;justify-content:space-between;align-items:flex-end}
.flightpass .stub button{background:#071531b8;border:1px solid #ffffff40;border-radius:50%;width:34px;height:34px;line-height:1}
.flightpass .stub .stamp{width:44px;height:52px;border-radius:13px;display:grid;place-items:center;padding:5px;color:#d9ffff}
.flightpass .stamp b{font-size:16px;width:23px;height:23px;line-height:21px;border:1px solid}
.flightpass .ticket{padding-right:33%}
.flightpass .ticket::after{right:18%;width:9%}
</style>
