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
async function send(){if(!text.value.trim())return;await run(async()=>{const prompt=text.value;const value:ChatView=await call('send',{text:prompt});emit('received',value);emit('reaction',prompt);const actual=localChoices.value.find(c=>c[0]===(value as ChatView & {localModel?:string}).localModel);if(actual&&selected.value==='penguin-auto')info.value='本轮使用 '+actual[1];text.value=''})}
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
    <div ref="history" class="history" aria-live="polite">
      <p v-if="!messages.length" class="empty">想聊什么都可以。也可以告诉我你的喜好，或我们的小约定。</p>
      <article v-for="m in messages.slice(-60)" :key="m.id" :class="m.role"><b>{{m.role==='user'?'你':petName}}</b><p>{{m.text}}</p><figure v-for="image in attachments(m.id)" :key="image.id" class="chat-image"><img v-if="!broken.includes(image.id)" :src="convertFileSrc(image.path)" :alt="image.caption||visualLabel(image.kind)" loading="lazy" @error="broken.push(image.id)"/><small v-else>这张图片已清理，可重新让企鹅画一张。</small><figcaption>{{image.kind==='mood_card'?new Date(image.at).toLocaleDateString('zh-CN')+' · ':''}}{{image.caption||visualLabel(image.kind)}}<small>心情 {{Math.round(image.mood)}} · {{image.reused?'收藏的表情':'企鹅画的'}}<span v-if="image.useReference"> · 已使用角色参考图</span></small></figcaption></figure></article>
    </div>
    <p v-if="visual?.job.state==='drawing'" class="info" role="status">企鹅正在画{{visualLabel(visual.job.kind??'sticker')}}…文字聊天可以继续。</p>
    <form @submit.prevent="send"><textarea v-model="text" aria-label="聊天内容" :placeholder="'和'+petName+'说句话…'" rows="3" maxlength="3000" :disabled="busy||!native" @keydown.ctrl.enter.prevent="send"/><div class="send"><small>Ctrl + Enter 发送</small><button class="primary" :disabled="busy||!native||!text.trim()">{{busy?'正在想…':'发送'}}</button></div></form>
    <p v-if="error" class="error" role="alert">{{error}}<small>已保存的消息会保留，输入内容仍可编辑。</small></p><p v-if="info" class="info" role="status">{{info}}</p>
  </section>
</template>
<style scoped>
.header-actions{display:flex;gap:6px;align-self:flex-start}.header-actions button:first-child{font-size:12px;padding:5px 9px}
.chat-image{margin:9px 0 0}.chat-image img{display:block;max-width:100%;max-height:240px;border-radius:11px;object-fit:contain;background:#edf6fb}.chat-image figcaption{margin-top:5px;font-size:11px;line-height:1.5;color:#40677e}

.bubble-chat{width:420px;max-height:calc(100vh - 20px);height:710px;display:flex;flex-direction:column;gap:10px;padding:18px;border:1px solid #b5d5e6;border-radius:20px;background:#f0f9fffa;box-shadow:0 8px 28px #0b304533;user-select:text;overflow:auto}header{display:flex;justify-content:space-between;align-items:center}header strong{font-size:17px}small{display:block;color:#53758a;font-size:11px;line-height:1.6}button{border:1px solid #b3cfde;border-radius:10px;background:#fff;color:#234b63;padding:7px 11px}header button{font-size:18px;padding:2px 9px}.mood{margin:0;padding:9px 11px;background:#e2f1fa;border-radius:12px;font-size:11px;line-height:1.6;overflow-wrap:anywhere}.history{min-height:120px;flex:1;overflow:auto;padding:2px 6px}.empty{color:#638298;line-height:1.8;padding:20px 10px}article{max-width:92%;border-radius:13px;padding:10px 12px;margin-bottom:10px;background:#fff;border:1px solid #d7e6ef}article.user{margin-left:auto;background:#dceffb}article b{font-size:10px;color:#4a7891}article p{white-space:pre-wrap;overflow-wrap:anywhere;margin:4px 0 0;line-height:1.7}textarea,select{font:inherit;width:100%;border:1px solid #b3cfde;background:#fff;border-radius:11px;padding:10px;resize:vertical;color:#173c56}textarea{min-height:64px;max-height:140px}.send{display:flex;justify-content:space-between;align-items:center;margin-top:6px}.primary{background:#237da4;color:#fff;border-color:#237da4}button:disabled{opacity:.5;cursor:default}.error,.info{margin:0;padding:8px 10px;border-radius:10px;line-height:1.6;overflow-wrap:anywhere}.error{background:#fff0e5;color:#8d4a28}.info{background:#e2f4ef;color:#286650}
</style>
