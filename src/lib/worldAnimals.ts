import type {World} from './companionWorld'
import {dayLength} from './worldCalendar'
import {basinAt} from './worldBiosphere'
import {noise,regionOf} from './worldMap'

export type MountKind='horse'|'deer'|'reindeer'|'camel'|'goat'|'alpaca'|'yak'
export type PetKind='fox'|'arctic_fox'|'fennec'|'cat'|'dog'|'hare'|'squirrel'|'red_panda'|'panda'|'otter'|'hedgehog'|'duck'|'owl'|'parrot'|'seal'|'turtle'
export type TamedKind=MountKind|PetKind
export type LivestockKind='chicken'|'duck'|'goose'|'cow'|'sheep'|'goat'|'pig'|'rabbit'

export interface TamedAnimal {
  id:number
  kind:TamedKind
  name:string
  nick:string
  role:'mount'|'pet'
  bond:number
  at:number
}

export interface Livestock {
  id:number
  kind:LivestockKind
  name:string
  born:number
  fedAt:number
  mood:number
}

export interface AnimalBook {
  next:number
  tamed:TamedAnimal[]
  mount?:number
  livestock:Livestock[]
  huntedAt:number
  pendingFeed?:{kind:LivestockKind|'feed';attempts:number;until:number}
  harvested?:number
  meat?:number
  lastBirth?:number
  huntedCount:number
}

const huntCooldown=2*dayLength
const adultDays=7
const maxLivestockDays=90

export const validTamedKinds=new Set<TamedKind>([
  'horse','deer','reindeer','camel','goat','alpaca','yak',
  'fox','arctic_fox','fennec','cat','dog','hare','squirrel','red_panda',
  'panda','otter','hedgehog','duck','owl','parrot','seal','turtle'
])
export const validLivestockKinds=new Set<LivestockKind>([
  'chicken','duck','goose','cow','sheep','goat','pig','rabbit'
])

interface TameSpec {
  kind:TamedKind
  name:string
  role:'mount'|'pet'
  regions:number[]
  bait:'fruit'|'fish'
  nicks:string[]
  trait?:string
  speed?:number
  load?:number
  snow?:boolean
}

const tameCatalog:TameSpec[]=[
  {kind:'horse',name:'野马',role:'mount',regions:[0,1,9,7],bait:'fruit',nicks:['追风','赤电','流云','青鬃'],trait:'疾行',speed:1.46,load:.55},
  {kind:'deer',name:'骡鹿',role:'mount',regions:[0,1,2,3,9],bait:'fruit',nicks:['踏雪','星角','青蹄','林风'],trait:'林间敏捷',speed:1.34,load:.55},
  {kind:'reindeer',name:'驯鹿',role:'mount',regions:[2,6],bait:'fruit',nicks:['霜角','雪铃','极光','寒风'],trait:'雪地无阻',speed:1.38,load:.5,snow:true},
  {kind:'camel',name:'双峰驼',role:'mount',regions:[7,8],bait:'fruit',nicks:['沙舟','金驼','驼铃','长风'],trait:'大漠负重',speed:1.3,load:.25},
  {kind:'goat',name:'西伯利亚北山羊',role:'mount',regions:[5,6,7,8],bait:'fruit',nicks:['山风','白岩','云岭','雪角'],trait:'翻山越岭',speed:1.3,load:.45},
  {kind:'alpaca',name:'羊驼',role:'mount',regions:[1,5,9],bait:'fruit',nicks:['糯绒','白蓬','咩团','柔云'],trait:'山地驮行',speed:1.28,load:.3},
  {kind:'yak',name:'牦牛',role:'mount',regions:[5,6],bait:'fruit',nicks:['铁蹄','雪峰','玄角','厚背'],trait:'极地重载',speed:1.26,load:.2,snow:true},
  {kind:'fox',name:'赤狐',role:'pet',regions:[2,3,5,9],bait:'fruit',nicks:['火尾','栗子','赤绒','枫影']},
  {kind:'arctic_fox',name:'北极狐',role:'pet',regions:[6],bait:'fish',nicks:['白霜','冰绒','雪丸','寒星']},
  {kind:'fennec',name:'耳廓狐',role:'pet',regions:[7,8],bait:'fruit',nicks:['大耳','沙绒','琥珀','暖风']},
  {kind:'cat',name:'流浪猫',role:'pet',regions:[0,1,9,10],bait:'fish',nicks:['橘团','煤球','咪呜','小墨']},
  {kind:'dog',name:'田园犬',role:'pet',regions:[0,1,9,10],bait:'fish',nicks:['阿黄','旺福','豆包','大麦']},
  {kind:'hare',name:'北极兔',role:'pet',regions:[6,2,3],bait:'fruit',nicks:['雪球','绒耳','糯米','白跳']},
  {kind:'squirrel',name:'加州地松鼠',role:'pet',regions:[0,1,2,9],bait:'fruit',nicks:['松果','蓬尾','花生','栗团']},
  {kind:'red_panda',name:'小熊猫',role:'pet',regions:[2,3,5],bait:'fruit',nicks:['红豆','竹团','糖栗','绒尾']},
  {kind:'panda',name:'大熊猫',role:'pet',regions:[2,3],bait:'fruit',nicks:['圆滚','竹芽','墨团','糯竹']},
  {kind:'otter',name:'欧亚水獭',role:'pet',regions:[0,4,10],bait:'fish',nicks:['河宝','水滑','贝壳','浪团']},
  {kind:'hedgehog',name:'刺猬',role:'pet',regions:[0,1,2,3],bait:'fruit',nicks:['刺球','小栗','果核','圆刺']},
  {kind:'duck',name:'绿头鸭',role:'pet',regions:[0,4,10],bait:'fruit',nicks:['翠羽','嘎嘎','浮萍','水花']},
  {kind:'owl',name:'雪鸮',role:'pet',regions:[6,2],bait:'fish',nicks:['白羽','夜眼','霜翼','星眸']},
  {kind:'parrot',name:'金刚鹦鹉',role:'pet',regions:[3,11],bait:'fruit',nicks:['彩羽','红喙','果果','霓虹']},
  {kind:'seal',name:'港海豹',role:'pet',regions:[10,11],bait:'fish',nicks:['浪花','圆滚','蓝鳍','泡影']},
  {kind:'turtle',name:'绿海龟',role:'pet',regions:[10,11],bait:'fruit',nicks:['青壳','慢悠','珊珊','潮汐']}
]

