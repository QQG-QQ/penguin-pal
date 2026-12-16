<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { invoke } from '@tauri-apps/api/core'

type Entry = { name:string; size:number; size_vram?:number }
interface Snapshot {
  dir:string; external:boolean; detected:boolean; installed:boolean; online:boolean; version:string|null; systemProxy:boolean
  models:Entry[]; running:Entry[]|null; busy:boolean; progress:{stage:string;done:number;total:number}|null
  offline:boolean; gateway:boolean; gatewayUp:boolean; agent:boolean; paused:boolean; selected:string
}
interface Hardware {gpu?:string; vram?:number; vfree?:number; ram?:number; available?:number; free?:number}
const cards=[
  {id:'gemma4:12b-it-q4_K_M',name:'Gemma 4',type:'12B · Q4_K_M',desc:'代码分析、调试与工具调用',size:8,need:10,letter:'G'},
  {id:'qwen3.5:9b-q8_0',name:'Qwen3.5',type:'9B · Q8_0',desc:'中文对话、技术写作与翻译',size:10,need:12,letter:'Q'}
]
const state=ref<Snapshot>(), hardware=ref<Hardware>({}), pending=ref(''), message=ref(''), error=ref('')
const confirm=ref<{title:string;body:string;action:string;model?:string;enabled?:boolean}>()
const active=computed(()=>!!(state.value?.busy || pending.value))
const busy=computed(()=>active.value||!!state.value?.agent)
const canDownload=computed(()=>!busy.value&&!state.value?.external&&!state.value?.offline)
const current=computed(()=>cards.find(m=>m.id===state.value?.selected)?.name??({codex:'Codex',deepseek:'DeepSeek','penguin-auto':'本地自动'} as Record<string,string>)[state.value?.selected??''])
const installed=(id:string)=>state.value?.models.find(m=>m.name===id)
const running=(id:string)=>state.value?.running?.find(m=>m.name===id)
const gb=(n?:number)=>typeof n==='number'?(n/1073741824).toFixed(1)+' GiB':'未检测'
const metrics=computed(()=>[
  {title:'GPU 显存',sub:hardware.value.gpu?.replace('NVIDIA GeForce ','')||'未识别 NVIDIA 显卡',total:hardware.value.vram,free:hardware.value.vfree},
  {title:'系统内存',sub:'可用 / 总量',total:hardware.value.ram,free:hardware.value.available},
  {title:'安装盘可用',sub:'双模型建议预留 30 GB',total:undefined,free:hardware.value.free}
])
async function command<T>(action:string,model?:string,enabled?:boolean){
  return invoke<T>('companion_local_ai',{action,model:model??null,enabled:enabled??null})
}
let timer:number|undefined,disposed=false,reading=false,lastCheck=0
async function refresh(force=false){
  if(reading&&!force)return
  reading=true
  try{
    const next=await command<Snapshot>('status')
    if(!disposed)state.value=next
    if(force||Date.now()-lastCheck>10000){
      lastCheck=Date.now()
      hardware.value=await command<Hardware>('hardware')
    }
  }catch(e){error.value=String(e)}finally{reading=false}
}
async function run(action:string,model?:string,enabled?:boolean){
  if(action==='cancel'){await command(action).catch(e=>error.value=String(e));message.value='已请求取消，正在等待当前步骤结束。';return}
  if(busy.value)return
  confirm.value=undefined
  error.value='';message.value='';pending.value=action
  try {
    const result=await command<{text?:string;speed?:number;load?:number;cancelled?:boolean}>(action,model,enabled)
    if(result?.cancelled)return
    message.value=action==='dsh'?'配置已备份，请重启 DSH 并在新会话中选择模型。':
      action==='release'?'已释放模型。下次手动聊天会恢复推理。':
      action==='select'?'已设为桌宠聊天模型，重新打开气泡可查看。':
      action==='deploy'?'两个模型均已通过推理测试。选择「自动选择」即可用于桌宠。':
      action==='import-engine'?'本地引擎已校验并启动。可选择「一键部署双模型」继续。':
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
onMounted(()=>{
  void refresh(true)
  timer=window.setInterval(()=>void refresh(),2000)
})
onUnmounted(()=>{disposed=true;window.clearInterval(timer)})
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
      <section class="engine">
        <div class="row">
          <h2><i :class="{on:state.online}"></i>Ollama <span>{{state.online?'运行中 · '+state.version:state.installed&&!state.external?'已停止':'未连接'}}</span></h2>
          <button class="quiet" @click="refresh(true)">刷新</button>
        </div>
        <p v-if="state.external&&!state.online" class="warning">未检测到共享服务。请先启动外部 Ollama，或切回桌宠专用。</p>
        <p>{{state.external?'使用已有服务 · 127.0.0.1:11434 · 仅推理':'桌宠专用 · 127.0.0.1:11439 · 空闲 5 分钟后释放模型'}}</p>
        <small v-if="!state.external">{{state.systemProxy?'已检测到系统本机代理。更改代理后请重启引擎。':'下载使用官方仓库。'}}网络中断会自动重试，必要时切换为分段下载。</small>
        <div v-if="!state.external" class="location"><code>{{state.dir}}</code>
          <button v-if="!state.installed" :disabled="busy" @click="run('folder')">选择目录</button>
        </div>
        <div class="buttons">
          <template v-if="!state.external">
            <button v-if="!state.installed||state.online&&state.models.length<2" class="primary" :disabled="!canDownload"
              @click="ask('一键部署双模型？','将安装或复用专属引擎，下载缺少的模型并分别测试。模型合计约 18 GB，建议预留 30 GB。','deploy')">一键部署双模型</button>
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
        <div v-if="active" class="job" role="status">
          <div class="row"><span>{{state.busy?state.progress?.stage||'准备中…':'正在执行…'}}</span>
            <button v-if="['pull','install','deploy','import-engine'].includes(pending)||(!pending&&state.busy)" @click="run('cancel')">取消</button>
          </div>
          <progress v-if="state.busy&&state.progress?.total" :max="state.progress.total" :value="state.progress.done"></progress>
          <progress v-else></progress>
          <small v-if="state.busy&&state.progress?.total">当前进度 {{gb(state.progress.done)}} / {{gb(state.progress.total)}}</small>
        </div>
      </section>
      <div class="row"><h2>模型库</h2><span>桌宠正在使用 · {{current}}</span></div>
      <div class="catalog">
        <section v-for="m in cards" :key="m.id" :class="{chosen:state.selected===m.id}">
          <div class="identity">
            <b :class="m.letter">{{m.letter}}</b><div><h2>{{m.name}}</h2><small>{{m.type}} · {{m.size}} GB</small></div>
          </div>
          <p>{{m.desc}}</p>
          <small :class="{positive:installed(m.id)}">{{running(m.id)?'已加载 · 显存 '+gb(running(m.id)?.size_vram):installed(m.id)?'已安装 · '+gb(installed(m.id)?.size):state.online?'未安装':'启动后检查安装状态'}}</small>
          <small v-if="hardware.vram&&hardware.vram<m.need*1073741824" class="warning">显存较小，部分计算可能转到 CPU。</small>
          <div class="buttons">
            <template v-if="installed(m.id)">
              <button class="primary" :disabled="busy||state.selected===m.id" @click="run('select',m.id)">{{state.selected===m.id?'使用中':'桌宠使用'}}</button>
              <button :disabled="busy" @click="run('test',m.id)">测速</button>
              <button :disabled="busy||!!running(m.id)" @click="run('load',m.id)">加载</button>
              <template v-if="!state.external">
                <button :disabled="!canDownload" @click="run('pull',m.id)">更新</button>
                <button class="danger" :disabled="busy||state.gateway" @click="ask('删除 '+m.name+'？','从桌宠专属模型库删除此模型。重新使用需要下载。','delete',m.id)">删除</button>
              </template>
            </template>
            <button v-else :disabled="!canDownload||!state.online" @click="run('pull',m.id)">下载并测试</button>
          </div>
        </section>
      </div>
      <section class="policies">
        <div class="row"><div><strong>本地自动选择</strong><small>编程优先 Gemma，中文对话优先 Qwen。只用已安装的本地模型。</small></div>
          <button :disabled="busy||!state.models.length||state.selected==='penguin-auto'" @click="run('select','penguin-auto')">{{state.selected==='penguin-auto'?'已启用':'自动选择'}}</button></div>
        <div class="row"><div><strong>DSH 桌面版</strong><small>{{state.gateway?(state.agent?'正在调用模型':state.gatewayUp?'网关已启动 · 127.0.0.1:11440':'网关未连接，请重试'):'添加本地选项，保留原来的 DSH 默认模型。'}}</small></div>
          <div class="buttons"><button v-if="state.gateway" :disabled="busy||!state.models.length" @click="ask('刷新 DSH 本地模型？','请先退出 DSH，刷新会备份配置并更新可用模型列表。','dsh',undefined,true)" >刷新接入</button>
          <button :disabled="busy||(!state.gateway&&!state.models.length)" @click="toggleGateway">{{state.gateway?'断开接入':'接入 DSH'}}</button></div></div>
        <div class="row"><div><strong>陪伴离线模式</strong><small>仅允许本机模型，暂停服务器同步、微信、绘图与下载。DSH 独立工具不受此开关控制。</small></div>
          <button :disabled="busy||(!state.offline&&!state.models.length)" role="switch" :aria-checked="state.offline" @click="run('offline',undefined,!state.offline)">{{state.offline?'已开启':'开启'}}</button></div>
        <small v-if="state.offline">若之后切回云端，桌宠记忆和对话摘要可能随上下文发送给所选服务商。</small>
        <small v-if="state.paused">后台推理已暂停。手动聊天可恢复。</small>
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
</style>
