import type {Society} from './worldSociety'
import {openLand,type Network} from './worldCivilization'
import {connected,distance,passable,regionOf,terrain,xOf,yOf,wet,path,cols,rows} from './worldMap'
import {environment} from './worldNature'
import {adjust,contract,districtTitles,firm,office,outpostLots,type Civic,person,record,registerWorker,title,transfer,fits} from './worldLedger'
import {produceDay} from './worldProduction'
import {financeDay,financeMonth} from './worldFinance'
import {governance} from './worldLaw'
import {buildable,develop,offsets} from './worldTown'
import {dayLength,type Weather} from './worldCalendar'
import {basinDay} from './worldBiosphere'
import {householdDay,localFestival,culture} from './worldCommunity'
import type {EventBook} from './worldEventData'

function identities(s:Society,map:Network){
  const b=s.civic!,alive=new Set<number>()
  for(const [key,,,,parent,until] of s.registry!.rows){
    if(until<0)continue
    alive.add(key)
    if(!(key in b.workers)){
      registerWorker(b,key,map.seed)
      const child=b.workers[key],mentor=b.workers[parent]
      if(mentor)child[8]=Math.round((child[8]+mentor[8])/2)
    }
  }
  for(const id of Object.keys(b.workers)){
    const key=Number(id)
    if(alive.has(key))continue
    const heir=s.registry!.rows.find(a=>a[4]===key&&a[5]>=0)
    const home=s.registry!.memorials.find(m=>m[0]===key)?.[3]??0
    const next=heir?person(heir[0]):office(home),old=person(key)
    if(b.cash[old])transfer(b,old,next,b.cash[old],'继承')
    for(const t of Object.values(b.titles)){
      if(t.owner===old)t.owner=next
      if(t.user===old)t.user=next
      if(t.manager===old)t.manager=next
      if(t.tenant===old)t.tenant=''
    }
    for(const c of b.contracts){
      if(c.a===old)c.a=next
      if(c.b===old)c.b=next
    }
    for(const c of b.cases)if(c.claimant===old)c.claimant=next
    delete b.knowledge.locals[key];delete b.workers[key];delete b.cash[old]
    if(b.lives)delete b.lives[key]
  }
}
function buildings(map:Network,s:Society,i:number){
  const b=s.civic!,r=b.regions[i],c=s.counts[i],plan=map.layout.districts[i]
  r.budget=Math.floor(b.cash[office(i)]*.15)
  const adverse=Number((r.food?.pressure??0)>=15)+Number(c.event==='洪水'||c.event==='干旱')+Number(r.demand>3)+Number(r.outages>=2)
  r.stress=Math.max(0,Math.min(24,r.stress+(adverse?adverse:-1)))
  const n=c.city!.levels.length
  const limit=c.people?Math.max(0,n-8):n
  if(!c.people||r.stress>7&&r.vacant<=limit){
    r.vacant=Math.min(limit,r.vacant+Math.max(1,Math.floor(n/8)))
    r.green=Math.min(100,r.green+3)
    return
  }
  const temp=s.registry!.rows.find(([,born,,home,,ill])=>home===i&&ill>=0&&ill<=s.day&&s.day-born>=6575&&s.day-born<23741)
  if(!temp&&!r.companies[1].staff||r.budget<4||c.event==='洪水')return
  const materials=r.vacant>limit&&!r.stock.工具?{木材:-3}:{木材:-1,工具:-1}
  if(!fits(s,i,materials))return
  if(r.vacant){
    r.vacant--;r.green=Math.max(0,r.green-6)
    record(b,i,'重新启用'+plan.parcels[n-r.vacant-1].kind)
  }else{
    const site=c.city!.site,progress=c.city!.progress
    const done=develop(plan,c,s.day)
    if(!done&&site===c.city!.site&&progress===c.city!.progress)return
    if(done){
      record(b,i,done)
      if(c.city!.levels.length>n)districtTitles(b,map,i,n)
    }
  }
  adjust(s,i,materials)
  transfer(b,office(i),r.companies[1].staff?firm(i,1):person(temp![0]),4,'工程')
  r.works++
}
function proprietor(s:Society,i:number){
  const b=s.civic!,shop=b.regions[i].companies[2],key='t'+i+'_4'
  const rights=b.titles[key]
  if(!rights)return
  const owner=person(shop.owner),worker=b.workers[shop.owner]
  const active=worker?.[0]===2&&!shop.closed&&shop.staff>0
  if(active&&rights.tenant===owner)return
  const old=b.contracts.find(c=>c.kind==='租赁'&&c.asset===key&&c.state==='有效')
  if(old)old.state='履行'
  rights.tenant='';rights.user=rights.manager=rights.owner
  if(!active||b.cash[owner]<3)return
  const lease=contract(b,{a:owner,b:office(i),sum:3,due:b.day+360,town:i,kind:'租赁',rate:0,asset:key})
  if(!lease)return
  transfer(b,owner,office(i),3,'租金')
  rights.user=rights.tenant=rights.manager=owner
  record(b,i,'杂货铺签订新租约')
}
function civilWorks(map:Network,s:Society,i:number){
  const b=s.civic!,r=b.regions[i],t=map.towns[i],c=s.counts[i]
  if(c.people<t.capacity*.65||r.stress||r.budget<30||!r.companies[1].staff)return
  const index=map.links.findIndex((l,j)=>!l.sea&&(l.a===i||l.b===i)&&!b.roads.includes(j))
  if(index<0||!adjust(s,i,{木材:-4,钢材:-2,工具:-2}))return
  transfer(b,office(i),firm(i,1),24,'工程')
  b.roads.push(index)
  if(map.links[index].route.some(p=>wet(terrain(map.seed,p))))b.bridges.push(index)
  record(b,i,b.bridges.includes(index)?'架桥并铺设干道':'新干道通车')
}
function yard(map:Network,p:number,road:number[]){
  if(p<4*cols||p>=cols*rows||xOf(p)<2||xOf(p)>=cols-2)return false
  return [0,...offsets].every(d=>{
    const q=p+d
    return buildable(q)&&!road.includes(q)&&!map.layout.land.has(q)&&!map.layout.districts.some(z=>z.arable.has(q))&&
      connected(p,q)&&passable(terrain(map.seed,q),[])&&!wet(terrain(map.seed,q))&&openLand(map.seed,q)
  })
}
function expandOutpost(map:Network,s:Society,site:Civic['settlements'][number]){
  const {p,town:i,spur}=site,plots=site.yards??[p]
  if(plots.length>=4)return
  for(const dx of [-4,4,-8,8]){
    const q=p+dx
    if(plots.includes(q)||!yard(map,q,spur)||distance(p,q)!==Math.abs(dx))continue
    const way=Array.from({length:Math.abs(dx)},(_,j)=>p+(j+1)*Math.sign(dx))
    if(!way.every(n=>passable(terrain(map.seed,n),[])&&openLand(map.seed,n)&&connected(n,n-Math.sign(dx))&&!map.layout.land.has(n)))continue
    if(!adjust(s,i,{木材:-4,工具:-1}))return
    site.yards=[...plots,q];site.homes=site.yards.length
    const lot=outpostLots(site)[site.homes-1]
    s.civic!.titles[lot.id]=title(office(i))
    record(s.civic!,i,'驿路新村增建'+lot.kind)
    break
  }
}
function settle(map:Network,s:Society,i:number,year:number){
  const b=s.civic!,c=s.counts[i],r=b.regions[i]
  const surveyed=r.tech>=4&&!!r.industry?.surveys
  if(c.people<map.towns[i].capacity*(surveyed?.75:.85)||c.stores<65||r.stress||b.settlements.some(v=>v.town===i))return
  const road=b.roads.map(j=>map.links[j]).find(l=>l.a===i||l.b===i)
  const branch=road?.route.slice().sort((a,d)=>{
    if(!surveyed)return 0
    const sites=r.industry!.sites
    return Math.min(...sites.map(p=>distance(p,a)))-Math.min(...sites.map(p=>distance(p,d)))
  }).find(q=>{
    if(terrain(map.seed,q)!=='grass'||!openLand(map.seed,q)||map.towns.some(t=>distance(q,t.p)<26))return false
    const cell=environment(map.seed,xOf(q),yOf(q))
    return cell.groundwater>(surveyed?.3:.35)&&cell.height<8&&!b.settlements.some(v=>distance(q,v.p)<20)
  })
  if(branch===undefined||b.cash[office(i)]<30)return
  const plot=[-6*cols,7,-7,6*cols].map(d=>branch+d).find(p=>distance(p,branch)<=7&&yard(map,p,[]))
  if(plot===undefined)return
  const spur=path(map.seed,branch,plot,[],p=>!offsets.includes(p-plot)&&distance(branch,p)<=10&&openLand(map.seed,p)&&map.layout.land.get(p)?.street!==false)
  if(!spur.length||spur.length>18||!adjust(s,i,{粮食:-12,木材:-8,工具:-2}))return
  const p=plot
  transfer(b,office(i),firm(i,1),30,'工程')
  b.titles['out'+i]=title(office(i),firm(i,0))
  b.settlements.push({town:i,p,year,homes:1,empty:0,spur,yards:[p]})
  record(b,i,'沿交通线建立新聚落')
}
function annual(map:Network,s:Society,year:number,events?:EventBook){
  const b=s.civic!
  for(const [i,r] of b.regions.entries()){
    const area=regionOf(map.towns[i].p)
    const growth=Math.max(0,20+Math.floor(r.green/2)-Math.floor(r.pollution/4))
    r.trees=Math.min(1800,r.trees+growth)
    if(events)events.habitat[area]=Math.max(0,events.habitat[area]-Math.floor(growth/5))
    civilWorks(map,s,i)
    settle(map,s,i,year)
  }
  for(const a of b.settlements){
    if(!s.counts[a.town].people||b.regions[a.town].stress>8)a.empty++
    else if(a.empty)a.empty--
    else if(a.homes<4&&year>a.year)expandOutpost(map,s,a)
  }
  b.years.push([year,s.counts.reduce((n,c)=>n+c.people,0),s.traded,b.turnover,b.resolved])
  if(b.years.length>100)b.years.shift()
}
export function civilDay(map:Network,s:Society,events?:EventBook,weather?:Weather){
  const b=s.civic!,date=new Date(s.day*dayLength),monthly=date.getUTCDate()===1
  b.day=s.day
  identities(s,map)
  const season=Math.floor(((date.getUTCMonth()+10)%12)/3)
  basinDay(map,s,season,events,weather)
  financeDay(s)
  for(let j=0;j<s.counts.length;j++){
    const i=(s.day+j)%s.counts.length
    produceDay(map,s,i,season,monthly)
    governance(map,s,i)
    if(monthly){
      financeMonth(map,s,i)
      buildings(map,s,i)
      s.counts[i].vacant=s.civic!.regions[i].vacant
    }
    proprietor(s,i)
    const holiday=localFestival(map,i,s.day)
    if(holiday&&s.counts[i].people)record(b,i,holiday+' · '+culture(map,i).tale)
  }
  householdDay(map,s,season)
  if(monthly&&!date.getUTCMonth())annual(map,s,date.getUTCFullYear(),events)
}
