<script setup lang="ts">
import {computed,onMounted,onBeforeUnmount,ref,watch} from 'vue'
import {browsing,browseNote,setBrowsing,savingBrowse,preferences as bili,saveSettings,limits,localThought,watching,currentTitle,pauseWatch,watchPaused,progress as watchProgress,label,hours,browse,diaryFor,schedule} from '../lib/companionBili'
import BiliLogin from './BiliLogin.vue'
import {planner,setPlanner,setWeather,weatherEnabled,worldMindSyncEnabled,setWorldMindSync} from '../lib/worldLife'
import WebSettings from './WebSettings.vue'
import {invoke} from '@tauri-apps/api/core'
import {mindConfig,emotionLabels,moodFace,type MindConfig} from '../lib/companionMind'
import type {ChatRuntime,ChatView,SyncView} from '../lib/companionSync'
const props=defineProps<{section:'model'|'memory'|'mood'|'outreach'|null;view:SyncView|null;native:boolean;allowWorkChat:boolean}>()
const emit=defineEmits<{received:[ChatView];workChat:[boolean];sync:[SyncView]}>()
const busy=ref(false),error=ref(''),info=ref(''),dirty=ref(false)
const diary=computed(()=>props.view?diaryFor(props.view.document.petId):null)
const pendingVideo=computed(()=>diary.value?.queue.find(v=>v.manual)??diary.value?.queue.find(v=>v.progress))
const failedVideo=computed(()=>diary.value?.entries.find(e=>e.status==='播放失败'))
const cloudViewing=ref(false)
const worldBrain=ref(true)
const liveWeather=ref(false)
const worldMindSync=ref(true)
function toggleWeather(event:Event){
  const input=event.target as HTMLInputElement
  try{setWeather(input.checked);liveWeather.value=input.checked}
  catch{input.checked=liveWeather.value;error.value='无法保存天气设置。'}
}
function toggleWorldMindSync(event:Event){
  const input=event.target as HTMLInputElement
  try{setWorldMindSync(input.checked);worldMindSync.value=input.checked}
  catch{input.checked=worldMindSync.value;error.value='无法保存小世界互通设置。'}
}
watch(()=>props.view?.document.petId,id=>{
  try{worldBrain.value=id?Boolean(planner(id)):true;liveWeather.value=weatherEnabled();worldMindSync.value=worldMindSyncEnabled()}catch{error.value='无法读取本机小世界设置。'}
},{immediate:true})
function togglePlanning(event:Event){
  if(!props.view)return
  const input=event.target as HTMLInputElement
  try{
    setPlanner(props.view.document.petId,input.checked?'auto':'off')
    worldBrain.value=input.checked
  }catch{input.checked=!input.checked;error.value='无法保存小世界设置。'}
}
async function toggleCloud(event:Event){
  const input=event.target as HTMLInputElement
  try{cloudViewing.value=await call('biliCloudSet',input.checked)}
  finally{input.checked=cloudViewing.value}
}
function watchNow(){
  const view=props.view
  if(view)void browse(view,()=>props.view?.document.petId===view.document.petId&&props.view?.document.brain?.config?.moodEnabled!==false,true)
}
const tab=computed(()=>props.section)
const draft=ref(mindConfig());let original=mindConfig()
watch(()=>props.view?.document.brain?.config,c=>{if(!dirty.value){original={...mindConfig(),...c};draft.value={...original}}},{immediate:true})
const brain=computed(()=>props.view?.document.brain),face=computed(()=>moodFace(props.view?.document.pet.mood??70))
const enabled=computed(()=>props.view?.document.social?.enabled??true)
const proactive=computed(()=>props.view?.document.social?.proactive??false)
const tendency=computed(()=>props.view?.tendency??null)
const sceneLabels={working:'忙碌时',idle:'空闲时',after_work:'忙完后'}
const habitLabels={wait:'安静陪伴',greet:'靠近问候',play:'轻松互动'}
const habits=computed(()=>Object.entries(props.view?.habits??{}).map(([scene,action])=>
  `${sceneLabels[scene as keyof typeof sceneLabels]} · ${habitLabels[action]}`))
const reflections=computed(()=>{
  const events=new Map(brain.value?.experiences?.map(event=>[event.id,event.gist]))
  return (props.view?.reflections??[]).map(row=>({
    label:sceneLabels[row.scene]+' · '+habitLabels[row.action],
    status:row.stance==='avoid'?'暂时避免':row.stance==='tentative'?'再观察':props.view?.habits?.[row.scene]===row.action?'已养成':'也受到支持',
    feedback:row.stance==='avoid'?'反对':'支持',
    count:row.count,
    latest:events.get(row.evidence),
    previous:row.previous && events.get(row.previous)
  }))
})
const viewing=computed(()=>(props.view?.document.moodHistory??[]).slice(-40)
  .filter(row=>row.reason.startsWith('B站片段 · ')).reverse())
const worldImprints=computed(()=>(props.view?.document.moodHistory??[]).slice(-40)
  .filter(row=>row.reason.startsWith('小世界 · ')).reverse())