const specByKind=new Map<TamedKind,TameSpec>(tameCatalog.map(s=>[s.kind,s]))

const livestockNames:Record<LivestockKind,string[]>={
  chicken:['花羽','金冠','小豆','绒球','晨鸣','米粒'],
  duck:['嘎嘎','碧羽','小扁','涟漪','水豆','芦花'],
  goose:['白雪','大鹅','曲颈','云翼','晴羽','朗声'],
  cow:['奶团','斑点','暖铃','青草','醇香','厚蹄'],
  sheep:['云朵','软绒','白团','铃儿','卷毛','雪绒'],
  goat:['白须','山铃','青崖','跳跳','奶糖','小角'],
  pig:['粉团','圆滚','拱拱','福宝','小猪','花鼻'],
  rabbit:['雪耳','绒团','萝卜','跳跳','糯白','软绒']
}

const huntPrey:[string,number[]][]=[
  ['北极兔',[2,3,6]],
  ['野猪',[2,3,5,8]],
  ['绿头鸭',[0,4,10]],
  ['加拿大雁',[0,4,6]],
  ['原鸽',[1,5,7,9]],
  ['骡鹿',[1,2,9]],
  ['西伯利亚北山羊',[5,6,8]]
]

const safeInt=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
const shortStr=(s:unknown)=>typeof s==='string'&&s.length>0&&s.length<=32

export function validAnimals(w:World){
  const book=w.animals
  if(book===undefined)return true
  if(!book||typeof book!=='object')return false
  if(!safeInt(book.next)||!safeInt(book.huntedAt)||!safeInt(book.huntedCount))return false
  const pending=book.pendingFeed
  if(pending!==undefined&&(!pending||!safeInt(pending.until)||!safeInt(pending.attempts)||pending.attempts>3||
    pending.kind!=='feed'&&!validLivestockKinds.has(pending.kind)))return false
  if([book.meat,book.harvested,book.lastBirth].some(v=>v!==undefined&&!safeInt(v)))return false
  if(!Array.isArray(book.tamed))return false
  if(!Array.isArray(book.livestock))return false
  const ids=new Set<number>()
  for(const t of book.tamed){
    if(!t||!safeInt(t.id)||t.id>=book.next||ids.has(t.id))return false
    if(!validTamedKinds.has(t.kind)||!shortStr(t.name)||!shortStr(t.nick))return false
    if(t.role!=='mount'&&t.role!=='pet'||!safeInt(t.bond)||t.bond>100||!safeInt(t.at))return false
    ids.add(t.id)
  }
  if(book.mount!==undefined){
    const chosen=book.tamed.find(t=>t.id===book.mount)
    if(!chosen||chosen.role!=='mount')return false
  }
  for(const a of book.livestock){
    if(!a||!safeInt(a.id)||a.id>=book.next||ids.has(a.id))return false
    if(!validLivestockKinds.has(a.kind)||!shortStr(a.name))return false
    if(!safeInt(a.born)||!safeInt(a.fedAt)||!safeInt(a.mood)||a.mood>100)return false
    ids.add(a.id)
  }
  return true
}

