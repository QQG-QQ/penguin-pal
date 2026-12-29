import {keyframes,speechInput,type Segment} from './companionStream'
import {ref} from 'vue'
import {invoke} from '@tauri-apps/api/core'
import type {SyncView} from './companionSync'

type Clip={id:string;cid:number;creator?:string;published?:number;title:string;category:string}
const topics=['动物','自然','美食','旅行','手工','科普','科技','数码','运动','游戏','动画','舞蹈','搞笑','绘画']
export const browsing=ref(false),browseNote=ref(''),savingBrowse=ref(false)
export const continuing=ref<{pet:string;id:string;after:number}>()
export const currentTitle=ref('')
let session=0
export const watching=ref(false),blockReason=ref(""),clock=ref(Date.now())
const call=<T>(action:string,payload:unknown=null)=>invoke<T>('companion_chat',{action,payload})

export async function setBrowsing(value?:boolean){
  if(savingBrowse.value)return
  if(value===false)continuing.value=undefined
  savingBrowse.value=true
  const token=++session
  browsing.value=false
  try{
    if(value===undefined){
      watchPaused.value=localStorage.getItem('penguin-bili-paused')==='1'
      preferences.value=settings(JSON.parse(localStorage.getItem(settingsKey)??"{}"))
      hours.value=readHours(JSON.parse(localStorage.getItem(hoursKey)??"{}"))
    }
    const enabled=await call<boolean>(value===undefined?'biliStatus':'biliSet',value)
    if(token!==session)return
    browsing.value=enabled
    browseNote.value=enabled?'按计划挑选视频':'已关闭'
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
}
export function gapMinutes(start:number,end:number,perDay:number){
  const awake=(start-end+24)%24||24
  return Math.max(30,Math.floor(awake*60/Math.max(1,perDay)))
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
type Entry={at:number;status:'播放失败'|'已分析'|'已看分镜'|'中断'|'浏览';note:string;clip?:Picked;frames?:number;summary?:string;thought?:string;learned?:string}
type Progress={end:number;total:number;decoded:number;frames:number;parts:number;captions:number;speech:number;story:string;notes:string[]}
type Picked=Clip&{topic:string;at:number;progress?:Progress;manual?:boolean;autoResume?:boolean;after?:number}
export const progress=ref(''),viewingBlock=ref(''),watchPaused=ref(false)
export function pauseWatch(){
  watchPaused.value=!watchPaused.value
  localStorage.setItem('penguin-bili-paused',watchPaused.value?'1':'0')
  if(!watchPaused.value&&continuing.value)continuing.value.after=0
  if(watchPaused.value){session++;browseNote.value='已请求暂停，保留最近完成的分段'}
}
export function duration(ms:number){
  return Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+(ms%1000?'.'+String(ms%1000).padStart(3,'0'):'')
}
export function label(p:Progress){
  return duration(p.end)+' / '+duration(p.total)+' · '+Math.floor(100*p.end/p.total)+'% · '+p.parts+' 段 · 字幕 '+p.captions+' 段 · 听写 '+p.speech+' 段 · 仅画面 '+(p.parts-p.captions-p.speech)+' 段'
}

type Journal={entries:Entry[];retry?:number;day:string;count:number;rounds:number;last:number;seen:string[];queue:Picked[]}
let lastRequest=0
async function paced<T>(action:string,payload:unknown,active:()=>boolean){
  const delay=lastRequest+800+Math.random()*500-Date.now()
  if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay))
  if(!active())throw Error('已暂停')
  lastRequest=Date.now()
  return call<T>(action,payload)
}

type Impression={story?:string;summary?:string;learned?:string;feeling:string;vision:boolean;stance?:string;thought?:string}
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


const unavailable=/暂无公开播放源|没有可用的公开视频流|播放源时长不符|分P信息不匹配/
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
  state.queue=(state.queue??[]).filter((v:Picked)=>!!v.progress||now-v.at<7*86400000)
  for(const row of state.entries){
    if(row.status==='中断'&&row.clip&&unavailable.test(row.note))row.status='播放失败'
  }
  // Older journals saved the checkpoint but not the foreground interruption flag.
  for(const clip of state.queue){
    if(clip.manual!==undefined||!clip.progress)continue
    const last=state.entries.find(e=>e.clip?.id===clip.id)
    if(last?.status==='中断'&&/前台任务|内存不足/.test(last.note))clip.manual=true
  }
  return state
}

