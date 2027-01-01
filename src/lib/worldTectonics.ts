import type {World} from './companionWorld'
import type {Society} from './worldSociety'
import type {AbyssState} from './worldAbyssData'
import type {CivState} from './worldCivData'
import type {Network} from './worldCivilization'
import {basinAt} from './worldBiosphere'
import {noise} from './worldClimate'
import {adjust,record} from './worldLedger'
import {cols,distance,elevation,passable,regionOf,rows,sea,terrain,tile,wet,xOf,yOf} from './worldMap'
import {damageTownLot,lotHp,lotRemoved} from './worldTown'
import {recordDisasterScar} from './worldTerrain'

export type PlateKind='continental'|'oceanic'
export type BoundaryKind='convergent'|'divergent'|'transform'
export type TectonicLandform='ridge'|'volcano'|'rift'|'lake'|'fault'|'lava'|'ash'
export type TectonicEventKind='earthquake'|'eruption'|'tsunami'|'rift_collapse'|'uplift'

export const boundaryKindNames:Record<BoundaryKind,string>={
  convergent:'碰撞挤压带',
  divergent:'张裂漂移带',
  transform:'走滑断裂带'
}

export const landformNames:Record<TectonicLandform,string>={
  ridge:'褶皱隆起山脊',
  volcano:'活火山口',
  rift:'地壳张裂谷',
  lake:'裂谷新湖',
  fault:'走滑断裂带',
  lava:'炙热熔岩流',
  ash:'火山灰沉积带'
}

export const tectonicEventNames:Record<TectonicEventKind,string>={
  earthquake:'构造地震',
  eruption:'火山喷发',
  tsunami:'俯冲海啸',
  rift_collapse:'板块张裂塌陷',
  uplift:'造山隆起'
}

export interface TectonicPlate {
  id:number
  name:string
  kind:PlateKind
  cx:number
  cy:number
  vx:number
  vy:number
  driftX:number
  driftY:number
  stress:number
}

export interface PlateBoundary {
  id:number
  a:number
  b:number
  kind:BoundaryKind
  p:number
  points:number[]
  stress:number
  activity:number
  lastDay:number
}

export type TectonicMod=[p:number,kind:TectonicLandform,elevDelta:number,day:number,intensity:1|2|3]

export interface TectonicLog {
  day:number
  kind:TectonicEventKind
  magnitude:number
  p:number
  text:string
}

export interface TectonicState {
  version:1
  day:number
  plates:TectonicPlate[]
  boundaries:PlateBoundary[]
  mods:TectonicMod[]
  ashDays:number
  quakes:number
  eruptions:number
  tsunamis:number
  logs:TectonicLog[]
}

const maxMods=320
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v))
const round2=(v:number)=>Math.round(v*100)/100
const round4=(v:number)=>Math.round(v*10000)/10000
const rng=(seed:number,a:number,b:number)=>noise(seed+a*4099+b*7919,a*29+b*13)
const landformSet=new Set<TectonicLandform>(['ridge','volcano','rift','lake','fault','lava','ash'])
const eventSet=new Set<TectonicEventKind>(['earthquake','eruption','tsunami','rift_collapse','uplift'])
const boundarySet=new Set<BoundaryKind>(['convergent','divergent','transform'])

const plateTemplates:readonly {name:string;kind:PlateKind;cx:number;cy:number;vx:number;vy:number}[]=[
  {name:'中陆板块',kind:'continental',cx:245,cy:188,vx:0.12,vy:-0.14},
  {name:'北岭板块',kind:'continental',cx:230,cy:62,vx:-0.08,vy:0.32},
  {name:'西林板块',kind:'continental',cx:86,cy:166,vx:-0.28,vy:0.06},
  {name:'东漠板块',kind:'continental',cx:416,cy:148,vx:-0.18,vy:-0.24},
  {name:'南洋板块',kind:'oceanic',cx:256,cy:334,vx:0.06,vy:-0.34}
] as const

export function plateAt(plates:readonly TectonicPlate[],seed:number,p:number):number{
  const x=xOf(p),y=yOf(p)
  const wx=x+14*Math.sin(y*0.032+seed*0.17)+8*Math.cos(x*0.021-y*0.019)
  const wy=y+14*Math.cos(x*0.028+seed*0.11)+8*Math.sin(y*0.025+x*0.015)
  let best=0,bestD=Infinity
  for(const pl of plates){
    const dx=wx-pl.cx,dy=wy-pl.cy
    const d=dx*dx+dy*dy
    if(d<bestD){bestD=d;best=pl.id}
  }
  return best
}

