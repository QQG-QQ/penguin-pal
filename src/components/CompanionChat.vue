<script setup lang="ts">
import {computed,nextTick,ref,watch} from 'vue'
import {convertFileSrc,invoke} from '@tauri-apps/api/core'
import type {ChatView,SyncView} from '../lib/companionSync'
import {visualLabel,type VisualBoard} from '../lib/companionVisual'
const props=defineProps<{active:boolean;native:boolean;view:SyncView|null;session:string;visual:VisualBoard|null}>()
const emit=defineEmits<{close:[];received:[ChatView];tools:[];reaction:[string]}>()
const text=ref(''),busy=ref(false),error=ref(''),info=ref(''),history=ref<HTMLElement>()
const broken=ref<string[]>([])
const attachments=(id:string)=>props.visual?.entries.filter(x=>x.messageId===id)??[]
watch(()=>props.visual?.entries.length,async()=>{await nextTick();history.value?.scrollTo({top:history.value.scrollHeight})})
const llm=ref({provider:'codex',model:'',localModel:'penguin-auto'})
const localChoices=ref([['penguin-auto','本地 · 自动']])
async function readLocal(){localChoices.value=[['penguin-auto','本地 · 自动'],...(await call('localChoices') as string[]).map(v=>[v,v])]}
const selected=computed(()=>llm.value.provider==='ollama'?llm.value.localModel:llm.value.provider)
const localLabel=computed(()=>localChoices.value.find(c=>c[0]===selected.value)?.[1])
async function loadLlm(){try{const value=await call('llmGet');llm.value=value;await readLocal()}catch{/* 保留上次读取的来源 */}}
async function switchProvider(provider:string){await run(async()=>{const local=localChoices.value.some(c=>c[0]===provider);const value=await call('llmSet',local?{provider:'ollama',localModel:provider}:{provider});llm.value=value;info.value=local?'已切换到 '+localLabel.value+'。':value.provider==='deepseek'?'已切换到 DeepSeek（'+(value.model||'deepseek-chat')+'）。':'已切换到 Codex CLI。'})}
watch(()=>props.active,active=>{if(active&&props.native)void loadLlm()},{immediate:true})
const messages=computed(()=>props.view?.document.conversations.filter(m=>m.session===props.session)??[])
const petName=computed(()=>((props.view?.document.brain?.config as any)?.petName||'企鹅').trim()||'企鹅')
async function call(action:string,payload:unknown=null){return invoke<any>('companion_chat',{action,payload})}
async function run(work:()=>Promise<void>){if(busy.value)return;busy.value=true;error.value='';info.value='';try{await work();await nextTick();history.value?.scrollTo({top:history.value.scrollHeight})}catch(e){error.value=String(e)}finally{busy.value=false}}
const webMode=ref<'ask'|'auto'|'off'>('ask')
const isWeb=(id:string)=>id==='search'||id==='readWeb'
const apps={search:'Bing 搜索',readWeb:'读取网页',taskmgr:'任务管理器',calc:'计算器',notepad:'记事本',cmd:'CMD',powershell:'PowerShell',report:'读取电脑配置',command:'PowerShell 命令'}
type App=keyof typeof apps
type Proposal={id:App;command:string}
type Step=Proposal & {text:string;ok:boolean;links?:string[]}
type Turn={input:string;steps:Step[];reply:string;anchor:number;model?:string;turnId?:string}
const delegate=ref(false),pending=ref<Proposal>(),grants=ref<App[]>([]),permissionOpen=ref(false)
const tasks=ref<Turn[]>([]),status=ref('')
const current=computed(()=>tasks.value[tasks.value.length-1])
let epoch=0
function revoke(){
  if(webMode.value==='auto')webMode.value='ask'
  delegate.value=false;grants.value=[];permissionOpen.value=false}
