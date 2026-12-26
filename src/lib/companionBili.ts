import {ref} from 'vue'
import {invoke} from '@tauri-apps/api/core'
import type {SyncView} from './companionSync'

type Clip={id:string;cid:number;creator?:string;title:string;category:string}
const topics=['动物','自然','美食','旅行','手工','科普','科技','数码','运动','游戏','动画','舞蹈','搞笑','绘画']
export const browsing=ref(false),browseNote=ref(''),savingBrowse=ref(false)
let session=0
export const watching=ref(false),blockReason=ref(""),clock=ref(Date.now())
const call=<T>(action:string,payload:unknown=null)=>invoke<T>('companion_chat',{action,payload})

export async function setBrowsing(value?:boolean){
  if(savingBrowse.value)return
  savingBrowse.value=true
  const token=++session
  browsing.value=false
  try{
    if(value===undefined){
      preferences.value=settings(JSON.parse(localStorage.getItem(settingsKey)??"{}"))
      hours.value=readHours(JSON.parse(localStorage.getItem(hoursKey)??"{}"))
    }
    const enabled=await call<boolean>(value===undefined?'biliStatus':'biliSet',value)
    if(token!==session)return
    browsing.value=enabled
    browseNote.value=enabled?'等空闲时挑一段视频':'已关闭'
  }catch(e){browseNote.value=String(e)}
  finally{savingBrowse.value=false}
}

export function rankClips(list:Clip[],doc:SyncView['document'],seen:string[],random=Math.random){
  const mood=doc.brain?.emotions
  const lively=doc.pet.personality==='playful'||doc.pet.mood>=80||(mood&&mood.happy>mood.calm+5)
  const preferred=lively?topics.slice(8):doc.pet.personality==='quiet'?topics.slice(1,8):topics.slice(0,6)
  const history=doc.moodHistory.slice(-40).filter(m=>m.reason.startsWith('B站片段 · '))
  const ids=new Set(seen)
  const candidates=list.flatMap(v=>{
    if(ids.has(v.id)||!Number.isSafeInteger(v.cid)||typeof v.title!=='string'||typeof v.category!=='string')return []
    const topic=topics.find(t=>v.category?.includes(t))??topics.find(t=>v.title?.includes(t))
    if(!topic)return []
    ids.add(v.id)
    const matches=history.filter(m=>m.reason.startsWith('B站片段 · '+topic+' · '))
    const familiar=matches.filter(m=>m.reason.endsWith(lively?'轻快':'舒缓')).length
    const affinity=matches.reduce((sum,m)=>{
      const feeling=m.reason.split(' · ')[3]
      return sum+(feeling==='喜欢'?1:feeling==='不感兴趣'?-1:0)
    },0)
    const weight=Math.max(.25,1+Number(preferred.includes(topic))*2+Math.min(3,familiar+affinity))
    return [{...v,topic,score:random()**(1/weight)}]
  })
  return candidates.sort((a,b)=>b.score-a.score)
}

export const settingsKey='penguin-bili-settings'
export const limits={perDay:[0,10,1],topN:[1,20,4],videos:[0,6,2],frames:[4,30,9]} as const
type Option=keyof typeof limits
export function settings(raw:Partial<Record<Option,number>>={}){
  function read(key:Option){
    const [min,max,fallback]=limits[key],n=raw?.[key]
    return typeof n==='number'&&Number.isInteger(n)?Math.min(max,Math.max(min,n)):fallback
  }
  return {perDay:read('perDay'),topN:read('topN'),videos:read('videos'),frames:read('frames')}
}
export const preferences=ref(settings())
export function saveSettings(){
  preferences.value=settings(preferences.value)
  localStorage.setItem(settingsKey,JSON.stringify(preferences.value))
  hours.value=readHours(hours.value)
  localStorage.setItem(hoursKey,JSON.stringify(hours.value))
  session++
}
export function gapMinutes(start:number,end:number,perDay:number){
  const awake=(start-end+24)%24||24
  return Math.max(30,Math.floor(awake*60/Math.max(1,perDay)))
}

