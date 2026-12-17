<script setup lang="ts">
import {ref,computed,nextTick,onMounted,onBeforeUnmount} from 'vue'
import {ArrowLeft,Plus,Usb,SquareTerminal,X,ExternalLink,PanelTopOpen} from '@lucide/vue'
import {listen,type UnlistenFn} from '@tauri-apps/api/event'
import FileTerminal from './FileTerminal.vue'
import {call,type Site} from '../lib/fileManager'

type Panel=InstanceType<typeof FileTerminal>
type Tab={id:string;kind:string}
const props=defineProps<{sites:Site[];passwordSites:string[];standalone:boolean}>()
const emit=defineEmits<{back:[];returned:[]}>()
const tabs=ref<Tab[]>([]),active=ref(''),error=ref('')
const panels=ref<Record<string,Panel>>({})
const current=computed(()=>panels.value[active.value])
const connecting=ref(false)
const stops:UnlistenFn[]=[]
let drag:{id:string;x:number;y:number}|undefined
const moving=ref('')
function select(id:string){
  active.value=id
  void nextTick(()=>{
    document.getElementById('terminal-'+id)?.scrollIntoView({block:'nearest',inline:'nearest'})
    current.value?.focusTerminal()
  })
}
async function add(kind:string,site?:Site,attach?:{key?:string}){
  if(!attach&&connecting.value)return
  if(!attach)connecting.value=true
  const id=crypto.randomUUID()
  try{
    tabs.value.push({id,kind})
    active.value=id
    await nextTick()
    const p=panels.value[id]
    await p.ready
    if(attach)await p.attach(attach.key)
    else await p.open(kind,site)
    if(active.value===id)select(id)
  }catch(e){
    error.value=String(e)
    if(attach&&!panels.value[id]?.key)remove(id)
  }
  finally{if(!attach)connecting.value=false}
}
function open(kind:string,site?:Site){
  const existing=tabs.value.find(t=>t.id===active.value&&panels.value[t.id]?.kind===kind)
    ||tabs.value.find(t=>panels.value[t.id]?.kind===kind)
  if(existing){select(existing.id);return}
  return add(kind,site)
}
function remove(id:string,moved=false){
  const i=tabs.value.findIndex(t=>t.id===id)
  if(i<0)return
  if(moved)panels.value[id]?.release()
  tabs.value.splice(i,1)
  if(active.value===id)select(tabs.value[Math.max(i-1,0)]?.id||'')
  if(!tabs.value.length&&!props.standalone)emit('back')
  if(!tabs.value.length&&props.standalone&&moved)void call('closeEmpty').catch(e=>error.value=String(e))
}
async function transfer(id:string,point?:[number,number]){
  const panel=panels.value[id]
  if(!panel?.key||panel.busy)return
  error.value=''
  const key=panel.key
  try{
    if(props.standalone){
      if(await call<boolean>('redock',{key,point}))return
      if(tabs.value.length===1){
        error.value='请拖到远程文件管理窗口，或点标签上的“移回主窗口”。'
        return
      }
    }
    await call('detach',{key})
  }catch(e){error.value=String(e)}
}
function down(e:PointerEvent,id:string){
  if(e.button!==0)return
  drag={id,x:e.clientX,y:e.clientY}
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function move(e:PointerEvent){
  if(!drag)return
  moving.value=panels.value[drag.id]?.key&&(Math.abs(e.clientY-drag.y)>35||e.clientY<0||e.clientX<0||e.clientX>=innerWidth)?drag.id:''
}
function up(e:PointerEvent){
  const id=drag?.id
  if(!id)return
  move(e)
  if(moving.value)void transfer(id,[Math.round(e.clientX*devicePixelRatio),Math.round(e.clientY*devicePixelRatio)])
  else select(id)
  moving.value='';drag=undefined
}
onMounted(async()=>{
  stops.push(await listen<string>('terminal-moved',({payload})=>{
    const tab=tabs.value.find(t=>panels.value[t.id]?.key===payload)
    if(tab)remove(tab.id,true)
  }))
  if(!props.standalone)stops.push(await listen<string>('terminal-return',({payload})=>{
    emit('returned')
    error.value=''
    void add('ssh',undefined,{key:payload})
  }))
})
onBeforeUnmount(()=>stops.forEach(stop=>stop()))
defineExpose({open,attach:()=>add('ssh',undefined,{}),connected:(kind:string)=>tabs.value.some(t=>panels.value[t.id]?.kind===kind&&panels.value[t.id]?.key)})
</script>
<template>
<section class="dock">
  <header class="bar">
    <button v-if="!standalone" @click="emit('back')"><ArrowLeft/>文件管理</button>
    <div class="strip" role="tablist">
      <div v-for="t in tabs" :key="t.id" :id="'terminal-'+t.id" class="item" :class="{active:active===t.id,moving:moving===t.id}">
        <button role="tab" :aria-selected="active===t.id" :title="panels[t.id]?.title" @keydown.enter="select(t.id)" @keydown.space.prevent="select(t.id)"
          @pointerdown="down($event,t.id)" @pointermove="move" @pointerup="up" @pointercancel="drag=undefined;moving=''">
          <component :is="(panels[t.id]?.kind||t.kind)==='ssh'?SquareTerminal:Usb"/>
          <span>{{panels[t.id]?.title||t.kind}}</span><i v-if="panels[t.id]?.key"/>
        </button>
        <button v-if="active===t.id&&panels[t.id]?.key" :disabled="panels[t.id]?.busy" :title="standalone?'移回主窗口':'移到独立窗口'" @click="transfer(t.id)">
          <template v-if="standalone"><PanelTopOpen/>移回主窗口</template><ExternalLink v-else/>
        </button>
        <button :disabled="panels[t.id]?.busy" title="关闭终端标签" @click="remove(t.id)"><X/></button>
      </div>
    </div>
    <button :disabled="connecting" aria-label="新建 SSH 标签" title="新建 SSH 标签" @click="add('ssh')"><Plus/>SSH</button>
    <button :disabled="connecting" aria-label="新建串口标签" title="新建串口标签" @click="add('serial')"><Plus/>串口</button>
  </header>
  <div v-if="error" class="warning">{{error}}<button @click="error=''"><X/></button></div>
  <FileTerminal v-for="t in tabs" :key="t.id" :ref="el=>{if(el)panels[t.id]=el as Panel;else delete panels[t.id]}"
    :sites="sites" :password-sites="passwordSites" v-show="t.id===active"/>
  <div v-if="!tabs.length" class="empty">暂无终端连接</div>
</section>
</template>
<style scoped>
.dock{display:flex;flex-direction:column;height:100vh;min-height:0;background:#fff}
.bar{padding:4px 8px 0;gap:4px;background:#f1f5f8;border-bottom:1px solid var(--line);user-select:none}
.strip,.item{display:flex;align-items:center}
.strip{flex:1;min-width:0;overflow-x:auto;scrollbar-width:thin;gap:2px}
.item{flex:none;border:1px solid transparent;border-bottom:3px solid transparent;border-radius:5px 5px 0 0}
.item.active{background:white;border-color:var(--line);border-bottom-color:var(--green)}
.item.moving{opacity:.5;outline:1px dashed var(--green)}
.item button{padding:4px;gap:6px}
.item button[role=tab]{padding-left:9px;touch-action:none;cursor:grab}
.item button[role=tab]:active{cursor:grabbing}
.item button span{max-width:180px;text-overflow:ellipsis;white-space:nowrap;overflow:hidden}
.item i{border-radius:50%;width:6px;height:6px;background:var(--green)}
.item button:not([role=tab]) svg{width:14px}
</style>