export function ensureAnimals(w:World):AnimalBook{
  return w.animals??={next:1,tamed:[],livestock:[],huntedAt:0,huntedCount:0}
}

export function activeMount(w:World){
  const book=w.animals
  if(!book||book.mount===undefined)return undefined
  return book.tamed.find(t=>t.id===book.mount&&t.role==='mount')
}

export function autoSelectMount(w:World,targetRegion:number,sky=0){
  const book=w.animals
  if(!book)return
  const mounts=book.tamed.filter(t=>t.role==='mount')
  if(!mounts.length)return
  const snowy=sky===3||targetRegion===6
  let best=mounts[0],bestScore=-1
  for(const m of mounts){
    const spec=specByKind.get(m.kind)
    let score=(spec?.speed??1.3)+m.bond*.0015+(spec?.regions.includes(targetRegion)?.18:0)
    if(snowy&&spec?.snow)score+=.35
    if((targetRegion===7||targetRegion===8)&&m.kind==='camel')score+=.3
    if(score>bestScore){bestScore=score;best=m}
  }
  book.mount=best.id
}

export function companionPets(w:World){
  return (w.animals?.tamed.filter(t=>t.role==='pet')??[]).slice(0,2)
}

export function activeCompanionPet(w:World){
  return w.animals?.tamed.find(t=>t.role==='pet')
}

export function mountTrait(kind:TamedKind){
  return specByKind.get(kind)?.trait??''
}

export function livestockCapacity(w:World){
  let cap=0
  if(w.built.includes('coop'))cap+=6
  if(w.built.includes('barn'))cap+=10
  if(w.built.includes('mill'))cap+=4
  if(w.built.includes('glasshouse'))cap+=4
  return cap
}

export function isAdultLivestock(a:Livestock,now:number){
  return now-a.born>=adultDays*dayLength
}

function addLivestock(w:World,kind:LivestockKind,adult:boolean){
  const book=ensureAnimals(w)
  const names=livestockNames[kind]
  const used=new Set(book.livestock.map(a=>a.name))
  const name=names.find(n=>!used.has(n))??(names[book.next%names.length]+'#'+book.next)
  book.livestock.push({
    id:book.next++,
    kind,
    name,
    born:adult?Math.max(0,w.time-adultDays*dayLength):w.time,
    fedAt:w.time,
    mood:75
  })
}

export function stockRanch(w:World){
  const has=(k:LivestockKind)=>!!w.animals?.livestock.some(a=>a.kind===k)
  if(w.built.includes('coop')&&!has('chicken')){
    addLivestock(w,'chicken',true)
    addLivestock(w,'chicken',true)
    addLivestock(w,'duck',true)
    addLivestock(w,'rabbit',true)
  }
  if(w.built.includes('barn')&&!has('cow')){
    addLivestock(w,'cow',true)
    addLivestock(w,'sheep',true)
    addLivestock(w,'goat',true)
    addLivestock(w,'pig',true)
  }
  if(w.built.includes('mill')&&!has('goose')){
    addLivestock(w,'goose',true)
    addLivestock(w,'sheep',true)
  }
}

export function hatchChick(w:World){
  if(!w.built.includes('coop'))return
  const pool:LivestockKind[]=w.built.includes('mill')?['chicken','duck','goose']:['chicken','duck']
  const kind=pool[(w.animals?.next??1)%pool.length]
  addLivestock(w,kind,false)
}

export function availableLivestockKinds(w:Pick<World,'built'>):LivestockKind[]{
  const list:LivestockKind[]=[]
  if(w.built.includes('coop'))list.push('chicken','duck','rabbit')
  if(w.built.includes('barn'))list.push('cow','sheep','goat','pig')
  if(w.built.includes('mill'))list.push('goose')
  return [...new Set(list)]
}

