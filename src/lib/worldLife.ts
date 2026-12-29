import {invoke} from '@tauri-apps/api/core'
import {actions,advance,createWorld,dayLength,items,migrateClock,mindOf,projects,wishes,type World,type Wish} from './companionWorld'
import type {Weather} from './worldCalendar'
import {cols,cottages,plots,rows} from './worldMap'
import type {SyncDocument,SyncView} from './companionSync'

export const channelName='penguin-pal-world-v1'
export type Snapshot={world?:World;name:string;notice:string;model:string;mood:number;still:boolean;weatherStatus?:string;storage?:string}
const weatherKey=channelName+':weather'
export function weatherEnabled(){return localStorage.getItem(weatherKey)!=='off'}
export function setWeather(on:boolean){localStorage.setItem(weatherKey,on?'on':'off')}
const saveKey=(id:string)=>channelName+':save:'+id
const providerKey=(id:string)=>channelName+':model:'+id
export function planner(id:string){return localStorage.getItem(providerKey(id))||''}
export function setPlanner(id:string,provider:string){
  if(provider)localStorage.setItem(providerKey(id),provider)
  else localStorage.removeItem(providerKey(id))
}
const owns=(obj:object,key:string)=>Object.prototype.hasOwnProperty.call(obj,key)
function isWish(s:unknown):s is Wish{return typeof s==='string'&&owns(wishes,s)}
const validNumber=(x:number)=>Number.isSafeInteger(x)&&x>=0
export function parseWorld(raw:string|null){
  if(!raw||raw.length>65536)return
  try{
    const w=JSON.parse(raw) as World,j=w.job
    if(![1,2].includes(w.version)||![w.seed,w.rng,w.stamp,w.time,w.energy,w.modelAt,w.sharedAt,w.harvest,w.village,w.depth,
      w.tool,w.renovations,w.failedFish,j.start,j.end].every(validNumber))return
    if(!Number.isFinite(w.feeling)||!isWish(w.wish)||w.planned!==null&&!isWish(w.planned)||!cottages.includes(w.home))return
    if(!owns(actions,j.act)||typeof j.thought!=='string'||j.start>w.time||j.end<=w.time||j.end-j.start>dayLength||
      !Array.isArray(j.route)||!j.route.length||j.route.length>cols*rows||!j.route.every(p=>validNumber(p)&&p<cols*rows))return
    if(j.act==='farm'&&(!Number.isInteger(j.plot)||j.plot!< -1||j.plot!>=plots.length))return
    if(j.act==='build'&&!owns(projects,j.project!))return
    if(!Array.isArray(w.beds)||w.beds.length!==plots.length||!w.beds.every(b=>[b.kind,b.watered,b.planted].every(validNumber)&&b.kind<4))return
    if(![w.decor,w.collection,w.built].every(a=>Array.isArray(a)&&a.every(s=>typeof s==='string'))||
      !w.built.every(p=>owns(projects,p))||w.friends.length!==2||!w.friends.every(validNumber))return
    if(!Array.isArray(w.journal)||w.journal.length>80||!w.journal.every(e=>validNumber(e.at)&&typeof e.text==='string'))return
    if(!Object.keys(items).every(k=>validNumber(w.bag[k as keyof World['bag']]))||
      !Object.keys(actions).every(k=>Number.isFinite(w.affinity[k as keyof World['affinity']])))return
    delete w.weather
    if(w.version===2&&w.time!==w.stamp)return
    migrateClock(w)
    return w
  }catch{return}
}
export function loadWorld(id:string,storage:Storage){
  const key=saveKey(id),raw=storage.getItem(key)
  const saved=parseWorld(raw)
  if(saved)return {saved,recovered:false}
  const previous=storage.getItem(key+':previous')
  const backup=parseWorld(previous)
  if(!backup&&(raw!==null||previous!==null))throw Error('小世界存档无法识别，已保留原数据并暂停。')
  return {saved:backup,recovered:!!backup}
}
export function saveWorld(id:string,w:World,storage:Storage){
  const key=saveKey(id),raw=storage.getItem(key)
  if(raw&&parseWorld(raw))storage.setItem(key+':previous',raw)
  storage.setItem(key,JSON.stringify({...w,weather:undefined}))
}
export function worldRecall(id:string,input:string,view?:SyncView){
  const question=input.replace(/\s/g,'').replace(/[呀呢啊吗？?！!。]+$/,'')
  const topic=question.match(/^(?:你|企鹅)?(?:最近|现在|今天)?(?:在|的)?小世界(?:里面|里)?(?:你)?(.*)$/)
  if(!topic||!/^(?:最近|现在|今天)?(?:都|正在|在)?(?:做什么|做了什么|干什么|干嘛|忙什么|怎么样|有什么新鲜事)$/.test(topic[1]))return
  try{
    const w=view?.world?parseWorld(JSON.stringify(view.world.data)):view?.mode==='server'?undefined:loadWorld(id,localStorage).saved
    if(w)return '我在小世界里'+actions[w.job.act]+'。'+w.job.thought+'\n'+w.journal.slice(0,3).map(e=>e.text).join('')
    if(view?.mode==='server')return '我还在等小世界同步过来。'
  }catch{return '暂时读不到我的小世界日记。'}
}