function resetPc(){
  ++epoch
  revoke()
  pending.value=undefined
  tasks.value=[]
  info.value=''
  error.value=''
}
watch(()=>props.active,active=>{
  if(!active)revoke()
  else void nextTick(()=>history.value?.scrollTo({top:history.value.scrollHeight}))
},{flush:'sync'})
watch([()=>props.session,selected],resetPc,{flush:'sync'})
function isApp(name:unknown):name is App{
  return typeof name==='string'&&Object.prototype.hasOwnProperty.call(apps,name)
}
function allowed(id:App,target:string){
  const steps=current.value?.steps??[]
  if(isWeb(id)){
    if(webMode.value!=='auto'||!props.active)return false
    if(!steps.length)return true
    return id==='readWeb'&&steps.some(s=>s.id==='search'&&s.links?.includes(target))
  }
  if(steps.some(s=>isWeb(s.id)))return false
  return id!=='command'&&(grants.value.includes(id)||(delegate.value&&['report','notepad','calc','taskmgr'].includes(id)))
}
function timeline(){
  const list=messages.value.map((m,i)=>({role:m.role,text:m.text,order:i*2+1}))
  for(const t of tasks.value.slice(0,-1)){
    if(t.turnId)continue
    list.push({role:'user',text:t.input,order:t.anchor*2})
    list.push({role:'assistant',text:t.reply,order:t.anchor*2})
  }
  return list.sort((a,b)=>a.order-b.order).slice(-8).map(m=>({role:m.role,text:m.text.slice(0,800)}))
}
async function chat(input:string){
  status.value='正在想…'
  const value:ChatView=await call('send',{text:input})
  emit('received',value)
  emit('reaction',input)
  const actual=localChoices.value.find(c=>c[0]===(value as ChatView & {localModel?:string}).localModel)
  if(actual&&selected.value==='penguin-auto')info.value='本轮使用 '+actual[1]
  text.value=''
}
async function advance(token:number,approved?:Proposal){
  const turn=current.value
  if(!turn||token!==epoch)return
  try{if(!turn.reply)await nextStep(token,approved)}
  catch(e){
    if(token===epoch&&turn.steps.length)turn.reply='任务中断，请检查本机操作结果。'
    throw e
  }finally{
    if(token===epoch&&turn.reply&&!turn.turnId){
      const saved=await call('recordPcTurn',{session:props.session,input:turn.input,reply:turn.reply})
      if(token===epoch){
        turn.turnId=saved.turnId
        emit('received',saved)
      }
    }
  }
}
async function nextStep(token:number,approved?:Proposal){
  const t=current.value
  if(!t||token!==epoch)return
  while(token===epoch){
    if(approved){
      const {id,command}=approved
      status.value=isWeb(id)?apps[id]+'…':id==='command'?'等待系统批准或执行…':'正在执行…'
      const result=await call('pcTool',id==='command'?{id,command}:isWeb(id)?{id,command,confirmed:true}:{id,confirmed:true})
      if(token!==epoch)return
      if(result.declined){t.reply='已拒绝这条命令，任务已停止。';return}
      t.steps.push({id,command,links:result.links,text:String(result.text||'').slice(0,4000),ok:result.ok!==false})
      approved=undefined
      await nextTick()
      history.value?.scrollTo({top:history.value.scrollHeight})
    }
    status.value=t.steps.length?'正在检查结果…':'正在理解任务…'
    const plan=await call('pcTool',{id:'plan',question:t.input,web:webMode.value!=='off',steps:t.steps.map(({id,command,text,ok})=>({id,command,text,ok})),history:timeline()})
    if(token!==epoch)return
    if(plan.proposal==='none'&&!t.steps.length){
      tasks.value.pop()
      text.value=t.input
      await chat(t.input)
      return
    }
    if(plan.proposal==='answer'&&plan.answer){
      const sources=new Map<string,string>()
      for(const step of t.steps){
        if(step.ok)for(const link of step.links??[]){
          if(step.id==='readWeb'||!sources.has(link))sources.set(link,step.id==='readWeb'?'已读取':'搜索摘要')
        }
      }
      const refs=[...sources].sort((a,b)=>Number(a[1]!=='已读取')-Number(b[1]!=='已读取')).slice(0,5)
      t.reply=plan.answer+(refs.length?'\n\n来源\n'+refs.map(([url,label])=>label+' · '+url).join('\n'):'')
      t.model=plan.model
      return
    }
    const id=plan.proposal
    if(!isApp(id))throw Error('没有可执行的下一步。')
    if(t.steps.length>=6){t.reply='本轮已执行六步，已暂停。请核对结果后再继续。';return}
    if(isWeb(id)&&webMode.value==='off'){t.reply='联网已关闭，本次未访问网络。';return}
    const cmd=id==='command'||isWeb(id)?String(plan.command||''):''
    if(t.steps.some(s=>s.id===id&&s.command===cmd)){
      t.reply='同一步骤已经执行过，已停止重复操作。请查看上方结果。'
      return
    }
    const p={id,command:cmd}
    if(id==='command'||allowed(id,cmd)){
      if(id==='command'&&!cmd)throw Error('没有可审阅的命令，未执行。')
      approved=p
      continue
    }
    pending.value=p
    return
  }
}
function approve(remember=false){
  const p=pending.value
  if(!p||busy.value||!props.active)return
  pending.value=undefined
  if(remember&&isWeb(p.id))webMode.value='auto'
  else if(remember&&p.id!=='command'&&!grants.value.includes(p.id))grants.value.push(p.id)
  return run(()=>advance(epoch,p))
}
function decline(){
  pending.value=undefined
  if(current.value){
    current.value.reply='已拒绝这一步，后续操作已停止。'
    return run(()=>advance(epoch))
  }
}
function send(){
  const input=text.value.trim()
  if(!input||!props.session||busy.value||pending.value||!props.active||!props.native)return
  permissionOpen.value=false
  if(llm.value.provider!=='ollama')return run(()=>chat(input))
  const token=epoch
  if(tasks.value.length>=30)tasks.value.shift()
  tasks.value.push({input,steps:[],reply:'',anchor:messages.value.length})
  text.value=''
  return run(async()=>{
    try{await nextTick();history.value?.scrollTo({top:history.value.scrollHeight});await advance(token)}
    catch(e){
      if(token===epoch&&current.value?.input===input&&!current.value.reply&&!current.value.steps.length){
        tasks.value.pop()
        text.value=input
      }
      throw e
    }
  })
}
const rows=computed(()=>{
  const positions=new Map(messages.value.map((m,i)=>[m.id,i]))
  const hidden=new Set<string>()
  const local=tasks.value.map(t=>{
    if(t.turnId){
      hidden.add(t.turnId+'-0')
      hidden.add(t.turnId+'-1')
    }
    return {order:(positions.get(t.turnId+'-0')??t.anchor)*2,m:undefined,t}
  })
  const normal=messages.value.map((m,i)=>({order:i*2+1,m,t:undefined as Turn|undefined}))
    .filter(row=>!hidden.has(row.m.id))
  return [...normal,...local].sort((a,b)=>a.order-b.order).slice(-60)
})
</script>

