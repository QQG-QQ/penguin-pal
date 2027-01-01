import type {World,Wish} from './companionWorld'
import {conflictsWithSites,offsets,reservedSites} from './worldTown'
import {civilization,districtTown,openLand,projectSite} from './worldCivilization'
import {cols,connected,distance,fields,passable,regionOf,regions,rows,sites,stopAt,terrain,tile,wet,xOf,yOf} from './worldMap'
import {crops,unlocked,workIndex,works} from './worldRegions'
import {buildingZoneRole,minSpacingFor,scoreBuildingSite} from './worldZoning'

export interface CustomPlot {
  p:number
  kind:number
  watered:number
  planted:number
  ruined?:true
}

export interface CustomBuild {
  id:number
  kind:string
  name:string
  p:number
  level:number
  at:number
  hp:number
}

export interface LandmarkMod {
  hp:number
  p?:number
  kind?:string
  name?:string
  level?:number
  demolished?:true
}

export interface CustomBuildJob {
  op:'new'|'upgrade'|'repair'|'repurpose'|'demolish'|'repairLandmark'|'repurposeLandmark'|'upgradeLandmark'|'demolishLandmark'
  p:number
  id?:number
  bp?:number
  landmark?:string
}

export interface UnifiedPetBuild {
  uid:string
  source:'landmark'|'custom'
  key?:string
  id?:number
  kind:string
  name:string
  p:number
  level:number
  hp:number
  region:string
  demolished?:boolean
}

export type BuildCategory='home'|'farm'|'craft'|'trade'|'culture'|'defense'|'medical'
export const brainActions=['farm','fish','mine','wood','forage','build','cook','feed','craft','explore','visit','trade','rest','decorate'] as const
export type BrainAction=typeof brainActions[number]
export const brainWishes=['garden','angler','builder','wander','friends','ranch'] as const
export const brainCategories=['home','farm','craft','trade','culture','defense','medical'] as const
export const brainRuinPolicies=['repair','repurpose','demolish'] as const
export type BrainRuinPolicy=typeof brainRuinPolicies[number]
export const brainAbyssPaths=['ranch','adventurer','crafter','defender','tamer','refugee','diplomat'] as const
export type BrainAbyssPath=typeof brainAbyssPaths[number]

export const chronicleKinds=[
  'home_built','home_damaged','home_destroyed','home_rebuilt','exiled','injured',
  'friend_lost','friend_bond','region_first','monster_seen','monster_fought',
  'monster_tamed','animal_tamed','disaster_lived','milestone'
] as const
export type WorldMemoryKind=typeof chronicleKinds[number]

export interface WorldMemory {
  day:number
  lastDay:number
  kind:WorldMemoryKind
  region:number
  weight:number
  count:number
}

export function recordChronicle(w:Pick<World,'chronicle'>,day:number,kind:WorldMemoryKind,region:number,weight:number){
  const list=(w.chronicle??=[])
  const r=Math.max(0,Math.min(regions.length-1,region))
  const wt=Math.max(1,Math.min(5,Math.round(weight)))
  const d=Math.max(0,Math.floor(day))
  const existing=list.find(e=>e.kind===kind&&e.region===r)
  if(existing){
    existing.lastDay=Math.max(existing.lastDay,d)
    existing.weight=Math.max(existing.weight,wt)
    existing.count=Math.min(9999,existing.count+1)
    return
  }
  list.push({day:d,lastDay:d,kind,region:r,weight:wt,count:1})
  if(list.length>48){
    let drop=0
    for(let i=1;i<list.length;i++){
      if(list[i].weight<list[drop].weight||(list[i].weight===list[drop].weight&&list[i].lastDay<list[drop].lastDay))drop=i
    }
    list.splice(drop,1)
  }
}

export function validChronicle(list:unknown):boolean{
  if(list===undefined)return true
  if(!Array.isArray(list)||list.length>48)return false
  const int=(v:unknown,lo=0,hi=Number.MAX_SAFE_INTEGER)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=lo&&v<=hi
  for(const e of list){
    if(!e||typeof e!=='object'||Array.isArray(e))return false
    const m=e as Record<string,unknown>
    if(!int(m.day)||!int(m.lastDay)||Number(m.lastDay)<Number(m.day))return false
    if(typeof m.kind!=='string'||!(chronicleKinds as readonly string[]).includes(m.kind))return false
    if(!int(m.region,0,regions.length-1)||!int(m.weight,1,5)||!int(m.count,1,9999))return false
  }
  return true
}

export const aiOrderActions=[
  'farm','fish','mine','wood','forage','build','cook','feed','craft',
  'explore','tame','livestock','visit','trade','rest','sleep','decorate','event'
] as const
export type AiOrderAction=typeof aiOrderActions[number]
export const aiBuildOps=['none','new','upgrade','repair','repurpose','demolish'] as const
export type AiBuildOp=typeof aiBuildOps[number]
export const aiBuildPlaces=['home','water','woods','town','outpost','here'] as const
export type AiBuildPlace=typeof aiBuildPlaces[number]
export const aiCivBuys=['none','gear','vehicle','refill'] as const
export type AiCivBuy=typeof aiCivBuys[number]
export const aiEventResponses=['观察','帮忙','调查','记录','社交','避险'] as const
export type AiEventResponse=typeof aiEventResponses[number]

