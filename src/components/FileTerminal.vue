<script setup lang="ts">
import {ref,reactive,onMounted,onBeforeUnmount,nextTick} from 'vue'
import {Terminal} from '@xterm/xterm'
import {FitAddon} from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import {Plug,Unplug,RefreshCw,Trash2,Usb,SquareTerminal,ArrowLeft} from '@lucide/vue'
import {listen,type UnlistenFn} from '@tauri-apps/api/event'
import {call,type Site} from '../lib/fileManager'
const emit=defineEmits<{back:[]}>()
const props=defineProps<{sites:Site[]}>()
const kind=ref('serial'),ports=ref<string[]>([]),busy=ref(false),key=ref(''),error=ref(''),pin=ref(''),password=ref('')
const host=ref<HTMLDivElement>()
const serial=reactive({port:'',baud:115200,bits:8,stop:1,parity:'none',flow:'none'})
const site=ref<Site>({name:'SSH',username:'',host:'',fingerprint:'',port:22})
const term=new Terminal({
  fontSize:15,fontFamily:'Consolas, "Microsoft YaHei UI", monospace',cursorBlink:true,
  scrollback:10000,disableStdin:true,scrollOnUserInput:true,
  theme:{background:'#1e1e1e',foreground:'#eeeeee',cursor:'#d8d8df',cursorAccent:'#1e1e1e',
    red:'#ff6262',green:'#77dd77',yellow:'#ffdc76',blue:'#79a9ff',cyan:'#56dfdf'}
})
const fit=new FitAddon()
const observer=new ResizeObserver(()=>{if(host.value?.clientWidth)fit.fit()})
const stops:UnlistenFn[]=[]
async function refresh(){
  try{ports.value=await call<string[]>('ports');if(!ports.value.includes(serial.port))serial.port=ports.value[0]||'';error.value=''}
  catch(e){error.value=String(e)}
}
function resize(){
  if(key.value&&!busy.value&&kind.value==='ssh')
    void call('resize',{key:key.value,cols:term.cols,rows:term.rows}).catch(e=>error.value=String(e))
}
function focusTerminal(){
  if(!host.value?.clientWidth)return
  fit.fit()
  if(key.value)term.focus()
}
function clearScreen(){term.clear();focusTerminal()}
async function start(){
  busy.value=true;error.value=''
  try{
    if(kind.value==='ssh'&&!pin.value){
      const probe=await call<{known:boolean;fingerprint:string}>('probe',{site:site.value})
      pin.value=probe.fingerprint
      if(!probe.known&&probe.fingerprint!==site.value.fingerprint)return
    }
    const id=crypto.randomUUID()
    term.reset()
    term.options.convertEol=kind.value==='serial'
    key.value=id
    await call('terminal',{key:id,port:kind.value==='serial'?serial:null,site:kind.value==='ssh'?{...site.value,fingerprint:pin.value}:null,password:password.value})
    if(key.value!==id)return
    busy.value=false
    term.options.disableStdin=false
    await nextTick()
    focusTerminal()
    resize()
  }catch(e){error.value=String(e);key.value='';term.options.disableStdin=true}
  finally{busy.value=false;if(key.value||error.value){pin.value='';password.value=''}}
}
async function stop(){
  const k=key.value
  if(k)try{busy.value=true;term.options.disableStdin=true;await call('stop',{key:k})}
  catch(e){busy.value=false;term.options.disableStdin=false;error.value=String(e)}
}
let sending=Promise.resolve()
function send(bytes:Uint8Array){
  if(!key.value||busy.value)return
  const id=key.value
  sending=sending.then(async()=>{
    for(let i=0;i<bytes.length&&key.value===id&&!busy.value;i+=8192){
      const chunk=Array.from(bytes.slice(i,i+8192))
      await call('send',{key:id,bytes:chunk})
    }
  }).catch(e=>{if(key.value===id)error.value=String(e)})
}
onMounted(async()=>{
  term.loadAddon(fit);term.open(host.value!);observer.observe(host.value!)
  const encoder=new TextEncoder()
  term.onData(s=>send(encoder.encode(s)))
  term.onBinary(s=>send(Uint8Array.from(s,c=>c.charCodeAt(0))))
  term.onResize(resize)
  try{
    stops.push(await listen<{key:string;bytes:number[]}>('terminal-data',({payload:p})=>{
      if(p.key!==key.value)return
      term.write(new Uint8Array(p.bytes))
    }))
    stops.push(await listen<{key:string;error?:string}>('terminal-end',({payload:p})=>{
      if(p.key===key.value){
        term.options.disableStdin=true
        key.value='';busy.value=false;password.value=pin.value='';error.value=p.error||''
        term.writeln('\r\n[连接已关闭]')
      }
    }))
    stops.push(await listen('files-hidden',()=>{pin.value='';password.value=''}))
    await refresh()
  }catch(e){error.value=String(e)}
})
onBeforeUnmount(()=>{void stop();stops.forEach(f=>f());observer.disconnect();term.dispose()})
function open(k:string,s?:Site){
  if(!key.value&&!busy.value){kind.value=k;pin.value=password.value=error.value='';if(s)site.value={...s};if(k==='serial')void refresh()}
  void nextTick(focusTerminal)
}
defineExpose({open,kind,key})
</script>
<template>
<section class="console">
  <header><button :disabled="busy" @click="password='';pin='';emit('back')"><ArrowLeft/>文件管理</button>
    <template v-if="key">
      <b class="session"><component :is="kind==='serial'?Usb:SquareTerminal"/>
        {{kind==='serial'?serial.port+' · '+serial.baud+' · '+serial.bits+serial.parity[0].toUpperCase()+serial.stop:site.username+'@'+site.host+' · '+site.port}}
      </b>
    </template>
    <template v-else>
      <button :class="{tint:kind==='serial'}" :disabled="busy" @click="open('serial')"><Usb/>串口</button>
      <button :class="{tint:kind==='ssh'}" :disabled="busy" @click="open('ssh')"><SquareTerminal/>SSH</button>
    </template>
    <span class="spacer"/><span>{{busy?'处理中':key?'已连接':'未连接'}}</span><button title="清屏" @click="clearScreen"><Trash2/></button>
    <button v-if="key" :disabled="busy" class="danger" @click="stop"><Unplug/>断开</button>
  </header>
  <form v-if="!key" @submit.prevent="start">
    <fieldset :disabled="busy||!!key||!!pin">
      <template v-if="kind==='serial'">
        <select v-model="serial.port" required aria-label="串口"><option v-if="!ports.length" value="">未检测到串口</option><option v-for="p in ports" :key="p">{{p}}</option></select>
        <button type="button" title="刷新串口" @click="refresh"><RefreshCw/></button>
        <input type="number" required min="50" max="4000000" title="波特率" list="baud" v-model.number="serial.baud">
        <datalist id="baud"><option v-for="b in [9600,19200,38400,57600,115200,230400,460800,921600,1500000,2000000]" :key="b">{{b}}</option></datalist>
        <select v-model.number="serial.bits" title="数据位"><option v-for="n in [8,7,6,5]" :key="n" :value="n">{{n}} 数据位</option></select>
        <select v-model="serial.parity" title="校验"><option value="none">无校验</option><option value="odd">奇校验</option><option value="even">偶校验</option></select>
        <select v-model.number="serial.stop" title="停止位"><option :value="1">1 停止位</option><option :value="2">2 停止位</option></select>
        <select v-model="serial.flow" title="流控"><option value="none">无流控</option><option value="hardware">RTS/CTS</option><option value="software">XON/XOFF</option></select>
      </template>
      <template v-else>
        <select v-if="props.sites.length" aria-label="SSH 站点" @change="site={...props.sites[Number(($event.target as HTMLSelectElement).value)]};password=''"><option disabled selected>选择站点</option><option v-for="(s,i) in props.sites" :value="i" :key="s.name">{{s.name}}</option></select>
        <input v-model.trim="site.host" placeholder="主机" required @input="site.fingerprint=''">
        <input v-model.number="site.port" type="number" min="1" max="65535" required title="端口" @input="site.fingerprint=''">
        <input v-model.trim="site.username" placeholder="用户名" required>
        <input v-model="password" type="password" autocomplete="off" placeholder="密码或留空用 Agent">
      </template>
    </fieldset>
    <button :disabled="busy||kind==='serial'&&!serial.port" class="primary"><Plug/>{{busy?'处理中':pin?'确认指纹并连接':'连接'}}</button>
  </form>
  <div v-if="pin&&!busy" class="warning"><code>{{site.host}} · {{pin}}</code><button @click="pin='';password=''">取消</button></div>
  <div v-if="error" class="warning">{{error}}</div>
  <div ref="host" class="screen" @mousedown.self="focusTerminal"/>
</section>
</template>
<style scoped>
.console{display:flex;flex-direction:column;height:100vh;background:white}
.console header,.console form,fieldset{display:flex;align-items:center;gap:8px;padding:9px 14px;border:0;flex-wrap:wrap}
.console header{border-bottom:1px solid var(--line);padding:4px 10px}
.session{display:flex;align-items:center;gap:8px;border-left:1px solid var(--line);padding-left:15px;overflow-wrap:anywhere;color:var(--green)}
.console .danger{color:#ac3737}
.console fieldset{padding:0;flex:1;min-width:0;gap:5px}
.console select,.console input[type=number]{width:auto;max-width:145px}
.console input[type=number]{width:113px}
.console input:not([type]),.console input[type=password]{flex:1;min-width:100px}
.screen{flex:1;background:#1e1e1e;padding:6px 0 5px 7px;min-height:0;user-select:text;overflow:hidden;cursor:text}
</style>