<template>
  <section class="bubble-chat" :aria-label="'和'+petName+'聊聊'">
    <header>
      <div>
        <strong>和{{petName}}聊聊</strong>
        <small>{{localLabel || (llm.provider==='deepseek'?'DeepSeek '+(llm.model||'deepseek-chat'):(view?.document.brain?.config.model||'Codex CLI'))}}</small>
        <select class="provider" :value="selected" :disabled="busy||!native||!!pending" @change="switchProvider(($event.target as HTMLSelectElement).value)" aria-label="切换服务商"><option value="codex">Codex</option><option value="deepseek">DeepSeek</option><optgroup label="本机 Ollama"><option v-for="c in localChoices" :key="c[0]" :value="c[0]">{{c[1]}}</option></optgroup></select>
        <small>{{llm.provider==='ollama'?'问题与最终答复沿用同步设置。关闭后任务继续，代批撤销。':view?.mode==='server'?'对话与陪伴状态自动同步':'对话与陪伴状态保存在本机'}}</small>
      </div>
      <div class="header-actions">
        <button :disabled="busy" @click="emit('tools')">设置</button>
        <button aria-label="关闭聊天" @click="emit('close')">×</button>
      </div>
    </header>
    <p class="mood">心情 {{Math.round(view?.document.pet.mood??70)}} · {{view?.document.pet.moodReason||'平稳陪伴'}}<small>心情随互动温和变化，之后慢慢恢复平稳。</small></p>
    <div ref="history" class="history" aria-live="polite">
      <p v-if="!rows.length" class="empty">想聊什么都可以。也可以告诉我你的喜好，或我们的小约定。</p>
      <template v-for="({m,t},i) in rows" :key="m?.id??('pc'+i)">
        <article v-if="m" :class="m.role"><b>{{m.role==='user'?'你':petName}}</b><p>{{m.text}}</p><figure v-for="image in attachments(m.id)" :key="image.id" class="chat-image"><img v-if="!broken.includes(image.id)" :src="convertFileSrc(image.path)" :alt="image.caption||visualLabel(image.kind)" loading="lazy" @error="broken.push(image.id)"/><small v-else>这张图片已清理，可重新让企鹅画一张。</small><figcaption>{{image.kind==='mood_card'?new Date(image.at).toLocaleDateString('zh-CN')+' · ':''}}{{image.caption||visualLabel(image.kind)}}<small>心情 {{Math.round(image.mood)}} · {{image.reused?'收藏的表情':'企鹅画的'}}<span v-if="image.useReference"> · 已使用角色参考图</span></small></figcaption></figure></article>
        <template v-else-if="t">
          <article class="user"><b>你 · 本机任务</b><p>{{t.input}}</p></article>
          <article class="pc-result">
            <b>{{petName}} · {{t.model||'本机'}} · 操作明细仅本机</b>
            <details v-for="(step,index) in t.steps" :key="index" :open="!t.reply||!step.ok">
              <summary>{{step.ok?'已执行':'未成功'}} · {{apps[step.id]}}</summary>
              <pre v-if="step.command">{{step.command}}</pre>
              <p>{{step.text}}</p>
            </details>
            <p>{{t.reply||(pending?'等待批准':busy?status:'任务已中断')}}</p>
          </article>
        </template>
      </template>
    </div>
    <section v-if="pending" role="group" aria-label="操作批准" class="approval">
      <small>本地模型建议 · 等待批准</small>
      <template v-if="isWeb(pending.id)">
        <strong>{{pending.id==='search'?'允许把以下搜索词发给 Bing 吗？':'允许访问以下网页吗？'}}</strong>
        <pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:140px;overflow:auto">{{pending.command}}</pre>
        <small>联网代批仅限每轮首个步骤及搜索结果中的网址。后续新搜索和其他网址仍会询问。</small>
      </template>
      <strong v-else>{{pending.id==='report'?'允许读取这台电脑的配置吗？':'允许打开'+apps[pending.id]+'吗？'}}</strong>
      <small v-if="pending.id==='report'">运行内置只读 PowerShell 查询，读取 CPU、显卡、内存及磁盘余量。结果交给本机模型继续处理，不同步。</small>
      <small v-else-if="!isWeb(pending.id)">仅启动程序，不执行聊天里的命令，不传入参数或文件。</small>
      <div class="pc-actions">
        <button class="primary" @click="approve(false)">批准一次</button>
        <button v-if="isWeb(pending.id)&&webMode!=='auto'" @click="approve(true)">本次聊天帮我批准联网</button>
        <button v-if="['report','notepad','calc','taskmgr'].includes(pending.id)" @click="approve(true)">本次帮我批准同类操作</button>
        <button @click="decline">拒绝</button>
      </div>
      <small v-if="!isWeb(pending.id)">代批仅限本次聊天中明确提出的同一操作，关闭聊天或切换模型后失效。</small>
    </section>
    <section v-else-if="permissionOpen" class="approval">
      <strong>本次聊天的权限</strong>
      <small>直接说出需求即可。默认逐步批准。每条 PowerShell 命令都在 Windows 对话框中单独确认，原始输出仅在本机处理，最终答复可能包含本机信息并随对话同步。</small>
      <label>联网工具<select v-model="webMode">
        <option value="ask">逐次请求批准</option><option value="auto">本次聊天帮我批准联网</option><option value="off">禁止联网工具</option>
      </select></label>
      <small>代批允许每轮第一步向 Bing 发送搜索词或访问网址，以及读取搜索结果中的网址。关闭聊天即撤销。离线模式优先。此设置不限制单独批准的 PowerShell 命令。</small>
      <label><input type="checkbox" v-model="delegate"> 帮我批准低风险操作</label>
      <small>仅限配置查询、记事本、计算器和任务管理器。终端窗口需单独批准。关闭聊天或切换模型即失效。</small>
      <small v-if="grants.length">已代批：{{grants.map(id=>apps[id]).join('、')}}</small>
      <button v-if="tasks.some(t=>t.turnId)" @click="tasks=tasks.filter(t=>!t.turnId)">清除本机操作明细</button>
      <button v-if="grants.length||delegate||webMode==='auto'" @click="revoke">撤销全部代批</button>
    </section>
    <form @submit.prevent="send">
      <textarea v-model="text" aria-label="聊天内容" :placeholder="'和'+petName+'说句话，或直接说想做什么…'" :rows="pending?2:3" maxlength="3000" :disabled="busy||!native||!!pending" @keydown.ctrl.enter.prevent="send"/>
      <div class="send" v-if="!pending">
        <button v-if="llm.provider==='ollama'" type="button" :disabled="busy||!native" @click="permissionOpen=!permissionOpen">{{permissionOpen?'收起权限':webMode==='off'?'联网已关':delegate||grants.length||webMode==='auto'?'帮我批准':'请求批准'}}</button>
        <small>Ctrl + Enter 发送</small>
        <button class="primary" :disabled="busy||!native||!session||!text.trim()">{{busy?status||'处理中…':'发送'}}</button>
      </div>
    </form>
    <p v-if="visual?.job.state==='drawing'" class="info">正在画图…</p>
    <p v-if="error" class="error" role="alert">{{error}}<small>已保存的消息会保留，输入内容仍可编辑。</small></p><p v-if="info" class="info" role="status">{{info}}</p>
  </section>