export interface WorldAiOrder {
  day:number
  at:number
  act:AiOrderAction
  region?:number
  exploreUnknown?:true
  balloon?:true
  buildOp?:AiBuildOp
  buildTarget?:string
  buildTo?:string
  buildPlace?:AiBuildPlace
  civBuy?:AiCivBuy
  animalKind?:string
  mountId?:number
  visitKey?:number
  eventId?:number
  eventResponse?:AiEventResponse
  wish?:Wish
  abyssPath?:BrainAbyssPath
  goal?:string
  thought:string
}

export function validAiOrder(value:unknown):value is WorldAiOrder{
  if(!value||typeof value!=='object'||Array.isArray(value))return false
  const o=value as Record<string,unknown>
  const int=(v:unknown,lo=0,hi=Number.MAX_SAFE_INTEGER)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=lo&&v<=hi
  const shortStr=(v:unknown,max=48)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\r\n]/.test(v)
  if(!int(o.day)||!int(o.at,0,8640000000000000-1))return false
  if(typeof o.act!=='string'||!(aiOrderActions as readonly string[]).includes(o.act))return false
  if(o.region!==undefined&&!int(o.region,0,regions.length-1))return false
  if(o.exploreUnknown!==undefined&&o.exploreUnknown!==true)return false
  if(o.balloon!==undefined&&o.balloon!==true)return false
  if(o.buildOp!==undefined&&(typeof o.buildOp!=='string'||!(aiBuildOps as readonly string[]).includes(o.buildOp)))return false
  if(o.buildTarget!==undefined&&!shortStr(o.buildTarget,48))return false
  if(o.buildTo!==undefined&&!shortStr(o.buildTo,48))return false
  if(o.buildPlace!==undefined&&(typeof o.buildPlace!=='string'||!(aiBuildPlaces as readonly string[]).includes(o.buildPlace)))return false
  if(o.civBuy!==undefined&&(typeof o.civBuy!=='string'||!(aiCivBuys as readonly string[]).includes(o.civBuy)))return false
  if(o.animalKind!==undefined&&!shortStr(o.animalKind,24))return false
  if(o.mountId!==undefined&&!int(o.mountId,0))return false
  if(o.visitKey!==undefined&&(o.act!=='visit'||!int(o.visitKey)))return false
  if(o.eventId!==undefined&&!int(o.eventId,1))return false
  if(o.eventResponse!==undefined&&(typeof o.eventResponse!=='string'||!(aiEventResponses as readonly string[]).includes(o.eventResponse)))return false
  if(o.wish!==undefined&&(typeof o.wish!=='string'||!(brainWishes as readonly string[]).includes(o.wish)))return false
  if(o.abyssPath!==undefined&&(typeof o.abyssPath!=='string'||!(brainAbyssPaths as readonly string[]).includes(o.abyssPath)))return false
  if(o.goal!==undefined&&!shortStr(o.goal,48))return false
  if(typeof o.thought!=='string'||o.thought.length>60||/[\r\n]/.test(o.thought))return false
  return true
}

export interface WorldBrainPlan {
  day:number
  at:number
  wish:Wish
  focus:BrainAction[]
  region?:number
  buildFocus?:BuildCategory
  ruinPolicy?:BrainRuinPolicy
  abyssPath?:BrainAbyssPath
  goal?:string
  thought:string
  stepsLeft:number
}

export function validAiPlan(value:unknown):value is WorldBrainPlan{
  if(!value||typeof value!=='object'||Array.isArray(value))return false
  const p=value as Record<string,unknown>
  const int=(v:unknown,lo=0,hi=Number.MAX_SAFE_INTEGER)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=lo&&v<=hi
  if(!int(p.day)||!int(p.at,0,8640000000000000-1)||!int(p.stepsLeft,0,8))return false
  if(typeof p.wish!=='string'||!(brainWishes as readonly string[]).includes(p.wish))return false
  if(!Array.isArray(p.focus)||!p.focus.length||p.focus.length>3||new Set(p.focus).size!==p.focus.length)return false
  if(!p.focus.every(a=>typeof a==='string'&&(brainActions as readonly string[]).includes(a)))return false
  if(p.region!==undefined&&!int(p.region,0,regions.length-1))return false
  if(p.buildFocus!==undefined&&(typeof p.buildFocus!=='string'||!(brainCategories as readonly string[]).includes(p.buildFocus)))return false
  if(p.ruinPolicy!==undefined&&(typeof p.ruinPolicy!=='string'||!(brainRuinPolicies as readonly string[]).includes(p.ruinPolicy)))return false
  if(p.abyssPath!==undefined&&(typeof p.abyssPath!=='string'||!(brainAbyssPaths as readonly string[]).includes(p.abyssPath)))return false
  if(p.goal!==undefined&&(typeof p.goal!=='string'||!p.goal.length||p.goal.length>48||/[\r\n]/.test(p.goal)))return false
  if(typeof p.thought!=='string'||p.thought.length>60||/[\r\n]/.test(p.thought))return false
  return true
}

export function countDamagedPetBuilds(w:Pick<World,'seed'|'home'|'customBuilds'|'landmarkMods'|'built'>,region?:number,pos?:number,radius=45):number{
  const visible=(p:number)=>region===undefined||regionOf(p)===region||(pos!==undefined&&distance(p,pos)<=radius)
  let count=0
  for(const b of w.customBuilds??[])if(b.hp<100&&visible(b.p))count++
  if(w.landmarkMods){
    for(const key of w.built){
      const m=w.landmarkMods[key]
      if(m&&!m.demolished&&m.hp<100&&visible(projectLocation(w,key)))count++
    }
  }
  return count
}
export interface BlueprintSpec {
  kind:string
  name:string
  category:BuildCategory
  cost:{wood:number;stone:number;iron?:number}
  defense:number
  era?:number
  regions?:readonly number[]
  wishes?:readonly Wish[]
}

