<script setup lang="ts">
import { nextTick, computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'

import {type Family,type Hardware,type Entry,type Policy,type Rule,type Catalog,roles,tests,strategies,gb,family,expiryText,dateText,capabilities,spec,versionLabel,displayName,groupRepos,autoWindow,estimate,useCase} from '../lib/localModels'
const props=defineProps<{initialTab?:number}>()
import InferenceResources from './InferenceResources.vue'
import StrataEngine from './StrataEngine.vue'
const browseStrata=ref<boolean>()
interface Snapshot {
  strata:{error?:string;installed:boolean;version:string;selected:boolean;model?:string;context?:number}
  strataDir:string
  engine:string
  task?:string; dedicated?:number
  policy:Policy; gaming:boolean; dir:string; external:boolean; detected:boolean; installed:boolean; online:boolean; version:string|null; systemProxy:boolean
  models:Entry[]; running:Entry[]|null; busy:boolean; progress:{stage:string;done:number;total:number}|null
  offline:boolean; gateway:boolean; gatewayUp:boolean; agent:boolean; paused:boolean; selected:string
}
const state=ref<Snapshot>(), hardware=ref<Hardware>({}), pending=ref(''), message=ref(''), error=ref('')
const confirm=ref<{title:string;body:string;action:string;model?:string;enabled?:boolean}>()
const active=computed(()=>!!(state.value?.busy || pending.value))
const busy=computed(()=>active.value||!!state.value?.agent||!!state.value?.task)
const canDownload=computed(()=>!busy.value&&!state.value?.external&&!state.value?.offline)

const tabs=['模型商店','已安装模型','智能调度','引擎管理']
const categories=['本机推荐','最新','热门','中文','编程','推理','多模态','工具','轻量']
const tab=ref(props.initialTab??0), category=ref(categories[0]), source=ref(''), search=ref(''), page=ref(1)
const catalog=ref<Catalog>({updated:0,families:[],versions:{}}), syncing=ref(''), picks=ref<Record<string,string>>({})
const compare=ref<Entry[]>([]), details=ref<Entry>(), showCompare=ref(false), terms=ref(''), ctx=ref(0)
const queue=ref<string[]>([]), jobLabel=ref(''), saving=ref(false)
const current=computed(()=>({codex:'Codex',deepseek:'DeepSeek','penguin-auto':'本地自动'} as Record<string,string>)[state.value?.selected??'']||state.value?.selected)
const installed=(id:string)=>state.value?.models.find(m=>m.name===id)
const running=(id:string)=>state.value?.running?.find(m=>m.name===id)
const rule=(id:string)=>state.value?.policy.models[id]||{}
interface SearchResult {catalog:Catalog;hits:Family[];warnings:string[]}
const hits=ref<Family[]>([]), searchNotes=ref<string[]>([]), searched=ref(false)
const repos=ref<Record<string,string>>({})
const onlineIds=computed(()=>new Set(hits.value.map(f=>f.id)))
const families=computed(()=>new Map([...catalog.value.families,...hits.value].map(f=>[f.id,f])))
const group=(id:string)=>families.value.get(family(id))
const versions=(id:string):Entry[]=>Array.isArray(catalog.value.versions[id])?catalog.value.versions[id]:[]
const remote=(id:string)=>versions(family(id)).find(m=>m.name===id)
const full=(v:Entry):Entry=>({...remote(v.name),...v,...installed(v.name)})
const caps=(v:Entry)=>capabilities(full(v).caps||group(v.name)?.caps)
const context=(v:Entry)=>full(v).context||'未知'
const selected=(id:string)=>compare.value.some(v=>v.name===id)
const testable=computed(()=>compare.value.filter(m=>installed(m.name)).map(m=>m.name))
const reclaim=computed(()=>state.value?.external?0:state.value?.dedicated||state.value?.running?.reduce((s,v)=>s+(v.size_vram||0),0)||0)
const now=ref(Date.now())
const attached=computed(()=>state.value?.running||[])
const activity=computed(()=>state.value?.agent?'DSH 正在调用':state.value?.task||'')
const resident=computed(()=>state.value?.dedicated?gb(state.value.dedicated)+' · Windows 专用进程':gb(attached.value.reduce((n,m)=>n+(m.size_vram||0),0))+' · Ollama 估算')
const keep=computed(()=>state.value?.policy.keepMinutes??5)
const presets=[0,1,5,15]
const custom=ref(false), minutes=ref(10)
const learningOptions=computed(()=>state.value?.models.filter(m=>rule(m.name).enabled!==false)||[])
function changeKeep(e:Event){
  const v=(e.target as HTMLSelectElement).value
  custom.value=v==='custom'
  if(!custom.value)void save({keepMinutes:Number(v)})
}
async function applyMinutes(){
  if(!Number.isInteger(minutes.value)||minutes.value<1||minutes.value>120)return
  await save({keepMinutes:minutes.value})
  if(!error.value)custom.value=false
}
function loadedText(id:string){
  if(!running(id))return newer(id)?'有新版本':'已安装'
  return '已加载 · '+(state.value?.dedicated&&attached.value.length===1?gb(state.value.dedicated)+' 专用显存':gb(running(id)?.size_vram)+' 估算')
}
const windowsFor=(cap:number)=>{
 const list:number[]=[]
 for(let n=2048;n<cap&&n<=2147483647;n*=2)list.push(n)
 if(cap>=2048&&cap<=2147483647)list.push(cap)
 return list
}
const previewOptions=computed(()=>windowsFor(Math.max(0,...(state.value?.models||[]).map(m=>Number(m.context)||0),...Object.values(catalog.value?.versions||{}).flat().map(m=>Number(m.context)||0))||Number(ctx.value)||4096))
const recommended=(v:Entry)=>autoWindow(full(v),hardware.value,reclaim.value)
const preview=(v:Entry)=>ctx.value?Math.min(ctx.value,Number(full(v).context)||Infinity):recommended(v)
const tokens=(n:number)=>n%1024===0?n/1024+'K':String(n)
const fit=(v:Entry)=>estimate(full(v),hardware.value,reclaim.value,!!installed(v.name),preview(v))
const url=(id:string)=>id.startsWith('hf.co/')?'https://huggingface.co/'+family(id).slice(6):'https://ollama.com/library/'+id
function newer(id:string){
  const prev=installed(id)?.digest?.replace(/^sha256:/,''),rev=rule(id).revision, next=remote(id)
  return !!(prev&&next?.digest&&!prev.startsWith(next.digest)||rev&&next?.revision&&rev!==next.revision)
}
function grade(v:Entry){
  const b=rule(v.name).bench
  if(!b)return '未评测'
  const rows=Object.values(b.scores)
  return rows.filter(r=>r.ok).length+' / '+rows.length+' 项通过'
}
function priority(v:Entry){
  if(v.blocked)return v.size?-400-v.size/1e11:-500
  const rank=fit(v).rank
  return rank*100+(installed(v.name)?25:0)+(/q[45]_k_m/i.test(v.name)?6:0)
    +(rank>=3?Math.min(20,v.size/1e9):-Math.min(20,v.size/1e9))
}
const pendingVersions=ref(false)
const results=computed(()=>{
  const q=search.value.trim().toLowerCase(),c=category.value
  const rows=Array.from(families.value.values()).flatMap(f=>{
    if(source.value&&source.value!==f.source)return []
    const list=versions(f.id).filter(v=>!state.value?.external||!!installed(v.name))
    if(!list.length&&(state.value?.external||!pendingVersions.value||Object.prototype.hasOwnProperty.call(catalog.value.versions,f.id)))return []
    const use=useCase(f)
    const match=onlineIds.value.has(f.id)||[f.id,f.base,f.summary,f.publisher,use,capabilities(f.caps)].join(' ').toLowerCase().includes(q)
    const candidates=list.filter(v=>(match||displayName(v).toLowerCase().includes(q))&&(c!=='轻量'||v.size>0&&v.size<=4*1073741824))
    if((!match||c==='轻量')&&!candidates.length)return []
    if(c==='编程'&&!/代码/.test(use)&&!f.caps.includes('code'))return []
    if(c==='推理'&&!/推理/.test(use)&&!f.caps.includes('thinking'))return []
    if(c==='中文'&&!/中文|qwen|deepseek|glm|baichuan|chinese/i.test(f.id+f.summary))return []
    if(c==='多模态'&&!f.caps.includes('vision')||c==='工具'&&!f.caps.includes('tools'))return []
    const chosen=candidates.find(v=>v.name===picks.value[f.id])||candidates.reduce<Entry|undefined>((a,v)=>!a||priority(v)>priority(a)?v:a,undefined)
    return [{f,use,v:chosen,rank:chosen?priority(chosen):0}]
  })
  rows.sort((a,b)=>c==='最新'?(b.f.date||'').localeCompare(a.f.date||''):c==='热门'?(b.f.popularity||0)-(a.f.popularity||0):b.rank-a.rank)
  return groupRepos(rows,repos.value)
})
const pages=computed(()=>Math.max(1,Math.ceil(results.value.length/8)))
watch([category,source,search,pendingVersions],()=>{page.value=1;picks.value={};repos.value={}})
watch([source,search],()=>{hits.value=[];searchNotes.value=[];searched.value=false})
watch(pages,n=>page.value=Math.min(page.value,n))
let lastStore=0
async function sync(action='refreshStore',id?:string){
  if(syncing.value)return
  const q=search.value.trim(), provider=source.value
  const stale=()=>q!==search.value.trim()||provider!==source.value
  if(action==='search'&&(!q||state.value?.offline))return
  syncing.value=action
  if(action!=='store'){error.value='';message.value=''}
  try{
    if(action==='license'){
      const result=await command<{text:string}>(action,id)
      if(details.value?.name===id)terms.value=result.text
    }else if(action==='search'){
      const data=await command<SearchResult>('search',q,undefined,{source:provider})
      if(stale())return
      catalog.value=data.catalog
      hits.value=data.hits
      searchNotes.value=[...data.warnings]
      // Resolve a few top matches, leaving the rest available on demand.
      if(!state.value?.external){
        const missing=data.hits.filter(f=>!Object.prototype.hasOwnProperty.call(data.catalog.versions,f.id))
        for(const f of missing.slice(0,3)){
          if(stale()||disposed||state.value?.offline) return
          try{
            const next=await command<Catalog>('versions',f.id)
            if(stale()||disposed)return
            catalog.value=next
          }catch(e){if(!stale())searchNotes.value.push(f.id+' · '+String(e))}
        }
        if(stale()||disposed)return
        if(missing.length>3)searchNotes.value.push('还有 '+(missing.length-3)+' 个仓库待查，可勾选「包含待查版本的仓库」。')
      }
      searched.value=true
      page.value=1
      repos.value={}
      picks.value={}
    }else{
      catalog.value=await command<Catalog>(action,id)
      if(action==='versions'&&id&&!stale()){
        if(!versions(id).length)message.value='该仓库没有当前引擎支持的安装版本。'
        const info=catalog.value.families.find(f=>f.id===id)
        if(info){
          hits.value=hits.value.map(f=>f.id===id?info:f)
          repos.value[info.base||id]=id
        }
        await nextTick()
        const n=results.value.findIndex(r=>r.f.id===id)
        if(n>=0)page.value=Math.floor(n/8)+1
      }
    }
  }catch(e){
    if(action==='license')terms.value=String(e)
    else if(action==='search'){if(!stale())searchNotes.value=[String(e)]}
    else error.value=String(e)
  }finally{syncing.value='';lastStore=Date.now()}
}
async function save(change:Partial<Policy>,id?:string,model?:Rule){
  const s=state.value
  if(!s||saving.value)return
  saving.value=true;error.value='';message.value=''
  const p=s.policy
  const models=Object.fromEntries(s.models.map(m=>[m.name,{role:rule(m.name).role||'auto',enabled:rule(m.name).enabled!==false,...(m.name===id?model:{})}]))
  try{
    if(p.learningModel&&models[p.learningModel]?.enabled===false&&change.learningModel===undefined){
      change.learningModel=''
    }
    const next=await command<Policy>('preferences',undefined,undefined,{strategy:p.strategy,game:p.game,daily:p.daily,models,...change})
    if(state.value)state.value.policy=next
  }catch(e){error.value=String(e)}finally{saving.value=false}
}
function inspect(v:Entry){copyStatus.value="";details.value=full(v);terms.value=''}
function toggle(v:Entry){
  if(selected(v.name))compare.value=compare.value.filter(m=>m.name!==v.name)
  else if(compare.value.length<4)compare.value.push(v)
  if(!compare.value.length)showCompare.value=false
}
function pull(v:Entry){
  if(v.blocked){error.value=v.blocked;return}
  const setup=state.value?.installed?'':'将一并安装专用引擎到 '+state.value?.dir+'，如需改位置请先到引擎管理。'
  ask((installed(v.name)?'更新 ':'安装 ')+v.name+'？',setup+'版本大小约 '+gb(v.size)+'。'+fit(v).hint+'。请确认来源与许可。完成后将运行简短测试，合格的对话模型默认加入自动选择。','pull',v.name)
}
function evaluate(ids:string[]){
  queue.value=[...ids]
  ask('开始本机评测？','将依次加载 '+ids.length+' 个已安装模型，测试中文、数学、编程、JSON 及支持的图片和工具能力。仅使用内置样例，不执行生成的代码或工具。可能需要几分钟。','batch')
}
async function batch(){
  const ids=queue.value.slice(), failures:string[]=[]
  showCompare.value=false
  pending.value='batch'
  let count=0
  for(const id of ids){
    if(!queue.value.length||disposed)break
    jobLabel.value=(count+failures.length+1)+' / '+ids.length+' · '+id
    try{
      const res=await command<{cancelled?:boolean}>('benchmark',id)
      if(res.cancelled)break
      count++
    }catch(e){if(queue.value.length)failures.push(id+' '+String(e))}
  }
  jobLabel.value=''
  message.value='已评测 '+count+' / '+ids.length+' 个模型。可在对比表查看各项结果。'
  error.value=failures.join(' · ')
  if(compare.value.length&&ids.length>1&&count===ids.length)showCompare.value=true
  queue.value=[]
}

const copyStatus=ref('')
async function copyUrl(id:string){
  try{await navigator.clipboard.writeText(url(id));copyStatus.value='已复制'}catch{copyStatus.value='请手动复制上方链接'}
}
const fields:Record<string,(v:Entry)=>string>={
 '规格':spec,'文件大小':v=>v.size?gb(v.size):'未知','上下文上限':v=>String(context(v)),'能力标签':caps,
 '许可':v=>String(v.license||group(v.name)?.license||'未核实').slice(0,95),
 '预估占用':v=>v.size?gb(fit(v).need)+' · '+fit(v).title:'无法估算',
 '本机评测':grade,'上次测试':v=>rule(v.name).bench?dateText(rule(v.name).bench?.at):'—',
 '生成速度':v=>rule(v.name).bench?.speed?rule(v.name).bench?.speed.toFixed(1)+' tokens/s':'—',
 '首字延迟':v=>rule(v.name).bench?.ttft!=null?rule(v.name).bench?.ttft+' ms':'—',
 '加载耗时':v=>rule(v.name).bench?.load!=null?rule(v.name).bench?.load?.toFixed(2)+' s':'—',
 '显存峰值':v=>rule(v.name).bench?.peak?gb(rule(v.name).bench?.peak):'—'
}
const metrics=computed(()=>[
  {title:'GPU 显存',sub:hardware.value.gpu?.replace('NVIDIA GeForce ','')||'未识别 NVIDIA 显卡',total:hardware.value.vram,free:hardware.value.vfree},
  {title:'系统内存',sub:'可用 / 总量',total:hardware.value.ram,free:hardware.value.available},
  {title:'安装盘可用',sub:'安装前预留缓存空间',total:undefined,free:hardware.value.free}
])
async function command<T>(action:string,model?:string,enabled?:boolean,payload?:unknown){
  return invoke<T>('companion_local_ai',{action,model:model??null,enabled:enabled??null,payload:payload??null})
}
let timer:number|undefined,disposed=false,reading=false,lastCheck=0
async function refresh(force=false){
  if(reading&&!force)return
  reading=true
  try{
    const next=await command<Snapshot>('status')
    if(!disposed&&!saving.value&&JSON.stringify(next)!==JSON.stringify(state.value))state.value=next
    if(browseStrata.value===undefined||next.strata.selected)browseStrata.value=next.strata.selected||!!(next.busy&&next.progress?.stage.includes('Strata'))
    if(!browseStrata.value&&Date.now()-lastStore>30000)void sync("store")
    if(force||Date.now()-lastCheck>10000){
      lastCheck=Date.now()
      hardware.value=await command<Hardware>('hardware')
    }
  }catch(e){error.value=String(e)}finally{reading=false}
}
async function run(action:string,model?:string,enabled?:boolean){
  if(action==='cancel'){queue.value=[];await command(action).catch(e=>error.value=String(e));message.value='已请求取消，正在等待当前步骤结束。';return}
  if(busy.value)return
  confirm.value=undefined
  error.value='';message.value='';pending.value=action
  try {
    if(action==='batch'){await batch();return}
    const result=await command<{text?:string;speed?:number;load?:number;cancelled?:boolean}>(action,model,enabled)
    if(result?.cancelled)return
    message.value=action==='dsh'?'配置已备份，请重启 DSH 并在新会话中选择模型。':
      action==='release'?'已释放模型，后台推理暂停至手动聊天或点击恢复。':
      action==='resume'?'已恢复后台推理。有待处理任务时才会加载模型。':
      action==='select'?'已设为桌宠聊天模型，重新打开气泡可查看。':
      action==='import-engine'?'本地引擎已校验并启动。请到模型商店选择要安装的模型。':
      action==='folder'?'已刷新存储位置。':'操作已完成。'
    if(result?.speed)message.value+=' 实测 '+result.speed.toFixed(1)+' tokens/s · 加载 '+((result.load??0)/1e9).toFixed(2)+' 秒。 '+(result.text??'')
  } catch(e){error.value=String(e)}
  finally{pending.value='';await refresh(true)}
}
function ask(title:string,body:string,action:string,model?:string,enabled?:boolean){
  confirm.value={title,body,action,model,enabled}
}
function toggleGateway(){
  const on=!state.value?.gateway
  ask(on?'接入 DeepSeek Harness？':'移除本地接入？',on?'先退出 DSH。将备份并更新桌面配置及凭据，添加本地网关和已下载模型，保留默认模型。YAML 注释与排版可能变化。':'先在 DSH 改选其他模型并退出。只移除 PenguinPal 本地提供商和对应凭据。','dsh',undefined,on)
}
let ticker:number|undefined
onMounted(()=>{
  ticker=window.setInterval(()=>now.value=Date.now(),1000)
  void refresh(true)
  timer=window.setInterval(()=>void refresh(),2000)
})
onUnmounted(()=>{disposed=true;window.clearInterval(ticker);window.clearInterval(timer)})
</script>

<template>
  <div class="local">
    <p v-if="error" role="alert" class="notice bad">{{error}}</p>
    <p v-else-if="message" role="status" class="notice">{{message}}</p>
    <p v-if="!state&&!error">正在读取本机服务…</p>
    <template v-if="state">
      <div class="metrics">
        <div v-for="m in metrics" :key="m.title">
          <label>{{m.title}}</label>
          <strong>{{gb(m.free)}} <span v-if="m.total">/ {{gb(m.total)}}</span></strong>
          <div v-if="m.total && m.free!=null" class="meter"><div :style="{width:(100*(1-m.free/m.total))+'%'}"></div></div>
          <small>{{m.sub}}</small>
        </div>
      </div>
      <InferenceResources v-if="!browseStrata" active/>
      <section aria-label="后台任务" class="row">
        <div><strong>后台任务 · {{state.busy?state.progress?.stage:state.task|| (state.agent?'DSH 推理':state.paused?'已暂停':'空闲')}}</strong>
        <small>GPU {{hardware.temperature??'—'}} °C · {{hardware.watts?.toFixed(1)??'—'}} W · 可用内存 {{gb(hardware.available)}} · 可用显存 {{gb(hardware.vfree)}}</small></div>
        <button :disabled="busy" @click="run(state.paused?'resume':'pauseBackground')">{{state.paused?'恢复后台推理':'暂停后台推理'}}</button>
      </section>
      <nav class="switches" aria-label="推理引擎">
        <button :aria-pressed="!browseStrata" :disabled="busy||state.strata.selected" @click="browseStrata=false;refresh(true)">Ollama</button>
        <button :aria-pressed="browseStrata" :disabled="busy" @click="browseStrata=true">Strata</button>
      </nav>
      <StrataEngine v-if="browseStrata" :state="state.strata" :offline="state.offline" :busy="busy" :stage="state.progress?.stage" :dir="state.strataDir" @refresh="refresh(true)" @back="browseStrata=false" />
      <template v-else>
        <div v-if="active" class="job" role="status">
          <div class="row"><span>{{jobLabel}} {{state.busy?state.progress?.stage||'准备中…':'正在执行…'}}</span>
            <button v-if="['batch','pull','install','import-engine'].includes(pending)||(!pending&&state.busy)" @click="run('cancel')">取消</button>
          </div>
          <progress v-if="state.busy&&state.progress?.total" :max="state.progress.total" :value="state.progress.done"></progress>
          <progress v-else></progress>
          <small v-if="state.busy&&state.progress?.total&&state.progress.total>100">当前进度 {{gb(state.progress.done)}} / {{gb(state.progress.total)}}</small>
        </div>
      <nav class="switches" aria-label="本地 AI">
        <button v-for="(t,i) in tabs" :key="t" :aria-pressed="tab===i" @click="tab=i">{{t}}<span v-if="i===1">（{{state.models.length}}）</span></button>
      </nav>
      <div class="row summary">
        <div><i :class="{on:state.online}"></i>{{state.online?'Ollama 运行中':state.installed?'引擎已停止':'引擎未连接'}} <span> · 桌宠使用 {{current}}</span></div>
        <button v-if="tab!==3&&!state.external&&!state.installed" @click="tab=3">安装引擎</button>
        <button v-else-if="tab!==3&&!state.external&&!state.online" :disabled="busy" @click="run('start')">启动引擎</button>
        <button v-else-if="tab!==3&&state.online&&!state.external" :disabled="busy||!state.running?.length" @click="run('release')">释放显存</button>
        <button @click="refresh(true)">刷新状态</button>
      </div>
      <div v-if="state.online&&(attached.length||activity)" class="runtime">
        <div class="row"><strong>{{activity||(state.busy?state.progress?.stage||'运行中':'模型待机')}}</strong>
          <span v-if="attached.length">显存 {{resident}}</span>
        </div>
        <div class="row" v-for="m in attached" :key="m.name"><span>{{m.name}}</span>
          <strong v-if="!activity&&!state.busy">{{expiryText(m.expires_at,now)}}</strong>
        </div>
      </div>
      <div v-if="state.paused" class="row runtime pause">
        <div><strong>后台推理已暂停</strong><small>重启后仍保留。手动聊天、启动引擎或点击恢复后继续。DSH 请求独立运行。</small></div>
        <button :disabled="busy" @click="run('resume')">恢复后台推理</button>
      </div>
      <small v-if="state.offline||state.external||state.agent" class="warning">{{state.offline?'离线模式 · 只显示缓存，联网与下载已关闭。':state.external?'共享引擎 · 仅推理，安装和删除请切回专用引擎。':'DSH 正在调用模型，结束后可继续操作。'}}</small>
      <div v-if="compare.length" class="row tray">
        <button v-for="v in compare" :key="v.name" :title="'移除 '+displayName(v)" @click="toggle(v)">{{displayName(v)}} ×</button>
        <button class="primary" @click="showCompare=true">查看对比 {{compare.length}} / 4</button>
      </div>
      <template v-if="tab===0">
        <div class="row"><strong>{{state.engine}} {{state.version||''}} · {{state.external?'外部引擎，仅推理':'托管引擎'}}</strong>
          <label v-if="!state.external"><input type="checkbox" v-model="pendingVersions"> 包含待查版本的仓库</label>
        </div>
        <small>{{state.external?'仅显示目录中与外部引擎已安装模型匹配的版本，完整列表见已安装模型。':'按当前引擎支持的安装格式筛选。实际加载取决于引擎版本和硬件，安装后会进行测试。'}}</small>
        <div class="row filters">
          <input v-model="search" type="search" placeholder="输入关键词、系列名或仓库地址" aria-label="搜索模型" @keydown.enter.prevent="!$event.isComposing&&sync('search')">
          <select v-model="source" aria-label="模型来源"><option value="">全部来源</option><option>Ollama</option><option>Hugging Face</option></select>
          <button class="primary" :disabled="!search.trim()||!!syncing||state.offline" @click="sync('search')">{{syncing==='search'?'搜索中…':'联网搜索'}}</button>
          <button :disabled="!!syncing||state.offline" @click="sync()">{{syncing==='refreshStore'?'正在更新…':'更新目录'}}</button>
        </div>
        <div class="row"><small>{{results.length}} 个系列 · {{dateText(catalog.updated)}} · {{state.policy.daily?'每日同步':'手动同步'}}</small>
          <select v-model.number="ctx" aria-label="估算上下文"><option :value="0">自动估算上下文</option><option v-for="n in previewOptions" :value="n" :key="n">预览 {{tokens(n)}}</option></select>
        </div>
        <small class="warning" v-for="w in catalog.warnings" :key="w">{{w}}</small>
        <div class="chips"><button v-for="c in categories" :key="c" :aria-pressed="category===c" @click="category=c">{{c}}</button></div>
        <small v-if="search.trim()&&!state.offline" aria-live="polite">{{searched?'已筛选联网和本地目录':'本地筛选'}}</small>
        <small v-for="note in searchNotes" :key="note" class="warning">{{note}}</small>
        <section v-if="!results.length">{{syncing==='search'?'正在查询模型目录…':state.external?'目录中没有匹配的已安装版本。':'没有匹配的可安装版本。可勾选「包含待查版本的仓库」后查询版本，或更换来源。'}}</section>
        <div class="catalog">
          <section class="model" v-for="{key,f,v,use,repos:choices} in results.slice((page-1)*8,page*8)" :key="key" :class="{chosen:v&&selected(v.name)}">
            <div class="identity">
              <b :class="{Q:f.source==='Hugging Face'||f.id.startsWith('qwen'),blue:f.id.startsWith('deepseek')}">{{f.id.split('/').pop()?.[0].toUpperCase()}}</b>
              <div><h2>{{f.base||f.id.replace('hf.co/','')}}</h2><small>{{f.source}} {{f.base?'· '+choices.length+' 个量化仓库':f.publisher?'· '+f.publisher:''}} {{f.date?'· '+f.date:''}}</small></div>
            </div>
            <template v-if="f.source==='Hugging Face'">
              <select v-if="choices.length>1" class="repo" :value="f.id" :title="f.id" :aria-label="key+' 量化仓库'" @change="repos[key]=($event.target as HTMLSelectElement).value">
                <option v-for="item in choices" :key="item.id" :value="item.id">{{item.id.replace('hf.co/','')}}</option>
              </select>
              <small v-else-if="f.base" class="repo">{{f.id.replace('hf.co/','')}}</small>
              <small class="metadata">{{f.publisher}} · {{f.license||'许可待核实'}} · {{/uncensored|abliterated|derestricted/i.test(f.id)?'社区修改版':'社区量化'}}</small>
            </template>
            <p v-else class="blurb" :title="f.summary">{{f.publisher?f.summary:use+" · "+(f.summary||capabilities(f.caps))}}</p>
            <small v-if="category==='热门'">来源下载量 {{f.popularity?.toLocaleString()||'未知'}}</small>
            <template v-if="v">
              <select :value="v.name" :aria-label="f.id+' 版本'" @change="picks[f.id]=($event.target as HTMLSelectElement).value">
                <option v-for="item in versions(f.id).filter(item=>!state?.external||installed(item.name))" :value="item.name" :key="item.name">{{versionLabel(item)}} {{installed(item.name)?' · 已安装':''}}</option>
              </select>
              <div class="row fit"><strong :class="fit(v).rank>=4?'positive':'warning'">{{fit(v).title}}</strong><small v-if="v.size">约需 {{gb(fit(v).need)}} · {{tokens(preview(v))}} / {{context(v)}}</small></div>
              <small v-if="!v.blocked">{{fit(v).hint}} · {{ctx?'预览':'自动'}} {{tokens(preview(v))}}</small>
              <small v-if="v.blocked" class="warning">{{v.blocked}}</small>
              <div class="buttons">
                <button v-if="installed(v.name)" class="primary" @click="tab=1">{{newer(v.name)?'可更新':'已安装'}}</button>
                <button v-else-if="v.blocked" disabled>暂不支持安装</button>
                <button v-else class="primary" :disabled="!canDownload||fit(v).disk" @click="pull(v)">{{state.installed?'安装 '+gb(v.size):'一键部署'}}</button>
                <button @click="inspect(v)">详情</button>
                <button :disabled="compare.length===4&&!selected(v.name)" @click="toggle(v)">{{selected(v.name)?'取消对比':'+ 对比'}}</button>
                <button :disabled="!!syncing||state.offline" @click="sync('versions',f.id)">查版本</button>
              </div>
            </template>
            <template v-else>
              <small>{{capabilities(f.caps)}} · 尚未获取大小与兼容性</small>
              <div class="buttons"><button :disabled="!!syncing||state.offline" @click="sync('versions',f.id)">获取量化版本</button></div>
            </template>
          </section>
        </div>
        <div v-if="pages>1" class="row"><button :disabled="page===1" @click="page--">上一页</button><span>{{page}} / {{pages}}</span><button :disabled="page>=pages" @click="page++">下一页</button></div>
        <small>按已知版本的资源适配度推荐。用途来自名称与目录标签，详情可查许可和估算方法。新系列获取版本后参与硬件排序。下载量和日期按各来源统计。</small>
      </template>
      <template v-if="tab===1">
        <div class="row"><h2>本机模型 <span>{{gb(state.models.reduce((n,v)=>n+v.size,0))}} · 含共享层</span></h2>
          <button :disabled="state.offline||!!syncing" @click="sync()">{{syncing?'检查中…':'检查更新'}}</button></div>
        <small v-if="!state.online">引擎未连接，当前显示上次记录。启动后重新检测。</small>
        <small v-if="state.gateway">添加模型后可在智能调度刷新 DSH 接入。删除前请先断开接入。</small>
        <section v-if="!state.models.length">暂无可用的本地对话模型。<button @click="tab=0">打开商店</button></section>
        <section v-for="m in state.models" :key="m.name" :class="{chosen:state.selected===m.name}">
          <div class="row"><h2>{{m.name}}</h2><strong class="positive">{{loadedText(m.name)}}</strong></div>
          <p>{{spec(m)}} · {{gb(m.size)}} · {{caps(m)}} · 自动上下文 {{tokens(recommended(m))}}<template v-if="running(m.name)?.context_length"> · 实际加载 {{tokens(running(m.name)!.context_length!)}}</template> · {{rule(m.name).enabled===false?'不参与调度':'参与调度'}}</p>
          <small>{{grade(m)}} {{rule(m.name).bench?.speed?.toFixed(1)}} {{rule(m.name).bench?'tokens/s':''}}</small>
          <div class="buttons">
            <button class="primary" :disabled="busy||state.selected===m.name" @click="run('select',m.name)">{{state.selected===m.name?'桌宠使用中':'桌宠使用'}}</button>
            <button :disabled="busy||!!running(m.name)" @click="run('load',m.name)">加载</button>
            <button :disabled="busy" @click="run('test',m.name)">测速</button>
            <button :disabled="busy" @click="evaluate([m.name])">评测</button>
            <button @click="inspect(m)">详情</button>
            <button :disabled="compare.length===4&&!selected(m.name)" @click="toggle(m)">{{selected(m.name)?'取消对比':'+ 对比'}}</button>
            <template v-if="!state.external">
              <button :disabled="!canDownload" @click="pull(remote(m.name)||m)">{{newer(m.name)?'更新版本':'更新'}}</button>
              <button class="danger" :disabled="busy||state.gateway" @click="ask('删除 '+m.name+'？','从专属模型库删除模型与其评测记录。再次使用需要重新下载。','delete',m.name)">删除</button>
            </template>
          </div>
        </section>
      </template>
      <template v-if="tab===2">
        <section class="policies">
          <div class="row"><div><strong>本地自动选择</strong><small>只从已安装且参与调度的模型中选择。手动指定的模型仍可使用。</small></div>
            <button class="primary" :disabled="busy||!state.models.length||state.selected==='penguin-auto'" @click="run('select','penguin-auto')">{{state.selected==='penguin-auto'?'自动选择中':'启用自动选择'}}</button>
          </div>
          <div class="buttons modes"><button v-for="(label,key) in strategies" :key="key" :disabled="saving||busy" :aria-pressed="key===state.policy.strategy" @click="save({strategy:key})">{{label}}</button></div>
          <p>根据任务、可用显存、实测表现和加载状态打分。质量优先偏向匹配能力，速度优先参考吞吐和首字延迟，节省资源优先小模型。DSH 连续工具调用尽量沿用同一模型。</p>
          <div class="row"><div><strong>硬件保护 · GPU {{hardware.temperature==null?'温度未知':hardware.temperature+'°C'}} · {{hardware.watts==null?'功耗未知':hardware.watts.toFixed(1)+' W'}}</strong>
            <small>本地聊天在推理前检查温度和可用内存。达到阈值或内存不足 1 GiB 时暂停新请求。无温度读数时只检查内存。</small></div>
            <label>暂停温度 <select aria-label="暂停温度" :disabled="saving||busy" :value="state.policy.maxTemp??82" @change="save({maxTemp:Number(($event.target as HTMLSelectElement).value)})"><option v-for="n in 24" :key="n" :value="64+n">{{64+n}}°C</option></select></label>
          </div>
          <p>下列设置用于桌宠本地对话，模型商店的上下文预览不修改这里。手动上限受模型、显存和内存限制。自动选择优先使用能完全装入显存的模型。Ollama 聊天不按思考档位限制输出长度，仅支持开关的模型会启用思考。</p>
          <div class="row" v-for="m in state.models" :key="m.name">
            <div><strong>{{m.name}}</strong><small>{{caps(m)}} · {{grade(m)}} {{running(m.name)?' · 已加载':''}}</small></div>
            <label>上下文上限
              <select :aria-label="m.name+' 上下文上限'" :disabled="busy||saving" :value="rule(m.name).limit||0" @change="save({},m.name,{limit:Number(($event.target as HTMLSelectElement).value)})">
                <option :value="0">自动 · {{tokens(recommended(m))}}</option>
                <option v-for="n in windowsFor(Number(m.context)||recommended(m))" :key="n" :value="n">{{tokens(n)}}</option>
              </select>
            </label>
            <label>思考强度
              <select :aria-label="m.name+' 思考强度'" :disabled="busy||saving||!m.caps?.includes('thinking')" :value="rule(m.name).effort||'off'" @change="save({},m.name,{effort:($event.target as HTMLSelectElement).value})">
                <option value="auto">{{m.caps?.includes('thinking')?'自动':'未声明支持'}}</option><option value="off">关闭</option><option value="low">低</option><option value="medium">中</option><option value="high">高</option>
              </select>
            </label>
            <select :value="rule(m.name).role||'auto'" :disabled="busy||saving" :aria-label="m.name+' 擅长任务'" @change="save({},m.name,{role:($event.target as HTMLSelectElement).value})">
              <option v-for="(label,k) in roles" :value="k" :key="k">{{label}}</option>
            </select>
            <button role="switch" :aria-checked="rule(m.name).enabled!==false" :disabled="busy||saving" @click="save({},m.name,{enabled:rule(m.name).enabled===false})">{{rule(m.name).enabled===false?'已排除':'参与调度'}}</button>
          </div>
        </section>
        <section class="policies">
          <div class="row"><div><strong>聊天后释放显存</strong>
            <small>下次桌宠对话生效。聊天等待期间不启动自动整理，DSH 和手动加载沿用引擎默认值。</small></div>
            <select aria-label="聊天后释放显存" :disabled="busy||saving||state.external" :value="custom?'custom':keep" @change="changeKeep">
              <option v-for="n in presets" :key="n" :value="n">{{n?n+' 分钟':'立即释放'}}</option>
              <option v-if="!presets.includes(keep)" :value="keep">{{keep}} 分钟</option>
              <option value="custom">自定义</option>
            </select>
            <template v-if="custom">
              <input type="number" aria-label="自定义分钟数" min="1" max="120" step="1" v-model.number="minutes">
              <button :disabled="busy||saving||!Number.isInteger(minutes)||minutes<1||minutes>120" @click="applyMinutes">保存分钟数</button>
            </template>
          </div>
          <div class="row"><div><strong>自动整理模型</strong>
            <small>累计 20 条或等待 30 分钟后分批整理，专用引擎在最后一批完成后释放模型。可单独指定参与调度的小模型。</small></div>
            <select class="learning" aria-label="自动整理模型" :disabled="busy||saving" :value="learningOptions.some(m=>m.name===state?.policy.learningModel)?state.policy.learningModel:''" @change="save({learningModel:($event.target as HTMLSelectElement).value})">
              <option value="">跟随桌宠选择</option>
              <option v-for="m in learningOptions" :key="m.name" :value="m.name">{{m.name}} · {{gb(m.size)}}</option>
            </select>
          </div>
          <div class="row"><div><strong>全屏节省资源</strong><small>全屏游戏或视频期间，暂停后台推理，空闲后释放专用引擎显存。{{state.gaming?'全屏中':''}}</small></div>
            <button :disabled="saving||busy||state.external" role="switch" :aria-checked="state.policy.game" @click="save({game:!state.policy.game})">{{state.policy.game?'已开启':'开启'}}</button></div>
        <div class="row"><div><strong>DSH 桌面版</strong><small>{{state.gateway?(state.agent?'正在调用模型':state.gatewayUp?'网关已启动 · 127.0.0.1:11440':'网关未连接，请重试'):'添加本地选项，保留原来的 DSH 默认模型。'}}</small></div>
          <div class="buttons"><button v-if="state.gateway" :disabled="busy||!state.models.length" @click="ask('刷新 DSH 本地模型？','请先退出 DSH，刷新会备份配置并更新可用模型列表。','dsh',undefined,true)" >刷新接入</button>
          <button :disabled="busy||(!state.gateway&&!state.models.length)" @click="toggleGateway">{{state.gateway?'断开接入':'接入 DSH'}}</button></div></div>
        </section>
      </template>
      <template v-if="tab===3">
        <section class="policies">
          <div class="row"><div><strong>每日更新模型目录</strong><small>仅访问 Ollama 与 Hugging Face 的公开目录和版本信息，不自动下载权重。离线时暂停。</small></div>
            <button :disabled="saving||busy" role="switch" :aria-checked="state.policy.daily" @click="save({daily:!state.policy.daily})">{{state.policy.daily?'已开启':'开启'}}</button></div>
        </section>
      <section class="engine">
        <div class="row">
          <h2><i :class="{on:state.online}"></i>Ollama <span>{{state.online?'运行中 · '+state.version:state.installed&&!state.external?'已停止':'未连接'}}</span></h2>
          <button class="quiet" @click="refresh(true)">刷新</button>
        </div>
        <p v-if="state.external&&!state.online" class="warning">未检测到共享服务。请先启动外部 Ollama，或切回桌宠专用。</p>
        <p>{{state.external?'使用已有服务 · 127.0.0.1:11434 · 仅推理':'桌宠专用 · 127.0.0.1:11439 · 聊天后释放时间可在智能调度中设置'}}</p>
        <small v-if="!state.external">{{state.systemProxy?'已检测到系统本机代理。更改代理后请重启引擎。':'下载使用官方仓库。'}}官方模型下载中断时会重试，必要时切换为分段下载。</small>
        <div v-if="!state.external" class="location"><code>{{state.dir}}</code>
          <button v-if="!state.installed" :disabled="busy" @click="run('folder')">选择目录</button>
        </div>
        <div class="buttons">
          <template v-if="!state.external">
            <button class="primary" @click="tab=0">去商店选模型</button>
            <button v-if="!state.installed" :disabled="!canDownload" @click="run('install')">仅安装引擎</button>
            <button v-else-if="!state.online" :disabled="busy" @click="run('start')">启动引擎</button>
            <button v-if="!state.installed" :disabled="!canDownload" title="选择官方 Ollama v0.40.22 Windows x64 ZIP" @click="run('import-engine')">从 ZIP 安装引擎</button>
            <template v-if="state.online">
              <button :disabled="busy" @click="run('release')">释放显存</button>
              <button :disabled="busy||state.gateway" @click="run('stop')">停止引擎</button>
            </template>
          </template>
          <button v-if="state.detected||state.external" :disabled="busy||state.gateway" @click="run('external',undefined,!state.external)">{{state.external?'切回桌宠专用':'使用已有 Ollama'}}</button>
        </div>
      </section>
        <section class="policies">
        <div class="row"><div><strong>陪伴离线模式</strong><small>仅允许本机模型，暂停服务器同步、微信、绘图与下载。DSH 独立工具不受此开关控制。</small></div>
          <button :disabled="busy||(!state.offline&&!state.models.length)" role="switch" :aria-checked="state.offline" @click="run('offline',undefined,!state.offline)">{{state.offline?'已开启':'开启'}}</button></div>
        <small v-if="state.offline">若之后切回云端，桌宠记忆和对话摘要可能随上下文发送给所选服务商。</small>
      </section>
      <details v-if="!state.external"><summary>维护与卸载</summary>
        <p>先在气泡里切回 Codex 或 DeepSeek，再断开本地 DSH 接入。不会删除聊天与记忆。</p>
        <div class="buttons">
          <button :disabled="!canDownload||!state.installed||state.gateway" @click="run('install')">更新引擎</button>
          <button :disabled="busy||!state.installed" @click="ask('卸载引擎？','停止专用服务并删除运行库，保留已下载模型。','uninstall')">仅卸载引擎</button>
          <button class="danger" :disabled="busy" @click="ask('完整卸载专属环境？','将永久删除 '+state.dir+' 下的专属引擎和模型，无法撤销。外部服务不受影响。','purge')">删除引擎和模型</button>
        </div>
      </details>
      </template>
      <div v-if="details" class="overlay" @click.self="details=undefined" @keydown.esc="details=undefined">
        <section class="info" role="dialog" aria-modal="true" aria-label="模型信息">
          <div class="row"><h2>{{displayName(details)}}</h2><button autofocus @click="details=undefined">关闭</button></div>
          <p>{{spec(details)}} · {{details.size?gb(details.size):'大小未知'}} · 上下文上限 {{context(details)}} · {{caps(details)}}</p>
          <p>{{group(details.name)?.summary}}</p>
          <strong>{{fit(details).title}} · {{fit(details).hint}}</strong>
          <p v-if="details.blocked" class="warning">{{details.blocked}}</p>
          <p v-if="details.size">按 {{tokens(preview(details))}} 上下文粗估占用 {{gb(fit(details).need)}}，安装建议预留 {{gb(fit(details).storage)}}。按文件大小加 10% 及上下文缓存估算，架构、量化和图片会影响实际占用。手动档仅供预览。桌宠会在请求前按可用资源自动调整。</p>
          <small>来源 · {{url(details.name)}}</small>
          <small v-if="details.file">{{details.file}} · 社区版本需引擎支持，视觉能力可能缺失。</small>
          <p class="terms">许可 · {{terms||details.license||group(details.name)?.license||'未核实'}} </p>
          <small>商用、再分发前请查阅基础模型与当前版本的完整条款。</small>
          <div class="buttons"><button v-if="!details.name.startsWith('hf.co/')" :disabled="!!syncing||state.offline" @click="sync('license',details.name)">查阅许可摘要</button>
            <button @click="copyUrl(details.name)">复制来源链接</button>
            <button @click="if(!selected(details.name))toggle(details);showCompare=true;details=undefined" :disabled="compare.length===4&&!selected(details.name)">查看评测与对比</button>
          </div>
          <small>{{copyStatus}}</small>
        </section>
      </div>
      <div v-if="showCompare" class="overlay" @click.self="showCompare=false" @keydown.esc="showCompare=false">
        <section class="comparison" role="dialog" aria-modal="true" aria-label="模型对比">
          <div class="row"><h2>模型对比</h2>
            <button class="primary" :disabled="busy||!testable.length" @click="evaluate(testable)">评测已安装项 ({{testable.length}})</button>
            <button autofocus @click="showCompare=false">关闭</button>
          </div>
          <p>{{ctx?'按所选上下文预览':'按各模型自动估算上下文'}}。实测记录首次有效输出、加载耗时、平均生成速度与专用进程显存采样峰值（不可用时采用引擎估算）。热加载会影响结果。</p>
          <div class="scroll"><table>
            <thead><tr><th>版本</th><th v-for="m in compare" :key="m.name">{{displayName(m)}} <button @click="toggle(m)" :aria-label="'移除 '+displayName(m)">×</button></th></tr></thead>
            <tbody>
              <tr v-for="(fn,key) in fields" :key="key"><th>{{key}}</th><td v-for="m in compare" :key="m.name">{{fn(full(m))}}</td></tr>
              <tr v-for="(label,key) in tests" :key="key"><th>{{label}}</th><td v-for="m in compare" :key="m.name">
                <template v-if="rule(m.name).bench?.scores[key]">
                  <strong :class="rule(m.name).bench?.scores[key].ok?'positive':'warning'">{{rule(m.name).bench?.scores[key].ok?'通过':'未通过'}}</strong>
                  <small>{{rule(m.name).bench?.scores[key].sample||rule(m.name).bench?.scores[key].error}}</small>
                </template><span v-else>—</span>
              </td></tr>
            </tbody>
          </table></div>
          <small>每类一题，用于本机快速筛选。横线表示未测或未声明支持。模型更新后需重新评测。</small>
        </section>
      </div>
      </template>
    </template>
    <div v-if="confirm" class="overlay" @click.self="confirm=undefined" @keydown.esc="confirm=undefined">
      <section role="alertdialog" aria-modal="true" aria-labelledby="question">
        <h2 id="question">{{confirm.title}}</h2><p>{{confirm.body}}</p>
        <div class="buttons"><button autofocus @click="confirm=undefined">取消</button>
          <button class="primary" :disabled="busy" @click="run(confirm.action,confirm.model,confirm.enabled)">确认</button></div>
      </section>
    </div>
  </div>
</template>
<style scoped>
.local{display:grid;gap:16px;color:#17354a}
section,.metrics,details{padding:18px 20px;background:white;border:1px solid #d6e1e8;border-radius:14px;min-width:0}
.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;background:#19394e;color:#fff;border:none}
.metrics>div+div{border-left:1px solid #476174;padding-left:20px}
.metrics strong{display:block;font-size:21px;margin:6px 0;font-variant-numeric:tabular-nums}
.meter{height:4px;border-radius:4px;overflow:hidden;background:#466578;margin:9px 0}
.meter div{height:100%;background:#7ce5d1}
.metrics label,.metrics small,.metrics span{color:#bcd5df;font-size:12px;font-weight:400}
.row,.buttons,.identity,.location{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.row{justify-content:space-between}
.row>div:first-child{flex:1;min-width:165px}
.row span,h2 span{font-size:13px;color:#527081;font-weight:400}
i{display:inline-block;width:9px;height:9px;border-radius:50%;background:#93a5b1;margin:0 9px 2px 0}
.on{background:#008c69}
p{margin:10px 0;color:#476375;overflow-wrap:anywhere}
.location{background:#f1f6fa;padding:8px 12px;justify-content:space-between;border-radius:8px}
code{overflow-wrap:anywhere}
.buttons{margin-top:14px;gap:7px}
button{font-size:13px;padding:7px 11px}
.catalog{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.identity b{display:grid;place-items:center;width:40px;height:40px;background:#def4ed;color:#167459;font-size:21px;border-radius:12px}
.identity b.Q{background:#eeeaff;color:#634fa8}
.chosen{border-color:#368ca4;box-shadow:inset 0 0 0 1px #368ca4}
.positive,[aria-checked=true]{color:#08745d}
.notice,.job{padding:12px 16px;background:#e1f3eb;color:#12624d;border-radius:10px;overflow-wrap:anywhere}
.job{margin-top:12px;background:#ecf4f8}
progress{width:100%;height:9px;accent-color:#087e75}
.bad,.danger{color:#a83838}
.bad{background:#ffeaea}
.policies .row+.row{border-top:1px solid #e2e9ee;padding-top:13px;margin-top:13px}
.policies .buttons{margin:0}
summary{cursor:pointer;font-weight:600}
.overlay{position:fixed;inset:0;background:rgba(12,36,54,.43);z-index:60;display:grid;place-items:center}
.overlay section{width:min(420px,90vw);padding:25px}
.overlay .buttons{justify-content:flex-end}
.warning{color:#975419}
@media(max-width:900px){.metrics strong{font-size:16px}.metrics>div+div{padding-left:10px}section,.metrics{padding:14px}.buttons{gap:5px}button{padding:6px 8px}}

.local{grid-template-columns:minmax(0,1fr);gap:13px;overflow-wrap:anywhere}
.local section,.local input,.local select,.local button{box-sizing:border-box}
.local small{display:block;line-height:1.55}
.local h2{font-size:16px;margin:0}
.local select,.local input{display:block;min-width:0;max-width:100%;font:inherit;font-size:13px;color:#264958;border:1px solid #cddde6;background:white;border-radius:8px;padding:8px 9px}
.filters input{flex:1;min-width:160px}
.switches{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;border-radius:11px;padding:4px;background:#e1eaf0}
.switches button,.chips button,.modes button{border:none;background:transparent;color:#465f74;font-weight:550}
.switches button[aria-pressed=true]{background:white;box-shadow:0 1px 3px #13304222;color:#125a76}
.chips{display:flex;flex-wrap:wrap;gap:4px}
.chips button{border-radius:20px;padding:6px 10px}
.chips button[aria-pressed=true],.modes button[aria-pressed=true]{background:#205b77;color:white}
.summary{font-size:13px}
.tray{padding:10px;border-radius:12px;background:#dcebf2;position:sticky;top:4px;z-index:4}
.tray button{max-width:175px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.identity>div{flex:1;min-width:0}
.identity b.blue{color:#365ead;background:#e6eeff}
.model .repo{margin-top:14px}
.model .metadata{margin:8px 0}
.model{display:flex;flex-direction:column;align-items:stretch}
.model .blurb{font-size:13px;line-height:1.55;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;height:3.1em}
.model .fit{font-size:13px;margin:12px 0 4px}
.model .buttons{flex:1;align-items:end}
.modes.buttons{margin-top:14px;background:#eff4f7;border-radius:10px;padding:4px}
.modes button{flex:auto}
.overlay section{max-height:88vh;overflow:auto}
.overlay .info{width:min(600px,92vw)}
.terms{white-space:pre-wrap;max-height:150px;overflow:auto}
.overlay .comparison{width:min(1080px,95vw)}
.scroll{overflow:auto;max-height:60vh;margin:12px 0}
table{border-spacing:0;font-size:13px;width:100%;text-align:left}
td,th{padding:10px;border-bottom:1px solid #dce6ed;min-width:142px;max-width:270px;vertical-align:top}
th:first-child{min-width:90px;position:sticky;left:0;background:#eff5f8}
thead th{position:sticky;top:0;background:#e1eff3;z-index:1}
thead th:first-child{z-index:2}
thead button{padding:1px 5px}
@media(max-width:790px){.catalog{grid-template-columns:1fr}.switches button{padding:6px 3px}}
.runtime{padding:11px 15px;border:1px solid #c5e6df;border-radius:11px;background:#e9f7f3;color:#14624f;font-size:13px}
.runtime .row+.row{margin-top:4px}
.runtime .row span{color:#305967}
.runtime.pause{background:#fff8eb;border-color:#efdfb9;color:#865013}
.local .learning{max-width:min(100%,300px)}
.local input[type=number]{width:76px}
</style>