export function restoreWatch(pet:string){
  if(watching.value||!browsing.value)return
  const pending=diaryFor(pet)?.queue.find(v=>v.manual)
  if(!pending||!preferences.value.videos){continuing.value=undefined;return}
  if(continuing.value?.pet!==pet||continuing.value.id!==pending.id){
    continuing.value={pet,id:pending.id,after:pending.after||0}
  }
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
  if(watchPaused.value)return '已手动暂停，点击恢复观影后继续'
  if(doc.brain?.config?.moodEnabled===false)return '心情已关闭'
  if(continuing.value?.pet===doc.petId){
    if(continuing.value.after>now)return '等待重试 · '+new Date(continuing.value.after).toLocaleTimeString()
    return blockReason.value||'条件恢复后自动续看，约每 15 秒检查一次'
  }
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
  const when=next.getTime()===now?'现在可开始':next.toLocaleString()
  return [blockReason.value,limit?'今日额度已用完':'',videos?'自动观影':'仅浏览列表','下次机会 · '+when].filter(Boolean).join(' · ')
}

export async function checkBlock(){
  try{return await call<string>('biliBlock',preferences.value.videos?null:false)||''}catch(e){return String(e)}
}

// Keep titles and model prose out of synced conversation history, tool plans and cloud requests.
export function recall(id:string,input:string){
  const q=input.replace(/\s/g,'')
  if(!/b站|哔哩哔哩|bilibili/i.test(q)||!/(看|刷|逛|观影|观看记录)/.test(q)||
    !/(看完|什么|哪些|啥|过吗|了吗|视频吗|看了没|看过没|看没看|看过的|看了的|有没有|记录|历史|没看|学到|感受|看法)/.test(q)||
    /帮我|搜索|打开|推荐|代码|插件|我的|怎么|为什么|下载|去看一下/.test(q))return
  const state=journal(id)
  const day=new Date()
  if(q.includes('昨天'))day.setDate(day.getDate()-1)
  const rows=state.entries.filter(e=>e.clip&&['已分析','已看分镜'].includes(e.status)&&
    (!/今天|昨天/.test(q)||new Date(e.at).toDateString()===day.toDateString()))
  const pending=state.queue.find(v=>v.progress)
  const prefix=pending?.progress&&!/昨天|今天/.test(q)?'《'+pending.title+'》还没看完，'+label(pending.progress)+'。\n':''
  if(!rows.length)return prefix|| '这段时间没有可核实的 B 站观影记录。'+(state.queue.length?'目前有 '+state.queue.length+' 条候选，还没看完。':'')
  return prefix+'我根据可用的画面、字幕或听写分析。旧版抽样记录不代表看完。最近的记录有\n'+rows.slice(0,5).map(e=>
    [new Date(e.at).toLocaleString()+' 《'+e.clip!.title+'》',e.clip!.creator,e.clip!.id,e.note,e.summary,e.thought,e.learned].filter(Boolean).join(' · ')).join('\n')
}

async function analyzeSegment(active:()=>boolean,payload:object){
  while(active()){
    const result=await call<Impression|{deferred:true;reason?:string;busy?:boolean}|null>('biliImpression',payload)
    if(!result||!('deferred' in result))return result
    if(!result.busy)throw Error(result.reason||'观影暂停，等待模型空闲')
    browseNote.value='等待当前模型任务结束'
  }
  throw Error('已暂停，下次从最近完成的分段续看')
}