export function regionalWildlifeKinds(region:number):TamedKind[]{
  return tameCatalog.filter(c=>c.regions.includes(region)).map(c=>c.kind)
}

export function raiseLivestockByAi(w:World,preferred?:string):string{
  const pool=availableLivestockKinds(w)
  if(!pool.length)return '还没有建好鸡舍或牛棚，暂时没法添养家禽家畜。'
  const book=ensureAnimals(w),cap=livestockCapacity(w)
  if(book.livestock.length>=cap)return `牧舍栏位已满（${book.livestock.length}/${cap} 只），先照料现有家畜或扩建牧舍再添养。`
  const hungry=hungryLivestockCount(w)
  if(hungry>0)return `牧场还有 ${hungry} 只家畜饿着肚子，先喂饱它们再添新伙伴。`
  const kind=(preferred&&pool.includes(preferred as LivestockKind)?preferred:pool[0]) as LivestockKind
  const labels:Record<LivestockKind,string>={
    chicken:'母鸡',duck:'水鸭',goose:'大白鹅',cow:'奶牛',
    sheep:'绵羊',goat:'奶山羊',pig:'家猪',rabbit:'家兔'
  }
  if(w.bag.fruit<2)return `想给牧场添养一只${labels[kind]}，但还缺 ${2-w.bag.fruit} 份果蔬作口粮。`
  w.bag.fruit-=2
  addLivestock(w,kind,false)
  const added=w.animals!.livestock[w.animals!.livestock.length-1]
  return `给牧场添养了一只新的${labels[kind]}「${added.name}」！`
}

export function attemptTargetedTame(w:World,p:number,preferred?:string):string{
  const book=ensureAnimals(w)
  const region=regionOf(p)
  const regional=tameCatalog.filter(c=>c.regions.includes(region))
  const chosen=(preferred?tameCatalog.find(c=>c.kind===preferred&&c.regions.includes(region)):undefined)
    ??regional.find(c=>!book.tamed.some(t=>t.kind===c.kind))
    ??regional[0]
  if(!chosen)return '这一带没找到可以亲近的野生动物。'
  const baitLabel=chosen.bait==='fish'?'鲜鱼':'果蔬'
  if(w.bag[chosen.bait]<1)return `想寻访并驯服${chosen.name}，但身上没带${baitLabel}。`
  w.bag[chosen.bait]--
  const fresh=!book.tamed.some(t=>t.kind===chosen.kind)
  const draw=noise(w.seed+Math.floor(w.time/60000),p*29+book.tamed.length*7)
  if(draw>(fresh?.72:.45)){
    return `发现了${chosen.name}的踪迹并递上了${baitLabel}，它还有些警惕，下次再来试试。`
  }
  const usedNicks=new Set(book.tamed.map(t=>t.nick))
  const nick=chosen.nicks.find(n=>!usedNicks.has(n))??(chosen.nicks[book.next%chosen.nicks.length]+'#'+book.next)
  const entry:TamedAnimal={
    id:book.next++,
    kind:chosen.kind,
    name:chosen.name,
    nick,
    role:chosen.role,
    bond:35,
    at:w.time
  }
  book.tamed.push(entry)
  if(entry.role==='mount'&&book.mount===undefined)book.mount=entry.id
  if(w.wild&&!w.wild.includes(entry.name))w.wild.push(entry.name)
  return entry.role==='mount'
    ?`专门带着${baitLabel}寻访结识了一只温和的${entry.name}，取名「${nick}」，成了我的新坐骑！`
    :`专门带着${baitLabel}投喂并结识了一只${entry.name}，取名「${nick}」，它决定跟着我一起生活！`
}

