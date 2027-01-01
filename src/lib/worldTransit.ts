import type {World} from './companionWorld'
import type {Network} from './worldCivilization'
import type {Society} from './worldSociety'
import {calendar,oceanClock} from './worldCalendar'
import {blocked,closures,dutyAt,hourMs} from './worldEventData'
import {changeResearch} from './worldTechnology'
import {rules} from './worldClimate'
import {distance,noise,tile,xOf,yOf} from './worldMap'
import {file} from './worldLaw'
import {companyKind,facility,service} from './worldTown'
import {routeIndex,routeProfile,walkDuration,walkingSpeed} from './worldTravel'
import {industry,staffed} from './worldTrades'
import {recordEconTradeDelivery,resourceUnits,yuanPerMicroCoin} from './worldEconomy'
import {abandon,account,adjust,availableFood,capacity,contract,firm,fits,foodReserve,office,person,provisions,record,resettleTown,stock,transfer,type Good,type Run} from './worldLedger'

export const modes=[
  {name:'班车',hours:[6,14],speed:42,seats:8,capacity:12,cost:2},
  {name:'渡轮',hours:[7,17],speed:26,seats:16,capacity:25,cost:4},
  {name:'列车',hours:[7,13,19],speed:96,seats:30,capacity:40,cost:3},
  {name:'飞艇',hours:[10],speed:115,seats:5,capacity:6,cost:8}
]
type Frame=Pick<World,'society'|'time'|'events'|'weather'|'clock'|'stamp'>&Partial<Pick<World,'abyss'|'civ'|'tectonics'>>
type Locations=(at:number)=>Pick<Map<number,number>,'get'>
type Departure=Frame&{map:Network;locate?:Locations}
export const passengers=(line:Run)=>line.guests?.length?line.riders.concat(line.guests):line.riders
export const visiting=(s:Society,key:number)=>s.civic?.visitors?.[key]
export function lineMode(map:Network,s:Society,index:number,civ?:import('./worldCivData').CivState){
  const l=map.links[index]
  const both=(site:string)=>[l.a,l.b].every(i=>service(map.layout.districts[i],s.counts[i],site))
  if(distance(map.towns[l.a].p,map.towns[l.b].p)>90&&both('科研站')&&both('车站'))return 3
  if(l.sea)return 1
  // Strict physical railway gate: ONLY built, intact (hp > 20) railways operate as rail mode (no road+station bypass).
  if(civ?.railways?.some(rl=>rl.link===index&&rl.builtPct>=100&&rl.hp>20))return 2
  return 0
}
export function railGaugeOf(w:Pick<Frame,'abyss'|'civ'>,link:number):'steam'|'electric'|'maglev'{
  const built=w.civ?.railways?.find(rl=>rl.link===link&&rl.builtPct>=100&&rl.hp>20)
  if(built)return built.gauge
  const l=w.abyss?.towns
  const maxEra=l?Math.max(...l.map(t=>t.techEra)):0
  return maxEra>=5?'maglev':maxEra>=4?'electric':'steam'
}
function halted(w:Frame,map:Network,line:Run){
  const {sky,hour}=calendar(w)
  if(line.foot&&(hour<6||hour>=18))return true
  if(line.mode===3)return [3,4,5].includes(sky)
  if(line.mode===1&&sky===5)return true
  // Broken railway track (hp <= 20) immediately halts in-flight trains mid-route until repaired or withdrawn.
  if(line.mode===2&&!line.foot){
    const rl=w.civ?.railways?.find(x=>x.link===line.link)
    if(!rl||rl.builtPct<100||rl.hp<=20)return true
    if(rl.gauge!=='steam'&&w.society.civic?.regions[line.from]?.upkeep?.blackout)return true
  }
  if(closures(w.events).some(e=>roadAhead(map,line,e.p,line.elapsed)))return true
  if(w.tectonics?.mods.length){
    for(const mod of w.tectonics.mods){
      if((mod[1]==='lava'||mod[1]==='volcano'||mod[1]==='lake')&&roadAhead(map,line,mod[0],line.elapsed))return true
    }
  }
  return false
}
function roadAhead(map:Network,line:Run,p:number,elapsed:number){
  const edge=map.links[line.link],road=line.track??edge.route,j=road.indexOf(p)
  if(j<0||line.mode===3)return false
  const at=progress(map,line,elapsed/line.duration),index=edge.a===line.from?j:road.length-1-j
  return line.withdrawing?index<=at:index>=at
}
export function stopAtClosure(w:Frame,map:Network,p:number){
  for(const l of w.society.civic?.lines??[]){
    if(l.held||l.depart>w.time||l.boarding)continue
    const elapsed=Math.round(runFraction(w.time,l)*l.duration)
    if((l.withdrawing?!elapsed:elapsed>=l.duration)||!roadAhead(map,l,p,elapsed))continue
    if(l.withdrawing)l.delay+=2*(l.elapsed-elapsed)
    l.elapsed=elapsed;l.held=true
  }
}
function progress(map:Network,line:Run,fraction:number){
  const l=map.links[line.link],route=line.track??l.route,last=route.length-1
  if(!line.metres||line.mode===3)return fraction*last
  const {lengths,metres}=routeProfile(map,route)
  return l.a===line.from?routeIndex(lengths,metres*fraction):last-routeIndex(lengths,metres*(1-fraction))
}
function followDetour(w:Frame,map:Network,line:Run){
  const link=map.links[line.link],route=w.events?.routes[line.link]
  if(!route||line.mode===3||!line.metres||route===line.track)return
  const old=line.track??link.route,forward=(line.from===link.a)!==!!line.withdrawing
  const at=progress(map,line,line.elapsed/line.duration)
  const reached=Math.ceil(line.withdrawing?old.length-1-at:at)
  for(let i=0;i<=reached;i++){
    if(old[forward?i:old.length-i-1]!==route[forward?i:route.length-i-1])return
  }
  const next=routeProfile(map,route).metres
  const duration=Math.ceil(line.duration*next/line.metres)
  if(line.withdrawing){
    const change=duration-line.duration
    line.elapsed+=change
    line.delay=Math.max(0,line.delay-change)
  }
  line.duration=Math.max(line.elapsed,duration)
  line.track=route
  line.metres=next
}
export function position(w:Frame,map:Network,line:Run,behind=0){
  const u=runFraction(w.time,line)
  const l=map.links[line.link],route=line.track??l.route
  const last=route.length-1,forward=l.a===line.from
  const travelled=Math.min(last,Math.max(0,progress(map,line,u)+(line.withdrawing?behind:-behind)))
  const n=forward?travelled:last-travelled
  if(line.mode===3){
    const a=map.towns[line.from].p,b=map.towns[line.to].p
    const p=tile(Math.round(xOf(a)*(1-u)+xOf(b)*u),Math.round(yOf(a)*(1-u)+yOf(b)*u))
    return {p,q:p,fraction:0,dx:xOf(b)-xOf(a),dy:0,progress:travelled}
  }
  const j=Math.min(last-1,Math.floor(n)),sign=forward!==!!line.withdrawing?1:-1
  const dx=sign*(xOf(route[j+1])-xOf(route[j])),dy=sign*(yOf(route[j+1])-yOf(route[j]))
  return {p:route[Math.floor(n)],q:route[Math.ceil(n)],fraction:n-Math.floor(n),dx,dy,progress:travelled}
}
export function runFraction(time:number,line:Run){
  const dt=line.held?0:Math.min(hourMs,Math.max(0,time-line.depart-line.elapsed-line.delay))
  return line.withdrawing?Math.max(0,(line.elapsed-dt)/line.duration):Math.min(1,(line.elapsed+dt)/line.duration)
}
function repairSupply(s:Society,from:number,to:number){
  const r=s.civic!.regions[to],g=r.upkeep
  if(stock(s,to,'工具')<2&&stock(s,from,'工具')>3)return '工具'
  if(r.wear<24&&(!g||Math.max(g.road,g.houses,g.fleet)<45))return
  return (['零件','工具','钢材'] as const).find(k=>stock(s,to,k)<2&&stock(s,from,k)>5)
}
function inbound(s:Society,i:number,k:Good){
  const b=s.civic!
  return b.lines.reduce((n,l)=>n+(l.to===i?l.cargo[k]??0:0),b.regions[i].depot[k]??0)
}
function grainOrder(s:Society,from:number,to:number){
  return availableFood(s,to)+inbound(s,to,'粮食')<Math.max(15,foodReserve(s,to))&&
    s.counts[from].stores>Math.max(35,foodReserve(s,from))&&!s.civic!.regions[from].food?.pressure
}
function consignment(s:Society,line:Run,urgent?:Good){
  const b=s.civic!,{from,to}=line
  const usedLoad=Object.values(line.cargo).reduce<number>((n,v)=>n+(v??0),0)+Object.values(line.bulk??{}).reduce<number>((n,v)=>n+(v??0),0)
  const limit=Math.max(0,line.capacity-usedLoad)
  if(limit<1)return false
  const goods:Good[]=['粮食','工具','零件','钢材','燃料','药材','木材','果蔬','肥料','种子','成品']
  const needed=repairSupply(s,from,to)
  if(needed&&!grainOrder(s,from,to))goods.unshift(needed)
  for(const good of goods){
    if(urgent&&urgent!==good)continue
    const reserved=inbound(s,to,good)
    const supply=stock(s,from,good),need=stock(s,to,good)+reserved
    const staple=good==='粮食',tool=good==='工具'
    const keep=staple?Math.max(35,foodReserve(s,from)):good==='燃料'?9:tool?3:5
    const target=staple?Math.max(35,foodReserve(s,to)):keep
    if(need>=target||staple&&b.regions[from].food?.pressure)continue
    const batch=good==='果蔬'?b.regions[from].batches?.find(a=>a[0]===good):undefined
    if(batch&&batch[2]+Math.ceil(line.duration/(8*hourMs))>=15)continue
    const a=firm(to,2),seller=firm(from,staple?0:1)
    const price=staple?Math.max(1,b.regions[from].price-Number(staffed(s,to,'采购员'))):3
    const sponsor=tool?firm(to,0):office(to)
    const budget=b.cash[a]+(tool||staple&&grainOrder(s,from,to)?b.cash[sponsor]:0)
    const qty=Math.min(limit,target-need,supply-keep,capacity(good)-need,batch?.[1]??limit,Math.floor(budget/price))
    if(qty<1)continue
    const sum=qty*price
    const order=contract(b,{town:to,kind:'运输',a,b:seller,sum,due:b.day+8,rate:0})
    if(!order)return
    if(b.cash[a]<sum)transfer(b,sponsor,a,sum-b.cash[a],tool?'农具采购':'赈济采购')
    transfer(b,a,'escrow',sum,'托管')
    if(batch)line.fresh=[batch[2],batch[3]]
    adjust(s,from,{[good]:-qty})
    line.contract=order.id;line.cargo[good]=qty
    return true
  }
}
function displaced(s:Society,i:number){
  return (s.civic!.regions[i].food?.pressure??0)>=rules.food.evacuate
}
function reachesStation(w:Departure,line:Run,key:number,p:number){
  const walk=w.map.layout.districts[line.from].paths.get(p)
  const row=w.society.registry!.rows.find(a=>a[0]===key)
  if(!walk||!row||row[5]<0)return false
  const age=Math.floor((w.society.day-row[1])/rules.population.yearDays)
  const speed=walkingSpeed(age,row[5]>w.society.day,w.society.civic?.attendance?.sky??calendar(w).sky)
  return walkDuration(w.map,walk.slice().reverse(),speed)<hourMs&&!closures(w.events).some(e=>walk.includes(e.p))
}
function reserve(w:Departure,line:Run,group:number[],payer:string){
  const cost=line.foot?0:modes[line.mode].cost,b=w.society.civic!
  const s=w.society
  if(s.moving&&group.includes(s.registry!.rows[s.moving.id][0]))return false
  const pending=line.boarding?.reduce((n,[,,fee,a])=>a===payer?n+fee:n,0)??0
  if(b.cash[payer]<pending+cost*group.length||group.some(k=>dutyAt(w.events,k,w.time)))return false
  const origins=group.map(k=>w.locate?w.locate(w.time).get(k):w.map.towns[line.from].p)
  if(!group.every((k,i)=>origins[i]!==undefined&&reachesStation(w,line,k,origins[i]!)))return false
  const tickets=line.boarding??=[]
  group.forEach((key,i)=>tickets.push([key,origins[i]!,cost,payer]))
  return true
}
function resettle(w:Departure,line:Run,space:number){
  const s=w.society,b=s.civic!,{from,to}=line
  const busy=new Set([...b.lines.flatMap(passengers),...Object.keys(b.visitors??{}).map(Number)])
  if(s.moving)busy.add(s.registry!.rows[s.moving.id][0])
  const rows=s.registry!.rows.filter(a=>a[3]===from&&a[5]>=0)
  const minor=(a:typeof rows[number])=>s.day-a[1]<rules.population.adult*rules.population.yearDays
  const ready=(a:typeof rows[number])=>!busy.has(a[0])&&!dutyAt(w.events,a[0],w.time)
  const adults=rows.filter(a=>!minor(a))
  const families=new Map(adults.map(a=>[a[0],[] as number[]]))
  const orphaned:number[]=[]
  for(const child of rows.filter(minor)){
    if(busy.has(child[0]))continue
    const kin=families.get(child[4])
    if(kin)kin.push(child[0])
    else orphaned.push(child[0])
  }
  const escorts=adults.filter(ready)
  if(!escorts.length)return
  for(const key of orphaned){
    const escort=escorts.reduce((a,d)=>families.get(a[0])!.length<=families.get(d[0])!.length?a:d)
    families.get(escort[0])!.push(key)
  }
  for(const row of escorts){
    const group=[row[0],...families.get(row[0])!]
    if(group.length>space-line.riders.length||group.some(k=>busy.has(k)||dutyAt(w.events,k,w.time)))continue
    const fare=line.foot?0:group.length*modes[line.mode].cost
    const funding=[person(row[0]),office(to),office(from)]
    if(!funding.some(a=>{
      const held=a===office(from)?modes[line.mode].cost:0
      return b.cash[a]>=fare+held&&reserve(w,line,group,a)
    }))continue
    line.riders.push(...group)
    if(line.riders.length>=4)break
  }
}
function unsafeDestination(w:Frame,to:number,relief:boolean){
  const target=w.abyss?.towns[to],s=w.society
  if(target?.underSiege||s.counts[to].event==='洪水')return true
  return relief?!!w.abyss?.groups.some(g=>g.id===target?.occupiedBy&&g.pop>=10):
    !!target?.fallen||displaced(s,to)||!s.counts[to].people
}
function unsafeMove(w:Frame,line:Run){
  return line.riders.length&&unsafeDestination(w,line.to,line.relocation==='relief')
}
function board(w:Departure,line:Run){
  const s=w.society,b=s.civic!,{from,to}=line,map=w.map
  const arriving=b.lines.reduce((n,l)=>n+(l.to===to?l.riders.length:0),0)
  const space=Math.min(line.seats,map.towns[to].capacity-s.counts[to].people-arriving)
  if(space<=0)return
  const move=b.regions[from].relocation
  if(line.foot&&move&&move.to===to&&move.until>=s.day){
    if(unsafeDestination(w,to,move.relief)||!s.counts[from].people)return
    const room=move.relief?Math.min(8,s.counts[from].people-12):availableFood(s,to)-foodReserve(s,to)-arriving
    if(room>0&&stock(s,move.relief?from:to,'水')){
      resettle(w,line,Math.min(space,move.left,room))
      if(line.riders.length)line.relocation=move.relief?'relief':'evacuate'
    }
    return
  }
  if(displaced(s,to)||!s.counts[to].people||w.abyss?.towns[to]?.fallen)return
  if(displaced(s,from)){
    const welcome=availableFood(s,to)-foodReserve(s,to)-arriving
    if(welcome<1||!stock(s,to,'水')||unsafeDestination(w,to,false))return
    return resettle(w,line,Math.min(space,welcome))
  }
  const pull=(i:number)=>s.counts[i].stores/35-b.regions[i].stress/4-b.regions[i].outages
  if(new Date(line.depart).getHours()>7||s.counts[from].people<14||pull(to)-pull(from)<1||s.day%7!==from%7||line.mode===3)return
  const hired=new Set(b.lines.flatMap(passengers))
  if(!map.layout.districts[from].homes.length||s.counts[to].event==='洪水'||!availableFood(s,to))return
  const parents=new Set(s.registry!.rows.filter(a=>a[3]===from&&s.day-a[1]<6575&&a[5]>=0).map(a=>a[4]))
  for(const [key,born,,town,,ill] of s.registry!.rows.slice(s.homes.length)){
    if(parents.has(key)||visiting(s,key))continue
    if(town!==from||ill<0||ill>s.day||s.day-born<6575||s.day-born>23740||hired.has(key))continue
    if(w.events?.active.some(a=>a.crew.some(d=>d.key===key))||noise(s.day,key)>.08)continue
    if(!reserve(w,line,[key],person(key)))continue
    line.riders.push(key)
    if(line.riders.length>=Math.min(2,space))break
  }
}
function overland(map:Network,from:number,home:number){
  const route=new Set([home])
  for(const town of route)for(const l of map.links){
    if(l.sea||l.a!==town&&l.b!==town)continue
    const next=l.a===town?l.b:l.a
    if(next===from)return town
    route.add(next)
  }
}
function returning(w:Departure,from:number,to:number,sea:boolean){
  const s=w.society,b=s.civic!,back:number[]=[]
  for(const [key,v] of Object.entries(b.visitors??{})){
    if(v.town!==from||!v.at||v.until>w.time||b.lines.some(l=>l.guests?.includes(+key)))continue
    const home=s.registry!.rows.find(r=>r[0]===+key)?.[3]
    if(home===undefined)continue
    if(home===to||!sea&&new Date(w.time).getHours()===5&&w.time-v.until>=24*hourMs&&overland(w.map,from,home)===to)back.push(+key)
  }
  return back
}
function guests(w:Departure,line:Run,back:number[]){
  const {map,society:s}=w,b=s.civic!,{from,to}=line
  for(const key of back){
    if(passengers(line).length===line.seats)return
    const payer=b.cash[person(key)]>=modes[line.mode].cost?person(key):office(to)
    if(reserve(w,line,[key],payer))(line.guests??=[]).push(key)
  }
  if(line.foot||displaced(s,from)||displaced(s,to)||passengers(line).length===line.seats||
    Object.keys(b.visitors??{}).length>=24||s.counts[to].event==='洪水'||!stock(s,to,'水')||
    availableFood(s,to)<=foodReserve(s,to)||availableFood(s,from)<=foodReserve(s,from))return
  const plan=map.layout.districts[to],rows=s.registry!.rows
  const shop=facility(plan,s.counts[to],companyKind(map.towns[to]))??facility(plan,s.counts[to],'杂货铺')
  for(const [key,born,,home,parent,ill] of rows){
    if(home!==from||ill<0||ill>s.day||s.day-born<6575||visiting(s,key)||b.arrivals[key]||
      b.cash[person(key)]<2*modes[line.mode].cost+b.regions[to].price||noise(s.day+key,from+17*to)>.16)continue
    if(b.attendance?.trails.includes(key)||line.riders.includes(key)||b.lines.some(l=>l.riders.includes(key)))continue
    const kin=rows.find(a=>a[3]===to&&a[5]>=0&&(a[0]===parent||a[4]===key))
    const host=kin?w.locate?.(w.time).get(kin[0]):[2,5].includes(b.workers[key][0])?shop:undefined
    if(host===undefined||!plan.paths.has(host)||!reserve(w,line,[key],person(key)))continue
    const visits=b.visitors??={}
    visits[key]={town:to,at:0,until:0,purpose:kin?'探亲':'出差',host}
    line.guests??=[]
    line.guests.push(key)
    return
  }
}
function schedule(w:Departure,link:number,from:number,mode:number,traffic:number){
  const s=w.society,b=s.civic!,map=w.map,edge=map.links[link],to=from===edge.a?edge.b:edge.a
  const type=modes[mode],depart=w.time+hourMs
  const track=w.events?.routes[link],profile=routeProfile(map,track??edge.route)
  const a=map.towns[from].p,d=map.towns[to].p
  const metres=mode===3?Math.round(Math.hypot(xOf(a)-xOf(d),yOf(a)-yOf(d))*rules.travel.ruralMetres):profile.metres
  const grid=b.regions[from].upkeep,p=map.towns[from].p
  const sea=oceanClock(depart,xOf(p),yOf(p))
  const damage=grid?grid.fleet+(mode===0?grid.road:0):0
  const drift=mode===1?1-.18*sea.current*Math.sign(xOf(map.towns[to].p)-xOf(p))+.25*Number(sea.tide<-.65):1
  const dispatch=grid?.signal&&staffed(s,from,'调度员')
  const sky=calendar(w).sky,weather=sky===3||sky===5?1.5:sky===4||sky===1?1.2:1
  const eraA=w.abyss?.towns[from]?.techEra??0
  const gauge=mode===2?railGaugeOf(w,link):undefined
  const trucks=w.civ?.towns[from]?.assetOps?.activeTrucks??w.civ?.towns[from]?.assets?.trucks??0
  const baseSpeed=mode===2?(gauge==='maglev'?210:gauge==='electric'?128:72):
    mode===0&&trucks>0?Math.min(85,type.speed+trucks*6):
    mode===1?type.speed*(eraA>=3?1.35:1):type.speed
  const speed=baseSpeed*(1+.03*Math.min(8,b.regions[from].tech))
  const time=metres*3600/speed*(b.bridges.includes(link)?.85:1)*drift*(1+damage/250)*weather
  const duration=Math.ceil(time)+(dispatch?0:traffic*300000)
  const line:Run={id:b.serial+1,link,from,to,mode,depart,duration,metres,track,elapsed:0,
    knowledge:w.abyss?.towns[from]?.fallen?undefined:[b.regions[from].tech,eraA],
    seats:type.seats,capacity:type.capacity,cargo:{},mail:[],riders:[],letters:0,delay:0,held:false}
  return {line,duration,onFoot:Math.ceil(profile.effort*3600/2.5*weather)}
}
function issue(w:Departure,link:number,from:number){
  const s=w.society,b=s.civic!,map=w.map,edge=map.links[link],to=from===edge.a?edge.b:edge.a
  const move=b.regions[from].relocation
  if(move&&move.until<s.day)delete b.regions[from].relocation
  const planned=!edge.sea&&move?.to===to&&move.until>=s.day
  const back=returning(w,from,to,edge.sea),emergency=displaced(s,from)||planned
  const stranded=!edge.sea&&back.some(key=>w.time-b.visitors![key].until>=24*hourMs)
  const foot=emergency&&!edge.sea||stranded
  let mode=foot?0:lineMode(map,s,link,w.civ)
  const depart=w.time+hourMs,hour=new Date(depart).getHours()
  // Strict 6-stage vehicle & driver conservation: each in-flight vehicle occupies 1 real vehicle and 1 real crew member.
  const tcFrom=w.civ?.towns[from]
  const transportCo=b.regions[from].companies[5]
  const commCo=b.regions[from].companies[2]
  const dedicatedDrivers=!transportCo.closed?transportCo.staff:0
  const commStaff=!commCo.closed?commCo.staff:0
  const inFlightTrains=b.lines.filter(l=>l.from===from&&l.mode===2&&!l.foot).length
  const inFlightRoadBulk=b.lines.filter(l=>l.from===from&&l.mode===0&&!l.foot&&l.bulk&&Object.keys(l.bulk).length>0).length
  const inFlightTotal=b.lines.filter(l=>l.from===from&&!l.foot).length
  if(mode===2){
    const healthyLocos=Math.max(0,(tcFrom?.assets?.locomotives??0)-(tcFrom?.assetOps?.brokenLocomotives??0))
    const railTrack=w.civ?.railways?.find(rl=>rl.link===link&&rl.builtPct>=100&&rl.hp>20)
    if(!railTrack||healthyLocos<=inFlightTrains||dedicatedDrivers<=inFlightTrains+inFlightRoadBulk){
      mode=0
    }
  }
  const type=modes[mode]
  if(!type.hours.includes(hour)||!stranded&&(!s.counts[from].people||!s.counts[to].people&&!planned)||b.lines.length>=40)return
  const traffic=b.lines.filter(l=>l.link===link)
  if(traffic.some(l=>l.from===from&&l.held&&l.elapsed<l.duration)||traffic.length>=5)return
  const grid=b.regions[from].upkeep,gauge=mode===2?railGaugeOf(w,link):undefined
  // Distance & load-scaled traction energy: steam burns fuel + boiler water; electric/maglev consumes grid power.
  const distScale=Math.max(1,Math.min(4,Math.ceil(edge.route.length/45)))
  const power=mode===2?(gauge==='steam'?'燃料':'电力'):'燃料'
  const cost=mode===3?2:mode===2?distScale:Math.min(2,Math.ceil(distScale/2))
  const steamWater=mode===2&&gauge==='steam'?Math.max(1,Math.ceil(distScale/2)):0
  const {line,duration,onFoot}=schedule(w,link,from,mode,traffic.length)
  if(foot&&hour===6&&(planned||s.day%7===from%7||stranded)&&!halted(w,map,line)){
    line.foot=true;line.duration=onFoot
    if(emergency)board(w,line)
    guests(w,line,back)
    if(passengers(line).length){
      b.serial++;b.lines.push(line)
      return
    }
    delete line.foot;line.duration=duration
  }
  if(stranded&&hour===6||!s.counts[to].people||planned||w.abyss?.towns[to]?.fallen&&!back.length)return
  const energyLot:Partial<Record<Good,number>>=steamWater?{[power]:-cost,水:-steamWater}:{[power]:-cost}
  if(halted(w,map,line)||!fits(s,from,energyLot))return
  // Enforce crew conservation across ALL non-foot modes (1 vehicle = 1 occupied crew member; no 1-driver 4-route cloning!).
  if(mode===2){
    if(dedicatedDrivers<=inFlightTrains+inFlightRoadBulk)return
  }else{
    if(commCo.closed&&dedicatedDrivers<=inFlightTotal)return
    if(dedicatedDrivers+commStaff<=inFlightTotal)return
  }
  const mail=b.letters[from]||b.post.some(([a,d])=>a===from&&d===to)
  const needed=repairSupply(s,from,to)
  const donor=w.abyss?.towns[from]
  const aid=w.abyss?.towns[to]?.underSiege&&donor&&!donor.fallen&&!donor.underSiege&&donor.roles.hauler>0&&
    s.day%3===0&&hour===type.hours[0]&&s.counts[from].stores>Math.max(75,foodReserve(s,from)+5)&&
    s.counts[to].stores+inbound(s,to,'粮食')<=capacity('粮食')-6&&!b.lines.some(l=>l.to===to&&l.aid!==undefined)
  const urgent=grainOrder(s,from,to)?'粮食':needed&&!inbound(s,to,needed)?needed:undefined
  const regular=back.length||mail||type.hours[0]===hour&&(s.day+link)%3===0
  // Vehicle-occupied & unified-capacity bulk industrial freight planning:
  // 1 road dispatch = 1 occupied truck + 1 driver (never multiply by total freeTrucks!), AND deduct in-transit inbound bulk!
  // Respect diplomacy: block commercial bulk industrial shipments to rivalry towns while keeping return/emergency transit open.
  const relKey=from<to?`${from}-${to}`:`${to}-${from}`
  const isRival=w.civ?.relations?.[relKey]?.pact==='rivalry'
  const bulkGoods=['煤炭','铁矿','原油','钢材','砖瓦水泥','化肥','机械零件','电子芯片'] as const
  const healthyTrucks=Math.max(0,(tcFrom?.assets?.trucks??0)-(tcFrom?.assetOps?.brokenTrucks??0))
  const freeTrucks=Math.min(Math.max(0,healthyTrucks-inFlightRoadBulk),Math.max(0,dedicatedDrivers-inFlightTrains-inFlightRoadBulk))
  const railDown=w.civ?.railways?.some(x=>x.link===link&&x.hp<=20)
  const perTruckCap=railDown?6:4
  const maxBulkBudget=!isRival&&w.civ&&w.civ.towns[from]&&w.civ.towns[to]
    ?(mode===2?24:mode===0&&freeTrucks>0?Math.min(line.capacity,perTruckCap):0)
    :0
  // Unify in-transit reservations across BOTH regular transit (line.bulk) AND armed caravans (civ.units cargo)!
  const inboundBulk=(g:string)=>b.lines.reduce((n,l)=>n+(l.to===to&&!l.withdrawing?(l.bulk?.[g]??0):0),0)
    +(w.civ?.units.reduce((n,u)=>n+(u.mission==='trade'&&u.state==='moving'&&u.targetTown===to?(u.cargo?.[g]??0):0),0)??0)
  const planBulk=(cap:number)=>{
    const out:Partial<Record<string,number>>={}
    let total=0
    if(cap<=0||!w.civ)return {out,total}
    const ta=w.civ.towns[from],tb=w.civ.towns[to]
    if(!ta||!tb)return {out,total}
    for(const g of bulkGoods){
      if(total>=cap)break
      const src=ta.stock[g]??0,dst=(tb.stock[g]??0)+inboundBulk(g)
      if(src>26&&dst<28){
        const qty=Math.min(cap-total,Math.floor((src-18)/2),28-dst)
        if(qty>0){out[g]=qty;total+=qty}
      }
    }
    return {out,total}
  }
  const probeBulk=planBulk(Math.min(maxBulkBudget,Math.max(0,line.capacity-(aid?6:0))))
  if(stock(s,from,power)-cost<2||!regular&&!urgent&&!emergency&&!aid&&!probeBulk.total)return
  const payer=b.cash[firm(from,2)]>=type.cost?firm(from,2):office(from)
  if(b.cash[payer]<type.cost||payer===office(from)&&!urgent&&!emergency&&!back.length&&!aid&&!probeBulk.total)return
  if(aid&&adjust(s,from,{粮食:-6})){
    line.aid=Math.min(10,donor.supplies)
    donor.supplies-=line.aid
    line.cargo.粮食=6
  }
  const gotUrgent=!!(urgent&&consignment(s,line,urgent))
  // Re-plan bulk strictly within remaining vehicle capacity after aid & contract cargo (unified payload cap!).
  const usedCargoLoad=Object.values(line.cargo).reduce<number>((n,v)=>n+(v??0),0)
  const finalBulk=planBulk(Math.min(maxBulkBudget,Math.max(0,line.capacity-usedCargoLoad)))
  const freight=line.aid!==undefined||gotUrgent||finalBulk.total>0
  if(!freight&&!regular&&!emergency)return
  board(w,line)
  guests(w,line,back)
  if(!freight&&!passengers(line).length&&(!regular||payer===office(from)))return
  // Deduct loaded bulk industrial cargo from origin warehouse AT DEPARTURE into in-transit line.bulk.
  if(finalBulk.total>0&&w.civ?.towns[from]){
    const ta=w.civ.towns[from]
    for(const [g,qty] of Object.entries(finalBulk.out)){
      if(qty)ta.stock[g]=Math.max(0,(ta.stock[g]??0)-qty)
    }
    line.bulk=finalBulk.out
  }
  transfer(b,payer,firm(from,5),type.cost,'运费')
  transfer(b,firm(from,5),firm(from,1),cost,'采购')
  adjust(s,from,energyLot)
  if(grid){
    grid.fleet=Math.min(100,grid.fleet+1)
    if(!mode)grid.road=Math.min(100,grid.road+1)
  }
  line.id=++b.serial
  if(!freight)consignment(s,line)
  b.post=b.post.filter(([a,d,r])=>{
    if(a!==from||d!==to||line.mail.length>=4||r.at>depart)return true
    line.mail.push(r)
    return false
  })
  line.letters=Math.min(4,b.letters[from]);b.letters[from]-=line.letters
  b.lines.push(line)
}
function arrivals(w:World,map:Network,line:Run){
  const s=w.society,b=s.civic!,{to,from}=line
  let moved=0
  for(const key of line.riders){
    const row=s.registry!.rows.find(r=>r[0]===key)
    if(!row||row[5]<0||row[3]!==from)continue
    const slot=s.registry!.rows.indexOf(row)
    if(s.moving?.id===slot)s.moving=null
    if(slot<s.homes.length)s.homes[slot]=to
    row[3]=to;s.counts[from].people--;s.counts[to].people++
    const source=w.civ?.towns[from].demo,dest=w.civ?.towns[to].demo
    if(source&&dest&&source.total>s.counts[from].people){
      const age=(s.day-row[1])/rules.population.yearDays
      const cohort=age<rules.population.adult?'young':age>=rules.population.retire?'elder':'adult'
      const available=source[cohort]?cohort:source.adult?'adult':source.young?'young':'elder'
      if(source[available]){source[available]--;dest[cohort]++;source.total--;dest.total++}
    }
    moved++
    b.arrivals[key]=w.time
    const roster=b.regions[from].industry?.staff
    if(roster?.includes(key))roster[roster.indexOf(key)]=-1
    b.workers[key][0]=-1;b.workers[key][6]=b.workers[key][7]=0
  }
  if(moved){
    resettleTown(s,to)
    const target=w.abyss?.towns[to]
    if(target&&line.relocation==='evacuate')target.refugees+=moved
    if(target&&line.relocation==='relief'&&!w.abyss?.groups.some(g=>g.id===target.occupiedBy&&g.pop>=10)){
      target.fallen=false;target.occupiedBy=0;target.recoveryDays=0;target.wall=Math.max(20,target.wall)
      record(b,to,'重建队抵达，居民恢复自治')
    }
    provisions(b.regions[from]).departed+=moved
    record(b,from,moved+' 位居民迁至'+map.towns[to].name)
    if(!s.counts[from].people)abandon(s,from,w.abyss?.towns[from],w.civ)
  }
  for(const key of line.guests??[]){
    const v=visiting(s,key)
    if(!v)continue
    if(v.at&&s.registry!.rows.some(a=>a[0]===key&&a[3]===to)){
      delete b.visitors![key]
      b.arrivals[key]=w.time
      record(b,to,'居民 '+key+' '+v.purpose+'后返回')
    }else if(v.at){
      v.town=to;v.host=map.towns[to].p;v.at=w.time;v.until=w.time+2*hourMs
      record(b,to,'居民 '+key+' 返乡途中换乘')
    }else{
      v.at=w.time;v.until=w.time+(v.purpose==='出差'?5:12)*hourMs
      record(b,to,'居民 '+key+' 随班次来访'+v.purpose)
    }
  }
}
function shareKnowledge(w:World,map:Network,line:Run){
  const s=w.society,b=s.civic!,{from,to,knowledge}=line
  if(!knowledge)return
  const [civil,era]=knowledge,r=b.regions[to],dest=w.abyss?.towns[to]
  const aboard=passengers(line),skilled=aboard.some(k=>(b.workers[k]?.[2]??0)>=2)
  if(line.foot?!skilled:!line.contract&&!aboard.length&&!line.letters&&!line.mail.length)return
  const school=industry(r)
  if(s.counts[to].people&&!dest?.fallen&&b.day-school.lastReport>=30){
    const study=civil>r.tech&&school.study<24
    const points=dest&&era>dest.techEra&&changeResearch(dest,skilled?5:2)
    if(study)school.study++
    if(study||points){
      school.lastReport=b.day
      record(b,to,'随班次收到'+map.towns[from].name+'的技术经验')
    }
  }
  if(!era||line.foot||line.mode===3||map.links[line.link].sea||w.abyss?.towns[from]?.fallen)return
  const road=line.track??map.links[line.link].route
  for(const st of b.settlements){
    const level=st.techEra??0
    if(st.town!==from||st.empty||st.fallen||st.underSiege||level>=era||st.homes<level+1||
      b.day-(st.trained??-30)<30||st.spur.length<2||!road.includes(st.spur[0])||st.spur.some(p=>blocked(w.events,p)))continue
    if(!fits(s,from,{工具:-1,木材:-2})||!transfer(b,office(from),firm(from,1),6,'培训'))continue
    adjust(s,from,{工具:-1,木材:-2})
    st.trained=b.day;st.techEra=level+1
    record(b,from,'沿商路向'+(st.name??'新聚落')+'传授工艺，完成设备改造')
  }
}

