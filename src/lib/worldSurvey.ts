import {livingHabitat} from './worldCivilization'
import {xOf,yOf} from './worldMap'
import {environment,natureCache} from './worldNature'
import {mix,smooth} from './worldClimate'
import {inMarin} from './worldEarth'
import type {World} from './companionWorld'

// An index identifies a 16 × 16 block. Older saves visited these in order.
export function surveyPoint(n:number){
  const ring=Math.ceil((Math.sqrt(n+1)-1)/2)
  const length=2*ring||1,offset=(2*ring+1)**2-1-n,step=offset%length
  const [u,v]=[[ring-step,ring],[-ring,ring-step],[-ring+step,-ring],[ring,-ring+step]][Math.floor(offset/length)]
  const x=-104+16*u,y=152+16*v
  return {x,y}
}
export function flight(w:World){
  if(!w.job.survey)return
  const {route,start,end,pace=390}=w.job
  const launch=w.job.march?.arrival??start+(route.length-1)*pace
  if(w.time<launch)return
  const p=surveyPoint(w.job.surveyId??w.surveys??0)
  const t=Math.min(1,(w.time-launch)/(end-launch))
  const origin=route[route.length-1]
  const leg=smooth(Math.min(1,t*3,(1-t)*3))
  const orbit=Math.min(1,Math.max(0,t*3-1))*2*Math.PI
  return {x:mix(xOf(origin),p.x,leg)+7*Math.sin(orbit),y:mix(yOf(origin),p.y,leg)+6*Math.sin(orbit*2)}
}
export function recordExploration(w:World,p:number){
  const id=w.job.surveyId??w.surveys??0
  const {x,y}=w.job.survey?surveyPoint(id):{x:xOf(p),y:yOf(p)}
  const c=environment(w.seed,x,y)
  const herds=livingHabitat(w.seed,natureCache(w.seed).read)(w,[x,y,x,y])
  const seen=herds.filter(a=>Math.hypot(a.x-x,a.y-y)<=7).map(a=>a.a.name)
  const fresh=seen.filter(name=>!w.wild?.includes(name))
  w.wild=[...new Set([...(w.wild??[]),...fresh])]
  if(w.job.survey){
    w.surveys=(w.surveys??0)+1
    w.tracks=[...(w.tracks??[]).slice(-127),id]
  }
  const place=inMarin(x,y)?'马林海岸':'野外'
  return (w.job.survey?'乘热气球考察了'+place+'（'+x+'，'+y+'）的'+c.habitat+'。':'')+
    (fresh.length?'初次观察到'+[...new Set(fresh)].join('、')+'。':'')
}
