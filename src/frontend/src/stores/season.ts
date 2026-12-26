import {computed,ref,watch} from 'vue'
import {defineStore} from 'pinia'
import {calendar,chinaDay,dayMs,forDay,festivalWindow,stage} from '../utils/seasons'
import {useThemeStore} from './theme'

function read(key:string){
  try{return localStorage.getItem('ly.season.'+key)}catch{return null}
}
function save(key:string,value:string){
  try{localStorage.setItem('ly.season.'+key,value)}catch{/* session only */}
}
export const useSeason=defineStore('season',()=>{
  const theme=useThemeStore()
  const day=ref(chinaDay(Date.now()))
  const auto=ref(read('auto')!=='off')
  const preview=ref('')
  const canPreview=import.meta.env.VITE_LAB_PREVIEW==='1'
  const album=ref((read('album')||'').split(',').filter(Boolean))
  const folded=ref(read('folded')||'')
  const today=computed(()=>forDay(day.value))
  const available=computed(()=>festivalWindow(day.value))
  const selected=ref('')
  const current=computed(()=>available.value.find(c=>c.id===selected.value)??available.value[0])
  const active=computed(()=>(canPreview && calendar.find(c=>c.id===preview.value)) ||
    (auto.value && current.value) || (theme.preset==='stellar'?stage:null))
  const serial=computed(()=>day.value+'-'+active.value?.id)
  const compact=computed(()=>folded.value===serial.value)
  function fold(){folded.value=compact.value?'':serial.value;save('folded',folded.value)}
  function collect(){
    if(!active.value||preview.value||album.value.includes(active.value.id))return
    album.value.push(active.value.id)
    save('album',album.value.join(','))
  }
  function refresh(){
    const next=chinaDay(Date.now())
    if(next!==day.value){preview.value='';selected.value=''}
    day.value=next
  }
  function start(){
    let timer:number
    function schedule(){
      clearTimeout(timer)
      refresh()
      timer=window.setTimeout(schedule,(day.value+1)*dayMs-28800000-Date.now()+100)
    }
    schedule()
    window.addEventListener('pageshow',schedule)
    document.addEventListener('visibilitychange',schedule)
    return ()=>{
      clearTimeout(timer)
      window.removeEventListener('pageshow',schedule)
      document.removeEventListener('visibilitychange',schedule)
    }
  }
  watch(auto,v=>{save('auto',v?'on':'off');preview.value=''})
  watch(()=>theme.preset,()=>{preview.value=''})
  watch(active,c=>{
    const root=document.documentElement
    if(c)root.dataset.scene=c.scene
    else delete root.dataset.scene
    root.style.setProperty('--scene-dark',c?.colors[0]||'')
    root.style.setProperty('--scene-bright',c?.colors[2]||'')
    root.style.setProperty('--scene-tint',c?.colors[3]||'')
  },{immediate:true})
  return {canPreview,auto,preview,today,available,current,selected,active,day,compact,fold,collect,album,start}
})
