import {ref} from 'vue'
import {invoke} from '@tauri-apps/api/core'
export const ip=ref(localStorage.getItem('holo.ip')||''),pin=ref(''),readAloud=ref(false),status=ref('未连接'),enabled=ref(false)
let mode=1,last=-1,stamp=0,busy=false,epoch=0,next='',lastLine='',saidAt=0
export function connect(){
 if(enabled.value){enabled.value=false;epoch++;next='';pin.value='';status.value='已断开';readAloud.value=false;return}
 if(!/^\d{6}$/.test(pin.value)){status.value='需要设备设置页六位 PIN';return}
 enabled.value=true;epoch++;localStorage.setItem('holo.ip',ip.value);status.value='连接中…';stamp=0;void send()
}
export function petTick(value:number){
 mode=value
 if(enabled.value && (mode!==last||Date.now()-stamp>=2200))void send()
}
export function speak(text:string,test=false){
 if(!enabled.value||(!test&&!readAloud.value))return
 const line=text.replace(/```[\s\S]*?```|https?:\/\/\S+|[*#`]/g,' ').trim()
 if(!line||(!test&&line===lastLine&&Date.now()-saidAt<8000))return
 lastLine=line;saidAt=Date.now();next=line.slice(0,192);void send()
}
async function send(){
 if(busy||!enabled.value)return
 const e=epoch,speech=next;next='';busy=true;last=mode;stamp=Date.now()
 try{
  const s=await invoke<string>('holo_send',{ip:ip.value.trim(),pin:pin.value,mode,speech})
  if(e!==epoch)return
  status.value=({voice:'设备朗读中',ready:'已连接',music:'设备播放音乐中',muted:'设备已静音'} as Record<string,string>)[s]||s
 }catch(error){
  if(e!==epoch)return
  status.value=String(error)
  if(/PIN|IPv4|固件|异常/.test(status.value)){enabled.value=false;next='';readAloud.value=false}
 }finally{busy=false;if(next&&enabled.value)void send()}
}