export function feedRanchAnimals(w:World){
  const book=ensureAnimals(w)
  let eggs=0,milk=0,woolCoin=0,meat=0
  const adults=new Map<LivestockKind,Livestock[]>()
  for(const a of book.livestock){
    a.fedAt=w.time
    a.mood=Math.min(100,a.mood+10)
    if(!isAdultLivestock(a,w.time))continue
    const group=adults.get(a.kind)??[]
    group.push(a)
    adults.set(a.kind,group)
  }
  const cap=livestockCapacity(w)
  const soldNames:string[]=[]
  const cullAnimal=(kind:LivestockKind,target:Livestock,group:Livestock[])=>{
    book.livestock.splice(book.livestock.indexOf(target),1)
    group.splice(group.indexOf(target),1)
    const yieldMeat=kind==='cow'?8:kind==='pig'?6:kind==='goat'||kind==='sheep'?4:2
    meat+=yieldMeat
    book.meat=(book.meat??0)+yieldMeat
    book.harvested=(book.harvested??0)+1
    soldNames.push(target.name)
    const homeTown=w.civ?.towns[0]
    if(homeTown){
      homeTown.stock.原皮羊毛=Math.min(99999,(homeTown.stock.原皮羊毛??0)+(kind==='cow'||kind==='sheep'||kind==='goat'?2:1))
    }
  }
  // Keep a breeding pair per species first when over surplus.
  const harvestQuota=Math.max(1,book.livestock.length-cap)
  for(const [kind,group] of adults){
    while(group.length>2&&soldNames.length<harvestQuota){
      const oldest=group.reduce((a,b)=>a.born<b.born?a:b)
      if(w.time-oldest.born<14*dayLength)break
      cullAnimal(kind,oldest,group)
    }
  }
  // Break full-pen deadlock (e.g. coop capacity 6 filled by 2 chickens + 2 ducks + 2 rabbits):
  // cull the oldest mature animal (>=14d) when multiple breeding pairs fill the pen or an animal is aged (>=45d).
  if(cap>0&&book.livestock.length>=cap&&soldNames.length===0){
    const pairGroups=[...adults.entries()].filter(([,group])=>group.length>=2)
    let pick:{kind:LivestockKind;animal:Livestock;group:Livestock[]}|undefined
    const pool=pairGroups.length>=2?pairGroups:[...adults.entries()]
    for(const [kind,group] of pool){
      for(const a of group){
        const age=w.time-a.born
        if(pairGroups.length>=2?age<14*dayLength:age<45*dayLength)continue
        if(!pick||a.born<pick.animal.born)pick={kind,animal:a,group}
      }
    }
    if(pick)cullAnimal(pick.kind,pick.animal,pick.group)
  }
  const sold=soldNames.join('、')
  for(const [kind,group] of adults){
    if(kind==='chicken'||kind==='duck'||kind==='goose')eggs+=group.length
    if(kind==='cow'||kind==='goat')milk+=group.length
    if(kind==='sheep'||kind==='rabbit')woolCoin+=group.length
  }
  const pairs=[...adults.entries()].filter(([,group])=>group.length>=2)
  if(pairs.length&&w.time-(book.lastBirth??0)>=7*dayLength&&book.livestock.length<cap){
    addLivestock(w,pairs[book.next%pairs.length][0],false)
    book.lastBirth=w.time
  }else if(!pairs.length&&book.livestock.length>0&&book.livestock.length<cap&&w.time-(book.lastBirth??0)>=14*dayLength&&w.bag.fruit>=2){
    // Recover a lone-animal pen by introducing a breeding mate with real feed cost.
    const lone=[...adults.entries()].find(([,group])=>group.length===1)
    if(lone){
      w.bag.fruit-=2
      addLivestock(w,lone[0],false)
      book.lastBirth=w.time
    }
  }
  const mount=activeMount(w)
  if(mount)mount.bond=Math.min(100,mount.bond+2)
  return {
    eggs:Math.min(4,eggs),sold,meat,
    milk:Math.min(3,milk),
    woolCoin:Math.min(4,woolCoin),
    names:book.livestock.slice(0,3).map(a=>a.name)
  }
}

export function tryTameWildlife(w:World,p:number):string|undefined{
  const book=ensureAnimals(w)
  const region=regionOf(p)
  const regional=tameCatalog.filter(c=>c.regions.includes(region))
  if(!regional.length)return
  const fresh=regional.filter(c=>!book.tamed.some(t=>t.kind===c.kind))
  const pool=fresh.length?fresh:regional
  const draw=noise(w.seed+Math.floor(w.time/60000),p*19+book.tamed.length)
  const chance=fresh.length?.25:.025/(1+book.tamed.length*0.25)
  if(draw>chance)return
  const pick=pool[Math.floor(noise(w.seed+73,p+w.rng)*pool.length)]
  if(w.bag[pick.bait]<(fresh.length?1:6))return
  w.bag[pick.bait]--
  const usedNicks=new Set(book.tamed.map(t=>t.nick))
  const nick=pick.nicks.find(n=>!usedNicks.has(n))??(pick.nicks[book.next%pick.nicks.length]+'#'+book.next)
  const entry:TamedAnimal={
    id:book.next++,
    kind:pick.kind,
    name:pick.name,
    nick,
    role:pick.role,
    bond:35,
    at:w.time
  }
  book.tamed.push(entry)
  if(entry.role==='mount'&&book.mount===undefined)book.mount=entry.id
  if(w.wild&&!w.wild.includes(entry.name))w.wild.push(entry.name)
  return entry.role==='mount'
    ?`用${pick.bait==='fish'?'鲜鱼':'果蔬'}结识了一只温和的${entry.name}，取名「${nick}」，成了我的新坐骑！`
    :`用${pick.bait==='fish'?'鲜鱼':'果蔬'}投喂了一只${entry.name}，取名「${nick}」，它决定跟着我一起生活！`
}

