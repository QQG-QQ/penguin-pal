import type {World} from './companionWorld'
import type {Network} from './worldCivilization'
import type {Society} from './worldSociety'
import {calendar,oceanClock} from './worldCalendar'
import {closures,dutyAt,hourMs} from './worldEventData'
import {rules} from './worldClimate'
import {distance,noise,tile,xOf,yOf} from './worldMap'
import {file} from './worldLaw'
import {service} from './worldTown'
import {industry,staffed} from './worldTrades'
import {abandon,adjust,availableFood,capacity,contract,firm,fits,foodReserve,office,person,provisions,record,stock,transfer,type Good,type Run} from './worldLedger'

export const modes=[
  {name:'班车',hours:[6,14],speed:7,seats:8,capacity:12,cost:2},
  {name:'渡轮',hours:[7,17],speed:10,seats:16,capacity:25,cost:4},
  {name:'列车',hours:[7,13,19],speed:23,seats:30,capacity:40,cost:3},
  {name:'飞艇',hours:[10],speed:39,seats:5,capacity:6,cost:8}
]
type Frame=Pick<World,'society'|'time'|'events'|'weather'>
export function lineMode(map:Network,s:Society,index:number){
  const l=map.links[index],b=s.civic!
  const both=(site:string)=>[l.a,l.b].every(i=>service(map.layout.districts[i],s.counts[i],site))
  if(distance(map.towns[l.a].p,map.towns[l.b].p)>90&&both('科研站')&&both('车站'))return 3
  if(l.sea)return 1
  return b.roads.includes(index)&&both('车站')?2:0
}
function halted(w:Frame,map:Network,line:Run){
  const {sky}=calendar(w)
  if(line.mode===3)return [3,4,5].includes(sky)
  if(line.mode===1&&sky===5)return true
  const road=w.events?.routes[line.link]??map.links[line.link].route
  const fraction=line.elapsed/line.duration
  return closures(w.events).some(e=>{
    const j=road.indexOf(e.p)
    if(j<0)return false
    const at=map.links[line.link].a===line.from?j:road.length-1-j
    return at>=fraction*(road.length-1)
  })
}
export function position(w:Frame,map:Network,line:Run,behind=0){
  const dt=line.held?0:Math.min(hourMs,Math.max(0,w.time-line.depart-line.elapsed-line.delay))
  const u=Math.min(1,(line.elapsed+dt)/line.duration)
  const l=map.links[line.link],route=w.events?.routes[line.link]??l.route
  const last=route.length-1,forward=l.a===line.from
  const progress=Math.max(0,u*last-behind)
  const n=forward?progress:last-progress
  if(line.mode===3){
    const a=map.towns[line.from].p,b=map.towns[line.to].p
    const p=tile(Math.round(xOf(a)*(1-u)+xOf(b)*u),Math.round(yOf(a)*(1-u)+yOf(b)*u))
    return {p,q:p,fraction:0,dx:xOf(b)-xOf(a),dy:0,progress}
  }
  const j=Math.min(last-1,Math.floor(n)),sign=forward?1:-1
  const dx=sign*(xOf(route[j+1])-xOf(route[j])),dy=sign*(yOf(route[j+1])-yOf(route[j]))
  return {p:route[Math.floor(n)],q:route[Math.ceil(n)],fraction:n-Math.floor(n),dx,dy,progress}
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
  const b=s.civic!,{from,to,capacity:limit}=line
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
function resettle(w:Frame,line:Run,space:number){
  const s=w.society,b=s.civic!,{from,to}=line
  const busy=new Set(b.lines.flatMap(l=>l.riders))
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
    if(fare&&!funding.some(a=>{
      const reserve=a===office(from)?modes[line.mode].cost:0
      return b.cash[a]>=fare+reserve&&transfer(b,a,firm(from,5),fare,'售票')
    }))continue
    line.riders.push(...group)
    if(line.riders.length>=4)break
  }
}
function board(w:Frame,map:Network,line:Run){
  const s=w.society,b=s.civic!,{from,to}=line
  const arriving=b.lines.reduce((n,l)=>n+(l.to===to?l.riders.length:0),0)
  const space=Math.min(line.seats,map.towns[to].capacity-s.counts[to].people-arriving)
  if(space<=0||displaced(s,to)||!s.counts[to].people)return
  if(displaced(s,from)){
    const welcome=availableFood(s,to)-foodReserve(s,to)-arriving
    if(welcome<1||!stock(s,to,'水')||s.counts[to].event==='洪水')return
    return resettle(w,line,Math.min(space,welcome))
  }
  const pull=(i:number)=>s.counts[i].stores/35-b.regions[i].stress/4-b.regions[i].outages
  if(new Date(line.depart).getHours()>7||s.counts[from].people<14||pull(to)-pull(from)<1||s.day%7!==from%7||line.mode===3)return
  const hired=new Set(b.lines.flatMap(r=>r.riders))
  if(!map.layout.districts[from].homes.length||s.counts[to].event==='洪水'||!availableFood(s,to))return
  const parents=new Set(s.registry!.rows.filter(a=>a[3]===from&&s.day-a[1]<6575&&a[5]>=0).map(a=>a[4]))
  for(const [key,born,,town,,ill] of s.registry!.rows.slice(s.homes.length)){
    if(parents.has(key))continue
    if(town!==from||ill<0||ill>s.day||s.day-born<6575||s.day-born>23740||hired.has(key))continue
    if(w.events?.active.some(a=>a.crew.some(d=>d.key===key))||noise(s.day,key)>.08)continue
    const fare=modes[line.mode].cost
    if(!transfer(b,person(key),firm(from,5),fare,'售票'))continue
    line.riders.push(key)
    if(line.riders.length>=Math.min(2,space))break
  }
}
function issue(w:Frame,map:Network,link:number,from:number){
  const s=w.society,b=s.civic!,edge=map.links[link],to=from===edge.a?edge.b:edge.a
  const emergency=displaced(s,from)
  const foot=emergency&&!edge.sea
  const mode=foot?0:lineMode(map,s,link),type=modes[mode],depart=w.time+hourMs
  if(!type.hours.includes(new Date(depart).getHours())||!s.counts[from].people||!s.counts[to].people||b.lines.length>=40)return
  const traffic=b.lines.filter(l=>l.link===link)
  if(traffic.some(l=>l.from===from&&l.held&&l.elapsed<l.duration)||traffic.length>=5)return
  const power=mode===2?'电力':'燃料',cost=mode===3?2:1
  const length=mode===3?distance(map.towns[from].p,map.towns[to].p):(w.events?.routes[link]??edge.route).length
  const grid=b.regions[from].upkeep,p=map.towns[from].p
  const sea=oceanClock(depart,xOf(p),yOf(p))
  const damage=grid?grid.fleet+(mode===0?grid.road:0):0
  const drift=mode===1?1-.18*sea.current*Math.sign(xOf(map.towns[to].p)-xOf(p))+.25*Number(sea.tide<-.65):1
  const dispatch=grid?.signal&&staffed(s,from,'调度员')
  const time=Math.ceil(length/type.speed*(b.bridges.includes(link)?.8:1)*drift*(1+damage/250))+(dispatch?0:Math.floor(traffic.length/2))
  const line:Run={id:b.serial+1,link,from,to,mode,depart,duration:Math.max(1,time)*hourMs,elapsed:0,
    seats:type.seats,capacity:type.capacity,cargo:{},mail:[],riders:[],letters:0,delay:0,held:false}
  if(foot&&new Date(depart).getHours()===6&&s.day%7===from%7&&!halted(w,map,line)){
    line.foot=true;line.duration=Math.max(1,Math.ceil(length/2))*hourMs
    board(w,map,line)
    if(line.riders.length){
      b.serial++;b.lines.push(line)
      return
    }
    delete line.foot;line.duration=Math.max(1,time)*hourMs
  }
  if(halted(w,map,line)||!fits(s,from,{[power]:-cost}))return
  const available=b.regions[from].companies[5].staff||b.regions[from].companies[2].staff
  if(!available||b.regions[from].companies[2].closed)return
  const mail=b.letters[from]||b.post.some(([a,d])=>a===from&&d===to)
  const needed=repairSupply(s,from,to)
  const urgent=grainOrder(s,from,to)?'粮食':needed&&!inbound(s,to,needed)?needed:undefined
  const regular=mail||type.hours[0]===new Date(depart).getHours()&&(s.day+link)%3===0
  if(stock(s,from,power)-cost<2||!regular&&!urgent&&!emergency)return
  const payer=b.cash[firm(from,2)]>=type.cost?firm(from,2):office(from)
  if(b.cash[payer]<type.cost||payer===office(from)&&!urgent&&!emergency)return
  const freight=urgent&&consignment(s,line,urgent)
  if(!freight&&!regular&&!emergency)return
  board(w,map,line)
  if(!freight&&!line.riders.length&&(!regular||payer===office(from)))return
  transfer(b,payer,firm(from,5),type.cost,'运费')
  transfer(b,firm(from,5),firm(from,1),cost,'采购')
  adjust(s,from,{[power]:-cost})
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
function deliver(w:World,map:Network,line:Run){
  const s=w.society,b=s.civic!,{to,from}=line
  const order=b.contracts.find(c=>c.id===line.contract)
  if(line.contract&&(!order||order.state!=='有效'||b.cash.escrow<order.sum))return false
  let moved=0
  for(const key of line.riders){
    const row=s.registry!.rows.find(r=>r[0]===key)
    if(!row||row[5]<0||row[3]!==from)continue
    const slot=s.registry!.rows.indexOf(row)
    if(slot<s.homes.length)s.homes[slot]=to
    row[3]=to;s.counts[from].people--;s.counts[to].people++
    moved++
    b.arrivals[key]=w.time
    const roster=b.regions[from].industry?.staff
    if(roster?.includes(key))roster[roster.indexOf(key)]=-1
    b.workers[key][0]=-1;b.workers[key][6]=b.workers[key][7]=0
  }
  if(moved){
    provisions(b.regions[from]).departed+=moved
    record(b,from,moved+' 位居民迁至'+map.towns[to].name)
    if(!s.counts[from].people)abandon(s,from)
  }
  b.delivered[to]+=line.letters
  const destination=b.regions[to]
  if(!line.foot&&(order||line.riders.length||line.letters)&&b.regions[from].tech>destination.tech){
    const school=industry(destination)
    if(b.day-school.lastReport>=30){
      school.lastReport=b.day;school.study=Math.min(24,school.study+1)
      record(b,to,'随班次收到'+map.towns[from].name+'的技术经验')
    }
  }
  if(w.events){
    for(const message of line.mail)w.events.reports.push({...message,at:w.time})
    w.events.reports=w.events.reports.slice(-120)
  }
  if(w.job.ride===line.id){
    w.job.route=[map.towns[to].p];w.job.start=w.time;w.job.end=w.time+1000
    delete w.job.ride;w.job.arrival=true
    record(b,to,'企鹅乘'+modes[line.mode].name+'抵达')
  }
  if(order){
    transfer(b,'escrow',order.b,order.sum,'货款');order.state='履行'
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
  return true
}
export function transportHour(w:World,map:Network){
  const b=w.society.civic!
  for(const key of Object.keys(b.arrivals)){
    if(w.time-b.arrivals[+key]>=2*hourMs)delete b.arrivals[+key]
  }
  b.lines=b.lines.filter(line=>{
    if(line.depart>w.time)return true
    if(w.time>line.depart){
      if(line.held){
        line.delay+=hourMs
        if(line.delay===24*hourMs&&line.contract){
          const proof=closures(w.events).some(e=>e.link===line.link)?['封路通知']:['延误记录']
          file(b,{town:line.to,law:5,actor:firm(line.from,5),claimant:firm(line.to,2),amount:modes[line.mode].cost,proof})
        }
      }
      else line.elapsed=Math.min(line.duration,line.elapsed+hourMs)
    }
    if(line.elapsed>=line.duration){
      line.held=true
      return !deliver(w,map,line)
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
  for(const [index,l] of map.links.entries()){
    issue(w,map,index,l.a)
    issue(w,map,index,l.b)
  }
  b.post=b.post.filter(([, ,r])=>r.at>w.time-72*hourMs)
}
