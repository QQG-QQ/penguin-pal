import { invoke } from '@tauri-apps/api/core'
import { computed, reactive, ref } from 'vue'

export interface Site { name:string; host:string; port:number; username:string; fingerprint:string }
export interface Entry { name:string; kind:'file'|'dir'|'link'|'other'; modified:number; size:number; mode?:string }
export interface Pane {
  id?:string; protocol?:string; path:string; home:string; entries:Entry[]; selected:string[]
  filter:string; loading:boolean; error:string; generation:number
}
export interface Tab { id:string; site:Site; remote:Pane }
export interface Job {
  key:string; id:string; site:string; upload:boolean; source:string; destination:string
  done:number; total:number; started:number; speed:number
  status:'等待中'|'传输中'|'已完成'|'失败'|'已取消'; error:string
}
export const call=<T>(op:string,params:object={})=>invoke<T>('file_manager',{request:{op,...params}})
export function newPane(home:string,id?:string):Pane{
  return {id,path:home,home,entries:[],selected:[],filter:'',loading:false,error:'',generation:0}
}
export const basename=(path:string)=>path.split(/[\\/]/).pop()||path
export function parent(path:string) {
  const i=Math.max(path.lastIndexOf('/'),path.lastIndexOf('\\'))
  if(i===0)return '/'
  return path.slice(0,i===2&&path[1]===':'?3:i)
}
export const child=(pane:Pane,name:string)=>pane.path.replace(/[\\/]$/,'')+(pane.id?'/':'\\')+name
export const size=(n:number)=>{
  if(n<1024)return n+' B'
  const i=Math.min(4,Math.floor(Math.log(n)/Math.log(1024)))
  return (n/1024**i).toFixed(1)+' '+['B','KB','MB','GB','TB'][i]
}
export async function browse(pane:Pane,path=pane.path) {
  if(!path)return
  const generation=++pane.generation
  pane.loading=true
  pane.error=''
  try{
    const result=await call<{path:string;entries:Entry[]}>('list',{id:pane.id,path})
    if(generation!==pane.generation)return
    if(pane.path!==result.path)pane.filter=''
    pane.path=result.path
    pane.entries=result.entries
    pane.selected=[]
  }catch(e){if(generation===pane.generation)pane.error=String(e)}
  finally{if(generation===pane.generation)pane.loading=false}
}
export function useTransfers(local:Pane,tabs:Tab[]){
  const jobs=ref<Job[]>([])
  const active=computed(()=>jobs.value.find(j=>j.status==='传输中'))
  const pending=(id?:string)=>jobs.value.some(j=>(!id||j.id===id)&&['等待中','传输中'].includes(j.status))
  function progress(p:{job:string;done:number;total:number}){
    const j=active.value
    if(j?.key!==p.job)return
    j.done=p.done
    j.total=p.total
    j.speed=j.done/Math.max(.1,(Date.now()-j.started)/1000)
  }
  async function pump(){
    if(active.value)return
    const job=jobs.value.find(j=>j.status==='等待中')
    if(!job)return
    job.status='传输中'
    job.started=Date.now()
    try{
      const {id,key,source,destination,upload}=job
      job.done=job.total=await call<number>('copy',{id,job:key,source,destination,upload})
      job.status='已完成'
    }catch(e){
      job.error=String(e)
      job.status=job.error==='已取消传输。'?'已取消':'失败'
    }finally{
      const target=job.upload?tabs.find(t=>t.id===job.id)?.remote:local
      if(target?.path===job.destination&&!target.loading)void browse(target)
      void pump()
    }
  }
  function enqueue(tab:Tab,paths:string[],upload:boolean,destination:string){
    for(const source of paths){
      jobs.value.push(reactive<Job>({id:tab.id,key:crypto.randomUUID(),site:tab.site.name,upload,source,destination,
        done:0,total:0,started:0,speed:0,status:'等待中',error:''}))
    }
    void pump()
  }
  async function cancel(j:Job){
    if(j.status==='等待中')j.status='已取消'
    else if(j.status==='传输中')await call('cancel',{job:j.key})
  }
  function clear(){jobs.value=jobs.value.filter(j=>['等待中','传输中'].includes(j.status))}
  return {jobs,active,pending,progress,enqueue,cancel,clear}
}
