import {arrivalTime} from './worldJourney'
import type {World} from './companionWorld'
import {civilization,nearTown} from './worldCivilization'
import {catalog,medium,closures,eventPoint,eventRegion,hourMs,phases,regionNames,risky,type Heard,type Incident,type Report} from './worldEventData'
import {distance,xOf,yOf} from './worldMap'
import {neighbors} from './worldRegions'
import {resident} from './worldSociety'
import {flight} from './worldSurvey'
import {service} from './worldTown'
import {informed} from './worldKnowledge'
import {passengers} from './worldTransit'

export function reportText(h:Heard){
  return medium(h)+' · '+regionNames[eventRegion(h.p)]+' · '+catalog[h.kind].name+'（'+phases[h.phase]+'）'+(h.detail?'，'+h.detail:'')
}
function notify(w:World,e:Incident,r:Report){
  const b=w.events!
  if(b.reports.some(a=>a.id===e.id&&a.phase===r.phase&&a.town===r.town&&a.via===r.via&&a.tv===r.tv))return
  b.reports.push(r)
  if(b.reports.length>120)b.reports.shift()
}
export function spread(w:World,e:Incident){
  const map=civilization(w.seed),town=e.town,b=w.events!
  const scope=catalog[e.kind].scope
  if(town<0||!w.society.counts[town].people||scope==='home'||scope==='self')return
  const news={id:e.id,town,source:town,phase:e.phase}
  notify(w,e,{...news,via:1,trust:78,at:w.time+900000})
  notify(w,e,{...news,via:2,trust:96,at:w.time+hourMs})
  const grid=w.society.civic?.regions[town].upkeep
  if(grid?.signal){
    if(risky(e.kind)||e.kind==='rescue')notify(w,e,{...news,via:3,trust:95,at:w.time+300000})
    if(w.society.civic!.regions[town].tech>0)notify(w,e,{...news,via:3,tv:true,trust:90,at:w.time+2*hourMs})
  }
  const postal=service(map.layout.districts[town],w.society.counts[town],'邮局')
  for(const [i,l] of map.links.entries()){
    if(l.a!==town&&l.b!==town)continue
    const to=l.a===town?l.b:l.a
    if(!w.society.counts[to].people||closures(b).some(c=>c.link===i))continue
    const mail=(via:number,trust:number,hours:number)=>{
      const r={...news,town:to,via,trust,at:w.time+hours*hourMs}
      const civic=w.society.civic
      if(!civic)return
      civic.post.push([town,to,r])
      if(civic.post.length>48)civic.post.shift()
    }
    if(postal&&w.society.homes.some((t,j)=>t===town&&w.friends[j]>=5))
      mail(4,89,1)
    if(risky(e.kind)||['research','feast','opening','rescue'].includes(e.kind))
      mail(5,86,6)
  }
}
export function relay(w:World,people:ReturnType<typeof resident>[]){
  const b=w.events!,map=civilization(w.seed)
  b.reports=b.reports.filter(r=>r.at>w.time-72*hourMs)
  if(!b.reports.length)return
  for(const a of people){
    if(!a.alive||a.sick||a.inside!==undefined||aboard(w,a.key))continue
    const to=nearTown(map,a.p)
    if(to<0)continue
    const r=b.reports.find(n=>n.town!==to&&n.at<=w.time-hourMs&&n.via!==6&&informed(w,a.key,n)&&
      !b.reports.some(d=>d.town===to&&d.id===n.id&&d.phase>=n.phase&&d.at<=w.time))
    if(!r)continue
    const e=b.active.find(e=>e.id===r.id)
    if(e)notify(w,e,{id:r.id,phase:r.phase,source:r.town,town:to,via:6,listeners:[a.key],
      trust:Math.max(35,r.trust-12),at:w.time+900000})
  }
}
function aboard(w:World,key:number){
  return w.society.civic?.lines.some(l=>l.depart<=w.time&&passengers(l).includes(key))
}
function hear(w:World,r:Report){
  const b=w.events!,old=b.heard.find(h=>h.id===r.id)
  if(old&&(old.phase>r.phase||old.phase===r.phase&&old.trust>=r.trust))return false
  const e=b.active.find(e=>e.id===r.id)??b.history.find(e=>e.id===r.id)
  if(!e)return false
  if(old)b.heard.splice(b.heard.indexOf(old),1)
  b.heard.unshift({...r,listeners:undefined,at:w.time,p:e.p,kind:e.kind,detail:r.phase===e.phase?e.detail:''})
  b.heard.length=Math.min(24,b.heard.length)
  return true
}
function conversation(w:World,p:number,town:number){
  const b=w.events!
  let changed=false
  for(let i=0;i<neighbors.length;i++){
    const a=resident(w,i)
    if(!a.alive||a.inside!==undefined||distance(a.p,p)>3||aboard(w,a.key))continue
    const message=b.reports.find(r=>r.at>w.time-48*hourMs&&informed(w,a.key,r)&&
      !b.heard.some(h=>h.id===r.id&&h.phase>=r.phase))
    if(message)changed=hear(w,{...message,tv:undefined,via:town===message.town?1:6,town,
      trust:Math.max(35,message.trust-12)})||changed
  }
  return changed
}
export function listen(w:World,p:number){
  const b=w.events!
  if(w.job.act==='sleep'||!b.active.length&&!b.reports.length)return false
  const map=civilization(w.seed),air=flight(w),town=air?-1:nearTown(map,p)
  const here=air??{x:xOf(p),y:yOf(p)}
  const indoors=w.job.stay&&w.time>=arrivalTime(w.job)
  let changed=false
  if(!indoors)for(const e of b.active){
    const point=eventPoint(e.p),reach=e.kind==='sky'?45:risky(e.kind)?15:6
    if(Math.hypot(point.x-here.x,point.y-here.y)>reach)continue
    changed=hear(w,{id:e.id,source:e.town,town,via:0,at:w.time,trust:100,phase:e.phase})||changed
  }
  if(air||!b.reports.length)return changed
  const riding=w.job.ride&&w.society.civic?.lines.some(l=>l.id===w.job.ride&&l.depart<=w.time)
  if(!indoors&&!riding)changed=conversation(w,p,town)||changed
  if(town<0)return changed
  const plaza=distance(map.towns[town].p,p)<7||distance(map.towns[town].market,p)<5
  for(const r of b.reports){
    if(r.town!==town||r.at>w.time||r.at<w.time-72*hourMs)continue
    if(riding&&r.via!==3)continue
    if(r.via===1||r.via===6)continue
    if((r.via===2||r.via===5)&&(!plaza||indoors))continue
    if(r.via===3&&!w.society.civic?.regions[town].upkeep?.signal)continue
    if(r.via===3&&r.tv&&(!indoors||!(w.job.stay?.id.startsWith('t')||w.job.stay?.id==='home'&&w.built.includes('house'))))continue
    if(r.via===4&&distance(w.home,p)>2)continue
    changed=hear(w,r)||changed
  }
  return changed
}
