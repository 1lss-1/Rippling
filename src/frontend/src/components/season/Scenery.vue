<script setup lang="ts">
import {useId} from 'vue'
import type {Card} from '../../utils/seasons'
defineProps<{card:Card}>()
const id='sky'+useId()
</script>
<template>
<div class="scenery" aria-hidden="true">
<img v-if="card.scene==='stage'" src="../../assets/freyja.webp" alt="">
<svg v-else viewBox="0 0 600 200" preserveAspectRatio="xMidYMid slice" :fill="card.colors[2]">
  <defs>
    <linearGradient :id="id" x2="1" y2=".5">
      <stop :stop-color="card.colors[0]"/><stop offset="1" :stop-color="card.colors[1]"/>
    </linearGradient>
  </defs>
  <rect width="600" height="200" :fill="'url(#'+id+')'"/>
  <g v-for="i in 35" :key="i" :transform="'translate('+((i*83)%600)+' '+((i*i*43)%179)+')'">
    <path v-if="i%5===0" d="M0-7Q0 0 6 0Q0 0 0 7Q0 0-6 0Q0 0 0-7"/>
    <circle v-else :r="1+i%3*.6" :opacity=".3+i%4*.15"/>
  </g>
  <circle v-for="r in [108,86,68]" :key="r" cx="424" cy="92" :r="r" opacity=".09"/>
  <circle cx="424" cy="92" r="59" :opacity="['moon','river','night'].includes(card.scene)?1:.22"/>
  <path d="M0 188 Q130 130 269 174 T480 140 T620 120V200H0Z" :fill="card.colors[0]" opacity=".6"/>
  <path d="M0 201 Q137 152 310 186 T640 130V210H0Z" :fill="card.colors[0]"/>
  <g v-if="card.scene==='lantern'">
    <g v-for="(x,i) in [318,500,407]" :key="x" :transform="'translate('+x+' '+[53,42,88][i]+') scale('+[.51,.7,1][i]+')'">
      <path d="M0-180V79 M-4 58V76 M4 58V76" stroke="#ffda82" stroke-width="3"/>
      <ellipse rx="53" ry="45" fill="#fa4527" stroke="#ffdb80" stroke-width="3"/>
      <ellipse v-for="r in [20,39]" :key="r" :rx="r" ry="45" fill="none" stroke="#ffb24e" stroke-width="2"/>
      <path d="M-20-44H20M-20 44H20" stroke="#ffdf85" stroke-width="10"/>
      <circle r="22"/><text text-anchor="middle" y="10" font-size="26" font-weight="bold" fill="#aa2023">{{card.id==='L1/15'?'谜':card.id==='10/1'?'庆':card.id==='eve'?'春':'福'}}</text>
    </g>
  </g>
  <g v-else-if="card.scene==='moon'">
    <path d="M348 159q-18-31 6-41q-13-42 0-40q8 0 9 36q6-40 17-32q8 5-7 36q24 8 10 25q36-3 34 29h-73Z" fill="#fff5db"/>
    <circle cx="377" cy="129" r="2.6" fill="#371f52"/>
    <circle cx="418" cy="162" r="8" fill="white"/>
    <path d="M451 139h145v-26h-42q-18-44-42-7q-24-10-29 16h-32a8 8 0 0 0 0 17M232 71h148q10-12-8-14h-30q-9-33-33-14q-17-7-22 13h-55Z" fill="#ffe8e0" opacity=".61"/>
  </g>
  <g v-else-if="card.id==='3/12'">
    <path d="M413 184Q369 109 466 36Q499 110 413 135M400 153Q310 143 322 73Q408 79 400 153" fill="#95e098"/>
    <path d="M417 198Q385 119 456 61M413 182L342 98" fill="none" stroke="#fffaba" stroke-width="6"/>
  </g>
  <g v-else-if="card.scene==='river'">
    <path d="M0 165L245 119L310 142L365 94L432 148L499 85L600 150V200H0Z" fill="#045152"/>
    <path d="M217 161Q321 127 382 157T616 144V177Q482 207 368 172T217 161" fill="#48cfb9"/>
    <path d="M310 119l27 5 9-23-10-11 22 4 8-13 2 20 16 21-12-3q81 27 149-10l-39 36H360l-17-25-26 11Z" fill="#e25c32" stroke="#ffdc7c" stroke-width="5"/>
    <circle cx="353" cy="108" r="4"/>
    <path d="M392 119l-20 43M425 119l-20 43M458 119l-20 43M491 119l-20 43" stroke="#fff2b9" stroke-width="6"/>
  </g>
  <g v-else-if="card.scene==='snow'">
    <path d="M0 201Q222 188 355 161T634 163V210Z" fill="#dcf7ff"/>
    <g v-for="x in [315,510,414]" :key="x" :transform="'translate('+x+' '+(x===414?40:103)+') scale('+(x===414?1:.46)+')'">
      <path d="M0 0L-35 49H-20L-50 85H-33L-69 124H69L33 85H50L20 49H35Z" fill="#016456" stroke="#e0fffb" stroke-width="5"/>
      <path d="M0-23L6-6L24-5L9 6L14 22L0 12L-14 22L-9 6L-24-5L-6-6Z"/>
      <circle v-for="i in 9" :key="i" :cx="(i%3-1)*i*5" :cy="26+i*10" r="5" :fill="i%2?'#ffce55':'#fa5657'"/>
    </g>
  </g>
  <g v-else-if="card.scene==='night'" transform="translate(422 119)">
    <path d="M-10-40Q5-57-7-73H6L15-39Z" fill="#41213a"/>
    <ellipse v-for="x in [-27,27,0]" :key="x" :cx="x" rx="37" ry="48" fill="#ff8327" stroke="#e7682a" stroke-width="4"/>
    <path d="M-40-5l17-19 12 19ZM40-5L23-24 11-5ZM-39 7l17 8 3-6 36 3 3 9 19-14Q0 60-39 7" fill="#39193a"/>
    <path d="M-127-77q18-8 28 4q14-18 33-15q-18 7-28 31q-13-16-33-20"/>
  </g>
  <g v-else-if="card.id==='easter'">
    <path d="M364 115Q365 57 414 24Q457 42 467 115C477 195 351 195 364 115Z"/>
    <path d="M376 80l19 13 19-13 19 13 19-13M372 131h85" stroke="#e85693" stroke-width="10" fill="none"/>
  </g>
  <g v-else-if="card.scene==='letter'"  transform="translate(412 109) rotate(-12)">
    <rect x="-75" y="-46" width="150" height="94" rx="7"/>
    <path d="M-73-42L0 14L73-42M-73 43L-22-4M73 43L22-4" fill="none" stroke="#d58653" stroke-width="3"/>
    <path d="M0 26C-57-11-12-26 0-9C12-26 57-11 0 26" fill="#ec3867"/>
  </g>
  <g v-else-if="card.scene==='sky'">
    <g v-for="(x,i) in [318,502,411]" :key="x" :transform="'translate('+x+' '+[115,126,77][i]+') scale('+(i===2?1:.56)+')'">
      <path v-for="j in 24" :key="j" :transform="'rotate('+j*15+')'" d="M0-21V-53M0-65V-66" :stroke="j%2?'#ffac91':'#fff3aa'" stroke-width="4" stroke-linecap="round"/>
    </g>
  </g>
  <g v-else>
    <g v-for="(x,i) in [329,504,419]" :key="x" :transform="'translate('+x+' '+[76,66,110][i]+') scale('+(i===2?1:.62)+')'">
      <path d="M0 0Q0 60 24 160" stroke="#ffc68b" stroke-width="4" fill="none"/>
      <path v-for="j in 8" :key="j" :transform="'rotate('+j*45+')'" d="M0 0Q-36-43 0-65Q36-43 0 0" :fill="j%2?card.colors[3]:card.colors[2]"/>
      <circle r="17" :fill="card.colors[0]"/>
    </g>
  </g>
</svg>
</div>
</template>
<style scoped>
.scenery,.scenery>*{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none}
</style>