type Sheet={subtitles?:string[];subtitleStatus?:string;sheets:string[];cols:number;width:number;height:number;frames:[number,number][]}
export async function sampleClip(shot:Sheet,active:()=>boolean){
  const count=shot.frames.length,cols=Math.ceil(Math.sqrt(count))
  if(!count||count>30)throw Error('没有有效分镜')
  const canvas=document.createElement('canvas'),mini=document.createElement('canvas')
  const w=360,h=Math.min(640,Math.round(w*shot.height/shot.width))
  canvas.width=cols*w;canvas.height=Math.ceil(count/cols)*h
  mini.width=16;mini.height=9
  const ctx=canvas.getContext('2d'),small=mini.getContext('2d',{willReadFrequently:true})
  if(!ctx||!small)throw Error('无法读取视频画面')
  let previous:Uint8ClampedArray|undefined,changes=0,last=-1
  const image=new Image()
  for(const [i,[sheet,cell]] of shot.frames.entries()){
    if(last!==sheet){
      image.src='data:image/jpeg;base64,'+shot.sheets[sheet]
      await image.decode()
      last=sheet
    }
    if(!active())throw Error('暂停观看')
    const x=cell%shot.cols*shot.width,y=Math.floor(cell/shot.cols)*shot.height
    if(x+shot.width>image.naturalWidth||y+shot.height>image.naturalHeight)throw Error('分镜不完整')
    ctx.drawImage(image,x,y,shot.width,shot.height,i%cols*w,Math.floor(i/cols)*h,w,h)
    small.drawImage(image,x,y,shot.width,shot.height,0,0,16,9)
    const pixels=small.getImageData(0,0,16,9).data
    if(previous)for(let j=1;j<pixels.length;j+=4)changes+=Math.abs(previous[j]-pixels[j])
    previous=pixels
  }
  if(count<2)throw Error('分镜不足，无法判断节奏')
  return {pace:changes/((count-1)*144)>32?'轻快':'舒缓',image:canvas.toDataURL('image/jpeg').split(',')[1]}
}

export function paused(doc:SyncView['document'],hour:number){
  const cfg=doc.brain?.config
  if(cfg?.moodEnabled===false)return true
  const {to:start,from:end}=hours.value
  return start>end?hour>=start||hour<end:hour>=start&&hour<end
}

const hoursKey='penguin-bili-hours'
function readHours(raw?:{from?:number;to?:number}){
  const hour=(v:unknown,d:number)=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=23?v:d
  return {from:hour(raw?.from,8),to:hour(raw?.to,22)}
}
export const hours=ref(readHours())
type Entry={at:number;status:'已分析'|'已看分镜'|'中断'|'浏览';note:string;clip?:Picked;frames?:number;summary?:string;thought?:string;learned?:string}
type Picked=Clip&{topic:string;at:number}
type Journal={entries:Entry[];retry?:number;day:string;count:number;rounds:number;last:number;seen:string[];queue:Picked[]}
let lastRequest=0
async function paced<T>(action:string,payload:unknown,active:()=>boolean){
  const delay=lastRequest+800+Math.random()*500-Date.now()
  if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay))
  if(!active())throw Error('已暂停')
  lastRequest=Date.now()
  return call<T>(action,payload)
}

type Impression={summary?:string;learned?:string;feeling:string;vision:boolean;stance?:string;thought?:string}
type Judgement={topic:string;stance:string;stage:string;source:string;reason:string;at:number}
export function judgements(doc:SyncView['document']){
  const latest=new Map<string,Judgement>()
  for(const row of doc.moodHistory){
    const [prefix,topic,,feeling,stance,stage,source]=row.reason.split(' · ')
    if(prefix!=='B站片段'||!topics.includes(topic)||!feeling||!['静心观察','主动探索','分享快乐'].includes(stance)||
      !['初步判断','再次印证','修正看法','稳定倾向'].includes(stage)||!/^BV[a-zA-Z0-9]{10}$/.test(source))continue
    if((latest.get(topic)?.at??0)<=row.at)latest.set(topic,{topic,stance,stage,source,reason:row.reason,at:row.at})
  }
  return latest
}

export function reflect(previous:Judgement|undefined,opinion:Impression|null,source:string){
  if(!opinion?.stance||!opinion.thought||previous?.source===source||opinion.feeling==='不感兴趣')return
  const stage=!previous?'初步判断':previous.stance!==opinion.stance?'修正看法':
    ['再次印证','稳定倾向'].includes(previous.stage)?'稳定倾向':'再次印证'
  return [opinion.stance,stage,source].join(' · ')
}

export function localThought(doc:SyncView['document'],reason:string){
  try{return JSON.parse(localStorage.getItem('penguin-reflections-'+doc.petId)??'{}')[reason]??''}
  catch{return ''}
}