export const customBlueprints:readonly BlueprintSpec[]=[
  {kind:'木屋',name:'林野木屋',category:'home',cost:{wood:10,stone:6},defense:0,wishes:['builder','friends']},
  {kind:'树顶小屋',name:'林间树屋',category:'home',cost:{wood:12,stone:4},defense:0,regions:[2,3,9],wishes:['wander']},
  {kind:'海岛别院',name:'临海别院',category:'home',cost:{wood:12,stone:8},defense:0,regions:[10,11],wishes:['angler','wander']},
  {kind:'冰屋',name:'雪原冰屋',category:'home',cost:{wood:6,stone:12},defense:2,regions:[6],wishes:['wander']},
  {kind:'雪山营地',name:'高地营地',category:'home',cost:{wood:10,stone:8},defense:2,regions:[5,6],wishes:['wander']},
  {kind:'客栈',name:'旅人客栈',category:'home',cost:{wood:14,stone:10},defense:0,wishes:['friends','wander']},
  {kind:'驿路客栈',name:'驿路客栈',category:'home',cost:{wood:12,stone:8},defense:0,wishes:['friends','wander']},
  {kind:'商队驿站',name:'沙海驿站',category:'home',cost:{wood:10,stone:10},defense:2,regions:[7,8],wishes:['wander','friends']},
  {kind:'浴场',name:'温泉浴场',category:'home',cost:{wood:10,stone:14},defense:0,wishes:['friends']},
  {kind:'农场',name:'开拓农场',category:'farm',cost:{wood:12,stone:6},defense:0,wishes:['garden','ranch']},
  {kind:'粮仓',name:'储粮谷仓',category:'farm',cost:{wood:12,stone:6},defense:0,wishes:['garden','ranch']},
  {kind:'四季温室',name:'四季温室',category:'farm',cost:{wood:14,stone:10,iron:2},defense:0,wishes:['garden']},
  {kind:'蘑菇棚',name:'幽谷菇棚',category:'farm',cost:{wood:10,stone:6},defense:0,regions:[2,3,4],wishes:['garden']},
  {kind:'莲池',name:'静水莲池',category:'farm',cost:{wood:8,stone:10},defense:0,regions:[0,4,10],wishes:['garden','angler']},
  {kind:'蜂房',name:'花野蜂房',category:'farm',cost:{wood:10,stone:4},defense:0,wishes:['garden','ranch']},
  {kind:'鸡舍',name:'扩展禽舍',category:'farm',cost:{wood:10,stone:6},defense:0,wishes:['ranch']},
  {kind:'牛棚',name:'扩展牧棚',category:'farm',cost:{wood:12,stone:8},defense:0,wishes:['ranch']},
  {kind:'椰林果园',name:'热带果园',category:'farm',cost:{wood:10,stone:6},defense:0,regions:[10,11],wishes:['garden']},
  {kind:'磨坊',name:'谷物磨坊',category:'farm',cost:{wood:12,stone:10},defense:0,wishes:['garden','ranch']},
  {kind:'谷物风车',name:'风力磨坊',category:'farm',cost:{wood:14,stone:10,iron:1},defense:0,wishes:['garden','builder']},
  {kind:'面包店',name:'手作面包坊',category:'farm',cost:{wood:10,stone:8},defense:0,wishes:['friends','garden']},
  {kind:'餐厅',name:'乡野小馆',category:'farm',cost:{wood:12,stone:8},defense:0,wishes:['friends','angler']},
  {kind:'熏鱼屋',name:'海风熏鱼屋',category:'farm',cost:{wood:10,stone:6},defense:0,regions:[0,4,10,11],wishes:['angler']},
  {kind:'木工坊',name:'木作工坊',category:'craft',cost:{wood:12,stone:8,iron:1},defense:2,wishes:['builder']},
  {kind:'冶炼坊',name:'前哨锻造所',category:'craft',cost:{wood:12,stone:14,iron:3},defense:5,wishes:['builder']},
  {kind:'陶窑',name:'柴烧陶窑',category:'craft',cost:{wood:10,stone:12},defense:1,regions:[1,7,8],wishes:['builder']},
  {kind:'碎石机',name:'采石工场',category:'craft',cost:{wood:10,stone:14,iron:2},defense:2,regions:[5,8],wishes:['builder']},
  {kind:'芦苇工坊',name:'编织工坊',category:'craft',cost:{wood:10,stone:6},defense:0,regions:[4,10],wishes:['builder']},
  {kind:'渔网坊',name:'织网工坊',category:'craft',cost:{wood:10,stone:6},defense:0,regions:[4,10,11],wishes:['angler']},
  {kind:'船坞',name:'造船船坞',category:'craft',cost:{wood:16,stone:10,iron:2},defense:2,regions:[10,11],wishes:['angler','builder']},
  {kind:'装配厂',name:'机械装配所',category:'craft',cost:{wood:12,stone:16,iron:4},defense:5,wishes:['builder']},
  {kind:'电力站',name:'能源发电站',category:'craft',cost:{wood:10,stone:14,iron:3},defense:4,wishes:['builder']},
  {kind:'回收站',name:'物资再生站',category:'craft',cost:{wood:10,stone:10,iron:1},defense:1,wishes:['builder']},
  {kind:'水塔',name:'储水高塔',category:'craft',cost:{wood:8,stone:14,iron:1},defense:2,wishes:['garden','builder']},
  {kind:'排水站',name:'水利泵站',category:'craft',cost:{wood:10,stone:12,iron:2},defense:2,regions:[0,4,10],wishes:['garden','builder']},
  {kind:'货栈',name:'远行货栈',category:'trade',cost:{wood:12,stone:8},defense:0,wishes:['friends','builder']},
  {kind:'杂货铺',name:'街角杂货铺',category:'trade',cost:{wood:10,stone:8},defense:0,wishes:['friends']},
  {kind:'菜市场',name:'鲜蔬集市',category:'trade',cost:{wood:12,stone:6},defense:0,wishes:['garden','friends']},
  {kind:'鱼市',name:'渔获鱼市',category:'trade',cost:{wood:12,stone:6},defense:0,regions:[4,10,11],wishes:['angler','friends']},
  {kind:'邮局',name:'信使邮局',category:'trade',cost:{wood:10,stone:10},defense:0,wishes:['friends','wander']},
  {kind:'物流中心',name:'货运集散站',category:'trade',cost:{wood:14,stone:12,iron:2},defense:2,wishes:['friends','builder']},
  {kind:'银行',name:'储蓄金库',category:'trade',cost:{wood:10,stone:16,iron:2},defense:3,wishes:['friends']},
  {kind:'车站',name:'林野驿站',category:'trade',cost:{wood:14,stone:12,iron:2},defense:1,wishes:['wander']},
  {kind:'图书馆',name:'静谧书屋',category:'culture',cost:{wood:12,stone:12},defense:0,wishes:['friends','wander']},
  {kind:'化石馆',name:'地质标本馆',category:'culture',cost:{wood:10,stone:14},defense:0,regions:[5,7,8],wishes:['wander']},
  {kind:'遗迹档案馆',name:'遗迹档案馆',category:'culture',cost:{wood:10,stone:14},defense:0,wishes:['wander']},
  {kind:'科研站',name:'深渊科研站',category:'culture',cost:{wood:12,stone:14,iron:3},defense:4,wishes:['wander','builder']},
  {kind:'珊瑚保育站',name:'海洋保育站',category:'culture',cost:{wood:12,stone:10,iron:1},defense:1,regions:[10,11],wishes:['angler','wander']},
  {kind:'观星仪',name:'高地观星台',category:'culture',cost:{wood:10,stone:14,iron:2},defense:3,wishes:['wander']},
  {kind:'极光台',name:'哨戒瞭望台',category:'defense',cost:{wood:12,stone:12,iron:2},defense:6,wishes:['wander','builder']},
  {kind:'观鸟栈台',name:'林间观景台',category:'culture',cost:{wood:10,stone:4},defense:0,regions:[0,2,3,4],wishes:['wander']},
  {kind:'萤火亭',name:'夜萤凉亭',category:'culture',cost:{wood:10,stone:4},defense:0,wishes:['friends','wander']},
  {kind:'剧院',name:'露天剧场',category:'culture',cost:{wood:14,stone:12},defense:0,wishes:['friends']},
  {kind:'公园',name:'街角绿园',category:'culture',cost:{wood:8,stone:6},defense:0,wishes:['garden','friends']},
  {kind:'钟楼',name:'守望钟塔',category:'defense',cost:{wood:10,stone:16,iron:2},defense:5,wishes:['builder','friends']},
  {kind:'山顶灯塔',name:'警戒灯塔',category:'defense',cost:{wood:10,stone:16,iron:3},defense:7,wishes:['wander','builder']},
  {kind:'巡防所',name:'前哨巡防所',category:'defense',cost:{wood:12,stone:14,iron:3},defense:8,wishes:['builder']},
  {kind:'警察局',name:'联合治安所',category:'defense',cost:{wood:12,stone:16,iron:3},defense:8,wishes:['friends','builder']},
  {kind:'应急中心',name:'加固避难所',category:'defense',cost:{wood:10,stone:16,iron:3},defense:9,wishes:['friends','builder']},
  {kind:'消防站',name:'应急消防站',category:'defense',cost:{wood:12,stone:14,iron:2},defense:6,wishes:['builder']},
  {kind:'通信站',name:'哨戒通信站',category:'defense',cost:{wood:10,stone:12,iron:3},defense:6,wishes:['wander','builder']},
  {kind:'诊所',name:'乡野诊所',category:'medical',cost:{wood:10,stone:10},defense:3,wishes:['friends','garden']},
  {kind:'医院',name:'战地救护院',category:'medical',cost:{wood:14,stone:16,iron:2},defense:6,wishes:['friends']},
  {kind:'药草屋',name:'草药工坊',category:'medical',cost:{wood:10,stone:8},defense:2,wishes:['garden','friends']},
  {kind:'河畔水车',name:'水车工坊',category:'craft',cost:{wood:12,stone:8},defense:1,era:1,wishes:['garden','builder']},
  {kind:'砖瓦联排楼',name:'砖瓦小楼',category:'home',cost:{wood:12,stone:14,iron:1},defense:3,era:2,wishes:['builder','friends']},
  {kind:'机械厂',name:'蒸汽农机棚',category:'craft',cost:{wood:10,stone:16,iron:4},defense:4,era:3,wishes:['builder','garden']},
  {kind:'红砖公寓',name:'工业砖楼',category:'home',cost:{wood:10,stone:18,iron:3},defense:4,era:3,wishes:['builder']},
  {kind:'智能温室群',name:'智能玻璃温室',category:'farm',cost:{wood:10,stone:16,iron:4},defense:2,era:4,wishes:['garden','ranch']},
  {kind:'光伏电站阵',name:'屋顶光伏站',category:'craft',cost:{wood:8,stone:14,iron:5},defense:3,era:4,wishes:['builder']},
  {kind:'无人机港',name:'家园无人机棚',category:'defense',cost:{wood:8,stone:16,iron:6},defense:10,era:4,wishes:['builder','wander']},
  {kind:'生态塔楼',name:'生态微塔',category:'home',cost:{wood:8,stone:18,iron:6},defense:6,era:5,wishes:['builder','garden']},
  {kind:'晶核反应堆',name:'微型晶核炉',category:'craft',cost:{wood:6,stone:18,iron:8},defense:8,era:5,wishes:['builder']},
  {kind:'穹顶社区',name:'星际穹顶别院',category:'home',cost:{wood:6,stone:20,iron:10},defense:12,era:6,wishes:['builder','wander']},
  {kind:'轨道发射港',name:'个人穿梭停机坪',category:'trade',cost:{wood:6,stone:20,iron:10},defense:10,era:6,wishes:['wander']}
] as const

