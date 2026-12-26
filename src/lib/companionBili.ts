import {ref} from 'vue'
import {invoke} from '@tauri-apps/api/core'
import type {SyncView} from './companionSync'

type Clip={id:string;cid:number;title:string;category:string}
const topics=['动物','自然','美食','旅行','手工','科普','科技','数码','运动','游戏','动画','舞蹈','搞笑','绘画']
export const browsing=ref(false),browseNote=ref(''),savingBrowse=ref(false)
let session=0, running=false
const call=<T>(action:string,payload:unknown=null)=>invoke<T>('companion_chat',{action,payload})

export async function setBrowsing(value?:boolean){
  if(savingBrowse.value)return
  savingBrowse.value=true
  const token=++session
  browsing.value=false
  try{
    if(value===undefined)preferences.value=settings(JSON.parse(localStorage.getItem(settingsKey)??"{}"))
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
  const start=cfg?.quietStart??22,end=cfg?.quietEnd??8
  return start>end?hour>=start||hour<end:hour>=start&&hour<end
}

type Picked=Clip&{topic:string;at:number}
type Journal={day:string;count:number;rounds:number;last:number;seen:string[];queue:Picked[]}
let lastRequest=0
async function paced<T>(action:string,payload:unknown,active:()=>boolean){
  const delay=lastRequest+800+Math.random()*500-Date.now()
  if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay))
  if(!active())throw Error('已暂停')
  lastRequest=Date.now()
  return call<T>(action,payload)
}

type Impression={feeling:string;vision:boolean;stance?:string;thought?:string}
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

async function watchOne(clip:Picked,doc:SyncView['document'],active:()=>boolean){
  const shot=await paced<Sheet>('biliClip',{id:clip.id,cid:clip.cid,frames:preferences.value.frames},active)
  if(!active())return
  const {pace,image}=await sampleClip(shot,active)
  if(!active())return
  const previous=judgements(doc).get(clip.topic)
  const opinion=await call<Impression|{deferred:true}|null>('biliImpression',{
    subtitles:shot.subtitles?.join('\n')??'',
    previous:previous?previous.stance+' '+localThought(doc,previous.reason):'',
    image,personality:doc.pet.personality,topic:clip.topic+'，画面节奏'+pace
  }).catch(()=>null)
  if(!active()||(opinion&&'deferred' in opinion))return
  await call('biliReady')
  if(!active())return
  const feeling=opinion?.feeling
  const revision=reflect(previous,opinion,clip.id)
  const reason=['B站片段',clip.topic,pace,feeling,revision].filter(Boolean).join(' · ')
  await invoke('companion_sync',{action:'mood',payload:{delta:feeling&&feeling!=='喜欢'?0:0.5,reason}})
  if(revision&&opinion?.thought)rememberThought(doc,reason,opinion.thought)
  return reason+' · '+(shot.subtitleStatus??'无字幕')+' · '+shot.frames.length+' 帧 · '+(opinion?.vision?'视觉模型':opinion?'文本模型':'画面节奏')+' · '+clip.title
}

export async function browse(view:SyncView,available:()=>boolean){
  if(!browsing.value||running||!available())return
  const doc=view.document,token=session,key='penguin-bili-'+doc.petId
  const active=()=>token===session&&browsing.value&&available()
  const pref=settings(preferences.value)
  running=true
  try{
    const now=Date.now(),day=new Date(now).toDateString()
    const state:Journal=JSON.parse(localStorage.getItem(key)??'{}')
    if(!state||typeof state!=='object'||Array.isArray(state))throw Error('本机浏览记录无效')
    if(state.day!==day)Object.assign(state,{day,count:0,rounds:0})
    state.rounds??=0
    state.seen??=[]
    state.queue=(state.queue??[]).filter(v=>now-v.at<7*86400000)
    const save=()=>localStorage.setItem(key,JSON.stringify(state))
    const cfg=doc.brain?.config
    const gap=gapMinutes(cfg?.quietStart??22,cfg?.quietEnd??8,pref.perDay)
    if(state.rounds<pref.perDay&&(!state.last||now-state.last>=gap*60000)){
      state.last=now
      save()
      const list=await paced<Clip[]>('biliList',null,active)
      if(!active())return
      const picks=rankClips(list,doc,[...state.seen,...state.queue.map(v=>v.id)]).slice(0,pref.topN)
      if(picks.length){
        state.rounds++
        state.queue.push(...picks.map(({id,cid,title,category,topic})=>({id,cid,title,category,topic,at:now})))
        save()
        browseNote.value='这次刷到 '+picks.length+' 条，尚未观看'
      }else browseNote.value='暂时没找到感兴趣的新视频'
    }
    if(!pref.perDay||state.count>=pref.videos||!state.queue.length)return
    const clip=state.queue.shift()!
    save()
    const note=await watchOne(clip,doc,active)
    if(!note){state.queue.unshift(clip);save();return}
    state.seen=[clip.id,...state.seen].slice(0,40)
    state.count++
    save()
    if(active())browseNote.value=note
  }catch(e){if(token===session)browseNote.value=String(e)}
  finally{running=false}
}
