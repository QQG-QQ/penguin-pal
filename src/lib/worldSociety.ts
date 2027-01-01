import {civilDay} from './worldDevelopment'
import {discovery,specialist,trades} from './worldTrades'
import {interests,localFestival} from './worldCommunity'
import {availableFood,civilJobs,civilSites,firm,foodReserve,office,person,shopOpen,stock,transfer,type Civic} from './worldLedger'
import {modes,pack,position} from './worldTransit'
import {routeProfile,street,walkDuration,walkingSpeed,walkIndex} from './worldTravel'
import {closures,disaster,dutyAt,hourMs,type EventBook} from './worldEventData'
import {calendar,dayLength} from './worldCalendar'
import {rules} from './worldClimate'
import {civilization,locality,nearTown,openLand,wilderness,type Census,type Network} from './worldCivilization'
import {environment} from './worldNature'
import {cols,distance,noise,path,rows,sightAt,sites,terrain,xOf,yOf} from './worldMap'
import {neighbors} from './worldRegions'
import {designFor} from './worldInteriors'
import {cityLots,companyKind,develop,facilities,facility,initialCity,kindMatches,service,validCity,type District} from './worldTown'
import {migrate,profile,startRegistry,validRegistry,vitalDay,type Registry} from './worldPopulation'
import {abyssDay,ensureAbyss} from './worldAbyss'
import {ensureCiv,stepCivDay} from './worldCivSim'
import {ensureTectonics,stepTectonicsDay,tectonicBlocked} from './worldTectonics'
import {stepRanchDay} from './worldAnimals'
import type {World} from './companionWorld'

