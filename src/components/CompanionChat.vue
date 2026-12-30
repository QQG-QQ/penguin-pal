<script setup lang="ts">
import {speak,pin as screenPin,enabled as screenLinked,device as screenRequest} from '../lib/holo'
async function dictateScreen(){
  if(busy.value)return
  busy.value=true
  try{
    const transcript=await screenRequest('mic')
    text.value=(text.value+transcript).slice(0,3000)
    info.value='语音已转成草稿，确认后发送'
  }catch(e){error.value=String(e)}
  finally{busy.value=false}
}
import {recall} from '../lib/companionBili'
import {worldRecall} from '../lib/worldLife'
import InferenceResources from './InferenceResources.vue'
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
let generation=0, seenRevision=-1
async function loadLlm(revision=-1){
 const id=++generation
 try{
  const [value,ids]=await Promise.all([call('llmGet'),call('localChoices') as Promise<string[]>])
  if(id!==generation)return
  llm.value=value
  localChoices.value=ids.some(v=>v.startsWith('strata:'))?ids.map(v=>[v,v.replace(/^strata:/,'Strata · ')]):[['penguin-auto','本地 · 自动'],...ids.map(v=>[v,v])]
  seenRevision=revision
 }catch{if(id===generation)seenRevision=-1}
}
const selected=computed(()=>llm.value.provider==='ollama'?llm.value.localModel:llm.value.provider)
const localLabel=computed(()=>localChoices.value.find(c=>c[0]===selected.value)?.[1])
async function switchProvider(provider:string){await run(async()=>{generation++;const local=localChoices.value.some(c=>c[0]===provider);const value=await call('llmSet',local?{provider:'ollama',localModel:provider}:{provider});llm.value=value;info.value=local?'已切换到 '+localLabel.value+'。':value.provider==='deepseek'?'已切换到 DeepSeek（'+(value.model||'deepseek-chat')+'）。':'已切换到 Codex CLI。'})}
watch(()=>props.active,active=>{if(active&&props.native)void loadLlm()},{immediate:true})
const messages=computed(()=>props.view?.document.conversations.filter(m=>m.session===props.session)??[])
const petName=computed(()=>((props.view?.document.brain?.config as any)?.petName||'企鹅').trim()||'企鹅')
async function call(action:string,payload:unknown=null){return invoke<any>('companion_chat',{action,payload})}
async function run(work:()=>Promise<void>){if(busy.value)return;busy.value=true;error.value='';info.value='';try{await work();await nextTick();history.value?.scrollTo({top:history.value.scrollHeight})}catch(e){error.value=String(e)}finally{busy.value=false}}
const state=ref<any>({web:'ask',grants:[]}),permissionOpen=ref(false)
const diagnostics=ref<any[]>(),confirmClear=ref(false)
async function showDiagnostics(clear=false){
  try{
    diagnostics.value=await call('agent',{op:clear?'clearDiagnostics':'diagnostics'})
    confirmClear.value=false
  }catch(e){error.value=String(e)}
}
function sources(content:string){
  const lines=content.split('\n')
  const refs:string[]=[]
  while(lines.length&&/^(已读正文|仅搜索摘要|搜索摘要|已读取) · .*https:\/\//.test(lines[lines.length-1]))refs.unshift(lines.pop()!)
  return {body:lines.join('\n'),refs}
}
const job=computed(()=>state.value.job)
const pending=computed(()=>job.value?.pending)
const activeJob=computed(()=>job.value&&job.value.state!=='done')
const rows=computed(()=>messages.value.slice(-60))
const apps:Record<string,string>={search:'联网搜索',readWeb:'读取网页',taskmgr:'任务管理器',calc:'计算器',notepad:'记事本',cmd:'CMD',powershell:'PowerShell',report:'读取电脑配置',command:'执行 PowerShell',searchProject:'搜索项目源码',readFile:'读取文件',listFiles:'列出目录',patch:'修改文件',undo:'撤销修改',desktop:'桌面控件',browser:'浏览器',parallel:'并行读取并生成补丁',applyBatch:'写入并行修改',review:'独立复核',skill:'载入技能',mcp:'运行 MCP 服务'}
const labels:Record<string,string>={planning:'正在规划',pending:'等待批准',executing:'正在执行',saving:'正在生成并保存答复',paused:'已暂停',done:'已完成'}
let serial=0,lastDone='',lastId=''
async function agent(op:string,extra:Record<string,unknown>={}){
  const n=++serial
  const value=await call('agent',{op,id:job.value?.id??null,nonce:pending.value?.nonce,...extra})
  if(n!==serial)return
  const previous=state.value.live?.preview
  const before=job.value?.version
  state.value=value
  if(op==='status'&&typeof value.llmRevision==='number'&&seenRevision!==value.llmRevision)await loadLlm(value.llmRevision)
  if(value.job&&(value.job.state==='done'&&value.job.id!==lastDone||lastId&&value.job.id!==lastId)){
    const refreshed=await call('agent',{op:'refresh'})
    const latest=refreshed.status?.document?.conversations?.slice(-1)[0]
    const replied=!!(latest?.role==='assistant'&&latest.id!==messages.value.slice(-1)[0]?.id)
    if(lastId && !refreshed.reply && props.active && value.job.state==='done' && replied){
      speak(sources(latest.text).body)
    }
    emit('received',refreshed)
    emit('reaction',value.job.input)
    if(value.job.state==='done'){
      lastDone=value.job.id
      if(!replied&&value.job.note&&props.view){
        const fallback=worldRecall(props.view.document.petId,value.job.input,props.view)
        if(fallback)viewingReply.value={input:value.job.input,answer:fallback}
      }
    }
  }else if(value.job&&value.job.state==='paused'&&!value.busy&&value.job.note&&props.view&&viewingReply.value?.input!==value.job.input){
    const fallback=worldRecall(props.view.document.petId,value.job.input,props.view)
    if(fallback)viewingReply.value={input:value.job.input,answer:fallback}
  }
  lastId=value.job?.id||''
  if(before!==value.job?.version||previous!==value.live?.preview){await nextTick();history.value?.scrollTo({top:history.value.scrollHeight})}
}
function act(op:string,extra:Record<string,unknown>={}){return run(()=>agent(op,extra))}
function delegateRoutine(){
  const enabled=!state.value.delegate
  return act('policy',{delegate:enabled,web:state.value.web==='off'?'off':enabled?'auto':'ask'})
}
function revoke(){permissionOpen.value=false;return agent('revoke').catch(e=>error.value=String(e))}
watch(()=>props.active, (active,_,cleanup)=>{
  if(!props.native)return
  if(!active)return
  let stopped=false,timer:ReturnType<typeof setTimeout>
  async function poll(){
    try{if(!busy.value)await agent('status')}catch(e){error.value=String(e)}
    if(!stopped)timer=setTimeout(poll,state.value.busy?600:2400)
  }
  void poll()
  cleanup(()=>{stopped=true;clearTimeout(timer);void revoke()})
},{immediate:true})
watch(selected,()=>{if(props.native)void revoke()})
const viewingReply=ref<{input:string;answer:string}>()
watch(()=>[props.session,props.view?.document.petId,props.active] as const,([session,id,active],old)=>{
  if(!active||session!==old[0]||id!==old[1])viewingReply.value=undefined
})
function send(queue=false){
  const input=text.value.trim()
  if(!input||!props.active||!props.native||!props.session||busy.value)return
  permissionOpen.value=false
  return run(async()=>{
    const answer=!queue&&props.view&&recall(props.view.document.petId,input)
    viewingReply.value=answer?{input,answer}:undefined
    if(!answer){
      try{
        await agent(queue?'queue':activeJob.value?'append':'start',{input})
      }catch(err){
        const fallback=!queue&&props.view&&worldRecall(props.view.document.petId,input,props.view)
        if(fallback){
          viewingReply.value={input,answer:fallback}
        }else{
          throw err
        }
      }
    }
    if(text.value.trim()===input)text.value=''
  })
}
</script>

<template>
  <section class="bubble-chat" :aria-label="'和'+petName+'聊聊'">
    <header>
      <div>
        <strong>和{{petName}}聊聊</strong>
        <small>{{localLabel || (llm.provider==='deepseek'?'DeepSeek '+(llm.model||'deepseek-chat'):(view?.document.brain?.config.model||'Codex CLI'))}}</small>
        <select class="provider" :value="selected" :disabled="busy||!native||!!state.busy||!!pending" @change="switchProvider(($event.target as HTMLSelectElement).value)" aria-label="切换服务商"><option value="codex">Codex</option><option value="deepseek">DeepSeek</option><optgroup label="本地 AI"><option v-for="c in localChoices" :key="c[0]" :value="c[0]">{{c[1]}}</option></optgroup></select>
        <small>{{llm.provider==='ollama'?'本地推理 · 问答沿用同步设置':'云端推理 · 历史和获准的工具结果会发给服务商'}}</small>
      </div>
      <div class="header-actions">
        <button :disabled="busy" @click="emit('tools')">设置</button>
        <button aria-label="关闭聊天" @click="emit('close')">×</button>
      </div>
    </header>
    <InferenceResources v-if="llm.provider==='ollama'&&!llm.localModel?.startsWith('strata:')" :active="active&&native" compact/>
    <p class="mood">心情 {{Math.round(view?.document.pet.mood??70)}} · {{view?.document.pet.moodReason||'平稳陪伴'}}<small>心情随互动温和变化，之后慢慢恢复平稳。</small></p>
    <div ref="history" class="history" aria-live="polite">
      <p v-if="!rows.length&&!viewingReply" class="empty">想聊什么都可以。也可以告诉我你的喜好，或我们的小约定。</p>
      <template v-for="m in rows" :key="m.id">
        <article v-if="m" :class="m.role"><b>{{m.role==='user'?'你':petName}}</b><template v-if="m.role==='assistant'"><p>{{sources(m.text).body}}</p><details v-if="sources(m.text).refs.length"><summary>参考来源 · {{sources(m.text).refs.length}}</summary><p v-for="link in sources(m.text).refs" :key="link">{{link}}</p></details></template><p v-else>{{m.text}}</p><figure v-for="image in attachments(m.id)" :key="image.id" class="chat-image"><img v-if="!broken.includes(image.id)" :src="convertFileSrc(image.path)" :alt="image.caption||visualLabel(image.kind)" loading="lazy" @error="broken.push(image.id)"/><small v-else>这张图片已清理，可重新让企鹅画一张。</small><figcaption>{{image.kind==='mood_card'?new Date(image.at).toLocaleDateString('zh-CN')+' · ':''}}{{image.caption||visualLabel(image.kind)}}<small>心情 {{Math.round(image.mood)}} · {{image.reused?'收藏的表情':'企鹅画的'}}<span v-if="image.useReference"> · 已使用角色参考图</span></small></figcaption></figure></article>
      </template>
      <template v-if="viewingReply">
        <article class="user"><p>{{viewingReply.input}}</p></article>
        <article class="assistant"><b>{{petName}} · 本机记录，不同步</b><p>{{viewingReply.answer}}</p></article>
      </template>
      <article v-if="activeJob" class="user"><p>{{job.input}}</p></article>
      <article v-if="activeJob&&state.live?.preview" class="assistant"><b>{{petName}}</b><p>{{state.live.preview}}</p></article>
      <article v-if="job" class="pc-result">
        <details :key="job.id" :open="activeJob">
        <summary>{{activeJob?(state.waitingFor?'等待模型 · '+state.waitingFor+'进行中':state.live?.phase||labels[job.state]):'执行过程'}}<span v-if="job.steps.length"> · {{job.steps.length}} 步</span>{{job.steps.some((v:any)=>v.ok===false)?' · 有失败步骤':''}}</summary>
        <small v-if="state.busy&&state.live">{{Math.floor((state.live.ms||0)/1000)}} 秒<span v-if="state.live.fragments"> · 已接收 {{state.live.fragments}} 个输出片段，其中思考 {{state.live.thoughts}} 个</span></small>
        <b>{{job.model||job.provider}}{{job.size?' · 窗口 '+job.size:''}}</b>
        <details v-if="job.checkpoint"><summary>已自动压缩 {{job.checkpoint.round}} 次 · 查看摘要</summary><p>{{job.checkpoint.text}}</p></details>
        <small v-if="job.diagnosticError">诊断记录保存失败</small>
        <details :open="step.ok===false" v-for="(step,i) in job.steps" :key="i">
          <summary>{{step.ok?'完成':'失败'}} · {{apps[step.id]}} {{step.provider}}</summary>
          <pre>{{step.command}}</pre><small v-for="reason in step.failures" :key="reason">{{reason}}</small>
          <p>{{step.text}}{{step.truncated?'…已截断':''}}</p>
        </details>
        <p v-if="job.state==='executing'">{{apps[job.operation.proposal]}} {{job.operation.command}}</p>
        <small v-if="job.generation">{{job.generation}}</small>
        <small v-if="job.memoryStatus">{{job.memoryStatus}}</small>
        <p v-if="job.note">{{job.note}}</p>
        <button v-if="!state.busy&&!pending" @click="act('clear')">清除任务、队列及撤销记录</button>
        </details>
        <small v-if="job.queue.length">待处理 {{job.queue.length}} 项 · {{job.queue[0]?.input??job.queue[0]}}</small>
        <button v-if="job.state==='done'&&job.queue.length" @click="act('next')">开始下一项</button>
        <button v-if="job.state==='paused'&&!state.busy" @click="act('resume')">继续</button>
      </article>
    </div>
    <section v-if="pending" class="approval" aria-label="操作批准">
      <strong>{{apps[pending.proposal]}} · {{job.model||job.provider}}</strong>
      <small v-if="pending.proposal==='parallel'">每个 Agent 会读取一个完整文件并向当前模型请求补丁。写入前将再次询问。</small>
      <div v-if="pending.previews" class="batch"><div v-for="edit in pending.previews" :key="edit.path"><strong>{{edit.path}}</strong><pre>− {{edit.before}}
+ {{edit.after}}</pre></div></div>
      <template v-if="pending.preview">
        <small>{{pending.preview.path}} · 将替换以下片段</small>
        <pre class="diff">− {{pending.preview.before}}
+ {{pending.preview.after}}</pre>
      </template>
      <small v-if="pending.routes">失败后依次切换 · {{pending.routes}}</small>
      <pre v-if="!pending.preview&&!pending.previews">{{pending.command}} {{pending.server}}</pre>
      <small>{{job.provider==='ollama'?'结果交给本地模型':'批准后，结果将发给当前云端模型'}}。最终答复沿用同步设置。</small>
      <small v-if="pending.proposal==='desktop'">窗口识别可能包含私人信息。ocr 在本机识别指定窗口，返回识别文字。</small>
      <small v-if="pending.proposal==='command'">在用户目录执行，可能修改电脑或访问网络。已执行的命令无法自动回滚。</small>
      <div class="pc-actions">
        <button class="primary" @click="act('approve')">批准一次</button>
        <button v-if="['report','notepad','calc','taskmgr','search','readWeb','browser'].includes(pending.proposal)" @click="act('approve',{remember:true})">{{['search','readWeb','browser'].includes(pending.proposal)?'本次聊天代批常规联网':'本次聊天代批同类'}}</button>
        <button @click="act('decline')">拒绝</button>
      </div>
    </section>
    <section v-else-if="permissionOpen" class="approval">
      <label>联网工具<select :value="state.web" @change="act('policy',{web:($event.target as HTMLSelectElement).value,delegate:state.delegate})"><option value="ask">逐次批准</option><option value="auto">帮我批准</option><option value="off">关闭</option></select></label>
      <label><input type="checkbox" :checked="state.delegate" @change="delegateRoutine">帮我批准常规操作</label>
      <small>代批常用应用、复核和基础查询。本地模型还可查询硬件、读取明确指定的源码和目录。联网代批涵盖公开查询、常见搜索引擎的标准浏览器搜索和读取结果链接。联网已关闭时保持关闭。</small>
      <small>隐私数据、文件修改、桌面控制和影响不明确的命令仍会询问。关闭聊天撤销代批。{{state.grants.map((id:string)=>apps[id]).join('、')}}</small>
      <button @click="diagnostics?diagnostics=undefined:showDiagnostics()">{{diagnostics?'收起诊断':'查看最近任务诊断'}}</button>
      <section v-if="diagnostics" class="batch">
        <small>仅本机加密保存最近 30 个任务，不记录原始路径、提示词和工具输出。共 {{diagnostics.length}} 项</small>
        <details v-for="d in diagnostics" :key="d.id">
          <summary>{{new Date(d.at).toLocaleString()}} · {{d.provider}} · {{d.events.length}} 步</summary>
          <small v-if="d.generation">{{d.generation}}</small>
          <small v-if="d.memoryStatus">{{d.memoryStatus}}</small>
          <small>决策 {{d.decisions?.map((v:any)=>apps[v.tool]||v.tool).join(' → ')}}</small>
          <small v-for="(e,i) in d.events" :key="i">{{apps[e.tool]||e.tool}} · {{e.ok?'成功':'失败'}} {{e.pathKind}} {{e.reason}}</small>
        </details>
        <button v-if="diagnostics.length" :disabled="state.busy" @click="confirmClear?showDiagnostics(true):confirmClear=true">{{confirmClear?'确认清空诊断历史':'清空诊断历史'}}</button>
      </section>
      <button @click="revoke">撤销代批</button>
    </section>
    <form @submit.prevent="send()">
      <button v-if="screenLinked&&screenPin" type="button" :disabled="busy" @click="dictateScreen">读取桌宠录音</button>
      <textarea v-model="text" aria-label="聊天内容" :placeholder="activeJob?'补充要求，或加入队列…':'直接说出你的需求…'" rows="2" maxlength="3000" :disabled="busy||!native" @keydown.ctrl.enter.prevent="send()"/>
      <div class="send">
        <button type="button" :disabled="!!pending" @click="permissionOpen=!permissionOpen">{{state.delegate?(state.web==='auto'?'帮我批准':state.web==='off'?'常规代批 · 联网已关':'常规代批'):state.grants.length?'部分代批':state.web==='auto'?'联网代批':state.web==='off'?'联网已关':'请求批准'}}</button>
        <button type="button" v-if="state.busy&&(job?.state!=='saving'||state.canStopReply)" @click="act('stop')">停止</button>
        <button type="button" v-if="activeJob" :disabled="!text.trim()" @click="send(true)">排队</button>
        <button class="primary" :disabled="busy||!native||!session||!text.trim()||job?.state==='saving'">{{activeJob?'追加要求':'发送'}}</button>
      </div>
    </form>
    <p v-if="visual?.job.state==='drawing'" class="info">正在画图…</p>
    <p v-if="error" class="error" role="alert">{{error}}<small>已保存的消息会保留，输入内容仍可编辑。</small></p><p v-if="info" class="info" role="status">{{info}}</p>
  </section>
</template>
<style scoped>
.batch{max-height:26vh;overflow:auto;overflow-wrap:anywhere}.approval pre{max-height:150px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;direction:ltr;unicode-bidi:isolate}.approval{padding:12px;border:1px solid #a3cadf;border-radius:14px;background:#fff;display:grid;gap:6px;font-size:13px}.pc-result{max-width:100%;font-size:13px}.pc-result pre{white-space:pre-wrap;overflow-wrap:anywhere}.pc-result details{margin:8px 0}.pc-result summary{cursor:pointer;color:#246481}.pc-result button{margin-top:6px}.approval .pc-actions{margin:2px 0}.pc article{max-width:100%;margin:9px 0;font-size:12px}.pc small{margin:6px 0}.pc-actions{display:flex;flex-wrap:wrap;gap:5px;margin:9px 0}.pc-actions button{font-size:12px;padding:5px 8px}
.header-actions{display:flex;gap:6px;align-self:flex-start}.header-actions button:first-child{font-size:12px;padding:5px 9px}
.chat-image{margin:9px 0 0}.chat-image img{display:block;max-width:100%;max-height:240px;border-radius:11px;object-fit:contain;background:#edf6fb}.chat-image figcaption{margin-top:5px;font-size:11px;line-height:1.5;color:#40677e}

.bubble-chat{width:420px;max-height:calc(100vh - 20px);height:710px;display:flex;flex-direction:column;gap:10px;padding:18px;border:1px solid #b5d5e6;border-radius:20px;background:#f0f9fffa;box-shadow:0 8px 28px #0b304533;user-select:text;overflow:auto}header{display:flex;justify-content:space-between;align-items:center}header strong{font-size:17px}small{display:block;color:#53758a;font-size:11px;line-height:1.6}button{border:1px solid #b3cfde;border-radius:10px;background:#fff;color:#234b63;padding:7px 11px}header button{font-size:18px;padding:2px 9px}.mood{margin:0;padding:9px 11px;background:#e2f1fa;border-radius:12px;font-size:11px;line-height:1.6;overflow-wrap:anywhere}.history{min-height:120px;flex:1;overflow:auto;padding:2px 6px}.empty{color:#638298;line-height:1.8;padding:20px 10px}article{max-width:92%;border-radius:13px;padding:10px 12px;margin-bottom:10px;background:#fff;border:1px solid #d7e6ef}article.user{margin-left:auto;background:#dceffb}article b{font-size:10px;color:#4a7891}article p{white-space:pre-wrap;overflow-wrap:anywhere;margin:4px 0 0;line-height:1.7}textarea,select{font:inherit;width:100%;border:1px solid #b3cfde;background:#fff;border-radius:11px;padding:10px;resize:vertical;color:#173c56}textarea{min-height:64px;max-height:140px}.send{display:flex;justify-content:space-between;align-items:center;margin-top:6px}.primary{background:#237da4;color:#fff;border-color:#237da4}button:disabled{opacity:.5;cursor:default}.error,.info{margin:0;padding:8px 10px;border-radius:10px;line-height:1.6;overflow-wrap:anywhere}.error{background:#fff0e5;color:#8d4a28}.info{background:#e2f4ef;color:#286650}
</style>
