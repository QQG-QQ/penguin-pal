import type {World} from './companionWorld'
import {dayLength} from './worldCalendar'
import {civilization} from './worldCivilization'
import {cols,distance,noise,rows,terrain,tile,wet,xOf,yOf} from './worldMap'

export const scarKinds={stump:0,sapling:1,pit:2,scorch:3,slide:4,flood:5,crater:6} as const
export type ScarKind=typeof scarKinds[keyof typeof scarKinds]
export type TerrainScar=[p:number,kind:ScarKind,at:number,level:number]

const maxScars=256
const saplingMatureDays=24
const stumpDecayDays=14
const floodDryDays=9
const scorchHealDays=20

export function validScars(w:World){
  if(w.scars===undefined)return true
  if(!Array.isArray(w.scars)||w.scars.length>maxScars)return false
  const limit=cols*rows
  const seen=new Set<number>()
  for(const row of w.scars){
    if(!Array.isArray(row)||row.length!==4)return false
    const [p,kind,at,level]=row
    if(![p,kind,at,level].every(n=>Number.isSafeInteger(n)&&n>=0))return false
    if(p>=limit||kind>6||level<1||level>3||seen.has(p))return false
    seen.add(p)
  }
  return true
}

function isProtectedTile(w:World,p:number,allowWater=false){
  if(p<0||p>=cols*rows)return true
  if(p===w.home)return true
  const k=terrain(w.seed,p)
  if(!allowWater&&wet(k))return true
  if(k==='ferry'||k==='crossing')return true
  const lot=civilization(w.seed).layout.land.get(p)
  if(lot&&!lot.street)return true
  return false
}

function pickNearbyTiles(w:World,center:number,radius:number,count:number,filter:(p:number)=>boolean){
  const cx=xOf(center),cy=yOf(center),candidates:number[]=[]
  for(let dy=-radius;dy<=radius;dy++){
    for(let dx=-radius;dx<=radius;dx++){
      const x=cx+dx,y=cy+dy
      if(x<1||x>=cols-1||y<1||y>=rows-1)continue
      if(dx*dx+dy*dy>radius*radius)continue
      const p=tile(x,y)
      if(filter(p))candidates.push(p)
    }
  }
  candidates.sort((a,b)=>noise(w.seed+Math.floor(w.time/60000),a)-noise(w.seed+Math.floor(w.time/60000),b))
  return candidates.slice(0,count)
}

function putScar(w:World,p:number,kind:ScarKind,level=1){
  const list=w.scars??=[]
  const idx=list.findIndex(s=>s[0]===p)
  if(idx>=0){
    const prev=list[idx]
    if(prev[1]===kind){
      list[idx]=[p,kind,w.time,Math.min(3,Math.max(prev[3],level))]
    }else{
      list[idx]=[p,kind,w.time,Math.min(3,Math.max(1,level))]
    }
    return
  }
  if(list.length>=maxScars){
    let drop=list.findIndex(s=>s[1]!==scarKinds.pit&&s[1]!==scarKinds.sapling)
    if(drop<0)drop=0
    list.splice(drop,1)
  }
  list.push([p,kind,w.time,Math.min(3,Math.max(1,level))])
}

export function recordTreeCut(w:World,center:number){
  const existing=new Map((w.scars??[]).map(s=>[s[0],s]))
  const treeTile=pickNearbyTiles(w,center,3,1,p=>{
    if(isProtectedTile(w,p))return false
    const old=existing.get(p)
    if(old&&(old[1]===scarKinds.stump||old[1]===scarKinds.pit))return false
    const k=terrain(w.seed,p)
    return k==='grove'||k==='grass'
  })[0]
  if(treeTile!==undefined){
    putScar(w,treeTile,scarKinds.stump,1)
  }
  const saplingTile=pickNearbyTiles(w,treeTile??center,2,1,p=>{
    if(p===treeTile||isProtectedTile(w,p))return false
    const old=existing.get(p)
    if(old)return false
    const k=terrain(w.seed,p)
    return k==='grass'||k==='grove'
  })[0]
  if(saplingTile!==undefined){
    putScar(w,saplingTile,scarKinds.sapling,1)
  }
}

