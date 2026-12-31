import {projects,type World} from './companionWorld'
import {abyssStages,outcomeMeta} from './worldAbyssData'
import type {SyncDocument} from './companionSync'
import {catalog,eventRegion,phases,regionNames,risky} from './worldEventData'
import {regions} from './worldMap'
import {personName} from './worldPopulation'

export type WorldCategory='建造'|'远行'|'探索'|'田园'|'垂钓'|'社交'|'生活'|'见闻'
export type WorldTone='舒缓'|'轻快'|'波折'

export interface WorldSyncItem {
  key:string
  kind:'highlight'|'digest'
  category:WorldCategory
  tone:WorldTone
  delta:number
  moodReason:string
  memoryText:string
  bubble?:string
}

export interface WorldSnapshot {
  built:number
  wild:number
  collection:number
  visited:boolean[]
  friendTiers:number[]
  journalAt:number
  heardKey:string
  abyssStage?:string
  abyssOutcome?:string
  abyssTamed?:number
  abyssFallen?:number
  abyssDestroyed?:boolean
}

export interface BridgeState {
  realDay:string
  highlightsToday:number
  digestsToday:number
  lastHighlightReal:number
  lastDigestReal:number
  lastJournalAt:number
  seenKeys:string[]
  pendingHighlights:WorldSyncItem[]
  pendingRoutine:string[]
}

const syncChannel='penguin-pal-world-v1'
const syncKey=syncChannel+':mindSync'
const stateKey=(id:string)=>syncChannel+':bridge:'+id
const highlightCooldown=3*60000
const digestCooldown=4*3600000
const maxHighlightsPerDay=6
const maxDigestsPerDay=3
const maxSeenKeys=160
const maxPendingHighlights=8
const maxPendingRoutine=12
const friendMilestones=[5,15,30]
const validCategories=new Set<WorldCategory>(['建造','远行','探索','田园','垂钓','社交','生活','见闻'])
const validTones=new Set<WorldTone>(['舒缓','轻快','波折'])

export function worldMindSyncEnabled(storage:Storage|undefined=typeof localStorage!=='undefined'?localStorage:undefined){
  try{return storage?.getItem(syncKey)!=='off'}catch{return true}
}

export function setWorldMindSync(on:boolean,storage:Storage|undefined=typeof localStorage!=='undefined'?localStorage:undefined){
  storage?.setItem(syncKey,on?'on':'off')
}

function dayStamp(now:number){
  const d=new Date(now)
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}

function emptyState(now:number):BridgeState{
  return {
    realDay:dayStamp(now),
    highlightsToday:0,
    digestsToday:0,
    lastHighlightReal:0,
    lastDigestReal:0,
    lastJournalAt:0,
    seenKeys:[],
    pendingHighlights:[],
    pendingRoutine:[]
  }
}

function validPendingItem(value:unknown):value is WorldSyncItem{
  if(!value||typeof value!=='object')return false
  const item=value as Partial<WorldSyncItem>
  return typeof item.key==='string'&&item.key.length>0
    &&(item.kind==='highlight'||item.kind==='digest')
    &&validCategories.has(item.category as WorldCategory)
    &&validTones.has(item.tone as WorldTone)
    &&typeof item.delta==='number'&&Number.isFinite(item.delta)
    &&typeof item.moodReason==='string'&&typeof item.memoryText==='string'
}

