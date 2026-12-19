<script setup lang="ts">
import {computed,onMounted,ref} from 'vue'
import {invoke} from '@tauri-apps/api/core'
const props=defineProps<{page:string}>()
type Profile={project:string;prompt:string;instructions:string;disabled:string[]}
type Job={id:string;thread?:string;usage?:{input:number;output:number;calls:number};at:number;model?:string;state:string;input?:string;reply?:string;events:{tool:string;ok:boolean}[];decisions?:unknown[]}
type Snapshot={totals?:Job["usage"];thread?:string;revision:string;current:Profile;history:{id:string;at:number;profile:Profile}[];catalog?:{skills:string[];servers:string[]};jobs?:Job[]}
const data=ref<Snapshot>(),busy=ref(false),error=ref(''),notice=ref(''),confirmId=ref(''),query=ref('')
const groups:Record<string,string>={web:'联网搜索、网页与浏览器',shell:'终端和命令',files:'文件、目录读取和项目搜索',edit:'修改、撤销及并行编辑',desktop:'系统信息、应用与桌面控件',review:'独立复核',skill:'技能',mcp:'MCP 服务'}
const jobs=computed(()=>data.value?.jobs??[])
const totals=computed(()=>data.value?.totals??jobs.value.reduce((sum,j)=>({input:sum.input+(j.usage?.input||0),output:sum.output+(j.usage?.output||0),calls:sum.calls+(j.usage?.calls||0)}),{input:0,output:0,calls:0}))
const events=computed(()=>jobs.value.flatMap(j=>j.events))
const matches=computed(()=>jobs.value.filter(j=>[j.input,j.reply,j.model,j.state].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())))
const date=(at:number)=>new Date(at).toLocaleString('zh-CN')
async function load(save=false,restore?:string,thread?:string){
 if(busy.value)return
 busy.value=true;error.value='';notice.value=''
 try{
   const payload=thread!==undefined?{thread}:save?{revision:data.value?.revision,...(restore?{restore}:{current:data.value?.current})}:null
   data.value=await invoke<Snapshot>('companion_local_ai',{action:'workspace',model:props.page,enabled:null,payload})
   if(thread!==undefined)notice.value='下一次任务将使用所选会话。'
   if(save)notice.value=restore?'已恢复，恢复前的配置也已备份。':'本地 AI 配置已保存。'
   confirmId.value=''
 }catch(e){error.value=String(e)}finally{busy.value=false}
}
onMounted(()=>load())
</script>
<template>
 <p v-if="error" role="alert" class="banner error">{{error}}</p>
 <p v-if="notice" role="status" class="banner">{{notice}}</p>
 <p v-if="!data&&busy">正在读取本地配置…</p>
 <section v-if="data" class="card local-work">
  <template v-if="page==='accounts'">
   <h2>本地工具授权</h2>
   <p>本地推理无需云端账号。勾选允许桌宠本地模型请求的工具，执行时仍遵守聊天审批设置。关闭某类工具不会限制其他工具自身的系统权限。</p>
   <div class="permissions"><label v-for="(label,key) in groups" :key="key"><input type="checkbox" :checked="!data.current.disabled.includes(key)" :disabled="busy" @change="data.current.disabled=data.current.disabled.includes(key)?data.current.disabled.filter(k=>k!==key):[...data.current.disabled,key]">{{label}}</label></div>
  </template>
  <template v-else-if="page==='extensions'">
   <h2>本地提示词</h2>
   <textarea v-model="data.current.prompt" maxlength="1000" rows="5" aria-label="本地提示词" placeholder="例如，先给结论，再列出验证步骤。" :disabled="busy"/>
   <p>仅用于本地对话和任务。可在授权中心启用或停用技能和 MCP。</p>
   <h3>已发现的技能</h3><p>{{data.catalog?.skills.join('、')||'暂无技能'}}</p>
   <h3>MCP 服务</h3><p>{{data.catalog?.servers.join('、')||'暂无服务'}}</p>
  </template>
  <template v-else-if="page==='projects'">
   <h2>本地项目上下文</h2>
   <label>当前项目目录<input type="text" v-model.trim="data.current.project" maxlength="400" :disabled="busy" placeholder="填写项目的完整路径"/></label>
   <label>项目要求<textarea rows="5" maxlength="1000" v-model="data.current.instructions" :disabled="busy" placeholder="说明构建命令、测试方式和代码规范"/></label>
   <p>这些信息会随本地请求发送给模型。不会自动扫描文件、改变终端工作目录或授予读写权限。</p>
  </template>
  <template v-else-if="page==='sessions'">
   <h2>桌宠会话</h2>
   <div class="actions"><button :disabled="busy" @click="load(false,undefined,'new')">新建独立会话</button>
   <button :disabled="busy||!data.thread" @click="load(false,undefined,'')">返回默认会话</button></div>
   <small>{{data.thread?'当前独立会话 · '+data.thread.slice(0,8):'默认会话'}} · 默认跨模型共享当前会话历史。切换到云端时，相关消息会发送给云端模型。独立会话分别续聊，聊天框仍显示所有消息。</small>
   <input type="search" v-model="query" aria-label="搜索会话" placeholder="搜索对话或模型"/>
   <details v-for="j in matches" :key="j.id">
    <summary>{{date(j.at)}} · {{j.model||'模型未记录'}} · {{j.input?.slice(0,48)||j.state}}</summary>
    <button v-if="j.thread&&j.reply" :disabled="busy||data.thread===j.thread" @click="load(false,undefined,j.thread)">{{data.thread===j.thread?'当前会话':'继续会话'}} · {{j.thread.slice(0,8)}}</button>
    <p v-if="j.input">{{j.input}}</p><p>{{j.reply||'暂无关联回复'}}</p>
    <small>{{j.events.map(e=>e.tool+(e.ok?' ✓':' ×')).join(' · ')}}</small>
   </details>
   <p v-if="!matches.length">没有匹配的任务。</p>
  </template>
  <template v-else-if="page==='usage'">
   <h2>本地任务用量</h2>
   <p v-if="totals.calls">输入 {{totals.input.toLocaleString()}} · 输出 {{totals.output.toLocaleString()}} Token（累计 {{totals.calls}} 次回传用量的本地聊天引擎请求）</p>
   <p v-else>暂无模型回传的 Token 统计。</p>
   <div class="stats"><strong>{{jobs.length}} 个任务</strong><strong>{{jobs.reduce((n,j)=>n+(j.decisions?.length||0),0)}} 次决策</strong><strong>{{events.length}} 次工具调用</strong><strong>{{events.filter(e=>!e.ok).length}} 次失败</strong></div>
   <div class="list-row" v-for="j in jobs" :key="j.id"><span>{{date(j.at)}} · {{j.model||'本地模型'}}</span><span>{{j.events.length}} 次调用</span></div>
  </template>
  <template v-else-if="page==='backups'">
   <h2>本地配置回滚</h2><p>保留最近 15 次授权、提示词和项目设置变更。</p>
   <p v-if="!data.history.length">保存配置后，之前的版本会显示在这里。</p>
   <details v-for="b in data.history" :key="b.id">
    <summary>{{date(b.at)}} · {{b.profile.project||'未指定项目'}}</summary>
    <p>提示词　{{b.profile.prompt||'未设置'}}</p><p>项目要求　{{b.profile.instructions||'未设置'}}</p>
    <p>已停用　{{b.profile.disabled.map(k=>groups[k]).join('、')||'无'}}</p>
    <button :disabled="busy" @click="confirmId===b.id?load(true,b.id):confirmId=b.id">{{confirmId===b.id?'确认恢复此版本':'恢复'}}</button>
   </details>
  </template>
  <p v-if="page==='sessions'">仅显示已关联的会话，原消息删除后正文不可用。</p>
  <p v-if="page==='usage'">Token 从启用统计起累计。任务、决策和工具调用仅统计最近 30 条诊断中的本地任务。</p>
  <button v-if="['projects','accounts','extensions'].includes(page)" class="primary" :disabled="busy" @click="load(true)">保存本地配置</button>
 </section>
</template>
<style scoped>
.local-work{display:grid;gap:14px;overflow-wrap:anywhere}
.local-work p{white-space:pre-wrap;line-height:1.65;margin:0;color:#50697a}
.permissions,.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.permissions label,.stats strong{background:#edf6fa;padding:14px;border-radius:10px;display:flex;align-items:center;gap:9px}
.local-work input[type=checkbox]{width:16px;height:16px;accent-color:#286384}
.local-work textarea,.local-work input:not([type=checkbox]){display:block;width:100%;margin-top:6px;box-sizing:border-box}
.local-work button{justify-self:start}
.local-work details{border-top:1px solid #dce6eb;padding:12px 0}
.local-work summary{cursor:pointer;margin-bottom:8px}
</style>