export function pickPetBlueprintIndex(w:Pick<World,'wish'|'customBuilds'|'civ'>,region:number,alert:boolean,rand:number,excludeKind?:string,preferredCategory?:BuildCategory):number{
  const knownEra=w.civ?.pet.knownEra??0
  const scored=customBlueprints.map((bp,index)=>{
    if(excludeKind&&bp.kind===excludeKind)return {index,weight:0}
    if((bp.era??0)>knownEra)return {index,weight:0}
    let weight=1
    if((bp.era??0)>0&&bp.era===knownEra)weight*=2.4
    if(preferredCategory&&bp.category===preferredCategory)weight*=4.5
    if(alert&&(bp.category==='defense'||bp.category==='medical'||bp.kind==='科研站'||bp.kind==='电力站'||bp.kind==='冶炼坊'||bp.kind==='装配厂'))weight*=6
    if(!alert&&(bp.category==='defense'&&bp.defense>=7))weight*=0.35
    if(bp.regions?.includes(region))weight*=3.2
    if(bp.wishes?.includes(w.wish))weight*=2.4
    if(w.customBuilds?.some(b=>b.kind===bp.kind))weight*=0.45
    return {index,weight}
  })
  const total=scored.reduce((s,item)=>s+item.weight,0)
  if(total<=0)return 0
  let draw=rand*total
  for(const item of scored){
    draw-=item.weight
    if(draw<=0)return item.index
  }
  return scored[scored.length-1].index
}

