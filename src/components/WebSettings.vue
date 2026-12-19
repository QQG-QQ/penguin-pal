<script setup lang="ts">
import {ref,onMounted,computed} from 'vue'
import {invoke} from '@tauri-apps/api/core'
type Settings={auto_proxy:boolean;system_proxy:boolean;search:string[];read:string[];revision:string;endpoints:Record<string,string>;saved:string[]}
const labels:Record<string,string>={bing:'Bing',duck:'DuckDuckGo',deepseek:'DeepSeek',brave:'Brave',searx:'SearXNG',custom:'自定义搜索',direct:'本机直读',reader:'自定义网页读取'}
const groups=[
 {id:'search',name:'搜索顺序',choices:['bing','duck','deepseek','brave','searx','custom']},
 {id:'read',name:'读取顺序',choices:['direct','deepseek','reader']}
] as const
const cfg=ref<Settings>(),keys=ref<Record<string,string>>({}),busy=ref(false),note=ref('')
const services=computed(()=>[...new Set([...(cfg.value?.search??[]),...(cfg.value?.read??[]),...(cfg.value?.saved??[])])].filter(id=>!['bing','duck','direct'].includes(id)))
function setKey(id:string,event:Event){
  const value=(event.target as HTMLInputElement).value.trim()
  if(value)keys.value[id]=value
  else delete keys.value[id]
}
async function sync(save=false){
  busy.value=true
  try{
    cfg.value=await invoke<Settings>('companion_chat',{action:save?'webSave':'webGet',payload:save?{...cfg.value,keys:keys.value}:null})
    keys.value={}
    note.value=save?'已保存，下次请求生效。':''
  }catch(e){note.value=String(e)}finally{busy.value=false}
}
onMounted(()=>sync())
</script>
<template>
 <details class="web-settings">
  <summary>联网来源（可选）</summary>
  <p>无需密钥即可搜索和阅读网页。按顺序尝试，失败时向下一家发送相同的搜索词或网址。第三方 API 可能收费。</p>
  <fieldset v-if="cfg" :disabled="busy" @input="note=''">
   <label>Bing 和 DuckDuckGo 连接方式
    <select :value="cfg.system_proxy?'system':cfg.auto_proxy?'auto':'direct'" @change="cfg.system_proxy=($event.target as HTMLSelectElement).value==='system';cfg.auto_proxy=($event.target as HTMLSelectElement).value==='auto'">
     <option value="auto">自动（直连失败后尝试系统代理）</option>
     <option value="direct">仅直连</option>
     <option value="system">系统代理</option>
    </select>
   </label>
   <small>系统代理遵循环境变量或 Windows 手动代理设置。网页直读和其他服务仍直连。</small>
   <div v-for="g in groups" :key="g.id">
    <strong>{{g.name}}</strong>
    <div v-for="(id,i) in cfg[g.id]" :key="id" class="line">
     <span>{{i+1}}. {{labels[id]}}</span>
     <button type="button" :disabled="!i" @click="cfg[g.id].splice(i-1,0,...cfg[g.id].splice(i,1))">上移</button>
     <button type="button" :disabled="cfg[g.id].length===1" @click="cfg[g.id].splice(i,1)">移除</button>
    </div>
    <select :aria-label="'添加'+g.name" @change="e=>{const el=e.target as HTMLSelectElement;if(el.value)cfg![g.id].push(el.value);el.value=''}">
     <option value="">添加来源…</option>
     <option v-for="id in g.choices.filter(v=>!cfg![g.id].includes(v))" :key="id" :value="id">{{labels[id]}}</option>
    </select>
   </div>
   <div v-for="id in services" :key="id">
    <strong>{{labels[id]}}</strong>
    <label v-if="['custom','reader','searx'].includes(id)">完整 HTTPS 接口地址
     <input v-model.trim="cfg.endpoints[id]" placeholder="https://example.org/search" @input="delete keys[id]"/>
     <small>更改地址会清除旧密钥。{{id==='searx'?'需要启用 JSON 输出。':id==='reader'?'POST 提交 url，返回 content。':'POST 提交 query，返回 results 数组。'}}</small>
    </label>
    <label>API Key{{['brave','deepseek'].includes(id)?'（必填）':'（可选）'}}
     <input type="password" autocomplete="off" :value="keys[id]??''" @input="setKey(id,$event)" :placeholder="keys[id]===''?'保存时清除':cfg.saved.includes(id)?'已保存，留空沿用':'仅保存在本机'"/>
    </label>
    <button v-if="cfg.saved.includes(id)" type="button" @click="keys[id]=''">清除密钥</button>
   </div>
   <button type="button" @click="sync(true)">保存联网设置</button>
   <button type="button" @click="sync()">撤销编辑</button>
  </fieldset>
  <p role="status">{{note}}</p>
 </details>
</template>
<style scoped>
.web-settings{margin:10px 0;line-height:1.6}summary{cursor:pointer}fieldset{border:0;padding:0;display:grid;gap:12px;min-width:0}
.line{display:flex;align-items:center;gap:5px;margin:5px 0}.line span{flex:1}
input,select,button{font:inherit;background:#092335;color:#edf8ff;border:1px solid #658fa6;border-radius:7px;padding:6px}
input,select,label,small{display:block;width:100%;box-sizing:border-box;margin:5px 0}
button:disabled{opacity:.45}
</style>
