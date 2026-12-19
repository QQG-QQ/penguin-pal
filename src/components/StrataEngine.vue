<script setup lang="ts">
import {computed,ref,onMounted} from 'vue'
import {invoke} from '@tauri-apps/api/core'
type Row={alias:string;title:string;label:string;gb:number;need:number;free:number;vram:number;installed:boolean;fit:string;contexts:number[]}
const props=defineProps<{state:{error?:string;installed:boolean;version:string;model?:string;context?:number;selected:boolean};offline:boolean;busy:boolean;stage?:string;dir:string}>()
const emit=defineEmits<{refresh:[];back:[]}>()
const rows=ref<Row[]>([]),q=ref(''),installedOnly=ref(false),pending=ref(''),error=ref(''),note=ref('')
const question=ref<{action:string;text:string;item?:Row}>()
const contexts=ref<Record<string,number>>({})
const visible=computed(()=>rows.value.filter(r=>(!installedOnly.value||r.installed||props.state.model===r.alias)&&(r.title+' '+r.label).toLowerCase().includes(q.value.trim().toLowerCase())))
const disabled=computed(()=>props.busy||!!pending.value)
const ctx=(row:Row)=>contexts.value[row.alias]||row.contexts[0]
const ask=(action:string,text:string,item?:Row)=>question.value={action,text,item}
const call=(action:string,row?:Row)=>invoke<Row[]>('companion_local_ai',{action,model:row?.alias??null,payload:row?{context:ctx(row)}:null,enabled:null})
async function run(action:string,item?:Row){
 if(disabled.value)return
 question.value=undefined;pending.value=action;error.value='';note.value=''
 try{
   if(action==='strataList')rows.value=await call(action)
   else{
    await call(action,item)
    if(action==='strataInstall'||action==='strataLaunch'){
     note.value=action==='strataInstall'?'Strata 控制程序已安装。':'已切换到 Strata，本地聊天和任务将使用所选模型。'
     rows.value=await call('strataList')
    }
    if(action==='strataRemove')rows.value=[]
    if(action==='strataBack')emit('back')
   }
 }catch(e){error.value=String(e)}finally{pending.value='';emit('refresh')}
}
onMounted(()=>{if(props.state.installed&&!disabled.value)void run('strataList')})
</script>
<template>
 <section class="strata">
  <div class="bar"><strong>Strata {{state.version}} · {{state.model?'运行中':state.installed?'已停止':'未安装'}}</strong>
   <button v-if="state.model" :disabled="disabled" @click="run('strataStop')">停止并释放显存</button>
   <button v-if="state.selected" :disabled="disabled" @click="run('strataBack')">切回 Ollama</button>
   <button :disabled="disabled||offline||!!state.model" @click="ask('strataInstall','从官方 GitHub 下载最新 Windows 控制包并校验 SHA-256。模型和计算组件在首次启动时另行下载。')">{{state.installed?'更新控制程序':'下载安装 Strata'}}</button>
   <button v-if="state.installed" :disabled="disabled" @click="ask('strataRemove','停止 Strata 并卸载桌宠管理的控制程序，保留模型、缓存和计算组件。')">卸载</button>
  </div>
  <p>模型目录 {{dir}}。首次启动会下载所需组件及权重。切换时停止桌宠托管的旧引擎，外部服务不受影响。</p>
  <p v-if="offline">离线模式已开启，切回 Ollama 后可在引擎管理关闭。</p>
  <p v-if="error||state.error" role="alert">{{error||state.error}}</p><p v-if="note">{{note}}</p>
  <div v-if="pending||busy" class="bar" role="status">{{pending==='strataList'?'读取硬件和模型目录…':stage||'正在处理…'}} <button v-if="pending==='strataLaunch'||pending==='strataInstall'||(busy&&stage?.includes('Strata'))" @click="call('cancel')">取消</button></div>
  <template v-if="state.installed">
   <div class="bar"><input type="search" v-model="q" placeholder="搜索 Strata 模型或量化版本" aria-label="搜索 Strata 模型"/>
    <label><input type="checkbox" v-model="installedOnly"> 仅已安装</label>
    <button :disabled="disabled" @click="run('strataList')">刷新目录</button><small>{{visible.length}} 个版本</small>
   </div>
   <article v-for="r in visible" :key="r.alias">
    <div><strong>{{r.title}} · {{r.label}}</strong><small>{{state.model===r.alias?'运行中 · '+state.context+' tokens':r.installed?'已安装':'下载约 '+r.gb+' GB'}} · 推荐显存 {{r.vram}} GB · {{r.fit==='disk'?'磁盘不足':'预计所需磁盘 '+r.need+' GB'}}</small></div>
    <div class="bar"><select :aria-label="r.title+' 上下文'" :value="ctx(r)" @change="contexts[r.alias]=Number(($event.target as HTMLSelectElement).value)"><option v-for="n in r.contexts" :value="n" :key="n">{{n/1024}}K</option></select>
    <button class="primary" :disabled="disabled||offline||r.fit==='disk'||!ctx(r)" @click="ask('strataLaunch','将准备 '+r.title+' '+r.label+'，上下文 '+ctx(r)+'。可能下载约 '+r.gb+' GB 及额外计算组件。启动成功后切换桌宠对话模型。',r)">{{r.installed?'启动并使用':'下载并使用'}}</button></div>
   </article>
  </template>
  <div v-if="question" class="shade" @click.self="question=undefined"><section role="dialog" aria-label="确认引擎操作"><p>{{question.text}}</p><div class="bar"><button @click="question=undefined">取消</button><button class="primary" :disabled="disabled" @click="run(question.action,question.item)">确认</button></div></section></div>
 </section>
</template>
<style scoped>
.strata{background:white;border:1px solid #dce6ef;border-radius:15px;padding:18px}
.bar,article{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
article{justify-content:space-between;border-top:1px solid #e2e9ef;padding:16px 0}
.bar{margin:10px 0}
small,p{display:block;color:#526c80;overflow-wrap:anywhere;line-height:1.7}
[role=alert]{color:#a33721}
.shade{position:fixed;inset:0;background:#102c4266;display:grid;place-items:center;z-index:10}
.shade section{max-width:430px;background:white;padding:24px;border-radius:16px}
</style>
