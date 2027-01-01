import {file} from './worldLaw'
import {localNews} from './worldKnowledge'
import {stopAtClosure,transportHour} from './worldTransit'
import {adjust,districtTitles,firm,office,record,transfer,updateOutages} from './worldLedger'
import type {World} from './companionWorld'
import {calendar,dayLength,rains} from './worldCalendar'
import {civilization,openLand} from './worldCivilization'
import {rules} from './worldClimate'
import {blocked,catalog,defaultSettings,disaster,eventRegion,hourMs,marin,regionNames,resumeDuties,
  type EventBook,type Incident,type Kind,type Story} from './worldEventData'
import {arrived,disband,dispatch,finishReturns,isEveningEvent,isNightHour,isUrgentEvent,patientHere,reliefSupplies,rememberCrew,restNightCrew} from './worldEventPeople'
import {candidates,coolKey,intensity,type Candidate} from './worldEventRules'
import {distance,noise,path,terrain,wet} from './worldMap'
import {relay,spread} from './worldNews'
import {attendanceHour,locations,progressSociety,releaseRoad} from './worldSociety'
import {experience} from './worldCommunity'
import {discovery} from './worldTrades'
import {finishSite,service} from './worldTown'
import {hatchChick,livestockCapacity,isAdultLivestock} from './worldAnimals'
import {tectonicBlocked} from './worldTectonics'
import {evolveScars,healRoadCrater,plantRegrowthSaplings,recordDisasterScar} from './worldTerrain'

