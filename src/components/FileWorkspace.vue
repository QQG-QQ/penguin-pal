<script setup lang="ts">
import {computed,ref,nextTick,onBeforeUnmount,watch} from 'vue'
import {call,browse,type Pane,type Tab} from '../lib/fileManager'
import {RefreshCw,Clock,Save,X,FolderSync} from '@lucide/vue'
const props=defineProps<{tabs:Tab[];local:Pane;pending:(id?:string)=>boolean}>()
type Pair={id:string;local:string;remote:string}
type Row={path:string;local:string|null;remote:string|null;kind:string;direction:string}
const mode=ref(''),error=ref(''),busy=ref(false),changes=ref<Row[]>([]),pair=ref<Pair>(),minutes=ref(5)
const doc=ref({id:'',path:'',name:'',body:'',revision:''})
const readOnly=ref(false)
const editor=ref<HTMLTextAreaElement>()
const original=ref(''),crlf=ref(false),confirmation=ref('')
const schedule=ref<Pair>(),status=ref('')
let timer:number|undefined
const selected=computed(()=>changes.value.filter(r=>r.direction))
async function run(fn:()=>Promise<void>){
  if(busy.value)return
  busy.value=true;error.value=''
  try{await fn()}catch(e){error.value=String(e)}finally{busy.value=false}
}
function close(){
  if(busy.value)return
  if(mode.value==='edit'&&doc.value.body!==original.value&&confirmation.value!=='discard'){confirmation.value='discard';return}
  mode.value=confirmation.value=error.value=''
  doc.value.body=original.value=''
}
function edit(data:typeof doc.value,preview:boolean){
  mode.value='edit'
  confirmation.value=error.value=''
  readOnly.value=preview
  crlf.value=data.body.includes('\r\n')
  original.value=data.body.replace(/\r\n/g,'\n')
  doc.value={...data,body:original.value}
  void nextTick(()=>editor.value?.focus())
}
async function refresh(p:Pair){
  const t=props.tabs.find(t=>t.id===p.id)
  if(t?.remote.path===p.remote)await browse(t.remote)
  if(props.local.path===p.local)await browse(props.local)
}
async function save(){
  if(confirmation.value!=='save'){confirmation.value='save';return}
  confirmation.value=''
  const d=doc.value
  await call('save',{...d,body:crlf.value?d.body.replace(/\n/g,'\r\n'):d.body})
  original.value=doc.value.body='';mode.value=''
  const pane=d.id?props.tabs.find(t=>t.id===d.id)?.remote:props.local
  if(pane?.path===d.path)await browse(pane)
}
async function scan(p:Pair){
  const data=await call<Omit<Row,'direction'>[]>('compare',p)
  return data.map(row=>({...row,direction:row.kind==='blocked'||row.local&&row.remote?'':row.local?'up':'down'}))
}
function compare(t:Tab){
  if(busy.value||props.local.loading||t.remote.loading)return
  pair.value={id:t.id,local:props.local.path,remote:t.remote.path}
  changes.value=[];mode.value='sync';confirmation.value=''
  void run(async()=>{changes.value=await scan(pair.value!)})
}
async function execute(p:Pair,rows:Row[],manual:boolean){
  for(const {direction,...row} of rows){
    if(!manual&&schedule.value?.id!==p.id)break
    if(!direction||row.kind==='blocked'||(!manual&&row.local&&row.remote))continue
    await call('apply',{...p,row,upload:direction==='up',overwrite:manual&&!!row.local&&!!row.remote})
  }
  await refresh(p)
}
async function apply(){
  if(confirmation.value!=='apply'){confirmation.value='apply';return}
  confirmation.value=''
  const p=pair.value!
  const skipped=new Set(changes.value.filter(r=>r.kind==='dir'&&!r.direction).map(r=>r.path))
  if(selected.value.some(r=>r.path.split('/').some((_,i,parts)=>i&&skipped.has(parts.slice(0,i).join('/'))))){
    throw Error('请同时选择缺失的上级目录，或跳过其中的文件。')
  }
  await execute(p,selected.value,true)
  changes.value=await scan(p)
}
function stop(){
  window.clearInterval(timer);schedule.value=undefined;status.value=''
}
function scheduleSync(){
  if(schedule.value){stop();return}
  if(!Number.isInteger(minutes.value)||minutes.value<1||minutes.value>1440){error.value='间隔必须在 1 到 1440 分钟之间。';return}
  if(confirmation.value!=='schedule'){confirmation.value='schedule';return}
  confirmation.value=''
  const p={...pair.value!}
  schedule.value=p;status.value='等待定时同步'
  timer=window.setInterval(async()=>{
    if(props.pending()||busy.value||mode.value)return
    busy.value=true
    try{
      const rows=await scan(p)
      await execute(p,rows,false)
      status.value='上次同步 '+new Date().toLocaleTimeString()+' · 跳过 '+rows.filter(r=>!r.direction).length
    }catch(e){status.value='同步失败 · '+String(e)}
    finally{busy.value=false}
  },minutes.value*60000)
  mode.value=''
}
watch(()=>props.tabs.map(t=>t.id),ids=>{if(schedule.value&&!ids.includes(schedule.value.id))stop()})
onBeforeUnmount(stop)
defineExpose({edit,compare,busy:computed(()=>busy.value||!!mode.value)})
</script>
<template>
<div class="schedule" v-if="schedule"><Clock/>{{tabs.find(t=>t.id===schedule?.id)?.site.name}} · {{schedule.local}} ↔ {{schedule.remote}} · {{status}}<button @click="stop">停止</button></div>
<div v-if="mode" class="shade">
  <section class="modal editor" role="dialog" aria-modal="true">
    <header><h3>{{mode==='edit'?doc.name:'目录对比'}}</h3><span class="spacer"/><button :disabled="busy" title="关闭" @click="close"><X/></button></header>
    <p v-if="error" class="warning">{{error}}</p>
    <template v-if="mode==='edit'">
      <small>{{doc.path}} · UTF-8 · {{crlf?'CRLF':'LF'}}{{readOnly?' · 只读':''}}</small>
      <textarea ref="editor" v-model="doc.body" :aria-label="doc.id?'远程文本':'本地文本'" spellcheck="false" :readonly="readOnly" :disabled="busy||!doc.revision" @input="confirmation=''"/>
      <div class="buttons">
        <button v-if="confirmation==='discard'" class="destructive" @click="close">放弃修改</button>
        <button v-if="!readOnly" :disabled="busy||!doc.revision||doc.body===original" class="primary" @click="run(save)"><Save/>{{confirmation==='save'?(doc.id?'确认覆盖远程文件':'确认覆盖本地文件'):'保存'}}</button>
      </div>
    </template>
    <template v-else>
      <small>{{tabs.find(t=>t.id===pair?.id)?.site.name}} · {{pair?.local}} ↔ {{pair?.remote}}</small>
      <small v-if="confirmation==='schedule'" class="warning">每 {{minutes}} 分钟双向补齐整个目录及子目录，包括隐藏文件。忽略手动选择，不覆盖、不删除。</small>
      <div class="diff">
        <div v-if="!changes.length&&!error" class="empty">{{busy?'正在校验文件…':'目录内容一致'}}</div>
        <div v-for="r in changes" :key="r.path" class="delta">
          <span>{{r.path}}</span><span>{{r.kind==='blocked'?'类型冲突':r.local&&r.remote?'内容不同':r.local?'仅本地':'仅远程'}}</span>
          <select v-model="r.direction" :aria-label="r.path" :disabled="busy||r.kind==='blocked'" @change="confirmation=''">
            <option value="">跳过</option>
            <option v-if="r.local" value="up">{{r.remote?'覆盖远程':'上传'}}</option>
            <option v-if="r.remote" value="down">{{r.local?'覆盖本地':'下载'}}</option>
          </select>
        </div>
      </div>
      <div class="buttons">
        <input type="number" title="同步间隔（分钟）" min="1" max="1440" v-model.number="minutes" :disabled="!!schedule" @input="confirmation=''">分钟
        <button :disabled="busy" @click="scheduleSync"><Clock/>{{schedule?'停止定时':confirmation==='schedule'?'确认定时双向补缺':'定时补缺'}}</button>
        <span class="spacer"/>
        <button :disabled="busy" title="重新对比" @click="run(async()=>{confirmation='';changes=await scan(pair!)})"><RefreshCw/></button>
        <button :disabled="busy||!selected.length" class="primary" @click="run(apply)"><FolderSync/>{{confirmation==='apply'?'确认执行':'同步'}} {{selected.length}} 项</button>
      </div>
    </template>
  </section>
</div>
</template>
<style scoped>
.editor{width:min(920px,94vw);display:flex;flex-direction:column;gap:10px;max-height:92vh}
.editor h3{margin:0}
.editor textarea,.diff{height:56vh;overflow:auto;min-height:90px;user-select:text;border:1px solid var(--line)}
.editor textarea{padding:12px;font:14px/1.55 Consolas,monospace;tab-size:4}
.delta{display:grid;grid-template-columns:1fr 90px 120px;padding:5px 10px;align-items:center;border-bottom:1px solid var(--line)}
.buttons{margin:0;flex-wrap:wrap}.buttons input{width:80px}
.schedule{display:flex;justify-content:center;align-items:center;background:#e1f0f6;gap:10px;font-size:12px;overflow-wrap:anywhere}
</style>
