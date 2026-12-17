<script setup lang="ts">
import {ref,reactive,onMounted,onBeforeUnmount,nextTick,computed} from 'vue'
import {terminalColors} from '../lib/terminalColors'
import {Terminal} from '@xterm/xterm'
import {FitAddon} from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import {Plug,Unplug,RefreshCw,Trash2,Usb,SquareTerminal,Palette,KeyRound} from '@lucide/vue'
import {listen,type UnlistenFn} from '@tauri-apps/api/event'
import {call,type Site} from '../lib/fileManager'
const props=defineProps<{sites:Site[];passwordSites:string[]}>()
let markReady!:()=>void
const ready=new Promise<void>(resolve=>{markReady=resolve})
const kind=ref('serial'),ports=ref<string[]>([]),busy=ref(false),key=ref(''),error=ref(''),pin=ref(''),password=ref('')
const host=ref<HTMLDivElement>()
const defaults={port:'',baud:115200,bits:8,stop:1,parity:'none',flow:'none'}
const serial=reactive({...defaults})
const blank=():Site=>({name:'',username:'',host:'',fingerprint:'',port:22})
const site=ref<Site>(blank())
const savePassword=ref(false),auto=ref(false)
const sshKey=(s:Site)=>'ssh.auto.'+JSON.stringify([s.name,s.host,s.port,s.username,s.fingerprint])
const portKey=(p:string)=>'serial.settings.'+p
const savedIndex=computed(()=>props.sites.findIndex(s=>s.name===site.value.name&&s.host===site.value.host&&s.port===site.value.port&&s.username===site.value.username))
function chooseSite(s?:Site){
  site.value=s?{...s}:blank()
  password.value=pin.value=''
  savePassword.value=false
  auto.value=!!s&&localStorage.getItem(sshKey(s))==='on'
}
function editSite(){
  site.value.fingerprint=''
  site.value.name=''
  auto.value=false
  password.value=''
}
function choosePort(port:string){
  Object.assign(serial,defaults,{port})
  auto.value=false
  try{
    const last=JSON.parse(localStorage.getItem(portKey(port))||'null')
    if(last&&last.port===port){
      for(const key of Object.keys(defaults))if(key in last)Object.assign(serial,{[key]:last[key]})
      auto.value=last.auto===true
    }
  }catch{localStorage.removeItem(portKey(port))}
}
function saveAuto(){
  if(kind.value==='serial'){
    if(serial.port)localStorage.setItem(portKey(serial.port),JSON.stringify({...serial,auto:auto.value}))
  }else if(site.value.fingerprint){
    if(auto.value)localStorage.setItem(sshKey(site.value),'on')
    else localStorage.removeItem(sshKey(site.value))
  }
}
function changeAuto(){
  if(!auto.value||key.value)saveAuto()
  focusTerminal()
}
const title=computed(()=>kind.value==='ssh'?(site.value.host?site.value.username+'@'+site.value.host:'SSH'):(serial.port||'串口'))
let queued:{key:string;bytes:number[]}[]|undefined
const ended=new Set<string>()
let incoming:string|undefined
function release(){key.value='';term.options.disableStdin=true}
async function attach(sessionKey?:string){
  if(error.value)throw Error(error.value)
  incoming=sessionKey
  busy.value=true;queued=[]
  try{
    const data=await call<{session:{key:string;site:Site|null;port:typeof serial|null};bytes:number[]}>('attach',{key:sessionKey})
    const s=data.session
    kind.value=s.port?'serial':'ssh'
    if(s.site)chooseSite(s.site)
    if(s.port){
      ports.value=[s.port.port]
      choosePort(s.port.port)
      Object.assign(serial,s.port)
    }
    term.options.convertEol=!!s.port
    key.value=s.key
    term.write(new Uint8Array(data.bytes))
    for(const chunk of queued as {key:string;bytes:number[]}[])if(chunk.key===s.key)term.write(new Uint8Array(chunk.bytes))
    queued=undefined
    await new Promise<void>(resolve=>term.write('',resolve))
    if(ended.has(s.key)||key.value!==s.key){release();error.value='连接已关闭。';return}
    term.options.disableStdin=false
  }finally{incoming=undefined;queued=undefined;ended.clear();busy.value=false}
  await nextTick(focusTerminal);resize()
}
const savedLogin=computed(()=>props.passwordSites.includes(site.value.name)&&props.sites.some(s=>
  s.name===site.value.name&&s.host===site.value.host&&s.port===site.value.port&&s.username===site.value.username&&s.fingerprint===site.value.fingerprint))