export function loadBridgeState(id:string,now:number,storage:Storage|undefined=typeof localStorage!=='undefined'?localStorage:undefined):BridgeState{
  const fallback=emptyState(now)
  try{
    const raw=storage?.getItem(stateKey(id))
    if(!raw)return fallback
    const parsed=JSON.parse(raw) as Partial<BridgeState>
    const state:BridgeState={
      realDay:typeof parsed.realDay==='string'?parsed.realDay:fallback.realDay,
      highlightsToday:Number.isSafeInteger(parsed.highlightsToday)?Math.max(0,parsed.highlightsToday!):0,
      digestsToday:Number.isSafeInteger(parsed.digestsToday)?Math.max(0,parsed.digestsToday!):0,
      lastHighlightReal:Number.isSafeInteger(parsed.lastHighlightReal)?Math.max(0,parsed.lastHighlightReal!):0,
      lastDigestReal:Number.isSafeInteger(parsed.lastDigestReal)?Math.max(0,parsed.lastDigestReal!):0,
      lastJournalAt:Number.isSafeInteger(parsed.lastJournalAt)?Math.max(0,parsed.lastJournalAt!):0,
      seenKeys:Array.isArray(parsed.seenKeys)?parsed.seenKeys.filter(x=>typeof x==='string').slice(-maxSeenKeys):[],
      pendingHighlights:Array.isArray(parsed.pendingHighlights)?parsed.pendingHighlights.filter(validPendingItem).slice(-maxPendingHighlights):[],
      pendingRoutine:Array.isArray(parsed.pendingRoutine)?parsed.pendingRoutine.filter(x=>typeof x==='string').slice(-maxPendingRoutine):[]
    }
    rollDay(state,now)
    return state
  }catch{
    return fallback
  }
}

export function saveBridgeState(id:string,state:BridgeState,storage:Storage|undefined=typeof localStorage!=='undefined'?localStorage:undefined){
  try{
    storage?.setItem(stateKey(id),JSON.stringify({
      ...state,
      seenKeys:state.seenKeys.slice(-maxSeenKeys),
      pendingHighlights:state.pendingHighlights.slice(-maxPendingHighlights),
      pendingRoutine:state.pendingRoutine.slice(-maxPendingRoutine)
    }))
  }catch{}
}

function rollDay(state:BridgeState,now:number){
  const today=dayStamp(now)
  if(state.realDay!==today){
    state.realDay=today
    state.highlightsToday=0
    state.digestsToday=0
  }
}

function syncPaceFromDoc(state:BridgeState,doc:SyncDocument|undefined,now:number){
  const history=doc?.moodHistory
  if(!Array.isArray(history)||!history.length)return
  const today=dayStamp(now)
  let sharedHighlights=0,sharedDigests=0
  for(const row of history){
    if(typeof row?.reason!=='string'||!row.reason.startsWith('小世界 · '))continue
    const at=typeof row.at==='number'&&Number.isFinite(row.at)?row.at:0
    if(!at||at>now)continue
    const isDigest=row.reason.includes('近期小世界日常：')||row.reason.includes('离线这段时间在小世界')
    if(isDigest){
      if(at>state.lastDigestReal)state.lastDigestReal=at
      if(dayStamp(at)===today)sharedDigests++
    }else{
      if(at>state.lastHighlightReal)state.lastHighlightReal=at
      if(dayStamp(at)===today)sharedHighlights++
    }
  }
  state.highlightsToday=Math.max(state.highlightsToday,sharedHighlights)
  state.digestsToday=Math.max(state.digestsToday,sharedDigests)
}

function friendTier(score:number){
  let tier=0
  for(const mark of friendMilestones)if(score>=mark)tier++
  return tier
}

function heardKey(w:World){
  const top=w.events?.heard[0]
  return top?`${top.id}:${top.phase}`:''
}

export function captureWorldSnapshot(w:World):WorldSnapshot{
  return {
    built:w.built.length,
    wild:w.wild?.length??0,
    collection:w.collection.length,
    visited:w.lands.map(l=>l.visits>0),
    friendTiers:w.friends.map(friendTier),
    journalAt:w.journal[0]?.at??0,
    heardKey:heardKey(w),
    abyssStage:w.abyss?.stage,
    abyssOutcome:w.abyss?.outcome,
    abyssTamed:w.abyss?.pet.tamed.length??0,
    abyssFallen:w.abyss?.pet.fallenFriends.length??0,
    abyssDestroyed:w.abyss?.pet.ranchDestroyed??false
  }
}

function cleanLine(text:string,limit=72){
  return text.replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').trim().slice(0,limit)
}

