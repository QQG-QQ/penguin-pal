<script setup lang="ts">
import {FilePenLine,Upload,FolderUp} from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import {ArrowUp, Home, RefreshCw, FolderOpen, Folder, FileText, File, FileArchive, FileImage, FileCode2, Link, Server, Monitor, Search, ArrowRight, ArrowLeft, Pencil, Trash2, FolderPlus, Shield, ChevronDown, ChevronUp} from '@lucide/vue'
import {browse, child, parent, size, type Pane, type Entry} from '../lib/fileManager'
const {pane,connected,locked,single}=defineProps<{pane:Pane;connected:boolean;locked:boolean;single?:boolean}>()
const emit=defineEmits<{transfer:[];upload:[folder:boolean];change:[action:string];pick:[];start:[event:PointerEvent,row:Entry]}>()
const path=ref(pane.path)
const sort=ref<'name'|'modified'|'size'>('name'), asc=ref(true)
const limit=ref(300)
const selected=computed(()=>pane.entries.find(e=>pane.selected[0]===e.name))
const lockedFile=computed(()=>locked||pane.loading||pane.selected.length!==1)
const collator=new Intl.Collator('zh-CN',{numeric:true})
const date=new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
function sortBy(field:typeof sort.value){
  asc.value=sort.value===field?!asc.value:true
  sort.value=field
}
const rows=computed(()=>pane.entries.filter(e=>e.name.toLowerCase().includes(pane.filter.trim().toLowerCase())).sort((a,b)=>{
  if((a.kind==='dir')!==(b.kind==='dir'))return a.kind==='dir'?-1:1
  return (asc.value?1:-1)*(sort.value==='name'?collator.compare(a.name,b.name):a[sort.value]-b[sort.value])
}))
const picked=computed(()=>new Set(pane.selected))
const selectable=(row:Entry)=>row.kind==='file'||row.kind==='dir'
let anchor=''
watch(()=>pane.path,v=>{path.value=v})
watch([()=>pane.entries,()=>pane.filter],()=>{anchor='';pane.selected=[];limit.value=300})
function select(row:Entry,more=false,range=false){
  if(!selectable(row)||pane.loading)return
  if(range&&anchor){
    const a=rows.value.findIndex(r=>r.name===anchor),b=rows.value.indexOf(row)
    if(a>=0&&b>=0){
      const names=rows.value.slice(Math.min(a,b),Math.max(a,b)+1).filter(selectable).map(r=>r.name)
      pane.selected=more?[...new Set([...pane.selected,...names])]:names
      return
    }
  }
  anchor=row.name
  pane.selected=more?(picked.value.has(row.name)?pane.selected.filter(n=>n!==row.name):[...pane.selected,row.name]):[row.name]
}
function activate(row:Entry,e:MouseEvent|KeyboardEvent){
  if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||pane.loading||!selectable(row))return
  select(row)
  if(row.kind==='dir')void go(child(pane,row.name))
  else emit('change','open')
}
function keydown(e:KeyboardEvent,row:Entry){
  if(e.isComposing||pane.loading)return
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){
    e.preventDefault()
    pane.selected=rows.value.filter(selectable).map(r=>r.name)
    anchor=row.name
  }else if(e.key==='Enter'||e.key===' '){
    e.preventDefault()
    if(!e.repeat){
      if(e.key==='Enter')activate(row,e)
      else select(row,true,e.shiftKey)
    }
  }
}
function icon(r:Entry){
  if(r.kind==='dir')return Folder
  if(r.kind==='link')return Link
  if(/\.(?:zip|gz|rar|7z|tar|tgz|xz|bz2|zst)$/i.test(r.name))return FileArchive
  if(/\.(?:jpe?g|png|webp|gif|svg|bmp|tiff?)$/i.test(r.name))return FileImage
  if(/\.(?:py|c|cpp|rs|js|ts|json|sh|html|h)$/i.test(r.name))return FileCode2
  return /\.(?:log|md|txt|csv|ini|pdf|docx?|xlsx?|pptx?|rtf|odt|ods|odp)$/i.test(r.name)?FileText:File
}
async function go(v:string){
  await browse(pane,v)
  path.value=pane.path
}
</script>