const highlighted=ref(localStorage.getItem('terminal.colors')!=='off')
let colors:ReturnType<typeof terminalColors>|undefined
function toggleColors(){
  highlighted.value=!highlighted.value
  localStorage.setItem('terminal.colors',highlighted.value?'on':'off')
  colors?.set(highlighted.value)
  focusTerminal()
}
const term=new Terminal({
  fontSize:15,fontFamily:'Consolas, "Microsoft YaHei UI", monospace',cursorBlink:true,
  scrollback:10000,disableStdin:true,scrollOnUserInput:true,allowProposedApi:true,
  theme:{background:'#1e1e1e',foreground:'#eeeeee',cursor:'#d8d8df',cursorAccent:'#1e1e1e',
    red:'#ff6262',green:'#77dd77',yellow:'#ffdc76',blue:'#79a9ff',cyan:'#56dfdf'}
})
const fit=new FitAddon()
const observer=new ResizeObserver(()=>{if(host.value?.clientWidth)fit.fit()})
const stops:UnlistenFn[]=[]
async function refresh(){
  try{
    ports.value=await call<string[]>('ports')
    if(!ports.value.includes(serial.port))choosePort(ports.value[0]||'')
    error.value=''
  }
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
  if(busy.value||key.value)return
  busy.value=true;error.value=''
  try{
    if(kind.value==='ssh'&&!pin.value){
      if(!site.value.name)site.value.name=site.value.username+'@'+site.value.host+':'+site.value.port
      if(auto.value&&password.value&&!savePassword.value)throw Error('使用密码自动连接时，请勾选记住密码。')
      const probe=await call<{known:boolean;fingerprint:string}>('probe',{site:site.value})
      pin.value=probe.fingerprint
      if(!probe.known&&probe.fingerprint!==site.value.fingerprint)return
    }
    const id=crypto.randomUUID()
    term.reset()
    term.options.convertEol=kind.value==='serial'
    key.value=id
    await call('terminal',{key:id,port:kind.value==='serial'?serial:null,site:kind.value==='ssh'?{...site.value,fingerprint:pin.value}:null,password:password.value,
      useSaved:kind.value==='ssh'&&savedLogin.value&&!password.value,
      savePassword:kind.value==='ssh'&&savePassword.value&&!!password.value})
    if(key.value!==id)return
    busy.value=false
    term.options.disableStdin=false
    if(kind.value==='ssh'){
      site.value.fingerprint=pin.value
      localStorage.setItem('ssh.last',site.value.name)
      savePassword.value=false
    }else localStorage.setItem('serial.last',serial.port)
    saveAuto()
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
  colors=terminalColors(term,highlighted.value)
  const encoder=new TextEncoder()
  term.onData(s=>send(encoder.encode(s)))
  term.onBinary(s=>send(Uint8Array.from(s,c=>c.charCodeAt(0))))
  term.onResize(resize)
  try{
    stops.push(await listen<{key:string;bytes:number[]}>('terminal-data',({payload:p})=>{
      if(queued){if(!incoming||incoming===p.key)queued.push(p);return}
      if(p.key!==key.value)return
      term.write(new Uint8Array(p.bytes))
    }))
    stops.push(await listen<{key:string;error?:string}>('terminal-end',({payload:p})=>{
      if(queued)ended.add(p.key)
      if(p.key===key.value){
        term.options.disableStdin=true
        key.value='';busy.value=false;password.value=pin.value='';error.value=p.error||''
        term.writeln('\r\n[连接已关闭]')
      }
    }))
    stops.push(await listen('files-hidden',()=>{pin.value='';password.value=''}))
  }catch(e){error.value=String(e)}
  finally{markReady()}
})
onBeforeUnmount(()=>{void stop();stops.forEach(f=>f());observer.disconnect();colors?.dispose();term.dispose()})
async function open(k:string,s?:Site){
  await nextTick()
  if(!key.value&&!busy.value){
    kind.value=k;pin.value=password.value=error.value=''
    if(k==='serial'){
      const last=localStorage.getItem('serial.last')
      await refresh()
      if(last&&ports.value.includes(last))choosePort(last)
      else if(last){auto.value=false;error.value='上次使用的串口当前不可用，请选择端口。'}
      if(auto.value&&serial.port===last)await start()
    }else{
      chooseSite(s||props.sites.find(v=>v.name===localStorage.getItem('ssh.last')))
      if(auto.value)await start()
    }
  }
  await nextTick(focusTerminal)
}
defineExpose({open,kind,key,title,ready,focusTerminal,attach,release,busy})
</script>
<template>
<section class="console">
  <header>
    <template v-if="key">
      <b class="session"><component :is="kind==='serial'?Usb:SquareTerminal"/>
        {{kind==='serial'?serial.port+' · '+serial.baud+' · '+serial.bits+serial.parity[0].toUpperCase()+serial.stop:site.username+'@'+site.host+' · '+site.port}}
      </b>
    </template>
    <template v-else>
      <button :class="{tint:kind==='serial'}" :disabled="busy" @click="open('serial')"><Usb/>串口</button>
      <button :class="{tint:kind==='ssh'}" :disabled="busy" @click="open('ssh')"><SquareTerminal/>SSH</button>
    </template>
    <span class="spacer"/>
    <label class="inline" title="打开该终端时自动连接"><input type="checkbox" v-model="auto" :disabled="busy||!!pin" @change="changeAuto">自动连接</label>
    <span>{{busy?'处理中':key?'已连接':'未连接'}}</span>
    <button :class="{tint:highlighted}" :aria-pressed="highlighted" title="自动彩色高亮" @click="toggleColors"><Palette/></button>
    <button title="清屏" @click="clearScreen"><Trash2/></button>
    <button v-if="key" :disabled="busy" class="danger" @click="stop"><Unplug/>断开</button>
  </header>
  <form v-if="!key" @submit.prevent="start">
    <fieldset :disabled="busy||!!key||!!pin">
      <template v-if="kind==='serial'">
        <select :value="serial.port" @change="choosePort(($event.target as HTMLSelectElement).value)" required aria-label="串口"><option v-if="!ports.length" value="">未检测到串口</option><option v-for="p in ports" :key="p">{{p}}</option></select>
        <button type="button" title="刷新串口" @click="refresh"><RefreshCw/></button>
        <input type="number" required min="50" max="4000000" title="波特率" list="baud" v-model.number="serial.baud">
        <datalist id="baud"><option v-for="b in [9600,19200,38400,57600,115200,230400,460800,921600,1500000,2000000]" :key="b">{{b}}</option></datalist>
        <select v-model.number="serial.bits" title="数据位"><option v-for="n in [8,7,6,5]" :key="n" :value="n">{{n}} 数据位</option></select>
        <select v-model="serial.parity" title="校验"><option value="none">无校验</option><option value="odd">奇校验</option><option value="even">偶校验</option></select>
        <select v-model.number="serial.stop" title="停止位"><option :value="1">1 停止位</option><option :value="2">2 停止位</option></select>
        <select v-model="serial.flow" title="流控"><option value="none">无流控</option><option value="hardware">RTS/CTS</option><option value="software">XON/XOFF</option></select>
      </template>
      <template v-else>
        <select v-if="props.sites.length" aria-label="SSH 站点" :value="savedIndex" @change="chooseSite(props.sites[Number(($event.target as HTMLSelectElement).value)])"><option :value="-1">新 SSH 站点</option><option v-for="(s,i) in props.sites" :value="i" :key="s.name">{{s.name}}</option></select>
        <input v-model.trim="site.host" placeholder="主机" required @input="editSite">
        <input v-model.number="site.port" type="number" min="1" max="65535" required title="端口" @input="editSite">
        <input v-model.trim="site.username" placeholder="用户名" required @input="editSite">
        <input v-model="password" type="password" autocomplete="off" :placeholder="savedLogin?'已保存密码，留空使用':'密码或留空用 Agent'">
        <label v-if="!savedLogin||password" class="inline"><input v-model="savePassword" type="checkbox"><KeyRound/>记住密码</label>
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
.console{display:flex;flex-direction:column;flex:1;min-height:0;background:white}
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