export function buildDisplayName(bp:BlueprintSpec,p:number){
  const area=regions[regionOf(p)]?.name
  if(!area)return bp.name
  const short=area.replace(/家园$|谷$|林$|湾$|原$|岛$/, '')
  return bp.name.startsWith(short)?bp.name:`${short} · ${bp.name}`
}

const defaultLandmarkKind=(key:string)=>{
  const slot=workIndex(key)
  if(slot>=0)return works[slot][1]
  if(key==='house'||key==='loft')return '木屋'
  if(key==='coop')return '鸡舍'
  if(key==='barn')return '牛棚'
  if(key==='beacon')return '山顶灯塔'
  return '木屋'
}

export function defaultProjectLocation(w:Pick<World,'seed'|'home'>,key:string):number{
  const slot=workIndex(key)
  if(slot>=0)return projectSite(w.seed,slot)
  if(key==='bridge')return sites.bridge
  if(key==='beacon')return sites.beacon
  if(key==='pier')return sites.fish
  if(key==='coop')return sites.feed
  if(key==='barn')return sites.feed+3
  return w.home
}

export function projectLocation(w:Pick<World,'seed'|'home'|'landmarkMods'>,key:string):number{
  const customP=w.landmarkMods?.[key]?.p
  if(customP!==undefined)return customP
  return defaultProjectLocation(w,key)
}

export function landmarkMod(w:Pick<World,'landmarkMods'>,key:string):LandmarkMod|undefined{
  return w.landmarkMods?.[key]
}

export function isLandmarkDemolished(w:Pick<World,'landmarkMods'>,key:string):boolean{
  return !!w.landmarkMods?.[key]?.demolished
}

export function allPetBuilds(w:Pick<World,'seed'|'home'|'built'|'customBuilds'|'landmarkMods'>,projectNames:Record<string,readonly [string,unknown]>):UnifiedPetBuild[]{
  const list:UnifiedPetBuild[]=[]
  for(const key of w.built){
    const mod=w.landmarkMods?.[key]
    if(mod?.demolished)continue
    const p=projectLocation(w,key)
    list.push({
      uid:'lm:'+key,source:'landmark',key,
      kind:mod?.kind??defaultLandmarkKind(key),
      name:mod?.name??projectNames[key]?.[0]??key,
      p,level:mod?.level??1,hp:mod?.hp??100,region:expansionRegionName(p)
    })
  }
  for(const b of w.customBuilds??[]){
    list.push({
      uid:'cb:'+b.id,source:'custom',id:b.id,
      kind:b.kind,name:b.name,p:b.p,level:b.level,hp:b.hp,region:expansionRegionName(b.p)
    })
  }
  return list
}

export function demolishedPetLandmarks(w:Pick<World,'seed'|'home'|'built'|'landmarkMods'>,projectNames:Record<string,readonly [string,unknown]>):UnifiedPetBuild[]{
  const list:UnifiedPetBuild[]=[]
  for(const key of w.built){
    const mod=w.landmarkMods?.[key]
    if(!mod?.demolished)continue
    const p=projectLocation(w,key)
    list.push({
      uid:'lm:'+key,source:'landmark',key,
      kind:defaultLandmarkKind(key),name:projectNames[key]?.[0]??key,
      p,level:1,hp:0,region:expansionRegionName(p),demolished:true
    })
  }
  return list
}

