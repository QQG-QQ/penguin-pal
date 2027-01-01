import {ferryLanding,fieldWater,footPosition,planWalk,prepare,retainFerryTicket,travelCost,type March,type Pack} from './worldJourney'
import {ensureAnimals,availableLivestockKinds,attemptTargetedTame,autoSelectMount,feedRanchAnimals,hungryLivestockCount,livestockCapacity,raiseLivestockByAi,stockRanch,trySustainableHunt,tryTameWildlife,type AnimalBook,type LivestockKind} from './worldAnimals'
import {ensureAbyss} from './worldAbyss'
import type {AbyssState} from './worldAbyssData'
import type {CivState} from './worldCivData'
import {fieldStep as civStep} from './worldField'
import {buyPetCivUpgrade,ensureCiv,petPersonalVehicle,stepCivRealtime} from './worldCivSim'
import {canPlaceBuilding,buildDisplayName,customBlueprints,customPlotMature,defaultProjectLocation,demolishCustomBuild,demolishLandmark,findBuildTileForPlace,findOpenBuildTile,findOpenFarmTile,nextCustomBuildId,pickPetBlueprintIndex,projectLocation,recordChronicle,repairCustomBuild,repairLandmark,repurposeCustomBuild,repurposeLandmark,upgradeLandmark,type CustomBuild,type CustomBuildJob,type CustomPlot,type LandmarkMod,type WorldAiOrder,type WorldBrainPlan,type WorldMemory} from './worldExpansion'
import {plantRegrowthSaplings,recordMiningPit,recordTreeCut,type TerrainScar} from './worldTerrain'
import {ensureTectonics,tectonicBlocked,type TectonicState} from './worldTectonics'
import {routeProfile,walkIndex} from './worldTravel'
import {firstShifts,initializeServices} from './worldProduction'
import {adjust,firm,office,petPay,startCivic} from './worldLedger'
import {boarding,farmDuration,gather,onBoard,property,rideJob,sale,tend,useHoe} from './worldExchange'
import {knowsRegion,learn,sight,trace} from './worldKnowledge'
import {blocked,catalog,closures,hourMs,marin,responses,risky,type EventBook,type Response} from './worldEventData'
import {eventBook,progressEvents} from './worldEvents'
import {listen} from './worldNews'
import {civilization,districtTown,nearTown,openLand} from './worldCivilization'
import {encounter,foundSociety,landUse,onVehicle,resident,type Society} from './worldSociety'
import {rules} from './worldClimate'
import {culture} from './worldCommunity'
import {basinAt,geology} from './worldBiosphere'
import {environment} from './worldNature'
import type {Spaces,Stay} from './worldInteriors'
import {finishStay,pickSpace,progressSpaces,visitStay} from './worldPlaces'
import {cityTile} from './worldTown'
import {recordExploration,surveyPoint} from './worldSurvey'
import {cols,cottages,distance,fields,fromVillage,island,noise,path,regionOf,regions,sightAt,sights,sites,rows,stopAt,stops,terrain,tile,wet,xOf,yOf} from './worldMap'
import {buildings,crops,fieldCount,fish,neighbors,newLands,shoals,trades,unlocked,workIndex,workRegion,type Land} from './worldRegions'
export {crops,fish,neighbors,trades}
import type {SyncDocument} from './companionSync'