function classifyBoundary(a:TectonicPlate,b:TectonicPlate):BoundaryKind{
  const dx=b.cx-a.cx,dy=b.cy-a.cy
  const len=Math.hypot(dx,dy)||1
  const nx=dx/len,ny=dy/len
  // Relative velocity of A moving toward B along the contact normal
  const approach=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny
  if(approach>0.12)return 'convergent'
  if(approach<-0.12)return 'divergent'
  return 'transform'
}

function sampleBoundaryPoints(plates:readonly TectonicPlate[],seed:number,aId:number,bId:number):number[]{
  const pts:number[]=[]
  const step=12
  for(let y=12;y<rows-12;y+=step){
    for(let x=12;x<cols-12;x+=step){
      const p=tile(x,y)
      const me=plateAt(plates,seed,p)
      if(me!==aId)continue
      const right=plateAt(plates,seed,tile(Math.min(cols-2,x+step),y))
      const down=plateAt(plates,seed,tile(x,Math.min(rows-2,y+step)))
      if(right===bId||down===bId)pts.push(p)
    }
  }
  if(pts.length<=18)return pts
  const stride=pts.length/18
  return Array.from({length:18},(_,i)=>pts[Math.floor(i*stride)])
}

export function createTectonics(seed:number,day:number):TectonicState{
  const plates:TectonicPlate[]=plateTemplates.map((tpl,id)=>{
    const jx=(rng(seed,id+1,3)-0.5)*18
    const jy=(rng(seed,id+1,7)-0.5)*14
    const dvx=(rng(seed,id+1,11)-0.5)*0.12
    const dvy=(rng(seed,id+1,17)-0.5)*0.12
    return {
      id,name:tpl.name,kind:tpl.kind,
      cx:round2(clamp(tpl.cx+jx,32,cols-32)),
      cy:round2(clamp(tpl.cy+jy,28,rows-28)),
      vx:round2(clamp(tpl.vx+dvx,-0.45,0.45)),
      vy:round2(clamp(tpl.vy+dvy,-0.45,0.45)),
      driftX:0,driftY:0,
      stress:Math.round(12+rng(seed,id+1,23)*24)
    }
  })

  const boundaries:PlateBoundary[]=[]
  let nextId=1
  for(let i=0;i<plates.length;i++){
    for(let j=i+1;j<plates.length;j++){
      const pts=sampleBoundaryPoints(plates,seed,plates[i].id,plates[j].id)
      if(pts.length<3)continue
      const mid=pts[Math.floor(pts.length/2)]
      boundaries.push({
        id:nextId++,a:plates[i].id,b:plates[j].id,
        kind:classifyBoundary(plates[i],plates[j]),
        p:mid,points:pts,
        stress:Math.round(30+rng(seed,i*7+j,31)*30),
        activity:0,lastDay:0
      })
    }
  }

  return {
    version:1,day,plates,boundaries,mods:[],
    ashDays:0,quakes:0,eruptions:0,tsunamis:0,logs:[]
  }
}

export function ensureTectonics(w:Pick<World,'seed'|'society'|'tectonics'>):TectonicState{
  if(!w.tectonics){
    w.tectonics=createTectonics(w.seed,w.society.day)
  }
  return w.tectonics
}