<template>
  <section class="pane" :data-side="pane.id?'remote':'local'">
    <header><component :is="pane.id?Server:Monitor"/><b>{{pane.id?'远程目录':'本地电脑'}}</b>
      <span class="spacer"/>
      <button v-if="!pane.id" title="选择目录" @click="emit('pick')"><FolderOpen/></button>
      <button title="主目录" @click="go(pane.home)"><Home/></button>
      <button title="上一级" :disabled="pane.path===parent(pane.path)" @click="go(parent(pane.path))"><ArrowUp/></button>
      <button title="刷新目录" :disabled="pane.loading" @click="go(pane.path)"><RefreshCw :class="{spin:pane.loading}"/></button>
    </header>
    <form class="address" @submit.prevent="go(path)">
      <input v-model="path" :aria-label="pane.id?'远程路径':'本地路径'" spellcheck="false" @keydown.esc="path=pane.path">
      <button title="前往目录"><ArrowRight/></button>
    </form>
    <div class="actions">
      <button v-if="single" class="tint" :disabled="pane.loading" @click="emit('upload',false)"><Upload/>上传</button>
      <button v-if="single&&!pane.protocol" title="上传文件夹" :disabled="pane.loading" @click="emit('upload',true)"><FolderUp/></button>
      <button class="tint" :disabled="!connected||pane.loading||!pane.selected.length" @click="emit('transfer')"><component :is="pane.id?ArrowLeft:ArrowRight"/>{{pane.id?'下载':'上传'}}</button>
      <template v-if="!pane.protocol">
      <button title="新建目录" :disabled="locked||pane.loading||!pane.path" @click="emit('change','mkdir')"><FolderPlus/></button>
      <button v-if="pane.id" title="编辑远程文件" :disabled="lockedFile||selected?.kind!=='file'" @click="emit('change','edit')"><FilePenLine/></button>
      <button title="重命名" :disabled="lockedFile" @click="emit('change','rename')"><Pencil/></button>
      <button v-if="pane.id" title="修改权限" :disabled="lockedFile||!selected?.mode" @click="emit('change','chmod')"><Shield/></button>
      <button title="删除" class="danger" :disabled="lockedFile" @click="emit('change','delete')"><Trash2/></button>
      </template>
      <label class="search"><Search/><input v-model="pane.filter" type="search" aria-label="筛选文件" placeholder="筛选"></label>
    </div>
    <div v-if="pane.error" class="warning" role="alert">{{pane.error}}<button @click="pane.error=''">关闭</button></div>
    <div class="grid">
      <table>
        <thead><tr>
          <th v-for="key in (['name','size','modified'] as const)" :key="key">
            <button @click="sortBy(key)">{{({name:'名称',size:'大小',modified:'修改时间'})[key]}}<component v-if="sort===key" :is="asc?ChevronUp:ChevronDown"/></button>
          </th>
          <th v-if="pane.id">权限</th>
        </tr></thead>
        <tbody>
          <tr v-for="r in rows.slice(0,limit)" :key="r.name" :class="{picked:picked.has(r.name),muted:!selectable(r)}"
            :tabindex="selectable(r)?0:-1" :aria-selected="picked.has(r.name)" :aria-disabled="!selectable(r)" @keydown="keydown($event,r)"
            @click="select(r,$event.ctrlKey||$event.metaKey,$event.shiftKey)" @dblclick="activate(r,$event)"
            @pointerdown="emit('start',$event,r)">
            <td><div class="filename">
              <component :is="icon(r)" :class="r.kind"/>
              <span :title="r.name">{{r.name}}</span>
            </div></td>
            <td>{{r.kind==='file'?size(r.size):r.kind==='link'?'链接':''}}</td>
            <td :title="r.modified?new Date(r.modified*1000).toLocaleString():''">{{r.modified?date.format(r.modified*1000):''}}</td>
            <td v-if="pane.id">{{r.mode}}</td>
          </tr>
        </tbody>
      </table>
      <div v-if="!rows.length" class="empty">{{pane.loading?'正在读取…':pane.filter?'无匹配项':pane.error?'读取失败':'空目录'}}</div>
      <button v-if="rows.length>limit" @click="limit+=300">显示更多</button>
    </div>
    <footer>{{rows.length}} 项 <span v-if="pane.selected.length">已选 {{pane.selected.length}} 项</span>
      <span class="spacer"/><span v-if="rows.length" title="空格切换选择，Ctrl+A 全选筛选结果">Ctrl 多选 · Shift 连选</span>
    </footer>
  </section>
</template>
