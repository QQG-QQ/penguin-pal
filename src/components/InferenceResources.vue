<script setup lang="ts">
import {ref,watch} from 'vue'
import {invoke} from '@tauri-apps/api/core'
const props=defineProps<{active:boolean;compact?:boolean}>()
interface Sample {
  models:{name:string;gpu:number|null}[]|null
  ram?:number;available?:number;vram?:number;vfree?:number
  low:boolean;pause:number;resume:number;pageBytes:number|null
}
const sample=ref<Sample>()
const written=ref<number>(),rate=ref<number>()
const gib=(n:number)=>(n/2**30).toFixed(1)
const used=(total?:number,free?:number)=>total&&free!=null?gib(Math.max(0,total-free))+' / '+gib(total)+' GiB':'暂无数据'
const amount=(n?:number)=>n==null?'—':n===0?'0 B':n<2**20?Math.round(n/1024)+' KiB':n<2**30?(n/2**20).toFixed(1)+' MiB':gib(n)+' GiB'
watch(()=>props.active,(active,_,cleanup)=>{
  sample.value=undefined
  written.value=rate.value=undefined
  if(!active)return
  let closed=false,timer:number,first:number|undefined,previous:number|undefined,at=0
  const poll=async()=>{
    try{
      const data=await invoke<Sample>(props.compact?'companion_chat':'companion_local_ai',{action:'resources'})
      if(closed)return
      const now=performance.now(),n=data.pageBytes
      if(n==null){rate.value=written.value=previous=first=undefined}
      else{
        if(first==null||n<first)first=n
        written.value=n-first
        rate.value=previous!=null&&n>=previous&&now>at?(n-previous)*1000/(now-at):undefined
        previous=n
        at=now
      }
      sample.value=data
    }catch{if(!closed)sample.value=undefined}
    finally{if(!closed)timer=window.setTimeout(poll,2000)}
  }
  void poll()
  cleanup(()=>{closed=true;window.clearTimeout(timer)})
},{immediate:true})
</script>

<template>
  <details class="resources" :class="{compact}" :open="!compact">
    <summary>
      <template v-if="sample?.models?.length">
        <span v-for="m in sample.models" :key="m.name">
          {{m.name}} · {{m.gpu==null?'分配未知':'GPU '+m.gpu+'% / CPU '+(100-m.gpu)+'%'}}
        </span>
      </template>
      <span v-else>{{sample?.models?'Ollama 暂无已加载模型':'暂无模型分配数据'}}</span>
      <strong v-if="sample?.low">内存不足，后台学习暂停</strong>
    </summary>
    <div v-if="sample" class="readings">
      <span>内存 {{used(sample.ram,sample.available)}}</span>
      <span>显存 {{used(sample.vram,sample.vfree)}}</span>
      <span>分页文件写入 {{amount(rate)}}{{rate!=null?'/秒':''}} · 本次监测 {{amount(written)}}</span>
      <small>GPU / CPU 为 Ollama 报告的模型加载比例。内存与显存显示整机已用量 / 总量。分页写入按 Windows 系统页计数估算。</small>
      <small>可用内存低于 {{gib(sample.pause)}} GiB 时暂停后台学习，恢复至 {{gib(sample.resume)}} GiB 后继续。</small>
    </div>
  </details>
</template>
<style scoped>
.resources{background:rgba(114,175,219,.1);border:1px solid rgba(102,163,205,.28);border-radius:10px;padding:9px 12px;font-size:12px;line-height:1.55;margin:6px 0}
.resources summary{cursor:pointer;font-weight:600;overflow-wrap:anywhere}
.resources summary span+span,.resources strong{display:block}
.resources strong{color:#b45309}
.readings{display:flex;flex-wrap:wrap;gap:2px 16px;margin-top:5px;font-variant-numeric:tabular-nums}
.readings small{flex-basis:100%;opacity:.85;font-size:11px}
.resources.compact{flex:none;margin:0;padding:5px 9px;font-size:11px;max-height:145px;overflow:auto}
</style>