export function validTectonics(w:Pick<World,'tectonics'>):boolean{
  const t=w.tectonics
  if(t===undefined)return true
  if(!t||typeof t!=='object'||Array.isArray(t))return false
  const maxTile=cols*rows-1
  const int=(v:unknown,lo=0,hi=Number.MAX_SAFE_INTEGER)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=lo&&v<=hi
  const num=(v:unknown,lo=-1e6,hi=1e6)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi
  const short=(v:unknown,max=256)=>typeof v==='string'&&v.length>0&&v.length<=max
  if(t.version!==1||!int(t.day)||!int(t.ashDays,0,365)||!int(t.quakes)||!int(t.eruptions)||!int(t.tsunamis))return false
  if(!Array.isArray(t.plates)||t.plates.length<2||t.plates.length>8)return false
  const plateIds=new Set<number>()
  for(const pl of t.plates){
    if(!pl||!int(pl.id,0,15)||plateIds.has(pl.id)||!short(pl.name,32)||(pl.kind!=='continental'&&pl.kind!=='oceanic'))return false
    if(!num(pl.cx,0,cols)||!num(pl.cy,0,rows)||!num(pl.vx,-2,2)||!num(pl.vy,-2,2)||!num(pl.driftX,-500,500)||!num(pl.driftY,-500,500)||!int(pl.stress,0,100))return false
    plateIds.add(pl.id)
  }
  if(!Array.isArray(t.boundaries)||t.boundaries.length>24)return false
  for(const b of t.boundaries){
    if(!b||!int(b.id,1)||!plateIds.has(b.a)||!plateIds.has(b.b)||b.a===b.b||!boundarySet.has(b.kind))return false
    if(!int(b.p,0,maxTile)||!Array.isArray(b.points)||b.points.length>24||!b.points.every(pt=>int(pt,0,maxTile)))return false
    if(!int(b.stress,0,100)||!int(b.activity)||!int(b.lastDay))return false
  }
  if(!Array.isArray(t.mods)||t.mods.length>maxMods)return false
  const seen=new Set<number>()
  for(const m of t.mods){
    if(!Array.isArray(m)||m.length!==5)return false
    const [p,kind,elevDelta,day,intensity]=m
    if(!int(p,0,maxTile)||seen.has(p)||!landformSet.has(kind)||!int(elevDelta,-12,12)||!int(day)||!int(intensity,1,3))return false
    seen.add(p)
  }
  if(!Array.isArray(t.logs)||t.logs.length>96)return false
  for(const l of t.logs){
    if(!l||!int(l.day)||!eventSet.has(l.kind)||!num(l.magnitude,1,10)||!int(l.p,0,maxTile)||!short(l.text,256))return false
  }
  return true
}

export function tectonicModMap(w:Pick<World,'tectonics'>){
  const m=new Map<number,TectonicMod>()
  for(const mod of w.tectonics?.mods??[])m.set(mod[0],mod)
  return m
}

export function tectonicTerrain(w:Pick<World,'seed'|'tectonics'>,p:number){
  const mod=w.tectonics?.mods.find(m=>m[0]===p)
  if(mod){
    const kind=mod[1]
    if(kind==='lake')return 'water'
    if(kind==='ridge'||kind==='volcano'||kind==='lava')return 'rock'
    if(kind==='rift'||kind==='fault')return 'scree'
  }
  return terrain(w.seed,p)
}
export function tectonicBlocked(w:Pick<World,'tectonics'>,p:number){
  const mod=w.tectonics?.mods.find(m=>m[0]===p)
  return !!mod&&(mod[1]==='lava'||mod[1]==='volcano'||mod[1]==='lake')
}

export function tectonicElevation(w:Pick<World,'seed'|'tectonics'>,p:number){
  const base=elevation(p)
  const mod=w.tectonics?.mods.find(m=>m[0]===p)
  return mod?Math.max(0,base+mod[2]):base
}

export function describeTectonicMod(mod:TectonicMod,day:number){
  const [,kind,elevDelta,at,intensity]=mod
  const age=Math.max(0,day-at)
  const dir=elevDelta>0?`隆起 +${elevDelta} 级`:elevDelta<0?`沉降 ${elevDelta} 级`:'水平错动'
  return `${landformNames[kind]}（${intensity} 级 · ${dir} · 形成于 ${age} 天前）`
}

function protectedTectonicTile(map:Network,seed:number,home:number|undefined,p:number,allowWater=false,s?:Society,civ?:CivState,customBuilds?:{p:number;hp:number}[]){
  if(p<0||p>=cols*rows)return true
  const x=xOf(p),y=yOf(p)
  if(x<3||x>=cols-3||y<3||y>=rows-3)return true
  if(home!==undefined&&distance(home,p)<=6)return true
  if(map.towns.some(t=>distance(t.p,p)<=7))return true
  if(s?.counts.some(c=>c.city?.extra?.some(e=>(e.hp??100)>0&&distance(e.p,p)<=3)))return true
  if(s?.civic?.settlements.some(st=>distance(st.p,p)<=5))return true
  if(civ?.facilities.some(f=>distance(f.p,p)<=3)||civ?.zones.some(z=>distance(z.p,p)<=3))return true
  if(customBuilds?.some(b=>b.hp>0&&distance(b.p,p)<=3))return true
  const k=terrain(seed,p)
  if(k==='ferry'||k==='crossing'||k==='wall')return true
  if(!allowWater&&wet(k))return true
  const lot=map.layout.land.get(p)
  if(lot)return true
  return false
}