function classifyJournal(text:string,act?:World['job']['act']):{category:WorldCategory;tone:WorldTone;delta:number}{
  if(/没见到|没能去找|没有遇到熟人/.test(text))return {category:'社交',tone:'波折',delta:-0.3}
  if(/聊了一会儿|聊了会儿天|集会上交换了纪念章/.test(text))return {category:'社交',tone:'轻快',delta:0.5}
  if(/退票|受阻|失败|落空|灾害|洪|火|风灾|塌方|缺|不够|疲惫|离世|摧毁|攻陷|倒退|负伤|流亡/.test(text))
    return {category:/退票|受阻/.test(text)?'远行':'见闻',tone:'波折',delta:-0.5}
  if(/建好|修好|翻新|装饰|布置/.test(text))
    return {category:'建造',tone:'轻快',delta:0.6}
  if(/到达|前往|抵达|车票|渡轮|列车|飞艇|远行|启程|扎营/.test(text))
    return {category:'远行',tone:'轻快',delta:0.5}
  if(/发现|物种|矿|宝藏|考察|热气球|坐骑|跟着我一起生活|限猎/.test(text))
    return {category:'探索',tone:'轻快',delta:0.5}
  if(/钓|鱼/.test(text)||act==='fish')
    return {category:'垂钓',tone:'舒缓',delta:0.4}
  if(/菜|浇水|收获|耕|牧|鸡蛋|牛奶/.test(text)||act==='farm'||act==='feed')
    return {category:'田园',tone:'舒缓',delta:0.4}
  if(/邻居|拜访|节日|聚会|帮忙|市集|交易/.test(text)||act==='visit'||act==='trade')
    return {category:'社交',tone:'轻快',delta:0.5}
  return {category:'生活',tone:'舒缓',delta:0.4}
}

function formatMood(category:WorldCategory,tone:WorldTone,summary:string){
  return `小世界 · ${category} · ${tone} · ${cleanLine(summary,90)}`
}

function rememberKey(state:BridgeState,key:string){
  if(state.seenKeys.includes(key))return false
  state.seenKeys.push(key)
  if(state.seenKeys.length>maxSeenKeys)state.seenKeys.splice(0,state.seenKeys.length-maxSeenKeys)
  return true
}

function makeHighlight(
  key:string,
  category:WorldCategory,
  tone:WorldTone,
  delta:number,
  summary:string,
  memoryText:string,
  bubble?:string
):WorldSyncItem{
  return {
    key,
    kind:'highlight',
    category,
    tone,
    delta,
    moodReason:formatMood(category,tone,summary),
    memoryText,
    bubble
  }
}

