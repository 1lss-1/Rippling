import {reactive,watch} from 'vue'
const storageKey='ly.reading.v1'
export const reading=reactive({size:15,tapImages:false,enterSend:true})
try{
  const saved=JSON.parse(localStorage.getItem(storageKey)||'{}')
  if([15,17,19].includes(saved.size))reading.size=saved.size
  reading.tapImages=saved.tapImages===true
  reading.enterSend=saved.enterSend!==false
}catch{/* browser storage unavailable */}
watch(reading,p=>{
  document.documentElement.style.setProperty('--reading-size',p.size+'px')
  try{localStorage.setItem(storageKey,JSON.stringify(p))}catch{/* session only */}
},{immediate:true})
