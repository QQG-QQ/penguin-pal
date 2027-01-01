import type {World} from './companionWorld'
import {civilization,nearTown,openLand,wilderness} from './worldCivilization'
import {blocked,catalog,dutyAt,dutyPosition,hourMs,type Incident,type Kind} from './worldEventData'
import {tectonicBlocked} from './worldTectonics'
import {calendar} from './worldCalendar'
import {routeProfile,walkingSpeed,walkDuration} from './worldTravel'
import {availableFood,firm,office,stock,transfer} from './worldLedger'
import {pack,passengers} from './worldTransit'
import {distance,noise,path,xOf,yOf} from './worldMap'
import {environment} from './worldNature'
import {personName,profile} from './worldPopulation'
import {neighbors} from './worldRegions'
import {endDuty,localTravelers,resident,residentHome,type LocalPerson} from './worldSociety'
import {rules} from './worldClimate'

export function locals(w:World,town:number){
  const list=localTravelers(w,town,true)
  for(let i=0;i<neighbors.length;i++){
    if(w.society.homes[i]!==town||w.society.moving?.id===i)continue
    const a=resident(w,i)
    if(a.alive&&nearTown(civilization(w.seed),a.p)===town)list.push(a)
  }
  return list
}
export function pair(w:World,people:LocalPerson[],marry:boolean){
  const s=w.society,b=w.events!,rows=s.registry!.rows
  const ages=new Map(people.filter(a=>a.age>=rules.population.adult&&!a.sick).map(a=>[a.key,a.age]))
  for(const [i,bond] of s.bonds.entries()){
    const j=(i+1)%neighbors.length,[a,,,,pa]=rows[i],[c,,,,pc]=rows[j]
    const ageA=ages.get(a),ageC=ages.get(c)
    if(bond<(marry?60:8)||ageA===undefined||ageC===undefined||s.homes[i]!==s.homes[j])continue
    if(marry&&(Math.abs(ageA-ageC)>20||pa===c||pc===a||pa>=0&&pa===pc||b.bonds.some(p=>p.includes(a)||p.includes(c))))continue
    return [a,c]
  }
  return []
}
const roles:Partial<Record<Kind,string[]>>={
  rescue:['医生','草药师','护林员','救援员','警察'],care:['医生','草药师'],repair:['木匠','铁匠','矿工','工人'],
  fire:['护林员','救援员','环保员'],birds:['护林员','科研员'],migration:['护林员','科研员'],
  rare_sighting:['护林员','科研员','摄影师'],boar_raid:['护林员','农户','牧场主'],
  research:['科研员','研究员','测绘员','摄影师'],dispute:['调解员','律师','商人','教师'],
  build:['木匠','铁匠','工人'],shortage:['商人','船长','采购员'],flood:['摆渡人','护林员','水利员'],drought:['农户','牧场主','农艺师','水利员']
}
const urgentKinds=new Set<Kind>(['fire','flood','rescue'])
const eveningKinds=new Set<Kind>(['feast','reunion','market'])
const heavyKinds=new Set<Kind>(['build','repair','fire','flood','rescue'])
export function isUrgentEvent(kind:Kind){return urgentKinds.has(kind)}
export function isEveningEvent(kind:Kind){return eveningKinds.has(kind)}
export function isNightHour(hour:number,evening=false){return hour>=(evening?23:21)||hour<6}
function shiftEnd(w:World,e:Incident){
  if(urgentKinds.has(e.kind))return e.end
  const cutoff=new Date(w.time).setHours(eveningKinds.has(e.kind)?23:21,0,0,0)
  return Math.min(e.end,cutoff)
}
function response(e:Incident,a:LocalPerson){
  if(e.people.includes(a.key))return e.kind==='opening'?'开门迎客':e.kind==='wedding'?'参加婚礼':'赴约'
  if(!roles[e.kind]?.includes(a.role))return ''
  return e.kind==='shortage'?'调配货源':e.kind==='care'||e.kind==='rescue'?'救护居民':
    e.kind==='repair'||e.kind==='build'?'现场施工':e.kind==='dispute'?'协调摊位':'调查现场'
}
function approach(w:World,a:Pick<LocalPerson,'p'|'role'>,target:number,wait=false){
  const map=civilization(w.seed)
  const ranger=a.role==='护林员'||a.role==='科研员'
  const route=path(w.seed,a.p,target,[],p=>p===a.p||(wait||!blocked(w.events,p))&&!tectonicBlocked(w,p)&&
    map.layout.land.get(p)?.street!==false&&(openLand(w.seed,p)||ranger&&wilderness(environment(w.seed,xOf(p),yOf(p)))===1))
  return route.length<=(wait?240:120)?route:[]
}
function timesFor(w:World,route:number[],speed:number){
  return routeProfile(civilization(w.seed),route).costs.map(cost=>Math.ceil(cost*3600/speed))
}
export function reliefSupplies(w:World,town:number,n:number){
  const s=w.society,b=s.civic
  if(!b||!Number.isSafeInteger(n)||n<=0||stock(s,town,'水')<n||availableFood(s,town)<n)return false
  if(!transfer(b,office(town),firm(town,2),n*b.regions[town].price,'采购'))return false
  pack(s,town,n,n)
  return true
}
function assign(w:World,e:Incident,a:LocalPerson,target:number,task:string){
  const home=residentHome(w,e.town,a.key)
  if(home===undefined)return
  const until=shiftEnd(w,e)
  if(until<=w.time+1800000)return
  const route=approach(w,a,target)
  if(!route.length)return
  const speed=walkingSpeed(a.age,a.sick,calendar(w).sky),times=timesFor(w,route,speed)
  const out=times[times.length-1]
  if(w.time+out>=until)return
  const back=approach(w,{p:target,role:a.role},home)
  if(!back.length)return
  const hours=(out+walkDuration(civilization(w.seed),back,speed))/hourMs
  if(hours>12||hours>=4&&!reliefSupplies(w,e.town,Math.floor(hours/4)))return
  e.crew.push({key:a.key,role:a.role,task,start:w.time,route,times,returnAt:until,back})
}
function away(w:World,key:number){
  const b=w.society.civic
  return b?.visitors?.[key]||b?.arrivals[key]!==undefined||b?.lines.some(l=>passengers(l).includes(key))
}
export function dispatch(w:World,e:Incident){
  if(e.town<0||!roles[e.kind]&&!e.people.length)return
  const hour=calendar(w).hour
  if(!urgentKinds.has(e.kind)&&isNightHour(hour,eveningKinds.has(e.kind)))return
  const map=civilization(w.seed),town=map.towns[e.town]
  const incident=e.kind==='repair'?w.events!.active.find(a=>a.id===e.cause):undefined
  let target=e.p
  if(incident?.kind==='closure'){
    const road=w.events!.routes[incident.link]??map.links[incident.link].route
    target=road[road.indexOf(incident.p)+(map.links[incident.link].a===e.town?-1:1)]??town.p
  }
  const close=nearTown(map,target)===e.town,attendance=w.society.civic?.attendance
  const heavy=heavyKinds.has(e.kind)
  const candidates=locals(w,e.town).filter(a=>(close||roles[e.kind]?.includes(a.role))&&!a.sick&&a.age>=rules.population.adult&&
    (!heavy||a.age<rules.population.retire||e.people.includes(a.key))&&
    !away(w,a.key)&&!attendance?.rest.includes(a.key)&&!attendance?.trails.includes(a.key)&&
    !dutyAt(w.events,a.key,w.time)&&distance(a.p,target)<110)
  const known=w.society.registry!.rows.slice(0,neighbors.length)
  const rank=(a:LocalPerson)=>{
    const id=known.findIndex(r=>r[0]===a.key)
    const bond=id>=0&&e.people.includes(known[(id+1)%neighbors.length][0])||
      w.events!.bonds.some(pair=>pair.includes(a.key)&&pair.some(key=>e.people.includes(key)))
    const skill=roles[e.kind]?.includes(a.role)
    const experience=Math.min(.18,(w.events!.service[a.key]??0)*.03)
    return (e.people.includes(a.key)?3:skill?1:bond?.75:0)+experience+noise(w.seed,a.key)*.45+
      noise(e.id,a.key)*.45-distance(a.p,target)/200-(a.age>66?.25:0)-(w.society.counts[e.town].stores<15?.12:0)
  }
  const ranked=candidates.map(a=>({a,score:rank(a)})).sort((a,b)=>b.score-a.score)
  const b=w.events!,slots=24-b.returns.length-b.active.reduce((n,x)=>n+x.crew.length,0)
  const limit=Math.min(3,e.crew.length+slots)
  for(const {a,score} of ranked.slice(0,7)){
    if(score<.69||e.crew.length>=limit)break
    const task=response(e,a)||(e.kind==='rescue'?'协助救援':e.kind==='fire'||e.kind==='flood'?'请求支援':'旁观')
    assign(w,e,a,task==='请求支援'?town.p:target,task)
  }
}
export function arrived(w:World,e:Incident){
  const rows=w.society.registry!.rows
  return e.crew.filter(d=>dutyPosition(w.events!,d,w.time).elapsed>=0&&
    !away(w,d.key)&&
    rows.some(r=>r[0]===d.key&&r[5]>=0&&r[5]<=w.society.day&&r[3]===e.town))
}
export function patientHere(w:World,e:Incident){
  const patient=locals(w,e.town).find(a=>a.sick&&!away(w,a.key)&&distance(a.p,e.p)<=1&&
    (e.kind==='rescue'||e.people.includes(a.key)))
  return patient&&w.society.registry!.rows.find(r=>r[0]===patient.key)
}
export function finishReturns(w:World){
  const b=w.events!
  b.returns=b.returns.filter(d=>{
    if(dutyPosition(b,d,w.time,true).elapsed<0)return true
    endDuty(w,d.key)
    return false
  })
}
export function disband(w:World,e:Incident){
  const b=w.events!
  if(!e.crew.length)return
  for(const d of e.crew){
    const index=w.society.registry!.rows.findIndex(r=>r[0]===d.key&&r[5]>=0&&r[3]===e.town)
    if(index<0||away(w,d.key))continue
    const a=profile(w.society,index),{p}=dutyPosition(b,d,w.time)
    const home=residentHome(w,e.town,d.key)??d.back[d.back.length-1]
    if(home===p){endDuty(w,d.key);continue}
    const start={p,role:d.role}
    let back=approach(w,start,home)
    if(!back.length)back=approach(w,start,home,true)
    if(!back.length)back=d.route.slice(0,d.route.indexOf(p)+1).reverse()
    const times=timesFor(w,back,walkingSpeed(a.age,a.sick,calendar(w).sky))
    b.returns.push({...d,route:[p],returnAt:w.time,back,times})
  }
  e.crew=[]
}
export function restNightCrew(w:World,e:Incident){
  if(urgentKinds.has(e.kind)||!e.crew.length)return
  if(!isNightHour(calendar(w).hour,eveningKinds.has(e.kind))&&e.crew.every(d=>w.time<d.returnAt))return
  if(rememberCrew(w,e)>0)e.help=1
  disband(w,e)
}
export function rememberCrew(w:World,e:Incident){
  const book=w.events!,helpers=arrived(w,e).filter(d=>d.task!=='旁观')
  for(const d of helpers){
    book.service[d.key]=(book.service[d.key]??0)+1
    if(!e.people.includes(d.key)&&e.people.length<6)e.people.push(d.key)
  }
  const keys=Object.keys(book.service)
  for(const key of keys.slice(0,-96))delete book.service[Number(key)]
  const aid=helpers.filter(d=>roles[e.kind]?.includes(d.role)||d.task==='协助救援')
  const petAid=e.help?e.help+Math.floor((w.civ?.pet.gearEra??0)/3):0
  return aid.length+petAid
}
export function participants(e:Pick<Incident,'kind'|'people'>){
  return (e.people.length?e.people.slice(0,3).map(personName).join('、')+' · ':'')+catalog[e.kind].name
}