const landformPriority:Record<TectonicLandform,number>={
  volcano:5,lava:4,ridge:3,lake:3,rift:2,fault:1,ash:0
}
function putMod(t:TectonicState,p:number,kind:TectonicLandform,elevDelta:number,day:number,intensity:1|2|3){
  const idx=t.mods.findIndex(m=>m[0]===p)
  const clampedDelta=clamp(Math.round(elevDelta),-12,12)
  if(idx>=0){
    const prev=t.mods[idx]
    if(landformPriority[kind]<landformPriority[prev[1]])return false
    const nextDelta=clamp(Math.round((prev[2]+clampedDelta)/2+(clampedDelta>0?1:-1)),-12,12)
    t.mods[idx]=[p,kind,nextDelta,day,Math.min(3,Math.max(prev[4],intensity)) as 1|2|3]
    return true
  }
  if(t.mods.length>=maxMods){
    let drop=t.mods.findIndex(m=>m[1]==='ash'||m[1]==='fault')
    if(drop<0)drop=0
    t.mods.splice(drop,1)
  }
  t.mods.push([p,kind,clampedDelta,day,intensity])
  return true
}

function deformCluster(
  map:Network,seed:number,home:number|undefined,t:TectonicState,
  center:number,kind:TectonicLandform,elevDelta:number,count:number,radius:number,intensity:1|2|3,
  s?:Society,civ?:CivState,allowWater=false,customBuilds?:{p:number;hp:number}[]
){
  const cx=xOf(center),cy=yOf(center),picked:number[]=[]
  const kindSalt=(landformPriority[kind]+1)*97+kind.charCodeAt(0)*13
  for(let k=0;k<count*12&&picked.length<count;k++){
    const ang=rng(seed+k*13+kindSalt,center,t.day+1)*Math.PI*2
    const rad=Math.round(rng(seed+k*29+kindSalt,center,t.day+7)*radius)
    const x=clamp(Math.round(cx+Math.cos(ang)*rad),4,cols-5)
    const y=clamp(Math.round(cy+Math.sin(ang)*rad),4,rows-5)
    const p=tile(x,y)
    if(picked.includes(p)||protectedTectonicTile(map,seed,home,p,allowWater,s,civ,customBuilds))continue
    if(!allowWater&&!passable(terrain(seed,p),[])&&terrain(seed,p)!=='rock'&&terrain(seed,p)!=='mountain')continue
    if(putMod(t,p,kind,elevDelta,t.day,intensity))picked.push(p)
  }
  if(!picked.length){
    for(let rad=1;rad<=Math.max(16,radius*2)&&!picked.length;rad+=2){
      for(let a=0;a<16&&!picked.length;a++){
        const ang=a*Math.PI/8
        const x=clamp(Math.round(cx+Math.cos(ang)*rad),4,cols-5)
        const y=clamp(Math.round(cy+Math.sin(ang)*rad),4,rows-5)
        const p=tile(x,y)
        if(protectedTectonicTile(map,seed,home,p,allowWater,s,civ,customBuilds))continue
        if(!allowWater&&!passable(terrain(seed,p),[])&&terrain(seed,p)!=='rock'&&terrain(seed,p)!=='mountain')continue
        if(putMod(t,p,kind,elevDelta,t.day,intensity))picked.push(p)
      }
    }
  }
  return picked
}

function addTectonicLog(t:TectonicState,day:number,kind:TectonicEventKind,magnitude:number,p:number,text:string){
  t.logs.push({day,kind,magnitude:round2(clamp(magnitude,1,10)),p,text})
  if(t.logs.length>96)t.logs.shift()
}