async function watchOne(clip:Picked,doc:SyncView['document'],active:()=>boolean,manual:boolean,save:()=>void){
  const previous=judgements(doc).get(clip.topic)
  const guard=()=>{if(!active())throw Error('已暂停，下次从最近完成的分段续看')}
  for(;;){
    guard()
    const old=clip.progress,from=old?.end??0
    progress.value=old?label(old):'正在读取时长'
    browseNote.value='读取视频 · '+clip.title
    const shot=await paced<Segment>('biliClip',{id:clip.id,cid:clip.cid,from,speech:true},active)
    guard()
    const {video,audio}=shot
    if(video.start!==from||video.end<=from||video.end>video.total||old&&old.total!==video.total)throw Error('时间轴不连续，保留上次进度')
    const p:Progress=old??{end:0,total:video.total,decoded:0,frames:0,parts:0,captions:0,speech:0,story:'',notes:[]}
    progress.value=label(p)
    const span=duration(from)+'–'+duration(video.end)
    browseNote.value='逐帧解码 · '+span+' · '+clip.title
    const {pace,image,decoded,frames}=await keyframes(video,preferences.value.frames,active)
    guard()
    let subtitles=shot.subtitles.join('\n'),source=shot.subtitleStatus
    if(!subtitles&&audio){
      browseNote.value='本机中文听写 · '+span
      try{
        const pcm=await speechInput(audio,from,video.end)
        guard()
        subtitles=await call<string>('biliSpeech',pcm)
        source+=subtitles?' · 本机听写':' · 未识别到清晰语音'
      }catch(e){source+=' · 听写不可用 · '+String(e)}
    }
    guard()
    if([...subtitles].length>4000)throw Error('本段字幕过长，未计入进度')
    const block=await checkBlock()
    if(block)throw Error(block)
    guard()
    browseNote.value='分析视频 · '+span+' · '+source
    const last=video.end===video.total
    const opinion=await analyzeSegment(active,{
      subtitles,manual,model:doc.brain?.config?.model,title:clip.title,story:p.story,last,
      previous:previous?previous.stance+' '+localThought(doc,previous.reason):'',
      image,personality:doc.pet.personality,topic:clip.topic+'，画面节奏'+pace
    })
    guard()
    if(!opinion?.vision&&!subtitles.trim())throw Error('当前模型需要字幕或清晰语音，本段未计入进度')
    if(!opinion?.summary?.trim())throw Error('未取得有依据的分段摘要，稍后重试')
    await call('biliReady')
    guard()
    const next:Progress={end:video.end,total:video.total,decoded:p.decoded+decoded,frames:p.frames+frames,
      parts:p.parts+1,captions:p.captions+Number(!!shot.subtitles.length),speech:p.speech+Number(!shot.subtitles.length&&!!subtitles),
      story:opinion.story||[p.story,opinion.summary].join(' ').trim().slice(-1100),
      notes:[...p.notes,span+' · '+source+' · '+opinion.summary].slice(-60)}
    clip.progress=next
    progress.value=label(next)
    if(!last){save();continue}
    const feeling=opinion.feeling
    const change=reflect(previous,opinion,clip.id)
    const reason=['B站片段',clip.topic,pace,feeling,change].filter(Boolean).join(' · ')
    const note='当前分 P 全程分析 · ' + (opinion.vision?'末段含画面':'末段依据文字')+' · '+label(next)+' · 解码 '+next.decoded+' 帧 · 提取 '+next.frames+' 个关键帧 · '+feeling
    const entry:Entry={at:Date.now(),clip,status:'已分析',frames:next.frames,note,
      summary:opinion.story||next.story,thought:opinion.thought,learned:opinion.learned}
    return {entry,reason,change,feeling}
  }
}