export function isFreeLand(w:World,p:number,net=civilization(w.seed),sites=reservedSites(w.society,w)):boolean{
  const x=xOf(p),y=yOf(p)
  if(x<4||x>=cols-4||y<4||y>=rows-4)return false
  if(!unlocked(regionOf(p),w.built))return false
  const t=terrain(w.seed,p)
  if(wet(t)||!passable(t,w.built)||!openLand(w.seed,p))return false
  if(p===w.home||fields.includes(p))return false
  if(net.layout.land.has(p))return false
  if(w.customPlots?.some(b=>b.p===p))return false
  if(conflictsWithSites(p,sites))return false
  return true
}

export function canPlaceBuilding(w:World,p:number,net=civilization(w.seed),sites=reservedSites(w.society,w)){
  if(!isFreeLand(w,p,net,sites)||net.layout.districts.some(plan=>plan.arable.has(p)))return false
  return offsets.every(d=>{
    const q=p+d
    return !net.layout.land.has(q)&&!net.layout.districts.some(plan=>plan.arable.has(q))&&
      !fields.includes(q)&&openLand(w.seed,q)&&!wet(terrain(w.seed,q))&&passable(terrain(w.seed,q),w.built)
  })
}
export function findOpenFarmTile(w:World,anchor=w.home):number|undefined{
  const ax=xOf(anchor),ay=yOf(anchor),net=civilization(w.seed),reserved=reservedSites(w.society,w)
  for(let r=3;r<=26;r++){
    for(let dx=-r;dx<=r;dx++){
      for(const dy of [-r,r]){
        const x=ax+dx,y=ay+dy
        if(x<4||x>=cols-4||y<4||y>=rows-4)continue
        const p=tile(x,y)
        if(terrain(w.seed,p)==='grass'&&isFreeLand(w,p,net,reserved)&&connected(p,p+1))return p
      }
    }
    for(let dy=-r+1;dy<r;dy++){
      for(const dx of [-r,r]){
        const x=ax+dx,y=ay+dy
        if(x<4||x>=cols-4||y<4||y>=rows-4)continue
        const p=tile(x,y)
        if(terrain(w.seed,p)==='grass'&&isFreeLand(w,p,net,reserved)&&connected(p,p+1))return p
      }
    }
  }
  return undefined
}

export function findOpenBuildTile(w:World,anchor:number):number|undefined{
  const ax=xOf(anchor),ay=yOf(anchor),net=civilization(w.seed),reserved=reservedSites(w.society,w)
  // Scan all four edges, including odd coordinates. Sparse sampling skips narrow clearings.
  for(let r=4;r<=48;r++){
    for(let edge=0;edge<4;edge++)for(let d=-r;d<r;d++){
      const x=ax+[d,r,-d,-r][edge],y=ay+[-r,d,r,-d][edge]
      if(x<6||x>=cols-6||y<6||y>=rows-6)continue
      const p=tile(x,y)
      if(canPlaceBuilding(w,p,net,reserved)&&connected(p,p+1)&&connected(p,p+cols))return p
    }
  }
  return undefined
}

function nearTerrain(seed:number,p:number,match:(t:ReturnType<typeof terrain>)=>boolean,radius=2):boolean{
  const px=xOf(p),py=yOf(p)
  for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
    if(!dx&&!dy)continue
    const x=px+dx,y=py+dy
    if(x>=0&&x<cols&&y>=0&&y<rows&&match(terrain(seed,tile(x,y))))return true
  }
  return false
}

export function findBuildTileForPlace(w:World,regionIdx:number,place:AiBuildPlace|undefined,from:number,kind?:string):number|undefined{
  const net=civilization(w.seed)
  const reserved=reservedSites(w.society,w)
  const targetRegion=Math.max(0,Math.min(regions.length-1,regionIdx))
  const town=districtTown(net,targetRegion)
  const townIdx=town?net.towns.indexOf(town):-1
  const role=kind?buildingZoneRole(kind):undefined
  const effPlace=place??(role==='waterfront'?'water':role==='forest'?'woods':role==='cemetery'||role==='hazard'?'outpost':'home')
  const anchor=effPlace==='here'&&regionOf(from)===targetRegion?from
    :effPlace==='home'?(targetRegion===0?w.home:(town?.p??regions[targetRegion].center))
    :effPlace==='town'?(town?.p??(targetRegion===0?sites.trade:regions[targetRegion].center))
    :effPlace==='water'?(targetRegion===0?sites.fish:stopAt(targetRegion,'fish'))
    :effPlace==='woods'?(targetRegion===0?sites.wood:stopAt(targetRegion,'wood'))
    :targetRegion===0?w.home:(town?.p??regions[targetRegion].center)
  const ax=xOf(anchor),ay=yOf(anchor)
  const spacing=kind?minSpacingFor(kind):3
  const rStart=effPlace==='outpost'||role==='cemetery'||role==='hazard'?12:4
  const rEnd=effPlace==='outpost'||role==='cemetery'||role==='hazard'?36:30
  let best:number|undefined,bestScore=-Infinity,fallback:number|undefined
  for(let r=rStart;r<=rEnd;r+=2){
    for(let dx=-r;dx<=r;dx+=2){
      for(const dy of [-r,r]){
        const x=ax+dx,y=ay+dy
        if(x<6||x>=cols-6||y<6||y>=rows-6)continue
        const p=tile(x,y)
        if(regionOf(p)!==targetRegion)continue
        if(!canPlaceBuilding(w,p,net,reserved)||!connected(p,p+1)||!connected(p,p+cols))continue
        if(w.customBuilds?.some(b=>distance(b.p,p)<Math.max(spacing,minSpacingFor(b.kind))))continue
        if(fallback===undefined)fallback=p
        const fitsPlace=effPlace==='water'?nearTerrain(w.seed,p,t=>wet(t),2)
          :effPlace==='woods'?nearTerrain(w.seed,p,t=>t==='grove',2)
          :effPlace==='town'?distance(p,anchor)<=14
          :true
        if(!kind){
          if(fitsPlace)return p
          continue
        }
        const sc=scoreBuildingSite(net,w.seed,townIdx>=0?townIdx:0,p,kind,w.tectonics,true)+(fitsPlace?12:0)-distance(p,anchor)*0.3
        if(sc>bestScore){bestScore=sc;best=p}
      }
    }
    if(best!==undefined&&bestScore>=40)break
  }
  return best??fallback??findOpenBuildTile(w,anchor)
}

