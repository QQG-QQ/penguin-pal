import type {World} from './companionWorld'
import {activeMount,mountLoadFactor,mountSpeedFactor} from './worldAnimals'
import {personalVehicleSpecs,petPersonalVehicle} from './worldCivData'
import {civilization,nearTown} from './worldCivilization'
import {adjust,firm,fits,petPay,shopOpen} from './worldLedger'
import {calendar,dayLength,timeLabel} from './worldCalendar'
import {rules} from './worldClimate'
import {hourMs} from './worldEventData'
import {routeProfile,walkingSpeed} from './worldTravel'
import {basin,distance,island,regions,regionOf,terrain} from './worldMap'
import {modes,runFraction} from './worldTransit'
import {basinAt} from './worldBiosphere'

export type Pack={food:number;water:number;tent:number;pass?:boolean;outbound?:true}
export type March={offset:number;speed:number;arrival:number;paid?:number;flight?:number;vehicle?:string;fuel?:number}
type Job=World['job']
type Halt={at:number;until:number;label:string}
type Timetable={times:number[];stops:Halt[];sea:number;landing:number;effort:number}
const cache=new WeakMap<number[],{key:string;table:Timetable}>()
function timetable(seed:number,route:number[],start:number,m:Pick<March,'speed'|'offset'>){
  const {speed,offset}=m
  const local=(at:number)=>(at-offset*60000)%dayLength
  const nextHour=(at:number,h:number)=>at-local(at)+h*hourMs+(local(at)>=h*hourMs?dayLength:0)
  const key=[seed,start,speed,offset].join('/'),old=cache.get(route)
  if(old?.key===key)return old.table
  const {costs,lengths}=routeProfile(civilization(seed),route)
  const times=[start],stops:Halt[]=[]
  let at=start,effort=0,sea=0,landing=0,walked=0
  const stop=(until:number,label:string)=>{
    stops.push({at,until,label})
    at=until;walked=0
  }
  for(let i=1;i<route.length;i++){
    if(terrain(seed,route[i])==='ferry'){
      if(!sea){
        const a=nextHour(at,7),b=nextHour(at,17)
        stop(Math.min(a,b),'候船')
        sea=at
      }
      at+=Math.ceil((lengths[i]-lengths[i-1])*3600/modes[1].speed)
    }else{
      const step=Math.ceil((costs[i]-costs[i-1])*36000/speed)
      if(lengths[lengths.length-1]>4000&&(local(at)>=21*hourMs||local(at)<6*hourMs))stop(nextHour(at,6),'扎营过夜')
      else if(walked>=3*hourMs)stop(at+hourMs/2,'途中休息')
      at+=step;walked+=step;effort+=step
      if(sea&&!landing)landing=at
    }
    times.push(at)
  }
  const table={times,stops,sea,landing,effort}
  cache.set(route,{key,table})
  return table
}
export function arrivalTime(j:Job){
  return j.march?.arrival??j.start+(j.route.length-1)*(j.pace??390)
}
export function ferryLanding(w:World){
  const j=w.job
  if(!j.march||w.time>=j.march.arrival)return Infinity
  const {sea,landing}=timetable(w.seed,j.route,j.start,j.march)
  return sea&&w.time>=sea&&w.time<landing?landing:Infinity
}
export function retainFerryTicket(w:World){
  const j=w.job
  if(!j.march||!w.pack||w.time>=timetable(w.seed,j.route,j.start,j.march).sea)return
  if(regionOf(j.route[0])===island)w.pack.pass=true
  else w.pack.outbound=true
}
export function stepTimeAt(w:World,i:number){
  const j=w.job
  return j.march?timetable(w.seed,j.route,j.start,j.march).times[i]:j.start+i*(j.pace??390)
}
export function footPosition(w:Pick<World,'job'|'seed'|'time'>,at=w.time){
  const j=w.job,{route,start,march}=j,last=route.length-1
  if(!march){
    const pos=Math.max(0,(at-start)/(j.pace??390)),i=Math.min(last,Math.floor(pos))
    return {i,fraction:pos-i,rest:''}
  }
  if(at>=march.arrival)return {i:last,fraction:0,rest:''}
  const {times,stops}=timetable(w.seed,route,start,march)
  let i=0,hi=last
  while(i+1<hi){
    const mid=(i+hi)>>1
    if(times[mid]<=at)i=mid
    else hi=mid
  }
  const stop=stops.find(s=>s.at===times[i]),depart=stop?.until??times[i]
  const rest=stop&&at<depart?stop.label:''
  return {i,rest,fraction:rest?0:Math.max(0,(at-depart)/(times[i+1]-depart))}
}
export function planWalk(w:World,route:number[],flight=0):March{
  const {sky}=calendar(w)
  const load=Math.min(1,(w.bag.ore+w.bag.stone+w.bag.wood)/80)*mountLoadFactor(w)
  const bonus=w.built.includes('boardwalk')?.15:0
  const veh=petPersonalVehicle(w)
  const mount=mountSpeedFactor(w,sky)
  const need=veh?.fuelGood?Math.ceil(routeProfile(civilization(w.seed),route).metres/500):0
  const drive=veh&&route.length>1&&veh.speed>mount&&need<=(w.civ?.pet.vehicleFuel??0)&&!route.some(p=>terrain(w.seed,p)==='ferry')
  const rawSpeed=walkingSpeed(30,false,sky)*(8+bonus*10-load-(w.energy<36?1:0))*(drive?veh.speed:mount)
  const speed=Math.max(10,Math.min(drive?Math.round(50*veh.speed):50,Math.round(rawSpeed)))
  const offset=new Date(w.time).getTimezoneOffset()
  const table=timetable(w.seed,route,w.time,{speed,offset})
  return {offset,speed,arrival:table.times[route.length-1],...(flight?{flight}:{}),...(drive?{vehicle:veh.id}:{}),...(drive&&need?{fuel:need}:{})}
}
export function journeyVehicle(j:Job){
  const id=j.march?.vehicle
  return id?personalVehicleSpecs.find(v=>v.id===id):undefined
}
function fuelUsed(w:World,at:number){
  const {lengths,metres}=routeProfile(civilization(w.seed),w.job.route)
  return Math.floor((w.job.march?.fuel??0)*lengths[footPosition(w,at).i]/Math.max(1,metres))
}
export function validJourney(w:World){
  const {job:j,pack}=w,m=j.march
  const bounded=(n:number,cap:number)=>Number.isSafeInteger(n)&&n>=0&&n<=cap
  if(pack!==undefined&&(!pack||!bounded(pack.food,120)||!bounded(pack.water,120)||!bounded(pack.tent,30)||
    pack.pass!==undefined&&typeof pack.pass!=='boolean'||pack.outbound!==undefined&&(pack.outbound!==true||!pack.pass)))return false
  if(j.resupply!==undefined&&(j.resupply!==true||!['wood','trade','forage','rest'].includes(j.act)))return false
  if(m===undefined)return true
  const vehicle=journeyVehicle(j)
  if(m?.vehicle!==undefined&&(!vehicle||w.time<m.arrival&&vehicle.id!==w.civ?.pet.vehicleId))return false
  const top=vehicle?Math.round(50*vehicle.speed):50
  if(!m||!bounded(Math.abs(m.offset),840)||!Number.isSafeInteger(m.offset)||!bounded(m.speed,top)||m.speed<10||!bounded(m.arrival,j.end)||m.arrival<j.start||
    (m.flight!==undefined)!==!!j.survey||m.flight!==undefined&&(!bounded(m.flight,dayLength)||!m.flight||m.arrival+m.flight!==j.end)||
    (m.paid!==undefined)!==!!j.ride||!!vehicle?.fuelGood!==(m.fuel!==undefined)||
    m.fuel!==undefined&&(!m.fuel||!bounded(m.fuel,100)||m.fuel!==Math.ceil(routeProfile(civilization(w.seed),j.route).metres/500)))return false
  if(m.fuel&&m.fuel-fuelUsed(w,w.time)>(w.civ?.pet.vehicleFuel??0))return false
  if(j.ride){
    const line=w.society.civic?.lines.find(l=>l.id===j.ride)
    if(!line||m.arrival>=line.depart||j.route[j.route.length-1]!==civilization(w.seed).towns[line.from]?.p||
      ![modes[line.mode].cost,modes[line.mode].cost-1].includes(m.paid!))return false
  }
  const table=timetable(w.seed,j.route,j.start,m)
  return m.arrival===table.times[j.route.length-1]&&m.arrival-j.start<30*dayLength
}
function provisions(w:World,town:number,need:number,nights:number,cost:{fee:number;reserved:Partial<World['bag']>}){
  const pack=w.pack??{food:0,water:0,tent:0}
  const meals=Math.max(0,need-pack.food),water=Math.max(0,need-pack.water)
  const spare=Math.max(0,w.bag.fruit-(cost.reserved.fruit??0))
  const fruit=Math.min(spare,Math.ceil(meals/2)),fish=Math.min(w.bag.fish,Math.ceil((meals-fruit*2)/3))
  const buy=Math.max(0,meals-fruit*2-fish*3),tent=nights>pack.tent
  const b=w.society.civic!,garden=b.garden,r=b.regions[town]
  const own=town===0?Math.min(Math.ceil(water/3),garden.water):0
  const bottles=Math.ceil(water/3)-own
  const stock={粮食:-buy,水:-bottles}
  if(tent&&w.bag.wood<(cost.reserved.wood??0)+2)return '缺少搭帐篷的木材'
  const balance=w.bag.coin-(cost.reserved.coin??0)-cost.fee
  if(balance<0||w.bag.coin!==b.cash.pet)return '旅费不足'
  if((buy||bottles)&&(!r||!shopOpen(r)||!fits(w.society,town,stock)))return '沿途缺少口粮或饮水'
  const sum=buy*(r?.price??0)+bottles
  if(sum>balance)return '沿途缺少口粮或饮水'
  if(cost.fee&&!petPay(w,firm(0,5),cost.fee,'售票'))return '渡轮停航'
  if(sum&&!petPay(w,firm(town,2),sum,'零售'))return '旅费不足'
  if(buy||bottles)adjust(w.society,town,stock)
  garden.water-=own
  w.bag.fruit-=fruit;w.bag.fish-=fish
  pack.food+=fruit*2+fish*3+buy
  pack.water+=(own+bottles)*3
  if(tent){pack.tent+=12;w.bag.wood-=2}
  w.pack=pack
}
const portions=(ms:number)=>Math.floor((ms+3*hourMs)/(6*hourMs))
export function prepare(w:World,route:number[],m:March,ride=0,reserved:Partial<World['bag']>={}){
  const table=timetable(w.seed,route,w.time,m)
  const duration=m.arrival-w.time+(m.flight??0)+ride,needed=portions(duration)
  if(duration>9*dayLength||(m.flight??0)>dayLength)return '路途太远，得分段走'
  if(table.effort>hourMs&&w.energy<24)return '体力不足，休息后再出发'
  if(!needed&&!table.sea&&!m.flight)return
  const town=route[0]===w.home?0:nearTown(civilization(w.seed),route[0])
  const homeward=distance(w.home,route[route.length-1])<distance(w.home,route[0])
  const reserve=homeward||m.flight?0:needed+1
  const returning=regionOf(route[0])===island
  const fee=table.sea?modes[1].cost*(returning?Number(!w.pack?.pass):w.pack?.outbound?0:2):0
  if(table.sea&&calendar(w).sky===5)return '雷雨停航'
  if(m.flight&&!w.bag.wood)return '热气球燃料不足'
  const nights=table.stops.filter(s=>s.label==='扎营过夜').length
  const result=provisions(w,town,needed+reserve,nights,{fee,reserved})
  if(!result&&table.sea&&w.pack){
    w.pack.pass=!returning
    delete w.pack.outbound
  }
  if(!result&&m.flight)w.bag.wood--
  return result
}
export function fieldWater(w:World,p:number){
  const water=basin(w.seed,p),b=basinAt(w.society,p)
  if(!b||b.water<=4||water.groundwater<.3&&!water.stream&&!water.lake)return false
  const pack=w.pack??={food:0,water:0,tent:0}
  if(pack.water>=36)return false
  const units=Math.min(6,b.water-4)
  b.water-=units
  pack.water+=3*units
  return true
}
export function travelCost(w:World,until:number){
  const j=w.job,m=j.march
  if(!m)return false
  const end=j.ride?until:Math.min(until,m.arrival+(m.flight??0))
  if(w.time>=end)return false
  const table=timetable(w.seed,j.route,j.start,m)
  const quarter=hourMs/4
  let fuel=0
  if(m.fuel&&w.civ&&w.time<m.arrival){
    fuel=fuelUsed(w,end)-fuelUsed(w,w.time)
    w.civ.pet.vehicleFuel=Math.max(0,w.civ.pet.vehicleFuel-fuel)
  }
  const start=Math.floor((w.time-j.start)/quarter)+1
  const last=Math.floor((end-j.start)/quarter)
  for(let k=start;k<=last;k++){
    const t=j.start+k*quarter
    const halt=table.stops.find(s=>s.at<t&&s.until>=t)
    if(halt?.label==='扎营过夜'&&t-quarter<=halt.at&&w.pack?.tent)w.pack.tent--
    const eat=portions(k*quarter)>portions((k-1)*quarter)
    const fed=eat&&w.pack&&w.pack.food>0&&w.pack.water>0
    if(fed&&w.pack){w.pack.food--;w.pack.water--}
    const active=!halt&&!m.flight&&t<=m.arrival
    const change=(fed?22:eat?-5:0)+(active?-1:halt?1:0)
    w.energy=Math.min(100,Math.max(0,w.energy+change))
  }
  return fuel>0||last>=start
}
export function journeyInfo(w:World){
  const j=w.job,map=civilization(w.seed),{i,fraction,rest}=footPosition(w)
  const {metres,lengths}=routeProfile(map,j.route),bus=w.society.civic?.lines.find(l=>l.id===j.ride)
  const to=j.route[j.route.length-1],arrival=arrivalTime(j)
  const boarded=bus&&w.time>=bus.depart
  const end=bus?bus.depart+Math.ceil(bus.duration/hourMs)*hourMs+bus.delay:j.survey?j.end:arrival
  const destination=bus?map.towns[bus.to].name:j.survey?'野外考察往返':regions[regionOf(to)].name
  const mount=activeMount(w),vehicle=journeyVehicle(j)
  const mode=boarded?modes[bus.mode].name+(bus.held?' · 暂停通行':''):rest||
    (w.time>=arrival?bus?'候车':j.survey?'热气球':'已到达':terrain(w.seed,j.route[i+1])==='ferry'?'渡轮':vehicle?vehicle.name:bus?'步行到站':mount?'骑乘'+mount.nick:'步行')
  const leg=bus?bus.metres??routeProfile(map,bus.track??map.links[bus.link].route).metres:
    (j.march?.flight??0)*rules.travel.balloonKph/3600
  const progress=bus?runFraction(w.time,bus):leg?Math.max(0,Math.min(1,(w.time-arrival)/(end-arrival))):0
  const total=metres+leg
  const done=lengths[i]+((lengths[i+1]??lengths[i])-lengths[i])*fraction+leg*progress
  const day=new Date(end)
  const eta=bus?.held?'等待通行':day.getMonth()+1+'月'+day.getDate()+'日 '+timeLabel(end)
  const ticket=bus?map.towns[bus.from].name+' · '+timeLabel(bus.depart)+' '+modes[bus.mode].name:undefined
  return {mode,destination,eta,total,done,away:w.time<end||!!bus,rest,ticket}
}
