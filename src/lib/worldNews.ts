import type {World} from './companionWorld'
import {civilization,nearTown} from './worldCivilization'
import {catalog,medium,closures,eventPoint,eventRegion,hourMs,phases,regionNames,risky,type Heard,type Incident,type Report} from './worldEventData'
import {distance,xOf,yOf} from './worldMap'
import {neighbors} from './worldRegions'
import {resident} from './worldSociety'
import {flight} from './worldSurvey'
import {service} from './worldTown'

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
export function relay(w:World){
  const b=w.events!,map=civilization(w.seed)
  b.reports=b.reports.filter(r=>r.at>w.time-72*hourMs)
  if(!b.reports.length)return
  for(let i=0;i<neighbors.length;i++){
    const origin=w.society.homes[i]
    const a=resident(w,i)
    if(!a.alive||a.sick||a.inside!==undefined||distance(a.p,a.home)<15)continue
    const ids=w.society.civic?.knowledge.locals[a.key]
    const r=b.reports.find(n=>n.town===origin&&n.at<=w.time-hourMs&&n.via!==6&&ids?.includes(n.id)&&b.active.some(e=>e.id===n.id))
    if(!r)continue
    const to=nearTown(map,a.p)
    const e=b.active.find(e=>e.id===r.id)
    if(to>=0&&to!==origin&&e)notify(w,e,{...r,source:origin,town:to,via:6,trust:Math.max(35,r.trust-12),at:w.time+900000})
  }
}
function hear(w:World,r:Report){
  const b=w.events!,old=b.heard.find(h=>h.id===r.id)
  if(old&&(old.phase>r.phase||old.phase===r.phase&&old.trust>=r.trust))return false
  const e=b.active.find(e=>e.id===r.id)??b.history.find(e=>e.id===r.id)
  if(!e)return false
  if(old)b.heard.splice(b.heard.indexOf(old),1)
  b.heard.unshift({...r,at:w.time,p:e.p,kind:e.kind,detail:r.phase===e.phase?e.detail:''})
  b.heard.length=Math.min(24,b.heard.length)
  return true
}
function conversation(w:World,p:number,town:number){
  const b=w.events!
  const shared=new Set<number>()
  let changed=false
  for(let i=0;i<neighbors.length;i++){
    const a=resident(w,i)
    if(!a.alive||a.inside!==undefined||distance(a.p,p)>3)continue
    if(town===a.town){
      for(const id of w.society.civic?.knowledge.locals[a.key]??[])shared.add(id)
      continue
    }
    const departure=new Date(w.time).setHours(6,0,0,0)
    const message=b.reports.find(r=>w.society.civic?.knowledge.locals[a.key]?.includes(r.id)&&r.town===a.town&&r.at<departure&&r.at>w.time-48*hourMs&&
      r.via!==6&&!b.heard.some(h=>h.id===r.id&&h.phase>=r.phase))
    if(message)changed=hear(w,{...message,via:6,town,source:a.town,trust:Math.max(35,message.trust-12)})||changed
  }
  return {shared,changed}
}
export function listen(w:World,p:number){
  const b=w.events!
  if(w.job.act==='sleep'||!b.active.length&&!b.reports.length)return false
  const map=civilization(w.seed),air=flight(w),town=air?-1:nearTown(map,p)
  const here=air??{x:xOf(p),y:yOf(p)}
  const indoors=w.job.stay&&w.time>=w.job.start+(w.job.route.length-1)*(w.job.pace??390)
  let changed=false
  if(!indoors)for(const e of b.active){
    const point=eventPoint(e.p),reach=e.kind==='sky'?45:risky(e.kind)?15:6
    if(Math.hypot(point.x-here.x,point.y-here.y)>reach)continue
    changed=hear(w,{id:e.id,source:e.town,town,via:0,at:w.time,trust:100,phase:e.phase})||changed
  }
  if(air||!b.reports.length)return changed
  const talk=indoors?undefined:conversation(w,p,town)
  changed=!!talk?.changed||changed
  if(town<0)return changed
  const plaza=distance(map.towns[town].p,p)<7||distance(map.towns[town].market,p)<5
  for(const r of b.reports){
    if(r.town!==town||r.at>w.time||r.at<w.time-72*hourMs)continue
    if((r.via===1||r.via===6)&&!talk?.shared.has(r.id))continue
    if((r.via===2||r.via===5)&&(!plaza||indoors))continue
    if(r.via===3&&!w.society.civic?.regions[town].upkeep?.signal)continue
    if(r.via===3&&r.tv&&(!indoors||!(w.job.stay?.id.startsWith('t')||w.job.stay?.id==='home'&&w.built.includes('house'))))continue
    if(r.via===4&&distance(w.home,p)>2)continue
    changed=hear(w,r)||changed
  }
  return changed
}