function nextHour(at:number){
  const next=new Date(at).setMinutes(60,0,0)
  return next>at?next:at+hourMs
}
export function eventBook(at:number):EventBook{
  return {next:nextHour(at),serial:0,revision:0,settings:{...defaultSettings},active:[],history:[],months:[],cool:{},
    reports:[],heard:[],routes:{},bonds:[],service:{},habitat:regionNames.map(()=>0),
    ranch:{chicks:0,damage:0},log:[],returns:[]}
}
function stage(w:World,e:Incident,phase:number,due:number){
  e.phase=phase;e.due=due
  const b=w.events!
  b.log.push([w.time,e.id,phase])
  if(b.log.length>128)b.log.shift()
  if(phase===1||phase===4||phase===6)spread(w,e)
}
function enqueue(w:World,c:Candidate,parent?:Incident){
  const b=w.events!,{kind,town,p}=c,rule=catalog[kind],key=coolKey(kind,p,town)
  const level=intensity(b,kind)
  if(!level||b.active.length>=(parent?24:16)||(b.cool[key]??0)>w.time||
    b.active.some(e=>e.kind===kind&&coolKey(kind,e.p,e.town)===key))return
  if(parent&&noise(w.seed+Math.floor(parent.start/1000),kind.length*37+p)>rule.weight)return
  const hours=rule.hours*hourMs
  const lead=Math.min(hours*.12,parent?1200000:hourMs)*(.3+.7*noise(w.seed+p,Math.floor(w.time/1000)))
  const start=w.time+Math.round(lead),end=start+Math.round(hours)
  const e:Incident={id:++b.serial,kind,town,p,cause:parent?.id??0,start,end,phase:0,due:start,
    strength:level,link:c.link??-1,crew:[],help:0,people:c.people??[],plot:c.plot??-1,detail:c.detail??''}
  b.active.push(e)
  b.cool[key]=end+rule.cooldown*hourMs
  stage(w,e,0,start)
}
export function enqueueRoadClosure(w:World,town:number,p:number,link:number,detail:string,book=w.events){
  if(!book||book.active.some(a=>a.kind==='closure'&&a.link===link))return false
  const prev=w.events
  if(!prev)w.events=book
  const before=book.active.length
  enqueue(w,{kind:'closure',town,p,link,detail})
  if(!prev)w.events=prev
  return book.active.length>before
}
function washedRoad(w:World,e:Incident){
  const map=civilization(w.seed),b=w.events!
  if(e.p===marin)return
  const roads=map.links.map((l,i)=>({l,i,route:b.routes[i]??l.route}))
    .filter(({l,i})=>!l.sea&&(e.town<0||l.a===e.town||l.b===e.town)&&!b.active.some(a=>a.kind==='closure'&&a.link===i))
  for(const {l,i,route} of roads){
    const middle=route.slice(4,-4).filter(p=>distance(e.p,p)<35&&!blocked(b,p)&&map.layout.land.get(p)?.town===-1)
    const p=middle.find(p=>wet(terrain(w.seed,p)))??middle[Math.floor(middle.length/2)]
    if(p===undefined)continue
    const town=distance(map.towns[l.a].p,p)<distance(map.towns[l.b].p,p)?l.a:l.b
    if(!w.society.counts[town].people)continue
    enqueue(w,{kind:'closure',town,p,link:i,detail:map.towns[l.a].name+'至'+map.towns[l.b].name},e)
    break
  }
}
function reroute(w:World,road:Incident){
  const map=civilization(w.seed),b=w.events!,i=road.link
  const old=b.routes[i]??map.links[i].route,j=old.indexOf(road.p)
  if(j<2||j>=old.length-2)return false
  const detour=path(w.seed,old[j-2],old[j+2],[],p=>!blocked(b,p)&&!tectonicBlocked(w,p)&&
    map.layout.land.get(p)?.street!==false&&openLand(w.seed,p))
  if(!detour.length||detour.length>20)return false
  const route=old.slice(0,j-2).concat(detour,old.slice(j+3))
  if(route.length>768||new Set(route).size!==route.length)return false
  b.routes[i]=route
  return true
}
function stores(w:World,town:number,amount:number){
  const c=w.society.counts[town]
  if(c&&amount<0)adjust(w.society,town,{粮食:Math.max(-c.stores,amount)})
}
function start(w:World,e:Incident){
  const b=w.events!,i=eventRegion(e.p),{kind,town,strength}=e
  stage(w,e,1,e.start+Math.round((e.end-e.start)*.16))
  if(kind==='closure')stopAtClosure(w,civilization(w.seed),e.p)
  if(kind==='storm'||kind==='typhoon'){
    if(!i)for(const bed of w.beds)if(bed.planted)bed.watered=2
  }
  if(kind==='flood'||kind==='drought'){
    if(town>=0)w.society.counts[town].event=disaster(b,town)??'平年'
    stores(w,town,-7*strength)
    if(!i&&kind==='drought')for(const bed of w.beds)if(bed.planted)bed.watered=0
  }
  const loss=kind==='fire'?55:kind==='slide'?23:kind==='flood'?14:kind==='drought'?8:0
  const grid=w.society.civic?.regions[town]?.upkeep
  if(grid&&(kind==='closure'||kind==='flood'||kind==='slide'))grid.road=Math.min(100,grid.road+22*strength)
  if(grid&&(kind==='fire'||kind==='typhoon'||kind==='flood'))grid.houses=Math.min(100,grid.houses+14*strength)
  if(grid&&grid.houses>=95&&grid.power){
    grid.power=grid.signal=false
    updateOutages(w.society,town)
  }
  if(loss)b.habitat[i]=Math.min(95,b.habitat[i]+loss*strength)
  if(kind==='fire'||kind==='slide'||kind==='flood'||kind==='typhoon'||kind==='closure'){
    recordDisasterScar(w,kind,e.p,strength)
  }
  if(loss||kind==='closure'||kind==='birds'||kind==='bloom'||kind==='migration'||kind==='rare_sighting')b.revision++
  dispatch(w,e)
}
function develop(w:World,e:Incident){
  const {kind,town,p}=e,map=civilization(w.seed),c=w.society.counts[town]
  const next=(kind:Kind)=>enqueue(w,{kind,town,p},e)
  if(kind==='storm'||kind==='typhoon'){
    const drainage=town<0?0:service(map.layout.districts[town],c,'排水站')
    const water=map.towns[town]?.water??.55
    if(water>.35&&noise(w.seed+p,Math.floor(e.start/1000))<(kind==='typhoon'?.93:.56)*e.strength/(1+drainage))next('flood')
  }
  if(kind==='flood'||kind==='slide')washedRoad(w,e)
  if(kind==='flood'&&c?.people)enqueue(w,{kind:'rescue',town,p:map.towns[town].p},e)
  if(kind==='closure'){
    const l=map.links[e.link]
    for(const t of [l.a,l.b]){
      const city=w.society.counts[t]
      if(!city.people)continue
      const alternate=map.links.some((v,i)=>i!==e.link&&(v.a===t||v.b===t)&&
        !w.events!.active.some(a=>a.kind==='closure'&&a.link===i))
      const deficit=Math.ceil(city.people/(alternate?22:9))*e.strength
      stores(w,t,-deficit)
      if(city.stores<60||!alternate&&city.stores<100)
        enqueue(w,{kind:'shortage',town:t,p:map.towns[t].market},e)
    }
    if(c.people)enqueue(w,{kind:'repair',town,p,link:e.link},e)
  }
  if(kind==='shortage'&&c.stores<36)next('rescue')
  stage(w,e,2,e.start+Math.round((e.end-e.start)*.47))
}
function relief(w:World,e:Incident,power:number){
  const b=w.society.civic
  if(!power||!b)return '物资仍然紧张'
  const stock=b.lines.filter(l=>l.to===e.town).reduce((n,l)=>n+(l.cargo.粮食??0),0)
  const r=b.regions[e.town]
  if(r?.food&&!r.demand&&r.food.due)return '本轮口粮已配齐'
  return stock?'运输途中还有 '+stock+' 份粮食':'当地筹粮，等待补给'
}
function outcome(w:World,e:Incident){
  const b=w.events!,s=w.society,c=s.counts[e.town],power=rememberCrew(w,e)
  const {kind,town,plot}=e
  switch(kind){
    case 'repair':{
      const road=b.active.find(a=>a.id===e.cause&&a.kind==='closure')
      if(!road||!power)return '缺少人手，等待水位回落'
      const civic=s.civic!
      if(civic.cash[office(town)]<4||!adjust(s,town,{木材:-2,工具:-1}))return '等待工程预算和材料'
      transfer(civic,office(town),firm(town,1),4,'工程')
      const grid=civic.regions[town].upkeep
      if(grid)grid.road=Math.max(0,grid.road-35)
      const detour=power>=2&&c.stores>=20&&reroute(w,road)
      if(detour)record(civic,town,'抢修后开通新道路')
      stores(w,town,detour?-12:-5)
      road.detail=detour?'新绕行道路通车':'抢修后恢复通行'
      road.end=road.due=w.time
      healRoadCrater(w,road.p)
      return road.detail
    }
    case 'closure':b.revision++;return e.detail.endsWith('通车')||e.detail.endsWith('通行')?e.detail:'险情消退，旧路恢复'
    case 'fire':case 'slide':{
      const i=eventRegion(e.p)
      b.habitat[i]=Math.max(0,b.habitat[i]-power*6)
      b.revision++
      enqueue(w,{kind:'regrowth',p:e.p,town:-1},e)
      return power?'巡护人员控制了损失，林地开始恢复':'受损栖息地进入恢复期'
    }
    case 'regrowth':
      plantRegrowthSaplings(w,e.p)
      return b.habitat[eventRegion(e.p)]?'林地仍在逐步恢复':'林地已恢复'
    case 'pests':{
      const bed=w.beds[plot]
      if(!bed?.planted||bed.planted>e.start)return '作物已经收完'
      if(power)return '及时清除了害虫'
      bed.watered=0;bed.planted=Math.min(w.time,bed.planted+e.strength*hourMs)
      b.ranch.damage++;return '菜地需要重新浇水'
    }
    case 'boar_raid':{
      const bed=w.beds[plot]
      if(!bed?.planted||bed.planted>e.start)return '野猪扑了个空，自行退回林间'
      if(power)return '顺利将野猪引回山林，农田安然无恙'
      bed.watered=0;bed.planted=Math.min(w.time,bed.planted+2*e.strength*hourMs)
      b.ranch.damage++;return '野猪拱翻了部分菜畦，补种林木可减少下山觅食'
    }
    case 'migration':{
      const patch=s.civic?.basins?.[eventRegion(e.p)]
      if(patch)patch.game=Math.min(38,(patch.game??8)+1)
      return (e.detail||'兽群')+'顺着水草安然过境'
    }
    case 'rare_sighting':{
      const reg=eventRegion(e.p)
      if((b.habitat[reg]??0)===0)s.protectedDays=Math.min(s.day,s.protectedDays+1)
      return (e.detail||'珍稀动物')+'在良好栖息地短暂停留后隐入荒野'
    }
    case 'hatch':{
      const herd=w.animals?.livestock??[]
      if(!w.built.includes('coop')||!w.bag.egg||herd.length>=livestockCapacity(w)||
        !herd.some(a=>['chicken','duck','goose'].includes(a.kind)&&isAdultLivestock(a,w.time)))return '这次没有适合孵化的种蛋或空位。'
      w.bag.egg--;b.ranch.chicks++;hatchChick(w)
      return '牧场消耗一枚种蛋，孵出了一只幼禽。'
    }
    case 'wedding':case 'reunion':{
      const [a,d]=e.people,i=s.registry!.rows.findIndex(r=>r[0]===a)
      if(![a,d].every(key=>arrived(w,e).some(m=>m.key===key)))return '没能聚齐，改日再约'
      if(kind==='wedding')b.bonds.push([a,d])
      if(i>=0&&i<s.bonds.length)s.bonds[i]=Math.min(1000,s.bonds[i]+8)
      const h=calendar(w).hour
      const period=h<12?'上午':h<18?'下午':h<20?'傍晚':'夜晚'
      return kind==='wedding'?'两人结为伴侣':'一起度过了'+period
    }
    case 'care':case 'rescue':{
      if(!power)return '人手不足，居民自行避险'
      if(kind==='rescue'&&!reliefSupplies(w,town,power))return '救援人员已到场，等待经费、口粮和饮水'
      const patient=patientHere(w,e)
      if(patient)patient[5]=Math.max(s.day,patient[5]-power)
      return patient?'伤病居民得到照料':kind==='rescue'?'应急物资已送达':'在原址没有见到病人'
    }
    case 'build':{
      const city=c.city
      if(!city||city.site!==plot)return '原有施工计划已经变更'
      if(!power)return '未能到场协助，'+e.detail+'按原计划施工（当前 '+city.progress+'%）'
      const gain=power*4,before=city.levels.length,map=civilization(w.seed)
      city.progress+=gain
      const done=finishSite(map.layout.districts[town],city)
      if(done){
        if(s.civic){
          record(s.civic,town,done)
          if(city.levels.length>before)districtTitles(s.civic,map,town,before)
        }
        return '协助'+e.detail+'施工，直接'+done
      }
      return '协助'+e.detail+'施工，进度 +'+gain+'%（当前 '+city.progress+'%）'
    }
    case 'shortage':return relief(w,e,power)
    case 'dispute':{
      if(power)return '双方达成和解'
      const witness=arrived(w,e).map(d=>d.key)
      if(witness.length)file(s.civic!,{town,law:11,actor:firm(town,2),claimant:office(town),amount:3,proof:[],witness})
      return witness.length?'居民申请核查摊位纠纷':'双方暂时收摊'
    }
    case 'opening':
      if(!arrived(w,e).some(d=>d.key===e.people[0]))return '经营者未能到店'
      b.cool[coolKey(kind,e.p,town)]=Number.MAX_SAFE_INTEGER
      return '开门营业'
    case 'market':return '摊主收市，库存按成交结算'
    case 'research':{
      const scientist=arrived(w,e).find(d=>d.role==='科研员'||d.role==='研究员')
      if(!scientist||!s.civic)return '调查延期'
      return discovery(s,town,e.p,scientist.key)?'研究站留下了样本记录':'已有记录，完成复核'
    }
    default:return e.detail
  }
}
function invalid(w:World,e:Incident){
  const {kind,town}=e,s=w.society
  if(town>=0&&!s.counts[town].people&&catalog[kind].scope==='town')return true
  if(kind==='drought'&&rains(calendar(w).sky))return true
  if(kind==='repair'&&!w.events!.active.some(a=>a.id===e.cause&&a.kind==='closure'))return true
  if(catalog[kind].scope==='town'&&kind!=='drought'&&kind!=='care'&&disaster(w.events,town)==='洪水')return true
  if(kind==='build'&&s.counts[town].city?.site!==e.plot)return true
  if((kind==='pests'||kind==='boar_raid')&&(!w.beds[e.plot]?.planted||w.beds[e.plot].planted>e.start))return true
  if(kind==='wedding'||kind==='reunion'||kind==='opening'||kind==='care'||kind==='research')
    return e.people.some(id=>!s.registry!.rows.some(r=>r[0]===id&&r[3]===town&&r[5]>=0&&
      (kind==='care'?r[5]>s.day:r[5]<=s.day)))
  return false
}
function archive(w:World,e:Incident){
  const b=w.events!,{year,month}=calendar(w),key=year*100+month
  if(b.months[0]?.month!==key){
    b.months.unshift({month:key,people:0,stock:0,damage:0,counts:{}})
    if(b.months.length>60)b.months.pop()
  }
  const row=b.months[0]
  row.counts[e.kind]=(row.counts[e.kind]??0)+1
  row.people=w.society.counts.reduce((n,c)=>n+c.people,0)
  row.stock=w.society.counts.reduce((n,c)=>n+c.stores,0)
  row.damage=b.habitat.filter(loss=>loss>0).length
}
function close(w:World,e:Incident,cancel:boolean){
  const b=w.events!
  e.detail=cancel?'条件改变，活动中止':outcome(w,e)
  if(e.kind==='birds'||e.kind==='bloom'||e.kind==='migration'||e.kind==='rare_sighting')b.revision++
  if(cancel&&e.kind==='opening')b.cool[coolKey(e.kind,e.p,e.town)]=w.time+24*hourMs
  if(e.kind==='closure'&&e.phase>0){
    resumeDuties(b,e.p,w.time)
    releaseRoad(w,e.p,e.start)
  }
  disband(w,e)
  stage(w,e,cancel?6:4,w.time)
  b.active.splice(b.active.indexOf(e),1)
  if((e.kind==='flood'||e.kind==='drought')&&e.town>=0)
    w.society.counts[e.town].event=disaster(b,e.town)??'平年'
  if(b.suggestion?.id===e.id)delete b.suggestion
  const {id,kind,p,town,cause,start,people,detail}=e
  const record:Story={id,kind,p,town,cause,start,people,detail,end:w.time,phase:e.phase,choice:e.choice}
  b.history.unshift(record)
  if(b.history.length>100)b.history.pop()
  if(!cancel){
    archive(w,e)
    stage(w,e,5,w.time)
  }
}
function transition(w:World,e:Incident){
  const cancel=invalid(w,e)
  if(cancel||w.time>=e.end)return close(w,e,cancel)
  if(!e.phase)start(w,e)
  else if(e.phase===1)develop(w,e)
  else stage(w,e,3,e.end)
}
function recover(w:World){
  const b=w.events!
  const living=new Set(w.society.registry!.rows.filter(r=>r[5]>=0).map(r=>r[0]))
  b.bonds=b.bonds.filter(([a,c])=>living.has(a)&&living.has(c))
  const rainy=[1,5].includes(calendar(w).sky)
  b.habitat=b.habitat.map((loss,i)=>{
    if(!loss)return 0
    const succession=b.active.some(e=>e.kind==='regrowth'&&eventRegion(e.p)===i)
    const base=succession?2:(w.society.day%2===0?1:0)
    const bonus=rainy&&w.society.day%3===0?1:0
    return Math.max(0,loss-base-bonus)
  })
  for(const k of Object.keys(b.cool))if(b.cool[k]<=w.time)delete b.cool[k]
}
function hourly(w:World,personal:boolean){
  const b=w.events!,{hour}=calendar(w)
  b.next=nextHour(w.time)
  if(b.returns.length)finishReturns(w)
  if(b.suggestion&&b.suggestion.until<=w.time)delete b.suggestion
  for(const e of b.active.slice())if(invalid(w,e))close(w,e,true)
  for(const e of b.active){
    if(e.phase<1||e.phase>3||isUrgentEvent(e.kind))continue
    if(isNightHour(hour,isEveningEvent(e.kind)))restNightCrew(w,e)
    else if(!e.crew.length&&(hour===7||hour===13||hour===19&&isEveningEvent(e.kind)))dispatch(w,e)
  }
  if(hour===0){
    recover(w)
    evolveScars(w)
    // Major recent tectonic quakes/eruptions/tsunamis can trigger repairable road closures.
    const recentQuake=w.tectonics?.logs.find(l=>w.society.day-l.day<=1&&l.magnitude>=6.8)
    if(recentQuake){
      const map=civilization(w.seed)
      const linkIdx=map.links.findIndex((l,i)=>!l.sea&&l.route.length>6&&
        !b.active.some(a=>a.kind==='closure'&&a.link===i)&&
        distance(map.towns[l.a].p,recentQuake.p)<95)
      if(linkIdx>=0){
        const l=map.links[linkIdx],cutP=l.route[Math.floor(l.route.length/2)]
        const town=w.society.counts[l.a].people?l.a:l.b
        if(w.society.counts[town].people){
          enqueueRoadClosure(w,town,cutP,linkIdx,map.towns[l.a].name+'至'+map.towns[l.b].name)
        }
      }
    }
    for(const e of b.active.slice())if(e.kind==='regrowth'&&!b.habitat[eventRegion(e.p)])close(w,e,false)
  }
  if(w.society.civic){
    transportHour(w,civilization(w.seed),time=>locations({...w,time}))
    const people=attendanceHour(w)
    for(const a of people)if(a.alive&&!a.sick&&(a.task==='生态巡护'||a.task==='野外考察')&&a.p===a.out[a.out.length-1])
      discovery(w.society,a.town,a.p,a.key)
    if(hour%6===0){
      localNews(w,people)
      relay(w,people)
    }
    if(hour===12||hour===15||hour===21)experience(w,people)
  }
  for(const c of candidates(w,hour%6!==0,personal))enqueue(w,c)
}
export function progressEvents(w:World,until:number,personal=true,horizon=until){
  const b=w.events??=eventBook(w.stamp)
  let changed=false
  const earliest=horizon-rules.economy.catchup*dayLength
  if(b.next<earliest)b.next=nextHour(earliest)
  for(;;){
    const first=b.active.reduce<Incident|undefined>((a,e)=>!a||e.due<a.due?e:a,undefined)
    const time=Math.min(b.next,first?.due??Infinity)
    if(time>until)break
    const at={...w,time}
    progressSociety(at,time)
    if(at.society.civic)w.bag.coin=at.society.civic.cash.pet
    if(first&&first.due<=time)transition(at,first)
    else hourly(at,personal&&time>=w.job.start&&time<=w.job.end)
    changed=true
  }
  const advanced=progressSociety(w,until)
  if(w.society.civic)w.bag.coin=w.society.civic.cash.pet
  return advanced||changed
}