export function trySustainableHunt(w:World,p:number):string|undefined{
  const lowFood=(w.pack?.food??0)<=1&&w.bag.fruit+w.bag.fish<=1
  const lastHunt=w.animals?.huntedAt??0
  if(!lowFood||w.time-lastHunt<huntCooldown)return
  const basin=basinAt(w.society,p)
  if(!basin||basin.game===undefined||basin.game<4)return
  const book=ensureAnimals(w)
  const region=regionOf(p)
  const eligible=huntPrey.filter(([,list])=>list.includes(region))
  const pickList=eligible.length?eligible:huntPrey
  const prey=pickList[Math.floor(noise(w.seed+91,p+w.time)*pickList.length)][0]
  basin.game--
  book.huntedAt=w.time
  book.huntedCount++
  if(w.pack)w.pack.food=Math.min(120,w.pack.food+4)
  else w.bag.fish++
  return `口粮见底，在野外限猎了一只${prey}补足干粮，没有惊扰其余种群。`
}

export function mountSpeedFactor(w:World,sky=0){
  const m=activeMount(w)
  if(!m)return 1
  const spec=specByKind.get(m.kind)
  const base=spec?.speed??1.32
  const snowBonus=spec?.snow&&sky===3?1.12:1
  return (base+m.bond*.0014)*snowBonus
}

export function mountLoadFactor(w:World){
  const m=activeMount(w)
  if(!m)return 1
  return specByKind.get(m.kind)?.load??.5
}

export function describeLivestock(a:Livestock,now:number){
  const labels:Record<LivestockKind,string>={
    chicken:'母鸡',duck:'水鸭',goose:'大白鹅',cow:'奶牛',
    sheep:'绵羊',goat:'奶山羊',pig:'家猪',rabbit:'家兔'
  }
  const adult=isAdultLivestock(a,now)
  return `${a.name}（${adult?labels[a.kind]:'幼崽 · '+labels[a.kind]}）· 状态 ${a.mood}`
}

export function hungryLivestockCount(w:Pick<World,'animals'|'time'>){
  const herd=w.animals?.livestock
  if(!herd?.length)return 0
  return herd.filter(a=>w.time-a.fedAt>=2*dayLength||a.mood<50).length
}

export function stepRanchDay(w:Pick<World,'animals'|'built'|'civ'>,simNow:number,season:number){
  const book=w.animals
  if(!book)return
  for(let i=book.livestock.length-1;i>=0;i--){
    const a=book.livestock[i]
    const unfed=simNow-a.fedAt
    if(unfed>=2*dayLength){
      a.mood=Math.max(0,a.mood-8)
      if(unfed>=7*dayLength&&a.mood===0){
        book.livestock.splice(i,1)
        continue
      }
    }
    if(simNow-a.born>=maxLivestockDays*dayLength){
      book.livestock.splice(i,1)
    }
  }
  if(book.meat&&book.meat>0){
    // Natural winter frost preserves meat without power; non-winter refrigeration requires active town 0 grid power
    // or a real power buffer (>=10) and ACTUALLY consumes 1 unit of electricity (no infinite free 1-unit cold chain!).
    const t0=w.civ?.towns[0]
    let cold=season===3
    if(!cold&&t0){
      const avail=t0.stock.电力??0
      const powered=(t0.powerGen>0&&t0.powerDeficit<t0.powerDemand*0.5&&avail>=1)||avail>=10
      if(powered){
        t0.stock.电力=avail-1
        cold=true
      }
    }
    const rate=cold?30:12
    const day=Math.floor(simNow/dayLength)
    const loss=book.meat>=rate?Math.floor(book.meat/rate):(day%rate===0?1:0)
    book.meat=Math.max(0,book.meat-loss)
  }
}