import {calendar,dayLength,rains,wakeAt,oceanClock,type Weather} from './worldCalendar'
import {projectedTime,type WorldClock} from './worldClock'
export {calendar,dayLength,seasons,skies,timeLabel} from './worldCalendar'
export const stepMs=390, offlineLimit=2*3600000
export const aiThinkingThought='正在琢磨下一步打算…'
export const finds=['发光蘑菇','雪松果','蓝羽毛','星砂','古陶片','萤石']
export const items={wood:'木材',stone:'石头',ore:'铁矿',iron:'铁锭',gem:'晶石',fruit:'果蔬',fish:'鲜鱼',egg:'鸡蛋',milk:'牛奶',coin:'贝币'}
export const actions={
  farm:'打理菜园',fish:'河边垂钓',mine:'深入矿洞',wood:'采伐木材',forage:'林间采集',
  build:'动手建造',cook:'生火做饭',feed:'照顾动物',craft:'锻造工具',explore:'探索自然',
  visit:'拜访邻居',trade:'赶集交易',rest:'歇一会儿',sleep:'回家睡觉',decorate:'布置家园'
}
export const wishes={garden:'丰收菜园',angler:'收集各地鱼类',builder:'扩建家园',wander:'寻找宝藏',friends:'结交伙伴',ranch:'经营牧场'}
export type Wish=keyof typeof wishes
export type Action=keyof typeof actions
export const requests=['farm','fish','wood','forage','cook','rest'] as const
export type RequestAction=typeof requests[number]
type Intent={mode:'company'|'direct';act:RequestAction;until:number}
export function validIntent(value:Intent){
  return !!value&&['company','direct'].includes(value.mode)&&requests.includes(value.act)&&
    Number.isSafeInteger(value.until)&&value.until>=0
}
type Goods=keyof typeof items
type Costs=Partial<Record<Goods,number>>
export const projects={
  house:['木屋', {wood:5,stone:3}],pier:['河畔凉亭',{wood:6,stone:2}],
  coop:['鸡舍',{wood:4,stone:3,fruit:2}],bridge:['跨河木桥',{wood:8,stone:4}],
  loft:['阁楼与阳台',{wood:10,stone:5,iron:2}],barn:['牛棚',{wood:8,stone:6,coin:3}],
  beacon:['山顶灯塔',{wood:6,stone:12,iron:3,gem:1}],...buildings
} as const
type Project=keyof typeof projects
type Mind={mood:number;personality:SyncDocument['pet']['personality'];calm:number;joy:number;stress:number;social:number;preference?:Partial<Record<Action,number>>}
type Job={march?:March;resupply?:true;arrival?:boolean;ride?:number;eventId?:number;response?:Response;stay?:Stay;visitKey?:number;replan?:true;act:Action;route:number[];start:number;end:number;thought:string;plot?:number;customTile?:number;project?:Project;customBuild?:CustomBuildJob;pace?:number;survey?:boolean;surveyId?:number;tameKind?:string;livestockKind?:LivestockKind}
type TravelAction=keyof typeof stops
type Trip={region:number;steps?:TravelAction[]}
type Entry={at:number;text:string;important:boolean;oldDay?:number;visitKey?:number}
export interface World {
  pack?:Pack
  clock?:WorldClock
  intent?:Intent
  scars?:TerrainScar[]
  animals?:AnimalBook
  abyss?:AbyssState
  civ?:CivState
  tectonics?:TectonicState
  customPlots?:CustomPlot[]
  customBuilds?:CustomBuild[]
  landmarkMods?:Record<string,LandmarkMod>
  aiPlan?:WorldBrainPlan
  aiOrder?:WorldAiOrder
  chronicle?:WorldMemory[]
  version:1|2|3;mapWidth?:number;seed:number;rng:number;time:number;stamp:number;energy:number;feeling:number
  events?:EventBook;spaces?:Spaces;surveys?:number;tracks?:number[];wild?:string[];society:Society
  lands:Land[];trip?:Trip;nextTrip:number;nextBuild:number
  morningDay?:number;weather?:Weather
  home:number;bag:Record<Goods,number>;built:Project[];decor:string[];collection:string[]
  beds:{kind:number;watered:number;planted:number;untilled?:true}[];journal:Entry[];job:Job
  wish:Wish;planned:Wish|null;affinity:Record<Action,number>;friends:number[];village:number
  depth:number;tool:number;harvest:number;renovations:number;failedFish:number
  modelAt:number;sharedAt:number
}
const memoryInterests:[Action,RegExp][]=[
  ['fish',/钓鱼|垂钓|鲜鱼|小鱼|海鲜|鱼汤/],
  ['farm',/种菜|种花|菜园|植物|园艺|草莓|果蔬/],
  ['cook',/做饭|美食|烘焙|甜点|咖啡|茶|料理/],
  ['explore',/旅行|远行|看海|爬山|散步|露营|星空|自然/],
  ['mine',/矿石|宝石|水晶|地质|洞穴/],
  ['craft',/手工|木工|做东西|修理|画画|设计/],
  ['visit',/聚会|交友|聊天|热心|分享|朋友/]
]
function memoryPreference(doc:SyncDocument):Partial<Record<Action,number>>|undefined{
  const list=doc.memories
  if(!Array.isArray(list)||!list.length)return undefined
  const counts:Partial<Record<Action,number>>={}
  let any=false
  for(const m of list.slice(-60)){
    if(!m||m.deleted||typeof m.text!=='string')continue
    if(m.text.startsWith('小世界 · ')||m.text.startsWith('【近况】小世界'))continue
    for(const [act,pattern] of memoryInterests){
      if(pattern.test(m.text)){
        const next=Math.min(2,(counts[act]??0)+1)
        counts[act]=next
        any=true
      }
    }
  }
  return any?counts:undefined
}
export function mindOf(doc:SyncDocument):Mind{
  const enabled=doc.brain?.config.moodEnabled!==false
  const {calm=0,happy=0,worry=0,heartache=0,sad=0,jealous=0,sweet=0}=enabled?doc.brain?.emotions??{}:{}
  const preference=memoryPreference(doc)
  return {mood:enabled?doc.pet.mood:65,personality:doc.pet.personality,calm,joy:happy,
    stress:worry+sad+heartache+jealous,social:sweet,...(preference?{preference}:{})}
}
function zeros<T extends string>(labels:Record<T,string>){
  return Object.fromEntries(Object.keys(labels).map(k=>[k,0])) as Record<T,number>
}
export function migrateClock(w:World){
  if(w.version!==1)return
  const offset=w.stamp-w.time,oldDay=1200000
  for(const row of w.journal)row.oldDay=Math.floor(row.at/oldDay)+1
  for(const b of w.beds){
    if(b.planted)b.planted=w.stamp-Math.round((w.time-b.planted)*dayLength/oldDay)
  }
  w.job.start+=offset;w.job.end+=offset
  w.time=w.stamp
  w.morningDay=calendar(w).day
  w.version=2
}
export function fromPreview(p:number){
  return tile(p%256+128,Math.floor(p/256)+96)
}
function relocatePreview(w:World){
  delete w.job.march
  const previous=w.job.route.map(fromPreview)
  w.home=fromPreview(w.home)
  if(previous.every(p=>xOf(p)>=239&&xOf(p)<273&&yOf(p)>=180&&yOf(p)<203)){
    w.job.route=previous
    return
  }
  const {act,plot,project}=w.job
  const old=destination(w)
  const x=old%256,y=Math.floor(old/256)
  const area=regions.reduce((a,_,i)=>{
    const dist=(k:number)=>(regions[k].x/2-x)**2+(regions[k].y/2-y)**2
    return dist(i)<dist(a)?i:a
  },0)
  w.job.route=[regions[area].center]
  const point=act==='farm'&&plot!==undefined&&plot>=0?fields[plot]:
    area&&act in stops?stopAt(area,act as TravelAction):target(w,act,project)
  // Preview roads may now lie under cliffs. Preserve the pending action, never grant it early.
  w.job.route=[point]
}
export function settleContinent(w:World){
  if(w.version===3){
    if(w.mapWidth===undefined)relocatePreview(w)
    w.mapWidth=cols
    return
  }
  migrateClock(w)
  delete w.job.march
  w.home=fromVillage(w.home)
  w.job.route=w.job.route.map(fromVillage)
  w.lands=newLands()
  w.friends.push(...neighbors.slice(2).map(()=>0))
  w.nextTrip=w.time
  w.nextBuild=w.time
  w.version=3;w.mapWidth=cols
}
const stripSize=4
const newBed=(i:number):World['beds'][number]=>({kind:0,watered:0,planted:0,...(i>=stripSize?{untilled:true}:{})})
function roll(w:World){
  w.rng=(Math.imul(w.rng,1664525)+1013904223)>>>0
  return w.rng/4294967296
}
function pick<T>(w:World,values:T[]){return values[Math.floor(roll(w)*values.length)]}
function note(w:World,text:string,important=false,at=w.time){
  w.journal.unshift({at,text,important})
  if(w.journal.length>80)w.journal.pop()
}
export function initializeCivic(w:World){
  const b=w.society.civic
  if(b?.basins)return
  const map=civilization(w.seed)
  if(b)return initializeServices(map,w.society)
  startCivic(w,map)
  initializeServices(map,w.society)
  firstShifts(map,w.society)
  sight(w,location(w).from)
}
export function createWorld(seed:number,now:number,mind:Mind):World{
  const time=now
  const home=pickHome(seed,mind)
  const w:World={version:3,mapWidth:cols,seed,rng:seed,time,stamp:now,energy:90,feeling:0,
    events:eventBook(now),society:foundSociety(seed,calendar({time}).day),lands:newLands(),nextTrip:now+60000,nextBuild:now,
    home,bag:zeros(items),built:[],collection:[],decor:[],journal:[],beds:Array.from({length:12},(_,i)=>newBed(i)),
    job:{act:'rest',route:[home],start:0,end:time,thought:''},wish:'garden',planned:null,affinity:zeros(actions),
    friends:neighbors.map(()=>0),village:0,depth:0,tool:0,harvest:0,renovations:0,failedFish:0,modelAt:0,sharedAt:0}
  w.bag.wood=2
  initializeCivic(w)
  ensureAbyss(w)
  ensureCiv(w)
  ensureTectonics(w)
  if(calendar(w).hour>=6)morning(w,mind)
  w.job=decide(w,mind)
  progressSpaces(w)
  return w
}
function pickHome(seed:number,m:Mind){
  const preference={quiet:1,playful:2,gentle:0,warm:0}
  return cottages[noise(seed,701)<.7?preference[m.personality]:Math.floor(noise(seed,702)*cottages.length)]
}
export const goals:Record<Wish,Action[]>={
  garden:['farm','forage','cook'],angler:['fish','cook'],builder:['wood','mine','build','decorate'],
  wander:['explore','mine','craft'],friends:['visit','trade'],ranch:['feed','farm','trade']
}
export function destination(w:World){return w.job.route[w.job.route.length-1]}
export function playbackTime(w:World,now:number){
  const midnight=new Date(w.time).setHours(24,0,0,0)
  return Math.max(w.time,Math.min(projectedTime(w,now),w.job.end-1,midnight-1))
}
export function neighborJob(w:World,i:number){
  const a=resident(w,i)
  return a.task
}
function villageDay(w:World){
  const before=w.village
  w.village+=w.society.counts[0].event==='洪水'?0:2
  const unlock=[4,12,24].find(n=>before<n&&w.village>=n)
  if(unlock&&nearTown(civilization(w.seed),location(w).from)===0)note(w,'邻居们一起修好了'+(unlock===4?'村口路灯':unlock===12?'风车':'集市钟楼')+'。',true)
}
function morning(w:World,m:Mind){
  const {day,festival}=calendar(w)
  if(w.morningDay!==undefined&&w.morningDay>=day)return
  if(w.morningDay!==undefined&&w.morningDay<day){
    villageDay(w)
    w.feeling=Math.trunc(w.feeling/2)
    if(w.civ){
      const localTown=nearTown(civilization(w.seed),destination(w))
      const aqi=w.civ.towns[localTown]?.env?.aqi??0
      if(aqi>=70){
        w.feeling=Math.max(-15,w.feeling-1)
        note(w,'清晨空气雾蒙蒙的（AQI '+aqi+'），出门前戴好了口罩，希望城镇早点治理好污染。')
      }
    }
  }
  w.morningDay=day
  const preference:Record<Mind['personality'],Wish[]>={quiet:['angler','garden'],gentle:['garden','ranch'],playful:['wander','builder'],warm:['friends','ranch']}
  const likes=preference[m.personality]
  const everyday=Object.keys(goals) as Wish[]
  const options=[...everyday,...likes,...likes]
  if(m.mood<45||m.stress>40)options.push('angler','garden','angler')
  if(m.mood>78||m.joy>45)options.push('wander','friends','builder')
  if(festival)options.push('friends','friends','friends')
  if(day&&day%7===0)for(const a of Object.keys(actions) as Action[])w.affinity[a]=Math.trunc(w.affinity[a]*.6)
  for(const wish of everyday)if(goals[wish].some(a=>w.affinity[a]>=5))options.push(wish)
  if(w.aiOrder||w.aiPlan){
    if(w.aiOrder?.wish)w.wish=w.aiOrder.wish
    else if(w.planned)w.wish=w.planned
    w.planned=null
    return
  }
  w.wish=w.planned??pick(w,options)
  note(w,(w.planned?'昨晚想好了，':'今天想试试')+wishes[w.wish]+'。'+(festival?'今天是'+festival+'！':''))
  w.planned=null
}
export function mature(w:World,i:number){
  const b=w.beds[i]
  return !!b.planted&&b.watered>=2&&w.time-b.planted>=farmDuration(w,i)
}
export function nextSite(w:World):Project|undefined{
  const preferred:Record<Wish,Project[]>={angler:['pier','dock'],builder:['house','bridge'],ranch:['coop','barn'],
    garden:['terrace','glasshouse'],wander:['beacon','pier'],friends:['bakery','library']}
  const available=(Object.keys(projects) as Project[]).filter(key=>{
    if(w.built.includes(key))return false
    const index=workIndex(key)
    if(index>=0)return w.built.includes('house')&&w.lands[workRegion(index)].visits
    return key!=='loft'||w.built.includes('house')
  })
  const score=(key:Project)=>{
    const slot=workIndex(key)
    const bias=preferred[w.wish].includes(key)?3:1
    const need=key==='pier'&&w.failedFish>=2?3:1
    return bias*need*(slot<0?2:1)*(.2+noise(w.seed+(w.morningDay??0),slot<0?Object.keys(projects).indexOf(key):slot+7))
  }
  return available.sort((a,b)=>score(b)-score(a))[0]
}
function missing(w:World,cost:Costs){
  return (Object.keys(cost) as Goods[]).find(k=>w.bag[k]<cost[k]!)
}
function pay(w:World,cost:Costs){
  if(missing(w,cost))return false
  if(cost.coin&&!petPay(w,firm(0,1),cost.coin,'工程'))return false
  for(const k of Object.keys(cost) as Goods[])if(k!=='coin')w.bag[k]-=cost[k]!
  return true
}
function material(w:World,k:Goods):Action{
  if(k==='wood')return 'wood'
  if(k==='fruit')return 'forage'
  if(k==='coin')return w.bag.fruit>=2||w.bag.fish?'trade':'forage'
  if(k==='iron'&&w.bag.ore>=2)return 'craft'
  return 'mine'
}
function target(w:World,act:Action,project?:Project){
  if(act==='sleep'){
    const area=regionOf(destination(w))
    const shelter=area===island?'hut':area===2?'lodge':area===6?'camp':area===7?'caravan':undefined
    if(shelter&&w.built.includes(shelter)){
      const lodge=projectLocation(w,shelter)
      if(distance(lodge,destination(w))<=30)return lodge
    }
    return area&&nearTown(civilization(w.seed),destination(w))<0?destination(w):w.home
  }
  if(act==='decorate')return w.home
  if(act==='build'){
    return projectLocation(w,project!)
  }
  return sites[act]
}
function choices(w:World,m:Mind){
  const {sky,festival}=calendar(w),b=w.bag
  const quiet=m.personality==='quiet',lively=m.personality==='playful'
  const low=m.mood+w.feeling<45||m.stress>48
  const weights:Record<Action,number>={
    farm:m.personality==='gentle'?6:3,fish:quiet||m.calm>42?7:2,mine:low?1:3,wood:2,forage:3,
    build:0,rest:low?10:1,cook:b.fruit||b.fish||b.egg||w.animals?.meat?3:0,feed:w.animals?.livestock.length&&b.fruit&&w.society.civic?.garden.fed!==w.society.day?5:0,
    craft:b.ore>=2||b.iron&&w.tool<4?4:0,explore:lively||m.joy>40?7:2,
    visit:festival?16:m.personality==='warm'||m.social>18?8:2,trade:b.fruit>=2||b.fish?3:0,
    sleep:0,decorate:w.built.includes('house')&&b.wood>=2?4:0
  }
  if(rains(sky)||sky===3){weights.cook*=3;weights.fish*=w.built.includes('pier')?2:.2;weights.explore*=.3}
  if(w.beds.some((_,i)=>mature(w,i))||w.customPlots?.some(b=>customPlotMature(w,b,farmDuration(w,0))))weights.farm+=8
  const atHomeValley=regionOf(destination(w))===0
  if(atHomeValley&&hungryLivestockCount(w)>0){
    const feedNeed=Math.ceil((w.animals?.livestock.length??0)/6)
    if(b.fruit>=feedNeed&&w.society.civic?.garden.fed!==w.society.day)weights.feed+=2
  }
  if(b.coin<10&&(b.fruit>=6||b.fish>=3))weights.trade+=4
  if(m.preference){
    for(const [act,bonus] of Object.entries(m.preference) as [Action,number][]){
      if(weights[act]>0&&bonus>0)weights[act]+=bonus
    }
  }
  for(const a of Object.keys(weights) as Action[]){
    if(!weights[a])continue
    const bias=1+w.affinity[a]*.08
    const aiBoost=w.aiPlan?.focus.includes(a as never)?2.4:1
    weights[a]*=bias*aiBoost*(goals[w.wish].includes(a)?3:1)*(w.job.act===a?.18:1)
  }
  return weights
}
function wantsSleep(w:World,m:Mind){
  const {day,hour}=calendar(w)
  if(hour<6)return w.morningDay!==day
  const tired=(100-w.energy)/100+m.stress/150
  const awake=m.personality==='playful'?.55:m.personality==='quiet'?-.3:0
  return hour>=Math.min(23.75,21.5+noise(w.seed+37,day)*1.7+awake-tired)
}
function wakeTime(w:World,m:Mind){
  const dawn=wakeAt(w.time)
  const rested=w.energy/100-m.stress/150
  const minutes=30+noise(w.seed+43,calendar({time:dawn}).day)*60-rested*35
  return dawn+Math.max(5,Math.round(minutes))*60000
}
function nextCustomBuild(w:World):{job:CustomBuildJob;cost:Costs;title:string}|undefined{
  const alert=!!w.abyss?.towns.some(t=>t.alert>=40||t.underSiege)
  const policy=w.aiPlan?.ruinPolicy,buildFocus=w.aiPlan?.buildFocus
  const list=w.customBuilds??[]
  const seedKey=w.seed+(w.morningDay??0)*13+list.length*31
  const n0=noise(seedKey,911),n1=noise(seedKey,919),n2=noise(seedKey,929)
  const broken=list.find(b=>b.hp<100)
  if(broken){
    if(broken.hp===0&&(policy==='demolish'||!policy&&n0<.24))return {job:{op:'demolish',id:broken.id,p:broken.p},cost:{},title:'拆除废墟'+broken.name}
    if(broken.hp===0&&policy==='repurpose'){
      const bp=pickPetBlueprintIndex(w,regionOf(broken.p),alert,n2,broken.kind,buildFocus)
      return {job:{op:'repurpose',id:broken.id,bp,p:broken.p},cost:{wood:4,stone:6},title:'改建'+broken.name+'为'+customBlueprints[bp].name}
    }
    return {job:{op:'repair',id:broken.id,p:broken.p},cost:{wood:3,stone:2},title:(broken.hp===0?'重建':'修复')+broken.name}
  }
  if(w.landmarkMods){
    const key=Object.keys(w.landmarkMods).find(k=>{
      const m=w.landmarkMods![k]
      return w.built.includes(k as Project)&&!m.demolished&&m.hp<100
    })
    if(key){
      const m=w.landmarkMods[key]
      const title=m.name??projects[key as Project][0]
      if(m.hp===0&&key!=='house'&&(policy==='demolish'||!policy&&n0<.2))return {job:{op:'demolishLandmark',landmark:key,p:projectLocation(w,key)},cost:{},title:'拆除废墟'+title}
      if(m.hp===0&&key!=='house'&&policy==='repurpose'){
        const p=projectLocation(w,key)
        const bp=pickPetBlueprintIndex(w,regionOf(p),alert,n2,m.kind,buildFocus)
        return {job:{op:'repurposeLandmark',landmark:key,bp,p},cost:{wood:4,stone:6},title:'改建'+title+'为'+customBlueprints[bp].name}
      }
      return {job:{op:'repairLandmark',landmark:key,p:projectLocation(w,key)},cost:{wood:3,stone:2},title:(m.hp===0?'重建':'修复')+title}
    }
  }
  if(w.time<w.nextBuild)return
  if(nextSite(w)||w.built.length<7)return
  if(w.bag.wood<10&&w.bag.stone<6)return
  const intact=list.filter(item=>item.hp===100)
  if(intact.length&&n0<.26){
    const target=alert
      ?intact.find(b=>customBlueprints.find(bp=>bp.kind===b.kind)?.category!=='defense')
      :intact.find(b=>customBlueprints.find(bp=>bp.kind===b.kind)?.category==='defense')??intact[Math.floor(n1*intact.length)]
    if(target){
      const bp=pickPetBlueprintIndex(w,regionOf(target.p),alert,n2,target.kind,buildFocus)
      return {job:{op:'repurpose',id:target.id,bp,p:target.p},cost:{wood:4,stone:6},title:'改建'+target.name+'为'+customBlueprints[bp].name}
    }
  }
  if(!alert&&intact.length>=6&&n0>=.26&&n0<.34){
    const extra=intact.find(b=>customBlueprints.find(bp=>bp.kind===b.kind)?.category==='defense')??intact[Math.floor(n1*intact.length)]
    if(extra)return {job:{op:'demolish',id:extra.id,p:extra.p},cost:{},title:'拆除腾地'+extra.name}
  }
  if(intact.length&&n0>=.34&&n0<.56){
    const b=intact[Math.floor(n1*intact.length)]
    return {job:{op:'upgrade',id:b.id,p:b.p},cost:{wood:6+b.level*2,stone:4+b.level*2},title:'扩建'+b.name+'至 '+(b.level+1)+' 级'}
  }
  if(alert&&n0>=.56&&n0<.68){
    const lm=w.built.find(k=>k!=='house'&&k!=='pier'&&k!=='bridge'&&!w.landmarkMods?.[k]?.demolished&&!w.landmarkMods?.[k]?.kind)
    if(lm){
      const p=projectLocation(w,lm)
      const bp=pickPetBlueprintIndex(w,regionOf(p),true,n2,undefined,buildFocus)
      return {job:{op:'repurposeLandmark',landmark:lm,bp,p},cost:{wood:4,stone:6},title:'改建'+projects[lm][0]+'为'+customBlueprints[bp].name}
    }
  }
  const anchor=destination(w)
  const bp=pickPetBlueprintIndex(w,regionOf(anchor),alert,n2,undefined,buildFocus)
  const spec=customBlueprints[bp]
  if(missing(w,spec.cost))return
  const p=findOpenBuildTile(w,anchor)
  if(p===undefined)return
  return {job:{op:'new',bp,p},cost:spec.cost,title:'新建'+spec.name}
}
function chooseAction(w:World,m:Mind,project?:Project,customPlan?:ReturnType<typeof nextCustomBuild>):[Action,string,boolean?]{
  const {sky,festival}=calendar(w)
  if(wantsSleep(w,m))return ['sleep','困了，明天再接着忙吧。']
  if(w.energy<18)return w.bag.fruit||w.bag.fish||w.bag.egg||w.animals?.meat?['cook','肚子咕咕叫了，先做点好吃的。']:['rest','累啦，坐在树荫里歇会儿。']
  const suggested=w.intent
  if(suggested){
    delete w.intent
    const {act,mode,until}=suggested
    if(until<w.time)note(w,'上次的提议已经过时，重新想想。')
    else if(act==='cook'&&!w.animals?.meat&&!w.bag.egg&&!w.bag.fruit&&!w.bag.fish)return ['forage','还没有能做饭的食材，先去找些野果。']
    else if(sky===5&&['fish','wood'].includes(act))return ['rest','打雷了，等天气好些再出门。']
    else if(mode==='direct'||roll(w)<(goals[w.wish].includes(act)?.9:.45))
      return [act,(mode==='direct'?'这次按你的选择，':'听了你的提议，想去')+actions[act]+'。',true]
    else note(w,'记住了你提到的「'+actions[act]+'」，现在更想做别的事。')
  }
  if(festival&&!w.job.replan&&w.job.act!=='visit'&&roll(w)<.25)return ['visit','过节了，想去看看朋友们！']
  if(customPlan&&(customPlan.job.op==='repair'||customPlan.job.op==='repairLandmark'||customPlan.job.op==='demolish'||customPlan.job.op==='demolishLandmark')){
    const lack=missing(w,customPlan.cost)
    if(!lack)return ['build',(customPlan.job.op.startsWith('demolish')?'打算清理旧址，去':'建筑受损了，先去')+customPlan.title+'！']
    if(roll(w)<.65)return [material(w,lack),'为了'+customPlan.title+'，还得攒 '+(customPlan.cost[lack]!-w.bag[lack])+' 份'+items[lack]+'。']
  }
  if(project&&w.time>=w.nextBuild){
    const [title,cost]:readonly [string,Costs]=projects[project],lack=missing(w,cost)
    if(!lack&&roll(w)<(w.wish==='builder'?.87:.48))return ['build','材料够啦，去建'+title+'！']
    if(lack&&roll(w)<(w.wish==='builder'?.6:.34))
      return [material(w,lack),'为了建'+title+'，还得攒 '+(cost[lack]!-w.bag[lack])+' 份'+items[lack]+'。']
  }
  if(customPlan&&w.time>=w.nextBuild){
    const lack=missing(w,customPlan.cost)
    if(!lack&&roll(w)<(w.wish==='builder'?.78:.42))return ['build','材料充足，去'+customPlan.title+'！']
    if(!project&&lack&&roll(w)<(w.wish==='builder'?.5:.25))
      return [material(w,lack),'为了'+customPlan.title+'，还得攒 '+(customPlan.cost[lack]!-w.bag[lack])+' 份'+items[lack]+'。']
  }
  if(w.energy>45&&roll(w)<.07)return ['rest','什么也不做，听一会儿风。']
  const weights=choices(w,m)
  if(w.job.replan)weights.visit=0
  let n=roll(w)*Object.values(weights).reduce((s,v)=>s+v,0)
  const a=(Object.keys(weights) as Action[]).find(k=>(n-=weights[k])<0)??'rest'
  const reason=rains(sky)&&a==='fish'?'听着雨声钓鱼，真好。':m.mood+w.feeling<45?'心情有些低落，想换换空气。':
    goals[w.wish].includes(a)?'惦记着「'+wishes[w.wish]+'」，先去'+actions[a]+'。':'忽然想去'+actions[a]+'。'
  return [a,reason]
}
function surveyTarget(w:World,m:Mind){
  const {sky,hour}=calendar(w)
  if(!w.built.includes('pier')||w.energy<32||[1,3,4,5].includes(sky)||hour>21.85)return
  const interest=(w.wish==='wander'?.4:.19)+(m.personality==='playful'?.15:0)
  if(roll(w)>interest*Math.max(.1,(m.mood+w.feeling-m.stress)/65))return
  const range=26+Math.floor(Math.sqrt(w.surveys??0))
  let best:number|undefined,score=0
  for(let i=0;i<8;i++){
    const id=Math.floor(roll(w)*(2*range+1)**2),{x,y}=surveyPoint(id)
    if(x>=0&&x<cols&&y>=0&&y<rows)continue
    const last=w.tracks?.includes(id)
    const d=Math.hypot(x-xOf(destination(w)),y-yOf(destination(w)))
    const value=(.2+roll(w))*(last?.15:1)/(1+d/(m.personality==='playful'?600:260))
    if(value>score){score=value;best=id}
  }
  return best
}
function chooseRegion(w:World,m:Mind,act:Action){
  const {sky,hour}=calendar(w),here=regionOf(destination(w))
  if(act==='rest'&&here)return here
  if(!['fish','wood','forage','explore','mine','visit','trade'].includes(act)||w.energy<24||sky===5||hour>21.85)return 0
  const aiRegion=w.aiPlan?.region
  const resIdx=['fish','mine','wood','forage'].indexOf(act)
  const localEmpty=resIdx>=0&&basinAt(w.society,destination(w))?.reserves[resIdx]===0
  const chance=act==='explore'?.76:goals[w.wish].includes(act)?.36:.18
  const desire=chance*(.35+w.energy/100)*(m.personality==='playful'?1.35:1)*(rains(sky)?.45:1)+(aiRegion&&aiRegion!==here&&unlocked(aiRegion,w.built)?.25:0)+(localEmpty?.35:0)
  if(roll(w)>desire+(here?.28:0))return 0
  const net=civilization(w.seed)
  const weights=regions.map(({center},i)=>{
    if(!i||!unlocked(i,w.built)||act!=='explore'&&!knowsRegion(w,i))return 0
    const town=knowsRegion(w,i)?districtTown(net,i):undefined,land=w.lands[i]
    if((act==='visit'||act==='trade')&&!town)return 0
    if(act==='mine'&&!openLand(w.seed,sights[i][0].p))return 0
    if(resIdx>=0&&basinAt(w.society,center)?.reserves[resIdx]===0)return 0
    let weight=land.visits?1:act==='explore'?(petPersonalVehicle(w)?7:5):(petPersonalVehicle(w)?5:3)
    if(i===here)weight*=5
    else if(w.time-land.last<3600000)weight*=.25
    if(aiRegion===i)weight*=4
    if(!town&&(m.personality==='quiet'||w.wish==='wander'||m.stress>40))weight*=2
    if(town&&(m.personality==='warm'||w.wish==='friends'))weight*=2
    if(act==='wood'&&w.time-land.cut<dayLength)weight*=.15
    return weight/(1+distance(center,destination(w))/(w.energy*5))
  })
  let draw=roll(w)*weights.reduce((s,v)=>s+v,0)
  return weights.findIndex(weight=>(draw-=weight)<0)
}
function resourceSite(seed:number,region:number,act:'fish'|'wood'){
  const center=stopAt(region,act)
  for(let radius=0;radius<=32;radius++)for(let x=-radius;x<=radius;x++){
    const y=radius-Math.abs(x)
    for(const p of [center+tile(x,y),center+tile(x,-y)]){
      if(regionOf(p)!==region||terrain(seed,p)!=='grass')continue
      const nearby=[1,-1,cols,-cols].some(d=>{
        const t=terrain(seed,p+d)
        return act==='fish'?wet(t):t==='grove'&&openLand(seed,p+d)
      })
      if(nearby&&openLand(seed,p))return p
    }
  }
}
function excursion(w:World,m:Mind,act:Action){
  const region=chooseRegion(w,m,act)
  if(region<1)return
  const town=districtTown(civilization(w.seed),region)
  if(act==='visit')return town?.p
  if(act==='trade')return town?.market
  if(act==='mine')return sights[region][0].p
  if(act==='fish'||act==='wood')return resourceSite(w.seed,region,act)
  if(act==='rest')return destination(w)
  if(act==='explore'&&knowsRegion(w,region)&&roll(w)<.2)return sights[region][0].p
  for(let i=0;i<8;i++){
    const p=regions[region].center+tile(Math.floor(roll(w)*82)-41,Math.floor(roll(w)*54)-27)
    if(regionOf(p)!==region||terrain(w.seed,p)!=='grass')continue
    if(act==='explore'||openLand(w.seed,p))return p
  }
}
function journey(w:World,from:number,to:number){
  const net=civilization(w.seed)
  return path(w.seed,from,to,w.built,p=>p===from||!blocked(w.events,p)&&!tectonicBlocked(w,p)&&cityTile(net.layout,w.society.counts,p,w.built)?.street!==false)
}
function eventPlan(w:World,m:Mind):Job|undefined{
  const b=w.events
  if(!b||w.energy<25)return
  const h=b.heard.find(h=>h.phase>0&&h.phase<4&&h.p!==marin&&b.active.some(e=>e.id===h.id&&!e.choice&&!e.considered))
  if(!h)return
  const e=b.active.find(e=>e.id===h.id)!,from=destination(w)
  const tip=b.suggestion?.id===e.id&&b.suggestion.until>w.time?b.suggestion.action:undefined
  const choices=responses(h.kind,w.energy),danger=risky(h.kind),social=choices.includes('社交')
  const interest=(social?m.personality==='warm'||w.wish==='friends':w.wish==='wander'||m.personality==='playful')
  const chance=.19+(interest?.27:0)+(tip?.27:0)+(m.mood+w.feeling-50)/350-m.stress/380
  e.considered=true
  if(roll(w)>Math.min(.86,chance)*h.trust/100||distance(from,h.p)>160)return
  if(social)choices.push('社交')
  if(choices.includes('帮忙')&&m.personality==='gentle')choices.push('帮忙')
  if(tip&&choices.includes(tip))choices.push(tip,tip)
  const ai=w.aiPlan
  if(ai){
    if((ai.abyssPath==='defender'||ai.focus.includes('build'))&&choices.includes('帮忙'))choices.push('帮忙','帮忙')
    if(ai.focus.includes('explore')&&choices.includes('调查'))choices.push('调查','调查')
    if(ai.focus.includes('visit')&&choices.includes('社交'))choices.push('社交','社交')
    if(ai.focus.includes('rest')&&choices.includes('避险'))choices.push('避险','避险')
  }
  const response=pick(w,choices)
  let target=h.p
  if(danger){
    if(response==='避险'&&distance(from,h.p)>22)return
    const radius=response==='避险'?20:7
    const x=xOf(h.p),y=yOf(h.p)
    const safe=[tile(x-radius,y),tile(x+radius,y),tile(x,y-radius),tile(x,y+radius)]
      .filter(p=>p>=0&&p<cols*rows&&distance(p,h.p)===radius&&openLand(w.seed,p)&&unlocked(regionOf(p),w.built))
      .sort((a,b)=>distance(from,a)-distance(from,b))
    if(!safe.length)return
    target=safe[0]
  }
  if(h.kind==='repair'&&blocked(b,target)){
    const road=b.routes[e.link]??civilization(w.seed).links[e.link].route
    target=road[road.indexOf(target)-1]??target
  }
  const route=journey(w,from,target)
  if(!route.length||route.length>256||!route.every(p=>unlocked(regionOf(p),w.built)))return
  const march=planWalk(w,route),end=march.arrival+25000
  if(end>=e.end||prepare(w,route,march))return
  const act=response==='社交'?'visit':response==='避险'?'rest':'explore'
  return {act,eventId:h.id,response,route,start:w.time,end,march,thought:(h.via?'听说':'看见')+'「'+catalog[h.kind].name+'」，想去'+response+'。'}
}
function aiBuildResolution(w:World,order:WorldAiOrder):{project?:Project;custom?:CustomBuildJob;cost:Costs;p:number;title:string}|{shortage:string}|undefined{
  const op=order.buildOp&&order.buildOp!=='none'?order.buildOp:'new'
  const t=order.buildTarget,from=destination(w)
  const checkCost=(cost:Costs,title:string)=>{
    const lack=missing(w,cost)
    return lack?{shortage:'打算'+title+'，但还缺 '+(cost[lack]!-w.bag[lack])+' 份'+items[lack]+'，得先凑够材料。'}:undefined
  }
  if(op==='repair'){
    const cb=t?.startsWith('c')?w.customBuilds?.find(b=>'c'+b.id===t&&b.hp<100):w.customBuilds?.find(b=>(!t||b.kind===t||b.name===t)&&b.hp<100)
    if(cb){
      const cost:Costs={wood:3,stone:2},title=(cb.hp===0?'重建':'修复')+cb.name
      return checkCost(cost,title)??{custom:{op:'repair',id:cb.id,p:cb.p},cost,p:cb.p,title}
    }
    const lmKey=Object.keys(w.landmarkMods??{}).find(k=>(!t||k===t||w.landmarkMods![k].kind===t)&&w.built.includes(k as Project)&&!w.landmarkMods![k].demolished&&w.landmarkMods![k].hp<100)
    if(lmKey){
      const cost:Costs={wood:3,stone:2},p=projectLocation(w,lmKey),title='修复'+(w.landmarkMods![lmKey].name??projects[lmKey as Project][0])
      return checkCost(cost,title)??{custom:{op:'repairLandmark',landmark:lmKey,p},cost,p,title}
    }
    return {shortage:'环顾四周没有需要修复的受损建筑。'}
  }
  if(op==='demolish'){
    const cb=t?.startsWith('c')?w.customBuilds?.find(b=>'c'+b.id===t):w.customBuilds?.find(b=>!t||b.kind===t||b.name===t)
    if(cb)return {custom:{op:'demolish',id:cb.id,p:cb.p},cost:{},p:cb.p,title:'拆除'+cb.name}
    const lm=w.built.find(k=>k!=='house'&&(!t||k===t)&&!w.landmarkMods?.[k]?.demolished)
    if(lm){const p=projectLocation(w,lm);return {custom:{op:'demolishLandmark',landmark:lm,p},cost:{},p,title:'拆除'+projects[lm][0]}}
    return {shortage:'目前没有打算拆除的建筑。'}
  }
  if(op==='upgrade'){
    const cb=t?.startsWith('c')?w.customBuilds?.find(b=>'c'+b.id===t&&b.hp===100):w.customBuilds?.find(b=>(!t||b.kind===t||b.name===t)&&b.hp===100)
    if(cb){
      const cost:Costs={wood:6+cb.level*2,stone:4+cb.level*2},title='扩建'+cb.name
      return checkCost(cost,title)??{custom:{op:'upgrade',id:cb.id,p:cb.p},cost,p:cb.p,title}
    }
    const lm=w.built.find(k=>(!t||k===t)&&!w.landmarkMods?.[k]?.demolished&&(w.landmarkMods?.[k]?.hp??100)===100)
    if(lm){
      const lvl=w.landmarkMods?.[lm]?.level??1,cost:Costs={wood:6+lvl*2,stone:4+lvl*2},p=projectLocation(w,lm),title='扩建'+projects[lm][0]
      return checkCost(cost,title)??{custom:{op:'upgradeLandmark',landmark:lm,p},cost,p,title}
    }
    return {shortage:'暂时没有可以扩建的完好建筑。'}
  }
  if(op==='repurpose'){
    const bpIdx=Math.max(0,customBlueprints.findIndex(b=>order.buildTo&&(b.kind===order.buildTo||b.name===order.buildTo)))
    const spec=customBlueprints[bpIdx]
    const cost:Costs={wood:4,stone:6}
    const cb=t?.startsWith('c')?w.customBuilds?.find(b=>'c'+b.id===t):w.customBuilds?.find(b=>!t||b.kind===t||b.name===t)
    if(cb){
      const title='改建'+cb.name+'为'+spec.name
      return checkCost(cost,title)??{custom:{op:'repurpose',id:cb.id,bp:bpIdx,p:cb.p},cost,p:cb.p,title}
    }
    const lm=w.built.find(k=>k!=='house'&&(!t||k===t)&&!w.landmarkMods?.[k]?.demolished)
    if(lm){
      const p=projectLocation(w,lm),title='改建'+projects[lm][0]+'为'+spec.name
      return checkCost(cost,title)??{custom:{op:'repurposeLandmark',landmark:lm,bp:bpIdx,p},cost,p,title}
    }
    return {shortage:'目前没有可改建的建筑。'}
  }
  const pickPlace=()=>{
    const exiled=!!w.abyss?.pet.exiled
    const targetRegion=order.region!==undefined&&unlocked(order.region,w.built)?order.region
      :order.buildPlace==='here'?regionOf(from)
      :order.buildPlace==='home'?0
      :order.buildPlace?regionOf(from)
      :exiled?regionOf(from):0
    const place=order.buildPlace??(targetRegion===0?'home':order.region!==undefined?'town':'here')
    return {targetRegion,place}
  }
  if(t&&Object.prototype.hasOwnProperty.call(projects,t)&&!w.built.includes(t as Project)){
    const key=t as Project,slot=workIndex(key)
    const {targetRegion,place}=pickPlace()
    if(slot>=0&&(!w.built.includes('house')||!unlocked(targetRegion,w.built)))return {shortage:'得先建好木屋且目标区域通达才能动工。'}
    if(key==='loft'&&!w.built.includes('house'))return {shortage:'得先建好木屋才能加建阁楼。'}
    const [name,cost]=projects[key] as readonly [string,Costs]
    const fail=checkCost(cost,'新建'+name)
    if(fail)return fail
    const fixed=key==='house'||key==='loft'||key==='bridge'
    const p=fixed?defaultProjectLocation(w,key):(findBuildTileForPlace(w,targetRegion,place,from,name)??defaultProjectLocation(w,key))
    return {project:key,cost,p,title:'新建'+name}
  }
  const bpIdx=t?customBlueprints.findIndex(b=>b.kind===t||b.name===t):-1
  if(bpIdx>=0){
    const spec=customBlueprints[bpIdx]
    if((spec.era??0)>(w.civ?.pet.knownEra??0))return {shortage:'这项时代工艺得先见识更高时代的城镇才能掌握。'}
    const fail=checkCost(spec.cost,'新建'+spec.name)
    if(fail)return fail
    const {targetRegion,place}=pickPlace()
    const p=findBuildTileForPlace(w,targetRegion,place,from,spec.kind)??findOpenBuildTile(w,targetRegion===0?w.home:from)
    if(p===undefined)return {shortage:'所选区域暂时找不到合适的建筑空地。'}
    return {custom:{op:'new',bp:bpIdx,p},cost:spec.cost,p,title:'新建'+spec.name}
  }
  const fallbackProj=nextSite(w)
  if(fallbackProj){
    const [name,cost]=projects[fallbackProj] as readonly [string,Costs]
    const fail=checkCost(cost,'新建'+name)
    if(fail)return fail
    const fixed=fallbackProj==='house'||fallbackProj==='loft'||fallbackProj==='bridge'
    const {targetRegion,place}=pickPlace()
    const p=fixed?defaultProjectLocation(w,fallbackProj):(findBuildTileForPlace(w,targetRegion,place,from,name)??defaultProjectLocation(w,fallbackProj))
    return {project:fallbackProj,cost,p,title:'新建'+name}
  }
  return {shortage:'暂时还没确定具体要建哪座建筑。'}
}
function aiRegionTarget(w:World,region:number,act:Action):number|undefined{
  const town=knowsRegion(w,region)?districtTown(civilization(w.seed),region):undefined
  if(act==='visit'&&town)return town.p
  if(act==='trade'&&town)return town.market
  if(act==='mine'&&openLand(w.seed,sights[region][0].p))return sights[region][0].p
  if(act==='fish'||act==='wood')return resourceSite(w.seed,region,act)
  for(let i=0;i<16;i++){
    const dx=Math.floor(noise(w.seed+w.time,i*13+region)*82)-41
    const dy=Math.floor(noise(w.seed+w.time,i*17+region)*54)-27
    const p=regions[region].center+tile(dx,dy)
    if(regionOf(p)===region&&terrain(w.seed,p)==='grass'&&(act==='explore'||openLand(w.seed,p)))return p
  }
  return town?.p??regions[region].center
}
export function visitOptions(w:World,from:number){
  if(!w.society.registry)return []
  const hour=calendar(w).hour
  return neighbors.flatMap((_,id)=>{
    const r=resident(w,id),bond=w.friends[id]??0
    if(!r.alive||r.age<6)return []
    const nearby=distance(r.p,from)<=28&&r.inside===undefined&&r.task!=='休息'
    const familiar=bond>=2||w.society.civic?.knowledge.people.includes(r.key)
    if(!nearby&&!familiar)return []
    const to=nearby?r.p:r.home
    const recent=w.journal.some(e=>e.visitKey===r.key&&w.time-e.at<hourMs)
    const available=!recent&&!r.sick&&!onVehicle(r)&&unlocked(regionOf(to),w.built)&&(nearby?hour>=6&&hour<21:bond>=2&&hour>=8&&hour<20)
    return [{id,key:r.key,name:r.name,role:r.role,bond,nearby,to,available}]
  })
}
export function visitTarget(w:World,from:number,order?:WorldAiOrder,offered?:{key?:number}[]){
  const options=visitOptions(w,from)
  const named=order?.thought?options.filter(a=>order.thought.includes(a.name)):[]
  if(order&&!named.length&&neighbors.some(name=>order.thought.includes(name)))return
  const choices=(named.length?named:options).filter(a=>a.available&&(!offered||offered.some(p=>p.key===a.key)))
  if(order?.visitKey!==undefined)return choices.find(a=>a.key===order.visitKey)
  if(named.length)return named.length===1?choices[0]:undefined
  const region=choices.filter(a=>order?.region===undefined||regionOf(a.to)===order.region)
  const local=region.filter(a=>a.nearby)
  const available=local.length?local:region.filter(a=>a.bond>=2)
  if(available.length)return pick(w,available)
}
function visitJob(w:World,guest:NonNullable<ReturnType<typeof visitTarget>>,from:number){
  const stay=guest.to===from?visitStay(w,guest.id,from):undefined
  return {visitKey:guest.key,...(stay?{stay}:{})}
}
function visitHost(w:World){
  const key=w.job.visitKey
  if(key!==undefined)return neighbors.findIndex((_,i)=>w.society.registry?.rows[i]?.[0]===key)
  return -1
}
function reconsiderVisit(w:World,from:number,reason='现在没有合适的拜访对象，换件事做吧。',key?:number):Job{
  if(!w.journal.some(e=>e.text===reason&&e.visitKey===key&&w.time-e.at<hourMs)){
    note(w,reason)
    if(key!==undefined)w.journal[0].visitKey=key
  }
  return {act:'rest',route:[from],start:w.time,end:w.time+60000,thought:reason,replan:true}
}
function executeAiOrder(w:World,m:Mind,order:WorldAiOrder):Job{
  if(order.wish){w.wish=order.wish;w.planned=null}
  if(order.mountId!==undefined&&w.animals){
    if(order.mountId===0)delete w.animals.mount
    else if(w.animals.tamed.some(t=>t.id===order.mountId&&t.role==='mount'))w.animals.mount=order.mountId
  }
  if(order.abyssPath&&w.abyss&&!w.abyss.pet.ranchDestroyed&&!w.abyss.pet.exiled&&order.abyssPath!=='refugee'){
    w.abyss.pet.path=order.abyssPath
    w.abyss.pet.lastPathDay=w.abyss.day
  }
  if(order.civBuy&&order.civBuy!=='none'){
    const purchased=buyPetCivUpgrade(w,order.civBuy,civilization(w.seed))
    if(purchased.ok&&purchased.msg)note(w,purchased.msg,true)
  }
  const from=destination(w)
  const fallbackLabel=order.act==='tame'?'寻访驯兽':order.act==='livestock'?'添养家畜':order.act==='event'?'查看见闻':actions[order.act as Action]
  const thought=order.thought||('决定先去'+fallbackLabel+'。')
  const holdShort=(msg:string):Job=>({act:'rest',route:[from],start:w.time,end:w.time+20000,thought:msg})

  if(order.act==='event'&&w.events){
    const b=w.events
    const h=(order.eventId?b.heard.find(x=>x.id===order.eventId):undefined)??b.heard.find(x=>x.phase>0&&x.phase<4&&x.p!==marin&&b.active.some(e=>e.id===x.id&&!e.choice))
    const e=h?b.active.find(x=>x.id===h.id&&!x.choice):undefined
    if(h&&e){
      const allowed=responses(h.kind,w.energy)
      const response=order.eventResponse&&allowed.includes(order.eventResponse)?order.eventResponse:allowed[0]
      let dest=h.p
      if(risky(h.kind)){
        const radius=response==='避险'?20:7,x=xOf(h.p),y=yOf(h.p)
        const safe=[tile(x-radius,y),tile(x+radius,y),tile(x,y-radius),tile(x,y+radius)]
          .filter(p=>p>=0&&p<cols*rows&&distance(p,h.p)===radius&&openLand(w.seed,p)&&unlocked(regionOf(p),w.built))
          .sort((a,b)=>distance(from,a)-distance(from,b))
        if(safe.length)dest=safe[0]
      }
      const route=journey(w,from,dest)
      if(route.length&&route.length<=256){
        const march=planWalk(w,route),end=march.arrival+25000
        if(end<e.end&&!prepare(w,route,march)){
          e.considered=true
          const act:Action=response==='社交'?'visit':response==='避险'?'rest':'explore'
          return {act,eventId:h.id,response,route,start:w.time,end,march,thought}
        }
      }
    }
    return holdShort('赶到时那件见闻已经过去或路不太好走，先停下来重新想想。')
  }

  if(order.act==='explore'&&order.balloon&&w.built.includes('pier')){
    const range=26+Math.floor(Math.sqrt(w.surveys??0))
    let surveyId=0
    for(let i=0;i<16;i++){
      const cand=Math.floor(noise(w.seed+w.time,i*31+7)*(2*range+1)**2),{x,y}=surveyPoint(cand)
      if(x<0||x>=cols||y<0||y>=rows){surveyId=cand;break}
    }
    const air=surveyPoint(surveyId)
    const flight=Math.max(60000,Math.ceil(Math.hypot(air.x-xOf(from),air.y-yOf(from))*rules.travel.ruralMetres*3*3600/rules.travel.balloonKph))
    const march=planWalk(w,[from],flight)
    const shortage=prepare(w,[from],march)
    if(shortage)return holdShort('想乘热气球远航，但'+shortage+'，得先筹备补给。')
    return {act:'explore',route:[from],start:w.time,end:march.arrival+flight,march,survey:true,surveyId,thought}
  }

  if(order.act==='livestock'||order.act==='feed'){
    const book=ensureAnimals(w)
    const kind=order.act==='feed'?'feed':(order.animalKind||'chicken') as LivestockKind
    const need=kind==='feed'?Math.ceil(book.livestock.length/6):2
    if(kind!=='feed'&&!availableLivestockKinds(w).includes(kind))return holdShort('先建好适合这种动物的牧舍。')
    if(kind!=='feed'&&book.livestock.length>=livestockCapacity(w)){
      delete book.pendingFeed
      return holdShort(`牧舍栏位已满（${book.livestock.length}/${livestockCapacity(w)} 只），先换点别的事做吧。`)
    }
    if(kind!=='feed'&&hungryLivestockCount(w)>0){
      delete book.pendingFeed
      return holdShort('牧场还有家畜饿着肚子，先喂饱它们再考虑添养。')
    }
    if(kind==='feed'&&w.society.civic?.garden.fed===w.society.day)return holdShort('今天已经喂过了。')
    if(need>w.bag.fruit){
      const homeBasin=basinAt(w.society,w.home)
      const wildBerries=homeBasin?.reserves[3]??10
      const hasMatureCrop=w.beds.some((_,i)=>mature(w,i))||(w.customPlots?.some(b=>customPlotMature(w,b,farmDuration(w,0)))??false)
      if(wildBerries<2){
        delete book.pendingFeed
        if(hasMatureCrop)return executeAiOrder(w,m,{day:w.society.day,at:w.time,act:'farm',thought:'林间野果还没熟，先去菜园收些成熟的果蔬。'})
        return holdShort('附近野果还没长熟，先换点别的事做。')
      }
      const attempts=(book.pendingFeed?.attempts??0)+1
      if(attempts>3){
        delete book.pendingFeed
        return holdShort('附近果蔬不足，暂缓牧场计划。')
      }
      book.pendingFeed={kind,attempts,until:w.time+dayLength}
      return executeAiOrder(w,m,{day:w.society.day,at:w.time,act:'forage',thought:'牧场还缺 '+(need-w.bag.fruit)+' 份果蔬，采齐后再回去。'})
    }
    delete book.pendingFeed
  }
  if(order.act==='tame'&&w.bag.fruit+w.bag.fish<1)return holdShort('手头没有果子或鲜鱼，得先备点口粮再去驯服野生动物。')

  let buildRes:{project?:Project;custom?:CustomBuildJob;cost:Costs;p:number;title:string}|undefined
  if(order.act==='build'){
    const resolved=aiBuildResolution(w,order)
    if(!resolved)return holdShort('暂时还没定好要建哪座建筑。')
    if('shortage' in resolved)return holdShort(resolved.shortage)
    buildRes=resolved
  }

  const act:Action=order.act==='tame'?'forage':order.act==='livestock'?'feed':order.act==='event'?'explore':order.act
  let targetTile:number|undefined
  let chosenRegion=regionOf(from)
  const guest=act==='visit'?visitTarget(w,from,order):undefined
  if(act==='visit'&&!guest)return reconsiderVisit(w,from)
  if(guest){
    targetTile=guest.to
    chosenRegion=regionOf(targetTile)
  }else if(buildRes){
    targetTile=buildRes.p
    chosenRegion=regionOf(targetTile)
  }else if(order.act==='livestock'){
    targetTile=sites.feed
    chosenRegion=0
  }else if(order.exploreUnknown&&act==='explore'){
    const unknown=regions.map((_,i)=>i).find(i=>i>0&&unlocked(i,w.built)&&!knowsRegion(w,i))
    if(unknown!==undefined){
      chosenRegion=unknown
      targetTile=aiRegionTarget(w,unknown,'explore')
    }
  }else if(order.region!==undefined&&order.region>0&&unlocked(order.region,w.built)&&knowsRegion(w,order.region)&&!['farm','cook','feed','decorate'].includes(act)){
    chosenRegion=order.region
    targetTile=aiRegionTarget(w,order.region,act)
  }

  const plot=act==='farm'?farmTarget(w):undefined
  const customTile=act==='farm'&&plot===-1?customFarmTarget(w):undefined
  if(targetTile===undefined){
    targetTile=customTile!==undefined?customTile:plot!==undefined&&plot>=0?fields[plot]:target(w,act,buildRes?.project)
  }
  const visit=!guest&&!buildRes&&order.act!=='tame'&&order.act!=='livestock'&&customTile===undefined?pickSpace(w,act,targetTile,from):undefined
  const to=visit?.to??targetTile
  const destRegion=regionOf(to)
  if(destRegion>0&&(order.region===destRegion||order.exploreUnknown))w.trip={region:destRegion}
  const route=journey(w,from,to)
  if(!route.length||route.length>2048){
    delete w.trip
    const msg='去'+regions[chosenRegion].name+'的路暂时走不通，先停下来重新打算。'
    return guest?reconsiderVisit(w,from,'没能去找'+guest.name+'，'+msg,guest.key):holdShort(msg)
  }
  const start=w.time
  const march=planWalk(w,route)
  const shortage=prepare(w,route,march,0,buildRes?.cost)
  if(shortage){
    delete w.trip
    const msg='原本打算去'+fallbackLabel+'，但'+shortage+'，得先筹备补给。'
    return guest?reconsiderVisit(w,from,'没能去找'+guest.name+'，'+shortage+'。',guest.key):holdShort(msg)
  }
  const length=routeProfile(civilization(w.seed),route).metres
  if(length>=5000)note(w,'准备前往'+regions[destRegion].name+'，全程约 '+(length/1000).toFixed(1)+' 公里。')
  const clearing=plot!==undefined&&w.beds[plot]?.untilled||customTile!==undefined&&!w.customPlots?.some(b=>b.p===customTile)
  const work=guest?(guest.nearby?1:8):act==='cook'?8:act==='rest'?5:act==='trade'?30:act==='craft'?35:clearing?24:act==='farm'?12:6
  const arrival=march.arrival
  const end=act==='sleep'?Math.max(arrival+60000,wakeTime({...w,time:arrival},m)):arrival+work*60000+15000
  if(guest&&order.thought&&!w.journal.some(e=>e.text==='「思考」'+order.thought&&w.time-e.at<4*hourMs))note(w,'「思考」'+order.thought)
  return {
    act,route,start,end:visit&&act!=='sleep'?Math.max(end,arrival+(visit.seconds+16)*1000):end,
    thought,march,
    ...(guest?visitJob(w,guest,from):{}),
    ...(visit?{stay:visit.stay}:{}),
    ...(plot!==undefined?{plot}:{}),
    ...(customTile!==undefined?{customTile}:{}),
    ...(buildRes?.project?{project:buildRes.project}:{}),
    ...(buildRes?.custom?{customBuild:buildRes.custom}:{}),
    ...(order.act==='tame'?{tameKind:order.animalKind||'auto'}:{}),
    ...(order.act==='livestock'?{livestockKind:(order.animalKind||'chicken') as LivestockKind}:{})
  }
}
export function applyPendingAiOrder(w:World,m:Mind):boolean{
  if(!w.aiOrder||w.job.thought!==aiThinkingThought)return false
  const order=w.aiOrder
  delete w.aiOrder
  w.job=executeAiOrder(w,m,order)
  return true
}
function decide(w:World,m:Mind,aiControlled=false):Job{
  if(calendar(w).hour>=6)morning(w,m)
  delete w.trip
  const injury=w.abyss?.pet.injuryDays??0
  if(injury>0){
    const from=destination(w)
    return {act:'rest',route:[from],start:w.time,end:w.time+15*60000,
      thought:`在灾变中受了伤，需要静养（预计还需 ${injury} 天恢复）。`}
  }
  if(w.animals?.pendingFeed){
    const {kind,until}=w.animals.pendingFeed
    if(aiControlled&&w.time<until&&w.energy>=18&&!w.aiOrder){
      const job=executeAiOrder(w,m,{day:w.society.day,at:w.time,thought:'回牧场继续照料动物。',...(kind==='feed'?{act:'feed' as const}:{act:'livestock' as const,animalKind:kind})})
      if(job.act!=='forage')delete w.animals.pendingFeed
      return job
    }
    delete w.animals.pendingFeed
  }
  if(w.aiOrder){
    const order=w.aiOrder
    delete w.aiOrder
    return executeAiOrder(w,m,order)
  }
  if(aiControlled){
    return {act:'rest',route:[destination(w)],start:w.time,end:w.time+15000,thought:aiThinkingThought}
  }
  const project=nextSite(w)
  const customPlan=nextCustomBuild(w)
  const [act,reason,requested]=chooseAction(w,m,project,customPlan)
  const projectReady=!!project&&!missing(w,projects[project][1])
  const useCustomBuild=act==='build'&&!!customPlan&&(!projectReady||customPlan.job.op==='repair'||customPlan.job.op==='repairLandmark'||customPlan.job.op==='demolish'||customPlan.job.op==='demolishLandmark'||reason.includes(customPlan.title))
  const plan=!requested&&act!=='sleep'&&eventPlan(w,m)
  if(plan)return plan
  if(act==='explore'||act==='trade'||act==='visit'){
    const from=destination(w),ticket=boarding(w,from)
    if(ticket){
      const ride=rideJob(w,ticket,journey(w,from,ticket.to))
      if(ride){
        note(w,'买好'+ticket.label+'票，花了 '+ticket.fare+' 贝币，去'+civilization(w.seed).towns[ticket.route.to].name+'。')
        return ride
      }
    }
  }
  const surveyId=act==='explore'?surveyTarget(w,m):undefined
  const trip=!requested&&surveyId===undefined&&w.time>=w.nextTrip?excursion(w,m,act):undefined
  const thought=trip===undefined?reason:'去'+regions[regionOf(trip)].name+'，'+reason
  const plot=act==='farm'?farmTarget(w):undefined
  const customTile=act==='farm'&&plot===-1?customFarmTarget(w):undefined
  const clearing=plot!==undefined&&w.beds[plot]?.untilled||customTile!==undefined&&!w.customPlots?.some(b=>b.p===customTile)
  const outing=trip===undefined&&act==='mine'&&openLand(w.seed,sights[0][0].p)&&roll(w)<.27?sights[0][0]:undefined
  const from=destination(w)
  const guest=act==='visit'&&trip===undefined?visitTarget(w,from):undefined
  if(act==='visit'&&trip===undefined&&!guest)return reconsiderVisit(w,from)
  const targetTile=guest?.to??(surveyId!==undefined?from:useCustomBuild?customPlan!.job.p:trip??outing?.p??(customTile!==undefined?customTile:plot!==undefined&&plot>=0?fields[plot]:target(w,act,project)))
  const visit=surveyId===undefined&&!useCustomBuild&&customTile===undefined?pickSpace(w,act,targetTile,from):undefined
  const to=visit?.to??targetTile
  // A settlement can straddle a regional boundary. The actual door may be in the home valley.
  const region=regionOf(to)
  if(trip!==undefined&&region>0&&region===regionOf(trip))w.trip={region}
  const route=journey(w,from,to)
  if(!route.length||route.length>2048){
    delete w.trip
    const sleep=act==='sleep'
    return {act:sleep?'sleep':'rest',route:[from],start:w.time,end:sleep?wakeTime(w,m):w.time+60000,
      thought:'前面的山路不好走，在这里歇一歇。'}
  }
  const start=w.time
  if(route.length>20&&!w.aiPlan&&!w.aiOrder)autoSelectMount(w,region,calendar(w).sky)
  const air=surveyId===undefined?undefined:surveyPoint(surveyId)
  const flight=air?Math.ceil(Math.hypot(air.x-xOf(from),air.y-yOf(from))*rules.travel.ruralMetres*3*3600/rules.travel.balloonKph):0
  const march=planWalk(w,route,flight)
  const reserved=act==='build'?(useCustomBuild?customPlan!.cost:project?projects[project][1]:undefined):undefined
  const shortage=prepare(w,route,march,0,reserved)
  if(shortage)return postpone(w,from,shortage)
  const length=routeProfile(civilization(w.seed),route).metres
  if(length>=5000)note(w,'准备前往'+regions[region].name+'，全程约 '+(length/1000).toFixed(1)+' 公里。')
  const work=guest?(guest.nearby?1:8):act==='cook'?8:act==='rest'?5:act==='visit'||act==='trade'?30:act==='craft'?35:clearing?24:act==='farm'?12:4
  const arrival=march.arrival
  const end=act==='sleep'?Math.max(arrival+60000,wakeTime({...w,time:arrival},m)):arrival+work*60000+Math.floor(roll(w)*60000)
  const remote=trip!==undefined&&nearTown(civilization(w.seed),to)<0
  if(guest)return {act,route,start,end,march,...visitJob(w,guest,from),thought:'去找'+guest.name+'聊聊。'}
  if(surveyId!==undefined)return {act,route,start,end:arrival+flight,march,survey:true,surveyId,
    thought:'想乘热气球出去看看，找找没见过的小动物。'}
  if(visit)return {act,route,start,end:act==='sleep'?end:Math.max(end,arrival+(visit.seconds+16)*1000),march,thought:visit.thought,stay:visit.stay}
  if(remote&&(act==='explore'||act==='rest')&&roll(w)<.37){
    const duration=rules.travel.campMinutes*60000
    const thought=calendar(w).hour>=18?'在这里等星星升起来。':'在水边或背风处扎营，听一阵风。'
    return {act,route,start,end:end+duration,march,thought}
  }
  if(clearing)return {act,route,start,end,march,plot,...(customTile!==undefined?{customTile}:{}),thought:'去田边开垦一块新地，给下次播种留些地方。'}
  return {act,route,start,end,thought:outing?'想去'+outing.name+'。'+thought:thought,march,plot,...(customTile!==undefined?{customTile}:{}),project:act==='build'&&!useCustomBuild?project:undefined,...(useCustomBuild?{customBuild:customPlan!.job}:{})}
}
function postpone(w:World,from:number,reason:string):Job{
  delete w.trip
  w.nextTrip=w.time+3600000
  const town=nearTown(civilization(w.seed),from),market=civilization(w.seed).towns[town]?.market
  const goods=w.bag.fish||w.bag.fruit>=2
  const act=w.energy<25?'rest':reason.includes('木材')||reason.includes('燃料')?'wood':
    reason==='旅费不足'&&market!==undefined&&goods?'trade':'forage'
  const target=act==='trade'?market:town===0&&(act==='wood'||act==='forage')?sites[act]:
    town<0&&act==='forage'?w.home:from
  const path=journey(w,from,target??from)
  const shore=path.findIndex(p=>terrain(w.seed,p)==='ferry')
  const steps=Math.floor(walkIndex(civilization(w.seed),path,2*3600000,planWalk(w,[from]).speed/10))
  const route=path.length?path.slice(0,Math.min(steps+1,shore>0?shore:path.length)):[from]
  const march=planWalk(w,route)
  const thought=reason+'，先'+actions[act]+'。'
  return {act,route,march,resupply:true,start:w.time,end:march.arrival+1800000,thought}
}
function collect(w:World,name:string){
  if(!w.collection.includes(name)){
    w.collection.push(name)
    note(w,'第一次发现了「'+name+'」！',true)
  }
}
function farmTarget(w:World){
  const ready=w.beds.findIndex((_,i)=>mature(w,i))
  if(ready>=0)return ready
  const thirsty=w.beds.findIndex(b=>b.planted&&b.watered<2)
  if(thirsty>=0)return thirsty
  const empty=w.beds.findIndex(b=>!b.planted&&!b.untilled)
  const next=w.beds.findIndex(b=>b.untilled)
  const g=w.society.civic!.garden
  const expand=next-empty<=stripSize||next>=12&&w.harvest>=2*next&&g.seed>=stripSize
  if(next>=0&&(g.tools||w.bag.iron)&&(empty<0||w.wish==='garden'&&expand&&roll(w)<.25))return next
  return empty
}
function customFarmTarget(w:World):number|undefined{
  const list=w.customPlots??[],duration=farmDuration(w,0)
  const ready=list.find(b=>customPlotMature(w,b,duration))
  if(ready)return ready.p
  const thirsty=list.find(b=>!b.ruined&&b.planted&&b.watered<2)
  if(thirsty)return thirsty.p
  const ruined=list.find(b=>b.ruined)
  if(ruined)return ruined.p
  const empty=list.find(b=>!b.ruined&&!b.planted)
  if(empty)return empty.p
  const g=w.society.civic!.garden
  if(g.tools||w.bag.iron)return findOpenFarmTile(w,destination(w))
}
function vary(w:World,lines:readonly string[]){
  return lines[Math.abs(Math.floor(w.time/1000)+w.rng+w.harvest+w.depth)%lines.length]
}
function farmCustom(w:World,p:number){
  if(destination(w)!==p)return '还没走到新垦农田边。'
  const list=w.customPlots??=[]
  let b=list.find(item=>item.p===p)
  if(!b){
    if(!useHoe(w))return '锄头需要修好才能开垦新地。'
    b={p,kind:0,watered:0,planted:0}
    list.push(b)
    return '在野外新开垦了一块自由农田，现已自由开垦 '+list.length+' 块。'
  }
  if(b.ruined){
    if(!useHoe(w))return '锄头需要修好才能翻整受损农田。'
    delete b.ruined
    return '重新翻整修复了受损的自由农田。'
  }
  if(!b.planted){
    const {season,sky}=calendar(w)
    if(!tend(w,true))return '还需要种子、工具或灌溉水，先整理一下菜园。'
    b.planted=w.time
    b.kind=w.built.includes('glasshouse')?Math.floor(roll(w)*crops.length):season+4*Math.floor(roll(w)*10)
    b.watered=rains(sky)||w.built.includes('terrace')?2:1
    return '在自由农田种下一株'+crops[b.kind]+'。'
  }
  if(!customPlotMature(w,b,farmDuration(w,0))){
    if(!tend(w,false))return '今天水不够，先等等雨。'
    b.watered++
    return '给自由农田的'+crops[b.kind]+'浇过水了。'
  }
  const garden=w.society.civic!.garden,compost=garden.manure>0
  if(compost)garden.manure--
  garden.seed++
  w.bag.fruit+=2+Number(compost);w.harvest++;b.planted=0;b.watered=0
  collect(w,crops[b.kind])
  return '在自由农田收获了满满一篮'+crops[b.kind]+'。'
}
function farm(w:World,i:number,customTile?:number){
  if(i<0&&customTile!==undefined)return farmCustom(w,customTile)
  if(i<0)return '菜园长势不错，拔了些杂草。'
  const b=w.beds[i]
  if(destination(w)!==fields[i])return '还没走到田边。'
  if(b.untilled){
    if(!useHoe(w))return '锄头需要修好才能开垦新地。'
    const end=i+stripSize-i%stripSize
    for(const bed of w.beds.slice(i,end))delete bed.untilled
    return '开垦了一畦新地，现在有 '+w.beds.filter(a=>!a.untilled).length+' 块耕地了。'
  }
  if(!b.planted){
    const {season,sky}=calendar(w)
    if(!tend(w,true))return '还需要种子、工具或灌溉水，先整理一下菜园。'
    b.planted=w.time
    b.kind=w.built.includes('glasshouse')&&i>=140?Math.floor(roll(w)*crops.length):season+4*Math.floor(roll(w)*10)
    b.watered=rains(sky)||i>=12&&w.built.includes('terrace')?2:1
    return vary(w,['刚种下一株'+crops[b.kind]+'。','把'+crops[b.kind]+'苗轻轻埋进松土里。','顺着田垄栽下了一株'+crops[b.kind]+'。'])
  }
  if(!mature(w,i)){
    if(!tend(w,false))return '今天水不够，先等等雨。'
    b.watered++;return vary(w,['给'+crops[b.kind]+'浇过水了。','提水润了润'+crops[b.kind]+'的根。','看着'+crops[b.kind]+'喝饱了水，叶子更精神了。'])
  }
  const garden=w.society.civic!.garden,compost=garden.manure>0
  if(compost)garden.manure--
  garden.seed++
  w.bag.fruit+=2+Number(compost);w.harvest++;b.planted=0
  collect(w,crops[b.kind])
  return vary(w,['收获了满满一篮'+crops[b.kind]+'。','把熟透的'+crops[b.kind]+'摘进背篓，沉甸甸的。','摘了一大把新鲜'+crops[b.kind]+'，闻着真香。'])
}
function fishing(w:World){
  const p=destination(w),sea=regionOf(p)>=10?oceanClock(w.time,xOf(p),yOf(p)):undefined
  const bonus=sea ? .08*sea.tide-.04*Math.abs(sea.current) : 0
  if(roll(w)>.64+w.tool*.045+(w.built.includes('pier')?.1:0)+bonus){
    w.failedFish++
    return vary(w,['鱼又溜走了，下次试试别的饵。','浮漂晃了两下又安静了，今天鱼儿挺机灵。','拉竿慢了半拍，看着水花散开笑了笑。'])
  }
  if(!gather(w,destination(w),0,4))return vary(w,['给小鱼留点恢复的时间。','这片水域刚钓过不少，改天再来。','收起钓竿，让水里的鱼群缓缓。'])
  const pool=shoals[regionOf(destination(w))]
  const caught=roll(w)<(rains(calendar(w).sky)?.22:.09)?pool[pool.length-1]:pick(w,pool.slice(0,-1))
  w.bag.fish++;w.failedFish=0;collect(w,caught)
  return vary(w,['钓到了一条'+caught+'！','甩竿没多久就拎起一条活蹦乱跳的'+caught+'！','稳稳收线，收获一条'+caught+'！'])
}
function produce(w:World,act:Action){
  const b=w.bag,region=regionOf(destination(w)),land=w.lands[region]
  switch(act){
    case 'mine':
      if(!gather(w,destination(w),1,3))return vary(w,['今天的开采量已经足够了。','矿脉今天采得差不多了，歇手留些余地。'])
      const vein=geology(w.seed,environment(w.seed,xOf(destination(w)),yOf(destination(w)))).vein
      w.depth++;b.stone+=2+Math.max(0,w.tool-Math.floor((w.spaces?.wear??0)/25))+Number(w.built.includes('crusher'));b.ore+=1+Number(roll(w)<.2+.55*vein)+Number(region===5)
      recordMiningPit(w,destination(w))
      if(w.depth%5===0||roll(w)<.13){b.gem++;collect(w,'星辉晶石');return '矿洞深处有晶石在发光！'}
      return vary(w,['从矿洞第 '+w.depth+' 层带回了石头和铁矿。','在矿洞第 '+w.depth+' 层敲下一背篓石料和铁矿。','顺着第 '+w.depth+' 层岩壁采了些结实的石头和铁矿。'])
    case 'wood':{
      const habLoss=w.events?.habitat[region]??0
      if(habLoss>=30){
        plantRegrowthSaplings(w,destination(w))
        if(w.events){
          w.events.habitat[region]=Math.max(0,habLoss-Math.min(5,3+Math.floor(w.tool/2)))
          w.events.revision++
        }
        if(gather(w,destination(w),2,1)){
          b.wood++
          return vary(w,['这片林地受损严重，先补种了一批树苗，只顺手捡了点枯枝。','看到满地枯桩心里发紧，放下锯子栽下几株新苗，顺手收了点枯枝。'])
        }
        return vary(w,['这片林地储量见底已无可拾木材，先补种了一批树苗帮林地缓口气。','看到满地枯桩且林木储量为零，放下锯子专心栽下几株新苗。'])
      }
      if(!gather(w,destination(w),2,2))return vary(w,['把这片林子留给小动物。','林子里树苗刚冒尖，先不砍这片了。','听了一会儿林风，决定今天先不动这片树。'])
      if(w.time-land.cut<dayLength){b.wood++;return vary(w,['小树还在长，沿路捡了一捆枯枝。','沿着林边拾了些干透的落枝绑成一捆。'])}
      land.cut=w.time;b.wood+=3+w.tool+Number(region===2)+Number(w.built.includes('sawmill'))
      recordTreeCut(w,destination(w))
      if(habLoss>0&&w.events){
        plantRegrowthSaplings(w,destination(w))
        w.events.habitat[region]=Math.max(0,habLoss-2)
        w.events.revision++
      }
      return vary(w,['锯好了木材，也在树桩旁种下了树苗。','备齐一捆带着松香的木料，顺手补栽了新苗。','砍完木头码放整齐，心里踏实了不少。'])
    }
    case 'forage':{
      fieldWater(w,destination(w))
      if(w.job.tameKind){
        const res=attemptTargetedTame(w,destination(w),w.job.tameKind==='auto'?undefined:w.job.tameKind)
        if(res.includes('成了我的新坐骑')||res.includes('决定跟着我一起生活'))note(w,res,true)
        return res
      }
      const hunt=trySustainableHunt(w,destination(w))
      if(hunt)return hunt
      if(!w.aiPlan&&!w.aiOrder){
        const tamed=tryTameWildlife(w,destination(w))
        if(tamed){note(w,tamed,true);return tamed}
      }
      if(!gather(w,destination(w),3,5))return vary(w,['等下一批果子成熟吧。','枝头上的果子还青着，过些时候再摘。'])
      b.fruit+=2+Number(w.built.includes('orchard'));return vary(w,['林子里的野果真甜。','在林荫下摘了满满一捧熟透的野果。','顺着林间小路采回了不少清甜果子。'])
    }
    case 'craft':
      if(w.tool<4&&(!nextSite(w)||b.iron>2)&&pay(w,{iron:1})){
        w.tool++;return '把工具打磨到了 '+w.tool+' 级。'
      }
      if(pay(w,{ore:2})){b.iron++;return vary(w,['熔炉里出了新铁锭。','趁着炉火旺，又炼出了一块亮堂的铁锭。'])}
      return vary(w,['整理好了工作台。','把零散工具归置妥当，屋里清爽多了。'])
    case 'cook':{
      const meat=w.animals?.meat??0
      if(meat)w.animals!.meat=meat-1
      const dish=meat?'炖肉':pay(w,{egg:1,milk:1})?'牛奶布丁':pay(w,{fish:1})?'盐烤鱼':pay(w,{egg:1})?'煎蛋':pay(w,{fruit:1})?'果酱':''
      if(!dish)return '再去找些食材吧。'
      collect(w,dish);w.energy+=42
      return vary(w,['自己做的'+dish+'，真好吃。','热腾腾的'+dish+'下肚，整个人暖和过来。','慢火做好了'+dish+'，吃得心满意足。'])
    }
    case 'feed':{
      if(w.job.livestockKind)return raiseLivestockByAi(w,w.job.livestockKind)
      const size=w.animals?.livestock.length??0,garden=w.society.civic!.garden
      if(!size)return '牧场空着，先添养动物吧。'
      if(garden.fed===w.society.day)return '今天已经喂过了。'
      const cost=Math.ceil(size/6)
      if(!pay(w,{fruit:cost}))return '牧场还缺 '+(cost-b.fruit)+' 份果蔬。'
      garden.fed=w.society.day
      garden.manure+=cost
      const {eggs,milk,woolCoin,sold,meat}=feedRanchAnimals(w)
      b.egg+=eggs
      b.milk+=milk
      const paid=woolCoin&&petPay(w,firm(0,2),-woolCoin,'采购')
      return '喂养了 '+size+' 只动物，消耗 '+cost+' 份果蔬。'+
        (eggs?'收蛋 '+eggs+' 枚。':'')+(milk?'鲜奶 '+milk+' 份。':'')+
        (paid?'出售毛料获得 '+woolCoin+' 贝币。':'')+(sold?sold+' 出栏，入库鲜肉 '+meat+' 份。':'')
    }
    case 'trade':
      if(!encounter(w,destination(w),true))return '没遇上开市，沿街散了会步。'
      return sale(w,nearTown(civilization(w.seed),destination(w)))
  }
}
const furnishings=['花窗','蓝色信箱','长椅','矮篱笆','盆栽','彩旗']
function finishEvent(w:World){
  const e=w.events?.active.find(a=>a.id===w.job.eventId),response=w.job.response!
  if(!e)return '到达时现场已经安静下来了。'
  e.choice=response
  const name=catalog[e.kind].name
  const gearEra=w.civ?.pet.gearEra??0
  if(response==='帮忙')e.help=1
  if(response==='社交'){
    const other=encounter(w,destination(w))
    if(other){learn(w,other.p,'交谈',other.key);w.friends[other.id]++;return '在「'+name+'」遇到了'+other.name+'，聊了一会儿。'}
  }
  if(response==='记录'||response==='调查'){
    const item=name+'手记'
    if(!w.collection.includes(item))w.collection.push(item)
    w.affinity.explore=Math.min(7,w.affinity.explore+.25)
  }
  const danger=risky(e.kind)
  w.feeling=Math.max(-15,Math.min(15,w.feeling+(danger?(gearEra>=2?0:-1):1)))
  let bountyNote=''
  if(danger){
    recordChronicle(w,calendar(w).day,'disaster_lived',regionOf(destination(w)),4)
    if(response==='帮忙'&&w.civ){
      const town=e.town>=0?e.town:nearTown(civilization(w.seed),destination(w))
      const reward=4+gearEra*2
      const paid=w.society.civic?petPay(w,office(town),-reward,'赏金'):(w.bag.coin+=reward,true)
      w.civ.pet.bounties++
      const tc=w.civ.towns[town]
      if(tc)tc.gov.approval=Math.min(100,tc.gov.approval+3)
      if(paid)bountyNote='（获城镇嘉奖 '+reward+' 枚贝币）'
    }
  }
  return '「'+name+'」 · '+(response==='避险'?'走到了安全地带。':response==='帮忙'?'搭了把手'+bountyNote+'。':response==='社交'?'在附近等了一会儿。':'花了一点时间'+response+'。')
}
function finishCustomBuild(w:World,job:CustomBuildJob){
  if(job.op==='repair'&&job.id!==undefined){
    const b=w.customBuilds?.find(item=>item.id===job.id)
    if(!b||b.hp>=100)return '建筑已经完好如初了。'
    if(!pay(w,{wood:3,stone:2}))return '修复材料不够，先放一放。'
    const wasRuined=b.hp===0
    repairCustomBuild(w,b.id)
    recordChronicle(w,calendar(w).day,'home_rebuilt',regionOf(b.p),wasRuined?4:3)
    return (wasRuined?'从废墟重建好了':'修缮好了')+b.name+'！'
  }
  if(job.op==='repairLandmark'&&job.landmark){
    const m=w.landmarkMods?.[job.landmark]
    if(!m||(!m.demolished&&m.hp>=100))return '建筑已经修好了。'
    if(!pay(w,{wood:3,stone:2}))return '修复材料不够，先放一放。'
    const wasRuined=m.hp===0||!!m.demolished
    const name=m.name??projects[job.landmark as Project]?.[0]??job.landmark
    repairLandmark(w,job.landmark)
    recordChronicle(w,calendar(w).day,'home_rebuilt',regionOf(job.p),wasRuined?4:3)
    return (wasRuined?'从废墟重建好了':'修缮好了')+name+'！'
  }
  if(job.op==='repurposeLandmark'&&job.landmark&&job.bp!==undefined){
    const spec=customBlueprints[job.bp]
    if(!canPlaceBuilding(w,job.p))return '这里已不适合施工，保留材料，重新选址。'
    if(!spec||!pay(w,{wood:4,stone:6}))return '改建材料不够，先放一放。'
    const oldName=w.landmarkMods?.[job.landmark]?.name??projects[job.landmark as Project]?.[0]??job.landmark
    repurposeLandmark(w,job.landmark,job.bp)
    w.nextBuild=w.time+3*3600000
    return '把'+oldName+'改建成了'+spec.name+'！'
  }
  if(job.op==='upgradeLandmark'&&job.landmark){
    const cur=w.landmarkMods?.[job.landmark]?.level??1
    if(!pay(w,{wood:6+cur*2,stone:4+cur*2}))return '扩建材料不够，先放一放。'
    const next=upgradeLandmark(w,job.landmark)
    if(!next)return '扩建材料不够，先放一放。'
    w.nextBuild=w.time+3*3600000
    const name=next.name??projects[job.landmark as Project]?.[0]??job.landmark
    return '把'+name+'扩建到了 '+(next.level??cur+1)+' 级！'
  }
  if(job.op==='repurpose'&&job.id!==undefined&&job.bp!==undefined){
    const b=w.customBuilds?.find(item=>item.id===job.id)
    const spec=customBlueprints[job.bp]
    if(!b||!spec||!pay(w,{wood:4,stone:6}))return '改建材料不够，先放一放。'
    const oldName=b.name
    repurposeCustomBuild(w,b.id,job.bp)
    w.nextBuild=w.time+3*3600000
    return '把'+oldName+'改建成了'+spec.name+'！'
  }
  if(job.op==='upgrade'&&job.id!==undefined){
    const b=w.customBuilds?.find(item=>item.id===job.id)
    if(!b||b.hp<100||!pay(w,{wood:6+b.level*2,stone:4+b.level*2}))return '扩建材料不够，先放一放。'
    b.level++
    w.nextBuild=w.time+3*3600000
    return '把'+b.name+'扩建到了 '+b.level+' 级！'
  }
  if(job.op==='demolish'&&job.id!==undefined){
    const removed=demolishCustomBuild(w,job.id)
    if(!removed)return '旧址已经清理完了。'
    w.bag.wood+=removed.hp>0?4:2
    if(removed.hp>0)w.bag.stone+=2
    w.nextBuild=w.time+3*3600000
    return '拆除了「'+removed.name+'」，腾出空地并回收了建材。'
  }
  if(job.op==='demolishLandmark'&&job.landmark){
    const mod=w.landmarkMods?.[job.landmark]
    const label=mod?.name??projects[job.landmark as Project]?.[0]??job.landmark
    if(!demolishLandmark(w,job.landmark))return '旧址已经清理完了。'
    w.bag.wood+=(mod?.hp??100)>0?4:2
    if((mod?.hp??100)>0)w.bag.stone+=2
    w.nextBuild=w.time+3*3600000
    return '拆除了「'+label+'」，腾出地块并回收了建材。'
  }
  if(job.op==='new'&&job.bp!==undefined){
    const spec=customBlueprints[job.bp]
    if(!canPlaceBuilding(w,job.p))return '这里已不适合施工，保留材料，重新选址。'
    if(!spec||!pay(w,spec.cost))return '材料不够，先放一放。'
    w.customBuilds??=[]
    const name=buildDisplayName(spec,job.p)
    w.customBuilds.push({id:nextCustomBuildId(w),kind:spec.kind,name,p:job.p,level:1,at:w.time,hp:100})
    w.nextBuild=w.time+3*3600000
    recordChronicle(w,calendar(w).day,'home_built',regionOf(job.p),3)
    return '新建好了「'+name+'」！'
  }
  return '材料不够，先放一放。'
}
function finish(w:World){
  if(w.job.eventId)return finishEvent(w)
  const {act,project,plot,customTile,customBuild}=w.job
  if(w.job.stay){
    const report=finishStay(w)
    if(report)return report
  }else if(act==='mine')return '入口不适合继续深入，在外面观察了岩层。'
  if(w.spaces&&['mine','wood','build'].includes(act))w.spaces.wear=Math.min(100,(w.spaces.wear??0)+1)
  switch(act){
    case 'farm':return farm(w,plot!,customTile)
    case 'fish':return fishing(w)
    case 'build':
      if(customBuild)return finishCustomBuild(w,customBuild)
      if(project&&!w.built.includes(project)&&pay(w,projects[project][1])){
        w.built.push(project);property(w,project)
        const builtAt=destination(w)
        if(project!=='house'&&project!=='loft'&&project!=='bridge'&&builtAt!==defaultProjectLocation(w,project)){
          w.landmarkMods??={}
          w.landmarkMods[project]={...(w.landmarkMods[project]??{hp:100}),p:builtAt}
        }
        if((project==='coop'||project==='barn')&&!w.aiPlan&&!w.aiOrder)stockRanch(w)
        while(w.beds.length<fieldCount(w.built))w.beds.push(newBed(w.beds.length))
        if(w.built.length>=7)w.nextBuild=w.time+3*3600000
        return '终于建好了'+projects[project][0]+'！'
      }
      return '材料不够，先放一放。'
    case 'decorate':{
      const left=furnishings.filter(s=>!w.decor.includes(s))
      if(!pay(w,{wood:2}))return '还缺一些木材。'
      w.renovations++
      if(!left.length)return '给屋顶换了个颜色。'
      const item=pick(w,left)
      w.decor.push(item)
      return '给家里添了'+item+'。'
    }
    case 'visit':{
      const person=encounter(w,destination(w),false,w.job.visitKey)
      if(!person){
        const id=visitHost(w)
        return id>=0?'到了地方，没见到'+resident(w,id).name+'，改天再来。':'没有遇到熟人，自己逛了一会儿。'
      }
      const i=person.id
      const directions=learn(w,person.p,'交谈',person.key)
      w.friends[i]++
      const festival=calendar(w).festival
      if(festival&&person.task.startsWith('参加')&&person.elapsed>=0){collect(w,festival+'纪念章');return '和'+person.name+'在'+festival+'集会上交换了纪念章。'}
      if(w.friends[i]%4===0&&adjust(w.society,person.town,{木材:-2})){w.bag.wood+=2;return person.name+'送了我两捆木头！'}
      return person.name+'说「'+culture(civilization(w.seed),person.town).greeting+'」，我们聊了会儿天。'+directions
    }
    case 'explore':{
      const report=recordExploration(w,destination(w))
      if(w.job.survey)return report
      const area=regionOf(destination(w))
      const p=destination(w),local=landUse(w,xOf(p),yOf(p))
      const hunt=trySustainableHunt(w,p)
      if(hunt)return hunt+report
      if(!w.aiPlan&&!w.aiOrder){
        const tamed=tryTameWildlife(w,p)
        if(tamed){note(w,tamed,true);return tamed+report}
      }
      if(local.zone<3){
        const traveler=local.zone?encounter(w,p):undefined
        if(traveler){
          learn(w,traveler.p,'交谈',traveler.key)
          w.friends[traveler.id]++
          return '路上遇见了'+traveler.name+'，听说对方在'+traveler.task+'。'+report
        }
        return (calendar(w).night?'夜幕降临，抬头看了一会儿星星。':local.zone===0?'一路没有人影，独自听风。':'顺着水声走了一段，在林间停下来。')+report
      }
      const treasure=area&&roll(w)<.65?regions[area].special:pick(w,finds)
      collect(w,treasure)
      return '在遗迹里捡到了'+treasure+'。'+report
    }
    case 'sleep':w.energy=100;return '一觉睡到了天亮。'
    case 'rest':w.energy+=38;return '坐在树下，看了一阵云。'
    default:return produce(w,act)!
  }
}
function afterArrival(w:World,m:Mind,offline:boolean,aiControlled=false):Job{
  if(!offline)return decide(w,m,aiControlled)
  delete w.trip
  return {act:'rest',start:w.time,end:w.time+60000,thought:'先歇一会儿。',route:[destination(w)]}
}
function complete(w:World,m:Mind,offline:boolean,aiControlled=false){
  const {act}=w.job,builds=w.built.length
  const area=regionOf(destination(w)),land=w.lands[area]
  if(w.job.thought===aiThinkingThought||w.job.replan){
    const repeated=w.job.replan&&w.journal.some(e=>e.text===w.job.thought&&e.at<w.job.start&&w.time-e.at<hourMs)
    w.job=afterArrival(w,m,offline,aiControlled&&!repeated)
    return
  }
  if(!land.visits&&!w.job.march){
    note(w,'第一次到达'+regions[area].name+'，在地图上留下了足迹。',true)
    recordChronicle(w,calendar(w).day,'region_first',area,3)
  }
  land.visits++;land.last=w.time
  if(w.job.arrival){
    note(w,'抵达'+(civilization(w.seed).towns.find(t=>t.p===destination(w))?.name??regions[area].name)+'，先在车站看看方向。')
    learn(w,destination(w),'车站')
    w.job=afterArrival(w,m,offline,aiControlled)
    return
  }
  const stop=sightAt.get(destination(w))
  if(stop&&!w.job.survey&&!w.collection.includes(stop.name))w.collection.push(stop.name)
  if(!w.job.eventId&&!w.job.stay&&act!=='mine'&&area&&nearTown(civilization(w.seed),destination(w))>=0&&['forage','mine','fish'].includes(act)&&roll(w)<.35)collect(w,regions[area].special)
  const social=act==='visit'&&!w.job.eventId
  const before=social?w.friends.slice():[]
  const text=finish(w)
  const met=social?w.friends.findIndex((n,i)=>n>before[i]):-1
  const win=w.built.length>builds,miss=act==='fish'&&w.failedFish>0
  const dayNow=calendar(w).day
  if(win)recordChronicle(w,dayNow,'home_built',area,3)
  if(text.includes('成了我的新坐骑')||text.includes('决定跟着我一起生活'))recordChronicle(w,dayNow,'animal_tamed',area,3)
  if(met>=0&&[5,15].includes(w.friends[met]))recordChronicle(w,dayNow,'friend_bond',area,3)
  if((act==='farm'&&w.harvest>0&&w.harvest%15===0)||(act==='mine'&&w.depth>0&&w.depth%15===0))recordChronicle(w,dayNow,'milestone',area,2)
  const resource=['fish','mine','wood','forage'].indexOf(act)
  const empty=resource>=0&&basinAt(w.society,destination(w))?.reserves[resource]===0
  const achieved=goals[w.wish].includes(act)&&(!social||met>=0)
  const delta=miss?-2:win?4:achieved?1:0
  w.feeling=Math.min(15,Math.max(-15,w.feeling+delta))
  const learned=miss||empty?-2:win||achieved?1:0
  w.affinity[act]=Math.min(7,Math.max(-6,w.affinity[act]+learned))
  w.energy=Math.max(0,Math.min(100,w.energy-(['sleep','rest','cook'].includes(act)?0:['wood','mine','build'].includes(act)?13:6)))
  note(w,(!w.job.survey&&area?regions[area].name+' · ':'')+text,win)
  if(social){
    w.journal[0].visitKey=w.job.visitKey??w.society.registry?.rows[met]?.[0]
    if(w.aiOrder?.act==='visit'&&(w.aiOrder.visitKey===undefined||w.aiOrder.visitKey===w.job.visitKey))delete w.aiOrder
  }
  if(!offline&&w.aiPlan&&w.aiPlan.stepsLeft>0)w.aiPlan.stepsLeft--
  if(act==='sleep')morning(w,m)
  w.job=afterArrival(w,m,offline,aiControlled)
}
function interrupt(w:World,at:number,m:Mind,offline:boolean,aiControlled=false){
  w.time=at
  retainFerryTicket(w)
  const coach=w.society.civic?.lines.find(l=>l.id===w.job.ride)
  const fare=w.job.march?.paid
  if(coach&&fare&&at<coach.depart&&petPay(w,firm(coach.from,5),-fare,'退票'))note(w,'去车站的路受阻，退回 '+fare+' 贝币。')
  w.job.route=[location(w).from]
  delete w.trip
  w.job=afterArrival(w,m,offline,aiControlled)
}
export function finishTravel(w:World,now:number,m:Mind,aiControlled=false){
  const job=w.job
  if(now<=job.end+offlineLimit||(!job.ride&&(!job.march||job.route.length===1&&!job.survey&&job.visitKey===undefined)))return
  while(w.job===job&&job.end<=now&&job.end>w.time){
    advance(w,job.end,m,true,aiControlled)
  }
}
export function advance(w:World,now:number,m:Mind,offline=false,aiControlled=false){
  if(w.intent&&(now<w.time||now-w.time>offlineLimit&&now>w.intent.until))delete w.intent
  const before=w.job,previousTime=w.time,previousDay=w.society.day
  let eventChange=!w.events||!w.society.civic||!w.abyss||!w.civ||!w.tectonics
  initializeCivic(w)
  const abyssBefore=w.abyss?.history.length??0
  const abyssLastDay=w.abyss?.history[abyssBefore-1]?.day??-1
  const tectLastDay=w.tectonics?.logs.length?w.tectonics.logs[w.tectonics.logs.length-1].day:-1
  ensureAbyss(w)
  ensureCiv(w)
  ensureTectonics(w)
  w.events??=eventBook(w.stamp)
  if(!offline)finishTravel(w,now,m,aiControlled)
  const startBucket=Math.floor(w.time/civStep)
  const resting=(w.job.act==='sleep'||!!w.job.march||!!w.job.ride)&&now<=w.job.end+offlineLimit
  if(now<w.time||!resting&&now-w.time>Math.max(offlineLimit,30000*(w.clock?.rate??1))){
    const riding=!!w.job.ride,from=location(w).from
    w.time=now<w.time?now:now-offlineLimit
    progressEvents(w,w.time,false)
    const {hour,day}=calendar(w)
    if(hour>=6&&(w.morningDay===undefined||w.morningDay<day)){
      w.energy=100
      morning(w,m)
    }
    if(w.job.ride){
      delete w.job.march
      w.job.route=[destination(w)];w.job.start=w.time;w.job.end=w.time+3600000
    }else{
      if(!riding)w.job.route=[from]
      delete w.trip
      w.nextTrip=w.time
      w.job=decide(w,m,aiControlled)
    }
  }
  for(;;){
    const job=w.job
    const due=w.events.active.reduce((next,e)=>Math.min(next,e.due),w.events.next)
    const landing=ferryLanding(w)
    const meet=job.visitKey!==undefined&&!job.stay&&job.march&&job.march.arrival>w.time?job.march.arrival:Infinity
    const time=Math.min(now,job.end,due,landing,meet)
    eventChange=travelCost(w,time)||eventChange
    if(job.march&&job.march.arrival>w.time&&job.march.arrival<=time&&!job.ride){
      const area=regionOf(destination(w))
      if(!w.lands[area].visits){
        note(w,'第一次到达'+regions[area].name+'，在地图上留下了足迹。',true,job.march.arrival)
      }
    }
    const fatigue=Math.floor(time/600000)-Math.floor(Math.max(w.time,job.march?.arrival??0)/600000)
    if(fatigue>0&&!job.ride&&!['sleep','rest','cook'].includes(job.act)){
      w.energy=Math.max(0,w.energy-fatigue)
      eventChange=true
    }
    eventChange=trace(w,time)||eventChange
    eventChange=progressEvents(w,time)||eventChange
    w.time=time
    if(time===meet){
      const id=visitHost(w)
      if(id>=0)job.stay=visitStay(w,id,destination(w))
    }
    if((time===due||time===landing)&&closures(w.events).length&&ferryLanding(w)===Infinity){
      const step=footPosition(w).i
      if(job.route.some((p,i)=>i>step&&blocked(w.events,p))){
        interrupt(w,time,m,offline,aiControlled)
        continue
      }
    }
    if(time===job.end){
      if(job.ride){
        job.end=time+3600000
        eventChange=true
        continue
      }
      sight(w,location(w).from)
      listen(w,location(w).from)
      progressSpaces(w)
      complete(w,m,offline,aiControlled)
    }else if(time===now)break
  }
  w.time=now
  const endBucket=Math.floor(now/civStep)
  const civTicks=Math.min(Math.ceil(offlineLimit/civStep),Math.max(0,endBucket-startBucket))
  for(let k=0;k<civTicks;k++){
    stepCivRealtime(w,civilization(w.seed),civStep,(endBucket-civTicks+k+1)*civStep,aiControlled)
  }
  if(w.clock){
    w.clock.dayStart=calendar(w).dayStart
    w.clock.realAt+=Math.round((now-w.stamp)/w.clock.rate)
  }
  w.stamp=now
  if(Math.floor(now/10000)!==Math.floor(previousTime/10000)||eventChange||before!==w.job){
    const p=location(w).from
    eventChange=listen(w,p)||eventChange
  }
  const {sky}=calendar(w)
  if(w.abyss){
    const fresh=w.abyss.history.filter(h=>h.major&&h.day>abyssLastDay).slice(-2)
    for(const item of fresh){
      note(w,'深渊 · '+item.text,true)
      if(/离世|牧场防线.*摧毁|负伤/.test(item.text))w.feeling=Math.max(-15,w.feeling-3)
      else if(/收养|重返故土/.test(item.text))w.feeling=Math.min(15,w.feeling+2)
    }
  }
  if(w.tectonics){
    const freshGeo=w.tectonics.logs.filter(l=>l.day>tectLastDay).slice(-2)
    for(const item of freshGeo){
      note(w,'地质 · '+item.text,true)
      if(item.magnitude>=7.5&&regionOf(item.p)===regionOf(location(w).from))w.feeling=Math.max(-15,w.feeling-1)
    }
  }
  let changed=progressSpaces(w)||eventChange||before!==w.job||w.society.day!==previousDay
  if(rains(sky)){
    for(const b of w.beds){
      if(b.planted&&b.watered<2){b.watered=2;changed=true}
    }
    for(const b of w.customPlots??[]){
      if(!b.ruined&&b.planted&&b.watered<2){b.watered=2;changed=true}
    }
  }
  return changed
}
export function location(w:World){
  const ride=w.job.ride?onBoard(w):undefined
  if(ride)return ride
  const {route}=w.job,{i,fraction,rest}=footPosition(w)
  return {from:route[i],to:route[i+1]??route[i],fraction,walking:!rest&&i<route.length-1}
}