export function customPlotMature(w:World,plot:CustomPlot,duration:number){
  return !plot.ruined&&!!plot.planted&&plot.watered>=2&&w.time-plot.planted>=duration
}

export function customDefenseBonus(w:Pick<World,'customBuilds'|'landmarkMods'|'built'>):number{
  let bonus=0
  const add=(kind:string,level:number,hp:number)=>{
    if(hp<=0)return
    const bp=customBlueprints.find(item=>item.kind===kind)
    if(!bp||!bp.defense)return
    bonus+=Math.round(bp.defense*(1+(level-1)*0.25)*(hp/100))
  }
  for(const b of w.customBuilds??[])add(b.kind,b.level,b.hp)
  for(const key of w.built){
    const mod=w.landmarkMods?.[key]
    if(!mod||mod.demolished||!mod.kind)continue
    add(mod.kind,mod.level??1,mod.hp)
  }
  return bonus
}

export function nextCustomBuildId(w:Pick<World,'customBuilds'>):number{
  return (w.customBuilds??[]).reduce((max,b)=>Math.max(max,b.id),0)+1
}

function pruneLandmarkMod(w:World,key:string){
  const mod=w.landmarkMods?.[key]
  if(!mod)return
  if(!mod.demolished&&mod.hp===100&&mod.p===undefined&&!mod.kind&&!mod.name&&(!mod.level||mod.level<=1)){
    delete w.landmarkMods![key]
    if(!Object.keys(w.landmarkMods!).length)delete w.landmarkMods
  }
}

export function damageNearbyStructures(w:World,origin:number,radius:number,power:number):string[]{
  const hits:string[]=[]
  const dmg=Math.max(8,Math.min(100,Math.round(power)))
  for(const b of w.customBuilds??[]){
    if(b.hp<=0||distance(b.p,origin)>radius)continue
    const bp=customBlueprints.find(item=>item.kind===b.kind)
    const armor=bp?.defense?bp.defense*2+b.level*2:b.level
    const cut=Math.max(6,dmg-armor)
    const before=b.hp
    b.hp=Math.max(0,b.hp-cut)
    if(before>0&&b.hp===0)hits.push(`${b.name}被摧毁成废墟`)
    else if(before===100&&b.hp<100)hits.push(`${b.name}受损（耐久 ${b.hp}%）`)
  }
  for(const plot of w.customPlots??[]){
    if(plot.ruined||distance(plot.p,origin)>radius)continue
    if(dmg>=24){
      plot.ruined=true
      plot.planted=0
      plot.watered=0
      hits.push('自由农田遭践踏毁坏')
      break
    }
  }
  for(const key of w.built){
    const mod=w.landmarkMods?.[key]
    if(mod?.demolished)continue
    const p=projectLocation(w,key)
    if(distance(p,origin)>radius)continue
    const before=mod?.hp??100
    if(before<=0)continue
    const bp=mod?.kind?customBlueprints.find(item=>item.kind===mod.kind):undefined
    const armor=(bp?.defense??0)*2+(mod?.level??1)
    const next=Math.max(0,before-Math.max(8,Math.round(dmg*0.75)-armor))
    w.landmarkMods??={}
    w.landmarkMods[key]={...(mod??{hp:100}),hp:next}
    const label=mod?.name??key
    if(next===0)hits.push(`${label}被摧毁成废墟`)
    else if(before===100&&next<100)hits.push(`${label}受损（耐久 ${next}%）`)
    break
  }
  return hits
}

export function repairCustomBuild(w:World,id:number):CustomBuild|undefined{
  const b=w.customBuilds?.find(item=>item.id===id)
  if(!b||b.hp>=100)return undefined
  b.hp=100
  return b
}

export function repairLandmark(w:World,key:string):boolean{
  const mod=w.landmarkMods?.[key]
  if(!mod||(!mod.demolished&&mod.hp>=100))return false
  mod.hp=100
  delete mod.demolished
  pruneLandmarkMod(w,key)
  return true
}

export function repurposeCustomBuild(w:World,id:number,bpIndex:number):CustomBuild|undefined{
  const b=w.customBuilds?.find(item=>item.id===id)
  const bp=customBlueprints[bpIndex]
  if(!b||!bp)return undefined
  b.kind=bp.kind
  b.name=buildDisplayName(bp,b.p)
  b.hp=100
  return b
}

