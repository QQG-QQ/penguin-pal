import clips from './holoClips.json'
import {ref} from 'vue'
import {invoke} from '@tauri-apps/api/core'
export const ip=ref(localStorage.getItem('holo.ip')||''),pin=ref(''),readAloud=ref(false),status=ref('未连接'),enabled=ref(false)
let mode=1,last=-1,stamp=0,busy=false,epoch=0,next='',lastLine='',saidAt=0
// A non-exportable browser key enables motion only. No PIN is persisted.
function keyStore(action:'get'|'set'|'delete',key?:CryptoKey){
 return new Promise<CryptoKey|undefined>((resolve,reject)=>{
  const open=indexedDB.open('holo-motion',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('key')
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const db=open.result,tx=db.transaction('key','readwrite'),store=tx.objectStore('key')
   const request=action==='get'?store.get('desktop'):action==='set'?store.put(key,'desktop'):store.delete('desktop')
   tx.oncomplete=()=>{db.close();resolve(action==='get'?request.result:undefined)}
   tx.onabort=()=>{db.close();reject(tx.error)}
  }
 })
}
export const remembered=ref(localStorage.getItem('holo.auto')==='1')
export async function remember(){
 if(remembered.value){
  if(enabled.value&&pin.value.length===6)await device('unbind')
  await keyStore('delete')
  localStorage.removeItem('holo.auto')
  remembered.value=false
  if(enabled.value&&!pin.value)connect()
  return
 }
 const raw=await device('bind')
 if(!/^[a-f0-9]{64}$/.test(raw))throw Error('绑定失败')
 const key=await crypto.subtle.importKey('raw',Uint8Array.from(raw.match(/../g)!,v=>parseInt(v,16)),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 await keyStore('set',key)
 localStorage.setItem('holo.auto','1')
 remembered.value=true
}
let automatic='',failedAuth=0
async function resume(){
 const key=await keyStore('get')
 if(!key)throw Error('请用 PIN 重新绑定')
 const nonce=await invoke<string>('holo_device',{ip:ip.value,pin:'',op:'challenge',key:'',hash:'',data:''})
 if(!/^[a-f0-9]{32}$/.test(nonce))throw Error('请用 PIN 重新绑定')
 const mac=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(nonce))
 return Array.from(new Uint8Array(mac),b=>b.toString(16).padStart(2,'0')).join('')
}
export function autoConnect(){
 if(!remembered.value||!ip.value||enabled.value)return
 automatic='';enabled.value=true;epoch++;status.value='正在恢复动作同步';void send()
}
export function connect(){
 automatic='';failedAuth=0
 if(enabled.value){enabled.value=false;epoch++;next='';pin.value='';status.value='已断开';readAloud.value=false;return}
 if(!/^\d{6}$/.test(pin.value)){status.value='需要设备设置页六位 PIN';return}
 enabled.value=true;epoch++;localStorage.setItem('holo.ip',ip.value);status.value='连接中…';stamp=retryAfter=0;void send()
}
export function petMode(activity:string,quiet:boolean,music:boolean,busy:boolean){
 if(quiet||activity==='rest')return 6
 if(music)return 5
 if(busy||activity==='think'||activity==='walk'||activity==='perform')return 4
 if(activity==='greet')return 3
 return activity==='idle'?1:2
}
export interface MotionSample {
 clip:{id:string;loop:boolean;durationMs?:number;frameMs:number;frames:string[]}
 phase:string;revision:number;elapsedMs:number;directory?:string
}
const clipIds:Record<string,number>=clips
let motion='',revision='',sentRevision='',latency=0,retryAfter=0
export function petTick(value:number,sample?:MotionSample,dj?:{elapsed:number;rate:number},frozen=false,bond=65){
 mode=value
 const phase=sample?.phase==='hold'?(clipIds[sample.clip.id+':exit']?'exit':'body'):sample?.phase
 const clip=sample?.clip
 const id=dj?clipIds['dj:body']:sample&&!sample.directory?clipIds[clip!.id+':'+phase]:0
 const loop=dj||clip?.loop?1:0
 const duration=dj?7333:clip?.durationMs??(clip?clip.frameMs*clip.frames.length:1)
 const hold=sample?.phase==='hold'&&!dj
 const speed=frozen||hold?0:Math.min(3,Math.max(0,dj?.rate??1))
 const raw=(dj?.elapsed??sample?.elapsedMs??0)+latency*speed
 const elapsed=hold?Math.max(0,duration-1):loop?raw%duration:Math.min(duration-1,raw)
 revision=[id,dj?'dj':sample?.revision,phase,frozen].join('/')
 motion=id?[id,Math.max(0,Math.floor(elapsed)),Math.round(speed*1000),loop,Math.round(Math.min(100,Math.max(0,bond)))].join(':'):''
 if(enabled.value&&Date.now()>=retryAfter&&(mode!==last||revision!==sentRevision||Date.now()-stamp>=900))void send()
}
export function device(op:string,data='',key='',hash=''){
 if(!enabled.value)throw Error('请先连接设备')
 return invoke<string>('holo_device',{ip:ip.value.trim(),pin:pin.value,op,key,hash,data})
}
export function speak(text:string,test=false){
 if(!enabled.value||!pin.value||(!test&&!readAloud.value))return
 const line=text.replace(/```[\s\S]*?```|https?:\/\/\S+|[*#`]/g,' ').trim()
 if(!line||(!test&&line===lastLine&&Date.now()-saidAt<8000))return
 lastLine=line;saidAt=Date.now();next=line.slice(0,192);void send()
}
async function send(){
 if(busy||!enabled.value)return
 const e=epoch,speech=next;next='';busy=true;last=mode;sentRevision=revision;stamp=Date.now()
 try{
  if(!pin.value&&!automatic){
   const token=await resume()
   if(e!==epoch)return
   automatic=token
  }
  const s=await invoke<string>('holo_send',{ip:ip.value.trim(),pin:pin.value||automatic,mode,speech,motion})
  failedAuth=0
  if(!speech)latency=Math.min(150,(Date.now()-stamp)/2)
  if(e!==epoch)return
  status.value=!pin.value?'仅同步动作，管理请断开后输入 PIN':({voice:'设备朗读中',ready:'已连接',music:'设备播放音乐中',muted:'设备已静音'} as Record<string,string>)[s]||s
 }catch(error){
  if(e!==epoch)return
  if(remembered.value&&pin.value&&String(error).includes('PIN')){
   pin.value='';automatic='';next='';readAloud.value=false
   retryAfter=Date.now()+2200
   return
  }
  if(!pin.value&&automatic&&String(error).includes('PIN')&&failedAuth++<1){
   automatic='';retryAfter=Date.now()+4500;status.value='正在更新配对，请核对 IP';return
  }
  retryAfter=Date.now()+2200
  status.value=String(error)
  if(/PIN|IPv4|固件|异常/.test(status.value)){enabled.value=false;next='';readAloud.value=false}
 }finally{
  busy=false
  if(enabled.value&&Date.now()>=retryAfter&&(next||mode!==last||revision!==sentRevision||e!==epoch))void send()
 }
}