export type Society={
  civic?:Civic;registry?:Registry
  day:number;counts:Census[];homes:number[];moving:{id:number;to:number}|null
  bonds:number[];history:{day:number;text:string}[];protectedDays:number;traded:number
}
type SocietyWorld=Pick<World,'seed'|'time'|'society'|'events'|'weather'|'clock'>&Partial<Pick<World,'friends'|'stamp'|'home'|'abyss'|'civ'|'tectonics'|'scars'|'bag'|'built'|'customBuilds'|'customPlots'|'landmarkMods'|'animals'>>
type RoadStop=[tile:number,from:number,until:number]
export type Attendance={
  day:number;hour:number;sky:number;roads:RoadStop[];trails:number[];rest:number[]
  returning:Record<number,[tile:number,at:number]>
  work:Record<number,[town:number,sector:number,hours:number]>;lessons:Record<number,number>
}
export function validAttendance(s:Society){
  const a=s.civic?.attendance
  if(a===undefined)return true
  const int=(n:number,max:number)=>Number.isSafeInteger(n)&&n>=0&&n<=max
  const key=(n:number)=>int(n,s.registry!.next-1)
  const keys=(l:number[])=>Array.isArray(l)&&l.length<=rules.population.limit&&l.every(key)&&new Set(l).size===l.length
  const dict=(v:object)=>v&&typeof v==='object'&&!Array.isArray(v)&&keys(Object.keys(v).map(Number))&&Object.keys(v).every(k=>String(Number(k))===k)
  return !!a&&!!s.registry&&a.day===s.day&&int(a.hour,23)&&int(a.sky,7)&&keys(a.trails)&&keys(a.rest)&&
    Array.isArray(a.roads)&&a.roads.length<=96&&a.roads.every(r=>Array.isArray(r)&&r.length===3&&
      int(r[0],cols*rows-1)&&int(r[1],r[2])&&int(r[2],8640000000000000))&&
    dict(a.returning)&&Object.values(a.returning).every(r=>Array.isArray(r)&&r.length===2&&int(r[0],cols*rows-1)&&int(r[1],8640000000000000))&&
    dict(a.work)&&Object.values(a.work).every(r=>Array.isArray(r)&&r.length===3&&int(r[0],s.counts.length-1)&&int(r[1],5)&&int(r[2],24))&&
    dict(a.lessons)&&Object.values(a.lessons).every(n=>int(n,744))
}
function attendance(w:SocietyWorld):Attendance{
  const b=w.society.civic!,a=b.attendance,day=w.society.day
  if(a?.day===day)return a
  const lessons=a?.day===day-1&&new Date(day*dayLength).getUTCDate()!==1?a.lessons:{}
  return b.attendance={day,hour:0,sky:calendar(w).sky,roads:[],trails:[],rest:[],work:{},lessons,returning:{}}
}
export function releaseRoad(w:SocietyWorld,p:number,from:number){
  if(!w.society.civic||from>=w.time)return
  const {roads}=attendance(w)
  roads.push([p,from,w.time])
  if(roads.length>96)roads.shift()
}
export function endDuty(w:SocietyWorld,key:number){
  if(!w.society.civic)return
  const {rest}=attendance(w)
  if(!rest.includes(key))rest.push(key)
}
const {economy,travel}=rules
const events=['平年','洪水','干旱','丰收']
export function birth(map:Network,id:number){
  if(id<2||map.towns.length===1)return 0
  if(id===20)return Math.max(0,map.links.find(e=>e.sea)?.a??0)
  return 1+(id-2)%(map.towns.length-1)
}
export function foundSociety(seed:number,day:number):Society{
  const map=civilization(seed)
  const counts=map.towns.map(t=>({people:Math.round(t.capacity*.82),stores:65,event:'平年' as const,farms:Math.ceil(t.soils*8)}))
  const s:Society={day,counts,homes:neighbors.map((_,i)=>birth(map,i)),moving:null,bonds:neighbors.map(()=>0),
    history:[],protectedDays:0,traded:0}
  initializeTowns(s,map)
  return s
}
export function initializeTowns(s:Society,map:Network){
  for(const [i,c] of s.counts.entries())c.city??=initialCity(map.layout.districts[i],c.people)
  s.registry??=startRegistry(map.seed,s)
}
export function validSociety(s:Society,map:Network){
  const valid=(n:number,max:number)=>Number.isInteger(n)&&n>=0&&n<=max
  const ids=(a:number[],max:number)=>Array.isArray(a)&&a.length===neighbors.length&&a.every(n=>valid(n,max))
  const town=(n:number)=>valid(n,map.towns.length-1)
  if(!s||!valid(s.day,100000000)||!valid(s.traded,Number.MAX_SAFE_INTEGER)||!valid(s.protectedDays,s.day)||
    !ids(s.homes,map.towns.length-1)||!ids(s.bonds,1000)||!Array.isArray(s.counts)||s.counts.length!==map.towns.length)return false
  if(s.moving){
    const {id,to}=s.moving
    if(!valid(id,neighbors.length-1)||id<2||!town(to)||!connection(map,s.homes[id],to,false))return false
  }else if(s.moving!==null)return false
  return s.counts.every((c,i)=>valid(c.people,5000)&&valid(c.stores,200)&&valid(c.farms,512)&&events.includes(c.event)&&
    (c.city===undefined||validCity(c.city,map.layout.districts[i])))&&
    (s.registry===undefined?s.counts.reduce((n,c)=>n+c.people,0)<=rules.population.limit:validRegistry(s))&&
    Array.isArray(s.history)&&s.history.length<=economy.history&&s.history.every((e,i)=>
      valid(e.day,s.day)&&(!i||s.history[i-1].day<e.day)&&typeof e.text==='string'&&e.text.length<=96)
}
function seasonDay(map:Network,s:Society,i:number,book?:EventBook){
  const t=map.towns[i],c=s.counts[i]
  const weather=noise(map.seed+t.p,Math.floor(s.day/5))
  const growing=.5+.5*Math.cos(((s.day-173)/365.2425)*2*Math.PI)
  const water=t.water*.48+weather*.52-.14*growing
  const hazard=book?disaster(book,i):water>.86?'洪水':water<.29?'干旱':undefined
  c.event=hazard??(growing>.72&&water>.6?'丰收':'平年')
  const plan=map.layout.districts[i]
  const waterworks=service(plan,c,'水井')+service(plan,c,'水塔')
  const loss=c.event==='洪水'?16-4*service(plan,c,'排水站'):c.event==='干旱'?Math.max(1,12-2*waterworks):0
  if(s.civic){
    c.stores=Math.max(0,c.stores-Math.ceil(loss/3))
    const r=s.civic.regions[i],short=availableFood(s,i)<foodReserve(s,i)
    const need=Math.ceil(t.soils*c.people/9)+(short?Math.ceil(c.people/20):0)
    c.farms=c.people?Math.max(c.farms,r.area,Math.min(512,Math.max(1,need))):0
    return
  }
  const yieldToday=c.people?t.resource*(6+growing*9)+c.farms*.27+(c.event==='丰收'?6:0):0
  const deficit=Math.floor(yieldToday-6*c.people/t.capacity-loss)
  const storage=Math.min(200,135+15*service(plan,c,'粮仓')+12*service(plan,c,'货栈'))
  c.stores=Math.min(storage,Math.max(0,c.stores+deficit))
  c.farms=Math.max(c.people?1:0,Math.min(512,Math.round(t.soils*c.people/12)))
}
const unitSupply=(c:Census)=>Math.min(1,c.stores/120)
function connection(map:Network,from:number,to:number,sea:boolean){
  return map.links.find(e=>e.sea===sea&&(e.a===from&&e.b===to||e.a===to&&e.b===from))
}
function impassable(map:Network,index:number,book?:EventBook,departure=Infinity){
  const route=book?.routes[index]??map.links[index].route
  return closures(book).some(e=>e.start<=departure&&(e.link===index||route.includes(e.p)))
}
function exchange(map:Network,s:Society,book?:EventBook){
  let worst=.28,from=-1,to=-1
  for(const [i,e] of map.links.entries()){
    if(impassable(map,i,book))continue
    const a=s.counts[e.a],b=s.counts[e.b]
    const quantity=Math.trunc((a.stores-b.stores)/(e.sea?6:11))
    a.stores-=quantity;b.stores+=quantity;s.traded+=Math.abs(quantity)
    const gap=unitSupply(a)-unitSupply(b)
    if(e.sea||Math.abs(gap)<=worst)continue
    worst=Math.abs(gap)
    from=gap>0?e.b:e.a;to=gap>0?e.a:e.b
  }
  if(from<0)return ''
  const n=Math.min(s.counts[from].people-12,Math.ceil(s.counts[from].people*economy.moveRate))
  if(n<=0)return ''
  const busy=new Set(book?.active.flatMap(e=>e.crew.map(d=>d.key)))
  const moved=migrate(s,from,to,n,busy)
  if(!moved)return ''
  return map.towns[from].name+'有'+moved+'人迁往'+map.towns[to].name+
    (s.moving?'，包括'+profile(s,s.moving.id).name:'')
}
function advanceDay(map:Network,s:Society,friends?:number[],book?:EventBook,weather?:World['weather'],home?:number,abyss?:World['abyss'],host?:Pick<World,'seed'|'home'|'built'|'customBuilds'|'customPlots'|'landmarkMods'|'civ'|'tectonics'|'scars'|'time'|'bag'|'society'|'abyss'|'animals'>){
  const returning=overnight(map,s,book)
  if(s.moving&&s.civic){
    const key=s.registry!.rows[s.moving.id][0]
    if(s.civic.visitors?.[key]||s.civic.lines.some(l=>l.riders.includes(key)||l.guests?.includes(key)))s.moving=null
  }
  if(s.moving){
    const link=connection(map,s.homes[s.moving.id],s.moving.to,false)
    if(link&&impassable(map,map.links.indexOf(link),book))s.moving=null
  }
  if(s.moving){
    const {id,to}=s.moving
    s.counts[s.homes[id]].people--;s.counts[to].people++
    s.homes[id]=to;s.registry!.rows[id][3]=to
  }
  s.moving=null;s.day++
  const notes:string[]=[]
  for(let i=0;i<s.counts.length;i++){
    const before=s.counts[i].event
    seasonDay(map,s,i,book)
    const c=s.counts[i]
    if(c.event!==before&&c.event!=='平年')notes.push(map.towns[i].name+'出现'+c.event)
  }
  if(!s.civic)for(const [i,c] of s.counts.entries()){
    const changed=develop(map.layout.districts[i],c,s.day)
    if(changed)notes.unshift(map.towns[i].name+changed)
  }
  const census=host?.civ&&s.counts.map(c=>({people:c.people,births:0,deaths:0}))
  notes.unshift(...vitalDay(map,s,friends,census,book?.bonds,host?.civ))
  if(s.civic)civilDay(map,s,book,weather,host)
  if(abyss&&home!==undefined)abyssDay(map,s,home,abyss,friends,host,census)
  if(host?.civ)stepCivDay(map,s,abyss,host,census)
  if(host)stepTectonicsDay(map,s,abyss,host.civ,host)
  if(host?.animals){
    const season=Math.floor(((new Date(s.day*dayLength).getUTCMonth()+10)%12)/3)
    stepRanchDay(host,s.day*dayLength,season)
  }
  if(s.civic?.attendance)attendance({seed:map.seed,society:s,time:s.day*dayLength,weather}).returning=returning
  const migration=s.civic?'':exchange(map,s,book)
  if(migration)notes.unshift(migration)
  if(!s.civic||s.day%7===0)for(const [i,t] of s.homes.entries()){
    const friend=(i+1)%neighbors.length
    const met=s.civic?.lives?.[s.registry!.rows[i][0]]?.met===s.registry!.rows[friend][0]
    const change=t!==s.homes[friend]?-1:met?5:1
    s.bonds[i]=Math.max(0,Math.min(1000,s.bonds[i]+change))
  }
  if(s.counts[0].stores>=30)s.protectedDays++
  if(s.day%30===0)notes.push('各地共 '+s.counts.reduce((n,c)=>n+c.people,0)+' 人，保护累计 '+s.protectedDays+' 天')
  if(notes.length)s.history.push({day:s.day,text:notes.slice(0,3).join('。').slice(0,96)})
  if(s.history.length>economy.history)s.history.splice(0,s.history.length-economy.history)
}
export function progressSociety(w:SocietyWorld,at:number){
  const s=w.society,day=calendar({time:at}).day
  if(day<=s.day)return false
  if(day-s.day>economy.catchup){
    s.day=day-economy.catchup
    s.history.push({day:s.day,text:'长期空缺，按近两年逐日恢复。'})
  }
  const map=civilization(w.seed)
  initializeTowns(s,map)
  const abyss=w.home!==undefined?ensureAbyss(w as Pick<World,'seed'|'society'|'home'|'abyss'>):w.abyss
  if(w.home!==undefined){
    ensureCiv(w as Pick<World,'seed'|'society'|'abyss'|'civ'>)
    ensureTectonics(w as Pick<World,'seed'|'society'|'tectonics'>)
  }
  const live=w.clock&&w.weather?calendar({...w,time:at}).weather:undefined
  const weather=w.clock?live&&{...live,at}:w.weather
  const host=w.home!==undefined&&w.built?w as Pick<World,'seed'|'home'|'built'|'customBuilds'|'customPlots'|'landmarkMods'|'civ'|'tectonics'|'scars'|'time'|'bag'|'society'|'abyss'|'animals'>:undefined
  while(s.day<day)advanceDay(map,s,w.friends,w.events,weather,w.home,abyss,host)
  return true
}
export function landUse(w:SocietyWorld,x:number,y:number){
  const c=environment(w.seed,x,y)
  return locality(civilization(w.seed),w.society.counts,c)
}
type Journey={out:number[];start:number;end?:number;purpose:string;move:boolean;indoors?:boolean;work?:boolean}
const schedules=new WeakMap<Society,Map<string,Journey>>()
function plansFor(s:Society){
  let plans=schedules.get(s)
  if(!plans)schedules.set(s,plans=new Map())
  if(plans.size>=96)plans.delete(plans.keys().next().value!)
  return plans
}
function append(a:number[],b:number[]){
  return a.length&&b.length&&a[a.length-1]===b[0]?[...a,...b.slice(1)]:[]
}
export function residence(map:Network,town:number,id:number){
  const t=map.towns[town],houses=map.layout.districts[town].homes
  if(!town&&id<2)return [sites.visit,sites.craft][id]
  return houses[id%Math.min(houses.length,2)]??t.lots[id%t.lots.length]
}
function walk(map:Network,from:number,to:number,tectonics?:World['tectonics']){
  for(const {paths} of map.layout.districts){
    const a=paths.get(from),b=paths.get(to)
    if(!a||!b)continue
    const route=street(a,b)
    if(!tectonics?.mods.length||!route.some(p=>tectonicBlocked({tectonics},p)))return route
  }
  return path(map.seed,from,to,[],p=>map.layout.land.get(p)?.street!==false&&openLand(map.seed,p)&&(!tectonics?.mods.length||!tectonicBlocked({tectonics},p)))
}
function travelRoute(map:Network,from:number,to:number,id:number,options:{book?:EventBook;bySea?:boolean}){
  const {book,bySea=false}=options
  const link=connection(map,from,to,bySea)
  if(!link)return []
  const index=map.links.indexOf(link)
  const route=book?.routes[index]??link.route
  const leg=link.a===from?route:route.slice().reverse()
  const first=walk(map,residence(map,from,id),map.towns[from].p)
  const last=walk(map,map.towns[to].p,residence(map,to,id))
  return append(append(first,leg),last)
}
const staff=['护林员','科研员']
const visitors=[...staff,'探险家','摄影师']
function fieldVisit(map:Network,home:number,id:number,day:number,role:string){
  const permitted=staff.includes(role)?1:2
  const start=noise(map.seed+id,day)*6.28
  if(staff.includes(role)||role==='探险家'){
    const nearby=[...sightAt.values()].filter(a=>distance(home,a.p)<110&&![2,6,10,11].includes(a.area))
    const cave=nearby[Math.floor(noise(day,id)*nearby.length)]
    if(cave){
      const route=path(map.seed,home,cave.p,[],p=>map.layout.land.get(p)?.street!==false&&
        wilderness(environment(map.seed,xOf(p),yOf(p)))>=permitted)
      if(route.length&&route.length<155)return route
    }
  }
  for(let k=0;k<6;k++){
    const angle=start+k*1.04
    const x=xOf(home)+Math.round(58*Math.cos(angle)),y=yOf(home)+Math.round(58*Math.sin(angle))
    if(x<2||x>=cols-2||y<2||y>=300)continue
    const p=y*cols+x
    if(terrain(map.seed,p)!=='grass')continue
    const route=path(map.seed,home,p)
    if(route.length&&route.length<155&&route.every(q=>map.layout.land.get(q)?.street!==false&&wilderness(environment(map.seed,xOf(q),yOf(q)))>=permitted))return route
  }
  return []
}
const workplace:Record<string,string>={
  ...Object.fromEntries(civilJobs.map((role,i)=>[role,civilSites[i]])),银行职员:'银行',车站职员:'车站',
  学生:'学校',教师:'学校',面包师:'面包店',铁匠:'冶炼厂',矿工:'冶炼厂',农户:'粮仓',磨坊主:'磨坊',
  科研员:'科研站',天文学家:'图书馆',退休居民:'公园',木匠:'木工坊',船长:'船坞',渔夫:'鱼市',
  钟表匠:'钟楼',护林员:'巡防所',摄影师:'剧院',医生:'医院',草药师:'诊所',摆渡人:'车站',编织师:'杂货铺',
  陶工:'货栈',牧场主:'粮仓',果农:'菜市场',养蜂人:'公园',探险家:'图书馆'
}
const dedicated:Record<string,string>={
  法官:'法院',律师:'律师事务所',警察:'警察局',环保员:'环境监管局',金融监管员:'金融监管局',救援员:'应急中心'
}
const shifts:Record<string,string[]>={
  农户:['农场'],工人:['装配厂','回收站'],车站职员:['物流中心'],银行职员:['证券交易所'],行政员:['通信站']
}
function assignment(map:Network,s:Society,town:number,role:string,key:number){
  const plan=map.layout.districts[town],c=s.counts[town]
  const sites=shifts[role],site=dedicated[role]??(sites&&sites[Math.floor(noise(key,town+61)*(sites.length+1))])
  if(site){
    const p=facility(plan,c,site)
    if(p!==undefined)return {kind:site,p}
  }
  const specialistId=s.civic?.regions[town].industry?.staff.indexOf(key)??-1
  const place=trades[specialistId]?.place??workplace[role]
  const kind=role==='工人'||place==='工坊'?plan.parcels[7]?.kind:role==='商人'?companyKind(map.towns[town]):place
  if(kind==='学校'){
    const schools=facilities(plan,c,'学校')
    if(schools.length)return {kind,p:schools[key%schools.length]}
  }
  const p=facility(plan,c,kind)
  if(p!==undefined)return {kind,p}
  const other=role==='商人'?'杂货铺':role==='科研员'?'图书馆':''
  const sector=s.civic?.workers[key]?.[0]
  const fallback=sector===1?plan.parcels[7]?.kind:sector===3?'公所':sector===5?'车站':''
  if(!other&&fallback)return {kind:fallback,p:facility(plan,c,fallback)}
  return {kind:other,p:other?facility(plan,c,other):undefined}
}
function shift(day:number,key:number,kind:string){
  const weekday=(day+4)%7,offset=noise(day+107,key)
  const classDay=kind==='学校',office=kind.endsWith('公司')
  if((classDay||office)&&(weekday===0||weekday===6))return
  const [open,close]=designFor(kind)?.hours??[6,21]
  const start=Math.max(open,(classDay?7:office?8:6)+offset*(classDay||office?1:4))
  return {start,end:Math.min(close,(classDay?16:office?17:16)+noise(day,key+7)*2)}
}
export type LocalPerson={p:number;q:number;fraction:number;key:number;age:number;sick:boolean;role:string;inside?:number;elapsed:number;survey?:number;working?:boolean;task?:string}
export function fieldDay(s:Society,town:number){
  const r=s.civic?.regions[town]
  return !!r&&s.day%30===town&&s.counts[town].event==='平年'&&specialist(r,'测绘员')>=0
}
type Passenger=Pick<LocalPerson,'key'|'age'|'sick'|'role'>
type Frame={map:Network;now:number;midnight:number;sky:number;stops:RoadStop[];festival:boolean}
function frame(w:SocietyWorld):Frame{
  const a=w.society.civic?.attendance,stops=(a?.roads??[]).slice(),date=calendar(w)
  for(const e of closures(w.events))stops.push([e.p,e.start,Infinity])
  for(const mod of w.tectonics?.mods??[]){
    if(mod[1]==='lava'||mod[1]==='volcano'||mod[1]==='lake')stops.push([mod[0],mod[3]*dayLength,Infinity])
  }
  return {map:civilization(w.seed),now:w.time,midnight:new Date(w.time).setHours(0,0,0,0),
    sky:a?.sky??date.sky,stops,festival:!!date.festival}
}
function leg(f:Frame,route:number[],kph:number,start:number,until=f.now){
  const {map,stops}=f,duration=walkDuration(map,route,kph)
  let elapsed=until-start,waiting=false
  if(stops.length&&elapsed>=0){
    const {costs}=routeProfile(map,route)
    const blocks=stops.map(([p,from,to])=>({i:route.indexOf(p),from,to})).filter(a=>a.i>0)
    blocks.sort((a,b)=>a.i-b.i||a.from-b.from)
    for(const {i,from,to} of blocks){
      const safe=Math.max(from,start+Math.ceil(costs[i-1]*3600/kph))
      if(until<safe||to<=safe||start+Math.ceil(costs[i]*3600/kph)<=from)continue
      const delay=Math.min(until,to)-safe
      elapsed-=delay;start+=delay
      if(until<to){waiting=true;break}
    }
  }
  const index=walkIndex(map,route,elapsed,kph),j=Math.floor(index)
  return {p:route[j],q:route[j+1]??route[j],fraction:index-j,elapsed:(elapsed-duration)/1000,waiting,j}
}
function travelDay(f:Frame,who:Passenger,plan:Journey){
  const {out,move,purpose,indoors,work}=plan,home=out[0],kph=move?modes[0].speed:walkingSpeed(who.age,who.sick,f.sky)
  const start=f.midnight+plan.start*hourMs-(work?walkDuration(f.map,out,kph):0)
  const back=move?Infinity:f.midnight+(plan.end??20.5)*hourMs
  if(f.now<start||out.length===1)return atHome(home)
  if(f.now>back+hourMs&&!f.stops.length&&routeProfile(f.map,out).effort*7200/kph<f.now-back)return atHome(home)
  const a=leg(f,out,kph,start,Math.min(back,f.now))
  if(f.now>back){
    const b=leg(f,out.slice(0,a.j+1).reverse(),kph,back)
    if(b.elapsed>=0)return atHome(home)
    return {...b,task:b.waiting?'等待道路恢复':'回家',inside:undefined,working:false}
  }
  const there=a.elapsed>=0
  const task=a.waiting?'等待道路恢复':there?(move?'安家':purpose):work?(who.role==='学生'?'上学途中':'上班途中'):purpose
  return {...a,task,inside:indoors&&there?a.p:undefined,working:!!work&&there}
}
function atHome(home:number){
  return {p:home,q:home,fraction:0,inside:home,elapsed:120,task:'休息',working:false}
}
function homesAt(s:Society,map:Network,town:number){
  const c=s.counts[town]
  if(!c?.city)return []
  const occupied=c.city.levels.length-(c.vacant??0)
  const plan=map.layout.districts[town]
  const seen=new Set<number>(),out:number[]=[]
  for(const a of cityLots(plan,c.city)){
    if(a.removed||a.hp<=0||(a.index>=occupied&&a.index<plan.parcels.length))continue
    if(!kindMatches(a.kind,'民居')&&a.kind!=='茅草屋')continue
    if(seen.has(a.p))continue
    seen.add(a.p);out.push(a.p)
  }
  return out
}
function localHome(homes:number[],who:ReturnType<typeof profile>){
  if(!homes.length)return undefined
  const family=who.age<18&&who.parent>=0?who.parent:who.key
  return homes[family%homes.length]
}
export function residentHome(w:SocietyWorld,town:number,key:number){
  const s=w.society,map=civilization(w.seed),id=s.registry!.rows.findIndex(r=>r[0]===key&&r[3]===town&&r[5]>=0)
  if(id<0)return
  return id<neighbors.length?residence(map,town,id):localHome(homesAt(s,map,town),profile(s,id))
}
function interrupted(w:SocietyWorld,f:Frame,who:Passenger,town:number,home:number){
  const {key}=who,b=w.society.civic
  const ride=b?.lines.find(l=>l.riders.includes(key)||l.guests?.includes(key))
  const kph=walkingSpeed(who.age,who.sick,f.sky),stop=f.map.towns[town].p
  if(ride){
    const guest=ride.guests?.includes(key)
    const task=ride.foot?(guest?'结伴徒步返乡':'结伴徒步迁居'):guest?'乘车出行':'乘车迁居'
    if(ride.depart<=f.now)return {...position({...w,stamp:w.stamp??w.time},f.map,ride),task,elapsed:0,inside:undefined,aboard:!ride.foot}
    const origin=ride.boarding?.find(a=>a[0]===key)?.[1]??home
    const route=f.map.layout.districts[town].paths.get(origin)?.slice().reverse()??walk(f.map,origin,stop)
    if(!route.length)return atHome(origin)
    const a=leg(f,route,kph,ride.depart-hourMs)
    return {...a,inside:undefined,task:a.waiting?'等待道路恢复':a.elapsed>=0?'等候出发':'前往集结点'}
  }
  const visit=b?.visitors?.[key],arrival=visit?.at||b?.arrivals[key]
  const ret=b?.attendance?.returning[key]
  if(ret&&ret[1]>=(arrival??0))return returnTrip(w,f,who,ret,visit?.at?visit.host:home)
  if(arrival!==undefined&&f.now>=arrival){
    const dest=visit?.at?visit.host:home
    const route=f.map.layout.districts[town].paths.get(dest)??walk(f.map,stop,dest)
    const a=leg(f,route.length?route:[stop],kph,arrival)
    const task=visit?.at?visit.purpose:a.elapsed<0?'前往新家':'休息'
    return {...a,task:a.waiting?'等待道路恢复':task,inside:a.elapsed>=0&&a.p===dest?dest:undefined}
  }
  const duty=dutyAt(w.events,key,w.time)
  if(duty)return duty
  if(b?.attendance?.rest.includes(key))return atHome(home)
}
function returnTrip(w:SocietyWorld,f:Frame,who:Passenger,[p,start]:[number,number],home:number){
  const plans=plansFor(w.society),key='return/'+p+'/'+home
  if(!plans.has(key)){
    const out=walk(f.map,p,home)
    plans.set(key,{out:out.length?out:[p],start,move:false,purpose:'回家'})
  }
  const a=leg(f,plans.get(key)!.out,walkingSpeed(who.age,who.sick,f.sky),start)
  if(a.p===home)return atHome(home)
  return {...a,task:a.waiting||a.elapsed>=0?'等待道路恢复':'回家',inside:undefined}
}
function overnight(map:Network,s:Society,events?:EventBook){
  const a=s.civic?.attendance,result:Attendance['returning']={}
  if(!a||!a.roads.length&&!closures(events).length&&!Object.keys(a.returning).length)return result
  const date=new Date(s.day*dayLength),time=new Date(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()+1).getTime()-1
  const w={time,seed:map.seed,society:s,events}
  function check(p:LocalPerson){
    if((p.task==='回家'||p.task==='等待道路恢复')&&!dutyAt(events,p.key,time))result[p.key]=[p.p,time+1]
  }
  for(const id of s.homes.keys())check(resident(w,id))
  for(const town of s.counts.keys())localTravelers(w,town).forEach(check)
  return result
}
function localDayTrip(w:SocietyWorld,f:Frame,who:Passenger,town:number,home:number){
  const away=interrupted(w,f,who,town,home)
  if(away)return away
  if(w.society.civic?.attendance?.trails.includes(who.key)){
    const trip=outing(f.map,w.society,home,who)
    const a=travelDay(f,who,trip)
    return {...a,survey:trip.out[trip.out.length-1]}
  }
  if(w.society.counts[town].event==='洪水')return atHome(home)
  if(f.festival&&!who.sick){
    if(who.age>=6&&noise(who.key+w.society.day*7,town)<.45){
      const plan=f.map.layout.districts[town]
      const target=who.key%2?plan.square:f.map.towns[town].market
      const a=districtPath(f.map,plan,town,home),b=districtPath(f.map,plan,town,target)
      if(a?.length&&b?.length){
        const start=9+noise(who.key,17)*2.5
        return travelDay(f,who,{out:street(a,b),start,end:start+4.5,purpose:'参加节日集会',move:false,indoors:false})
      }
    }
    return atHome(home)
  }
  const plan=workRoute(w.society,f,who,town,home)
  return plan?travelDay(f,who,plan):atHome(home)
}
const extraPaths=new WeakMap<District,Map<number,number[]>>()
function districtPath(map:Network,plan:District,town:number,p:number){
  const core=plan.paths.get(p)
  if(core?.length)return core
  let cache=extraPaths.get(plan)
  if(!cache)extraPaths.set(plan,cache=new Map())
  let route=cache.get(p)
  if(!route){
    route=walk(map,map.towns[town].p,p)
    cache.set(p,route)
  }
  return route.length?route:undefined
}
function workRoute(s:Society,f:Frame,who:Passenger,town:number,home:number):Journey|undefined{
  const {key,role,age,sick}=who,count=s.counts[town],plan=f.map.layout.districts[town]
  if(age<6||role==='待业居民')return
  const job=sick?{kind:'医院',p:facility(plan,count,'医院')??facility(plan,count,'诊所')}:assignment(f.map,s,town,role,key)
  const hours=shift(s.day,key,job.kind)
  if(!hours||job.p===undefined&&(sick||role==='学生'||role==='教师'))return
  const a=districtPath(f.map,plan,town,home),b=districtPath(f.map,plan,town,job.p??f.map.towns[town].market)
  if(!a?.length||!b?.length)return
  const work=!sick&&(job.p!==undefined||s.civic?.workers[key]?.[0]===2)
  return {...hours,out:street(a,b),move:false,purpose:sick?'就医':work?'工作':'在街区活动',indoors:job.p!==undefined,work}
}
export function localTravelers(w:SocietyWorld,town:number,interiors=false){
  const f=frame(w),s=w.society,homes=homesAt(s,f.map,town),walkers:LocalPerson[]=[]
  const rows=s.registry!.rows
  for(let i=neighbors.length;i<rows.length;i++){
    const visit=s.civic?.visitors?.[rows[i][0]]
    if((visit?.at?visit.town:rows[i][3])!==town)continue
    const who=profile(s,i)
    const home=visit?.at?visit.host:localHome(homes,who)
    if(home===undefined)continue
    const a=localDayTrip(w,f,who,town,home)
    if(interiors||a.inside===undefined)walkers.push({...a,key:who.key,age:who.age,sick:who.sick,role:who.role})
  }
  return walkers
}
function schedule(w:SocietyWorld,id:number,festival:boolean):Journey{
  const map=civilization(w.seed),s=w.society,from=s.homes[id],t=map.towns[from],home=residence(map,from,id)
  const person=profile(s,id),{role}=person,plan=map.layout.districts[from],count=s.counts[from]
  const draw=noise(w.seed+person.key*331,s.day),start=7+noise(w.seed+person.key,109)*1.8
  if(!person.alive||person.age<6)return {out:[home],start,purpose:'在家',move:false}
  const event=s.counts[from].event
  if(s.moving?.id===id){
    const out=travelRoute(map,from,s.moving.to,id,{book:w.events})
    if(out.length)return {out,start,purpose:'搬往'+map.towns[s.moving.to].name,move:true}
  }
  if(person.sick){
    const doctor=facility(plan,count,'医院')??facility(plan,count,'诊所')
    const out=doctor&&event!=='洪水'?walk(map,home,doctor):[home]
    return {out,start,purpose:out.length>1?'就医':'在家养病',move:false,indoors:out.length>1}
  }
  if(event==='洪水'){
    const shelter=facility(plan,count,'应急中心')??facility(plan,count,'学校')
    const out=shelter?walk(map,home,shelter):[]
    return out.length?{out,start,purpose:'前往应急避难点',move:false,indoors:true}:{out:[home],start,purpose:'居家避洪',move:false}
  }
  const feast=localFestival(map,from,s.day)
  festival||=!!feast
  const weekend=[0,6].includes((s.day+4)%7)
  if(s.civic&&weekend&&!festival){
    const pref=interests(s.civic,person.key)
    const kin=s.registry!.rows.slice(0,s.homes.length).findIndex(a=>a[3]===from&&a[5]>=0&&a[5]<=s.day&&
      (a[0]===person.parent||a[4]===person.key))
    if(kin>=0&&noise(from,s.day)<.35){
      const host=Math.min(id,kin),out=walk(map,home,residence(map,from,host))
      if(out.length)return {out,start:10,end:16,purpose:'家庭聚会',move:false,indoors:true}
    }
    const place=facility(plan,count,pref.place)
    if(place!==undefined&&draw<(pref.personality==='外向'?.65:.38)){
      const out=walk(map,home,place)
      const [open,close]=designFor(pref.place).hours
      const night=pref.hobby==='观星'
      if(out.length)return {out,start:night?18:Math.max(open,pref.early?9:13),end:night?22:Math.min(16,close),
        purpose:'爱好 · '+pref.hobby,move:false,indoors:true}
    }
  }
  if(!s.civic&&(role==='商人'||role==='船长')&&draw<travel.tradeChance){
    const depart=new Date(w.time).setHours(0,0,0,0)+start*hourMs
    const choices=map.links.filter((e,i)=>!impassable(map,i,w.events,depart)&&(e.a===from||e.b===from)&&e.sea===(role==='船长'))
    const e=choices[Math.floor(noise(s.day,id)*choices.length)]
    if(e){
      const to=e.a===from?e.b:e.a,out=travelRoute(map,from,to,id,{book:w.events,bySea:e.sea})
      if(out.length)return {out,start,purpose:'运货到'+map.towns[to].name,move:false}
    }
  }
  const friend=(id+1)%neighbors.length,other=profile(s,friend)
  const visit=other.alive&&!other.sick&&s.bonds[id]>=8&&s.homes[friend]===from&&draw<.12
  const job=assignment(map,s,from,role,person.key),hours=shift(s.day,person.key,job.kind)
  const meeting=plan.radius===2?plan.square+cols:plan.square
  if(!festival&&!visit&&(!hours||job.p===undefined&&(role==='学生'||role==='教师')))
    return {out:[home],start,purpose:'在家',move:false}
  const target=festival?meeting:visit?residence(map,from,friend):job.p??(id%3?t.market:meeting)
  const out=walk(map,home,target)
  if(!out.length)return {out:[home],start,purpose:'在家',move:false}
  const purpose=festival?'参加'+(feast||'集会'):visit?'拜访'+other.name:role==='学生'?'到学校上课':role==='教师'?'在学校授课':
    role==='退休居民'?'散步':job.p!==undefined?'在'+job.kind+'工作':'在街区活动'
  const work=!festival&&!visit&&role!=='退休居民'&&(job.p!==undefined||s.civic?.workers[person.key]?.[0]===2)
  return {out,start:festival||visit?start:hours!.start,end:festival||visit?undefined:hours!.end,
    purpose,move:false,indoors:!festival&&!visit&&job.p!==undefined,work}
}
export function resident(w:SocietyWorld,id:number,f=frame(w)){
  const {map,festival}=f,s=w.society,person=profile(s,id)
  const visit=s.civic?.visitors?.[person.key]
  const town=visit?.at?visit.town:s.homes[id],home=residence(map,s.homes[id],id)
  const base={id,...person,town,home,working:false,out:[] as number[]}
  const away=person.alive&&interrupted(w,f,person,town,home)
  if(away)return {...base,...away}
  const friend=profile(s,(id+1)%neighbors.length)
  const key=[s.day,id,person.key,person.role,person.alive,person.sick,friend.key,friend.alive,friend.sick,
    s.counts[town].city?.levels.length,town,s.homes[(id+1)%neighbors.length],s.moving?.to,s.moving?.id,
    s.counts[town].event,festival,s.bonds[id]>=8].join('/')
  const plans=plansFor(s)
  const outside=s.civic?.attendance?.trails.includes(person.key)
  if(!outside&&!plans.has(key))plans.set(key,schedule(w,id,festival))
  const plan=outside?outing(map,s,home,person):plans.get(key)!
  return {...base,...travelDay(f,person,plan),out:plan.out}
}
export function locations(w:SocietyWorld){
  const f=frame(w),s=w.society,rows=s.registry!.rows
  const found=new Map<number,number>(),homes:number[][]=[]
  return {get(key:number){
    if(found.has(key))return found.get(key)
    const id=rows[key]?.[0]===key?key:rows.findIndex(a=>a[0]===key)
    if(id<0||rows[id][5]<0)return
    const visit=s.civic?.visitors?.[key],town=visit?.at?visit.town:rows[id][3]
    const who=profile(s,id)
    const home=visit?.at?visit.host:localHome(homes[town]??=homesAt(s,f.map,town),who)
    if(home===undefined&&id>=neighbors.length)return
    const p=id<neighbors.length?resident(w,id,f).p:localDayTrip(w,f,who,town,home!).p
    found.set(key,p)
    return p
  }}
}
function outing(map:Network,s:Society,home:number,who:Passenger){
  const plans=plansFor(s),id='field/'+s.day+'/'+who.key+'/'+home
  if(!plans.has(id)){
    const out=fieldVisit(map,home,who.key,s.day,who.role)
    const kph=walkingSpeed(who.age,false,s.civic?.attendance?.sky)
    const last=out.length?Math.floor(walkIndex(map,out,4*hourMs,kph)):0
    const route=out.length?out.slice(0,last+1):[home]
    const p=route[last]
    plans.set(id,{out:route,start:8,end:15,purpose:staff.includes(who.role)?'生态巡护':'野外考察',move:false,indoors:sightAt.has(p)})
  }
  return plans.get(id)!
}
function provision(w:SocietyWorld,town:number,who:Passenger){
  const s=w.society,b=s.civic!,r=b.regions[town],{key,role}=who
  if(who.sick||b.visitors?.[key]||b.lines.some(l=>l.riders.includes(key))||dutyAt(w.events,key,w.time))return
  const home=residentHome(w,town,key)
  if(home===undefined||!shopOpen(r)||stock(s,town,'水')<2||availableFood(s,town)<=foodReserve(s,town))return
  const trip=outing(civilization(w.seed),s,home,who)
  if(trip.out.length<2||closures(w.events).some(e=>trip.out.includes(e.p)))return
  const payer=staff.includes(role)||role==='测绘员'?office(town):person(key)
  if(!transfer(b,payer,firm(town,2),r.price,'野外补给'))return
  pack(s,town,1,2)
  b.attendance!.trails.push(key)
}
function prepareTrips(w:SocietyWorld){
  const s=w.society,b=s.civic!
  if(b.attendance!.sky===5)return
  for(const [id,row] of s.registry!.rows.entries()){
    const [key,,,town,,health]=row
    if(health<0||s.counts[town].event==='洪水'||b.attendance!.rest.includes(key)||b.attendance!.returning[key])continue
    const r=b.regions[town],field=fieldDay(s,town)&&specialist(r,'测绘员')===key
    if(!field&&(id>=neighbors.length||noise(w.seed+key*331,s.day)>=travel.remoteChance+r.tech*.025))continue
    const who=profile(s,id)
    if(field||visitors.includes(who.role))provision(w,town,who)
  }
}
type WorkerShift=Passenger&{plan:Journey;inside?:number;working:true}
const rosters=new WeakMap<Attendance,WorkerShift[][]>()
function roster(s:Society,f:Frame){
  const a=s.civic!.attendance!,cached=rosters.get(a)
  if(cached)return cached
  const homes=s.counts.map((_,i)=>homesAt(s,f.map,i)),list:WorkerShift[][]=s.counts.map(()=>[])
  const rows=s.registry!.rows
  for(let id=neighbors.length;id<rows.length;id++){
    const who=profile(s,id),town=rows[id][3]
    if(who.sick||!homes[town].length)continue
    const home=localHome(homes[town],who)
    if(home===undefined)continue
    const plan=workRoute(s,f,who,town,home)
    if(!plan?.work||plan.out.length<2)continue
    const inside=plan.indoors?plan.out[plan.out.length-1]:undefined
    list[town].push({...who,plan,inside,working:true})
  }
  rosters.set(a,list)
  return list
}
type Present=Pick<LocalPerson,'key'|'role'|'inside'|'working'|'sick'>
function credit(s:Society,town:number,people:Present[]){
  const b=s.civic!,a=b.attendance!
  const classrooms=new Set<number>()
  for(const p of people){
    if(p.working&&!p.sick&&!b.visitors?.[p.key]&&p.role==='教师'&&p.inside!==undefined)classrooms.add(p.inside)
  }
  for(const p of people){
    if(!p.working||p.sick||b.visitors?.[p.key])continue
    if(p.role==='学生'){
      if(p.inside!==undefined&&classrooms.has(p.inside))a.lessons[p.key]=(a.lessons[p.key]??0)+1
      continue
    }
    const sector=b.workers[p.key]?.[0]
    if(!(sector>=0)||b.regions[town].companies[sector].closed)continue
    const row=a.work[p.key]??=[town,sector,0]
    if(row[0]===town&&row[1]===sector)row[2]++
  }
}
function recordShifts(w:SocietyWorld,f:Frame,named:ReturnType<typeof resident>[]){
  const s=w.society,b=s.civic!,a=b.attendance!,book=w.events
  const away=new Set([...a.rest,...a.trails,...b.lines.flatMap(l=>l.riders)])
  if(book){
    for(const d of book.returns)away.add(d.key)
    for(const e of book.active)for(const d of e.crew)if(d.start<=w.time)away.add(d.key)
  }
  const here:Present[][]=s.counts.map(()=>[])
  for(const p of named)if(p.alive&&p.working)here[p.town].push(p)
  for(const [i,workers] of roster(s,f).entries()){
    if(f.festival||s.counts[i].event==='洪水')continue
    for(const p of workers){
      const {key,plan}=p
      if(a.hour<plan.start||a.hour>=plan.end!||away.has(key)||b.visitors?.[key]||b.arrivals[key]!==undefined||a.returning[key])continue
      if(f.stops.length&&!travelDay(f,p,plan).working)continue
      here[i].push(p)
    }
    credit(s,i,here[i])
  }
}
function measureField(w:SocietyWorld,f:Frame){
  const s=w.society
  for(const key of s.civic!.attendance!.trails){
    const id=s.registry!.rows.findIndex(a=>a[0]===key)
    if(id<0)continue
    const town=s.registry!.rows[id][3]
    if(id<neighbors.length&&specialist(s.civic!.regions[town],'测绘员')!==key)continue
    const who=profile(s,id),home=residentHome(w,town,key)
    if(home===undefined)continue
    const p=localDayTrip(w,f,who,town,home)
    if('survey' in p&&p.survey===p.p)discovery(s,town,p.p,key)
  }
}
export function attendanceHour(w:SocietyWorld){
  const s=w.society,a=attendance(w),{hour,sky}=calendar(w)
  if(hour===6&&a.hour<6){
    a.sky=sky
    prepareTrips(w)
  }
  const f=frame(w),named=s.homes.map((_,id)=>resident(w,id,f))
  if(hour<=a.hour||hour<6||hour>21||!Number.isInteger(hour))return named
  a.hour=hour
  if(a.trails.length)measureField(w,f)
  recordShifts(w,f,named)
  return named
}
export function onVehicle(person:ReturnType<typeof resident>){
  return 'aboard' in person&&person.aboard
}
export function encounter(w:SocietyWorld,p:number,trade=false,key?:number){
  const map=civilization(w.seed),town=nearTown(map,p),{hour}=calendar(w)
  if(hour<6||hour>=21||trade&&(town<0||map.towns[town].market!==p))return
  const close=neighbors.map((_,i)=>resident(w,i)).filter(a=>a.inside===undefined&&!onVehicle(a)&&a.alive&&!a.sick&&a.age>=6&&(!trade||a.age>=rules.population.adult)&&a.task!=='休息'&&distance(a.p,p)<=travel.encounterRadius)
  if(key!==undefined)return close.find(a=>a.key===key)
  if(close.length)return close[Math.floor(noise(w.seed+p,Math.floor(w.time/60000))*close.length)]
}
export function currentEvents(w:SocietyWorld){
  const s=w.society
  return s.history.slice(-8).reverse().map(e=>({date:new Date(e.day*dayLength).toISOString().slice(0,10),text:e.text}))
}
