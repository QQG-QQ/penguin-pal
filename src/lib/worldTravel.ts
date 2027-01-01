import type {Network} from './worldCivilization'
import {elevation,regionOf,terrain,xOf,yOf} from './worldMap'
import type {TectonicState} from './worldTectonics'
import {rules,smooth} from './worldClimate'

const {travel}=rules
const streets=new WeakMap<number[],WeakMap<number[],number[]>>()
export function street(a:number[],b:number[]){
  let cache=streets.get(a)
  if(!cache)streets.set(a,cache=new WeakMap())
  const saved=cache.get(b)
  if(saved)return saved
  let i=0
  while(i+1<a.length&&i+1<b.length&&a[i+1]===b[i+1])i++
  const route=a.slice(i+1).reverse().concat(b.slice(i))
  cache.set(b,route)
  return route
}
export function walkingSpeed(age:number,sick=false,sky=7){
  const pace=age<12?3:age>=70?2.6:age>=60?3.4:travel.adultKph
  const weather=sky===5?.55:sky===3?.7:sky===1||sky===4?.85:1
  return pace*weather*(sick?.6:1)
}
function scale(map:Network,p:number){
  if(map.layout.land.has(p))return travel.streetMetres
  const x=xOf(p),y=yOf(p)
  let radius=Infinity
  for(const town of map.towns)radius=Math.min(radius,Math.max(Math.abs(x-xOf(town.p)),Math.abs(y-yOf(town.p))))
  const wild=regionOf(p)===7?600:elevation(p)>9?480:travel.ruralMetres
  return Math.round(travel.streetMetres+(wild-travel.streetMetres)*smooth(Math.min(1,Math.max(0,(radius-14)/21))))
}
type Profile={metres:number;effort:number;lengths:number[];costs:number[]}
const profiles=new WeakMap<Network,WeakMap<number[],Profile>>()
export function routeProfile(map:Network,route:number[],tectonics?:TectonicState){
  const hasMods=!!tectonics?.mods.length
  let cache=profiles.get(map)
  if(!hasMods){
    if(!cache){cache=new WeakMap();profiles.set(map,cache)}
    const saved=cache.get(route)
    if(saved)return saved
  }
  const elev=(p:number)=>{
    const base=elevation(p)
    const mod=hasMods?tectonics!.mods.find(m=>m[0]===p):undefined
    return mod?Math.max(0,base+mod[2]):base
  }
  const lengths=[0],costs=[0]
  let metres=0,effort=0,previous=route.length?scale(map,route[0]):0
  for(let i=1;i<route.length;i++){
    const p=route[i],a=route[i-1],kind=terrain(map.seed,p),next=scale(map,p)
    const water=kind==='water'||kind==='ferry'
    const step=water?travel.seaMetres:Math.round((previous+next)/2)
    const road=map.roads.has(p)||map.layout.land.has(p)||kind==='trail'
    const drag=road?1:kind==='scree'||kind==='ford'?1.8:kind==='grove'?1.4:1.1
    metres+=step
    effort+=Math.round(step*(drag+Math.abs(elev(p)-elev(a))*(road?.12:.45)))
    lengths.push(metres);costs.push(effort)
    previous=next
  }
  const result={metres,effort,lengths,costs}
  if(!hasMods&&cache)cache.set(route,result)
  return result
}
export function walkDuration(map:Network,route:number[],kph=travel.adultKph){
  return Math.ceil(routeProfile(map,route).effort*3600/kph)
}
export function routeIndex(prefix:number[],value:number){
  let lo=0,hi=prefix.length-1
  if(value>=prefix[hi])return hi
  while(lo+1<hi){
    const mid=(lo+hi)>>1
    if(prefix[mid]<=value)lo=mid
    else hi=mid
  }
  return lo+Math.max(0,value-prefix[lo])/(prefix[hi]-prefix[lo])
}
export function walkIndex(map:Network,route:number[],elapsed:number,kph=travel.adultKph){
  return routeIndex(routeProfile(map,route).costs,elapsed*kph/3600)
}
