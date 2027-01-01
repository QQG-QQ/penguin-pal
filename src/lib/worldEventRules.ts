import {footPosition} from './worldJourney'
import type {World} from './companionWorld'
import {calendar,rains} from './worldCalendar'
import {civilization,nearTown,wilderness} from './worldCivilization'
import {byScope,catalog,disaster,eventPoint,eventRegion,hourMs,marin,type Kind,type EventBook} from './worldEventData'
import {locals,pair} from './worldEventPeople'
import {distance,fields,noise,regions,sites,tile} from './worldMap'
import {environment} from './worldNature'
import {flight} from './worldSurvey'
import {cityLots,service} from './worldTown'
import {localFestival} from './worldCommunity'

export type Candidate={kind:Kind;town:number;p:number;people?:number[];plot?:number;detail?:string;link?:number}
const land=byScope('land'),towns=byScope('town'),home=byScope('home'),self=byScope('self')
export const coolKey=(kind:Kind,p:number,town:number)=>kind+'_'+(town<0?'r'+eventRegion(p):'t'+town)
export function intensity(b:EventBook,k:Kind){
  const risk=catalog[k].risk
  return risk==='normal'?1:b.settings[risk]
}
function draw(w:World,keys:Kind[],site:{p:number;town:number},scale:number){
  const b=w.events!,{p,town}=site
  const tick=Math.floor(w.time/hourMs),odds=[.38,1,1.8][b.settings.density]*scale
  const eligible:{kind:Kind;score:number}[]=[]
  for(const [i,kind] of keys.entries()){
    const weight=catalog[kind].weight*odds*intensity(b,kind)
    if(!weight||(b.cool[coolKey(kind,p,town)]??0)>w.time)continue
    const score=noise(w.seed+31*p+7*town+3191*i,tick+kind.charCodeAt(0))/weight
    if(score<1)eligible.push({kind,score})
  }
  return eligible.sort((a,b)=>a.score-b.score)
}
function natural(w:World,p:number,cl:ReturnType<typeof calendar>,scale:number){
  const map=civilization(w.seed),town=p===marin?-1:nearTown(map,p)
  const possible=draw(w,land,{p,town},scale)
  if(!possible.length)return
  const {x,y}=eventPoint(p),c=environment(w.seed,x,y)
  const warm=c.temperature>9&&cl.season!==3,wet=c.moisture>.46||c.groundwater>.58
  const rain=cl.sky===7?c.precipitation>.34||wet:rains(cl.sky)
  const coast=['海岸','岛屿','珊瑚礁','海洋'].includes(c.habitat)||town>=0&&map.towns[town].harbor
  const regDamage=w.events?.habitat[eventRegion(p)]??0
  const ok:Partial<Record<Kind,boolean>>={
    storm:rain&&wet&&warm,typhoon:coast&&rain&&c.temperature>=18&&[1,2].includes(cl.season),
    slide:c.height>=6&&rain,sky:cl.night&&(cl.sky===0||cl.sky===7),
    birds:wet&&(cl.season===0||cl.season===2)&&['湿地','河流','海岸','湖泊','岛屿'].includes(c.habitat),
    migration:(cl.season===0||cl.season===2)&&['草原','苔原','丘陵','雪山','戈壁'].includes(c.habitat)&&regDamage<30,
    rare_sighting:regDamage===0&&['竹林','雪山','高山','湿地','珊瑚礁','海洋','热带雨林'].includes(c.habitat),
    bloom:cl.season===0&&c.temperature>4&&c.cover>.3&&c.depth===0,
    fire:cl.season===1&&c.cover>.35&&c.moisture<.59&&!rains(cl.sky)&&c.depth===0&&town<0
  }
  const kind=possible.find(a=>ok[a.kind])?.kind
  if(!kind)return
  let origin=wilderness(c)===0?-1:town
  if(p!==marin&&origin<0&&wilderness(c)>0&&(kind==='fire'||kind==='birds'||kind==='migration'||kind==='rare_sighting')){
    origin=map.towns.findIndex((t,i)=>distance(t.p,p)<55&&w.society.counts[i].people>0&&
      service(map.layout.districts[i],w.society.counts[i],'巡防所')>0)
  }
  const detail=kind==='rare_sighting'
    ?(c.habitat==='竹林'?'大熊猫与小熊猫':c.habitat==='雪山'||c.habitat==='高山'?'雪豹与金雕':
      c.habitat==='湿地'?'丹顶鹤':c.habitat==='热带雨林'?'金刚鹦鹉':'宽吻海豚与绿海龟')
    :kind==='migration'
      ?(c.habitat==='苔原'||c.habitat==='雪山'?'驯鹿群南迁北徙':'野马与骡鹿群迁徙')
      :c.habitat
  return {kind,town:origin,p,detail}
}
function urban(w:World,town:number,cl:ReturnType<typeof calendar>,scale:number):Candidate|undefined{
  const s=w.society,c=s.counts[town],map=civilization(w.seed),t=map.towns[town]
  if(!c.people||!c.city||disaster(w.events,town))return
  for(const {kind} of draw(w,towns,{p:t.p,town},scale*Math.min(1.3,.36+c.people/120))){
    const event=localEvent(w,town,kind,cl)
    if(event)return event
  }
}
function localEvent(w:World,town:number,kind:Kind,cl:ReturnType<typeof calendar>):Candidate|undefined{
  const map=civilization(w.seed),t=map.towns[town],c=w.society.counts[town]
  if(!c.city)return
  const plan=map.layout.districts[town],base={kind,town,p:t.market}
  if(kind==='drought'){
    if(t.water<.68&&cl.season===1&&!rains(cl.sky)&&c.farms>0)return {...base,p:t.p}
    return
  }
  const evening=kind==='feast'||kind==='reunion'||kind==='market'
  if(evening){
    if(cl.hour<6||cl.hour>20||kind==='market'&&cl.hour>17)return
  }else{
    if(cl.hour<6||cl.hour>18)return
    if(catalog[kind].hours<=12&&cl.hour+catalog[kind].hours>20)return
  }
  switch(kind){
    case 'feast':{
      const holiday=cl.festival||localFestival(map,town,cl.day)
      return holiday&&c.people>=12?{...base,detail:holiday}:undefined
    }
    case 'market':return c.stores>=28&&c.people>=16?base:undefined
    case 'dispute':return c.stores<50&&c.people>=20?base:undefined
    case 'build':{
      const plot=c.city.site
      if(plot>=0&&c.stores>20)return {...base,p:plan.parcels[plot].p,plot,detail:plan.parcels[plot].kind}
      return
    }
    case 'opening':case 'research':{
      const shop=kind==='opening'?'杂货铺':'科研站'
      if(!service(plan,c,shop)||c.stores<40)return
      const worker=locals(w,town).find(a=>(kind==='opening'?a.role==='商人':['科研员','研究员'].includes(a.role))&&!a.sick)
      const site=cityLots(plan,c.city).find(a=>!a.removed&&a.hp>0&&(a.kind===shop||(shop==='科研站'?/科研|学院|实验室/.test(a.kind):/杂货铺|商行|百货|超市/.test(a.kind))))
      if(worker)return {...base,p:site?.p??t.market,people:[worker.key]}
      return
    }
    case 'care':{
      const patient=locals(w,town).find(a=>a.sick)
      if(patient)return {...base,p:patient.p,people:[patient.key]}
      return
    }
    case 'wedding':case 'reunion':{
      const people=pair(w,locals(w,town),kind==='wedding')
      if(people.length)return {...base,people}
    }
  }
}
export function candidates(w:World,localOnly:boolean,personal:boolean){
  const cl=calendar(w),map=civilization(w.seed),result:Candidate[]=[]
  const add=(a?:Candidate)=>{if(a)result.push(a)}
  const scale=localOnly?.16:1
  if(!localOnly){
    const key=Math.floor(w.time/hourMs)
    for(const [i,r] of regions.entries()){
      const offset=(j:number)=>Math.floor(noise(w.seed+j,key)*53)-26
      const t=map.towns.find(t=>eventRegion(t.p)===i)
      const p=t&&noise(w.seed+i,key+913)<.4?t.p:tile(r.x+offset(2*i),r.y+offset(2*i+1))
      add(natural(w,p,cl,scale))
    }
    add(natural(w,marin,cl,scale))
    for(let i=0;i<map.towns.length;i++)add(urban(w,i,cl,scale))
  }
  const k=w.built.includes('coop')||w.beds.some(b=>b.planted)?draw(w,home,{p:sites.feed,town:0},scale)[0]?.kind:undefined
  if(k==='hatch'&&w.bag.egg&&w.animals?.livestock.length&&w.built.includes('coop')&&cl.season!==3)add({kind:k,town:0,p:sites.feed})
  if(k==='pests'&&cl.season!==3){
    const plot=w.beds.findIndex(b=>b.planted&&b.watered)
    if(plot>=0)add({kind:k,town:0,p:fields[plot],plot})
  }
  if(k==='boar_raid'){
    const disturbed=w.lands[0].cut>=3||(w.events?.habitat[0]??0)>0||(w.scars?.filter(s=>s[1]===0||s[1]===3).length??0)>=3
    const plot=w.beds.findIndex(b=>b.planted)
    if(disturbed&&plot>=0)add({kind:k,town:0,p:fields[plot],plot})
  }
  if(personal&&w.job.act==='explore'&&!flight(w)&&!cl.night&&w.energy>25){
    const p=w.job.route[footPosition(w).i]
    const kind=draw(w,self,{p,town:-1},scale)[0]?.kind
    if(kind)add({kind,p,town:-1})
  }
  return result
}
