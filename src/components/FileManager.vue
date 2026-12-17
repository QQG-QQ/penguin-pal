<script setup lang="ts">
import {SquareTerminal,Usb,RotateCcw,FolderSync as SyncIcon,Columns2,FolderTree,List,KeyRound} from '@lucide/vue'
import RemoteTree from './RemoteTree.vue'
import TerminalDock from './TerminalDock.vue'
import FileWorkspace from './FileWorkspace.vue'
import {computed,reactive,ref,onMounted,onBeforeUnmount,watch} from 'vue'
import {listen,type UnlistenFn} from '@tauri-apps/api/event'
import {getCurrentWebview} from '@tauri-apps/api/webview'
import {Plus,X,Server,ArrowRight,ArrowLeft,Trash2,ChevronDown,ChevronUp,ArrowLeftRight,FolderSync,ShieldCheck,Plug,Save,LoaderCircle,Check,File,HardDrive} from '@lucide/vue'
import FilePane from './FilePane.vue'
import {call,browse,child,newPane,useTransfers,size,basename,type Site,type Entry,type Tab,type Pane} from '../lib/fileManager'
import './files.css'

const local=reactive(newPane('')),tabs=reactive<Tab[]>([])
const label=getCurrentWebview().label
const standalone=label.startsWith('terminal-')
const sites=ref<Site[]>([]),current=ref(''),error=ref(''),busy=ref(false),expanded=ref(true)
const tab=computed(()=>tabs.find(t=>t.id===current.value))
const views=[{id:'dual',title:'本地与远程双栏',icon:Columns2},{id:'tree',title:'远程目录树',icon:FolderTree},{id:'single',title:'仅远程列表',icon:List}]
const layout=ref(views.find(v=>v.id===localStorage.getItem('files.layout'))?.id||'dual')
watch(layout,v=>localStorage.setItem('files.layout',v))
const single=computed(()=>layout.value!=='dual')
const passwordSites=ref<string[]>([]),savePassword=ref(false)
const terminal=ref<InstanceType<typeof TerminalDock>>(), viewing=ref(false)
const workspace=ref<InstanceType<typeof FileWorkspace>>()
type ExternalCopy={key:string;local:string;writable:boolean}
type OpenCopy=ExternalCopy&{id:string;site:string;path:string;name:string}
const copies=ref<OpenCopy[]>([]),copyKey=ref(''),opening=ref('')
const copy=computed(()=>copies.value.find(c=>c.key===copyKey.value))
const protocol=ref('sftp')
const storage=reactive({endpoint:'',bucket:'',region:'us-east-1',user:'',password:''})
function showTerminal(k:string){
  viewing.value=true
  password.value=storage.password=''
  terminal.value?.open(k,tab.value?.remote.protocol?undefined:tab.value?.site)
}
const {progress,enqueue,cancel,clear,jobs,pending,active}=useTransfers(local,tabs)
const blank=():Site=>({name:'',host:'',port:22,username:'',fingerprint:''})
const site=ref<Site>(blank()),remember=ref(true),password=ref(''),fingerprint=ref('')
const saved=computed(()=>sites.value.find(s=>s.name===site.value.name))
const hasPassword=computed(()=>!!saved.value&&passwordSites.value.includes(saved.value.name)&&
  saved.value.host===site.value.host&&saved.value.port===site.value.port&&saved.value.username===site.value.username)