function collectHighlightCandidates(prev:WorldSnapshot,w:World):WorldSyncItem[]{
  const list:WorldSyncItem[]=[]
  for(let i=prev.built;i<w.built.length;i++){
    const project=w.built[i]
    const name=projects[project]?.[0]??project
    list.push(makeHighlight(
      `built:${project}`,
      '建造',
      '轻快',
      0.6,
      `我自己建好了${name}`,
      `小世界 · 我自己建好了${name}。`,
      `我在小世界里建好了${name}！`
    ))
  }
  for(let i=0;i<w.lands.length;i++){
    if(w.lands[i].visits>0&&!prev.visited[i]){
      const name=regions[i]?.name??`第${i+1}区`
      list.push(makeHighlight(
        `land:${i}`,
        '远行',
        '轻快',
        0.6,
        `第一次到达了${name}`,
        `【近况】小世界 · 第一次到达${name}，在地图上留下了足迹。`
      ))
    }
  }
  const wild=w.wild??[]
  for(let i=prev.wild;i<wild.length;i++){
    const name=wild[i]
    list.push(makeHighlight(
      `wild:${name}`,
      '探索',
      '轻快',
      0.5,
      `在野外发现了「${name}」`,
      `【近况】小世界 · 第一次在野外发现了「${name}」。`
    ))
  }
  for(let i=prev.collection;i<w.collection.length;i++){
    const name=w.collection[i]
    list.push(makeHighlight(
      `col:${name}`,
      '探索',
      '轻快',
      0.5,
      `收集到了「${name}」`,
      `【近况】小世界 · 收集到了「${name}」。`
    ))
  }
  for(let i=0;i<w.friends.length;i++){
    const tier=friendTier(w.friends[i])
    if(tier>(prev.friendTiers[i]??0)){
      const key=w.society.registry?.rows[i]?.[0]??i
      const neighbor=personName(key)
      const level=tier>=3?'成了挚友':tier===2?'越来越熟络':'成了好朋友'
      list.push(makeHighlight(
        `friend:${key}:${tier}`,
        '社交',
        '轻快',
        0.5,
        `和${neighbor}${level}`,
        `【近况】小世界 · 和邻居${neighbor}${level}。`
      ))
    }
  }
  const topHeard=w.events?.heard[0]
  if(topHeard&&`${topHeard.id}:${topHeard.phase}`!==prev.heardKey&&topHeard.phase>0){
    const info=catalog[topHeard.kind]
    if(info){
      const place=regionNames[eventRegion(topHeard.p)]??'远方'
      const bad=risky(topHeard.kind)
      const detail=topHeard.detail?`，${topHeard.detail}`:''
      const summary=`${place}发生${info.name}（${phases[topHeard.phase]}）${detail}`
      list.push(makeHighlight(
        `heard:${topHeard.id}:${topHeard.phase}`,
        '见闻',
        bad?'波折':'轻快',
        bad?-0.4:0.5,
        summary,
        `【近况】小世界见闻 · ${cleanLine(summary,120)}。`
      ))
    }
  }
  const ab=w.abyss
  if(ab){
    if(prev.abyssStage&&ab.stage!==prev.abyssStage){
      const stageName=abyssStages.find(s=>s.id===ab.stage)?.name??ab.stage
      list.push(makeHighlight(
        `abyss:stage:${ab.stage}`,
        '见闻',
        '波折',
        -0.5,
        `地底苏醒演化至「${stageName}」`,
        `【近况】小世界深渊 · 地底苏醒自然演化进入「${stageName}」。`
      ))
    }
    if(prev.abyssOutcome&&ab.outcome!==prev.abyssOutcome&&ab.outcome!=='evolving'){
      const meta=outcomeMeta[ab.outcome]
      list.push(makeHighlight(
        `abyss:outcome:${ab.outcome}`,
        '见闻',
        ab.outcome==='coexistence'||ab.outcome==='surface_suppressed'||ab.outcome==='continental_grid'?'轻快':'波折',
        ab.outcome==='coexistence'||ab.outcome==='surface_suppressed'||ab.outcome==='continental_grid'?0.6:-0.6,
        `世界进入「${meta.name}」格局`,
        `【近况】小世界深渊 · 世界自然演化出「${meta.name}」：${meta.summary}。`
      ))
    }
    if(prev.abyssFallen!==undefined&&ab.pet.fallenFriends.length>prev.abyssFallen){
      const n=ab.pet.fallenFriends.length
      list.push(makeHighlight(
        `abyss:fallen:${n}`,
        '社交',
        '波折',
        -1.2,
        '熟识的伙伴在深渊灾变中离世，心里很难过',
        `【近况】小世界深渊 · 熟识的伙伴在灾变中离世，留下了挥之不去的难过与怀念。`
      ))
    }
    if(prev.abyssDestroyed===false&&ab.pet.ranchDestroyed){
      list.push(makeHighlight(
        `abyss:ranch-lost:${ab.day}`,
        '生活',
        '波折',
        -1.0,
        '牧场防线被怪物摧毁，负伤流亡寻找新住所',
        `【近况】小世界深渊 · 牧场在怪物袭击中被毁，负伤休养并踏上流亡重建之路。`
      ))
    }else if(prev.abyssDestroyed===true&&!ab.pet.ranchDestroyed){
      list.push(makeHighlight(
        `abyss:ranch-rebuilt:${ab.day}`,
        '建造',
        '轻快',
        0.9,
        '重返故土并初步重建起牧场防线',
        `【近况】小世界深渊 · 熬过流亡后重返故土，重新建起了牧场防线。`
      ))
    }
    if(prev.abyssTamed!==undefined&&ab.pet.tamed.length>prev.abyssTamed){
      const newest=ab.pet.tamed[ab.pet.tamed.length-1]
      if(newest){
        list.push(makeHighlight(
          `abyss:tame:${newest.id}`,
          '探索',
          '轻快',
          0.7,
          `收养了温顺的地底生物「${newest.name}」`,
          `【近况】小世界深渊 · 收养并驯化了地底生物「${newest.name}」。`
        ))
      }
    }
  }
  const freshEntries=w.journal.filter(e=>e.at>prev.journalAt)
  for(const entry of freshEntries){
    if(!entry.important)continue
    if(/建好了|第一次到达|第一次发现了/.test(entry.text))continue
    const judged=classifyJournal(entry.text,w.job.act)
    const snippet=cleanLine(entry.text,64)
    list.push(makeHighlight(
      `journal:${entry.at}:${snippet.slice(0,16)}`,
      judged.category,
      judged.tone,
      judged.delta,
      snippet,
      `【近况】小世界 · ${snippet}`
    ))
  }
  return list
}