export function repurposeLandmark(w:World,key:string,bpIndex:number):LandmarkMod|undefined{
  const bp=customBlueprints[bpIndex]
  if(!bp||!w.built.includes(key as World['built'][number]))return undefined
  const prev=w.landmarkMods?.[key]
  const p=projectLocation(w,key)
  w.landmarkMods??={}
  const next:LandmarkMod={hp:100,kind:bp.kind,name:buildDisplayName(bp,p),...(prev?.p!==undefined?{p:prev.p}:{}),...(prev?.level&&prev.level>1?{level:prev.level}:{})}
  w.landmarkMods[key]=next
  return next
}

export function upgradeLandmark(w:World,key:string):LandmarkMod|undefined{
  if(!w.built.includes(key as World['built'][number]))return undefined
  const prev=w.landmarkMods?.[key]
  if(prev?.demolished||(prev?.hp??100)<100)return undefined
  w.landmarkMods??={}
  const next:LandmarkMod={...(prev??{hp:100}),hp:100,level:(prev?.level??1)+1}
  w.landmarkMods[key]=next
  return next
}

export function demolishLandmark(w:World,key:string):boolean{
  if(!w.built.includes(key as World['built'][number]))return false
  if(w.landmarkMods?.[key]?.demolished)return false
  const prev=w.landmarkMods?.[key]
  w.landmarkMods??={}
  w.landmarkMods[key]={hp:0,demolished:true,...(prev?.p!==undefined?{p:prev.p}:{})}
  return true
}

export function demolishCustomBuild(w:World,id:number):CustomBuild|undefined{
  if(!w.customBuilds)return undefined
  const idx=w.customBuilds.findIndex(item=>item.id===id)
  if(idx<0)return undefined
  const [removed]=w.customBuilds.splice(idx,1)
  if(!w.customBuilds.length)delete w.customBuilds
  return removed
}

export function validExpansion(w:Pick<World,'customPlots'|'customBuilds'|'landmarkMods'|'built'|'job'|'aiPlan'|'aiOrder'|'chronicle'>):boolean{
  if(w.aiPlan!==undefined&&!validAiPlan(w.aiPlan))return false
  if(w.aiOrder!==undefined&&!validAiOrder(w.aiOrder))return false
  if(!validChronicle(w.chronicle))return false
  const maxTile=cols*rows-1
  const int=(v:unknown,lo=0,hi=Number.MAX_SAFE_INTEGER)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=lo&&v<=hi
  if(w.customPlots!==undefined){
    if(!Array.isArray(w.customPlots))return false
    const seen=new Set<number>()
    for(const b of w.customPlots){
      if(!b||!int(b.p,0,maxTile)||seen.has(b.p)||!int(b.kind,0,crops.length-1)||!int(b.watered,0,10)||!int(b.planted))return false
      if(b.ruined!==undefined&&b.ruined!==true)return false
      seen.add(b.p)
    }
  }
  const buildIds=new Set<number>()
  if(w.customBuilds!==undefined){
    if(!Array.isArray(w.customBuilds))return false
    for(const b of w.customBuilds){
      if(!b||!int(b.id,1)||buildIds.has(b.id)||typeof b.kind!=='string'||!b.kind||b.kind.length>48)return false
      if(typeof b.name!=='string'||!b.name||b.name.length>64||!int(b.p,0,maxTile)||!int(b.level,1)||!int(b.at)||!int(b.hp,0,100))return false
      buildIds.add(b.id)
    }
  }
  if(w.landmarkMods!==undefined){
    if(!w.landmarkMods||typeof w.landmarkMods!=='object'||Array.isArray(w.landmarkMods))return false
    for(const [k,m] of Object.entries(w.landmarkMods)){
      if(!w.built.includes(k as World['built'][number])||!m||typeof m!=='object'||Array.isArray(m))return false
      if(!int(m.hp,0,100))return false
      if(m.p!==undefined&&!int(m.p,0,maxTile))return false
      if(m.kind!==undefined&&(typeof m.kind!=='string'||!m.kind||m.kind.length>48))return false
      if(m.name!==undefined&&(typeof m.name!=='string'||!m.name||m.name.length>64))return false
      if(m.level!==undefined&&!int(m.level,1))return false
      if(m.demolished!==undefined&&m.demolished!==true)return false
    }
  }
  const job=w.job
  if(job?.customTile!==undefined&&(!int(job.customTile,0,maxTile)||job.act!=='farm'))return false
  if(job?.tameKind!==undefined&&(job.act!=='forage'||typeof job.tameKind!=='string'||!job.tameKind||job.tameKind.length>24))return false
  if(job?.livestockKind!==undefined&&(job.act!=='feed'||typeof job.livestockKind!=='string'||!job.livestockKind||job.livestockKind.length>24))return false
  if(job?.customBuild!==undefined){
    const cb=job.customBuild
    if(job.act!=='build'||!cb||!int(cb.p,0,maxTile))return false
    if(!['new','upgrade','repair','repurpose','demolish','repairLandmark','repurposeLandmark','upgradeLandmark','demolishLandmark'].includes(cb.op))return false
    if(cb.bp!==undefined&&!int(cb.bp,0,customBlueprints.length-1))return false
    if(cb.id!==undefined&&!buildIds.has(cb.id))return false
    if(cb.landmark!==undefined&&(typeof cb.landmark!=='string'||!w.built.includes(cb.landmark as World['built'][number])))return false
  }
  return true
}

export function expansionRegionName(p:number){
  return regions[regionOf(p)]?.name??'溪谷家园'
}