const prompt=ref<{title:string;detail:string;field?:string;value:string;danger?:boolean;run:(value:string)=>Promise<void>}>()
const stops:UnlistenFn[]=[]
async function run(fn:()=>Promise<void>){
  if(busy.value)return
  busy.value=true;error.value=''
  try{await fn()}catch(e){error.value=String(e)}finally{busy.value=false}
}
function newSite(v?:Site){
  if(busy.value)return
  protocol.value='sftp';storage.password=''
  savePassword.value=false
  site.value={...(v||blank())};password.value='';fingerprint.value='';current.value='';error.value=''
}
function select(id:string){
  if(busy.value)return
  storage.password=password.value='';fingerprint.value='';current.value=id;error.value=''
}
async function connect(){
  if(protocol.value!=='sftp'){
    try{
      const {id,listing}=await call<{id:string;listing:Pick<Pane,'entries'|'path'>}>('storage',{config:{...storage,kind:protocol.value}})
      const name=site.value.name||new URL(storage.endpoint).hostname
      tabs.push({id,site:{...blank(),name},remote:{...newPane('/',id),...listing,protocol:protocol.value}})
      current.value=id
    }finally{storage.password=''}
    return
  }
  const data={...site.value}
  data.name=data.name.trim()||data.username+'@'+data.host
  const prev=sites.value.find(s=>s.name===data.name)
  if(prev&&(prev.host!==data.host||prev.port!==data.port||prev.username!==data.username)){
    throw Error('同名站点使用其他连接信息，请更换站点名称。')
  }
  data.fingerprint=prev?.fingerprint||''
  if(!fingerprint.value){
    const probe=await call<{fingerprint:string;known:boolean}>('probe',{site:data})
    fingerprint.value=probe.fingerprint
    if(!probe.known&&data.fingerprint!==probe.fingerprint)return
  }
  data.fingerprint=fingerprint.value
  try{
    const result=await call<{id:string;home:string;sites:Site[];passwordSites:string[]}>('connect',{
      site:data,password:password.value,remember:remember.value,useSaved:hasPassword.value&&!password.value,
      savePassword:!!password.value&&remember.value&&savePassword.value})
    sites.value=result.sites
    passwordSites.value=result.passwordSites||[]
    tabs.push({id:result.id,site:data,remote:newPane(result.home,result.id)})
    current.value=result.id
    site.value=blank();savePassword.value=false
    void browse(tab.value!.remote)
  }finally{password.value='';fingerprint.value=''}
}
function forget(onlyPassword=false){
  const item=saved.value
  if(!item)return
  prompt.value={title:onlyPassword?'清除已保存的密码':'移除站点及其密码',detail:item.name+' · '+item.username+'@'+item.host,value:'',danger:true,run:async()=>{
    if(onlyPassword)await call('forgetPassword',{site:item})
    else{sites.value=await call('forget',{site:item});site.value=blank()}
    passwordSites.value=passwordSites.value.filter(n=>n!==item.name)
    password.value='';savePassword.value=false
  }}
}
async function disconnect(id:string){
  if(pending(id))throw Error('该站点仍有传输任务，请等待完成或先取消。')
  if(copies.value.some(c=>c.id===id&&c.writable))throw Error('该站点还有打开的副本，请先回传或结束编辑。')
  await call('disconnect',{id})
  const index=tabs.findIndex(t=>t.id===id)
  if(index>=0)tabs.splice(index,1)
  if(current.value===id)current.value=tabs[tabs.length-1]?.id||''
}
async function accept(){
  const p=prompt.value
  if(!p)return
  prompt.value=undefined
  await p.run(p.value)
}
async function pick(){
  const p=await call<string|null>('pick')
  if(p)await browse(local,p)
}
async function openFile(p:Pane,name:string,textOnly:boolean){
  const {id,path}=p
  const t=tabs.find(t=>t.id===id)
  opening.value=name
  try{
    const data=await call<{body:string;revision:string}|ExternalCopy|null>(textOnly?'read':'open',{id,path,name})
    if(!data)return
    if('body' in data)workspace.value?.edit({id:id||'',path,name,...data},!!p.protocol)
    else if(t){
      copies.value.push({...data,id:t.id,site:t.site.name,path,name})
      copyKey.value=data.key
    }
  }finally{opening.value=''}
}
function finishCopy(c:OpenCopy,upload:boolean){
  const finish=async()=>{
    await call('finishCopy',{key:c.key,upload})
    copies.value=copies.value.filter(v=>v.key!==c.key)
    copyKey.value=copies.value[copies.value.length-1]?.key||''
    const pane=tabs.find(t=>t.id===c.id)?.remote
    if(upload&&pane?.path===c.path)await browse(pane)
  }
  if(!upload){void run(finish);return}
  prompt.value={title:'确认回传并覆盖远程文件',value:'',run:finish,
    detail:c.site+' · '+c.path.replace(/\/$/,'')+'/'+c.name+'。请先在外部应用中保存并关闭文件。远端内容已变化时将停止回传。'}
}
function edit(p:Pane,action:string){
  if(busy.value||prompt.value||workspace.value?.busy)return
  const item=p.entries.find(e=>e.name===p.selected[0])
  if(action==='open'||action==='edit'){
    if(item?.kind==='file')void run(()=>openFile(p,item.name,action==='edit'))
    return
  }
  const name=action==='mkdir'?'':item?.name||''
  const field=action==='delete'?undefined:action==='chmod'?'权限（八进制）':'名称'
  const title=({mkdir:'新建目录',delete:'永久删除',rename:'重命名',chmod:'修改权限'} as Record<string,string>)[action]
  const path=p.path
  prompt.value={title,detail:(p.id?tab.value!.site.name:'本地电脑')+' · '+(name?child(p,name):path),field,
    value:action==='chmod'?item?.mode||'644':name,danger:action==='delete',run:async value=>{
      await call('change',{id:p.id,path,action,name,value,confirmed:true})
      await browse(p)
    }}
}
async function chooseTransfer(upload:boolean,folder=false){
  if(!single.value){transfer(upload);return}
  const t=tab.value
  if(!t||busy.value)return
  let paths:string[]|undefined,dir:string|undefined
  await run(async()=>{
    if(upload)paths=folder?[await call<string>('pick')].filter(Boolean):await call<string[]>('pickFiles')
    else dir=await call<string>('pick')
  })
  if(t===tab.value&&(upload?paths?.length:dir))transfer(upload,paths,dir)
}
function transfer(upload:boolean,external?:string[],dir?:string){
  const t=tab.value
  if(!t||prompt.value||busy.value)return
  const from=upload?local:t.remote,to=upload?t.remote:local
  const paths=external||from.selected.map(n=>child(from,n))
  if(!paths.length)return
  if(!dir&&(to.loading||!to.path||to.error)){
    error.value='目标目录不可用，请先打开有效目录。'
    return
  }
  const destination=dir||to.path
  prompt.value={title:(upload?'上传到 ':'下载到 ')+(upload?t.site.name:'本地电脑'),
    detail:(paths.length>1?paths.length+' 项':basename(paths[0]))+' → '+destination,value:'',run:async()=>{
      enqueue(t,paths,upload,destination)
      expanded.value=true
    }}
}
const drag=ref<{x:number;y:number;from:Pane;row:Entry}>(),hover=ref('')
function start(e:PointerEvent,pane:Pane,row:Entry){
  if(e.button===0&&tab.value&&['dir','file'].includes(row.kind))drag.value={x:e.clientX,y:e.clientY,from:pane,row}
}
function side(x:number,y:number){return document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-side]')?.dataset.side||''}
function move(e:PointerEvent){
  const d=drag.value
  if(!d||!(e.buttons&1)){drag.value=undefined;return}
  if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return
  hover.value=side(e.clientX,e.clientY)
  if(hover.value!==(d.from.id?'local':'remote'))hover.value=''
}
function release(e:PointerEvent){
  const d=drag.value
  if(d&&hover.value&&side(e.clientX,e.clientY)===hover.value){
    if(!d.from.selected.includes(d.row.name))d.from.selected=[d.row.name]
    transfer(!d.from.id)
  }
  drag.value=undefined;hover.value=''
}
function escape(){
  drag.value=undefined;hover.value=''
  if(!busy.value){prompt.value=undefined;fingerprint.value='';password.value=storage.password=''}
}
onMounted(()=>{
  window.addEventListener('pointerup',release)
  window.addEventListener('pointermove',move)
  void run(async()=>{
    stops.push(await listen('files-hidden',()=>{
      storage.password=''
      password.value=''
      fingerprint.value=''
      prompt.value=undefined
    }))
    async function reloadSites(){
      const init=await call<{sites:Site[];home:string;passwordSites:string[]}>('init')
      passwordSites.value=init.passwordSites||[]
      sites.value=init.sites
      local.home=init.home
    }
    stops.push(await listen('file-sites-changed',()=>{void reloadSites().catch(e=>error.value=String(e))}))
    await reloadSites()
    if(standalone){
      await terminal.value?.attach()
      return
    }
    void browse(local,local.home)
    stops.push(await listen<{job:string;done:number;total:number}>('files-progress',e=>progress(e.payload)))
    stops.push(await getCurrentWebview().onDragDropEvent(({payload:p})=>{
      if(p.type==='leave'){hover.value='';return}
      const target=side(p.position.x/devicePixelRatio,p.position.y/devicePixelRatio)
      hover.value=tab.value&&target==='remote'?'remote':''
      if(p.type==='drop'){
        if(hover.value)transfer(true,p.paths)
        hover.value=''
      }
    }))
  })
})
onBeforeUnmount(()=>{
  stops.forEach(fn=>fn())
  window.removeEventListener('pointerup',release)
  window.removeEventListener('pointermove',move)
})
</script>
<template>
  <div v-if="standalone&&error" class="warning">{{error}}</div>
  <TerminalDock ref="terminal" :sites="sites" :password-sites="passwordSites" :standalone="standalone" v-show="viewing||standalone" @back="viewing=false" @returned="viewing=true"/>
  <main v-if="!standalone" v-show="!viewing" @keydown.esc="escape" @pointercancel="escape">
    <FileWorkspace ref="workspace" :tabs="tabs" :local="local" :pending="pending"/>
    <header class="top">
      <div class="brand"><FolderSync/>远程文件管理</div>
      <div class="tabs">
        <div v-for="t in tabs" :key="t.id" class="tab" :class="{current:t.id===current}">
          <button :title="t.site.username+'@'+t.site.host" @click="select(t.id)"><Server/><span>{{t.site.name}}</span></button>
          <button :disabled="busy||pending(t.id)||workspace?.busy" title="断开连接" @click="run(()=>disconnect(t.id))"><X/></button>
        </div>
      </div>
      <div class="layouts" role="group" aria-label="文件布局">
        <button v-for="v in views" :key="v.id" :title="v.title" :aria-label="v.title" :aria-pressed="layout===v.id" @click="layout=v.id"><component :is="v.icon"/></button>
      </div>
      <button v-if="tab&&!tab.remote.protocol" :disabled="busy||pending()||workspace?.busy||local.loading||tab.remote.loading||!!local.error||!!tab.remote.error" @click="workspace?.compare(tab)"><SyncIcon/>同步</button>
      <button :disabled="busy" :class="{tint:terminal?.connected('ssh')}" @click="showTerminal('ssh')"><SquareTerminal/>SSH</button>
      <button :disabled="busy" :class="{tint:terminal?.connected('serial')}" @click="showTerminal('serial')"><Usb/>串口</button>
      <button class="primary" :disabled="busy" @click="newSite()"><Plus/>新建连接</button>
    </header>
    <div v-if="error" class="warning" role="alert">{{error}}<button title="关闭提示" @click="error=''"><X/></button></div>
    <div v-if="opening" class="copy-bar" role="status"><LoaderCircle class="spin"/>正在打开 {{opening}}</div>
    <div v-else-if="copy" class="copy-bar">
      <select v-if="copies.length>1" aria-label="打开的副本" v-model="copyKey" :disabled="busy">
        <option v-for="(c,i) in copies" :key="c.key" :value="c.key">{{i+1}} · {{c.site}} · {{c.name}}</option>
      </select>
      <b v-else>{{copy.site}} · {{copy.name}}</b>
      <span :title="copy.local">本地副本 · {{copy.local}}</span>
      <button v-if="copy.writable" class="tint" :disabled="busy||pending()" @click="finishCopy(copy,true)"><Save/>回传修改</button>
      <small v-else>仅打开副本</small>
      <button :disabled="busy" title="不回传，已修改的副本保留在临时目录" @click="finishCopy(copy,false)">结束<X/></button>
    </div>
    <div class="panes" :class="single&&(!tab||layout==='single')?'single':layout">
      <FilePane v-if="!single" :pane="local" :connected="!!tab" :locked="pending()" :class="{drop:hover==='local'}" @pick="run(pick)" @change="edit(local,$event)" @transfer="transfer(true)" @start="(e,r)=>start(e,local,r)"/>
      <RemoteTree v-if="tab&&layout==='tree'" :key="'tree-'+tab.id" :pane="tab.remote"/>
      <FilePane v-if="tab" :key="tab.id" :pane="tab.remote" connected :single="single" :locked="pending(tab.id)" :class="{drop:hover==='remote'}" @change="edit(tab.remote,$event)" @transfer="chooseTransfer(false)" @upload="chooseTransfer(true,$event)" @start="(e,r)=>tab&&start(e,tab.remote,r)"/>
      <section v-else class="pane login">
        <header><Server/><select aria-label="文件协议" :disabled="busy||!!fingerprint" v-model="protocol" @change="password=storage.password='';site=blank();storage.endpoint=''"><option v-for="p in ['sftp','ftp','ftps','webdav','s3']" :key="p" :value="p">{{p.toUpperCase()}}</option></select><span class="spacer"/>
          <select v-if="protocol==='sftp'" aria-label="已保存的站点" :disabled="busy||!!fingerprint" :value="saved?.name||''" @change="newSite(sites.find(s=>s.name===($event.target as HTMLSelectElement).value))">
            <option value="">新站点</option><option v-for="s in sites" :key="s.name">{{s.name}}</option>
          </select>
          <button v-if="protocol==='sftp'" title="移除站点" :disabled="!saved||busy||!!fingerprint" @click="forget()"><Trash2/></button>
        </header>
        <form class="connection" @submit.prevent="run(connect)">
          <fieldset :disabled="busy||!!fingerprint">
            <label>站点名称<input v-model.trim="site.name" placeholder="可选" maxlength="64"></label>
            <template v-if="protocol!=='sftp'">
              <small v-if="protocol==='ftp'" class="warning">FTP 会明文发送密码和文件。</small>
              <label>服务地址<input v-model.trim="storage.endpoint" type="url" required :placeholder="protocol.startsWith('ftp')?protocol+'://host:21':'https://host/'"></label>
              <div class="pair" v-if="protocol==='s3'"><label>存储桶<input v-model.trim="storage.bucket" required></label><label>区域<input v-model.trim="storage.region" required></label></div>
              <label>{{protocol==='s3'?'Access Key ID':'用户名'}}<input autocomplete="off" v-model="storage.user"></label>
              <label>{{protocol==='s3'?'Secret Access Key':'密码'}}<input autocomplete="off" type="password" v-model="storage.password"></label>
            </template>
            <template v-else>
            <div class="pair"><label>服务器<input required v-model.trim="site.host" placeholder="主机名或 IP 地址" autocomplete="off"></label>
            <label>端口<input required v-model.number="site.port" type="number" min="1" max="65535"></label></div>
            <label>用户名<input required v-model.trim="site.username" autocomplete="off"></label>
            <label>密码<input v-model="password" type="password" autocomplete="off" :placeholder="hasPassword?'已保存密码，留空使用':'留空使用 SSH Agent'"></label>
            <div class="save-options">
              <label class="inline"><input v-model="remember" type="checkbox" @change="savePassword=false"><Save/>保存站点和指纹</label>
              <label v-if="!hasPassword||password" class="inline" title="保存到本机 Windows 凭据管理器"><input v-model="savePassword" :disabled="!remember" type="checkbox"><KeyRound/>{{hasPassword?'更新已存密码':'记住密码'}}</label>
              <button v-if="hasPassword" type="button" class="danger" @click="forget(true)"><KeyRound/>清除密码</button>
            </div>
            </template>
          </fieldset>
          <div class="buttons"><button class="primary" :disabled="busy||!!fingerprint"><LoaderCircle v-if="busy" class="spin"/><Plug v-else/>{{busy?'正在连接':'连接'}}</button></div>
        </form>
      </section>
    </div>
    <section class="queue">
      <header>
        <button @click="expanded=!expanded" :aria-expanded="expanded"><ArrowLeftRight/><b>传输队列</b>{{jobs.length}}<component :is="expanded?ChevronDown:ChevronUp"/></button>
        <span v-if="active">{{size(active.speed)}}/s</span><span class="spacer"/>
        <button :disabled="!jobs.some(j=>!['等待中','传输中'].includes(j.status))" @click="clear"><Trash2/>清除记录</button>
      </header>
      <div v-if="expanded&&jobs.length" class="tasks">
        <div class="task" v-for="j in jobs" :key="j.key">
          <component :is="j.upload?ArrowRight:ArrowLeft"/>
          <span :title="j.source+' → '+j.destination">{{basename(j.source)}}</span>
          <span>{{j.site}}</span>
          <progress v-if="j.total||j.status==='已完成'" :value="j.status==='已完成'?1:j.done/j.total" max="1"></progress>
          <span v-else>{{j.status==='传输中'?'准备中':''}}</span>
          <span>{{size(j.done)}} / {{size(j.total)}}</span>
          <span :class="{failed:j.status==='失败'}">{{j.status}}</span>
          <button v-if="['传输中','等待中'].includes(j.status)" title="取消传输" @click="run(()=>cancel(j))"><X/></button>
          <Check v-else-if="j.status==='已完成'"/>
          <button v-else title="重试传输" :disabled="!tabs.some(t=>t.id===j.id)" @click="enqueue(tabs.find(t=>t.id===j.id)!,[j.source],j.upload,j.destination)"><RotateCcw/></button>
          <small v-if="j.error" class="failed">{{j.error}}</small>
        </div>
      </div>
      <div v-else-if="expanded" class="empty"><File/>暂无传输任务</div>
    </section>
    <footer class="bottom"><template v-if="!single"><HardDrive/>本地</template><span class="spacer"/><template v-if="tab?.remote.protocol">{{tab.remote.protocol.toUpperCase()}} · {{tab.site.name}}</template><template v-else-if="tab"><ShieldCheck/>SFTP · {{tab.site.username}}@{{tab.site.host}} · {{tab.site.port}}</template><template v-else>未连接</template></footer>
    <div class="shade" v-if="prompt||fingerprint&&!busy">
      <form v-if="prompt" role="dialog" aria-modal="true" class="modal" @submit.prevent="run(accept)">
        <h3>{{prompt.title}}</h3><p>{{prompt.detail}}</p>
        <label v-if="prompt.field">{{prompt.field}}<input required v-model="prompt.value" autofocus></label>
        <div class="buttons"><button type="button" @click="escape">取消</button><button :class="prompt.danger?'destructive':'primary'"><Check/>确认</button></div>
      </form>
      <section v-else role="dialog" aria-modal="true" class="modal">
        <h3><ShieldCheck/>确认服务器指纹</h3>
        <p>{{site.host}} · {{site.port}}</p><code>{{fingerprint}}</code>
        <div class="buttons"><button @click="escape">取消</button><button class="primary" @click="run(connect)"><Check/>已核对，连接</button></div>
      </section>
    </div>
  </main>
</template>