type Input={doc:SyncDocument;view?:SyncView|null;provider:string;allowModel:boolean;still:boolean;native:boolean;allowWeather?:boolean}
function role(view:SyncView|null|undefined,now:number){
  if(view?.mode!=='server')return 'local'
  if(!view.lastSync||now-view.lastSync>=45000||now<view.lastSync)return 'offline'
  return view.active?'owner':'observer'
}
function weatherReader(){
  let next=0,pending=false,status='',last:Weather|undefined
  return (w:World,allowed:boolean,now:number)=>{
    if(!allowed||!weatherEnabled()){
      next=0;last=undefined;delete w.weather
      return '实时天气已暂停'
    }
    if(!pending&&(now>=next||next-now>1800000)){
      pending=true
      status='正在更新天气'
      next=now+1800000
      void invoke<Omit<Weather,'at'>>('companion_weather').then(value=>{
        if(!next||!weatherEnabled())return
        last={...value,at:Date.now()}
        status=''
      }).catch(e=>{
        if(!next)return
        status=String(e)==='离线模式'?'离线模式':'天气更新失败'
        next=now+300000
      }).finally(()=>{pending=false})
    }
    w.weather=last
    return status
  }
}
function watchChannel(snapshot:()=>Snapshot|undefined){
  const channel=new BroadcastChannel(channelName)
  let until=0
  function send(){
    const value=snapshot()
    if(value&&performance.now()<until)channel.postMessage(value)
  }
  channel.onmessage=e=>{
    if(e.data!=='watch')return
    until=performance.now()+15000
    send()
  }
  return {send,close:()=>channel.close()}
}
export function worldLife(receive?:(view:SyncView)=>void){
  const readWeather=weatherReader()
  let id='',w:World|undefined,notice='',model='',pending=false,closed=false,news=''
  let token='',mode='',dirty=false,building:World['built'][number]|undefined
  let saving:Promise<void>|undefined,view:SyncView|null|undefined
  let latest:Snapshot|undefined,channel:ReturnType<typeof watchChannel>|undefined
  function load(input:Input,now:number){
    const {doc,view}=input
    const next=role(view,now),key=view?.world?.token??''
    if(doc.petId===id&&mode===next&&key===token&&w)return false
    id=doc.petId;mode=next;token=key;w=undefined;notice='';model='';news='';dirty=false;building=undefined
    if(view?.world){
      w=parseWorld(JSON.stringify(view.world.data))
      if(!w)throw Error('小世界存档无法识别，已暂停并保留原数据。')
    }else if(mode==='local'||mode==='owner'){
      const {saved,recovered}=loadWorld(id,localStorage)
      w=saved??createWorld(crypto.getRandomValues(new Uint32Array(1))[0],now,mindOf(doc))
      if(recovered)notice='已从上一次本机存档恢复。'
      dirty=true
    }
    return true
  }
  function persist(){
    if(!w)return false
    if(receive){
      if(saving){dirty=true;return false}
      const payload={petId:id,token,data:{...w,weather:undefined}}
      dirty=false
      saving=invoke<SyncView&{savedToken:string}>('companion_sync',{action:'world',payload}).then(view=>{
        if(closed)return
        token=view.savedToken
        notice=''
        receive(view)
      }).catch(async e=>{
        dirty=true
        notice='小世界暂未保存。'+String(e)
        try{const view=await invoke<SyncView>('companion_sync',{action:'status'});if(!closed)receive(view)}catch{}
      }).finally(()=>{saving=undefined})
      return true
    }
    try{
      saveWorld(id,w,localStorage)
      dirty=false
      if(notice.startsWith('本机空间'))notice=''
      return true
    }catch{dirty=true;notice='本机空间或存储权限不足，最新进度尚未保存。';return false}
  }
  async function flush(){
    await saving
    if(dirty&&w){
      if(notice.startsWith('小世界暂未保存'))throw Error(notice)
      persist()
      await saving
      if(dirty)throw Error(notice||'小世界暂未保存，请稍后重试。')
    }
  }
  async function plan(current:World,{doc,provider}:Input){
    pending=true
    model='正在想明天的计划'
    try{
      const {mood,personality}=mindOf(doc)
      const answer=await invoke<string>('companion_chat',{action:'worldPlan',payload:{
        provider,mood:Math.round(mood),personality,buildings:current.built.length,harvest:current.harvest,
        depth:current.depth,fish:current.bag.fish,friends:current.friends[0]+current.friends[1]}})
      if(closed||current!==w||mode==='owner'&&role(view,Date.now())!=='owner')return
      if(planner(id)!==provider){model='';return}
      if(!isWish(answer))throw Error()
      current.planned=answer
      model=''
      persist()
    }catch{if(current===w)model='模型暂不可用，按性格自主生活'}
    finally{pending=false}
  }
  function announce(doc:SyncDocument){
    if(!building)return
    news='我在小世界里建好了'+projects[building][0]+'！'
    void shareBuilding(doc,building).catch(()=>{
      if(id===doc.petId)notice='已保存小世界，但陪伴记录未完整写入。'
    })
    building=undefined
  }
  function tick(input:Input,now=Date.now()){
    const {doc,provider}=input
    if(closed||!doc.petId||saving)return
    view=input.view
    const mind=mindOf(doc)
    try{
      channel??=watchChannel(()=>latest)
      const first=load(input,now)
      const info={name:doc.brain?.config.petName||'企鹅',mood:mind.mood,still:input.still}
      if(!w){
        latest={...info,notice:'等待主设备同步小世界…',model:''}
        channel.send()
        return
      }
      const weatherStatus=readWeather(w,!!input.allowWeather&&input.native&&mode!=='offline',now)
      if(mode==='observer'||mode==='offline'||mode==='owner'&&now<w.stamp){
        const time=mode==='observer'?Math.max(w.time,Math.min(now,w.job.end-1)):w.time
        const reason=mode==='offline'?'等待服务器连接，进度已保留。':mode==='owner'?'本机时间落后，等待对时。':''
        latest={...info,world:{...w,time},notice:reason,weatherStatus,model:reason?'暂停推进':'正在旁观',
          storage:view?.worldPending?'本机待同步':'世界版本 '+view?.world?.revision}
        channel.send()
        return
      }
      if(!view?.worldPending&&!dirty)announce(doc)
      const before=w.built.length
      const changed=advance(w,now,mind)
      const enabled=input.native&&provider&&planner(id)===provider
      const due=enabled&&input.allowModel&&!pending&&!w.planned&&now-w.modelAt>=3600000
      const share=input.native&&!first&&w.built.length>before&&now-w.sharedAt>=dayLength
      if(due)w.modelAt=now
      if(share)w.sharedAt=now
      if((dirty||changed||due)&&persist()){
        if(due)void plan(w,input)
        if(share){
          building=w.built[w.built.length-1]
          if(mode==='local'&&!saving)announce(doc)
        }
      }
      latest={...info,world:w,notice,weatherStatus,
        storage:mode==='owner'?(saving||view?.worldPending?'待同步':'世界版本 '+view?.world?.revision):'本机存档',
        model:w.planned?'明日计划 · '+wishes[w.planned]:enabled?model||'模型规划已开启':'本地自主决策'}
    }catch(e){
      latest={name:'企鹅',notice:e instanceof Error?e.message:'无法读取本机小世界。',model:'',mood:0,still:true}
    }
    channel?.send()
  }
  function takeNews(){
    const line=news
    news=''
    return line
  }
  return {tick,flush,takeNews,close(){closed=true;channel?.close()}}
}
async function shareBuilding(doc:SyncDocument,project:World['built'][number]){
  const text='小世界 · 我自己建好了'+projects[project][0]+'。'
  const record=(action:string,payload:object)=>invoke('companion_sync',{action,payload})
  if(doc.brain?.config.moodEnabled!==false)
    await record('mood',{reason:text,delta:.5})
  if(doc.social?.enabled!==false&&!doc.memories.some(m=>m.text===text))
    await record('memory',{text})
}
