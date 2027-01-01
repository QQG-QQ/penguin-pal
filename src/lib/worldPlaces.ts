import {arrivalTime} from './worldJourney'
import {business} from './worldExchange'
import {learn,known} from './worldKnowledge'
import {civilJobs,civilRooms,outpostLots,stock} from './worldLedger'
import type {Action,World} from './companionWorld'
import {calendar} from './worldCalendar'
import {cityTile,lotHp,lotKind,lotRemoved} from './worldTown'
import {civilization,nearTown} from './worldCivilization'
import {projectLocation} from './worldExpansion'
import {localTravelers,resident,type LocalPerson} from './worldSociety'
import {cols,connected,distance,fromVillage,noise,passable,regionOf,sightAt,sites,terrain,waterfalls} from './worldMap'
import {neighbors,unlocked,works} from './worldRegions'
import {backDoor,designFor,reception,entrance,habitats,indoorRoute,interior,objects,roomAt,type Furniture,type ObjectKind,type Place,type RoomState,type Stay} from './worldInteriors'

const caveTypes=['天然洞穴','矿洞','树洞','溶洞','地下河','山体裂隙','冰洞','山体裂隙','天然洞穴','溶洞','潮汐洞','水下礁洞']
const catalog=new WeakMap<World['society'],{key:string;list:Place[]}>()
export function spaces(w:World){
  const lmKey=w.landmarkMods?Object.entries(w.landmarkMods).map(([k,m])=>k+':'+m.hp+(m.p??'')+(m.kind??'')+(m.demolished?'d':'')).join(','):''
  const cbKey=w.customBuilds?w.customBuilds.map(b=>b.id+':'+b.kind+':'+b.hp+':'+b.level).join(','):''
  const cityKey=w.society.counts.map(c=>[c.city?.levels.join(''),c.city?.removed?.join(','),c.city?.ruins?Object.entries(c.city.ruins).join(','):'',c.city?.kinds?Object.entries(c.city.kinds).join(','):'',c.city?.extra?.map(e=>e.p+':'+e.kind+':'+e.level+':'+(e.hp??100)).join(',')??''].join('|'))
  const key=[w.seed,w.village,w.home,w.society.civic?.stall?.town,w.society.civic?.settlements.map(v=>[v.id??v.town,v.p,v.homes,v.name??'',v.kinds?.join(',')??'']),...w.built,lmKey,cbKey,...cityKey].join('/')
  const old=catalog.get(w.society)
  if(old?.key===key)return old.list
  const list:Place[]=[],map=civilization(w.seed)
  const clear=(q:number)=>passable(terrain(w.seed,q),w.built)&&cityTile(map.layout,w.society.counts,q,w.built)?.street!==false
  const add=(id:string,p:number,kind:string,level=1,name=kind,town=nearTown(map,p))=>{
    if(!designFor(kind))return
    const doors=[p]
    if(level>=2||habitats[kind]){
      const second=[p+1,p-1,p+cols,p-cols].find(q=>clear(q)&&connected(p,q))
      if(second!==undefined)doors.push(second)
    }
    list.push({id,p,kind,doors,name,level,town,region:regionOf(p)})
  }
  const activeLm=(k:string)=>{
    const m=w.landmarkMods?.[k]
    return !m||(!m.demolished&&m.hp>0)
  }
  const houseMod=w.landmarkMods?.house
  add('home',w.home,w.built.includes('house')&&activeLm('house')?(houseMod?.kind??'木屋'):'帐篷',w.built.includes('loft')&&activeLm('loft')?3:(houseMod?.level??1),houseMod?.name??'家')
  add('friend',sites.visit,'民居',1,'邻居家')
  add('forge',sites.craft,'工坊');add('fire',sites.cook,'露天厨房');add('ruin',sites.explore,'遗迹')
  if(w.village>=12)add('annex',fromVillage(4*34+7),'谷物风车')
  if(w.village>=24)add('clock',fromVillage(10*34+26),'钟楼',2)
  if(w.built.includes('coop')&&activeLm('coop'))add('coop',projectLocation(w,'coop'),w.landmarkMods?.coop?.kind??'鸡舍',w.landmarkMods?.coop?.level??1,w.landmarkMods?.coop?.name??'鸡舍')
  if(w.built.includes('barn')&&activeLm('barn'))add('barn',projectLocation(w,'barn'),w.landmarkMods?.barn?.kind??'牛棚',w.landmarkMods?.barn?.level??1,w.landmarkMods?.barn?.name??'牛棚')
  if(w.built.includes('beacon')&&activeLm('beacon'))add('beacon',projectLocation(w,'beacon'),w.landmarkMods?.beacon?.kind??'山顶灯塔',w.landmarkMods?.beacon?.level??2,w.landmarkMods?.beacon?.name??'山顶灯塔')
  if(w.built.includes('pier')&&activeLm('pier'))add('pier',projectLocation(w,'pier'),w.landmarkMods?.pier?.kind??'河畔凉亭',w.landmarkMods?.pier?.level??1,w.landmarkMods?.pier?.name??'河畔凉亭')
  for(const [j,[key,kind]] of works.entries()){
    if(!w.built.includes(key)||!activeLm(key))continue
    const m=w.landmarkMods?.[key]
    add('b'+j,projectLocation(w,key),m?.kind??kind,m?.level??1,m?.name??kind)
  }
  for(const b of w.customBuilds??[]){
    if(b.hp>0)add('cb_'+b.id,b.p,b.kind,b.level,b.name)
  }
  for(const [i,plan] of map.layout.districts.entries()){
    const town=map.towns[i],city=w.society.counts[i].city
    add('m'+i,town.market,'集市',1,'集市',i)
    if(w.society.civic?.stall?.town===i)add('pet_stall',town.market,'牧场摊位',1,'企鹅的果蔬摊',i)
    if(plan.quay!==undefined)add('q'+i,plan.quay,'码头',1,'码头',i)
    city?.levels.forEach((level,j)=>{
      const plot=plan.parcels[j]
      if(plot&&!lotRemoved(city,j)&&lotHp(city,j)>0){
        const k=lotKind(plan,city,j)
        add('t'+i+'_'+j,plot.p,k,level,k,i)
      }
    })
    for(const a of plan.annexes){
      const level=city?.levels[a.parent]
      if(level&&!lotRemoved(city,a.parent)&&lotHp(city,a.parent)>0)add(a.id,a.p,a.kind,level,a.kind,i)
    }
    for(const [j,e] of (city?.extra??[]).entries()){
      if((e.hp??100)>0)add('te'+i+'_'+j,e.p,e.kind,e.level,e.kind,i)
    }
  }
  for(const v of w.society.civic?.settlements??[]){
    const label=v.name??'驿路新村'
    for(const {id,p,kind} of outpostLots(v))add(id,p,kind,1,label+' · '+kind,v.town)
  }
  add('mine',sites.mine,'矿洞')
  for(const {p,name,area} of sightAt.values())add('n'+area,p,caveTypes[area],1,name)
  for(const p of waterfalls(w.seed)){
    const bank=[p-1,p+1,p-cols,p+cols].find(clear)
    if(bank!==undefined)add('w'+p,bank,'瀑布洞穴')
  }
  catalog.set(w.society,{key,list})
  return list
}
export const placeById=(w:World,id:string)=>spaces(w).find(p=>p.id===id)
const hourOf=(w:World)=>calendar(w).hour
const stayTime=(w:World)=>arrivalTime(w.job)
export function accessReason(w:World,p:Place,host?:number,observer=false){
  const policy=designFor(p.kind),env=habitats[p.kind],hour=hourOf(w)
  if(p.id.startsWith('out')&&w.society.civic?.settlements.some(v=>v.id===undefined&&v.town===p.town&&(v.empty||v.fallen)))return '聚落已荒废'
  if(/^s\d+/.test(p.id)){
    const sid=Number(p.id.slice(1).split('_')[0])
    if(w.society.civic?.settlements.some(v=>v.id===sid&&(v.empty||v.fallen)))return '聚落已荒废'
  }
  if((p.id.startsWith('t')&&!p.id.startsWith('te'))||/^a\d+_/.test(p.id)){
    const i=p.id.startsWith('t')?Number(p.id.split('_')[1]):
      civilization(w.seed).layout.districts[p.town].annexes.find(a=>a.id===p.id)?.parent??Infinity
    const levels=w.society.counts[p.town]?.city?.levels
    if(levels&&i>=levels.length-(w.society.civic?.regions[p.town]?.vacant??0))return '建筑闲置，等待修缮'
  }
  if(!unlocked(p.region,w.built))return '尚未通航'
  if(p.town>=0&&w.society.counts[p.town].event==='洪水'&&p.id!=='home')return '洪水封闭'
  if(!observer&&policy.gate==='私宅'&&p.id!=='home'&&!p.id.startsWith('b')){
    const owner=host!==undefined?resident(w,host):undefined
    if(!owner||!owner.alive||owner.sick||owner.home!==p.p||owner.inside!==p.p||(w.friends[host!]??0)<2||hour<8||hour>=20)return '需要住户邀请'
  }
  if(policy.gate==='职员'&&!reception(p.kind))return '工作人员专用'
  if(policy.gate==='科研'&&(w.wild?.length??0)<3)return '需三种物种观察记录'
  if(policy.gate==='巢穴'&&w.spaces?.places[p.id]?.nest)return '育幼期请勿打扰'
  if(observer&&!env&&(policy.gate==='公开'||policy.gate==='校园'))return ''
  if(policy.gate==='校园'&&((calendar(w).day+4)%7===0||(calendar(w).day+4)%7===6||calendar(w).festival))return '休校'
  if(hour<policy.hours[0]||hour>=policy.hours[1])return '非开放时段'
  if(env?.needs==='游泳'&&[5,6].includes(calendar(w).sky))return '水流危险'
  if(env?.needs==='照明'&&!w.built.includes('beacon')&&w.tool<2)return '需要照明'
  if(env?.needs==='攀爬'&&w.tool<2)return '需要攀爬工具'
  if(env?.needs==='潜水'&&(!w.built.includes('pier')||w.tool<3))return '需要潜水装备'
  return ''
}
const requirements:Record<string,(w:World,state?:RoomState)=>boolean>={
  食材:w=>!!(w.bag.egg||w.bag.fish||w.bag.fruit),商品:w=>!!(w.bag.fish||w.bag.fruit>=2),
  木材:w=>w.bag.wood>=2,材料:w=>w.bag.ore>=2||!!w.bag.iron,饲料:w=>w.built.includes('coop')&&!!w.bag.fruit,
  邮件:(_,s)=>!!s?.mail
}
const needsRepair=(w:World)=>(w.spaces?.wear??0)>=20
function usable(w:World,p:Place,kind:ObjectKind){
  const cap=objects[kind],s=w.spaces?.places[p.id]
  if(kind==='包裹架')return !!w.society.civic?.delivered[p.town]
  if(kind==='熔炉'&&w.bag.ore<2)return false
  if(cap.cost&&!w.bag[cap.cost]||cap.requires&&!requirements[cap.requires](w,s))return false
  if(kind==='鱼箱'&&(p.town<0||!stock(w.society,p.town,'鱼')))return false
  if(kind==='工具箱'&&!needsRepair(w))return false
  if(kind==='售票机'&&w.spaces?.pass)return false
  if(kind==='栖木'&&s?.nest)return false
  return !['讲台','办公桌','仪表'].includes(kind)
}
const interests:Partial<Record<Action,ObjectKind[]>>={
  sleep:['床'],decorate:['衣柜'],mine:['岩层'],cook:['炉灶','餐桌','菜单','熏炉'],feed:['食槽'],
  trade:['收银台','货架','鱼箱'],craft:['工具箱','工作台','熔炉','碎石斗','陶轮'],
  rest:['椅子','长椅','浴池','诊台','药柜','前台','镜子','水井','水潭','餐桌','床'],
  explore:['望远镜','观察点','书架','课桌','资料柜','显微镜','栖木','舞台','站台','售票机','包裹架','镜子','育苗床'],
  forage:['粮箱','磨盘','储物柜','育苗床']
}
function candidates(w:World,act:Action,target:number,from:number){
  const list=spaces(w),preferred=interests[act]!
  return list.filter(p=>{
    if(!known(w,p.p)&&distance(p.p,from)>10&&p.p!==target)return false
    if(p.p!==target&&(act==='sleep'||act==='decorate'||act==='mine'))return false
    if(p.p!==target&&distance(p.p,target)>22&&distance(p.p,from)>16)return false
    return reception(p.kind)&&preferred.includes('柜台')||designFor(p.kind).rooms.some(([, ...items])=>items.some(k=>preferred.includes(k)))
  }).sort((a,b)=>score(a)-score(b))
  function score(p:Place){
    const dist=Math.min(distance(p.p,target),distance(p.p,from)+4)
    const bias=act==='explore'&&w.wish==='wander'&&habitats[p.kind]?-6:
      act==='rest'&&w.energy<18&&p.kind==='餐厅'?-12:act==='craft'&&needsRepair(w)&&designFor(p.kind).rooms.some(([, ...keys])=>keys.includes('工具箱'))?-8:0
    return dist+bias+noise(w.rng,p.p)*9
  }
}
function stayThought(placeName:string,verb:string){
  if(placeName==='家'){
    const homeVerbs:Record<string,string>={睡眠:'睡一觉',坐下:'坐着歇会儿',休息:'休息一会儿',烹饪:'做顿饭',整理仪容:'收拾一下'}
    return '想回家'+(homeVerbs[verb]??verb)+'。'
  }
  const placeVerbs:Record<string,string>={睡眠:'睡一觉',坐下:'坐着歇会儿'}
  return '想去'+placeName+(placeVerbs[verb]??verb)+'。'
}
export function pickSpace(w:World,act:Action,target:number,from:number){
  const verbs=interests[act]
  if(!verbs||act==='explore'&&noise(w.rng,from)<.42&&!sightAt.has(target)||act==='forage'&&noise(w.rng,from)<.88)return
  for(const p of candidates(w,act,target,from)){
    if(accessReason(w,p))continue
    const map=interior(p,w.spaces?.places[p.id])
    const available=map.items.map(({kind},object)=>({kind,object})).filter(a=>{
      const area=map.areas[map.items[a.object].room]
      if(area.staff||area.z<-2&&w.tool<3||area.z>1&&habitats[p.kind]&&w.tool<2)return false
      return verbs.includes(a.kind)&&usable(w,p,a.kind)
    })
    if(!available.length)continue
    const people=occupants(w,p)
    const free=available.filter(({kind,object})=>people.filter(a=>a.object===object).length<objects[kind].capacity)
    if(!free.length)continue
    const urgent=free.find(a=>a.kind==='工具箱'||
      a.kind==='餐桌'&&w.energy<18||a.kind==='包裹架')
    const {kind,object}=urgent??free[Math.floor(noise(w.rng+13,p.p)*free.length)]
    const entry=p.doors.length>1&&distance(from,p.doors[1])<distance(from,p.p)?1:0
    const inside=indoorRoute(map,entry?backDoor:entrance,map.items[object].at)
    if(!inside.length)continue
    const stay:Stay={id:p.id,object,entry}
    return {stay,to:p.doors[entry],seconds:objects[kind].seconds+Math.ceil(inside.length*2/3.5),thought:stayThought(p.name,objects[kind].verb)}
  }
}
const jobs:Record<string,ObjectKind[]>={
  法官:['柜台','资料柜'],律师:['柜台','书架'],调解员:['沙发'],警察:['柜台','仪表'],环保员:['资料柜'],金融监管员:['资料柜'],行政员:['办公桌'],救援员:['仪表','柜台'],银行职员:['柜台','办公桌'],车站职员:['仪表','柜台','站台'],工人:['工作台','仪表','工具箱','磨盘'],
  学生:['课桌'],教师:['讲台'],商人:['办公桌','收银台'],科研员:['显微镜','资料柜'],船长:['仪表','工作台'],
  农户:['磨盘','育苗床'],面包师:['炉灶'],医生:['诊台'],铁匠:['熔炉','工作台'],退休居民:['长椅','椅子']
}
function useBy(w:World,p:Place,person:LocalPerson){
  const {hour,day}=calendar(w)
  if(habitats[p.kind])return ['观察点','水潭']
  if(person.sick)return ['诊台','药柜','床']
  if(designFor(p.kind).gate==='私宅'){
    if(hour<6||hour>=21)return ['床','椅子','沙发']
    const phase=Math.floor(noise(person.key+day*17,Math.floor(hour/2)+p.p)*10)
    if(Math.floor(hour)===12||hour>=17&&hour<19){
      return phase<4?['炉灶','椅子','储物柜']:phase<7?['沙发','椅子','镜子']:['床','椅子','储物柜']
    }
    if(hour>=19){
      if(person.age<14||person.age>=65||phase<3)return ['床','椅子','衣柜']
      if(phase<5)return ['炉灶','椅子','储物柜']
      if(phase<7)return ['书架','望远镜','长椅','储物柜','粮箱','沙发']
      return ['沙发','椅子','镜子']
    }
    if(phase<3)return ['炉灶','椅子','储物柜']
    if(phase<5)return ['床','椅子','衣柜']
    if(phase<7)return ['书架','望远镜','长椅','储物柜','粮箱','沙发']
    return ['沙发','椅子','镜子']
  }
  return jobs[person.role]??['办公桌','柜台','仪表','工作台','资料柜','椅子']
}
export type Occupant={key:number;age:number;sick:boolean;role:string;object:number;elapsed:number}
function interiorPeople(w:World,town:number){
  const people=new Map<number,LocalPerson[]>()
  const add=(a:LocalPerson)=>{
    if(a.inside===undefined)return
    const list=people.get(a.inside)
    if(list)list.push(a)
    else people.set(a.inside,[a])
  }
  for(const id of w.society.homes.keys()){
    const a=resident(w,id)
    if(a.alive&&(town===-1||a.town===town))add(a)
  }
  if(town>=0)for(const a of localTravelers(w,town,true))add(a)
  return people
}
const serviceRooms=Object.fromEntries(civilJobs.slice(1).map((role,i)=>[role,civilRooms[i+1]]))
function seats(w:World,p:Place,people:LocalPerson[]){
  const visitors:Occupant[]=[],inside=interior(p,w.spaces?.places[p.id])
  const usage=inside.items.map(()=>0),roomLoad=inside.areas.map(()=>0)
  const {stay}=w.job
  if(w.job.act!=='visit'&&stay?.id===p.id&&w.time>=stayTime(w)&&usage[stay.object]!==undefined){
    usage[stay.object]++
    roomLoad[inside.items[stay.object].room]++
  }
  const isHome=designFor(p.kind).gate==='私宅'
  const {hour}=calendar(w),night=hour<6||hour>=21
  for(const a of people){
    const wishes=useBy(w,p,a)
    const room=a.sick||isHome?undefined:serviceRooms[a.role]
    for(const kind of wishes){
      let object=-1,bestScore=Infinity
      for(let i=0;i<inside.items.length;i++){
        const o=inside.items[i]
        if(o.kind!==kind||usage[i]>=objects[o.kind].capacity)continue
        if(room&&inside.areas[o.room].name!==room)continue
        if(isHome&&inside.areas[o.room].staff)continue
        const score=isHome
          ?roomLoad[o.room]*4+usage[i]*2+(night&&inside.areas[o.room].name==='卧室'?-3:0)+noise(a.key+i*7,p.p)
          :i
        if(score<bestScore){bestScore=score;object=i}
      }
      if(object<0)continue
      usage[object]++
      roomLoad[inside.items[object].room]++
      visitors.push({key:a.key,role:a.role,age:a.age,sick:a.sick,elapsed:a.elapsed,object})
      break
    }
  }
  return visitors
}
function visitors(w:World,p:Place){
  if(p.id==='home'||p.id==='coop'||p.id==='barn')return []
  return interiorPeople(w,habitats[p.kind]?-1:p.town).get(p.p)??[]
}
export function occupants(w:World,p:Place){
  return seats(w,p,visitors(w,p))
}
function meetingSpot(w:World,place:Place,key:number){
  const person=roomVisitors(w,place).find(a=>a.key===key)
  if(!person)return
  const map=interior(place,w.spaces?.places[place.id])
  const lobby=map.areas.findIndex(a=>!a.staff)
  const targetRoom=person.object!==undefined?map.items[person.object].room:(person.room??lobby)
  let object=person.object??map.items.findIndex(o=>o.room===targetRoom)
  if(object<0)object=map.items.findIndex(o=>o.room===lobby)
  const item=map.items[object]
  if(item&&!map.areas[item.room].staff)return {item,object,map}
}
export function visitStay(w:World,host:number,to:number){
  const person=resident(w,host)
  if(person.inside!==to||!person.alive||person.sick||person.age<6)return
  const place=spaces(w).find(p=>p.p===to&&p.id!=='home')
  if(!place||accessReason(w,place,host))return
  const seat=meetingSpot(w,place,person.key)
  if(!seat||!indoorRoute(seat.map,entrance,seat.item.at).length)return
  return {id:place.id,entry:0,host,object:seat.object}
}
export function roomVisitors(w:World,p:Place){
  const people=visitors(w,p),assigned=seats(w,p,people)
  const objects=new Map(assigned.map(a=>[a.key,a.object]))
  const map=interior(p,w.spaces?.places[p.id])
  const publicRooms=map.areas.map((a,i)=>a.staff?-1:i).filter(i=>i>=0)
  const lobby=publicRooms[0]??0
  const roomLoad=map.areas.map(()=>0)
  for(const {object} of assigned)roomLoad[map.items[object].room]++
  const isHome=designFor(p.kind).gate==='私宅'
  const {hour,day}=calendar(w),night=hour<6||hour>=21
  return people.map(a=>{
    const object=objects.get(a.key)
    if(object!==undefined)return {...a,object,room:map.items[object].room}
    let room=lobby
    if(publicRooms.length>1){
      let best=Infinity
      for(const r of publicRooms){
        const name=map.areas[r].name
        const bias=isHome
          ?(night&&name==='卧室'?-3:(hour>=17&&hour<19&&name==='厨房'?-1.5:0))
          :0
        const score=roomLoad[r]*3+bias+noise(a.key*19+day*7+Math.floor(hour/2),p.p+r*13)
        if(score<best){best=score;room=r}
      }
    }
    roomLoad[room]++
    return {...a,object,room}
  })
}
function activityDay(w:World){
  // Use a single working-hour sample for distant rooms, independent of the camera.
  const at=new Date(w.time)
  at.setDate(at.getDate()-(calendar(w).day-w.spaces!.day))
  at.setHours(12,15,0,0)
  const sample={...w,time:at.getTime(),society:{...w.society,day:w.spaces!.day}}
  const groups=w.society.counts.map((_,i)=>interiorPeople(sample,i))
  const remote=interiorPeople(sample,-1)
  for(const p of spaces(w)){
    if(p.id==='home'||p.id==='coop'||p.id==='barn')continue
    const people=(habitats[p.kind]?remote:groups[p.town])?.get(p.p)
    if(!people?.length)continue
    const assigned=seats(sample,p,people)
    const s=stateFor(w,p)
    s.staff=assigned.length
    for(const {object} of assigned){
      s.used[object]=(s.used[object]??0)+1
    }
  }
}
function stateFor(w:World,p:Place):RoomState{
  w.spaces??={day:calendar(w).day,places:{}}
  const book=w.spaces
  return book.places[p.id]??={stock:0,visits:0,day:book.day,used:{},seen:0}
}
function daily(w:World,p:Place,days:number){
  const env=habitats[p.kind],day=w.spaces!.day
  const town=w.society.counts[p.town]
  const animals=env||p.kind==='鸡舍'||p.kind==='牛棚'||p.kind==='蜂房'
  const indoors=designFor(p.kind).rooms
  const farms=indoors.some(([, ...k])=>k.includes('育苗床'))
  if(!animals&&!town&&!farms&&!w.spaces!.places[p.id])return
  if(env&&!w.spaces!.places[p.id]&&p.id.startsWith('w')&&noise(w.seed,p.p)>.2)return
  const s=stateFor(w,p)
  s.staff=0
  if(animals){
    const chance=env?.humidity??65
    if(!env||noise(day,p.p)<chance/150)s.nest=Math.min(6,(s.nest??0)+1)
    else if(s.nest)s.nest--
  }
  if(farms)s.growth=Math.min(100,(s.growth??0)+days*(town?.event==='干旱'?1:7))
  if(town&&w.society.civic&&designFor(p.kind).gate!=='私宅')s.stock=town.stores
  s.day=day
}
export function progressSpaces(w:World){
  const clock=calendar(w),day=clock.day-Number(clock.hour<12.25)
  if(!w.spaces)w.spaces={day:day-1,places:{}}
  if(day<=w.spaces.day)return false
  const days=day-w.spaces.day
  w.spaces.day=day
  for(const p of spaces(w))daily(w,p,days)
  activityDay(w)
  return true
}
export function activeStay(w:World){
  const stay=w.job.stay
  if(!stay||w.job.survey||w.time<stayTime(w))return
  const place=placeById(w,stay.id)
  if(!place||place.doors[stay.entry]!==w.job.route[w.job.route.length-1])return
  const state=w.spaces?.places[place.id],map=interior(place,state),item=map.items[stay.object]
  if(!item||map.areas[item.room].staff||accessReason(w,place,stay.host))return
  if(w.job.act==='visit'){
    if(place.id==='home'||stay.host===undefined)return
    const person=resident(w,stay.host)
    if(!person.alive||person.sick||person.age<6||person.inside!==place.p||
      w.job.visitKey!==undefined&&person.key!==w.job.visitKey)return
    if(meetingSpot(w,place,person.key)?.item.room!==item.room)return
  }else if(!interests[w.job.act]?.includes(item.kind))return
  return {place,map,item,stay,state}
}
function applyEffect(w:World,p:Place,s:RoomState,item:Furniture){
  const {kind}=item,cap=objects[kind]
  if(cap.cost&&cap.cost!=='coin')w.bag[cap.cost]--
  if(cap.give)w.bag[cap.give]++
  if(cap.energy){
    const g=w.society.civic?.regions[p.town]?.upkeep
    const comfort=g&&['床','沙发','椅子','长椅'].includes(kind)?1-g.houses/500-Number(!g.power)*.1:1
    w.energy=Math.min(100,w.energy+Math.round(cap.energy*comfort))
  }
  if(cap.stock&&cap.stock>0&&kind!=='育苗床')s.stock+=cap.stock
  if(kind==='工具箱')w.spaces!.wear=0
  if(kind==='育苗床')s.growth=Math.min(100,(s.growth??0)+10)
  if(kind==='衣柜'){
    const j=interior(p,s).items.findIndex(o=>o.kind==='沙发')
    if(j>=0)(s.moved??={})[j]=s.moved?.[j]===145?154:145
  }
  if(kind==='陶轮'&&!w.collection.includes('手制陶罐'))w.collection.push('手制陶罐')
  if(['观察点','栖木','显微镜','望远镜','书架','课桌'].includes(kind)){
    const name=habitats[p.kind]?.resource??p.name+'见闻'
    if(!w.collection.includes(name))w.collection.push(name)
  }
}
export function finishStay(w:World){
  const a=activeStay(w)
  if(w.job.act==='visit'&&!a)return '这次没见到要拜访的人，先改天再来。'
  if(!a)return '入口暂时关闭了，留在门外休息。'
  const {place,item,stay}=a,cap=objects[item.kind]
  const route=indoorRoute(a.map,stay.entry?backDoor:entrance,item.at)
  const visiting=w.job.act==='visit'
  if(!route.length||!visiting&&!usable(w,place,item.kind)||w.time-stayTime(w)<((visiting?16:cap.seconds)+route.length*2/3.5)*1000)return '这次没能用上'+item.kind+'。'
  const s=stateFor(w,place)
  s.visits++;s.last=calendar(w).day
  for(const step of route)s.seen|=1<<roomAt(step)
  const room=a.map.areas[item.room]
  if(visiting){
    const person=resident(w,stay.host!)
    w.friends[person.id]++
    const directions=learn(w,place.p,'交谈',person.key)
    return '在'+place.name+'的'+room.name+'里和'+person.name+'聊了一会儿。'+directions
  }
  s.used[stay.object]=(s.used[stay.object]??0)+1
  const layers=w.society.civic!.knowledge.layers
  const layer=habitats[place.kind]?place.kind+' · '+room.floor:room.floor
  if(!layers.includes(layer)&&layers.length<32)layers.push(layer)
  if(['书架','课桌','站台','资料柜'].includes(item.kind))learn(w,place.p,item.kind==='课桌'?'课堂':item.kind==='站台'?'车站':'阅读')
  const result=business(w,place,item.kind,room.name)
  if(result)return result
  applyEffect(w,place,s,item)
  if(['床','炉灶','工作台','岩层','衣柜','食槽'].includes(item.kind))return
  return '在'+place.name+'的'+a.map.areas[item.room].name+'里'+cap.verb+'。'
}
export function validSpaces(w:World){
  const {spaces:book,job:{stay}}=w
  const id=(s:string)=>typeof s==='string'&&/^[a-z][a-z0-9_]{0,23}$/.test(s)
  const number=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
  if(w.job.visitKey!==undefined&&(w.job.act!=='visit'||!number(w.job.visitKey)))return false
  if(stay!==undefined&&(!stay||w.job.act!=='visit'&&!interests[w.job.act]||!id(stay.id)||!number(stay.object)||stay.object>=64||![0,1].includes(stay.entry)||
    stay.host!==undefined&&(!number(stay.host)||stay.host>=neighbors.length)))return false
  if(book===undefined)return true
  if(!book||!number(book.day)||!book.places||typeof book.places!=='object'||Array.isArray(book.places)||
    Object.keys(book.places).length>2048||[book.pass,book.wear].some(n=>n!==undefined&&!number(n)))return false
  return Object.entries(book.places).every(([key,s])=>id(key)&&!!s&&[s.visits,s.stock,s.day,s.seen].every(number)&&
    [s.last,s.nest,s.growth,s.mail,s.staff].every(n=>n===undefined||number(n))&&
    s.used&&typeof s.used==='object'&&!Array.isArray(s.used)&&Object.entries(s.used).every(([k,n])=>/^\d{1,2}$/.test(k)&&+k<64&&number(n))&&
    (s.moved===undefined||!!s.moved&&typeof s.moved==='object'&&!Array.isArray(s.moved)&&
      Object.entries(s.moved).every(([k,n])=>/^\d{1,2}$/.test(k)&&+k<64&&[145,154].includes(n))))
}
