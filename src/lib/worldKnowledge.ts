import type {World} from './companionWorld'
import {civilization,nearTown} from './worldCivilization'
import {noise,regionOf,xOf,yOf} from './worldMap'
import {species} from './worldSpecies'
import {flight} from './worldSurvey'
import {calendar} from './worldCalendar'
import {position} from './worldTransit'
import type {Civic} from './worldLedger'

export const square=(x:number,y:number)=>(Math.floor(y/16)+128)*512+Math.floor(x/16)+128
export function known(w:World,p:number){
  return !!w.society.civic?.knowledge.cells.includes(square(xOf(p),yOf(p)))
}
function remember<T>(a:T[],v:T,limit:number){
  if(a.includes(v))return false
  a.push(v)
  if(a.length>limit)a.shift()
  return true
}
export function sight(w:World,p:number){
  const b=w.society.civic!,k=b.knowledge,air=flight(w)
  const x=air?.x??xOf(p),y=air?.y??yOf(p)
  let changed=false
  if(Math.abs(x)<2000&&Math.abs(y)<2000){
    const radius=air?16:calendar(w).night?3:7
    for(const dx of [-radius,0,radius])for(const dy of [-radius,0,radius])
      changed=remember(k.cells,square(x+dx,y+dy),2048)||changed
  }
  if(air)return remember(k.layers,'天空',32)||changed
  const bus=b.lines.find(t=>t.id===w.job.ride&&t.depart<=w.time)
  if(bus){
    changed=remember(k.roads,bus.link,16)||changed
    const a=position(w,civilization(w.seed),bus)
    return remember(k.cells,square(xOf(a.p),yOf(a.p)),2048)||changed
  }
  return changed
}
export function trace(w:World,until:number){
  const {route,start,pace=390,survey,ride}=w.job
  const end=start+(route.length-1)*pace
  let changed=false
  const first=Math.max(0,Math.floor((w.time-start)/(4*pace))+1)
  for(let i=first*4;i<route.length&&start+i*pace<=until;i+=4)
    changed=sight({...w,time:start+i*pace},route[i])||changed
  const p=route[route.length-1]
  if(w.time<end&&end<=until)changed=sight({...w,time:end},p)||changed
  if(!survey&&!ride)return changed
  const bus=ride&&w.society.civic?.lines.find(l=>l.id===ride)
  const begin=bus?bus.depart:end,interval=bus?600000:10000
  const tick=Math.max(0,Math.floor((w.time-begin)/interval)+1)
  for(let time=begin+tick*interval;time<=until;time+=interval){
    const at={...w,time}
    changed=sight(at,bus?position(at,civilization(w.seed),bus).p:p)||changed
  }
  return changed
}
export function learn(w:World,p:number,source:'交谈'|'课堂'|'阅读'|'车站',key?:number){
  const b=w.society.civic!,k=b.knowledge,map=civilization(w.seed),i=nearTown(map,p)
  if(key!==undefined)remember(k.people,key,160)
  if(source!=='交谈'&&source!=='车站'){
    const unknown=species.filter(a=>!w.wild?.includes(a.name)&&!k.learned.includes(a.name))
    const a=unknown[Math.floor(noise(w.seed+p,b.day)*unknown.length)]
    if(a)remember(k.learned,a.name,320)
  }
  if(i<0)return ''
  const road=map.links.findIndex((l,j)=>(l.a===i||l.b===i)&&!k.roads.includes(j))
  if(road<0)return ''
  remember(k.roads,road,16)
  const link=map.links[road],to=map.towns[link.a===i?link.b:link.a]
  return '从'+source+'中知道了去'+to.name+'的路线。'
}
export function knowsRegion(w:World,region:number){
  if(!region||w.lands[region].visits)return true
  const map=civilization(w.seed)
  return w.society.civic?.knowledge.roads.some(i=>{
    const l=map.links[i]
    return [l.a,l.b].some(j=>regionOf(map.towns[j].p)===region)
  })??false
}
export function opinion(b:Civic,key:number,id:number){
  const worker=b.workers[key]
  if(!worker||!b.knowledge.locals[key]?.includes(id))return '尚未听说'
  const v=noise(key,id)+worker[5]/100+(worker[8]-50)/400
  return v<.32?'持保留态度':v<.67?'想再了解一些':'愿意相信'
}
export function localNews(w:World){
  const b=w.society.civic!,news=w.events!.reports
  const latest=b.regions.map((_,i)=>news.filter(r=>r.town===i&&r.at<=w.time).slice(-5))
  for(const [key,,,town,,ill] of w.society.registry!.rows.slice(0,w.society.homes.length)){
    if(ill<0||b.lines.some(l=>l.riders.includes(key))||w.events!.active.some(e=>e.crew.some(d=>d.key===key)))continue
    const person=b.workers[key]
    for(const r of latest[town]){
      if(noise(key+r.id,Math.floor(w.time/3600000))>r.trust/100)continue
      if(remember(b.knowledge.locals[key]??=[],r.id,8))
        person[5]=Math.max(-20,Math.min(20,person[5]+(r.trust>=90?1:-1)))
    }
  }
}