function impactNearbyTowns(
  map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState|undefined,
  w:(Pick<World,'seed'|'time'|'home'|'scars'>&Partial<Pick<World,'customBuilds'>>)|undefined,
  epicenter:number,kind:TectonicEventKind,intensity:1|2|3,radius:number
){
  const hitTowns:string[]=[]
  for(let i=0;i<map.towns.length;i++){
    const town=map.towns[i],d=distance(town.p,epicenter)
    const coastalTsunami=kind==='tsunami'&&(town.harbor||regionOf(town.p)>=10||yOf(town.p)>=255)
    if(d>radius&&!coastalTsunami)continue
    hitTowns.push(town.name)
    const c=s.counts[i],r=s.civic?.regions[i],tc=civ?.towns[i]
    const dmgScale=coastalTsunami?intensity*12:Math.max(6,Math.round((1-d/(radius+20))*intensity*16))

    if(kind==='tsunami'){
      c.event='洪水'
      c.stores=Math.max(0,c.stores-Math.min(18,intensity*6))
      if(r?.upkeep){r.upkeep.houses=Math.min(100,r.upkeep.houses+intensity*10);r.upkeep.road=Math.min(100,r.upkeep.road+intensity*12)}
      if(w)recordDisasterScar(w as World,'flood',town.p,intensity)
      if(s.civic)record(s.civic,i,`俯冲海啸拍击${town.name}沿岸，农田与港湾受淹`)
    }else{
      if(r?.upkeep){
        r.upkeep.houses=Math.min(100,r.upkeep.houses+Math.round(dmgScale*0.8))
        r.upkeep.road=Math.min(100,r.upkeep.road+dmgScale)
      }
      if(c.city&&intensity>=2){
        const standing=c.city.levels.map((_,idx)=>idx).filter(idx=>!lotRemoved(c.city!,idx)&&lotHp(c.city!,idx)>20)
        if(standing.length){
          const pick=standing[Math.floor(rng(map.seed+i*19,epicenter,s.day)*standing.length)]
          damageTownLot(c.city,pick,Math.min(45,dmgScale+8))
        }
      }
      if(tc){
        if(tc.gov.prison.hp>20)tc.gov.prison.hp=Math.max(20,tc.gov.prison.hp-intensity*8)
        for(const fac of civ!.facilities){
          if(fac.town===i&&fac.hp>0&&distance(fac.p,epicenter)<=radius){
            fac.hp=Math.max(0,fac.hp-intensity*12)
          }
        }
        for(const link of civ!.energyLinks){
          if((link.from===i||link.to===i)&&!link.broken&&intensity>=2){
            link.hp=Math.max(0,link.hp-intensity*18)
            if(link.hp<=15){link.broken=true;link.flow=0}
          }
        }
      }
      if(kind==='eruption'&&s.civic){
        adjust(s,i,{粮食:-Math.min(c.stores,intensity*4)})
        record(s.civic,i,`火山喷发波及${town.name}，火山灰沉降影响农作`)
      }else if(s.civic){
        record(s.civic,i,`${tectonicEventNames[kind]}波及${town.name}，道路与建筑受损`)
      }
      if(w){
        recordDisasterScar(w as World,kind==='eruption'?'fire':'slide',epicenter,intensity)
        if(intensity>=2){
          const linkIdx=map.links.findIndex(l=>!l.sea&&(l.a===i||l.b===i)&&l.route.length>6)
          if(linkIdx>=0){
            const roadLink=map.links[linkIdx]
            const cutP=roadLink.route[Math.floor(roadLink.route.length/2)]
            recordDisasterScar(w as World,'closure',cutP,intensity)
          }
        }
      }
    }

    if(abyss){
      abyss.seismic=clamp(abyss.seismic+intensity*10,0,100)
      if(intensity>=2){
        const wake=abyss.sites.find(st=>!st.discovered&&distance(st.p,epicenter)<90)
        if(wake){
          wake.discovered=true
          for(const g of abyss.groups)if(g.siteId===wake.id&&g.dormantUntil>abyss.day)g.dormantUntil=abyss.day
        }
      }
    }
  }
  return hitTowns
}

function evolveLandforms(t:TectonicState,s:Society){
  const next:TectonicMod[]=[]
  for(const mod of t.mods){
    const [p,kind,elevDelta,at,intensity]=mod
    const age=t.day-at
    if(kind==='lava'&&age>=18){
      // Cooled lava solidifies into volcanic ridge and enriches local soil & mineral veins.
      const b=basinAt(s,p)
      if(b){b.humus=Math.min(100,b.humus+6);b.reserves[1]=Math.min(1800,b.reserves[1]+40)}
      next.push([p,'ridge',Math.max(1,elevDelta),t.day,intensity])
      continue
    }
    if(kind==='ash'&&age>=14){
      const b=basinAt(s,p)
      if(b)b.humus=Math.min(100,b.humus+8)
      continue
    }
    if(kind==='rift'&&age>=28&&intensity>=2){
      const b=basinAt(s,p)
      if(b&&(b.water>=35||b.soil>=45)){
        b.water=Math.min(100,b.water+10)
        b.reserves[0]=Math.min(28,b.reserves[0]+6)
        next.push([p,'lake',Math.min(-2,elevDelta-1),t.day,intensity])
        continue
      }
    }
    if(kind==='fault'&&age>=900)continue
    next.push(mod)
  }
  t.mods=next
}

