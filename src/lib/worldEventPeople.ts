import type {World} from './companionWorld'
import {civilization,nearTown,openLand,wilderness} from './worldCivilization'
import {blocked,catalog,dutyAt,stepTime,type Incident,type Kind} from './worldEventData'
import {distance,noise,path,xOf,yOf} from './worldMap'
import {environment} from './worldNature'
import {personName} from './worldPopulation'
import {neighbors} from './worldRegions'
import {localTravelers,resident,type LocalPerson} from './worldSociety'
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
  const adults=new Set(people.filter(a=>a.age>=rules.population.adult&&!a.sick).map(a=>a.key))
  for(const [i,bond] of s.bonds.entries()){
    const j=(i+1)%neighbors.length,[a,,,,pa]=rows[i],[c,,,,pc]=rows[j]
    if(bond<(marry?60:8)||!adults.has(a)||!adults.has(c)||s.homes[i]!==s.homes[j])continue
    if(marry&&(pa===c||pc===a||pa>=0&&pa===pc||b.bonds.some(p=>p.includes(a)||p.includes(c))))continue
    return [a,c]
  }
  return []
}
const roles:Partial<Record<Kind,string[]>>={
  rescue:['医生','草药师','护林员','救援员','警察'],care:['医生','草药师'],repair:['木匠','铁匠','矿工','工人'],
  fire:['护林员','救援员','环保员'],birds:['护林员','科研员'],research:['科研员','研究员','测绘员','摄影师'],dispute:['调解员','律师','商人','教师'],
  build:['木匠','铁匠','工人'],shortage:['商人','船长','采购员'],flood:['摆渡人','护林员','水利员'],drought:['农户','牧场主','农艺师','水利员']
}
function response(e:Incident,a:LocalPerson){
  if(e.people.includes(a.key))return e.kind==='opening'?'开门迎客':e.kind==='wedding'?'参加婚礼':'赴约'
  if(!roles[e.kind]?.includes(a.role))return ''
  return e.kind==='shortage'?'调配货源':e.kind==='care'||e.kind==='rescue'?'救护居民':
    e.kind==='repair'||e.kind==='build'?'现场施工':e.kind==='dispute'?'协调摊位':'调查现场'
}
function approach(w:World,a:LocalPerson,target:number){
  const map=civilization(w.seed)
  const ranger=a.role==='护林员'||a.role==='科研员'
  const route=path(w.seed,a.p,target,[],p=>p===a.p||!blocked(w.events,p)&&
    map.layout.land.get(p)?.street!==false&&(openLand(w.seed,p)||ranger&&wilderness(environment(w.seed,xOf(p),yOf(p)))===1))
  return route.length<=120?route:[]
}
export function dispatch(w:World,e:Incident){
  if(e.town<0||!roles[e.kind]&&!e.people.length)return
  const map=civilization(w.seed),town=map.towns[e.town]
  const incident=e.kind==='repair'?w.events!.active.find(a=>a.id===e.cause):undefined
  let target=e.p
  if(incident?.kind==='closure'){
    const road=w.events!.routes[incident.link]??map.links[incident.link].route
    target=road[road.indexOf(incident.p)+(map.links[incident.link].a===e.town?-1:1)]??town.p
  }
  const close=nearTown(map,target)===e.town
  const candidates=locals(w,e.town).filter(a=>(close||roles[e.kind]?.includes(a.role))&&!a.sick&&a.age>=rules.population.adult&&
    !w.society.civic?.lines.some(l=>l.riders.includes(a.key))&&!dutyAt(w.events,a.key,w.time)&&distance(a.p,target)<110)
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
  for(const {a,score} of ranked.slice(0,7)){
    if(score<.69||e.crew.length>=3)break
    const task=response(e,a)||(e.kind==='rescue'?'协助救援':e.kind==='fire'||e.kind==='flood'?'请求支援':'旁观')
    const route=approach(w,a,task==='请求支援'?town.p:target)
    if(!route.length||w.time+route.length*stepTime>=e.end)continue
    e.crew.push({key:a.key,role:a.role,task,start:w.time,route,returnAt:e.end,back:route.slice().reverse()})
  }
}
export function arrived(w:World,e:Incident){
  const rows=w.society.registry!.rows
  return e.crew.filter(d=>w.time>=d.start+(d.route.length-1)*stepTime&&
    rows.some(r=>r[0]===d.key&&r[5]>=0&&r[5]<=w.society.day&&r[3]===e.town))
}
export function disband(w:World,e:Incident){
  const b=w.events!
  if(!e.crew.length)return
  const normal=locals({...w,events:{...b,active:[],returns:[]}},e.town)
  for(const d of e.crew){
    const pos=dutyAt(b,d.key,w.time-1)
    if(!pos)continue
    const person=normal.find(a=>a.key===d.key)
    const back=person&&approach(w,{...person,p:pos.p},person.p)
    const route=back?.length?back:d.route.slice(0,d.route.indexOf(pos.p)+1).reverse()
    if(route.length>1)b.returns.push({...d,route:[pos.p],returnAt:w.time,back:route})
  }
  b.returns=b.returns.filter(d=>d.returnAt+(d.back.length-1)*stepTime>w.time).slice(-24)
  e.crew=[]
}
export function rememberCrew(w:World,e:Incident){
  const book=w.events!,helpers=arrived(w,e).filter(d=>d.task!=='旁观')
  for(const d of helpers){
    book.service[d.key]=(book.service[d.key]??0)+1
    if(!e.people.includes(d.key))e.people.push(d.key)
  }
  const keys=Object.keys(book.service)
  for(const key of keys.slice(0,-96))delete book.service[Number(key)]
  const aid=helpers.filter(d=>roles[e.kind]?.includes(d.role)||d.task==='协助救援')
  return aid.length+e.help
}
export function participants(e:Pick<Incident,'kind'|'people'>){
  return (e.people.length?e.people.slice(0,3).map(personName).join('、')+' · ':'')+catalog[e.kind].name
}