function deliver(w:World,map:Network,line:Run){
  const s=w.society,b=s.civic!,{to,from}=line
  const order=b.contracts.find(c=>c.id===line.contract)
  if(line.contract&&(!order||order.state!=='有效'||b.cash.escrow<order.sum))return false
  arrivals(w,map,line)
  b.delivered[to]+=line.letters
  shareKnowledge(w,map,line)
  if(w.events){
    for(const message of line.mail)w.events.reports.push({...message,at:w.time})
    w.events.reports=w.events.reports.slice(-120)
  }
  if(w.job.ride===line.id){
    w.job.route=[map.towns[to].p];w.job.start=w.time;w.job.end=w.time+1000
    delete w.job.ride;delete w.job.march;w.job.arrival=true
    record(b,to,'企鹅乘'+modes[line.mode].name+'抵达')
  }
  if(line.aid!==undefined){
    const depot=b.regions[to].depot,td=w.abyss?.towns[to]
    depot.粮食=(depot.粮食??0)+6
    provisions(b.regions[to]).imports+=6
    if(td)td.supplies+=line.aid
    record(b,to,map.towns[from].name+'的 6 份援粮'+(line.aid?'和 '+line.aid+' 份军需':'')+'抵达')
  }
  if(order){
    transfer(b,'escrow',order.b,order.sum,'货款');order.state='履行'
    const buyer=account(b,order.a)
    if(buyer)buyer.expense+=order.sum
    const tf=w.civ?.towns[from],tb=w.civ?.towns[to]
    if(order.sum>0&&(tf?.econ||tb?.econ)){
      const era=tf?.econ?.currencyEra??tb?.econ?.currencyEra??0
      recordEconTradeDelivery(tf?.econ,tb?.econ,order.sum*yuanPerMicroCoin(era))
    }
    const depot=b.regions[to].depot
    for(const k of Object.keys(line.cargo) as Good[]){
      const units=line.cargo[k]!
      if(k==='粮食')provisions(b.regions[to]).imports+=units
      if(k==='工具'){
        industry(b.regions[to]).bought+=units
        record(b,to,'购入的 '+units+' 件农具已到站')
      }
      if(k!=='果蔬')depot[k]=(depot[k]??0)+units
      else{
        const [age,origin]=line.fresh??[0,from]
        const now=age+Math.max(0,Math.floor((w.time-line.depart)/(8*hourMs)))
        if(now>=15||!adjust(s,to,{[k]:units},origin,now)){
          const waste=(depot.废料??0)+units
          depot.废料=Math.min(capacity('废料'),waste)
          b.regions[to].pollution+=waste-depot.废料
          record(b,to,'运抵的果蔬过期或无处存放，回收 '+units+' 份')
        }
      }
      s.traded+=units
    }
  }
  // Unload ONLY real pre-loaded in-transit bulk cargo (line.bulk) on arrival — zero post-hoc origin deductions!
  if(w.civ&&!line.foot&&line.bulk){
    const tb=w.civ.towns[to],tf=w.civ.towns[from]
    let moved=0,deliveredYuan=0
    if(tb){
      for(const [g,qty] of Object.entries(line.bulk)){
        if(qty&&qty>0){
          tb.stock[g]=(tb.stock[g]??0)+qty
          moved+=qty
          const packP=tf?.econ?.prices[g]??tb.econ?.prices[g]??resourceUnits[g]?.packBaseYuan??3000
          deliveredYuan+=qty*packP
        }
      }
    }
    if(deliveredYuan>0)recordEconTradeDelivery(tf?.econ,tb?.econ,deliveredYuan)
    delete line.bulk
    if(line.mode===2){
      const rl=w.civ.railways?.find(x=>x.link===line.link)
      if(rl){
        if(moved>0)rl.freightTotal+=moved
        // Real track wear proportional to loaded freight tonnage.
        rl.hp=Math.max(0,rl.hp-(moved>=12?2:1))
      }
    }
  }else if(w.civ&&!line.foot&&line.mode===2){
    // Even an unloaded passenger train causes light rail wear without fabricating freight!
    const rl=w.civ.railways?.find(x=>x.link===line.link)
    if(rl)rl.hp=Math.max(0,rl.hp-1)
  }
  return true
}
export function pack(s:Society,town:number,meals:number,water:number):[number,number]{
  const drink=Math.min(stock(s,town,'水'),water)
  if(drink)adjust(s,town,{水:-drink})
  let left=meals
  for(const k of ['粮食','果蔬','鱼'] as const){
    const quantity=Math.min(stock(s,town,k),left)
    if(quantity)adjust(s,town,{[k]:-quantity})
    left-=quantity
    if(!left)break
  }
  return [meals-left,drink]
}
function dispatch(w:Departure,line:Run){
  const {society:s}=w,b=s.civic!,tickets=line.boarding!
  const fares=new Map<string,number>()
  for(const [,,fee,payer] of tickets)fares.set(payer,(fares.get(payer)??0)+fee)
  const payable=[...fares].every(([payer,sum])=>b.cash[payer]>=sum)
  const hours=line.duration/hourMs,duration=hours+(line.foot?(Math.ceil(hours/12)-1)*12:0)
  const meals=tickets.length*Math.floor(duration/8),water=tickets.length*Math.floor(duration/4)
  const ready=availableFood(s,line.from)>=meals&&stock(s,line.from,'水')>=water
  const station=w.map.towns[line.from].p,positions=w.locate?.(line.depart-1)
  const atGate=tickets.map(([key,origin])=>positions?positions.get(key):reachesStation(w,line,key,origin)?station:undefined)
  delete line.boarding
  if(!payable||!ready&&!line.foot||atGate.some(p=>p!==station)||unsafeMove(w,line)){
    for(const [index,[key]] of tickets.entries()){
      const p=atGate[index]
      if(b.attendance&&p!==undefined)b.attendance.returning[key]=[p,w.time]
    }
    for(const k of line.guests??[])if(!visiting(s,k)?.at)delete b.visitors![k]
    line.riders=[];delete line.guests
    record(b,line.from,'到站、票款或补给不足，本批乘客暂缓启程')
    return !line.foot
  }
  for(const [payer,sum] of fares)if(sum)transfer(b,payer,firm(line.from,5),sum,'售票')
  if(b.attendance){
    b.attendance.trails=b.attendance.trails.filter(k=>!line.riders.includes(k))
    for(const [key] of tickets)delete b.attendance.returning[key]
  }
  line.supplies=pack(s,line.from,meals,water)
  const move=b.regions[line.from].relocation
  if(line.relocation&&move?.to===line.to){
    move.left-=line.riders.length
    if(move.left<=0)delete b.regions[line.from].relocation
  }
  return true
}
function shortage(s:Society,keys:number[]){
  for(const key of keys){
    const row=s.registry!.rows.find(r=>r[0]===key)
    if(row&&row[5]>=0)row[5]=Math.max(row[5],s.day+1)
  }
}
function consume(s:Society,line:Run,before:number){
  const stock=line.supplies
  if(!stock)return
  const keys=passengers(line)
  for(const [i,h] of [8,4].entries()){
    const period=h*hourMs
    if(Math.floor(before/period)>=Math.floor((line.elapsed+line.delay)/period))continue
    if(stock[i]<keys.length)shortage(s,keys.slice(stock[i]))
    stock[i]=Math.max(0,stock[i]-keys.length)
  }
}
function hostMeals(w:World){
  const s=w.society,b=s.civic!
  for(const [id,v] of Object.entries(b.visitors??{})){
    const k=Number(id)
    if(!v.at||b.lines.some(l=>l.guests?.includes(k)))continue
    const price=b.regions[v.town].price
    const buyer=b.cash[person(k)]>=price+8?person(k):office(v.town)
    if(stock(s,v.town,'水')&&availableFood(s,v.town)&&transfer(b,buyer,firm(v.town,2),price,'零售')){
      pack(s,v.town,1,1)
    }else shortage(s,[k])
  }
}
function returnMigrants(w:World,map:Network,line:Run){
  const b=w.society.civic!
  if(!line.foot){
    if(!line.elapsed){
      for(const key of line.riders)b.arrivals[key]=w.time
      line.riders=[]
      record(b,line.from,'目的地已不安全，迁徙居民在本站下车')
      return
    }
    if(line.elapsed<line.duration)return
    if(!deliver(w,map,{...line,riders:[]})){line.held=true;return}
    line.cargo={};line.letters=0;line.mail=[]
    delete line.bulk;delete line.contract;delete line.aid;delete line.fresh;delete line.guests
  }
  line.delay=Math.max(line.delay,w.time-line.depart-line.elapsed)
  line.withdrawing=true
  record(b,line.from,'目的地已不安全，迁徙队停止迁入并原路返回')
}
function advanceLine(w:World,map:Network,line:Run){
  const b=w.society.civic!,before=line.elapsed+line.delay
  const dt=Math.max(0,Math.min(hourMs,w.time-line.depart-before))
  if(line.held){
    const delayed=line.delay
    line.delay+=dt
    if(delayed<24*hourMs&&line.delay>=24*hourMs&&line.contract){
      const proof=closures(w.events).some(e=>e.link===line.link)?['封路通知']:['延误记录']
      file(b,{town:line.to,law:5,actor:firm(line.from,5),claimant:firm(line.to,2),amount:modes[line.mode].cost,proof})
    }
  }else if(line.withdrawing){
    const back=Math.min(dt,line.elapsed)
    line.elapsed-=back;line.delay+=back*2
  }else line.elapsed=Math.min(line.duration,line.elapsed+dt)
  if(!line.withdrawing&&unsafeMove(w,line))returnMigrants(w,map,line)
  consume(w.society,line,before)
}
export function transportHour(w:World,map:Network,locations?:Locations){
  const b=w.society.civic!
  let snapshot:ReturnType<Locations>|undefined,at=-1
  const frame:Departure={...w,map}
  if(locations)frame.locate=time=>{
    if(!snapshot||time!==at){snapshot=locations(time);at=time}
    return snapshot
  }
  const midnight=new Date(w.time).setHours(0,0,0,0)
  for(const key of Object.keys(b.arrivals)){
    if(b.arrivals[+key]<midnight&&w.time-b.arrivals[+key]>=2*hourMs)delete b.arrivals[+key]
  }
  b.lines=b.lines.filter(line=>{
    if(line.depart>w.time)return true
    followDetour(w,map,line)
    if(line.boarding&&!dispatch(frame,line))return false
    // Re-check railway track/power halt BEFORE advancing elapsed so broken tracks stop in-flight trains immediately!
    if(line.mode===2&&!line.foot&&halted(w,map,line))line.held=true
    if(w.time>line.depart)advanceLine(w,map,line)
    if(line.withdrawing&&!line.elapsed){
      for(const key of passengers(line))b.arrivals[key]=w.time
      // Return any undelivered classic cargo, bulk industrial freight, & escrow to origin so failed transit never destroys goods or funds.
      const depot=b.regions[line.from]?.depot
      if(depot){
        for(const k of Object.keys(line.cargo) as Good[]){
          const qty=line.cargo[k]??0
          if(qty>0)depot[k]=(depot[k]??0)+qty
        }
      }
      if(line.bulk&&w.civ?.towns[line.from]){
        const orig=w.civ.towns[line.from]
        for(const [g,qty] of Object.entries(line.bulk)){
          if(qty&&qty>0)orig.stock[g]=(orig.stock[g]??0)+qty
        }
        delete line.bulk
      }
      if(line.contract){
        const order=b.contracts.find(c=>c.id===line.contract&&c.state==='有效')
        if(order&&b.cash.escrow>=order.sum){
          transfer(b,'escrow',order.a,order.sum,'退回托管')
          order.state='清算'
        }
      }
      return false
    }
    if(!line.withdrawing&&line.elapsed>=line.duration){
      line.held=true
      return !!unsafeMove(w,line)||!deliver(w,map,line)
    }
    line.held=halted(w,map,line)
    return true
  })
  for(const [i,r] of b.regions.entries()){
    for(const k of Object.keys(r.depot) as Good[]){
      const amount=Math.min(capacity(k)-stock(w.society,i,k),r.depot[k]!)
      if(amount>0&&adjust(w.society,i,{[k]:amount}))r.depot[k]=r.depot[k]!-amount
      if(!r.depot[k])delete r.depot[k]
    }
  }
  if(new Date(w.time).getHours()%8===0)hostMeals(w)
  const hour=new Date(w.time+hourMs).getHours()
  if(modes.some(m=>m.hours.includes(hour)))for(const [index,l] of map.links.entries()){
    issue(frame,index,l.a)
    issue(frame,index,l.b)
  }
  b.post=b.post.filter(([, ,r])=>r.at>w.time-72*hourMs)
}