export function triggerTectonicEvent(
  map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState|undefined,
  t:TectonicState,boundary:PlateBoundary,
  w?:Pick<World,'seed'|'time'|'home'|'scars'>&Partial<Pick<World,'customBuilds'>>,forcedKind?:TectonicEventKind
){
  const pa=t.plates.find(pl=>pl.id===boundary.a)!
  const pb=t.plates.find(pl=>pl.id===boundary.b)!
  const pickIdx=Math.floor(rng(map.seed+boundary.id*17,t.day,boundary.activity+1)*boundary.points.length)
  const epicenter=boundary.points[pickIdx]??boundary.p
  const intensity=(boundary.stress>=92?3:boundary.stress>=82?2:1) as 1|2|3
  const oceanic=pa.kind==='oceanic'||pb.kind==='oceanic'
  const roll=rng(map.seed+boundary.id*31,t.day,53)

  let kind:TectonicEventKind=forcedKind??'earthquake'
  if(!forcedKind){
    if(boundary.kind==='convergent'){
      if(oceanic&&(sea(xOf(epicenter),yOf(epicenter))||yOf(epicenter)>=260)&&roll<0.42)kind='tsunami'
      else if(roll<0.36)kind='eruption'
      else if(roll<0.68)kind='uplift'
      else kind='earthquake'
    }else if(boundary.kind==='divergent'){
      kind=roll<0.65?'rift_collapse':roll<0.85?'eruption':'earthquake'
    }else{
      kind='earthquake'
    }
  }

  const mag=round2(4.8+intensity*1.2+rng(map.seed+boundary.id,t.day,71)*0.9)
  const basin=basinAt(s,epicenter)

  if(kind==='uplift'){
    deformCluster(map,map.seed,w?.home,t,epicenter,'ridge',1+intensity,3+intensity*2,5+intensity,intensity,s,civ,false,w?.customBuilds)
    if(basin)basin.reserves[1]=Math.min(1800,basin.reserves[1]+45*intensity)
    t.quakes++
  }else if(kind==='eruption'){
    deformCluster(map,map.seed,w?.home,t,epicenter,'volcano',2+intensity,1,6,intensity,s,civ,false,w?.customBuilds)
    deformCluster(map,map.seed,w?.home,t,epicenter,'lava',1,2+intensity,5,intensity,s,civ,false,w?.customBuilds)
    deformCluster(map,map.seed,w?.home,t,epicenter,'ash',0,4+intensity*2,9,intensity,s,civ,false,w?.customBuilds)
    t.ashDays=Math.min(365,t.ashDays+8+intensity*6)
    if(basin)basin.reserves[1]=Math.min(1800,basin.reserves[1]+60*intensity)
    t.eruptions++
  }else if(kind==='rift_collapse'){
    const isWet=oceanic||(basin?.water??0)>=45
    deformCluster(map,map.seed,w?.home,t,epicenter,isWet&&intensity>=2?'lake':'rift',-(1+intensity),3+intensity*2,6,intensity,s,civ,false,w?.customBuilds)
    if(basin){
      basin.water=Math.min(100,basin.water+8*intensity)
      if(isWet)basin.reserves[0]=Math.min(28,basin.reserves[0]+4*intensity)
    }
    t.quakes++
  }else if(kind==='tsunami'){
    deformCluster(map,map.seed,w?.home,t,epicenter,'lake',-2,2+intensity,6,intensity,s,civ,false,w?.customBuilds)
    t.tsunamis++;t.quakes++
  }else{
    deformCluster(map,map.seed,w?.home,t,epicenter,'fault',intensity>=3?-1:0,3+intensity,7,intensity,s,civ,false,w?.customBuilds)
    t.quakes++
  }

  boundary.stress=Math.max(10,boundary.stress-(42+intensity*10))
  boundary.activity++
  boundary.lastDay=t.day
  pa.stress=Math.max(8,pa.stress-20);pb.stress=Math.max(8,pb.stress-20)

  const hit=impactNearbyTowns(map,s,abyss,civ,w,epicenter,kind,intensity,55+intensity*22)
  const impactNote=hit.length?`波及${hit.slice(0,3).join('、')}`:'震中位于荒野无人区'
  const text=`${pa.name}与${pb.name}（${boundaryKindNames[boundary.kind]}）发生 ${mag.toFixed(1)} 级${tectonicEventNames[kind]}，${impactNote}。`
  addTectonicLog(t,t.day,kind,mag,epicenter,text)
  if(civ){
    civ.logs.push({day:civ.day,text,kind:'chaos',p:epicenter})
    if(civ.logs.length>180)civ.logs.shift()
  }
  return {kind,magnitude:mag,epicenter,hit}
}

