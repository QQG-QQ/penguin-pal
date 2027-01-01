import type {World} from './companionWorld'
import type {FieldUnit} from './worldCivData'
import type {Network} from './worldCivilization'
import {blocked} from './worldEventData'
import {cols,connected,distance,passable,path,terrain} from './worldMap'
import {tectonicBlocked} from './worldTectonics'
import {cityTile,facility} from './worldTown'
import {routeIndex,routeProfile,street,walkingSpeed} from './worldTravel'

export const fieldStep=300000
export const shiftMs=8*3600000
type FieldWorld=Pick<World,'society'|'events'|'built'>&Partial<Pick<World,'tectonics'>>

export function patrolPost(map:Network,w:FieldWorld,i:number){
  const plan=map.layout.districts[i],c=w.society.counts[i]
  return facility(plan,c,'警察局')??facility(plan,c,'巡防所')??facility(plan,c,'公所')??plan.square
}

export function patrolLeg(map:Network,w:FieldWorld,u:FieldUnit,alert?:number){
  const t=map.towns[u.town],plan=map.layout.districts[u.town]
  const homes=plan.homes.filter(p=>cityTile(map.layout,w.society.counts,p)?.street)
  const n=Math.max(1,homes.length)
  const stops=[t.market,homes[u.id%n],plan.quay??plan.square,homes[(u.id+3)%n],t.p]
  const turn=u.stop??u.id
  for(let k=alert===undefined?0:-1;k<stops.length;k++){
    const p=k<0?alert:stops[(turn+k)%stops.length]
    if(p===undefined||p===u.p)continue
    const route=fieldRoute(map,w,u.p,p)
    if(route.length<2)continue
    u.route=route
    u.toP=route[route.length-1]
    u.progress=0
    u.stop=turn+k+1
    return true
  }
  return false
}

function clearTile(map:Network,w:FieldWorld,p:number){
  return !blocked(w.events,p)&&!tectonicBlocked(w,p)&&cityTile(map.layout,w.society.counts,p,w.built)?.street!==false
}

function openTile(map:Network,w:FieldWorld,p:number){
  const kind=terrain(map.seed,p)
  return kind!=='ferry'&&passable(kind,w.built)&&clearTile(map,w,p)
}

function fieldRoute(map:Network,w:FieldWorld,from:number,to:number){
  const town=map.layout.land.get(from)?.town
  const paths=town!==undefined&&map.layout.districts[town]?.paths
  if(paths){
    const a=paths.get(from),b=paths.get(to)
    if(a&&b){
      const route=street(a,b)
      if(route.every(p=>openTile(map,w,p)))return route
    }
  }
  const allowed=(p:number)=>{
    if(p===from)return true
    if(!clearTile(map,w,p))return false
    return map.roads.has(p)||map.layout.land.get(p)?.street?true:4
  }
  const built=w.built.includes('bridge')?['bridge']:[]
  const open=(p:number)=>openTile(map,w,p)
  const target=open(to)?to:[to-1,to+1,to-cols,to+cols].find(open)
  if(target===undefined||blocked(w.events,to))return []
  const route=path(map.seed,from,target,built,allowed)
  return route.length<=2048?route:[]
}

export function reverseUnit(u:FieldUnit){
  u.state='returning'
  u.battleId=undefined
  u.toP=u.fromP
  u.fromP=u.p
  u.progress=0
  u.route=undefined
  u.stepAt=undefined
  u.pace=undefined
}

export function fieldPace(u:FieldUnit,sky:number){
  const driving=u.vehicles>0&&u.fuel>0
  const walk=walkingSpeed(30,false,sky)
  const kph=driving?(u.era<=2?7:u.kind==='patrol'?12:22)*walk/4:walk
  const factor=u.kind==='patrol'?.8:u.kind==='refugee'?.7:u.kind==='monster_raid'?1.4:1
  return kph*factor*(u.supplies>20?1:.55)
}

function fieldIndex(map:Network,u:FieldUnit,ms:number,w:FieldWorld){
  const route=u.route!,profile=routeProfile(map,route,w.tectonics)
  const start=u.progress*profile.effort
  const end=start+ms*(u.pace??0)/3600
  const index=routeIndex(profile.costs,end)
  for(let j=Math.floor(routeIndex(profile.costs,start))+1;j<=Math.ceil(index);j++){
    if(!connected(route[j-1],route[j])||!openTile(map,w,route[j]))
      return {index:j-1,progress:profile.costs[j-1]/profile.effort,waiting:true}
  }
  return {index,progress:profile.effort?Math.min(1,end/profile.effort):1,waiting:false}
}

export function fieldPose(map:Network,u:FieldUnit,time:number,w:FieldWorld){
  if(!u.route||u.stepAt===undefined||u.state==='fighting')return {a:u.p,b:u.p,f:0,moving:false}
  const ms=Math.max(0,Math.min(fieldStep,time-u.stepAt))
  const {index,waiting}=fieldIndex(map,u,ms,w)
  const i=Math.floor(index),a=u.route[i],b=u.route[i+1]??a
  return {a,b,f:index-i,moving:!waiting&&a!==b&&!!u.pace}
}

export function advanceField(map:Network,w:FieldWorld,u:FieldUnit,now:number,dt:number,sky:number){
  if(u.state==='returning'&&u.p===u.toP){
    u.route=[u.p];u.progress=1;u.pace=0;u.stepAt=now
    return
  }
  if(!u.route){
    if(u.stepAt!==undefined&&now<u.stepAt+1800000)return
    if(u.stepAt===undefined&&!openTile(map,w,u.p)&&!blocked(w.events,u.p)){
      const old=fieldRoute(map,w,u.fromP,u.toP)
      const base=u.state==='returning'?u.toP:u.fromP
      u.p=old.length?old.reduce((a,b)=>distance(u.p,b)<distance(u.p,a)?b:a):base
    }
    const route=fieldRoute(map,w,u.p,u.toP)
    if(!route.length){
      if(u.state==='moving')reverseUnit(u)
      else u.stepAt=now
      return
    }
    u.route=route
    u.toP=route[route.length-1]
    u.progress=0
    u.pace=fieldPace(u,sky)
  }
  const ms=Math.min(dt,Math.max(0,now-Math.max(u.bornAt,u.stepAt??0)))
  const step=fieldIndex(map,u,ms,w)
  u.stepAt=now
  u.progress=step.progress
  u.p=u.route[Math.floor(step.index)]
  const hours=ms/3600000
  u.supplies=Math.max(0,u.supplies-hours*(u.kind==='patrol'?10:2))
  if(u.vehicles&&u.pace)u.fuel=Math.max(0,u.fuel-hours*(u.kind==='patrol'?10:2.5))
  u.pace=step.waiting?0:fieldPace(u,sky)
  if(step.waiting){
    u.route=undefined
    u.progress=0
  }
}
