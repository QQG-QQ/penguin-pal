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
const pcPane=ref<HTMLElement>()
const apps={taskmgr:'任务管理器',calc:'计算器',notepad:'记事本',cmd:'CMD',powershell:'PowerShell'}
type App=keyof typeof apps
const tools=ref(false),pending=ref<App>(),report=ref(''),analysis=ref(''),question=ref('')
function closeTools(){tools.value=false;pending.value=undefined;report.value='';analysis.value='';question.value=''}
watch(()=>props.active,on=>{if(!on)closeTools()})
function askOpen(id:App){
  tools.value=true
  pending.value=id
}
async function launch(){
  const id=pending.value
  if(!id)return
  pending.value=undefined
  await run(async()=>{
    const result=await call('pcTool',{id,confirmed:true})
    info.value=apps[id]+' · '+result.text
    if(appIntent(text.value.trim())===id)text.value=''
    closeTools()
  })
}
async function inspect(prompt=''){
  tools.value=true
  pending.value=undefined
  analysis.value=''
  report.value=''
  question.value=prompt
  await run(async()=>{
    const result=await call('pcTool',{id:'report'})
    if(!props.active||!tools.value)return
    report.value=result.text
    if(prompt&&(/^(\/pc|\/配置)$/i.test(text.value.trim())||text.value.trim()===prompt))text.value=''
  })
}
async function analyze(){
  await run(async()=>{
    const result=await call('pcTool',{id:'analyze',report:report.value,question:text.value.trim()||question.value})
    if(!props.active||!tools.value)return
    analysis.value=result.model+'\n'+result.text
    await nextTick();pcPane.value?.scrollTo({top:pcPane.value.scrollHeight})
    if(text.value.trim()){question.value=text.value.trim();text.value=''}
  })
}
function appIntent(input:string){
  const match=input.match(/^(?:请|麻烦|帮我|给我|咕嘎[，, ]*)*(?:打开|启动|运行)\s*(?:一下)?(任务管理器|计算器|记事本|cmd|powershell|命令提示符|命令行|命令窗(?:口)?)[吧。！! ]*$/i)
  if(!match)return
  return (Object.keys(apps) as App[]).find(k=>apps[k].toLowerCase()===match[1].toLowerCase())??'cmd'
}
async function send(){
  const input=text.value.trim()
  if(!input||busy.value||pending.value)return
  if(tools.value&&report.value&&!pending.value)return analyze()
  const app=appIntent(input)
  if(app)return askOpen(app)
  if(/^\/(pc|配置)$/i.test(input)||(/(看看|查|检测|分析|读取|显示|获取|告诉我|访问|列出|多少|什么|多大|剩余)/.test(input)&&/(电脑配置|硬件配置|本机配置|我的电脑|我电脑|本机硬件|本机系统|电脑的配置|我的配置|本机内存|我的内存|内存占用|磁盘空间|硬盘空间|我的显卡|我的CPU|显存还剩|剩余显存|我有多少显存)/i.test(input)&&!/(不要|禁止|别查|不许|不用)/.test(input))){
    return inspect(input.startsWith('/')?'根据本机配置分析资源余量。':input)
  }
  closeTools()
  await run(async()=>{const prompt=text.value;const value:ChatView=await call('send',{text:prompt});emit('received',value);emit('reaction',prompt);const actual=localChoices.value.find(c=>c[0]===(value as ChatView & {localModel?:string}).localModel);if(actual&&selected.value==='penguin-auto')info.value='本轮使用 '+actual[1];text.value=''})}
</script>