</template>
<style scoped>
.approval{padding:12px;border:1px solid #a3cadf;border-radius:14px;background:#fff;display:grid;gap:6px;font-size:13px}.pc-result{max-width:100%;font-size:13px}.pc-result pre{white-space:pre-wrap;overflow-wrap:anywhere}.pc-result details{margin:8px 0}.pc-result summary{cursor:pointer;color:#246481}.pc-result button{margin-top:6px}.approval .pc-actions{margin:2px 0}.pc article{max-width:100%;margin:9px 0;font-size:12px}.pc small{margin:6px 0}.pc-actions{display:flex;flex-wrap:wrap;gap:5px;margin:9px 0}.pc-actions button{font-size:12px;padding:5px 8px}
.header-actions{display:flex;gap:6px;align-self:flex-start}.header-actions button:first-child{font-size:12px;padding:5px 9px}
.chat-image{margin:9px 0 0}.chat-image img{display:block;max-width:100%;max-height:240px;border-radius:11px;object-fit:contain;background:#edf6fb}.chat-image figcaption{margin-top:5px;font-size:11px;line-height:1.5;color:#40677e}

.bubble-chat{width:420px;max-height:calc(100vh - 20px);height:710px;display:flex;flex-direction:column;gap:10px;padding:18px;border:1px solid #b5d5e6;border-radius:20px;background:#f0f9fffa;box-shadow:0 8px 28px #0b304533;user-select:text;overflow:auto}header{display:flex;justify-content:space-between;align-items:center}header strong{font-size:17px}small{display:block;color:#53758a;font-size:11px;line-height:1.6}button{border:1px solid #b3cfde;border-radius:10px;background:#fff;color:#234b63;padding:7px 11px}header button{font-size:18px;padding:2px 9px}.mood{margin:0;padding:9px 11px;background:#e2f1fa;border-radius:12px;font-size:11px;line-height:1.6;overflow-wrap:anywhere}.history{min-height:120px;flex:1;overflow:auto;padding:2px 6px}.empty{color:#638298;line-height:1.8;padding:20px 10px}article{max-width:92%;border-radius:13px;padding:10px 12px;margin-bottom:10px;background:#fff;border:1px solid #d7e6ef}article.user{margin-left:auto;background:#dceffb}article b{font-size:10px;color:#4a7891}article p{white-space:pre-wrap;overflow-wrap:anywhere;margin:4px 0 0;line-height:1.7}textarea,select{font:inherit;width:100%;border:1px solid #b3cfde;background:#fff;border-radius:11px;padding:10px;resize:vertical;color:#173c56}textarea{min-height:64px;max-height:140px}.send{display:flex;justify-content:space-between;align-items:center;margin-top:6px}.primary{background:#237da4;color:#fff;border-color:#237da4}button:disabled{opacity:.5;cursor:default}.error,.info{margin:0;padding:8px 10px;border-radius:10px;line-height:1.6;overflow-wrap:anywhere}.error{background:#fff0e5;color:#8d4a28}.info{background:#e2f4ef;color:#286650}
</style>
