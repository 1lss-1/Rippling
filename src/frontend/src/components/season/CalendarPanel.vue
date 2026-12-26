<script setup lang="ts">
import {ref,computed} from 'vue'
import {calendar,stage} from '../../utils/seasons'
import {useSeason} from '../../stores/season'
import AppSwitch from '../common/AppSwitch.vue'
import Scenery from './Scenery.vue'
const s=useSeason()
const memory=ref('')
const pick=ref(s.preview||s.current?.id||'L8/15')
const chosen=computed(()=>calendar.find(c=>c.id===pick.value)!)
</script>
<template>
<section class="mt-5 border-y border-subtle py-4">
  <div class="flex items-center justify-between">
    <label for="holiday-auto" class="text-sm font-semibold">自动切换节日主题</label>
    <AppSwitch id="holiday-auto" :model-value="s.auto" @update:model-value="s.auto=$event"/>
  </div>
  <p class="text-xs text-ink-muted mt-2 leading-5">按北京时间，装扮从节日当天保留到本周日，周日的节日提前一天开启。期间都可以在首页盖章。</p>
  <p v-if="s.auto && s.available.length" class="mt-2 text-sm">本周限定 · {{s.available.map(c=>c.name).join('、')}}</p>
  <details class="mt-3" :open="!!s.preview">
    <summary class="text-sm cursor-pointer"><span v-if="s.canPreview">节日试衣间 · {{calendar.length}} 个节日　</span><span v-else>我的印章　</span>已集 {{s.album.length}} 枚章</summary>
    <template v-if="s.canPreview">
    <div class="relative aspect-[3/1] overflow-hidden rounded-xl mt-3">
      <Scenery :card="chosen"/>
      <div class="absolute inset-0 flex flex-col justify-center pl-4 text-white bg-gradient-to-r from-black/40 to-transparent">
        <small>{{chosen.name}}</small><strong class="text-xl">{{chosen.title}}</strong>
      </div>
    </div>
    <div class="flex gap-2 mt-3 text-sm">
      <select aria-label="节日" v-model="pick" class="flex-1 rounded-full px-3 bg-hover" @change="s.preview=''">
        <option v-for="c in calendar" :key="c.id" :value="c.id">{{c.name}}</option>
      </select>
      <button class="bg-black text-white rounded-full px-4 py-2" @click="s.preview=s.preview?'':pick">{{s.preview?'退出试穿':'试穿主题'}}</button>
    </div>
    <p v-if="s.preview" class="text-xs mt-2">刷新或跨日后结束试穿。<RouterLink to="/" class="text-primary">去首页看看 →</RouterLink></p>
    </template>
    <p class="mt-3 text-xs text-ink-muted">在首页点击盖章，收藏到这台设备。<span v-if="s.canPreview">试穿时不盖章。</span></p>
    <div class="flex gap-2 mt-2 flex-wrap">
      <button type="button" @click="memory=c.note" v-for="c in [stage,...calendar].filter(x=>s.album.includes(x.id))" :key="c.id" class="rounded-full px-3 py-1 text-xs" :style="{background:c.colors[0],color:c.colors[2]}">{{c.colors[4]}} · {{c.name}}</button>
    </div>
    <p v-if="memory" class="mt-3 text-sm" role="status">{{memory}}</p>
  </details>
</section>
</template>