<template>
  <section class="bubble-chat" :aria-label="'和'+petName+'聊聊'">
    <header>
      <div>
        <strong>和{{petName}}聊聊</strong>
        <small>{{localLabel || (llm.provider==='deepseek'?'DeepSeek '+(llm.model||'deepseek-chat'):(view?.document.brain?.config.model||'Codex CLI'))}}</small>
        <select class="provider" :value="selected" :disabled="busy||!native" @change="switchProvider(($event.target as HTMLSelectElement).value)" aria-label="切换服务商"><option value="codex">Codex</option><option value="deepseek">DeepSeek</option><optgroup label="本机 Ollama"><option v-for="c in localChoices" :key="c[0]" :value="c[0]">{{c[1]}}</option></optgroup></select>
        <small>{{view?.mode==='server'?'对话与陪伴状态自动同步':'对话与陪伴状态保存在本机'}}</small>
      </div>
      <div class="header-actions">
        <button :disabled="busy" @click="emit('tools')">设置</button>
        <button aria-label="关闭聊天" @click="emit('close')">×</button>
      </div>
    </header>
    <p class="mood">心情 {{Math.round(view?.document.pet.mood??70)}} · {{view?.document.pet.moodReason||'平稳陪伴'}}<small>心情随互动温和变化，之后慢慢恢复平稳。</small></p>
    <div v-show="!tools" ref="history" class="history" aria-live="polite">
      <p v-if="!messages.length" class="empty">想聊什么都可以。也可以告诉我你的喜好，或我们的小约定。</p>
      <article v-for="m in messages.slice(-60)" :key="m.id" :class="m.role"><b>{{m.role==='user'?'你':petName}}</b><p>{{m.text}}</p><figure v-for="image in attachments(m.id)" :key="image.id" class="chat-image"><img v-if="!broken.includes(image.id)" :src="convertFileSrc(image.path)" :alt="image.caption||visualLabel(image.kind)" loading="lazy" @error="broken.push(image.id)"/><small v-else>这张图片已清理，可重新让企鹅画一张。</small><figcaption>{{image.kind==='mood_card'?new Date(image.at).toLocaleDateString('zh-CN')+' · ':''}}{{image.caption||visualLabel(image.kind)}}<small>心情 {{Math.round(image.mood)}} · {{image.reused?'收藏的表情':'企鹅画的'}}<span v-if="image.useReference"> · 已使用角色参考图</span></small></figcaption></figure></article>
    </div>
    <p v-if="visual?.job.state==='drawing'" class="info" role="status">企鹅正在画{{visualLabel(visual.job.kind??'sticker')}}…文字聊天可以继续。</p>
    <div v-if="tools" ref="pcPane" class="history pc" aria-live="polite">
      <div class="send"><strong>本机工具</strong><button :disabled="busy" @click="closeTools">返回聊天</button></div>
      <template v-if="pending">
        <p>确认打开 {{apps[pending]}}？</p>
        <small>仅启动该程序，不传入聊天文字或模型生成的命令。</small>
        <div class="pc-actions"><button @click="pending=undefined">取消</button><button class="primary" @click="launch">确认打开</button></div>
      </template>
      <template v-else>
        <small>临时查看，不写入聊天记录。仅在点击本地分析时，将问题和配置交给本机 Ollama。</small>
        <div class="pc-actions"><button :disabled="busy" @click="inspect(question)">{{report?'刷新配置':'查看电脑配置'}}</button>
          <button v-for="(label,id) in apps" :key="id" :disabled="busy" @click="askOpen(id)">{{label}}</button>
        </div>
        <article v-if="report"><b>Windows · 只读查询</b><p>{{report}}</p></article>
        <template v-if="report">
          <small v-if="question">{{question}}</small>
          <button v-if="llm.provider==='ollama'" class="primary" :disabled="busy" @click="analyze">{{text.trim()?'结合配置回答输入框的问题':'本地分析'}}</button>
          <small v-else>切换到上方本机 Ollama 模型即可分析。</small>
          <article v-if="analysis"><b>{{petName}} · 本地分析</b><p>{{analysis}}</p></article>
        </template>
      </template>
    </div>
    <form @submit.prevent="send"><textarea v-model="text" aria-label="聊天内容" :placeholder="'和'+petName+'说句话…'" rows="3" maxlength="3000" :disabled="busy||!native" @keydown.ctrl.enter.prevent="send"/><div class="send"><button type="button" :disabled="busy||!native" @click="tools?closeTools():(tools=true)">{{tools?'返回聊天':'本机工具'}}</button><small>Ctrl + Enter 发送</small><button class="primary" :disabled="busy||!native||!text.trim()||!!pending">{{busy?'处理中…':tools&&report&&!pending?'本地分析':'发送'}}</button></div></form>
    <p v-if="error" class="error" role="alert">{{error}}<small>已保存的消息会保留，输入内容仍可编辑。</small></p><p v-if="info" class="info" role="status">{{info}}</p>
  </section>
</template>
<style scoped>
.pc{padding:4px 5px}.pc article{max-width:100%;margin:9px 0;font-size:12px}.pc small{margin:6px 0}.pc-actions{display:flex;flex-wrap:wrap;gap:5px;margin:9px 0}.pc-actions button{font-size:12px;padding:5px 8px}
.header-actions{display:flex;gap:6px;align-self:flex-start}.header-actions button:first-child{font-size:12px;padding:5px 9px}
.chat-image{margin:9px 0 0}.chat-image img{display:block;max-width:100%;max-height:240px;border-radius:11px;object-fit:contain;background:#edf6fb}.chat-image figcaption{margin-top:5px;font-size:11px;line-height:1.5;color:#40677e}

.bubble-chat{width:420px;max-height:calc(100vh - 20px);height:710px;display:flex;flex-direction:column;gap:10px;padding:18px;border:1px solid #b5d5e6;border-radius:20px;background:#f0f9fffa;box-shadow:0 8px 28px #0b304533;user-select:text;overflow:auto}header{display:flex;justify-content:space-between;align-items:center}header strong{font-size:17px}small{display:block;color:#53758a;font-size:11px;line-height:1.6}button{border:1px solid #b3cfde;border-radius:10px;background:#fff;color:#234b63;padding:7px 11px}header button{font-size:18px;padding:2px 9px}.mood{margin:0;padding:9px 11px;background:#e2f1fa;border-radius:12px;font-size:11px;line-height:1.6;overflow-wrap:anywhere}.history{min-height:120px;flex:1;overflow:auto;padding:2px 6px}.empty{color:#638298;line-height:1.8;padding:20px 10px}article{max-width:92%;border-radius:13px;padding:10px 12px;margin-bottom:10px;background:#fff;border:1px solid #d7e6ef}article.user{margin-left:auto;background:#dceffb}article b{font-size:10px;color:#4a7891}article p{white-space:pre-wrap;overflow-wrap:anywhere;margin:4px 0 0;line-height:1.7}textarea,select{font:inherit;width:100%;border:1px solid #b3cfde;background:#fff;border-radius:11px;padding:10px;resize:vertical;color:#173c56}textarea{min-height:64px;max-height:140px}.send{display:flex;justify-content:space-between;align-items:center;margin-top:6px}.primary{background:#237da4;color:#fff;border-color:#237da4}button:disabled{opacity:.5;cursor:default}.error,.info{margin:0;padding:8px 10px;border-radius:10px;line-height:1.6;overflow-wrap:anywhere}.error{background:#fff0e5;color:#8d4a28}.info{background:#e2f4ef;color:#286650}
</style>
