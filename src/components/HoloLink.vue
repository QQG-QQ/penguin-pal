<script setup lang="ts">
import {ip,pin,readAloud,enabled,status,connect,speak} from '../lib/holo'
import {ref,watch} from 'vue'
import {invoke} from '@tauri-apps/api/core'
import {device,remember,remembered} from '../lib/holo'
const note=ref(''),screen=ref<HTMLCanvasElement>(),working=ref(false),alarm=ref('08:00')
const found=ref<string[]>([]),bank=ref(''),preview=ref(false)
watch(enabled,()=>{preview.value=false;note.value='';bank.value='';prev=undefined})
async function run(job:()=>Promise<void>){
 if(working.value)return
 working.value=true
 try{await job()}catch(e){note.value=String(e)}finally{working.value=false}
}
async function find(){
 found.value=await invoke<string[]>('holo_find')
 if(found.value.length===1)ip.value=found.value[0]
 note.value=found.value.length?'请核对设备 IP 再输入 PIN':'未发现设备，请手动输入 IP'
}
let prev:{at:number;count:number;ip:string}|undefined
async function info(){
 const s=JSON.parse(await device('info'))
 if(s.r5!==1||!['A','B'].includes(s.bank))throw Error('需要 R5 固件')
 const now=performance.now()
 const fps=prev&&prev.ip===ip.value&&s.frames>=prev.count&&now-prev.at>500?
    ((s.frames-prev.count)*1000/(now-prev.at)).toFixed(1):'再刷新测量'
 prev={at:now,count:s.frames,ip:ip.value}
 bank.value=s.bank
 note.value=(s.sd?'槽 '+s.bank+' · 可用 '+s.free+'/'+s.total+' MiB · '+s.kbps+' KiB/s · '+s.tracks+' 首':'内置动画 · 未挂载 SD')+
   ' · 画布更新/s '+fps+' · 等帧 '+s.misses+' · 读错 '+s.errors+' · PSRAM 可用 '+Math.floor(s.psram/1024)+' KiB'
 return s
}
async function control(op:string){
 await device(op,op==='alarm'?btoa(alarm.value):'')
 note.value=op==='alarm'?'已设置单次闹钟 '+alarm.value:'已请求 '+op
 if(op==='switch')await info()
}
async function capture(){
 preview.value=false
 const raw=atob(await device('screen'))
 const ctx=screen.value?.getContext('2d')
 if(!ctx||raw.length!==153600)throw Error('预览不可用')
 const frame=ctx.createImageData(240,320)
 for(let i=0;i<raw.length;i+=2){
  const v=(raw.charCodeAt(i)<<8)|raw.charCodeAt(i+1)
  frame.data.set([(v>>11)*255/31,((v>>5)&63)*255/63,(v&31)*255/31,255],i*2)
 }
 ctx.putImageData(frame,0,0)
 preview.value=true
}
function encode(data:Uint8Array){
 let s=''
 for(let i=0;i<data.length;i+=8192)s+=String.fromCharCode(...data.subarray(i,i+8192))
 return btoa(s)
}
async function wallpaper(event:Event){
 const input=event.target as HTMLInputElement,file=input.files?.[0]
 input.value=''
 if(!file)return
 if(file.size>16*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('请选择 16 MiB 以内的 PNG、JPEG 或 WebP')
 const bitmap=await createImageBitmap(file)
 const bg=document.createElement('canvas')
 bg.width=240;bg.height=320
 const ctx=bg.getContext('2d')!
 const scale=Math.max(240/bitmap.width,320/bitmap.height)
 const w=bitmap.width*scale,h=bitmap.height*scale
 ctx.drawImage(bitmap,(240-w)/2,(320-h)/2,w,h)
 bitmap.close()
 const pixels=ctx.getImageData(0,0,240,320).data,out=new Uint8Array(153600)
 for(let i=0;i<pixels.length;i+=4){
  out[i/2]=(pixels[i]&248)|(pixels[i+1]>>5)
  out[i/2+1]=((pixels[i+1]&28)<<3)|(pixels[i+2]>>3)
 }
 await device('wall',encode(out))
 note.value='壁纸已保存到 SD 卡'
}
async function sha(data:ArrayBuffer){
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',data))
 return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
}
async function transfer(files:File[],ota:boolean){
 const target=ip.value,token=pin.value
 const check=()=>{if(ip.value!==target||pin.value!==token||!enabled.value)throw Error('连接已改变，传输取消')}
 if(ota){
  const f=files[0]
  if(!f||f.name.toLowerCase()!=='holo.bin'||f.size>0x7f0000||f.size<1024)throw Error('仅允许 R5 应用文件 holo.bin')
  const data=await f.arrayBuffer(),hash=await sha(data)
  check()
  note.value='正在传输，请勿断电'
  const verified=await device('ota',encode(new Uint8Array(data)),'',hash)
  if(verified!==hash)throw Error('校验不一致，请勿重启')
  note.value='核对设备摘要 '+hash.slice(0,16)+'，完全相同后在设备上确认重启'
  return
 }
 const state=await info()
 if(!state.sd)throw Error('SD 卡未就绪')
 const slot=state.bank==='A'?'B':'A'
 const assets=files.filter(f=>/^C[0-9]{3}\.H5$/i.test(f.name))
 if(!assets.length||assets.length>255||new Set(assets.map(f=>f.name.toUpperCase())).size!==assets.length)throw Error('请选择同一套 Cxxx.H5 文件')
 let changed=0
 for(const [i,f] of assets.entries()){
  if(f.size>1024+240*51200||f.size<52224)throw Error('素材大小异常 '+f.name)
  const data=await f.arrayBuffer(),hash=await sha(data),id=Number(f.name.slice(1,4))
  const key=slot+':'+id+':'
  check()
  note.value='检查 '+(i+1)+'/'+assets.length+' · '+f.name
  if(await device('hash','',key+'0')===hash)continue
  for(let start=0;start<data.byteLength;start+=131072){
   check()
   note.value='传输 '+(i+1)+'/'+assets.length+' · '+Math.floor(start*100/data.byteLength)+'%'
   await device('part',encode(new Uint8Array(data.slice(start,start+131072))),key+start)
  }
  check()
  await device('commit','',key+'0',hash)
  changed++
 }
 note.value='已校验 '+assets.length+' 个片段，更新 '+changed+' 个，目标槽 '+slot+'。请确认素材齐全后切换角色。'
}
function pick(event:Event,ota=false){
 const input=event.target as HTMLInputElement,files=Array.from(input.files??[])
 input.value=''
 if(files.length)void run(()=>transfer(files,ota))
}
</script>
<template>
 <section class="holo">
  <strong>桌面屏幕</strong><small role="status">{{status}}</small>
  <input aria-label="设备 IP" placeholder="Wi-Fi 页的设备 IP" v-model.trim="ip" :disabled="enabled" maxlength="15"/>
  <input aria-label="设备 PIN" placeholder="设备设置页 PIN" type="password" autocomplete="off" v-model="pin" maxlength="6" :disabled="enabled" @keydown.enter="connect"/>
  <button :disabled="working" @click="connect">{{enabled?'断开':'连接'}}</button>
  <button :disabled="!enabled||!pin" @click="speak('你好，我是你的桌宠。',true)">试音</button>
  <label><input type="checkbox" v-model="readAloud" :disabled="!enabled||!pin"/>用屏幕喇叭朗读气泡和回复</label>
  <button v-if="!enabled" :disabled="working" @click="run(find)">发现设备</button>
  <select v-if="!enabled&&found.length>1" v-model="ip"><option v-for="address in found" :key="address">{{address}}</option></select>
  <button v-if="remembered||(enabled&&pin)" :disabled="working" @click="run(remember)">{{remembered?'取消自动同步':'记住动作联动'}}</button>
  <template v-if="enabled&&pin">
   <button :disabled="working" @click="run(async()=>{await info()})">存储与性能 {{bank}}</button>
   <button :disabled="working" @click="run(capture)">屏幕快照</button>
   <button :disabled="working" @click="run(()=>control('scan'))">重新读卡</button>
   <button :disabled="working" @click="run(()=>control('night'))">夜间配色</button>
   <button :disabled="working" @click="run(()=>control('prev'))">上一首</button>
   <button :disabled="working" @click="run(()=>control('next'))">下一首</button>
   <input v-model="alarm" type="time" aria-label="单次闹钟"/>
   <button :disabled="working" @click="run(()=>control('alarm'))">设置闹钟</button>
   <button :disabled="working" @click="run(()=>control('cancel'))">取消计时</button>
   <button :disabled="working" @click="run(()=>control('switch'))">切换 A/B 角色</button>
   <button :disabled="working" @click="run(()=>control('cache'))">清空帧缓存</button>
   <label>首页壁纸<input type="file" accept="image/png,image/jpeg,image/webp" :disabled="working" @change="run(()=>wallpaper($event))"/></label>
   <label>增量同步到备用槽，选择全部 .H5 文件<input type="file" accept=".h5" multiple :disabled="working" @change="pick($event)"/></label>
   <label>先在设备上允许 OTA，再选择 holo.bin<input type="file" accept=".bin" :disabled="working" @change="pick($event,true)"/></label>
  </template>
  <small class="report" role="status">{{note}}</small>
  <canvas ref="screen" v-show="preview&&enabled" width="240" height="320"></canvas>
  <small>仅限可信局域网，传输未加密。自动联动只同步动作，管理或朗读需当前 PIN。</small>
 </section>
</template>
<style scoped>
.holo{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:10px;background:#eef7fc;border-radius:12px;color:#214761;font-size:12px}
.holo>input,.holo>label,.holo>small:last-child{grid-column:1/-1;min-width:0}
.holo>input{padding:6px;border:1px solid #bdd6e4;border-radius:7px}
.holo>button{background:#216888;color:white;border:0;border-radius:8px;padding:6px;cursor:pointer}
.holo>button:disabled{opacity:.5}
.report,.holo canvas{grid-column:1/-1;overflow-wrap:anywhere;max-width:100%}
.holo label input[type=file]{display:block;width:100%;margin-top:4px}
.holo button:disabled{opacity:.55}
</style>