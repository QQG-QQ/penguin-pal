import {validCivic} from './worldCivicSave'
import {farmDuration} from './worldExchange'
import {isAdultLivestock,availableLivestockKinds,hungryLivestockCount,livestockCapacity,regionalWildlifeKinds,validAnimals,validLivestockKinds,validTamedKinds} from './worldAnimals'
import {ensureAbyss} from './worldAbyss'
import {validAbyss} from './worldAbyssSave'
import {ensureCiv,petCivShopOptions,petPersonalVehicle} from './worldCivSim'
import {validCiv} from './worldCivSave'
import {ensureTectonics,validTectonics} from './worldTectonics'
import {aiBuildOps,aiBuildPlaces,aiCivBuys,aiEventResponses,aiOrderActions,brainAbyssPaths,brainActions,brainCategories,brainRuinPolicies,countDamagedPetBuilds,customBlueprints,customDefenseBonus,customPlotMature,projectLocation,recordChronicle,validAiOrder,validAiPlan,validExpansion,type AiBuildOp,type AiBuildPlace,type AiCivBuy,type AiEventResponse,type AiOrderAction,type BrainAbyssPath,type BrainAction,type BrainRuinPolicy,type BuildCategory,type WorldAiOrder,type WorldBrainPlan,type WorldMemory} from './worldExpansion'
import {validScars} from './worldTerrain'
import {captureWorldSnapshot,collectWorldSyncItems,commitSyncedItems,enqueuePendingItems,loadBridgeState,saveBridgeState,syncWorldItems,worldMindSyncEnabled,type BridgeState,type WorldSnapshot,type WorldSyncItem} from './worldBridge'
export {worldMindSyncEnabled,setWorldMindSync} from './worldBridge'
import {journeyInfo,validJourney} from './worldJourney'
import {eventRegion,hourMs,responses,risky,validSettings,type Settings,type Response} from './worldEventData'
import {validEvents} from './worldEventSave'
import {eventBook,progressEvents} from './worldEvents'
import {rules} from './worldClimate'
import {reportText} from './worldNews'
import {known,knowsRegion} from './worldKnowledge'
import {foundSociety,initializeTowns,validSociety,validAttendance} from './worldSociety'
import {validSpaces} from './worldPlaces'
import {civilization} from './worldCivilization'
import {calendar,timeLabel,freshWeather} from './worldCalendar'
import {changeRate,clockModes,defaultTime,validClock,validPace,validSpeed,type ClockMode} from './worldClock'
import {species} from './worldSpecies'
import {invoke} from '@tauri-apps/api/core'
import {repairOverlappingSuburbs} from './worldDevelopment'
import {actions,advance,mature,location,aiThinkingThought,applyPendingAiOrder,createWorld,crops,dayLength,items,neighbors,nextSite,fromPreview,initializeCivic,playbackTime,settleContinent,mindOf,projects,wishes,validIntent,visitTarget,visitOptions,finishTravel,offlineLimit,type RequestAction,type World,type Wish} from './companionWorld'
import type {Weather} from './worldCalendar'
import {cols,connected,cottages,distance,fromVillage,passable,regionOf,regions,rows,stops,terrain} from './worldMap'
import {fieldCount,unlocked} from './worldRegions'
import type {SyncDocument,SyncView} from './companionSync'

export const channelName='penguin-pal-world-v1'
export type Feedback={seed:number;kind:'governance';mode:0|1|2}|{seed:number;kind:'settings';settings:Settings}|{seed:number;kind:'suggest';id:number;action:Response}
  |{seed:number;kind:'clock';field:ClockMode|'paused';value:number|boolean}
  |{seed:number;kind:'intent';mode:'company'|'direct'|'watch';act:RequestAction;start:number}
  |{seed:number;kind:'mount';id?:number}
