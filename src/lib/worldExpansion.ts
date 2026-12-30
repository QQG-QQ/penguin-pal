import type {World} from './companionWorld'
import {civilization,openLand,projectSite} from './worldCivilization'
import {cols,connected,distance,fields,passable,regionOf,regions,rows,sites,terrain,tile,wet,xOf,yOf} from './worldMap'
import {crops,unlocked,workIndex,works} from './worldRegions'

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
  kind?:string
  name?:string
  level?:number
  demolished?:true
}

export interface CustomBuildJob {
  op:'new'|'upgrade'|'repair'|'repurpose'|'repairLandmark'|'repurposeLandmark'|'upgradeLandmark'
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

export const customBlueprints=[
  {kind:'木屋',name:'林野别院',cost:{wood:10,stone:6},defense:0},
  {kind:'工坊',name:'开拓工坊',cost:{wood:12,stone:8,iron:2},defense:2},
  {kind:'粮仓',name:'储粮谷仓',cost:{wood:12,stone:6},defense:0},
  {kind:'四季温室',name:'扩建温室',cost:{wood:14,stone:10,iron:2},defense:0},
  {kind:'货栈',name:'远行货栈',cost:{wood:10,stone:8},defense:0},
  {kind:'极光台',name:'哨戒瞭望塔',cost:{wood:12,stone:12,iron:2},defense:6},
  {kind:'石屋',name:'加固避难所',cost:{wood:10,stone:16,iron:3},defense:8},
  {kind:'冶炼坊',name:'前哨锻造所',cost:{wood:12,stone:14,iron:3},defense:5}
] as const

const defaultLandmarkKind=(key:string)=>{
  const slot=workIndex(key)
  if(slot>=0)return works[slot][1]
  if(key==='house'||key==='loft')return '木屋'
  if(key==='coop')return '鸡舍'
  if(key==='barn')return '牛棚'
  if(key==='beacon')return '极光台'
  return '木屋'
}

export function projectLocation(w:Pick<World,'seed'|'home'>,key:string):number{
  const slot=workIndex(key)
  if(slot>=0)return projectSite(w.seed,slot)
  if(key==='bridge')return sites.bridge
  if(key==='beacon')return sites.beacon
  if(key==='pier')return sites.fish
  if(key==='coop')return sites.feed
  if(key==='barn')return sites.feed+3
  return w.home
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

export function isFreeLand(w:World,p:number,net=civilization(w.seed)):boolean{
  const x=xOf(p),y=yOf(p)
  if(x<4||x>=cols-4||y<4||y>=rows-4)return false
  if(!unlocked(regionOf(p),w.built))return false
  const t=terrain(w.seed,p)
  if(wet(t)||!passable(t,w.built)||!openLand(w.seed,p))return false
  if(p===w.home||fields.includes(p))return false
  if(net.layout.land.has(p))return false
  if(w.customPlots?.some(b=>b.p===p))return false
  if(w.customBuilds?.some(b=>Math.abs(xOf(b.p)-x)<=2&&Math.abs(yOf(b.p)-y)<=2))return false
  return true
}

export function findOpenFarmTile(w:World,anchor=w.home):number|undefined{
  const ax=xOf(anchor),ay=yOf(anchor),net=civilization(w.seed)
  for(let r=3;r<=26;r++){
    for(let dx=-r;dx<=r;dx++){
      for(const dy of [-r,r]){
        const x=ax+dx,y=ay+dy
        if(x<4||x>=cols-4||y<4||y>=rows-4)continue
        const p=tile(x,y)
        if(terrain(w.seed,p)==='grass'&&isFreeLand(w,p,net)&&connected(p,p+1))return p
      }
    }
    for(let dy=-r+1;dy<r;dy++){
      for(const dx of [-r,r]){
        const x=ax+dx,y=ay+dy
        if(x<4||x>=cols-4||y<4||y>=rows-4)continue
        const p=tile(x,y)
        if(terrain(w.seed,p)==='grass'&&isFreeLand(w,p,net)&&connected(p,p+1))return p
      }
    }
  }
  return undefined
}

export function findOpenBuildTile(w:World,anchor:number):number|undefined{
  const ax=xOf(anchor),ay=yOf(anchor),net=civilization(w.seed)
  for(let r=4;r<=28;r+=2){
    for(let dx=-r;dx<=r;dx+=2){
      for(const dy of [-r,r]){
        const x=ax+dx,y=ay+dy
        if(x<6||x>=cols-6||y<6||y>=rows-6)continue
        const p=tile(x,y)
        if(isFreeLand(w,p,net)&&connected(p,p+1)&&connected(p,p+cols))return p
      }
    }
  }
  return undefined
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
  if(!mod.demolished&&mod.hp===100&&!mod.kind&&!mod.name&&(!mod.level||mod.level<=1)){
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
  b.name=bp.name
  b.hp=100
  return b
}

export function repurposeLandmark(w:World,key:string,bpIndex:number):LandmarkMod|undefined{
  const bp=customBlueprints[bpIndex]
  if(!bp||!w.built.includes(key as World['built'][number]))return undefined
  const prev=w.landmarkMods?.[key]
  w.landmarkMods??={}
  const next:LandmarkMod={hp:100,kind:bp.kind,name:bp.name,...(prev?.level&&prev.level>1?{level:prev.level}:{})}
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
  w.landmarkMods??={}
  w.landmarkMods[key]={hp:0,demolished:true}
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

export function validExpansion(w:Pick<World,'customPlots'|'customBuilds'|'landmarkMods'|'built'|'job'>):boolean{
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
      if(m.kind!==undefined&&(typeof m.kind!=='string'||!m.kind||m.kind.length>48))return false
      if(m.name!==undefined&&(typeof m.name!=='string'||!m.name||m.name.length>64))return false
      if(m.level!==undefined&&!int(m.level,1))return false
      if(m.demolished!==undefined&&m.demolished!==true)return false
    }
  }
  const job=w.job
  if(job?.customTile!==undefined&&(!int(job.customTile,0,maxTile)||job.act!=='farm'))return false
  if(job?.customBuild!==undefined){
    const cb=job.customBuild
    if(job.act!=='build'||!cb||!int(cb.p,0,maxTile))return false
    if(!['new','upgrade','repair','repurpose','repairLandmark','repurposeLandmark','upgradeLandmark'].includes(cb.op))return false
    if(cb.bp!==undefined&&!int(cb.bp,0,customBlueprints.length-1))return false
    if(cb.id!==undefined&&!buildIds.has(cb.id))return false
    if(cb.landmark!==undefined&&(typeof cb.landmark!=='string'||!w.built.includes(cb.landmark as World['built'][number])))return false
  }
  return true
}

export function expansionRegionName(p:number){
  return regions[regionOf(p)]?.name??'溪谷家园'
}