const experiences=computed(()=>[...(brain.value?.experiences??[])].sort((a,b)=>b.at-a.at).slice(0,12))
const recalledExperiences=ref<{gist:string;vague:boolean}[]>([])
const personality=computed(()=>{const raw=(props.view?.document.pet as any)?.personality??'gentle';return ({gentle:'温和',cheerful:'开朗',happy:'开朗',tsundere:'傲娇'} as Record<string,string>)[raw]??raw})
const query=ref(''),filter=ref('all'),order=ref('new'),recall=ref<any>(),preview=ref<any>()
const rehearsing=ref(false),manualPending=ref(false),runtime=ref<ChatRuntime>()
const taskNames={manualVideo:'手动观影分析',autoVideo:'自动观影分析',reply:'回复聊天',manual:'准备手动气泡',interactive:'处理手动请求',automatic:'准备主动气泡',learning:'后台整理记忆'}
const activeTask=computed(()=>runtime.value?.activeLabel||(runtime.value?.active?taskNames[runtime.value.active]:''))
const progress=computed(()=>runtime.value?.cancelling?'已取消，等待当前生成收尾':runtime.value?.queuedManual?`${activeTask.value||'等待调度'}中，手动搭话已排队`:runtime.value?.active?`正在${activeTask.value}…`:manualPending.value?'手动搭话已提交，等待调度':'')
let runtimeTimer:ReturnType<typeof setInterval>|undefined,runtimeBusy=false,mounted=false
async function refreshRuntime(){if(!props.native||runtimeBusy)return;runtimeBusy=true;try{const value=await call('runtime');if(mounted)runtime.value=value}catch{/* The action itself reports errors. */}finally{runtimeBusy=false}}
onMounted(()=>{mounted=true;if(props.native){void loadLlm();void call('biliCloud').then(v=>cloudViewing.value=v).catch(()=>{})}runtimeTimer=setInterval(()=>{if(tab.value==='outreach')void refreshRuntime()},500)})
onBeforeUnmount(()=>{mounted=false;clearInterval(runtimeTimer);if(manualPending.value)void call('cancelOutreach').catch(()=>{})})
const isWorldText=(text:string)=>text.startsWith('小世界 · ')||text.startsWith('【近况】小世界')
const memories=computed(()=>[...(props.view?.document.memories??[])].filter(m=>!m.deleted&&(!query.value||m.text.includes(query.value))&&(filter.value==='all'||(filter.value==='world'?isWorldText(m.text):(brain.value?.memories[m.id]?.kind??(m.text.startsWith('【近况】')?'recent':m.text.startsWith('【约定】')?'agreement':'preference'))===filter.value))).sort((a,b)=>order.value==='old'?a.at-b.at:b.at-a.at))
const selected=ref<string>(),edit=ref({key:'',importance:.5,emotion:0,tags:'',kind:'recent'}),expected=ref('')
const selectedMemory=computed(()=>props.view?.document.memories.find(m=>m.id===selected.value&&!m.deleted))
watch(selected,id=>{const m=props.view?.document.memories.find(m=>m.id===id);if(m){expected.value=m.text;const meta=brain.value?.memories[m.id];edit.value={key:meta?.key??'',importance:meta?.importance??.5,emotion:meta?.emotion??0,tags:meta?.tags.join('、')??'',kind:meta?.kind??(m.text.startsWith('【近况】')?'recent':m.text.startsWith('【约定】')?'agreement':'preference')}}})
const candidates=ref<{id:string;session:string;role:string;text:string;at:number;name:string;checked:boolean}[]>([]),refined=ref<any>(),mode=ref<'import'|'enrich'>('import')
const codexModels=ref<{model:string;displayName:string;description:string;isDefault:boolean}[]>([])
const codexModel=ref('')
watch(()=>brain.value?.config.model??'',(model,previous)=>{
  if(previous===undefined||codexModel.value===previous)codexModel.value=model
},{immediate:true})
const localChoices=ref<string[]>([])
const llm=ref({provider:'codex',localModel:'penguin-auto',model:'',baseUrl:'https://api.deepseek.com/v1',hasKey:false}),apiKeyInput=ref('')
const llmModels=ref<{model:string;displayName:string}[]>([])
const sessions=ref<{id:string;name:string}[]>([]),selectedSession=ref('')
const memoryInput=ref(''),moodReason=ref(''),originalMessages=ref<SyncView['document']['conversations']>()
const numeric:Record<string,{key:keyof MindConfig;label:string;min:number;max:number;step?:number}[]>={
  outreach:[{key:'intervalMinutes',label:'随机检查间隔（分钟）',min:1,max:1440},{key:'cooldownMinutes',label:'搭话冷却（分钟，0可关闭）',min:0,max:1440},{key:'dailyLimit',label:'每日自动搭话上限',min:1,max:100},{key:'probability',label:'基础命中概率（%）',min:0,max:100},{key:'missBonus',label:'随机未命中加成（百分点）',min:0,max:100},{key:'bonusCap',label:'加成上限（百分点）',min:0,max:100},{key:'quietStart',label:'安静开始（小时）',min:0,max:23},{key:'quietEnd',label:'安静结束（小时，相同则关闭）',min:0,max:23},{key:'recentMinutes',label:'刚聊过多久内降低概率（分钟）',min:0,max:1440},{key:'distantMinutes',label:'隔多久后提高概率（分钟）',min:0,max:10080}],
  memory:[{key:'memoryHalfDays',label:'事件鲜活度半衰期（天）',min:1,max:3650},{key:'maxRecall',label:'每轮最多带入条数',min:1,max:24},{key:'recallChars',label:'每轮记忆总字数',min:200,max:12000},{key:'factsMax',label:'长期事实最多占几条',min:0,max:24},{key:'dailyMemories',label:'每天新增实时记忆上限',min:1,max:1000},{key:'evidence',label:'相关性门槛（0至1）',min:0,max:1,step:.05},{key:'freshnessWeight',label:'鲜活度权重',min:0,max:1,step:.05},{key:'importanceWeight',label:'重要度权重',min:0,max:1,step:.05},{key:'emotionWeight',label:'情绪权重',min:0,max:1,step:.05}],
  mood:[{key:'confidence',label:'影响回复的可信度门槛（%）',min:0,max:100},{key:'baseline',label:'平稳心情',min:30,max:100},{key:'moodFloor',label:'心情下限（不能高于平稳值）',min:0,max:100},{key:'moodHalfHours',label:'总心情恢复半衰期（小时）',min:1,max:168},{key:'emotionHalfMinutes',label:'各情绪恢复半衰期（分钟）',min:1,max:1440}]
}
async function call(action:string,payload:unknown=null){return invoke<any>('companion_chat',{action,payload})}
async function run(work:()=>Promise<void>){if(busy.value)return;busy.value=true;error.value='';info.value='';try{await work()}catch(e){error.value=String(e)}finally{busy.value=false}}
async function action(type:string,data:Record<string,unknown>={}){const value:ChatView=await call('brain',{type,...data});emit('received',value);return value}
async function syncAction(action:string,payload:unknown){
  emit('sync',await invoke<SyncView>('companion_sync',{action,payload}))
}
async function setLearning(event:Event){
  const input=event.target as HTMLInputElement
  const next=input.checked
  input.checked=enabled.value
  await run(async()=>emit('received',await call('settings',{enabled:next,proactive:proactive.value})))
}
async function setProactive(event:Event){
  const input=event.target as HTMLInputElement
  const next=input.checked
  input.checked=proactive.value
  await run(async()=>emit('received',await call('settings',{enabled:enabled.value,proactive:next})))
}
async function learn(){
  await run(async()=>{emit('received',await call('learn'));info.value='已处理下一批历史消息。'})
}
async function listSessions(){
  await run(async()=>{sessions.value=(await call('sessions')).sessions;selectedSession.value='';if(!sessions.value.length)info.value='暂未找到可读取的聊天记录。'})
}
async function readSession(){
  await run(async()=>{emit('received',await call('read',{threadId:selectedSession.value}));info.value='已带入选定会话的近期内容。'})
}
async function addMemory(){
  await run(async()=>{await syncAction('memory',{text:memoryInput.value});memoryInput.value='';info.value='已保存记忆。'})
}
async function forgetMemory(id:string){
  await run(async()=>{await syncAction('forget',{id});selected.value=undefined;originalMessages.value=undefined;info.value='已遗忘这条记忆。'})
}
const sourceId=computed(()=>[...(selectedMemory.value?.text??'').matchAll(/来源：([A-Za-z0-9_-]{1,80})/g)].pop()?.[1])
watch(selected,()=>{originalMessages.value=undefined})
async function findOriginal(){
  const id=sourceId.value
  if(!id)return
  await run(async()=>{
    originalMessages.value=(await call('history',{sourceId:id,query:''})).messages
    if(!originalMessages.value?.length)info.value='本机没有保存这条历史原文。'
  })
}
async function changeMood(delta:number){
  await run(async()=>{await syncAction('mood',{delta,reason:moodReason.value});moodReason.value=''})
}
async function save(){await run(async()=>{const patch=Object.fromEntries(Object.entries(draft.value).filter(([k,v])=>v!==original[k as keyof MindConfig]));const value=await action('settings',{config:patch});dirty.value=false;original={...mindConfig(),...value.status.document.brain?.config};draft.value={...original};info.value='设置已保存，并进入现有同步队列。'})}
async function rehearse(){if(rehearsing.value)return;rehearsing.value=true;error.value='';try{const value:ChatView=await call('rehearse');emit('received',value);preview.value=value.preview;info.value='演练只查看条件、动机和候选记忆；没有调用模型或发送气泡。'}catch(e){error.value=String(e)}finally{rehearsing.value=false}}
async function outreach(){await run(async()=>{manualPending.value=true;try{const value:ChatView=await call('outreach');if(mounted){emit('received',value);info.value=value.reply?'已发出一轮气泡对话。':value.status.history?.outreachStatus??'本轮未发出。'}}finally{manualPending.value=false;void refreshRuntime()}})}
async function cancelOutreach(){try{await call('cancelOutreach');info.value='已请求取消；当前生成收尾前不会启动另一轮。';await refreshRuntime()}catch(e){error.value=String(e)}}
async function lookup(){await run(async()=>{const value=await call('recall',{text:query.value});recall.value=value.preview.recall.report;recalledExperiences.value=value.preview.recall.experiences??[];emit('received',value)})}
const report=computed(()=>{if(recall.value)return recall.value;try{return JSON.parse(props.view?.history?.recallReport??'null')}catch{return null}})
async function editMemory(undo=false){const m=selectedMemory.value;if(!m)return;await run(async()=>{const value=await action(undo?'undoMemory':'editMemory',{id:m.id,expected:expected.value,...(undo?{}:{...edit.value,tags:edit.value.tags.split(/[、,，\n]/).map(t=>t.trim()).filter(Boolean)})});expected.value=value.status.document.memories.find(x=>x.id===m.id)?.text??'';info.value=undo?'已恢复上一版本。':'记忆属性已更新。'})}
const date=(at:number)=>at?new Date(at).toLocaleString():'尚无'
function dateOnly(at:number){const d=new Date(at);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
function setCandidateDate(candidate:(typeof candidates.value)[number],value:string){const at=new Date(value+'T00:00:00').getTime();if(Number.isFinite(at))candidate.at=Math.min(Date.now(),at)}
async function files(event:Event){await run(async()=>{const input=event.target as HTMLInputElement,list=[...(input.files??[])];if(list.length>100)throw Error('每次最多选择100个文本文件。');const rows:typeof candidates.value=[];let bytes=0
  for(const f of list){if(!/\.(md|markdown|txt|text|log|rst|org)$/i.test(f.name)||f.webkitRelativePath.split('/').length>4)continue;bytes+=f.size;if(f.size>2*1024*1024||bytes>8*1024*1024)throw Error('单文件最多2MB，一批最多8MB。');const text=await f.text();for(const part of text.split(/\n\s*\n/)){if(part.trim().length<5)continue;for(let i=0;i<part.length;i+=3000){const value=part.slice(i,i+3000).trim();if(!value)continue;const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(f.name+'\n'+value));const id=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');const match=value.match(/\b(20\d{2})[-/年](\d{1,2})[-/月](\d{1,2})/);const at=match?new Date(Number(match[1]),Number(match[2])-1,Number(match[3])).getTime():f.lastModified;rows.push({id,session:'archive-import',role:'user',text:value,at:Math.min(Date.now(),at||f.lastModified),name:f.name,checked:rows.length<8});if(rows.length>=100)break}if(rows.length>=100)break}if(rows.length>=100)break}
  candidates.value=rows;refined.value=undefined;mode.value='import';info.value=`找到 ${rows.length} 段候选。时间默认取文中日期或文件修改时间，可手动更正；只导入你勾选并确认的内容。`;input.value=''
})}
async function refine(enrich=false){await run(async()=>{mode.value=enrich?'enrich':'import';const sources=enrich?(props.view?.document.memories??[]).filter(m=>!m.deleted&&!brain.value?.memories[m.id]?.key).slice(0,8).map(m=>({id:m.id,session:'memory-refinement',role:'user',text:m.text.split('\n依据：')[0],at:m.at})):candidates.value.filter(c=>c.checked).map(({id,session,role,text,at})=>({id,session,role,text,at}));if(!sources.length||sources.length>8)throw Error('每批请选择1至8段资料。');refined.value=await call('previewMemories',{sources});info.value='提炼完成，请检查下方候选；尚未修改记忆。'})}
async function loadLlm(){try{const value=await call('llmGet');llm.value=value;localChoices.value=await call("localChoices")}catch{/* 读取失败时保持默认 Codex。 */}}
async function saveLlm(){
  await run(async()=>{
    const {provider,model,baseUrl}=llm.value
    if(provider==='codex'&&codexModel.value!==(brain.value?.config.model??'')){
      const value=await action('settings',{config:{model:codexModel.value}})
      codexModel.value=value.status.document.brain?.config.model??''
    }
    llm.value=await call('llmSet',provider==='deepseek'?{provider,model,baseUrl,apiKey:apiKeyInput.value}:provider==='ollama'?{provider,localModel:llm.value.localModel}:{provider})
    apiKeyInput.value=''
    info.value='模型设置已保存。'
  })
}
async function loadModels(){
  await run(async()=>{
    const saved=await call('llmGet')
    const deepseek=llm.value.provider==='deepseek'
    if(saved.provider!==llm.value.provider||(deepseek&&(saved.baseUrl!==llm.value.baseUrl||apiKeyInput.value.trim()))){
      throw Error('请先保存服务商和连接设置，再读取可用模型。')
    }
    const result=await call('models')
    if(deepseek)llmModels.value=result.models??[]
    else codexModels.value=result.models??[]
    info.value=deepseek&&result.source!=='api'?'暂未取得 DeepSeek 的模型列表，已显示内置选项。':`已读取 ${result.models?.length??0} 个模型。`
  })
}
async function applyRefined(){await run(async()=>{if(mode.value==='import'){const value=await call('importMemories',refined.value);emit('received',value)}else{for(const a of refined.value.analyses){const m=props.view?.document.memories.find(m=>m.id===a.sourceId),meta=a.memories[0];if(m&&meta)await action('editMemory',{id:m.id,expected:m.text,key:meta.key,kind:meta.kind,importance:meta.importance,emotion:meta.emotion,tags:meta.tags})}}refined.value=undefined;info.value='已保存选定结果，并进入同步队列。'})}
</script>
<template>
  <section class="mind">
    <div v-if="tab==='model'" class="llm">
      <label>服务商<select v-model="llm.provider" :disabled="busy||!native"><option value="codex">Codex CLI</option><option value="deepseek">DeepSeek API</option><option value="ollama">本机 Ollama</option></select></label>
      <template v-if="llm.provider==='deepseek'">
        <label>DeepSeek 模型<input v-model="llm.model" list="companion-deepseek-models" maxlength="100" placeholder="deepseek-chat" :disabled="busy||!native"/></label>
        <datalist id="companion-deepseek-models"><option v-for="model in llmModels" :key="model.model" :value="model.model">{{model.displayName}}</option></datalist>
        <label>API Key<input v-model="apiKeyInput" type="password" maxlength="400" autocomplete="off" :placeholder="llm.hasKey?'已保存，留空则沿用':'输入 API Key'" :disabled="busy||!native"/></label>
        <label>Base URL<input v-model="llm.baseUrl" maxlength="300" :disabled="busy||!native"/></label>
      </template>
      <template v-else-if="llm.provider==='ollama'">
        <label>本地模型<select v-model="llm.localModel" :disabled="busy||!native">
          <option value="penguin-auto">自动选择</option><option v-for="m in localChoices" :value="m" :key="m">{{m}}</option></select></label>
        <small>在「AI 工具 → 本地 AI」下载安装模型。选择本机推理不会关闭已配置的服务器同步。</small>
      </template>
      <label v-else>Codex 模型
        <select v-if="codexModels.length" v-model="codexModel" :disabled="busy||!native">
          <option value="">沿用 Codex CLI 当前模型</option>
          <option v-if="codexModel&&!codexModels.some(model=>model.model===codexModel)" :value="codexModel">{{codexModel}}</option>
          <option v-for="model in codexModels" :key="model.model" :value="model.model">{{model.displayName}}（{{model.model}}）</option>
        </select>
        <input v-else v-model="codexModel" maxlength="100" placeholder="留空则沿用 Codex CLI 当前模型" :disabled="busy||!native"/>
      </label>
      <small>聊天、记忆整理和主动搭话使用这里保存的模型。</small>
      <WebSettings v-if="native"/>
      <div class="buttons"><button :disabled="busy||!native" @click="saveLlm">保存模型设置</button><button v-if="llm.provider!=='ollama'" :disabled="busy||!native" @click="loadModels">读取可用模型</button></div>
      <label><input type="checkbox" :disabled="busy||!native||!view" :checked="worldBrain" @change="togglePlanning"/>启用小世界 AI 深度大脑（当前使用 {{llm.provider}}）</label>
      <small>默认开启，自动跟随当前模型来源（本地与云端一致，无固定时间冷却）。仅依据自身视野、已知地区、长期经历与听闻消息，提前预读并由 AI 逐一拍板每一步行动、建造、驯兽、添养家畜与远行；全屏打游戏等应用时自动暂停小世界以节省性能，模型不可用时自动回退本地规则。</small>
      <label><input type="checkbox" :disabled="!native" :checked="liveWeather" @change="toggleWeather"/>小世界跟随现实天气</label>
      <small>每半小时向 wttr.in 查询天气，城市由公网出口 IP 估算。代理可能影响定位。离线模式下暂停查询。</small>
      <label><input type="checkbox" :disabled="!native" :checked="worldMindSync" @change="toggleWorldMindSync"/>小世界经历同步到人格与记忆</label>
      <small>高光里程碑与定时日常摘要按现实时间节流写入记忆库，温和沉淀踏实与开心基线；聊天也会结合小世界近况自然回复。</small>
    </div>
    <div v-if="tab==='outreach'">
      <label><input type="checkbox" :checked="browsing" :disabled="busy||!native||savingBrowse" @change="run(()=>setBrowsing(!browsing))"/>按计划自己逛 B 站</label>
      <BiliLogin v-if="browsing&&native&&tab==='outreach'"/>
      <template v-if="view&&browsing">
        <label><input type="checkbox" :checked="cloudViewing" :disabled="busy||!native" @change="event=>run(()=>toggleCloud(event))"/>允许云端观影</label>
        <small>开启后按已保存的聊天模型发送标题、字幕或转写、前情与桌宠感想。Codex 还可接收关键帧，DeepSeek 仅接收文字。自动观影也会消耗模型额度。使用本机 Ollama 无需开启。</small>
        <p><small>{{schedule(view.document)}}</small></p>
        <button :disabled="watchPaused||watching||!native||savingBrowse||!bili.videos" @click="watchNow">{{watching?'观影处理中…':'立即观看一次'}}</button>
        <button @click="pauseWatch">{{watchPaused?'恢复观影':'暂停观影'}}</button>
        <small>每次点击重新刷新 B 站热门列表，按兴趣和发布时间挑选新片。手动观看不计入自动额度，可在时段外使用。逐段解码当前分 P，按画面变化提取关键帧。无字幕时尝试 Windows 本地中文听写，离线、内存不足或关闭心情时暂停。</small>
      </template>
      <p v-if="browsing&&runtime"><small>模型任务 · {{activeTask||'空闲'}}{{runtime.videoWaiting?' · 观影等待模型':''}}{{runtime.queued?' · 排队 '+runtime.queued+' 项':''}}</small></p>
      <p v-if="watching&&watchProgress"><strong>《{{currentTitle}}》 · {{watchProgress}}</strong></p>
      <p v-else-if="!watching&&pendingVideo"><strong>{{watchPaused?'手动暂停':pendingVideo.manual?'等待自动续看':'等待观影时段'}} · 《{{pendingVideo.title}}》</strong><small v-if="pendingVideo.progress">{{label(pendingVideo.progress)}}</small></p>
      <p v-if="browseNote"><small>{{browseNote}}</small></p>
      <p v-if="failedVideo?.clip"><small>最近播放失败 · {{date(failedVideo.at)}} · 《{{failedVideo.clip.title}}》 · {{failedVideo.note}}</small></p>
      <details v-if="diary">
        <summary>本机观影记录 · {{diary.queue.length}} 条候选 · {{diary.entries.length}} 条动态</summary>
        <small>保留最近 200 条动态。未开始的候选保留 7 天。最近 20 条动态各保留最多 60 段明细。</small>
        <p v-for="v in diary.queue" :key="v.id">候选 · {{v.title}}<small>{{date(v.at)}} · {{v.creator}} · {{v.id}}</small><small v-if="v.progress">待续看 · {{label(v.progress)}}</small></p>
        <p v-for="(e,i) in diary.entries" :key="i">
          <strong>{{e.status}} {{e.clip?.title}}</strong>
          <small>{{date(e.at)}} {{e.clip?.creator}} {{e.clip?.id}} · {{e.note}}</small>
          <small v-if="e.status==='已分析'&&!e.clip?.progress">旧版抽样，未核实全程</small>
          <small v-if="e.summary">内容 · {{e.summary}}</small>
          <small v-if="e.thought">感想 · {{e.thought}}</small>
          <small v-if="e.learned">收获 · {{e.learned}}</small>
          <small v-for="line in e.clip?.progress?.notes" :key="line">{{line}}</small>
        </p>
      </details>
      <details v-if="browsing">
        <summary>浏览与成长设置</summary>
        <label>自动开始（小时）<input type="number" min="0" max="23" v-model.number="hours.from" @change="saveSettings"/></label>
        <label>自动结束（小时）<input type="number" min="0" max="23" v-model.number="hours.to" @change="saveSettings"/></label>
        <small>独立于聊天免打扰，可跨午夜，起止相同为全天。自动刷列表至少间隔 30 分钟。</small>
        <label v-for="(bounds,key) in limits" :key="key">
          {{({perDay:'每天刷几次',topN:'每次挑几条',videos:'每天最多看几条画面',frames:'每段关键帧上限'})[key]}}
          <input type="number" :min="bounds[0]" :max="bounds[1]" v-model.number="bili[key]" @change="saveSettings"/>
        </label>
        <small>刷到只加入候选。看过后，类别、节奏与感受会随心情记录同步。纯文字模型需要字幕或本机听写。类别、倾向、修订状态及视频编号随心情记录同步。每天观看设为 0 只浏览列表。</small>
      </details>
      <details v-if="viewing.length">
        <summary>观影成长 · 近期 {{viewing.length}} 条</summary>
        <small>喜欢的类别更容易再选中。不感兴趣的内容不会增强性格。舒缓的画面影响踏实，轻快的画面影响开心。</small>
        <p v-for="row in viewing" :key="row.id"><small>{{date(row.at)}} · {{row.reason}}</small>{{view?localThought(view.document,row.reason):""}}</p>
      </details>
      <label><input type="checkbox" :checked="proactive" :disabled="busy||!native" @change="setProactive"/>空闲时主动找我聊聊</label>
      <small>冷却 {{brain?.config.cooldownMinutes??45}} 分钟，每天最多 {{brain?.config.dailyLimit??4}} 次。服务器离线时暂停自动搭话。</small>
      <p v-if="view?.history?.inboxWarning">{{view.history.inboxWarning}}</p>
      <p v-if="view?.history?.outreachError" class="error" role="alert">{{view.history.outreachError}}</p>
      <p role="status">{{view?.history?.outreachStatus||'等待下一轮检查'}}<br/><small>下一次随机机会：{{date(brain?.nextCheckAt??0)}} · 连续随机未命中 {{brain?.misses??0}} 次</small></p>
      <div class="buttons"><button :disabled="rehearsing||!native" @click="rehearse">{{rehearsing?'正在演练…':'演练一次（不发话）'}}</button><button :disabled="busy||!native" @click="outreach">{{manualPending?'已提交真发':'真发一次（跳过等待）'}}</button><button v-if="manualPending" @click="cancelOutreach">取消本轮真发</button></div>
      <p v-if="progress" role="status">{{progress}}</p>
      <small>演练不受后台整理影响。真发优先于下一批整理，允许 Codex 工作中发话，仍检查拖动、全屏、可见性和共享预约。未回应不会减频或暂停。</small>
      <label><input type="checkbox" :checked="allowWorkChat" :disabled="!native" @change="emit('workChat',($event.target as HTMLInputElement).checked)"/>Codex 工作时也允许自动搭话（仅本机）</label>
      <small>默认工作免打扰；开启后仍需满足空闲、安静时段、冷却和每日次数条件。</small>
      <p v-if="preview">演练结果：{{preview.reason}}<br/>起话动机：{{preview.motive}}<br/>候选记忆 {{preview.recall.memories.length}} 条</p>
      <details><summary>最近决策记录</summary><p v-for="(d,i) in [...(brain?.decisions??[])].reverse()" :key="i"><small>{{date(d.at)}}</small>{{d.reason}}<template v-if="d.nextAt"> · 抽到 {{d.roll.toFixed(1)}} / 命中线 {{d.chance.toFixed(1)}}%</template></p></details>
    </div>
    <div v-if="tab==='memory'">
      <label><input type="checkbox" :checked="enabled" :disabled="busy||!native" @change="setLearning"/>自动整理历史聊天</label>
      <small>有待整理记录时，累计 20 条或距上次整理满 30 分钟后分批处理。首次从最早待整理消息计时。采集范围见「同步与数据」。</small>
      <p v-if="view?.history" role="status">已收录 {{view.history.archived}} 条 · 已整理 {{view.history.processed}} 条 · 待整理 {{view.history.pending}} 条</p>
      <p v-if="view?.history?.learningError||view?.history?.scanError||view?.history?.fileErrors" class="error" role="alert">{{view?.history?.learningError||view?.history?.scanError||'部分对话文件暂不可读，后台会重试。'}}</p>
      <div class="buttons"><button :disabled="busy||!native||!enabled" @click="learn">立即整理下一批</button></div>
      <details>
        <summary>带入指定会话</summary>
        <div class="buttons"><button :disabled="busy||!native" @click="listSessions">读取历史会话</button></div>
        <select v-if="sessions.length" v-model="selectedSession" aria-label="选择历史会话"><option value="" disabled>请选择</option><option v-for="session in sessions" :key="session.id" :value="session.id">{{session.name}}</option></select>
        <div v-if="sessions.length" class="buttons"><button :disabled="busy||!selectedSession" @click="readSession">带入近期内容</button></div>
      </details>
      <details>
        <summary>手动添加记忆</summary>
        <textarea v-model="memoryInput" rows="2" maxlength="2000" aria-label="新记忆" placeholder="一个喜好、约定或共同经历"/>
        <button :disabled="busy||!native||!memoryInput.trim()" @click="addMemory">记下来</button>
      </details>
      <details>
        <summary>相处经历与习惯</summary>
        <details v-if="reflections.length">
          <summary>我为什么这样陪你</summary>
          <p v-for="row in reflections" :key="row.label">
            {{row.label}} · {{row.status}}
            <small v-if="row.previous">之前的反馈 · {{row.previous}}</small>
            <small>连续{{row.feedback}} {{row.count}} 次 · {{row.latest}}</small>
          </p>
        </details>
        <p v-if="habits.length">{{habits.join('，')}}</p>
        <p v-else>重复得到明确反馈后，企鹅会逐渐形成陪伴习惯。</p>
        <p v-for="event in experiences" :key="event.id"><small>{{event.important?'深刻记忆 · ':''}}{{event.detail?date(event.at):'只记得大意'}}</small>{{event.gist}}</p>
      </details>
      <p v-for="(item,index) in recalledExperiences" :key="index"><small>{{item.vague?'想起一点印象':'想起一段经历'}}</small>{{item.gist}}</p>
      <input v-model="query" placeholder="查找记忆或测试一句话会想起什么" aria-label="搜索记忆"/><div class="buttons"><button :disabled="busy||!native" @click="lookup">测试召回</button><select v-model="filter" aria-label="记忆分类"><option value="all">全部</option><option value="preference">喜好</option><option value="agreement">约定</option><option value="recent">近况</option><option value="world">小世界</option></select><select v-model="order" aria-label="记忆排序"><option value="new">新到旧</option><option value="old">旧到新</option></select></div>
      <details v-if="report"><summary>召回解释：选中 {{report.selected}} / {{report.total}} 条，{{report.chars}} 字</summary><p v-for="row in report.rows" :key="row.id"><b>{{row.selected?'✓':'—'}} {{row.reason}}</b><br/>{{row.text}}<small>相关性 {{Math.round(row.evidence*100)}}% · 鲜活度 {{Math.round(row.freshness*100)}}% · 重要度 {{Math.round(row.importance*100)}}%</small></p><small v-if="report.truncated">仅展示评分前80条。</small></details>
      <div class="memory-list"><button v-for="m in memories.slice(0,100)" :key="m.id" @click="selected=m.id"><small>{{date(m.at)}}</small>{{m.text.split('\n')[0]}}</button></div>
      <div v-if="selectedMemory" class="buttons">
        <button v-if="sourceId" :disabled="busy||!native" @click="findOriginal">查原文</button>
        <button :disabled="busy||!native" @click="forgetMemory(selectedMemory.id)">遗忘选中记忆</button>
      </div>
      <div v-if="originalMessages?.length" class="source"><p v-for="message in originalMessages" :key="message.id"><small>{{date(message.at)}}</small>{{message.text}}</p></div>
      <details v-if="selectedMemory" open><summary>编辑选中记忆</summary><p class="source">{{selectedMemory.text}}</p><label>分类<select v-model="edit.kind"><option value="preference">喜好</option><option value="agreement">约定</option><option value="recent">近况</option></select></label><label>事实键<input v-model="edit.key" maxlength="60"/></label><label>重要度<input v-model.number="edit.importance" type="number" min="0" max="1" step="0.1"/></label><label>情绪权重<input v-model.number="edit.emotion" type="number" min="0" max="1" step="0.1"/></label><label>检索词（顿号分隔）<input v-model="edit.tags"/></label><div class="buttons"><button :disabled="busy||!native" @click="editMemory()">保存属性</button><button :disabled="busy||!native||!brain?.memories[selectedMemory.id]?.versions.length" @click="editMemory(true)">撤销到上一版本</button></div><p v-for="(v,i) in brain?.memories[selectedMemory.id]?.versions??[]" :key="i"><small>旧版本 {{date(v.at)}}</small>{{v.text}}</p></details>
      <details><summary>旧文本档案导入 / 补充旧记忆检索词</summary><small>支持 Markdown、TXT、LOG、RST、ORG。文件夹向下最多两层；先预览，再确认保存。提炼使用当前模型，可能产生调用费用。</small><label>选择文本文件<input type="file" multiple accept=".md,.markdown,.txt,.text,.log,.rst,.org" :disabled="busy||!native" @change="files"/></label><label>选择文件夹<input type="file" multiple webkitdirectory :disabled="busy||!native" @change="files"/></label><div class="candidates"><label v-for="c in candidates" :key="c.id"><input v-model="c.checked" type="checkbox"/>{{c.name}}：{{c.text.slice(0,180)}}<input type="date" :value="dateOnly(c.at)" @change="setCandidateDate(c,($event.target as HTMLInputElement).value)"/></label></div><div class="buttons"><button :disabled="busy||!native" @click="refine()">提炼勾选资料（最多8段）</button><button :disabled="busy||!native" @click="refine(true)">试补旧记忆（最多8条）</button></div><div v-if="refined"><p v-for="a in refined.analyses" :key="a.sourceId">{{a.memories.map((m:any)=>m.text+'；键：'+m.key+'；词：'+m.tags.join('、')).join('\n')||'未提取可信事实，跳过'}}</p><button :disabled="busy" @click="applyRefined">确认保存以上结果</button><button @click="refined=undefined">取消</button></div></details>
    </div>
    <div v-if="tab==='mood'">
      <p>{{face.icon}} {{face.label}} {{Math.round(view?.document.pet.mood??70)}} · {{view?.document.pet.moodReason||'平稳陪伴'}}</p>
      <p><small>性格：{{personality}} · 七维基线由性格与记忆沉淀，聊天只在基线上波动</small></p>
      <p v-if="tendency"><small>当前倾向：{{(tendency as any).name}}（亲近 {{Math.round((tendency as any).warmth*100)}} · 压力 {{Math.round((tendency as any).stress*100)}}）</small></p>
      <div class="emotions"><label v-for="(label,key) in emotionLabels" :key="key">{{label}}<meter min="0" max="100" :value="brain?.emotions[key]??0"/>{{(brain?.emotions[key]??0).toFixed(1)}}</label></div>
      <details v-if="worldImprints.length">
        <summary>小世界印记 · 近期 {{worldImprints.length}} 条</summary>
        <small>舒缓经历温和增强踏实，轻快经历温和增强开心，波折带来轻微起伏；单项偏移有上限，不会覆盖你们的日常相处。</small>
        <p v-for="row in worldImprints" :key="row.id"><small>{{date(row.at)}}</small>{{row.reason}}</p>
      </details>
      <details><summary>心情时间线</summary><p v-for="event in [...(brain?.timeline??[])].reverse()" :key="event.id"><small>{{date(event.at)}} · {{event.source==='speak-up'?'主动找你':'你的消息'}} · 把握 {{event.confidence}}%</small>{{event.delta>0?'+':''}}{{event.delta}}：{{event.reason}}<small>{{Object.entries(event.dims).filter(([,v])=>v>=1).map(([k,v])=>emotionLabels[k]+' '+v.toFixed(1)).join(' · ')}}</small></p><small v-if="!brain?.timeline.length">旧版总分记录仍保留在备份；新增互动将在这里展示细分情绪。</small></details>
      <details><summary>它会听到什么</summary><p>当前方式：{{draft.injectMode==='off'?'不影响回复':draft.injectMode==='state'?'当前状态':'新事件只带入一次'}}</p><p v-if="brain?.event">最新判断：{{brain.event.reason}} · 把握 {{brain.event.confidence}}%<br/>{{brain.event.confidence<draft.confidence?'可信度不足，只留后台':(brain.event.id===brain.consumed||brain.consumedIds?.includes(brain.event.id))?'已经带入过':'等待下一轮带入'}}</p><p v-if="brain?.injection">实际带入（{{date(brain.injectedAt)}}）：{{brain.injection}}</p></details>
      <details>
        <summary>手动调整心情</summary>
        <label>原因<input v-model="moodReason" maxlength="400"/></label>
        <div class="buttons">
          <button :disabled="busy||!native" @click="changeMood(5)">开心了一点</button>
          <button :disabled="busy||!native" @click="changeMood(-5)">有点低落</button>
          <button :disabled="busy||!native" @click="run(async()=>{await action('resetMood');info='心情已重置，时间线已清空。'})">重置到平稳心情</button>
        </div>
      </details>
    </div>
    <details v-if="tab&&tab!=='model'" @input="dirty=true"><summary>调整{{tab==='outreach'?'搭话节奏':tab==='memory'?'记忆参数':'心情设置'}}</summary>
      <label v-for="n in numeric[tab]" :key="n.key">{{n.label}}<input v-model.number="draft[n.key]" type="number" :min="n.min" :max="n.max" :step="n.step??1"/></label>
      <template v-if="tab==='outreach'"><label><input v-model="draft.dryRun" type="checkbox"/>试运行：自动命中只记记录</label><label>起话动机<textarea v-model="draft.motive" maxlength="400"/></label><small>刚聊过时概率×0.15，隔很久后×1.5；未命中加成只作用于随机抽取。</small></template>
      <small v-if="tab==='memory'">每日新增配额只限制实时记忆。历史资料按批继续整理。</small>
      <template v-if="tab==='mood'">
        <label>你的称呼<input v-model="draft.userName" maxlength="40"/></label>
        <label>桌宠名字<input v-model="draft.petName" maxlength="40"/></label>
        <label>记忆中你的代称<input v-model="draft.pronoun" maxlength="40"/></label>
        <label><input v-model="draft.moodEnabled" type="checkbox"/>实时判断心情</label><label>心情如何影响回复<select v-model="draft.injectMode"><option value="off">不影响回复</option><option value="state">提供当前状态</option><option value="event">新感受只带入一次</option></select></label><label><input v-model="draft.romance" type="checkbox"/>允许甜蜜和吃醋倾向</label><label><input v-model="draft.animations" type="checkbox"/>心情变化联动动作</label><label><input v-model="draft.badge" type="checkbox"/>显示桌宠心情标记</label>
      </template>
    </details>
    <div v-if="dirty&&tab&&tab!=='model'" class="save"><span>设置有改动</span><button :disabled="busy||!native" @click="save">保存设置</button><button @click="dirty=false;draft={...mindConfig(),...brain?.config};original={...draft}">放弃</button></div>
    <p v-if="busy" role="status">正在处理…</p><p v-if="info" role="status">{{info}}</p><p v-if="error" class="error" role="alert">{{error}}</p>
  </section>
</template>
<style scoped>
.mind{line-height:1.7;font-size:12px}.buttons,.save{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}.mind button,.mind input,.mind select,.mind textarea{font:inherit;border:1px solid #658fa6;border-radius:7px;padding:7px;background:#092335;color:#edf8ff}.mind button{cursor:pointer}.mind button:disabled{opacity:.45;cursor:default}.mind label{display:block;margin:8px 0}.mind label>input:not([type=checkbox]),.mind select,.mind textarea{box-sizing:border-box;width:100%}.mind input[type=checkbox]{margin-right:7px}.mind small{display:block;font-size:10px;opacity:.8}.mind details{padding:8px 0;border-bottom:1px solid #7195a044}.mind summary{cursor:pointer;font-weight:600}.mind p{overflow-wrap:anywhere;white-space:pre-wrap}.memory-list,.candidates{max-height:220px;overflow:auto}.memory-list button{display:block;text-align:left;width:100%;margin:4px 0}.source{font-size:10px;user-select:text;max-height:180px;overflow:auto}.save{position:sticky;bottom:0;background:#1e5068;color:white;padding:8px;border-radius:8px;align-items:center}.emotions label{display:flex;gap:8px;align-items:center}.emotions meter{flex:1}.error{background:#7b412d;color:#fff0dc;padding:8px;border-radius:8px}.llm .buttons button:first-child{background:#59bfe4;color:#072c43;border-color:#59bfe4}.mind :is(input,button,select,textarea):focus-visible{outline:2px solid #79d6fa;outline-offset:2px}
</style>