function rememberThought(doc:SyncView['document'],reason:string,thought:string){
  const key='penguin-reflections-'+doc.petId
  const history=JSON.parse(localStorage.getItem(key)??'{}')
  const keep=doc.moodHistory.filter(row=>history[row.reason]).map(row=>[row.reason,history[row.reason]])
  localStorage.setItem(key,JSON.stringify({...Object.fromEntries(keep),[reason]:thought}))
}


const revision=ref(0)
export function journal(id:string,now=Date.now()):Journal{
  void revision.value
  let state:Journal
  try{state=JSON.parse(localStorage.getItem('penguin-bili-'+id)??'{}')}catch{throw Error('本机浏览记录无效')}
  if(!state||typeof state!=='object'||Array.isArray(state)||[state.queue,state.entries,state.seen].some(v=>v!=null&&!Array.isArray(v)))throw Error('本机浏览记录无效')
  const day=new Date(now).toDateString()
  if(state.day!==day)Object.assign(state,{day,count:0,rounds:0})
  state.rounds??=0
  state.seen??=[]
  state.entries??=[]
  state.queue=(state.queue??[]).filter((v:Picked)=>now-v.at<7*86400000)
  return state
}

function nextList(state:Journal){
  const {to,from}=hours.value
  return (state.last||0)+gapMinutes(to,from,preferences.value.perDay)*60000
}

export function diaryFor(id:string){
  try{return journal(id)}catch{return null}
}

export function schedule(doc:SyncView['document'],now=clock.value){
  if(!browsing.value)return '浏览已关闭'
  if(doc.brain?.config?.moodEnabled===false)return '心情已关闭'
  const {perDay,videos}=preferences.value
  if(!perDay)return '每日浏览次数为 0，自动浏览已暂停'
  const state=diaryFor(doc.petId)
  if(!state)return "本机浏览记录无效"
  const queued=videos>0&&state.queue.length>0
  const tomorrow=new Date(now)
  tomorrow.setHours(24,0,0,0)
  const limit=videos>0&&state.count>=videos||!queued&&state.rounds>=perDay
  const next=new Date(Math.max(now,state.retry||0,limit?tomorrow.getTime():0,queued?0:nextList(state)))
  if(paused(doc,next.getHours())){
    if(next.getHours()>=hours.value.from)next.setDate(next.getDate()+1)
    next.setHours(hours.value.from,0,0,0)
  }
  const when=next.getTime()===now?'空闲即可开始':next.toLocaleString()
  return [blockReason.value,limit?'今日额度已用完':'',videos?'自动观影':'仅浏览列表','下次机会 · '+when].filter(Boolean).join(' · ')
}

export async function checkBlock(){
  try{return await call<string>('biliBlock')||''}catch(e){return String(e)}
}

// Keep titles and model prose out of synced conversation history, tool plans and cloud requests.
export function recall(id:string,input:string){
  const q=input.replace(/\s/g,'')
  if(!/b站|哔哩哔哩|bilibili/i.test(q)||!/(看|刷|逛|观影|观看记录)/.test(q)||
    !/(什么|哪些|啥|过吗|了吗|视频吗|看了没|看过没|看没看|看过的|看了的|有没有|记录|历史|没看|学到|感受|看法)/.test(q)||
    /帮我|搜索|打开|推荐|代码|插件|我的|怎么|为什么|下载|去看一下/.test(q))return
  const state=journal(id)
  const day=new Date()
  if(q.includes('昨天'))day.setDate(day.getDate()-1)
  const rows=state.entries.filter(e=>e.clip&&['已分析','已看分镜'].includes(e.status)&&
    (!/今天|昨天/.test(q)||new Date(e.at).toDateString()===day.toDateString()))
  if(!rows.length)return '这段时间没有可核实的 B 站观影记录。'+(state.queue.length?'目前有 '+state.queue.length+' 条候选，还没看完。':'')
  return '我看的是抽样分镜和可用字幕。最近的记录有\n'+rows.slice(0,5).map(e=>
    [new Date(e.at).toLocaleString()+' 《'+e.clip!.title+'》',e.clip!.creator,e.clip!.id,e.note,e.summary,e.thought,e.learned].filter(Boolean).join(' · ')).join('\n')
}