export function recordMiningPit(w:World,center:number){
  const existing=new Map((w.scars??[]).map(s=>[s[0],s]))
  const existingPit=(w.scars??[]).find(s=>s[1]===scarKinds.pit&&distance(s[0],center)<=4&&s[3]<3)
  if(existingPit&&noise(w.seed+w.depth,center)<.55){
    putScar(w,existingPit[0],scarKinds.pit,existingPit[3]+1)
    return
  }
  const target=pickNearbyTiles(w,center,4,1,p=>{
    if(isProtectedTile(w,p))return false
    const old=existing.get(p)
    if(old&&old[1]!==scarKinds.pit)return false
    const k=terrain(w.seed,p)
    return k==='scree'||k==='mountain'||k==='grass'||k==='grove'
  })[0]
  if(target!==undefined){
    const prev=existing.get(target)
    putScar(w,target,scarKinds.pit,prev?prev[3]+1:1)
  }
}

export function recordDisasterScar(w:World,kind:'fire'|'slide'|'flood'|'typhoon'|'closure',center:number,strength=1){
  if(center<0||center>=cols*rows)return
  if(kind==='closure'){
    if(!isProtectedTile(w,center))putScar(w,center,scarKinds.crater,Math.min(3,strength))
    return
  }
  const count=kind==='fire'?4:kind==='slide'?3:3
  const radius=kind==='fire'?4:3
  const scarKind=kind==='fire'?scarKinds.scorch:kind==='slide'?scarKinds.slide:scarKinds.flood
  const spots=pickNearbyTiles(w,center,radius,count,p=>!isProtectedTile(w,p))
  for(const p of spots)putScar(w,p,scarKind,Math.min(3,strength))
}

export function healRoadCrater(w:World,center:number){
  if(!w.scars?.length)return
  w.scars=w.scars.filter(s=>!(s[1]===scarKinds.crater&&distance(s[0],center)<=2))
}

export function plantRegrowthSaplings(w:World,center:number){
  if(center<0||center>=cols*rows)return
  const existing=new Map((w.scars??[]).map(s=>[s[0],s]))
  const spots=pickNearbyTiles(w,center,4,2,p=>{
    if(isProtectedTile(w,p))return false
    const old=existing.get(p)
    return !old||old[1]===scarKinds.scorch
  })
  for(const p of spots)putScar(w,p,scarKinds.sapling,1)
}

export function evolveScars(w:World){
  if(!w.scars?.length)return
  const next:TerrainScar[]=[]
  for(const [p,kind,at,level] of w.scars){
    const ageDays=(w.time-at)/dayLength
    if(kind===scarKinds.sapling){
      if(ageDays<saplingMatureDays)next.push([p,kind,at,level])
      continue
    }
    if(kind===scarKinds.stump){
      if(ageDays<stumpDecayDays)next.push([p,kind,at,level])
      continue
    }
    if(kind===scarKinds.flood){
      if(ageDays<floodDryDays)next.push([p,kind,at,level])
      continue
    }
    if(kind===scarKinds.scorch){
      if(ageDays>=scorchHealDays){
        if(noise(w.seed+17,p)<.5)next.push([p,scarKinds.sapling,w.time,1])
      }else{
        next.push([p,kind,at,level])
      }
      continue
    }
    if(kind===scarKinds.crater&&ageDays>=16)continue
    if(kind===scarKinds.slide&&ageDays>=45)continue
    next.push([p,kind,at,level])
  }
  w.scars=next.length?next:undefined
}

export function scarMap(w:World){
  const map=new Map<number,TerrainScar>()
  if(w.scars)for(const s of w.scars)map.set(s[0],s)
  return map
}

export function saplingStage(at:number,now:number){
  const days=Math.max(0,(now-at)/dayLength)
  if(days<3)return 0
  if(days<10)return 1
  if(days<18)return 2
  return 3
}

export function describeScar(scar:TerrainScar,now:number){
  const [,kind,at,level]=scar
  const days=Math.max(0,Math.floor((now-at)/dayLength))
  switch(kind){
    case scarKinds.stump:
      return days<2?'伐木倒木 · 刚砍倒的树干与树桩':'老树桩 · 林地正在自然更新'
    case scarKinds.sapling:{
      const stage=['刚发芽的小树苗','正在抽条的幼树','长势茂盛的中树','即将成林的大树'][saplingStage(at,now)]
      return `小树苗 · 已生长 ${days} 天（${stage}）`
    }
    case scarKinds.pit:
      return `露天矿坑 · 开采深度 ${level} 级（保留碎石堆）`
    case scarKinds.scorch:
      return days>10?'山火焦土 · 焦黑地上已冒出新绿':'山火焦土 · 火灾留下的炭化痕迹'
    case scarKinds.slide:
      return '滑坡碎石带 · 山体塌方留下的碎石与冲沟'
    case scarKinds.flood:
      return '洪水冲刷洼地 · 退水后留下的泥泞与水洼'
    case scarKinds.crater:
      return '路基塌陷坑 · 事故造成的破损路段'
  }
}