function summarizeRoutine(lines:string[],w:World):WorldSyncItem{
  const picked=lines.slice(-4).map(s=>cleanLine(s,36).replace(/[。！!]+$/,''))
  const body=picked.join('；')
  const toneScores={舒缓:0,轻快:0,波折:0}
  const categories=new Map<WorldCategory,number>()
  for(const line of lines){
    const judged=classifyJournal(line,w.job.act)
    toneScores[judged.tone]++
    categories.set(judged.category,(categories.get(judged.category)??0)+1)
  }
  const tone:WorldTone=toneScores.波折>Math.max(toneScores.舒缓,toneScores.轻快)
    ?'波折'
    :toneScores.轻快>toneScores.舒缓
      ?'轻快'
      :'舒缓'
  const category=[...categories.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]??'生活'
  const delta=tone==='波折'?-0.3:tone==='轻快'?0.5:0.4
  const summary=`近期小世界日常：${body}`
  return {
    key:`digest:${w.time}`,
    kind:'digest',
    category,
    tone,
    delta,
    moodReason:formatMood(category,tone,summary),
    memoryText:`【近况】小世界日常 · ${cleanLine(body,150)}。`
  }
}

export function enqueuePendingItems(state:BridgeState,items:WorldSyncItem[]){
  for(const item of items){
    if(state.seenKeys.includes(item.key))continue
    if(state.pendingHighlights.some(existing=>existing.key===item.key))continue
    state.pendingHighlights.push(item)
  }
  if(state.pendingHighlights.length>maxPendingHighlights){
    state.pendingHighlights.splice(0,state.pendingHighlights.length-maxPendingHighlights)
  }
}

export function commitSyncedItems(state:BridgeState,items:WorldSyncItem[],now:number){
  rollDay(state,now)
  for(const item of items){
    if(item.kind==='highlight'){
      rememberKey(state,item.key)
      state.highlightsToday++
      state.lastHighlightReal=Math.max(state.lastHighlightReal,now)
    }else{
      state.digestsToday++
      state.lastDigestReal=Math.max(state.lastDigestReal,now)
    }
    const idx=state.pendingHighlights.findIndex(p=>p.key===item.key)
    if(idx>=0)state.pendingHighlights.splice(idx,1)
  }
}

