import {civilDay} from './worldDevelopment'
import {specialist,trades} from './worldTrades'
import {interests,localFestival} from './worldCommunity'
import {availableFood,civilJobs,civilSites,foodReserve,type Civic} from './worldLedger'
import {position} from './worldTransit'
import {closures,disaster,dutyAt,hourMs,type EventBook} from './worldEventData'
import {calendar,dayLength} from './worldCalendar'
import {rules} from './worldClimate'
import {civilization,locality,nearTown,openLand,wilderness,type Census,type Network} from './worldCivilization'
import {environment} from './worldNature'
import {cols,distance,noise,path,sightAt,sites,terrain,xOf,yOf} from './worldMap'
import {neighbors} from './worldRegions'
import {designFor} from './worldInteriors'
import {cityLots,companyKind,develop,facility,initialCity,service,validCity} from './worldTown'
import {migrate,profile,startRegistry,validRegistry,vitalDay,type Registry} from './worldPopulation'
import type {World} from './companionWorld'

export type Society={
  civic?:Civic;registry?:Registry
  day:number;counts:Census[];homes:number[];moving:{id:number;to:number}|null
  bonds:number[];history:{day:number;text:string}[];protectedDays:number;traded:number
}
type SocietyWorld=Pick<World,'seed'|'time'|'society'|'events'|'weather'|'clock'>&Partial<Pick<World,'friends'|'stamp'>>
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
  return s.counts.every((c,i)=>valid(c.people,5000)&&valid(c.stores,200)&&valid(c.farms,14)&&events.includes(c.event)&&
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
    c.farms=c.people?Math.max(r.area,Math.min(Math.floor(plan.arable.size/4),Math.max(1,need))):0
    return
  }
  const yieldToday=c.people?t.resource*(6+growing*9)+c.farms*.27+(c.event==='丰收'?6:0):0
  const deficit=Math.floor(yieldToday-6*c.people/t.capacity-loss)
  const storage=Math.min(200,135+15*service(plan,c,'粮仓')+12*service(plan,c,'货栈'))
  c.stores=Math.min(storage,Math.max(0,c.stores+deficit))
  c.farms=Math.max(c.people?1:0,Math.min(14,Math.round(t.soils*c.people/12)))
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
function advanceDay(map:Network,s:Society,friends?:number[],book?:EventBook,weather?:World['weather']){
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
  notes.unshift(...vitalDay(map,s,friends))
  if(s.civic)civilDay(map,s,book,weather)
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
  const live=w.clock&&w.weather?calendar({...w,time:at}).weather:undefined
  const weather=w.clock?live&&{...live,at}:w.weather
  while(s.day<day)advanceDay(map,s,w.friends,w.events,weather)
  return true
}
export function landUse(w:SocietyWorld,x:number,y:number){
  const c=environment(w.seed,x,y)
  return locality(civilization(w.seed),w.society.counts,c)
}
type Journey={out:number[];start:number;end?:number;purpose:string;move:boolean;indoors?:boolean}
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
function sharedStreet(a:number[],b:number[]){
  let i=0
  while(i+1<a.length&&i+1<b.length&&a[i+1]===b[i+1])i++
  return i
}
function walk(map:Network,from:number,to:number){
  for(const {paths} of map.layout.districts){
    const a=paths.get(from),b=paths.get(to)
    if(!a||!b)continue
    const common=sharedStreet(a,b)
    return a.slice(common+1).reverse().concat(b.slice(common))
  }
  return path(map.seed,from,to,[],p=>map.layout.land.get(p)?.street!==false&&openLand(map.seed,p))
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
  const p=facility(plan,c,kind)
  if(p!==undefined)return {kind,p}
  const other=role==='商人'?'杂货铺':role==='科研员'?'图书馆':''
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
export type LocalPerson={p:number;q:number;fraction:number;key:number;age:number;sick:boolean;role:string;inside?:number;elapsed:number;survey?:number}
export function fieldDay(s:Society,town:number){
  const r=s.civic?.regions[town]
  return !!r&&s.day%30===town&&s.counts[town].event==='平年'&&specialist(r,'测绘员')>=0
}
function surveyTrip(w:SocietyWorld,map:Network,home:number,key:number,hour:number){
  const s=w.society,plans=plansFor(s),id='survey/'+s.day+'/'+key+'/'+home
  if(!plans.has(id))plans.set(id,{out:fieldVisit(map,home,key,s.day,'测绘员'),start:8,end:19,purpose:'野外考察',move:false})
  const route=plans.get(id)!.out
  if(!route.length||hour<8||hour>19)return
  const closed=closures(w.events)
  const elapsed=Math.min(hour-8,19-hour)*3600,stop=closed.length?route.findIndex(p=>closed.some(e=>e.p===p)):-1
  const end=stop<0?route.length-1:Math.max(0,stop-1)
  const u=Math.min(end,elapsed/travel.stepSeconds),j=Math.floor(u)
  return {p:route[j],q:route[Math.min(j+1,end)],fraction:u-j,elapsed:elapsed-end*travel.stepSeconds,survey:route[route.length-1]}
}
function commute(a:number[],b:number[],duration:number){
  const common=sharedStreet(a,b),turn=a.length-1-common
  const last=turn+b.length-1-common,step=Math.max(0,duration)*3600/travel.stepSeconds
  const at=(j:number)=>j<=turn?a[a.length-1-j]:b[common+j-turn]
  const j=Math.min(last,Math.floor(step))
  return {p:at(j),q:at(Math.min(last,j+1)),fraction:step>=last?0:step-j,elapsed:(step-last)*travel.stepSeconds}
}
export function localTravelers(w:SocietyWorld,town:number,interiors=false){
  const map=civilization(w.seed),s=w.society,{hour,festival}=calendar(w),count=s.counts[town]
  const plan=map.layout.districts[town],market=map.towns[town].market
  const walkers:LocalPerson[]=[]
  if(!count.city)return walkers
  const occupied=count.city.levels.length-(count.vacant??0)
  const homes=cityLots(plan,count.city).filter(a=>a.kind==='民居'&&a.index<occupied)
  if(!homes.length)return walkers
  const rows=s.registry!.rows
  for(let i=neighbors.length;i<rows.length;i++){
    if(rows[i][3]!==town)continue
    const {key,age,sick,role,parent}=profile(s,i)
    const family=age<18&&parent>=0?parent:key
    const home=homes[family%homes.length].p
    const ride=s.civic?.lines.find(line=>line.riders.includes(key))
    const stop=map.towns[town].p,walk=plan.paths.get(home)
    const arrival=s.civic?.arrivals[key]
    if(walk&&ride&&ride.depart>w.time){
      walkers.push({...commute(walk,[stop],1-(ride.depart-w.time)/hourMs),key,age,sick,role})
      continue
    }
    if(walk&&arrival!==undefined&&w.time>=arrival){
      const move=commute([stop],walk,(w.time-arrival)/hourMs)
      if(move.elapsed<0||interiors)walkers.push({...move,key,age,sick,role,inside:move.elapsed<0?undefined:home})
      continue
    }
    if(ride){
      walkers.push({key,age,sick,role,...position(w,map,ride),elapsed:0})
      continue
    }
    const duty=dutyAt(w.events,key,w.time)
    if(duty&&!sick){
      walkers.push({...duty,key,age,sick,role})
      continue
    }
    const job=sick?{kind:'医院',p:facility(plan,count,'医院')??facility(plan,count,'诊所')}:assignment(map,s,town,role,key)
    if(role==='测绘员'&&!sick&&fieldDay(s,town)){
      const trip=surveyTrip(w,map,home,key,hour)
      if(trip){walkers.push({...trip,key,age,sick,role});continue}
    }
    const hours=shift(s.day,key,job.kind)
    const duration=hours?Math.min(hour-hours.start,hours.end-hour):-1
    if(age<6||role==='待业居民'||count.event==='洪水'||duration<0||festival&&!sick||job.p===undefined&&(sick||role==='学生'||role==='教师')){
      if(interiors)walkers.push({key,age,sick,role,p:home,q:home,fraction:0,inside:home,elapsed:120})
      continue
    }
    const a=plan.paths.get(home),b=plan.paths.get(job.p??market)
    if(!a?.length||!b?.length)continue
    const move=commute(a,b,duration)
    const inside=move.elapsed>=0?job.p:undefined
    if(!interiors&&inside!==undefined)continue
    walkers.push({...move,key,age,sick,role,inside})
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
  const tech=s.civic?.regions[from].tech??0
  if((visitors.includes(role)||role==='测绘员')&&draw<travel.remoteChance+tech*.025){
    const out=fieldVisit(map,home,id,s.day,role)
    if(out.length)return {out,start,purpose:staff.includes(role)?'生态巡护':'野外考察',move:false,indoors:sightAt.has(out[out.length-1])}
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
  const work=festival?meeting:visit?residence(map,from,friend):job.p??(id%3?t.market:meeting)
  const out=walk(map,home,work)
  if(!out.length)return {out:[home],start,purpose:'在家',move:false}
  const purpose=festival?'参加'+(feast||'集会'):visit?'拜访'+other.name:role==='学生'?'到学校上课':role==='教师'?'在学校授课':
    role==='退休居民'?'散步':job.p!==undefined?'在'+job.kind+'工作':'在街区活动'
  return {out,start:festival||visit?start:hours!.start,end:festival||visit?undefined:hours!.end,
    purpose,move:false,indoors:!festival&&!visit&&job.p!==undefined}
}
export function resident(w:SocietyWorld,id:number){
  const map=civilization(w.seed),{hour,festival}=calendar(w),s=w.society
  const person=profile(s,id)
  const ride=s.civic?.lines.find(line=>line.riders.includes(person.key))
  const arrival=s.civic?.arrivals[person.key]
  if(ride||arrival!==undefined&&w.time-arrival<hourMs){
    const town=s.homes[id],home=residence(map,town,id),stop=[map.towns[town].p]
    const road=map.layout.districts[town].paths.get(home)??walk(map,stop[0],home)
    const base={id,...person,town,home,inside:undefined,elapsed:0,out:[] as number[]}
    if(ride&&ride.depart<=w.time)return {...base,...position(w,map,ride),task:ride.foot?'结伴徒步迁居':'乘车迁居'}
    if(road.length&&ride)return {...base,...commute(road,stop,1-(ride.depart-w.time)/hourMs),task:'前往集结点'}
    if(road.length&&arrival!==undefined)return {...base,...commute(stop,road,(w.time-arrival)/hourMs),task:'前往新家'}
  }
  const duty=dutyAt(w.events,person.key,w.time)
  if(duty&&person.alive&&!person.sick)return {id,...person,town:s.homes[id],home:residence(map,s.homes[id],id),...duty}
  const friend=profile(s,(id+1)%neighbors.length)
  const key=[w.seed,s.day,w.events?.revision,closures(w.events).map(e=>e.start+'-'+e.p),id,person.key,person.role,person.alive,person.sick,friend.key,friend.alive,friend.sick,
    s.counts[s.homes[id]].city?.levels.length,s.homes[id],s.homes[(id+1)%neighbors.length],s.moving?.to,s.moving?.id,
    s.counts[s.homes[id]].event,!!festival,s.bonds[id]>=8].join('/')
  const plans=plansFor(s)
  if(!plans.has(key)){
    plans.set(key,schedule(w,id,!!festival))
  }
  const {out,start,end=20.5,purpose,move,indoors}=plans.get(key)!
  const home=residence(map,s.homes[id],id),last=out.length-1
  const pace=Math.min(travel.stepSeconds/3600,4/Math.max(1,last))
  const elapsed=move?hour-start:Math.min(hour-start,end-hour)
  let progress=Math.min(last,Math.max(0,elapsed/pace)),waiting=false
  for(const e of closures(w.events)){
    const stop=out.indexOf(e.p)
    if(stop<1)continue
    const at=hour-(w.time-e.start)/hourMs
    const crossed=at>=start+stop*pace&&(move||at<=end-stop*pace)
    const limit=crossed?Math.min(last,stop+1):stop-1
    if(crossed?progress<limit:progress>limit){progress=limit;waiting=true}
  }
  const j=Math.floor(progress)
  const p=out[j]??home,q=out[j+1]??p
  const task=waiting?'等待道路恢复':elapsed<0?'休息':move&&progress===last?'安家':!move&&hour>(start+end)/2&&progress<last?'回家':purpose
  const inside=waiting?undefined:elapsed<0||!last?home:indoors&&progress===last?p:undefined
  return {id,...person,town:s.homes[id],home,p,q,fraction:progress-j,task,out,inside,elapsed:inside===home?120:(elapsed-last*pace)*3600}
}
export function encounter(w:SocietyWorld,p:number,trade=false){
  const map=civilization(w.seed),town=nearTown(map,p),{hour}=calendar(w)
  if(hour<6||hour>=21||trade&&(town<0||map.towns[town].market!==p))return
  const close=neighbors.map((_,i)=>resident(w,i)).filter(a=>a.inside===undefined&&a.alive&&!a.sick&&a.age>=6&&(!trade||a.age>=rules.population.adult)&&a.task!=='休息'&&distance(a.p,p)<=travel.encounterRadius)
  if(close.length)return close[Math.floor(noise(w.seed+p,Math.floor(w.time/60000))*close.length)]
}
export function currentEvents(w:SocietyWorld){
  const s=w.society
  return s.history.slice(-8).reverse().map(e=>({date:new Date(e.day*dayLength).toISOString().slice(0,10),text:e.text}))
}
