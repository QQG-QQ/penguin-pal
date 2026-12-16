<script setup lang="ts">
import {computed,nextTick,reactive,ref,watch} from 'vue'
import {ChevronRight,Folder,FolderOpen,FolderTree,RefreshCw,LoaderCircle} from '@lucide/vue'
import {browse,call,parent,type Pane,type Entry} from '../lib/fileManager'

const props=defineProps<{pane:Pane}>()
const viewport=ref<HTMLElement>()
const opened=reactive(new Set<string>())
const cache=reactive(new Map<string,string[]>())
const loading=reactive(new Set<string>())
const errors=reactive(new Map<string,string>())
const collator=new Intl.Collator('zh-CN',{numeric:true})
const directories=(entries:Entry[])=>entries.filter(e=>e.kind==='dir').map(e=>e.name).sort(collator.compare)
let epoch=0
const rows=computed(()=>{
  const output:{path:string;name:string;depth:number}[]=[]
  const queue=[{path:'/',name:'/  <root>',depth:0}]
  while(queue.length){
    const row=queue.pop()!
    output.push(row)
    if(!opened.has(row.path))continue
    const children=cache.get(row.path)||[]
    for(let i=children.length-1;i>=0;i--){
      const name=children[i]
      queue.push({path:(row.path==='/'?'':row.path)+'/'+name,name,depth:row.depth+1})
    }
  }
  return output
})
async function load(path:string){
  if(cache.has(path)||loading.has(path))return
  const id=epoch
  errors.delete(path)
  loading.add(path)
  try{
    const result=await call<{entries:Entry[]}>('list',{id:props.pane.id,path})
    if(id===epoch)cache.set(path,directories(result.entries))
  }catch(e){if(id===epoch)errors.set(path,String(e))}
  finally{if(id===epoch)loading.delete(path)}
}
function toggle(path:string){
  if(opened.delete(path))return
  opened.add(path)
  void load(path)
}
function enter(path:string){
  opened.add(path)
  void browse(props.pane,path)
}
function reveal(){
  const p=props.pane
  if(!p.path||p.loading||p.error)return
  cache.set(p.path,directories(p.entries))
  errors.delete(p.path)
  let current=p.path
  opened.add(current)
  while(current!=='/'){
    const child=current.slice(current.lastIndexOf('/')+1)
    current=parent(current)
    if(!current)break
    const list=cache.get(current)
    if(list&&!list.includes(child))cache.delete(current)
    opened.add(current)
    void load(current)
  }
}
watch(()=>[props.pane.path,props.pane.entries,props.pane.loading],reveal,{immediate:true})
watch(rows,async()=>{
  await nextTick()
  const active=viewport.value?.querySelector<HTMLElement>('[aria-current="page"]')
  active?.scrollIntoView({block:'nearest',inline:'nearest'})
},{immediate:true})
function refresh(){
  epoch++
  cache.clear();errors.clear();loading.clear()
  opened.clear()
  void browse(props.pane)
}
</script>
<template>
  <aside class="pane directory-tree">
    <header><FolderTree/><b>远程目录树</b><span class="spacer"/>
      <button title="刷新目录树" :disabled="pane.loading" @click="refresh"><RefreshCw/></button>
    </header>
    <div ref="viewport" class="branches" aria-label="远程目录树">
      <template v-for="r in rows" :key="r.path">
        <div class="branch" :style="{paddingLeft:(5+r.depth*16)+'px'}" :class="{active:pane.path===r.path}">
          <button class="chevron" :disabled="cache.get(r.path)?.length===0"
            :title="(opened.has(r.path)?'折叠 ':'展开 ')+r.path" :aria-expanded="opened.has(r.path)" @click="toggle(r.path)">
            <LoaderCircle v-if="loading.has(r.path)" class="spin"/>
            <ChevronRight v-else-if="cache.get(r.path)?.length!==0" :class="{open:opened.has(r.path)}"/>
          </button>
          <button class="folder" :title="r.path" :aria-current="pane.path===r.path?'page':undefined"
            @click="enter(r.path)" @keydown.right.prevent="!opened.has(r.path)&&toggle(r.path)" @keydown.left.prevent="opened.has(r.path)&&toggle(r.path)">
            <component :is="opened.has(r.path)?FolderOpen:Folder"/>{{r.name}}
          </button>
        </div>
        <button v-if="opened.has(r.path)&&errors.has(r.path)" class="failed" :title="errors.get(r.path)" @click="load(r.path)"><RefreshCw/>读取失败，重试</button>
      </template>
    </div>
  </aside>
</template>
<style scoped>
.branches{overflow:auto;flex:1;min-height:0;padding:4px 0 12px;border-top:1px solid var(--line)}
.branch{display:flex;align-items:center;min-width:100%;width:max-content;height:27px}
.branch:hover{background:#f0f6fa}
.branch.active{background:#dceff9}
.branch button{padding:1px 3px;min-height:25px;gap:5px;justify-content:flex-start;background:transparent}
.branch .folder{flex:1;padding-right:12px;color:#233b4a}
.folder svg{stroke:#bc8c2d;fill:#ffcf64}
.branch .chevron{width:20px;flex:none;padding:0;justify-content:center}
.chevron svg{width:13px}
.open{transform:rotate(90deg)}
</style>