export type Snapshot={canSuggest?:boolean;world?:World;name:string;notice:string;model:string;mood:number;still:boolean;weatherStatus?:string;storage?:string;frozen?:boolean}
const weatherKey=channelName+':weather'
const birthdayKey=channelName+':birthday'
export function localBirthday(value?:string){
  if(value===undefined)return localStorage.getItem(birthdayKey)??''
  if(!value)localStorage.removeItem(birthdayKey)
  else{
    const date=new Date('2000-'+value+'T00:00:00Z')
    if(!Number.isFinite(+date)||date.toISOString().slice(5,10)!==value)return
    localStorage.setItem(birthdayKey,value)
  }
  return value
}
export function weatherEnabled(){return localStorage.getItem(weatherKey)!=='off'}
let weatherRevision=0
export function setWeather(on:boolean){
  localStorage.setItem(weatherKey,on?'on':'off')
  weatherRevision++
}
const saveKey=(id:string)=>channelName+':save:'+id
const providerKey=(id:string)=>channelName+':model:'+id
export function planner(id:string){return localStorage.getItem(providerKey(id))==='off'?'':'auto'}
export function setPlanner(id:string,provider:string){
  localStorage.setItem(providerKey(id),!provider||provider==='off'?'off':'auto')
}
const owns=(obj:object,key:string)=>Object.prototype.hasOwnProperty.call(obj,key)
function isWish(s:unknown):s is Wish{return typeof s==='string'&&owns(wishes,s)}
const validNumber=(x:number)=>Number.isSafeInteger(x)&&x>=0
const replayBatch=6*dayLength
function validContinent(w:World){
  const {trip,lands,job}=w
  if(![w.nextTrip,w.nextBuild].every(validNumber)||!Array.isArray(lands)||lands.length!==regions.length||
    !lands.every(l=>[l.visits,l.last,l.cut].every(validNumber)))return false
  if(trip!==undefined&&(!trip||!validNumber(trip.region)||trip.region<1||trip.region>=regions.length||!unlocked(trip.region,w.built)||
    trip.steps!==undefined&&(!Array.isArray(trip.steps)||!trip.steps.length||trip.steps.length>8||!trip.steps.every(a=>typeof a==='string'&&owns(stops,a)))))return false
  if(w.surveys!==undefined&&!validNumber(w.surveys))return false
  if(w.tracks!==undefined&&(!Array.isArray(w.tracks)||w.tracks.length>Math.min(128,w.surveys??0)||!w.tracks.every(validNumber)))return false
  if(job.surveyId!==undefined&&(!job.survey||!validNumber(job.surveyId)))return false
  if(w.wild!==undefined&&(!Array.isArray(w.wild)||w.wild.length>species.length||
    new Set(w.wild).size!==w.wild.length||!w.wild.every(name=>species.some(a=>a.name===name))))return false
  if(job.survey!==undefined&&(job.survey!==true||job.act!=='explore'||!w.built.includes('pier')||
    job.end-job.start<=(job.route.length-1)*(job.pace??390)))return false
  if(job.pace!==undefined&&!validPace(job.pace,!!w.clock))return false
  return job.route.every((p,i)=>unlocked(regionOf(p),w.built)&&passable(terrain(w.seed,p),w.built)&&(!i||distance(job.route[i-1],p)===1&&connected(job.route[i-1],p)))
}
function restorePassengerHomes(s:World['society']){
  const b=s.civic,rows=s.registry?.rows
  if(!b||!rows||!Array.isArray(b.lines)||b.lines.length>40)return
  for(const line of b.lines){
    if(!Array.isArray(line.guests)||line.guests.length>30)continue
    for(const key of line.guests){
      const v=b.visitors?.[key]
      if(!v||v.at&&line.foot||v.town!==(v.at?line.from:line.to))continue
      const home=v.at?line.to:line.from,slot=rows.findIndex(row=>row[0]===key)
      if(slot<0||!s.counts[home])continue
      const row=rows[slot]
      if(row[5]<0||row[3]===home||!s.counts[row[3]]?.people)continue
      if(slot<s.homes.length){
        if(s.homes[slot]!==row[3])continue
        s.homes[slot]=home
      }
      if(s.moving?.id===slot)s.moving=null
      s.counts[row[3]].people--;s.counts[home].people++;row[3]=home
    }
  }
}
export function parseWorld(raw:string|null){
  if(!raw)return
  try{
    const w=JSON.parse(raw) as World,j=w.job
    if(w.clock!==undefined&&!validClock(w.clock)||w.time>=8640000000000000)return
    if(w.intent!==undefined&&(!validIntent(w.intent)||w.intent.until>w.time+dayLength))return
    const old=w.version!==3,preview=!old&&w.mapWidth===undefined
    if(!old&&!preview&&w.mapWidth!==cols)return
    if(![1,2,3].includes(w.version)||![w.seed,w.rng,w.stamp,w.time,w.energy,w.modelAt,w.sharedAt,w.harvest,w.village,w.depth,
      w.tool,w.renovations,w.failedFish,j.start,j.end].every(validNumber))return
    if(!Number.isFinite(w.feeling)||!isWish(w.wish)||w.planned!==null&&!isWish(w.planned)||!validNumber(w.home)||!cottages.includes(old?fromVillage(w.home):preview?fromPreview(w.home):w.home))return
    if(!owns(actions,j.act)||typeof j.thought!=='string'||j.start>w.time||j.end<=w.time||
      (j.ride&&j.march?j.end>w.time+2*hourMs:
        j.end-j.start>dayLength+(j.march?j.march.arrival-j.start+(j.act==='sleep'?2*hourMs:0):w.clock?(j.route.length-1)*(j.pace??390):0))||
      !Array.isArray(j.route)||!j.route.length||j.route.length>(old?782:2048)||!j.route.every(p=>validNumber(p)&&p<(old?782:preview?49152:cols*rows)))return
    if(j.act==='farm'&&(!Number.isInteger(j.plot)||j.plot!< -1||j.plot!>=w.beds.length))return
    if(j.act==='build'&&!j.customBuild&&!owns(projects,j.project!))return
    if(!Array.isArray(w.beds)||w.beds.length!==(old?12:fieldCount(w.built))||
      !w.beds.every(b=>[b.kind,b.watered,b.planted].every(validNumber)&&b.kind<(old?4:crops.length)&&
        (b.untilled===undefined||b.untilled===true)))return
    // An older host can plant a reserved plot without clearing the new flag.
    for(const bed of w.beds)if(bed.untilled&&(bed.planted||bed.watered))delete bed.untilled
    if(![w.decor,w.collection,w.built].every(a=>Array.isArray(a)&&a.every(s=>typeof s==='string'))||
      !w.built.every(p=>owns(projects,p))||w.friends.length!==(old?2:neighbors.length)||!w.friends.every(validNumber))return
    if(!Array.isArray(w.journal)||w.journal.length>80||!w.journal.every(e=>validNumber(e.at)&&typeof e.text==='string'&&(e.visitKey===undefined||validNumber(e.visitKey))))return
    if(j.replan!==undefined&&(j.replan!==true||j.act!=='rest'||j.route.length!==1||j.stay||j.march||j.ride||j.eventId))return
    if(!Object.keys(items).every(k=>validNumber(w.bag[k as keyof World['bag']]))||
      !Object.keys(actions).every(k=>Number.isFinite(w.affinity[k as keyof World['affinity']])))return
    delete w.weather
    if(w.version!==1&&w.time!==w.stamp)return
    settleContinent(w)
    const net=civilization(w.seed)
    const move=w.society?.moving
    if(move&&Number.isSafeInteger(move.id)&&move.id>=2&&move.to===w.society.homes?.[move.id]&&
      w.society.registry?.rows[move.id]?.[3]===move.to)w.society.moving=null
    if(w.society===undefined){
      w.society=foundSociety(w.seed,calendar(w).day)
      if(!old&&!preview&&!validContinent(w)&&j.route.every((p,i)=>!i||distance(j.route[i-1],p)===1)){
        const end=j.route[j.route.length-1]
        if(unlocked(regionOf(end),w.built)&&passable(terrain(w.seed,end),w.built))j.route=[end]
      }
    }
    restorePassengerHomes(w.society)
    if(!validSociety(w.society,net)||!validContinent(w)||!validJourney(w)||!validSpaces(w)||!validEvents(w,net)||!validCivic(w,net)||!validAttendance(w.society)||!validScars(w)||!validAnimals(w)||!validAbyss(w)||!validCiv(w)||!validTectonics(w)||!validExpansion(w))return
    initializeTowns(w.society,net)
    initializeCivic(w)
    ensureAbyss(w)
    ensureCiv(w)
    ensureTectonics(w)
    repairOverlappingSuburbs(net,w.society,w)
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
  const key=saveKey(id),backupKey=key+':previous',raw=storage.getItem(key)
  const data=JSON.stringify({...w,weather:undefined})
  const oldBackup=storage.getItem(backupKey)
  let wroteBackup=false
  if(raw&&raw!==data&&parseWorld(raw)){
    try{storage.setItem(backupKey,raw);wroteBackup=true}catch{/* keep prior backup intact */}
  }
  try{
    storage.setItem(key,data)
  }catch(err){
    const fallback=wroteBackup&&oldBackup?oldBackup:storage.getItem(backupKey)
    if(storage.getItem(backupKey)!==null){
      storage.removeItem(backupKey)
      try{
        storage.setItem(key,data)
        return
      }catch(retryErr){
        if(fallback!==null)try{storage.setItem(backupKey,fallback)}catch{}
        throw retryErr
      }
    }
    throw err
  }
}
export function worldRecall(id:string,input:string,view?:SyncView){
  const question=input.replace(/\s/g,'').replace(/[呀呢啊吗？?！!。]+$/,'')
  const topic=question.match(/^(?:你|企鹅)?(?:最近|现在|今天)?(?:在|的)?小世界(?:里面|里)?(?:你)?(.*)$/)
  if(!topic||!/^(?:最近|现在|今天)?(?:都|正在|在)?(?:做什么|做了什么|干什么|干嘛|忙什么|怎么样|有什么新鲜事)$/.test(topic[1]))return
  try{
    const w=view?.world?parseWorld(JSON.stringify(view.world.data)):view?.mode==='server'?undefined:loadWorld(id,localStorage).saved
    if(w){
      const trip=journeyInfo(w)
      const current=trip.away?'正在'+trip.mode+'，目的地是'+trip.destination+'。'+(trip.eta==='等待通行'?'等通行后再走。':'预计'+trip.eta+'抵达。'):actions[w.job.act]+'。'
      return '我在小世界里'+current+w.job.thought+'\n'+w.journal.slice(0,3).map(e=>e.text).join('')+
        (w.events?.heard.length?'\n最近的见闻：'+reportText(w.events.heard[0])+'。':'')
    }
    if(view?.mode==='server')return '我还在等小世界同步过来。'
  }catch{return '暂时读不到我的小世界日记。'}
}

type Input={doc:SyncDocument;view?:SyncView|null;provider:string;allowModel:boolean;still:boolean;native:boolean;allowWeather?:boolean;fullscreen?:boolean}
function role(view:SyncView|null|undefined,now:number){
  if(view?.mode!=='server')return 'local'
  if(!view.lastSync||now-view.lastSync>=45000||now<view.lastSync)return 'offline'
  return view.active?'owner':'observer'
}
function retryLabel(now:number,next:number){
  const d=new Date(next)
  const day=d.toDateString()===new Date(now).toDateString()?'':(d.getMonth()+1)+'月'+d.getDate()+'日 '
  return day+timeLabel(next)+' 重试'
}
function weatherReader(){
  let next=0,pending=false,status='',last:Weather|undefined,alternate=false
  let revision=weatherRevision,enabled=false,started=0,limitedUntil=0
  function request(now:number){
    const attempt=revision,backup=alternate
    pending=true
    started=now
    status=backup?'正在重新获取天气':'正在更新天气'
    void invoke<Omit<Weather,'at'>>('companion_weather',{backup}).then(value=>{
      if(attempt!==weatherRevision||!enabled||!weatherEnabled())return
      last={...value,at:Date.now()}
      next=last.at+30*60000
      alternate=false
      status=''
    }).catch(error=>{
      if(attempt!==weatherRevision||!enabled)return
      const reason=typeof error?.reason==='string'?error.reason:'天气更新失败'
      const wait=Number.isSafeInteger(error?.retryAfter)?Math.max(0,error.retryAfter):0
      alternate=!backup&&error?.retryable===true&&!wait
      const delay=alternate?5:Math.max(300,wait),at=Date.now()
      next=Math.min(8640000000000000,at+delay*1000)
      if(wait)limitedUntil=next
      status=reason==='离线模式'?reason:reason+' · '+(alternate?'5 秒后重试':retryLabel(at,next))
    }).finally(()=>{pending=false})
  }
  return (w:World,allowed:boolean,now:number)=>{
    const on=weatherEnabled()
    if(revision!==weatherRevision||!on||now<started){
      revision=weatherRevision
      started=0;last=undefined;alternate=false
      if(now>=limitedUntil){next=0;status=''}
    }
    enabled=allowed&&on
    if(!enabled){
      delete w.weather
      return '实时天气已暂停'
    }
    if(!pending&&now>=next)request(now)
    last=freshWeather(last,now)
    w.weather=last
    return status
  }
}
function watchChannel(snapshot:()=>Snapshot|undefined,feedback:(message:Feedback)=>void,visibility:()=>void){
  const channel=new BroadcastChannel(channelName)
  let until=0
  const viewing=()=>performance.now()<until
  function send(){
    const value=snapshot()
    if(!value||!viewing())return
    const w=value.world
    if(w?.weather&&(!weatherEnabled()||!freshWeather(w.weather,Date.now()))){
      const weatherStatus=weatherEnabled()?value.weatherStatus||'上次天气已过期':'实时天气已暂停'
      channel.postMessage({...value,weatherStatus,world:{...w,weather:undefined}})
    }else channel.postMessage(value)
  }
  channel.onmessage=e=>{
    if(e.data!=='watch'&&e.data!=='hidden'){
      if(e.data&&viewing())feedback(e.data)
      return
    }
    const before=viewing()
    until=e.data==='watch'?performance.now()+15000:0
    if(before!==viewing())visibility()
    send()
  }
  return {send,viewing,close:()=>channel.close()}
}
function tickClock(w:World,now:number,mind:ReturnType<typeof mindOf>,watching:boolean,options?:{first:boolean;target?:number;aiControlled?:boolean}){
  const previous=w.clock?.rate
  const c=w.clock??={...defaultTime,rate:1,realAt:w.stamp,dayStart:calendar(w).day}
  const elapsed=now-c.realAt
  if(elapsed<0)return false
  if(!c.paused&&elapsed>0&&(options?.first||elapsed>30000))changeRate(w,c.offline)
  const target=options?.target??w.time+elapsed*c.rate
  if(target>=8640000000000000&&!c.paused)throw Error('小世界日期超出范围，已保留存档。')
  const changed=!c.paused&&advance(w,target,mind,false,!!options?.aiControlled)
  if(c.paused&&c.realAt<new Date(now).setHours(0,0,0,0))c.dayStart=calendar(w).day
  c.realAt=now
  changeRate(w,watching?c.foreground:c.background)
  return changed||elapsed>0&&!c.paused||previous!==undefined&&previous!==c.rate
}
const wishDefaultFocus:Record<Wish,BrainAction[]>={
  garden:['farm','cook'],angler:['fish','trade'],builder:['build','wood','mine'],
  wander:['explore','mine'],friends:['visit','trade'],ranch:['feed','farm']
}
function petPerception(w:World){
  const pos=location(w).from
  const region=regionOf(pos)
  const map=civilization(w.seed)
  const knownRegions=regions.map((_,i)=>i).filter(i=>unlocked(i,w.built)&&knowsRegion(w,i))
  const unknownReachable=regions.map((_,i)=>i).filter(i=>unlocked(i,w.built)&&!knowsRegion(w,i)).length
  const nearbyDamaged=countDamagedPetBuilds(w,region,pos,45)
  const recentHeard=(w.events?.heard??[]).filter(h=>w.time-h.at<=48*hourMs).slice(0,3)
  const riskyHeardId=recentHeard.find(h=>risky(h.kind)&&h.phase>=1&&h.phase<=3)?.id??0
  const a=w.abyss
  let seenNests=0,seenSurfaceNests=0,seenMonsters=0,seenSieges=0,localThreat=0,perceivedAbyss=false
  if(a){
    const visibleSiteIds=new Set<number>()
    for(const st of a.sites){
      if(!st.discovered)continue
      if(known(w,st.p)||distance(st.p,pos)<=55){
        visibleSiteIds.add(st.id)
        seenNests++
        if(st.surface)seenSurfaceNests++
      }
    }
    const siteMap=new Map(a.sites.map(st=>[st.id,st]))
    for(const g of a.groups){
      if(g.pop<=0||g.dormantUntil>a.day||!visibleSiteIds.has(g.siteId))continue
      const st=siteMap.get(g.siteId)!
      const d=distance(st.p,pos)
      if(st.surface||d<=45){
        seenMonsters++
        if(d<=65)localThreat+=g.pop*(1+g.tier*0.5)
      }
    }
    localThreat=Math.min(1000,Math.round(localThreat))
    for(const td of a.towns){
      if(!td.underSiege)continue
      const tp=map.towns[td.town]?.p
      if(tp!==undefined&&(distance(tp,pos)<=55||(regionOf(tp)===region&&known(w,tp))))seenSieges++
    }
    const surfaceKnown=a.stage!=='dormant'||a.surfaceNests>0||a.sites.some(st=>st.discovered)
    perceivedAbyss=seenNests>0||seenMonsters>0||seenSieges>0||a.pet.ranchDestroyed||a.pet.exiled||
      a.pet.injuryDays>0||a.pet.fallenFriends.length>0||a.pet.tamed.length>0||(surfaceKnown&&(a.pet.missions>0||a.pet.rescued>0))
  }
  return {pos,region,knownRegions,unknownReachable,nearbyDamaged,recentHeard,riskyHeardId,seenNests,seenSurfaceNests,seenMonsters,seenSieges,localThreat,perceivedAbyss}
}
function criticalSig(w:World){
  const p=petPerception(w),a=w.abyss
  const threatBand=p.localThreat>=40?2:p.localThreat>0?1:0
  return `${a?.pet.ranchDestroyed?1:0}:${a?.pet.exiled?1:0}:${(a?.pet.injuryDays??0)>0?1:0}:${threatBand}:${p.seenSieges>0?1:0}:${p.riskyHeardId}`
}
function brainSig(w:World){
  const p=petPerception(w)
  return `${criticalSig(w)}|${p.region}|${p.knownRegions.length}|${p.nearbyDamaged}|${p.seenNests}|${p.recentHeard[0]?.id??0}`
}
function needsAiOrder(w:World,lastSig:string){
  if(w.animals?.pendingFeed||w.job.act==='visit'&&!w.job.eventId||w.job.replan)return false
  return !w.aiOrder||brainSig(w)!==lastSig
}
function collectBuildOptions(w:World,region:number,pos:number,threat=0){
  const list:{op:string;target:string;label?:string;wood:number;stone:number;iron:number;coin:number}[]=[]
  const push=(op:string,target:string,cost:{wood?:number;stone?:number;iron?:number;coin?:number},label?:string)=>{
    if(list.length<8&&!list.some(item=>item.op===op&&item.target===target))
      list.push({op,target,...(label&&label!==target?{label}:{}),wood:cost.wood??0,stone:cost.stone??0,iron:cost.iron??0,coin:cost.coin??0})
  }
  for(const b of w.customBuilds??[]){
    if(b.hp<100&&(regionOf(b.p)===region||distance(b.p,pos)<=45))push('repair','c'+b.id,{wood:3,stone:2},b.name)
  }
  for(const k of Object.keys(w.landmarkMods??{})){
    const mod=w.landmarkMods![k]
    if(!mod.demolished&&mod.hp<100){
      const p=projectLocation(w,k)
      if(regionOf(p)===region||distance(p,pos)<=45)push('repair',k,{wood:3,stone:2},mod.name??(projects as Record<string,readonly [string,unknown]>)[k]?.[0])
    }
  }
  const site=nextSite(w)
  if(site)push('new',site,projects[site][1],projects[site][0])
  const knownEra=w.civ?.pet.knownEra??0
  const builtKinds=new Set((w.customBuilds??[]).map(b=>b.kind))
  const categories:BuildCategory[]=threat>0||list.some(o=>o.op==='repair')
    ?['defense','medical','home','craft','farm','trade','culture']
    :['home','farm','craft','trade','culture','defense','medical']
  const seed=calendar(w).day+region*7+(w.customBuilds?.length??0)*3
  if(knownEra>0){
    const eraPool=customBlueprints.filter(bp=>(bp.era??0)===knownEra&&!builtKinds.has(bp.kind))
    if(eraPool.length){
      const ep=eraPool[Math.abs(seed)%eraPool.length]
      push('new',ep.kind,ep.cost,ep.name)
    }
  }
  for(let ci=0;ci<categories.length&&list.length<6;ci++){
    const cat=categories[(ci+(threat>0?0:seed))%categories.length]
    const pool=customBlueprints.filter(bp=>bp.category===cat&&(bp.era??0)<=knownEra&&(!bp.regions||bp.regions.includes(region)))
    if(!pool.length)continue
    const fresh=pool.filter(bp=>!builtKinds.has(bp.kind))
    const pickPool=fresh.length?fresh:pool
    const bp=pickPool[Math.abs(seed+ci*5)%pickPool.length]
    push('new',bp.kind,bp.cost,bp.name)
  }
  const intact=(w.customBuilds??[]).find(b=>b.hp===100&&(regionOf(b.p)===region||distance(b.p,pos)<=45))
  if(intact){
    push('upgrade','c'+intact.id,{wood:6+intact.level*2,stone:4+intact.level*2},intact.name)
    push('repurpose','c'+intact.id,{wood:4,stone:6},intact.name)
  }
  return list
}
function selectChronicle(w:World,day:number):WorldMemory[]{
  const list=[...(w.chronicle??[])]
  const a=w.abyss,pet=a?.pet
  const pushIfMissing=(kind:WorldMemory['kind'],region:number,weight:number,count=1)=>{
    if(!list.some(e=>e.kind===kind))list.push({day:Math.max(1,day),lastDay:Math.max(1,day),kind,region,weight,count})
  }
  if(pet?.ranchDestroyed)pushIfMissing('home_destroyed',0,5)
  if(pet?.exiled)pushIfMissing('exiled',regionOf(pet.campTile),5)
  if(pet&&pet.fallenFriends.length>0)pushIfMissing('friend_lost',0,5,pet.fallenFriends.length)
  if(pet&&pet.injuryDays>0)pushIfMissing('injured',0,4)
  if(pet&&pet.tamed.length>0)pushIfMissing('monster_tamed',0,4,pet.tamed.length)
  const abyssKnown=!!a&&(a.stage!=='dormant'||a.surfaceNests>0||a.sites.some(st=>st.discovered))
  if(abyssKnown&&pet&&(pet.missions>0||pet.rescued>0))pushIfMissing('monster_fought',0,4,pet.missions+pet.rescued)
  return list
    .sort((x,y)=>(y.weight*10000+y.lastDay)-(x.weight*10000+x.lastDay))
    .slice(0,10)
}
function brainPayload(w:World,doc:SyncDocument,provider:string,streak?:{act:string;count:number}){
  const mind=mindOf(doc),{mood,personality}=mind,cal=calendar(w)
  const p=petPerception(w),a=w.abyss
  if(p.seenNests>0||p.seenMonsters>0||p.seenSieges>0)recordChronicle(w,cal.day,'monster_seen',p.region,4)
  const homeHere=p.region===0
  const homeBeds=homeHere?w.beds.filter(b=>!b.untilled):[]
  const basePlots=homeBeds.length
  const baseMature=homeHere?w.beds.filter((b,i)=>!b.untilled&&mature(w,i)).length:0
  const baseThirsty=homeBeds.filter(b=>b.planted>0&&b.watered<2).length
  const baseEmpty=homeBeds.filter(b=>!b.planted).length
  const localCustomPlots=(w.customPlots??[]).filter(b=>!b.ruined&&regionOf(b.p)===p.region)
  const localCustomMature=localCustomPlots.filter(b=>customPlotMature(w,b,farmDuration(w,0))).length
  const localCustomThirsty=localCustomPlots.filter(b=>b.planted>0&&b.watered<2).length
  const localCustomEmpty=localCustomPlots.filter(b=>!b.planted).length
  const chronicle=selectChronicle(w,cal.day)
  const monsterMats=a?a.pet.materials.chitin+a.pet.materials.core+a.pet.materials.spore+a.pet.materials.ectoplasm:0
  const knownRanchDamage=homeHere||!!a?.pet.ranchDestroyed||!!a?.pet.exiled||(a?a.pet.ranchIntegrity<100:false)
  const mounts=(w.animals?.tamed??[]).filter(t=>t.role==='mount').map(t=>({id:t.id,kind:t.kind,active:w.animals?.mount===t.id}))
  const companions=(w.animals?.tamed??[]).filter(t=>t.role==='pet').slice(0,4).map(t=>({kind:t.kind,bond:t.bond}))
  const livestockKinds=availableLivestockKinds(w)
  const herd=w.animals?.livestock??[]
  const herdByKind=livestockKinds.map(kind=>{
    const group=herd.filter(a=>a.kind===kind)
    return {kind,total:group.length,adult:group.filter(a=>isAdultLivestock(a,w.time)).length}
  })
  const localWildlife=regionalWildlifeKinds(p.region)
  const buildOptions=collectBuildOptions(w,p.region,p.pos,p.localThreat)
  const activeEvents=w.events?.active??[]
  const recentLife=w.journal.filter(e=>!e.text.startsWith('「思考」')).slice(0,4).map(e=>e.text.replace(/[\r\n]/g,'').trim().slice(0,36)).filter(Boolean)
  const closeFriends=w.friends.filter(n=>n>=3).length
  const living=visitOptions(w,p.pos)
  const nearbyFriends=living.filter(x=>x.nearby).length
  const knownPeople=living
    .map(({key,name,role,bond,nearby,available})=>({...(available?{key}:{}),name,role,bond,nearby,available}))
    .sort((x,y)=>Number(y.available)-Number(x.available)||Number(y.nearby)-Number(x.nearby)||y.bond-x.bond)
    .slice(0,3)
  const fedToday=w.society?.civic?.garden?.fed===w.society.day
  const woodCutToday=w.time-(w.lands[p.region]?.cut??0)<dayLength
  const vibe=mind.stress>=38||w.energy<26?'tired':mood+w.feeling<48?'low':mind.social>=24?'social':mind.joy>=28||w.feeling>=6?'happy':'calm'
  return {
    provider,mood:Math.round(mood),personality,vibe,
    buildings:w.built.length+(w.customBuilds?.length??0),harvest:w.harvest,depth:w.depth,
    fish:w.bag.fish,friends:w.friends.reduce((sum,n)=>sum+n,0),
    closeFriends,nearbyFriends,knownPeople,
    energy:Math.round(w.energy),day:cal.day,hour:Math.floor(cal.hour),season:cal.season,sky:cal.sky,
    ...(cal.festival?{festival:cal.festival}:{}),
    region:p.region,knownRegions:p.knownRegions,unknownReachable:p.unknownReachable,
    canBalloon:w.built.includes('pier'),
    wood:w.bag.wood,stone:w.bag.stone,ore:w.bag.ore,iron:w.bag.iron,fruit:w.bag.fruit,egg:w.bag.egg,milk:w.bag.milk,coin:w.bag.coin,
    packFood:w.pack?.food??0,packWater:w.pack?.water??0,
    fedToday,woodCutToday,
    nearbyPlots:basePlots+localCustomPlots.length,nearbyMature:baseMature+localCustomMature,
    nearbyThirsty:baseThirsty+localCustomThirsty,nearbyEmpty:baseEmpty+localCustomEmpty,
    nearbyDamaged:p.nearbyDamaged,customBuilds:w.customBuilds?.length??0,
    mounts,companions,herdByKind,ranchMeat:w.animals?.meat??0,hungryLivestock:hungryLivestockCount(w),ranchCap:livestockCapacity(w),livestockCount:w.animals?.livestock.length??0,livestockKinds,localWildlife,buildOptions,recentLife,
    ...(w.aiPlan?.goal?{currentGoal:w.aiPlan.goal}:{}),
    ...(streak&&streak.count>=2?{repeatAct:streak.act,repeatCount:streak.count}:{}),
    wish:w.wish,act:w.job.act,chronicle,
    ...(w.aiPlan?{prevWish:w.aiPlan.wish,prevFocus:w.aiPlan.focus,prevAct:w.job.act,...(w.aiPlan.thought?{prevThought:w.aiPlan.thought}:{})}:{}),
    heard:p.recentHeard.map(h=>{
      const actEv=activeEvents.find(e=>e.id===h.id&&!e.choice)
      return {kind:h.kind,phase:h.phase,region:eventRegion(h.p),via:h.via,trust:h.trust,...(actEv?{id:h.id,options:responses(h.kind,w.energy)}:{})}
    }),
    ...(w.civ?{
      knownEra:w.civ.pet.knownEra,
      gearEra:w.civ.pet.gearEra,
      personalGear:`${w.civ.pet.weapon}/${w.civ.pet.armor}`,
      ...(w.civ.pet.bounties>0?{bounties:w.civ.pet.bounties}:{}),
      ...(w.civ.pet.wanted>0?{wanted:w.civ.pet.wanted}:{}),
      ...(petPersonalVehicle(w)?{personalVehicle:petPersonalVehicle(w)!.name,vehicleFuel:w.civ.pet.vehicleFuel}:{}),
      nearbyBattles:w.civ.battles.filter(b=>b.status==='active'&&distance(b.p,p.pos)<=45).length,
      nearbyBattleDesc:w.civ.battles.filter(b=>b.status==='active'&&distance(b.p,p.pos)<=45).slice(0,2).map(b=>`${b.attackerName}交战${b.defenderName}`),
      nearbyUnits:w.civ.units.filter(u=>distance(u.p,p.pos)<=40).slice(0,4).map(u=>u.name),
      nearbyChaos:(w.civ.chaos?.chains??[]).map(ch=>ch.steps[ch.steps.length-1]).filter(st=>st&&(regionOf(st.p)===p.region||distance(st.p,p.pos)<=50)).slice(0,2).map(st=>`${st.title}·${st.effect.slice(0,24)}`),
      ...(w.civ.towns.some(t=>(t.env?.aqi??0)>=45)?{
        localPollution:Math.max(...w.civ.towns.map(t=>t.env?.aqi??0))
      }:{}),
      ...((w.events?.habitat[p.region]??0)>=15?{
        habitatDamage:w.events!.habitat[p.region]
      }:{}),
      ...(w.tectonics&&(w.tectonics.ashDays>0||w.tectonics.logs.some(l=>w.society.day-l.day<=7))?{
        ashDays:w.tectonics.ashDays,
        recentTectonics:w.tectonics.logs.filter(l=>w.society.day-l.day<=7).slice(-2).map(l=>l.text.slice(0,48))
      }:{}),
      shopOptions:petCivShopOptions(w,civilization(w.seed)).map(o=>({kind:o.kind,label:o.label,cost:o.cost,town:o.townName}))
    }:{}),
    ...(a&&p.perceivedAbyss?{
      seenNests:p.seenNests,seenSurfaceNests:p.seenSurfaceNests,seenMonsters:p.seenMonsters,
      seenSieges:p.seenSieges,localThreat:p.localThreat,abyssPath:a.pet.path,
      ranchDefense:a.pet.ranchDefense+customDefenseBonus(w),
      ...(knownRanchDamage?{ranchIntegrity:a.pet.ranchIntegrity}:{}),
      ranchDestroyed:a.pet.ranchDestroyed,exiled:a.pet.exiled,injuryDays:a.pet.injuryDays,
      grief:a.pet.grief,fallenFriends:a.pet.fallenFriends.length,
      missions:a.pet.missions,rescued:a.pet.rescued,tamedMonsters:a.pet.tamed.length,monsterMats
    }:{})
  }
}
function normalizeAiDecision(raw:unknown,w:World):{plan:WorldBrainPlan;order:WorldAiOrder}|undefined{
  const obj=typeof raw==='string'?{wish:raw}:raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:undefined
  if(!obj)return
  const rawAct=typeof obj.act==='string'&&(aiOrderActions as readonly string[]).includes(obj.act)?obj.act as AiOrderAction:undefined
  const rawWish=obj.wish??obj.reply
  const wish:Wish|undefined=isWish(rawWish)?rawWish:rawAct?(rawAct==='farm'||rawAct==='cook'?'garden':rawAct==='fish'?'angler':rawAct==='build'||rawAct==='wood'||rawAct==='mine'||rawAct==='craft'||rawAct==='decorate'?'builder':rawAct==='feed'||rawAct==='livestock'?'ranch':rawAct==='visit'||rawAct==='trade'?'friends':'wander'):undefined
  if(!wish)return
  const rawFocus=Array.isArray(obj.focus)?obj.focus.filter((a):a is BrainAction=>typeof a==='string'&&(brainActions as readonly string[]).includes(a)):[]
  const focus=[...new Set(rawFocus)].slice(0,3)
  if(!focus.length){
    if(rawAct)focus.push((rawAct==='tame'?'forage':rawAct==='livestock'?'feed':rawAct==='event'?'explore':rawAct==='sleep'?'rest':rawAct) as BrainAction)
    else focus.push(...wishDefaultFocus[wish])
  }
  const act:AiOrderAction=rawAct??(focus[0] as AiOrderAction)??'explore'
  const perception=petPerception(w)
  const rawRegion=typeof obj.region==='number'&&Number.isSafeInteger(obj.region)?obj.region:undefined
  const exploreUnknown=rawRegion===12&&perception.unknownReachable>0
  const region=rawRegion!==undefined&&rawRegion>=0&&rawRegion<regions.length&&unlocked(rawRegion,w.built)&&knowsRegion(w,rawRegion)?rawRegion:undefined
  const balloon=obj.balloon===true&&w.built.includes('pier')
  const buildOp=typeof obj.buildOp==='string'&&(aiBuildOps as readonly string[]).includes(obj.buildOp)?obj.buildOp as AiBuildOp:undefined
  const buildTarget=typeof obj.buildTarget==='string'&&obj.buildTarget.trim()&&obj.buildTarget!=='none'?obj.buildTarget.trim().slice(0,48):undefined
  const buildTo=typeof obj.buildTo==='string'&&obj.buildTo.trim()&&obj.buildTo!=='none'?obj.buildTo.trim().slice(0,48):undefined
  const buildPlace=typeof obj.buildPlace==='string'&&(aiBuildPlaces as readonly string[]).includes(obj.buildPlace)?obj.buildPlace as AiBuildPlace:undefined
  const civBuy=typeof obj.civBuy==='string'&&obj.civBuy!=='none'&&(aiCivBuys as readonly string[]).includes(obj.civBuy)?obj.civBuy as AiCivBuy:undefined
  const animalKind=typeof obj.animalKind==='string'&&((validTamedKinds as Set<string>).has(obj.animalKind)||(validLivestockKinds as Set<string>).has(obj.animalKind))?obj.animalKind:undefined
  const mountId=typeof obj.mountId==='number'&&Number.isSafeInteger(obj.mountId)&&obj.mountId>=0?obj.mountId:undefined
  const visitKey=act==='visit'&&typeof obj.visitKey==='number'&&Number.isSafeInteger(obj.visitKey)&&obj.visitKey>=0?obj.visitKey:undefined
  const eventId=typeof obj.eventId==='number'&&Number.isSafeInteger(obj.eventId)&&obj.eventId>=1?obj.eventId:undefined
  const eventResponse=typeof obj.eventResponse==='string'&&(aiEventResponses as readonly string[]).includes(obj.eventResponse)?obj.eventResponse as AiEventResponse:undefined
  const buildFocus=typeof obj.buildFocus==='string'&&(brainCategories as readonly string[]).includes(obj.buildFocus)?obj.buildFocus as BuildCategory:undefined
  const ruinPolicy=typeof obj.ruinPolicy==='string'&&(brainRuinPolicies as readonly string[]).includes(obj.ruinPolicy)?obj.ruinPolicy as BrainRuinPolicy:undefined
  const abyssPath=perception.perceivedAbyss&&typeof obj.abyssPath==='string'&&(brainAbyssPaths as readonly string[]).includes(obj.abyssPath)?obj.abyssPath as BrainAbyssPath:undefined
  const rawGoal=typeof obj.goal==='string'?obj.goal.replace(/[\r\n]/g,'').trim():undefined
  const goal=rawGoal===undefined?w.aiPlan?.goal:rawGoal&&rawGoal!=='none'&&rawGoal!=='无'?rawGoal.slice(0,40):undefined
  const thought=typeof obj.thought==='string'?obj.thought.replace(/[\r\n]/g,'').trim().slice(0,60):''
  const day=calendar(w).day
  const plan:WorldBrainPlan={
    day,at:w.time,wish,focus,thought,stepsLeft:1,
    ...(region!==undefined?{region}:{}),...(buildFocus?{buildFocus}:{}),
    ...(ruinPolicy?{ruinPolicy}:{}),...(abyssPath?{abyssPath}:{}),...(goal?{goal}:{})
  }
  const order:WorldAiOrder={
    day,at:w.time,act,wish,thought,
    ...(region!==undefined?{region}:{}),...(exploreUnknown?{exploreUnknown:true}:{}),...(balloon?{balloon:true}:{}),
    ...(buildOp?{buildOp}:{}),...(buildTarget?{buildTarget}:{}),...(buildTo?{buildTo}:{}),
    ...(buildPlace?{buildPlace}:{}),...(civBuy?{civBuy}:{}),
    ...(animalKind?{animalKind}:{}),...(mountId!==undefined?{mountId}:{}),
    ...(visitKey!==undefined?{visitKey}:{}),
    ...(eventId!==undefined?{eventId}:{}),...(eventResponse?{eventResponse}:{}),
    ...(abyssPath?{abyssPath}:{}),...(goal?{goal}:{})
  }
  return validAiPlan(plan)&&validAiOrder(order)?{plan,order}:undefined
}
export function worldLife(receive?:(view:SyncView)=>void){
  const readWeather=weatherReader()
  let id='',w:World|undefined,notice='',model='',closed=false,news=''
  let pending:{cancelled:boolean}|undefined
  let token='',mode='',dirty=false,queuedSync:WorldSyncItem[]=[],syncingMind:Promise<void>|undefined
  let saving:Promise<void>|undefined,view:SyncView|null|undefined,lastDoc:SyncDocument|undefined
  let latest:Snapshot|undefined,channel:ReturnType<typeof watchChannel>|undefined
  let currentMind:ReturnType<typeof mindOf>|undefined,lastSave=0,lastReport=0,urgent=false
  let retryAfter=0,lastBrainSig='',lastFullscreen=false,lastAiControlled=false
  let lastJobStart=0,repeatAct='',repeatCount=0
  let replay:World|undefined,catchupBase:WorldSnapshot|undefined,bridgeState:BridgeState|undefined
  function catchUp(original:World,now:number,mind:ReturnType<typeof mindOf>){
    const c=original.clock,elapsed=now-(c?.realAt??original.stamp)
    const target=original.time+elapsed*(c?.offline??1)
    if(c?.paused||elapsed<=30000||target-original.time<=replayBatch||target>=8640000000000000||
      original.job.march&&target<=original.job.end+offlineLimit){
      replay=undefined
      return {remaining:0}
    }
    if(!replay){
      replay=structuredClone(original)
      if(replay.clock)changeRate(replay,replay.clock.offline)
      replay.events??=eventBook(replay.stamp)
      finishTravel(replay,target,mind,true)
    }
    replay.weather=original.weather
    const start=Math.max(replay.events!.next,target-rules.economy.catchup*dayLength)
    if(start+replayBatch<target){
      progressEvents(replay,start+replayBatch,false,target)
      return {remaining:Math.ceil((target-start-replayBatch)/dayLength)}
    }
    w=replay
    replay=undefined
    return {remaining:0,target}
  }
  function load(input:Input,now:number){
    const {doc,view}=input
    const next=role(view,now),key=view?.world?.token??''
    if(doc.petId===id&&mode===next&&key===token&&w)return false
    id=doc.petId;mode=next;token=key;w=undefined;notice='';model='';news='';dirty=false;queuedSync=[];syncingMind=undefined
    lastSave=lastReport=0;urgent=false;retryAfter=0;lastBrainSig='';lastJobStart=0;repeatAct='';repeatCount=0;replay=undefined;catchupBase=undefined;lastDoc=doc
    bridgeState=loadBridgeState(id,now)
    if(view?.world){
      w=parseWorld(JSON.stringify(view.world.data))
      if(!w)throw Error('小世界存档无法识别，已暂停并保留原数据。')
      const saved=view.world.data as World
      dirty=(mode==='owner'||mode==='local')&&(saved.version!==3||saved.mapWidth!==cols||!saved.society?.registry||!saved.society.civic)
    }else if(mode==='local'||mode==='owner'){
      const {saved,recovered}=loadWorld(id,localStorage)
      w=saved??createWorld(crypto.getRandomValues(new Uint32Array(1))[0],now,mindOf(doc))
      if(recovered)notice='已从上一次本机存档恢复。'
      dirty=true
    }
    lastSave=w?.clock?.realAt??w?.stamp??0
    urgent=dirty
    return true
  }
  function persist(){
    if(!w)return false
    if(saving){dirty=urgent=true;return false}
    lastSave=w.clock?.realAt??w.stamp
    urgent=false
    if(receive){
      const payload={petId:id,token,data:{...w,weather:undefined}}
      dirty=false
      saving=invoke<SyncView&{savedToken:string}>('companion_sync',{action:'world',payload}).then(nextView=>{
        if(closed)return
        token=nextView.savedToken
        view=nextView
        notice=''
        receive(nextView)
      }).catch(async e=>{
        dirty=urgent=true
        notice='小世界暂未保存。'+String(e)
        try{const nextView=await invoke<SyncView>('companion_sync',{action:'status'});if(!closed){view=nextView;receive(nextView)}}catch{}
      }).finally(()=>{saving=undefined})
      return true
    }
    try{
      saveWorld(id,w,localStorage)
      dirty=false
      if(notice.startsWith('本机空间'))notice=''
      return true
    }catch{dirty=urgent=true;notice='本机空间或存储权限不足，最新进度尚未保存。';return false}
  }
  async function flush(){
    await saving
    settle()
    if(dirty&&w){
      if(notice.startsWith('小世界暂未保存'))throw Error(notice)
      persist()
      await saving
      if(dirty)throw Error(notice||'小世界暂未保存，请稍后重试。')
    }
    if(queuedSync.length&&lastDoc){
      if(!view?.worldPending)await announce(lastDoc)
      else if(bridgeState){
        enqueuePendingItems(bridgeState,queuedSync.filter(item=>item.kind==='highlight'))
        saveBridgeState(id,bridgeState)
      }
    }
    await syncingMind
  }
  async function plan(current:World,{doc,provider}:Input){
    const request={cancelled:false}
    pending=request
    model='AI 深度思考中'
    const snapDay=calendar(current).day
    const snapCritical=criticalSig(current)
    lastBrainSig=brainSig(current)
    try{
      const payload=brainPayload(current,doc,provider,{act:repeatAct,count:repeatCount})
      const answer=await invoke<unknown>('companion_chat',{action:'worldPlan',payload})
      if(closed||current!==w||mode==='owner'&&role(view,Date.now())!=='owner')return
      if(request.cancelled||current.clock?.paused||!planner(id)){model='';return}
      if(criticalSig(current)!==snapCritical||Math.abs(calendar(current).day-snapDay)>2){
        lastBrainSig='';model='';return
      }
      const prevPlan=current.aiPlan
      const decision=normalizeAiDecision(answer,current)
      if(!decision)throw Error()
      if(decision.order.act==='visit'){
        const guest=visitTarget(current,location(current).from,decision.order,payload.knownPeople)
        if(!guest){
          retryAfter=(current.clock?.realAt??current.modelAt)+20000
          model='这位居民暂时无法拜访，先按日常习惯活动。'
          return
        }
        decision.order.visitKey=guest.key
      }
      current.aiPlan=decision.plan
      current.aiOrder=decision.order
      current.wish=decision.plan.wish
      current.planned=decision.plan.wish
      if(currentMind&&current.job.thought===aiThinkingThought){
        applyPendingAiOrder(current,currentMind)
      }
      if(decision.order.thought&&decision.order.act!=='visit'){
        const lastThoughtLog=current.journal.find(e=>e.text.startsWith('「思考」'))
        const majorShift=!prevPlan||prevPlan.wish!==decision.plan.wish||prevPlan.region!==decision.plan.region||prevPlan.abyssPath!==decision.plan.abyssPath
        const entryText='「思考」'+decision.order.thought
        if(lastThoughtLog?.text!==entryText&&(majorShift||!lastThoughtLog||current.time-lastThoughtLog.at>=4*hourMs)){
          current.journal.unshift({at:current.time,text:entryText,important:false})
          if(current.journal.length>80)current.journal.length=80
        }
      }
      retryAfter=0
      model=''
      persist()
      channel?.send()
    }catch{
      if(request.cancelled||closed||current!==w)return
      retryAfter=Date.now()+20000
      model='AI 暂不可用，规则接管中'
    }
    finally{pending=undefined}
  }
  function announce(doc:SyncDocument,now=Date.now()){
    if(!queuedSync.length||syncingMind)return syncingMind??Promise.resolve()
    const items=queuedSync
    queuedSync=[]
    const bubble=items.find(item=>item.bubble)?.bubble
    if(bubble&&!news)news=bubble
    const targetId=id
    syncingMind=syncWorldItems(doc,items,(action,payload)=>invoke('companion_sync',{action,payload})).then(()=>{
      if(targetId===id&&bridgeState){
        commitSyncedItems(bridgeState,items,now)
        saveBridgeState(id,bridgeState)
      }
    }).catch(()=>{
      if(targetId===id){
        notice='已保存小世界，但陪伴记录未完整写入。'
        if(bridgeState){
          enqueuePendingItems(bridgeState,items.filter(item=>item.kind==='highlight'))
          saveBridgeState(id,bridgeState)
        }
      }
    }).finally(()=>{syncingMind=undefined})
    return syncingMind
  }
  function tick(input:Input,now=Date.now()){
    const {doc,provider}=input
    if(pending&&(input.fullscreen||!input.allowModel||!input.native||!provider||!planner(id))){
      pending.cancelled=true
      model=''
    }
    if(closed||!doc.petId||saving)return
    view=input.view;lastDoc=doc
    const mind=mindOf(doc)
    try{
      channel??=watchChannel(()=>latest,feedback,visibility)
      const first=load(input,now)
      currentMind=mind
      const info={name:doc.brain?.config.petName||'企鹅',mood:mind.mood,still:input.still}
      if(!w){
        latest={...info,notice:'等待主设备同步小世界…',model:''}
        channel.send()
        return
      }
      const weatherStatus=readWeather(w,!!input.allowWeather&&input.native&&mode!=='offline',now)
      if(mode==='observer'||mode==='offline'||now<(w.clock?.realAt??w.stamp)){
        const time=mode==='observer'&&!w.clock?playbackTime(w,now):w.time
        const syncDetail=view?.message&&view.message!=='已与服务器同步'?view.message:''
        const reason=mode==='offline'
          ?(syncDetail?'等待服务器连接（'+syncDetail+'），进度已保留。':'等待服务器连接，进度已保留。')
          :mode!=='observer'?'本机时间落后，等待对时。':''
        const clock=w.clock&&{...w.clock,realAt:now}
        latest={...info,world:{...w,time,stamp:time,clock},frozen:!!reason||clock?.paused,notice:reason,weatherStatus,model:reason?'暂停推进':'正在旁观',
          storage:view?.worldPending?'本机待同步':'世界版本 '+view?.world?.revision}
        channel.send()
        return
      }
      lastFullscreen=!!input.fullscreen
      if(input.fullscreen&&mode!=='observer'&&mode!=='offline'){
        if(w.clock)w.clock.realAt=now
        latest={...info,world:w,canSuggest:true,frozen:true,notice,weatherStatus,
          storage:mode==='owner'?(saving||view?.worldPending?'待同步':'世界版本 '+view?.world?.revision):'本机存档',
          model:'全屏应用中，小世界已暂停'}
        channel.send()
        return
      }
      const enabled=!!(input.native&&provider&&planner(id))
      if((!enabled||!input.allowModel)&&w.aiOrder){
        delete w.aiOrder
        w.planned=null
        dirty=urgent=true
      }
      const preCatchup=catchupBase??captureWorldSnapshot(w)
      const {remaining,target}=catchUp(w,now,mind)
      if(remaining){
        catchupBase=preCatchup
        latest={...info,notice:'正在分批恢复离线生活，约剩 '+remaining+' 个世界日。',model:''}
        channel.send()
        return
      }
      const afterCatchup=!!catchupBase
      const snapBefore=catchupBase??captureWorldSnapshot(w)
      catchupBase=undefined
      if(!view?.worldPending&&!dirty)void announce(doc,now)
      const aiControlled=!w.clock?.paused&&enabled&&input.allowModel&&now>=retryAfter
      lastAiControlled=aiControlled
      const previous=w.events?.heard[0]
      const changed=tickClock(w,now,mind,channel.viewing(),{first,target,aiControlled})
      if(w.job.start!==lastJobStart&&w.job.thought!==aiThinkingThought){
        lastJobStart=w.job.start
        const act=w.job.replan?'visit':w.job.act
        if(act===repeatAct)repeatCount=Math.min(12,repeatCount+1)
        else{repeatAct=act;repeatCount=1}
      }
      const report=w.events?.heard[0]
      if(!first&&report&&report!==previous&&report.via===0&&report.phase===1&&report.at>=w.time-60000&&now-lastReport>=3600000&&
        (!previous||report.at-previous.at>=3600000)&&!news){
        news=reportText(report)
        lastReport=now
      }
      if(w.aiOrder&&lastBrainSig&&brainSig(w)!==lastBrainSig)delete w.aiOrder
      const due=aiControlled&&!pending&&(!retryAfter||w.job.thought===aiThinkingThought)&&needsAiOrder(w,lastBrainSig)
      const syncItems=input.native&&bridgeState
        ?collectWorldSyncItems(snapBefore,w,bridgeState,now,{first,afterCatchup,enabled:worldMindSyncEnabled(),doc,emit:!queuedSync.length&&!syncingMind})
        :[]
      if(input.native&&bridgeState&&(first||syncItems.length||changed))saveBridgeState(id,bridgeState)
      const share=syncItems.length>0
      if(due)w.modelAt=now
      if(share)w.sharedAt=now
      dirty||=changed
      if((due||share||dirty&&(urgent||now-lastSave>=10000))&&persist()){
        if(due)void plan(w,input)
        if(share){
          queuedSync.push(...syncItems)
          if(mode==='local'&&!saving)void announce(doc,now)
        }
      }else if(share){
        queuedSync.push(...syncItems)
      }
      latest={...info,world:w,canSuggest:true,frozen:w.clock?.paused,notice,weatherStatus,
        storage:mode==='owner'?(saving||view?.worldPending?'待同步':'世界版本 '+view?.world?.revision):'本机存档',
        model:model||(w.aiOrder?'AI 逐单拍板 · '+(w.aiOrder.wish?wishes[w.aiOrder.wish]:w.aiOrder.act):w.aiPlan?'AI 深度大脑 · '+wishes[w.aiPlan.wish]:enabled?'AI 深度大脑就绪':'本地自主决策')}
    }catch(e){
      latest={name:'企鹅',notice:e instanceof Error?e.message:'无法读取本机小世界。',model:'',mood:0,still:true}
    }
    channel?.send()
  }
  function settle(setting=false){
    if(lastFullscreen||!w?.clock||!latest?.canSuggest||!currentMind)return false
    const now=Date.now(),elapsed=now-w.clock.realAt
    if(elapsed<0||!setting&&elapsed>15000||!w.clock.paused&&elapsed*w.clock.offline>replayBatch||
      mode!=='local'&&role(view,now)!=='owner')return false
    if(tickClock(w,now,currentMind,!!channel?.viewing(),{first:false,aiControlled:lastAiControlled}))dirty=true
    return true
  }
  function visibility(){
    if(settle()&&dirty)persist()
  }
  function feedback(message:Feedback){
    if(closed||!w?.events||!latest?.canSuggest||w.seed!==message.seed||
      !(mode==='local'||mode==='owner'&&role(view,Date.now())==='owner'))return
    const b=w.events
    if(message.kind==='clock'&&w.clock){
      const {field,value}=message
      if(field==='paused'?typeof value!=='boolean':!clockModes.includes(field)||typeof value!=='number'||!validSpeed(value))return
      if(!settle(true))return
      if(field==='paused')w.clock.paused=Boolean(value)
      else w.clock[field]=Number(value)
      changeRate(w,w.clock.foreground)
      latest.frozen=w.clock.paused
      dirty=true
      persist()
      channel?.send()
      return
    }else if(message.kind==='intent'){
      if(message.start!==w.job.start)return
      if(message.mode==='watch')delete w.intent
      else{
        const intent={act:message.act,mode:message.mode,until:w.time+12*hourMs}
        if(!validIntent(intent))return
        w.intent=intent
      }
    }else if(message.kind==='mount'){
      if(!w.animals)return
      if(message.id===undefined)delete w.animals.mount
      else if(w.animals.tamed.some(t=>t.id===message.id&&t.role==='mount'))w.animals.mount=message.id
      else return
    }else if(message.kind==='governance'&&w.society.civic&&[0,1,2].includes(message.mode)){
      w.society.civic.mode=message.mode
    }else if(message.kind==='settings'&&validSettings(message.settings)){
      const {density,disaster,conflict,setback}=message.settings
      b.settings={density,disaster,conflict,setback}
    }else if(message.kind==='suggest'&&b.heard.some(h=>h.id===message.id&&h.p>=0&&h.phase>0&&responses(h.kind,w!.energy).includes(message.action))){
      const e=b.active.find(e=>e.id===message.id&&!e.choice)
      if(!e||w.job.eventId===e.id||b.suggestion?.id===e.id&&e.considered)return
      b.suggestion={id:e.id,action:message.action,until:Math.min(e.end,w.time+hourMs)}
      e.considered=false
    }else return
    dirty=true
    channel?.send()
  }
  function takeNews(){
    const line=news
    news=''
    return line
  }
  return {tick,flush,takeNews,close(){closed=true;channel?.close()}}
}