async function watchOne(clip:Picked,doc:SyncView['document'],active:()=>boolean,manual:boolean){
  browseNote.value='正在读取分镜 · '+clip.title
  const shot=await paced<Sheet>('biliClip',{id:clip.id,cid:clip.cid,frames:preferences.value.frames},active)
  if(!active())throw Error('暂停观看')
  const {pace,image}=await sampleClip(shot,active)
  if(!active())throw Error('暂停观看')
  browseNote.value='正在本机分析 · '+clip.title
  const previous=judgements(doc).get(clip.topic)
  const opinion=await call<Impression|{deferred:true;reason?:string}|null>('biliImpression',{
    subtitles:shot.subtitles?.join('\n')??'',manual,
    previous:previous?previous.stance+' '+localThought(doc,previous.reason):'',
    image,personality:doc.pet.personality,topic:clip.topic+'，画面节奏'+pace
  })
  if(opinion&&'deferred' in opinion)throw Error(opinion.reason||'前台任务优先，稍后重试')
  await call('biliReady')
  if(!active())throw Error('暂停观看')
  const feeling=opinion?.feeling
  const change=reflect(previous,opinion,clip.id)
  const reason=['B站片段',clip.topic,pace,feeling,change].filter(Boolean).join(' · ')
  const analyzed=!!(opinion?.summary||opinion?.thought||opinion?.learned)
  const note=[pace,shot.subtitleStatus??'无字幕',shot.frames.length+' 帧',analyzed?(opinion?.vision?'视觉模型':'文本模型'):'仅提取节奏，未获得有效内容分析',feeling].filter(Boolean).join(' · ')
  const entry:Entry={at:Date.now(),clip,status:analyzed?'已分析':'已看分镜',frames:shot.frames.length,note,
    summary:opinion?.summary,thought:opinion?.thought,learned:opinion?.learned}
  return {entry,reason,change,feeling}
}

export async function browse(view:SyncView,available:()=>boolean,manual=false){
  if(!browsing.value||watching.value||!available())return
  const doc=view.document,token=session,key='penguin-bili-'+doc.petId
  const active=()=>token===session&&browsing.value&&available()
  const pref=settings(preferences.value)
  watching.value=true
  try{
    const now=Date.now(),state=journal(doc.petId,now)
    const save=(entry?:Entry)=>{
      if(entry)state.entries=[entry,...state.entries].slice(0,200)
      localStorage.setItem(key,JSON.stringify(state))
      revision.value++
    }
    if(doc.brain?.config?.moodEnabled===false){browseNote.value='心情已关闭';return}
    if(manual){
      if(!pref.videos){browseNote.value='每日观看设为 0，仅浏览列表';return}
      const block=await checkBlock()
      if(block){browseNote.value=block;return}
      if(!active())return
    }else if(!pref.perDay||now<(state.retry||0)||pref.videos&&state.count>=pref.videos)return
    let clip:Picked|undefined
    try{
      if(manual?!state.queue.length:state.rounds<pref.perDay&&now>=nextList(state)){
        browseNote.value='正在浏览 B 站热门列表'
        if(!manual)state.last=now
        save()
        const list=await paced<Clip[]>('biliList',null,active)
        if(!active())throw Error('暂停选片')
        const picks=rankClips(list,doc,[...state.seen,...state.queue.map(v=>v.id)]).slice(0,pref.topN)
        if(!manual)state.rounds++
        state.queue.push(...picks.map(({id,cid,title,creator,category,topic})=>({id,cid,title,creator,category,topic,at:now})))
        browseNote.value='浏览 '+list.length+' 条，新增 '+picks.length+' 条候选'
        save({at:now,status:'浏览',note:browseNote.value})
      }
      if(!pref.videos||!state.queue.length)return
      clip=state.queue[0]
      const {entry,reason,change,feeling}=await watchOne(clip,doc,active,manual)
      if(!active())throw Error('暂停观看')
      state.queue.shift()
      state.seen=[clip.id,...state.seen].slice(0,40)
      if(!manual)state.count++
      state.retry=0
      save(entry)
      browseNote.value=entry.status+' · '+clip.title+' · '+entry.note
      try{
        if(change&&entry.thought)rememberThought(doc,reason,entry.thought)
        await invoke('companion_sync',{action:'mood',payload:{delta:feeling&&feeling!=='喜欢'?0:0.5,reason}})
      }catch{browseNote.value+=' · 本机记录已保存，心情更新失败'}
    }catch(e){
      if(!manual&&!clip&&token===session)state.last=0
      if(clip&&state.queue.length>1)state.queue.push(state.queue.shift()!)
      state.retry=Date.now()+120000
      save({at:Date.now(),status:'中断',clip,note:String(e)})
      throw e
    }
  }catch(e){if(token===session)browseNote.value=String(e)}
  finally{watching.value=false}
}
