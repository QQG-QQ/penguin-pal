import type {World} from './companionWorld'
import type {Network} from './worldCivilization'
import {products,capacity,debitFood,firm,office,person,sectors,type Civic,type Lot,type Region,type Run} from './worldLedger'
import {validReport} from './worldEventSave'
import type {Report} from './worldEventData'
import {laws} from './worldLaw'
import {modes,passengers} from './worldTransit'
import {recipes,varieties} from './worldProduction'
import {cols,rows,distance,connected} from './worldMap'
import {routeProfile} from './worldTravel'
import {validBasins} from './worldBiosphere'
import {validLives} from './worldCommunity'
import {rules} from './worldClimate'
import {trades} from './worldTrades'

const int=(n:number)=>Number.isSafeInteger(n)&&n>=0
const list=<T>(a:T[],max:number)=>Array.isArray(a)&&a.length<=max
const numbers=(a:number[],max:number)=>list(a,max)&&a.every(int)
const text=(v:string)=>typeof v==='string'&&v.length<=160
const dict=(v:object,max:number)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length<=max
function inventory(a:Lot){
  return dict(a,products.length)&&Object.keys(a).every(k=>{
    const good=products.find(g=>g===k)
    return !!good&&int(a[good]!)&&a[good]!<=capacity(good)
  })
}
function books(b:Civic,w:World){
  if(b.paidHours!==undefined&&(!dict(b.paidHours,1800)||!Object.values(b.paidHours).every(n=>int(n)&&n<=56)))return false
  if(!dict(b.cash,2100)||!dict(b.workers,1800)||!w.society.registry)return false
  if(!b.regions.every((_,i)=>sectors.every((_,j)=>int(b.cash[firm(i,j)]))))return false
  const balances=Object.values(b.cash)
  if(!balances.every(int)||balances.reduce((n,a)=>n+a,0)!==b.supply||b.cash.pet!==w.bag.coin)return false
  if(!Object.values(b.workers).every(a=>list(a,9)&&a.length===9&&a.every(Number.isSafeInteger)&&a[0]>=-1&&a[0]<6))return false
  if(!w.society.registry.rows.every(([k,,,,,health])=>health===-1||b.workers[k]&&int(b.cash[person(k)])))return false
  if(!list(b.entries,96)||!b.entries.every(a=>list(a,5)&&int(a[0])&&text(a[1])&&text(a[2])&&int(a[3])&&text(a[4])))return false
  return dict(b.titles,65536)&&Object.values(b.titles).every(t=>t&&[t.owner,t.user,t.tenant,t.manager].every(text))
}
function governance(b:Civic){
  const town=(i:number)=>int(i)&&i<b.regions.length
  if(!list(b.contracts,180)||!b.contracts.every(t=>t&&town(t.town)&&[t.id,t.sum,t.rate,t.signed,t.due].every(int)&&
    text(t.a)&&text(t.b)&&text(t.kind)&&['有效','履行','违约','清算'].includes(t.state)&&
    (t.asset===undefined||Object.prototype.hasOwnProperty.call(b.titles,t.asset))))return false
  if(!list(b.cases,48)||!b.cases.every(c=>c&&town(c.town)&&int(c.law)&&laws[c.law]&&
    [c.id,c.filed,c.due,c.amount,c.stage].every(int)&&c.stage<=8&&list(c.proof,12)&&c.proof.every(text)&&
    numbers(c.witness,8)&&[c.actor,c.claimant,c.result].every(text)))return false
  return list(b.policies,128)&&b.policies.every(r=>list(r,4)&&r.length===4&&r.every(Number.isSafeInteger)&&town(r[0])&&!!laws[r[1]])&&
    list(b.history,128)&&b.history.every(r=>list(r,3)&&int(r[0])&&town(r[1])&&text(r[2]))&&
    list(b.years,100)&&b.years.every(a=>numbers(a,5)&&a.length===5)
}
function tickets(b:Civic,l:Run,map:Network){
  const edge=map.links[l.link]
  if(l.track!==undefined){
    const route=l.track
    if(edge.sea||!numbers(route,768)||route[0]!==edge.route[0]||route[route.length-1]!==edge.route[edge.route.length-1]||
      !route.every((p,i)=>p<cols*rows&&(!i||distance(p,route[i-1])===1&&connected(p,route[i-1]))))return false
  }
  if(l.metres!==undefined&&(!int(l.metres)||!l.metres||l.mode!==3&&routeProfile(map,l.track??edge.route).metres!==l.metres))return false
  if(l.supplies!==undefined&&(!numbers(l.supplies,2)||l.supplies.length!==2||l.boarding!==undefined))return false
  if(l.guests!==undefined&&!numbers(l.guests,l.seats))return false
  if(l.boarding===undefined)return true
  const keys=new Set(passengers(l))
  if(l.elapsed||l.delay||!list(l.boarding,l.seats)||l.boarding.length!==keys.size)return false
  const payers=new Set([office(l.from),office(l.to),...[...keys].map(person)])
  return l.boarding.every(t=>list(t,4)&&t.length===4&&keys.delete(t[0])&&map.layout.districts[l.from].paths.has(t[1])&&
    t[2]===(l.foot?0:modes[l.mode].cost)&&payers.has(t[3])&&int(b.cash[t[3]]))
}
function transit(b:Civic,w:World,map:Network){
  const link=(j:number)=>int(j)&&j<map.links.length
  if(!dict(b.arrivals,100)||!Object.values(b.arrivals).every(int))return false
  if(b.visitors!==undefined&&!dict(b.visitors,24))return false
  const away=new Map<number,number>()
  for(const [id,v] of Object.entries(b.visitors??{})){
    const row=w.society.registry!.rows.find(a=>a[0]===+id)
    if(!v||String(+id)!==id||!row||row[5]<0||v.town===row[3]||![v.town,v.at,v.until,v.host].every(int)||
      !map.layout.districts[v.town]?.paths.has(v.host)||v.until<v.at||!['探亲','出差'].includes(v.purpose))return false
    away.set(+id,row[3])
  }
  if(!list(b.lines,40)||!numbers(b.roads,16)||!numbers(b.bridges,16)||![...b.roads,...b.bridges].every(link))return false
  if(!numbers(b.letters,8)||!numbers(b.delivered,8)||b.letters.length!==b.regions.length||b.delivered.length!==b.regions.length)return false
  const mail=(r:Report,a:number,d:number)=>validReport(r,w.events?.serial??0,b.regions.length)&&
    r.source===a&&r.town===d&&a!==d&&(r.via===4||r.via===5)
  let pending=0
  const ids=new Set<number>(),escrow=new Set<number>(),riders=new Set<number>()
  for(const l of b.lines){
    if(!l||!link(l.link)||!int(l.mode)||!modes[l.mode]||ids.has(l.id)||!inventory(l.cargo))return false
    const edge=map.links[l.link]
    if(l.knowledge!==undefined&&(!numbers(l.knowledge,2)||l.knowledge.length!==2||l.knowledge[0]>10||l.knowledge[1]>6))return false
    if(l.relocation!==undefined&&(!l.foot||!['evacuate','relief'].includes(l.relocation)))return false
    if(l.foot!==undefined&&(l.foot!==true||l.mode!==0||edge.sea||w.job.ride===l.id||l.letters||l.contract!==undefined))return false
    if(l.fresh!==undefined&&(!l.cargo.果蔬||!numbers(l.fresh,2)||l.fresh.length!==2||
      l.fresh[0]>=15||l.fresh[1]>=b.regions.length))return false
    let bulkLoad=0
    if(l.bulk!==undefined){
      const allowed=new Set(['煤炭','铁矿','原油','钢材','砖瓦水泥','化肥','机械零件','电子芯片'])
      if(l.foot||(l.mode!==2&&l.mode!==0)||!dict(l.bulk,8))return false
      for(const [k,v] of Object.entries(l.bulk)){
        if(v===undefined||!allowed.has(k)||!int(v)||v<1||v>64)return false
        bulkLoad+=v
      }
      if(bulkLoad<1||bulkLoad>32)return false
    }
    if(!(edge.a===l.from&&edge.b===l.to||edge.b===l.from&&edge.a===l.to)||l.duration<=0||l.elapsed>l.duration||
      ![l.id,l.depart,l.duration,l.elapsed,l.delay,l.letters].every(int)||typeof l.held!=='boolean'||!list(l.mail,4)||!l.mail.every(r=>mail(r,l.from,l.to))||
      l.seats!==modes[l.mode].seats||l.capacity!==modes[l.mode].capacity||!numbers(l.riders,l.seats))return false
    ids.add(l.id)
    if(l.metres===undefined&&l.track===undefined&&w.events?.routes[l.link])l.track=w.events.routes[l.link]
    // Old hosts could retire a passenger while the vehicle was in transit.
    if(l.riders.length)l.riders=l.riders.filter(k=>w.society.registry!.rows.some(a=>a[0]===k&&a[5]>=0&&a[3]===l.from))
    if(!tickets(b,l,map))return false
    const seats=passengers(l)
    if(l.withdrawing!==undefined&&(l.withdrawing!==true||l.boarding||!l.riders.length||l.mail.length||l.letters||
      l.contract!==undefined||l.aid!==undefined||l.bulk!==undefined||w.job.ride===l.id||!l.foot&&l.guests?.length))return false
    if(l.foot&&(!seats.length||l.mail.length))return false
    for(const key of l.guests??[]){
      const v=b.visitors?.[key]
      if(!v||v.town!==(v.at?l.from:l.to)||!(v.at&&l.foot)&&away.get(key)!==(v.at?l.to:l.from))return false
    }
    if(l.riders.some(k=>away.has(k)))return false
    for(const key of seats){
      if(riders.has(key))return false
      riders.add(key)
    }
    const load=Object.values(l.cargo).reduce<number>((n,v)=>n+(v??0),0)
    if(l.aid!==undefined&&(!int(l.aid)||l.aid>10||!w.abyss||l.foot||l.contract!==undefined||l.cargo.粮食!==6||Object.keys(l.cargo).length!==1))return false
    if(seats.length+Number(w.job.ride===l.id)>l.seats||load+bulkLoad>l.capacity||!!load!==(l.contract!==undefined||l.aid!==undefined))return false
    if(l.contract!==undefined){
      const c=b.contracts.find(c=>c.id===l.contract)
      if(!c||!c.sum||c.town!==l.to||c.a!==firm(l.to,2)||![firm(l.from,0),firm(l.from,1)].includes(c.b)||c.kind!=='运输'||c.state!=='有效'||escrow.has(c.id))return false
      escrow.add(c.id);pending+=c.sum
    }
  }
  for(const key of away.keys())if(!b.visitors![key].at&&!riders.has(key))return false
  if(b.contracts.some(c=>c.kind==='运输'&&c.state==='有效'&&!escrow.has(c.id)))return false
  return pending===b.cash.escrow&&(w.job.ride===undefined||ids.has(w.job.ride)&&w.job.act==='explore'&&!w.job.stay&&!w.job.survey)&&
    list(b.post,48)&&b.post.every(a=>list(a,3)&&int(a[0])&&int(a[1])&&mail(a[2],a[0],a[1]))
}
function facilities(r:Region,count:number){
  const move=r.relocation
  if(move!==undefined&&(!move||!int(move.to)||move.to>=count||!int(move.left)||!move.left||
    move.left>5000||!int(move.until)||typeof move.relief!=='boolean'))return false
  const aWork=r.industry
  const team=aWork?.faculty
  if(team!==undefined&&(!team||!int(team.day)||!int(team.education)||team.education>100||
    !numbers(team.members,12)||new Set(team.members).size!==team.members.length))return false
  if(aWork!==undefined&&(!aWork||!numbers(aWork.demand,trades.length)||aWork.demand.length!==trades.length||
    !aWork.demand.every(n=>n<=4)||!list(aWork.staff,trades.length)||aWork.staff.length!==trades.length||
    !aWork.staff.every(n=>n===-1||int(n))||!list(aWork.last,6)||!aWork.last.every(text)||
    !numbers(aWork.sites,32)||!aWork.sites.every(p=>p<cols*rows)||aWork.study>24||
    ![aWork.study,aWork.surveys,aWork.lastField,aWork.lastReport,aWork.tools,aWork.bought,aWork.previousOrders,aWork.previousImports].every(int)))return false
  const f=r.food
  if(f?.suspended!==undefined&&(f.abandoned===undefined||!numbers(f.suspended,6)||f.suspended.some(j=>j>=6)))return false
  if(f!==undefined&&(!f||![f.pressure,f.due,f.aid,f.hunted,f.gathered,f.fished,f.imports,f.departed].every(int)||
    f.pressure>rules.food.maxPressure||f.due>rules.population.limit||f.abandoned!==undefined&&!int(f.abandoned)))return false
  const g=r.upkeep,a=r.batches
  if(g!==undefined&&(!g||typeof g.power!=='boolean'||typeof g.signal!=='boolean'||g.blackout!==undefined&&(g.blackout!==true||g.power||g.signal)||
    ![g.road,g.houses,g.fleet,g.sewage].every(n=>int(n)&&n<=100)))return false
  if(a===undefined)return true
  if(!list(a,256)||!a.every(row=>list(row,4)&&row.length===4&&(row[0]==='鱼'||row[0]==='果蔬')&&
    int(row[1])&&row[1]>0&&row[1]<=10000&&int(row[2])&&row[2]<(row[0]==='鱼'?6:15)&&int(row[3])&&row[3]<count))return false
  // Older clients debit stock without updating the optional lot history.
  a.sort((one,two)=>two[2]-one[2])
  for(const k of ['鱼','果蔬'] as const){
    const excess=a.reduce((n,v)=>v[0]===k?n+v[1]:n,0)-(r.stock[k]??0)
    if(excess>0)debitFood(r,k,excess)
  }
  return true
}
export function validCivic(w:World,map:Network){
  const b=w.society.civic
  if(!b)return b===undefined&&w.job.ride===undefined&&w.job.arrival===undefined
  if(w.job.arrival!==undefined&&(w.job.arrival!==true||w.job.ride!==undefined||w.job.act!=='explore'||w.job.route.length!==1||
    !map.towns.some(t=>t.p===w.job.route[0])))return false
  if(b.version!==1||b.day!==w.society.day||![0,1,2].includes(b.mode)||
    ![b.serial,b.supply,b.turnover,b.losses,b.issued,b.resolved].every(int)||!list(b.regions,8)||b.regions.length!==map.towns.length)return false
  if(!books(b,w)||!governance(b)||!transit(b,w,map))return false
  if(b.lives&&dict(b.lives,rules.population.limit))for(const key of Object.keys(b.lives)){
    if(/^\d+$/.test(key)&&!b.workers[+key])delete b.lives[+key]
  }
  if(!validLives(b)||b.basins!==undefined&&!validBasins(b.basins))return false
  const ids=[...b.contracts,...b.cases,...b.lines].map(a=>a.id)
  if(new Set(ids).size!==ids.length||ids.some(id=>!id||id>b.serial))return false
  if(b.stall!==undefined&&(!b.stall||!int(b.stall.town)||b.stall.town>=b.regions.length||
    ![b.stall.sold,b.stall.units,b.stall.revenue].every(int)||b.stall.units>12))return false
  const k=b.knowledge,g=b.garden
  if(!k||!g||!numbers(k.cells,2048)||!numbers(k.roads,16)||!k.roads.every(i=>i<map.links.length)||!numbers(k.people,160)||
    !list(k.learned,320)||!k.learned.every(text)||!list(k.layers,32)||!k.layers.every(text)||!dict(k.locals,1800)||
    !Object.values(k.locals).every(a=>numbers(a,8))||!numbers(g.cut,48)||![g.seed,g.tools,g.water,g.manure].every(int)||!Number.isSafeInteger(g.fed))return false
  if(!Array.isArray(b.settlements)||!b.settlements.every(v=>v&&int(v.town)&&v.town<map.towns.length&&int(v.p)&&v.p<cols*rows&&int(v.homes)&&v.homes>=1&&
    int(v.empty)&&numbers(v.spur,18)&&v.spur.length>=1&&v.spur[v.spur.length-1]===v.p&&
    (v.id===undefined||int(v.id))&&
    (v.name===undefined||typeof v.name==='string'&&v.name.length>0&&v.name.length<=24)&&
    (v.people===undefined||int(v.people))&&
    (v.refugee===undefined||typeof v.refugee==='boolean')&&
    (v.wall===undefined||int(v.wall))&&
    (v.techEra===undefined||int(v.techEra)&&v.techEra<=6)&&
    (v.trained===undefined||int(v.trained))&&
    (v.alert===undefined||int(v.alert)&&v.alert<=100)&&
    (v.underSiege===undefined||typeof v.underSiege==='boolean')&&
    (v.fallen===undefined||typeof v.fallen==='boolean')&&
    (v.raidsRepelled===undefined||int(v.raidsRepelled))&&
    (v.kinds===undefined||Array.isArray(v.kinds)&&v.kinds.length===v.homes&&v.kinds.every(k=>typeof k==='string'&&k.length>0&&k.length<=24))&&
    (v.yards===undefined||Array.isArray(v.yards)&&v.yards.length===v.homes&&v.yards[0]===v.p&&new Set(v.yards).size===v.homes&&
      v.yards.every(p=>int(p)&&p<cols*rows))))return false
  return b.regions.every(r=>r&&r.tech<=10&&inventory(r.stock)&&inventory(r.depot)&&facilities(r,b.regions.length)&&list(r.companies,6)&&r.companies.length===sectors.length&&
    r.companies.every(c=>c&&typeof c.closed==='boolean'&&[c.staff,c.value,c.revenue,c.expense,c.wage].every(int)&&Number.isSafeInteger(c.owner)&&Number.isSafeInteger(c.profit))&&
    (r.order===-1||int(r.order)&&!!recipes[r.order])&&(r.crop===-1||int(r.crop)&&!!varieties[r.crop])&&
    [r.price,r.pollution,r.tech,r.wear,r.ore,r.trees,r.area,r.growth,r.health,r.fertile,r.work,r.stress,r.vacant,r.green,r.works,
      r.budget,r.orders,r.demand,r.outages,r.water,r.protected].every(int))
}