export async function browse(view:SyncView,available:()=>boolean,manual=false){
  if(!browsing.value||watchPaused.value||watching.value||!available())return
  if(viewingBlock.value){browseNote.value=viewingBlock.value;return}
  if(!manual)restoreWatch(view.document.petId)
  const doc=view.document,token=session,key='penguin-bili-'+doc.petId
  const active=()=>token===session&&browsing.value&&!viewingBlock.value&&available()
  const pref=settings(preferences.value)
  watching.value=true
  try{
    const now=Date.now(),state=journal(doc.petId,now)
    const save=(entry?:Entry)=>{
      if(entry){
        state.entries=[entry,...state.entries].slice(0,200)
        for(const row of state.entries.slice(20)){
          if(row.clip?.progress)row.clip.progress.notes=[]
        }
      }
      localStorage.setItem(key,JSON.stringify(state))
      revision.value++
    }
    if(doc.brain?.config?.moodEnabled===false){browseNote.value='心情已关闭';return}
    const resume=!manual&&continuing.value?.pet===doc.petId?continuing.value:undefined
    if(resume){
      const index=state.queue.findIndex(v=>v.id===resume.id)
      if(index<0||!pref.videos){continuing.value=undefined;return}
      if(index>0)state.queue.unshift(...state.queue.splice(index,1))
      if(now<resume.after)return
    }
    if(manual||resume){
      if(!pref.videos){browseNote.value='每日观看设为 0，仅浏览列表';return}
      const block=await checkBlock()
      if(block){browseNote.value=block;return}
      if(!active())return
    }else if(!pref.perDay||now<(state.retry||0)||pref.videos&&state.count>=pref.videos)return
    let clip:Picked|undefined
    const backups:Picked[]=[]
    try{
      if(manual||(!resume&&state.rounds<pref.perDay&&now>=nextList(state))){
        browseNote.value='正在浏览 B 站热门列表'
        if(!manual)state.last=now
        save()
        const list=await paced<Clip[]>('biliList',null,active)
        if(!active())throw Error('暂停选片')
        const failed=state.entries.filter(e=>e.status==='播放失败'&&now-e.at<3600000).map(e=>e.clip?.id||'')
        const ranked=rankClips(list,doc,[...state.seen,...failed,...state.queue.map(v=>v.id)])
        if(manual){
          const freshness=(v:Clip)=>v.published?1+1/(1+Math.max(0,now/1000-v.published)/86400):1
          ranked.sort((a,b)=>b.score*freshness(b)-a.score*freshness(a))
        }
        const picks=ranked.slice(0,manual?4:pref.topN).map(({id,cid,title,creator,category,topic})=>({id,cid,title,creator,category,topic,at:now}))
        if(manual){
          if(!picks.length){
            browseNote.value='已刷新 B 站热门列表，暂时没有符合兴趣的新视频'
            save({at:now,status:'浏览',note:browseNote.value})
            return
          }
          continuing.value=undefined
          backups.push(...picks.splice(1))
          state.queue.unshift({...picks[0],manual:true})
        }else{
          state.rounds++
          state.queue.push(...picks)
        }
        browseNote.value='浏览 '+list.length+' 条，新增 '+picks.length+' 条候选'
        save({at:now,status:'浏览',note:browseNote.value})
      }
      if(!pref.videos||!state.queue.length)return
      let result:Awaited<ReturnType<typeof watchOne>>
      let skipped=0
      for(;;){
        clip=state.queue[0]
        currentTitle.value=clip.title
        try{
          result=await watchOne(clip,doc,active,manual||!!resume,save)
          break
        }catch(error){
          if(!active()||!unavailable.test(String(error)))throw error
          state.queue.shift()
          skipped++
          const note=String(error).replace(/^Error: /,'')
          browseNote.value='《'+clip.title+'》播放失败 · '+note
          // A restored manual task has no in-memory shortlist. Refresh once on source failure.
          if(resume&&skipped===1){
            continuing.value=undefined
            save({at:Date.now(),status:'播放失败',clip,note})
            clip=undefined
            const fresh=await paced<Clip[]>('biliList',null,active)
            if(!active())return
            const excluded=state.entries.filter(e=>e.status==='播放失败'&&now-e.at<3600000).map(e=>e.clip?.id||'')
            const picks=rankClips(fresh,doc,[...state.seen,...excluded,...state.queue.map(v=>v.id)])
            backups.push(...picks.slice(0,3).map(v=>({...v,at:now})))
            const first=backups.shift()
            if(!first)return
            state.queue.unshift({...first,manual:true})
            save({at:Date.now(),status:'浏览',note:'续看片源失效，重新选片'})
            continue
          }
          const replacement=manual||resume?backups.shift():undefined
          if(replacement)state.queue.unshift({...replacement,manual:true})
          if(resume)continuing.value=undefined
          save({at:Date.now(),status:'播放失败',clip,note})
          // Never use an older queued video as a replacement for a manual refresh.
          if(!state.queue.length||skipped>=4||(manual||resume)&&!replacement)return
          if(!manual&&!resume&&state.queue[0].manual)return
        }
      }
      const {entry,reason,change,feeling}=result
      if(!active())throw Error('暂停观看')
      state.queue.shift()
      state.seen=[clip.id,...state.seen].slice(0,40)
      if(!manual&&(!resume||clip.autoResume))state.count++
      continuing.value=undefined
      state.retry=0
      save(entry)
      browseNote.value=(skipped?'已跳过 '+skipped+' 条不可播放视频 · ':'')+entry.status+' · '+clip.title+' · '+entry.note
      try{
        if(change&&entry.thought)rememberThought(doc,reason,entry.thought)
        await invoke('companion_sync',{action:'mood',payload:{delta:feeling&&feeling!=='喜欢'?0:0.5,reason}})
      }catch{browseNote.value+=' · 本机记录已保存，心情更新失败'}
    }catch(e){
      if(viewingBlock.value)e=Error(viewingBlock.value)
      if(!manual&&!clip&&token===session)state.last=0
      const waiting=!!clip&&browsing.value&&
        (watchPaused.value||/前台任务|内存不足|暂停|中断观影/.test(String(e)))
      if(waiting&&clip){
        if(!manual&&!resume)clip.autoResume=true
        clip.manual=true
        clip.after=Date.now()+10000
        continuing.value={pet:doc.petId,id:clip.id,after:clip.after}
      }else if(resume)continuing.value=undefined
      if(!waiting&&clip?.manual){
        if(clip.progress)clip.after=Date.now()+120000
        else clip.manual=false
      }
      if(!waiting&&clip&&state.queue.length>1&&(!clip.progress||String(e).includes('时间轴')))state.queue.push(state.queue.shift()!)
      if(!waiting&&!manual&&!resume)state.retry=Date.now()+120000
      const prior=state.entries[0]
      const repeated=waiting&&prior?.status==='中断'&&prior.clip?.id===clip?.id&&prior.note===String(e)
      save(repeated?undefined:{at:Date.now(),status:'中断',clip:clip?{...clip,progress:undefined}:undefined,note:String(e)})
      if(waiting&&clip){
        browseNote.value='《'+clip.title+'》 · '+String(e).replace(/^Error: /,'')+(watchPaused.value?'':' · 将自动续看')
        return
      }
      if(clip)throw '《'+clip.title+'》 · '+String(e)
      throw e
    }
  }catch(e){if(token===session)browseNote.value=String(e)}
  finally{
    if(currentTitle.value)await call('biliEnd').catch(()=>{})
    watching.value=false
    progress.value=''
    currentTitle.value=''
  }
}