export function stepTectonicsDay(
  map:Network,s:Society,abyss?:AbyssState,civ?:CivState,
  w?:Pick<World,'seed'|'time'|'home'|'scars'|'society'|'tectonics'>&Partial<Pick<World,'customBuilds'>>
){
  const t=w?ensureTectonics(w):createTectonics(map.seed,s.day)
  if(t.day>=s.day&&t.day>0)return t
  t.day=s.day
  if(t.ashDays>0)t.ashDays--
  evolveLandforms(t,s)

  const calDate=new Date(s.day*86400000)
  const monthly=calDate.getUTCDate()===1
  const yearly=monthly&&calDate.getUTCMonth()===0
  // Continuous plate drift and gradual convection reorientation.
  for(const pl of t.plates){
    const stepX=pl.vx/180,stepY=pl.vy/180
    pl.cx=round4(clamp(pl.cx+stepX,24,cols-24))
    pl.cy=round4(clamp(pl.cy+stepY,24,rows-24))
    pl.driftX=round4(clamp(pl.driftX+stepX,-480,480))
    pl.driftY=round4(clamp(pl.driftY+stepY,-480,480))
    if(monthly){
      // Gently bounce drift vector if approaching map edge so plates keep interacting.
      if(pl.cx<=36&&pl.vx<0||pl.cx>=cols-36&&pl.vx>0)pl.vx=round2(-pl.vx)
      if(pl.cy<=36&&pl.vy<0||pl.cy>=rows-36&&pl.vy>0)pl.vy=round2(-pl.vy)
      pl.stress=clamp(pl.stress+1,0,100)
    }
  }

  const deepShake=abyss?Math.floor(abyss.seismic/35):0
  for(const b of t.boundaries){
    const pa=t.plates.find(pl=>pl.id===b.a)
    const pb=t.plates.find(pl=>pl.id===b.b)
    if(!pa||!pb)continue
    if(monthly)b.kind=classifyBoundary(pa,pb)
    if(yearly){
      const pts=sampleBoundaryPoints(t.plates,map.seed,pa.id,pb.id)
      if(pts.length>=3){b.points=pts;b.p=pts[Math.floor(pts.length/2)]}
    }
    const relSpeed=Math.hypot(pa.vx-pb.vx,pa.vy-pb.vy)
    const gain=relSpeed*0.11+deepShake*0.05
    if(rng(map.seed+b.id*47,t.day,9)<gain){
      b.stress=clamp(b.stress+1,0,100)
    }
    if(b.stress>=84&&t.day-b.lastDay>=140&&rng(map.seed+b.id*61,t.day,17)<(b.stress-80)/260){
      triggerTectonicEvent(map,s,abyss,civ,t,b,w)
    }
  }

  return t
}

export function tectonicSummary(w:Pick<World,'seed'|'society'|'tectonics'>){
  const t=w.tectonics
  if(!t)return undefined
  const activeBoundaries=t.boundaries.filter(b=>b.stress>=60).length
  const ridges=t.mods.filter(m=>m[1]==='ridge').length
  const volcanoes=t.mods.filter(m=>m[1]==='volcano').length
  const lakes=t.mods.filter(m=>m[1]==='lake'||m[1]==='rift').length
  return {activeBoundaries,ridges,volcanoes,lakes,ashDays:t.ashDays,quakes:t.quakes,eruptions:t.eruptions,tsunamis:t.tsunamis}
}