export function collectWorldSyncItems(
  prev:WorldSnapshot,
  w:World,
  state:BridgeState,
  now:number,
  options:{first?:boolean;afterCatchup?:boolean;enabled?:boolean;doc?:SyncDocument;emit?:boolean}={}
):WorldSyncItem[]{
  rollDay(state,now)
  syncPaceFromDoc(state,options.doc,now)
  if(options.enabled===false)return []
  if(options.first){
    state.lastJournalAt=Math.max(state.lastJournalAt,w.journal[0]?.at??0)
    return []
  }

  const out:WorldSyncItem[]=[]
  const journalCutoff=Math.max(prev.journalAt,state.lastJournalAt)
  const freshEntries=w.journal.filter(e=>e.at>journalCutoff&&!e.text.startsWith('「思考」')).reverse()
  if(freshEntries.length)state.lastJournalAt=Math.max(state.lastJournalAt,freshEntries[freshEntries.length-1].at)

  if(options.afterCatchup){
    const notes:string[]=[]
    if(w.built.length>prev.built){
      const latest=w.built[w.built.length-1]
      notes.push(`建好了${projects[latest]?.[0]??latest}`)
    }
    const newLands=w.lands.map((l,i)=>l.visits>0&&!prev.visited[i]?regions[i]?.name:'').filter(Boolean)
    if(newLands.length)notes.push(`到访了${newLands.slice(0,2).join('、')}`)
    if((w.wild?.length??0)>prev.wild)notes.push(`发现了${(w.wild?.length??0)-prev.wild}种新野生动物`)
    if(freshEntries.length)notes.push(cleanLine(freshEntries[freshEntries.length-1].text,42).replace(/[。！!]+$/,''))
    if(notes.length&&state.digestsToday<maxDigestsPerDay&&now-state.lastDigestReal>=highlightCooldown){
      const summary=`离线这段时间在小世界${notes.join('，')}`
      state.pendingRoutine=[]
      out.push({
        key:`catchup:${w.time}`,
        kind:'digest',
        category:w.built.length>prev.built?'建造':newLands.length?'远行':'生活',
        tone:'轻快',
        delta:0.5,
        moodReason:formatMood('生活','轻快',summary),
        memoryText:`【近况】小世界 · ${cleanLine(summary,150)}。`
      })
    }
    return out
  }

  const knownMemories=new Set((options.doc?.memories??[]).filter(m=>!m.deleted).map(m=>m.text))
  const candidates=collectHighlightCandidates(prev,w).filter(item=>!knownMemories.has(item.memoryText))
  enqueuePendingItems(state,candidates)

  const allowEmit=options.emit!==false
  if(allowEmit&&state.pendingHighlights.length&&state.highlightsToday<maxHighlightsPerDay){
    const nextItem=state.pendingHighlights[0]
    const bypassCooldown=nextItem.key.startsWith('built:')&&state.lastHighlightReal===0
    if(bypassCooldown||state.lastHighlightReal===0||now-state.lastHighlightReal>=highlightCooldown){
      state.pendingHighlights.shift()
      out.push(nextItem)
    }
  }

  for(const entry of freshEntries){
    if(entry.important)continue
    const text=cleanLine(entry.text,64)
    if(text&&!state.pendingRoutine.includes(text)){
      state.pendingRoutine.push(text)
      if(state.pendingRoutine.length>maxPendingRoutine)state.pendingRoutine.shift()
    }
  }

  if(allowEmit&&!out.length&&state.pendingRoutine.length>=1&&state.digestsToday<maxDigestsPerDay&&
    (state.lastDigestReal===0||now-state.lastDigestReal>=digestCooldown)){
    const digest=summarizeRoutine(state.pendingRoutine,w)
    state.pendingRoutine=[]
    out.push(digest)
  }

  return out
}

export async function syncWorldItems(
  doc:SyncDocument,
  items:WorldSyncItem[],
  record:(action:string,payload:object)=>Promise<unknown>
){
  const knownMemories=new Set(doc.memories.filter(m=>!m.deleted).map(m=>m.text))
  for(const item of items){
    if(doc.brain?.config.moodEnabled!==false){
      await record('mood',{reason:item.moodReason,delta:item.delta})
    }
    if(doc.social?.enabled!==false&&!knownMemories.has(item.memoryText)){
      knownMemories.add(item.memoryText)
      await record('memory',{text:item.memoryText})
    }
  }
}
