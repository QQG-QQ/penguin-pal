import {cottages, noise, path, plots, sites} from './worldMap'
import type {SyncDocument} from './companionSync'

import {calendar,dayLength,rains,wakeAt,type Weather} from './worldCalendar'
export {calendar,dayLength,seasons,skies,timeLabel} from './worldCalendar'
export const stepMs=390, offlineLimit=2*3600000
export const crops=['草莓','番茄','南瓜','萝卜'], fish=['溪鲈','虹鳟','银鲫','金尾鱼']
export const finds=['发光蘑菇','雪松果','蓝羽毛','星砂','古陶片','萤石']
export const items={wood:'木材',stone:'石头',ore:'铁矿',iron:'铁锭',gem:'晶石',fruit:'果蔬',fish:'鲜鱼',egg:'鸡蛋',milk:'牛奶',coin:'贝币'}
export const actions={
  farm:'打理菜园',fish:'河边垂钓',mine:'深入矿洞',wood:'采伐木材',forage:'林间采集',
  build:'动手建造',cook:'生火做饭',feed:'照顾动物',craft:'锻造工具',explore:'探索遗迹',
  visit:'拜访邻居',trade:'赶集交易',rest:'歇一会儿',sleep:'回家睡觉',decorate:'布置家园'
}
export const wishes={garden:'丰收菜园',angler:'收齐河鱼',builder:'扩建家园',wander:'寻找宝藏',friends:'结交伙伴',ranch:'经营牧场'}
export type Wish=keyof typeof wishes
type Action=keyof typeof actions
type Goods=keyof typeof items
type Costs=Partial<Record<Goods,number>>
export const projects={
  house:['木屋', {wood:5,stone:3}],pier:['河畔凉亭',{wood:6,stone:2}],
  coop:['鸡舍',{wood:4,stone:3,fruit:2}],bridge:['跨河木桥',{wood:8,stone:4}],
  loft:['阁楼与阳台',{wood:10,stone:5,iron:2}],barn:['牛棚',{wood:8,stone:6,coin:3}],
  beacon:['山顶灯塔',{wood:6,stone:12,iron:3,gem:1}]
} as const
type Project=keyof typeof projects
type Mind={mood:number;personality:SyncDocument['pet']['personality'];calm:number;joy:number;stress:number;social:number}
type Job={act:Action;route:number[];start:number;end:number;thought:string;plot?:number;project?:Project}
type Entry={at:number;text:string;important:boolean;oldDay?:number}
export interface World {
  version:1|2;seed:number;rng:number;time:number;stamp:number;energy:number;feeling:number
  morningDay?:number;weather?:Weather
  home:number;bag:Record<Goods,number>;built:Project[];decor:string[];collection:string[]
  beds:{kind:number;watered:number;planted:number}[];journal:Entry[];job:Job
  wish:Wish;planned:Wish|null;affinity:Record<Action,number>;friends:number[];village:number
  depth:number;tool:number;harvest:number;renovations:number;failedFish:number
  modelAt:number;sharedAt:number
}
export function mindOf(doc:SyncDocument):Mind{
  const enabled=doc.brain?.config.moodEnabled!==false
  const {calm=0,happy=0,worry=0,heartache=0,sad=0,jealous=0,sweet=0}=enabled?doc.brain?.emotions??{}:{}
  return {mood:enabled?doc.pet.mood:65,personality:doc.pet.personality,calm,joy:happy,
    stress:worry+sad+heartache+jealous,social:sweet}
}
function zeros<T extends string>(labels:Record<T,string>){
  return Object.fromEntries(Object.keys(labels).map(k=>[k,0])) as Record<T,number>
}
export function migrateClock(w:World){
  if(w.version===2)return
  const offset=w.stamp-w.time,oldDay=1200000
  for(const row of w.journal)row.oldDay=Math.floor(row.at/oldDay)+1
  for(const b of w.beds){
    if(b.planted)b.planted=w.stamp-Math.round((w.time-b.planted)*dayLength/oldDay)
  }
  w.job.start+=offset;w.job.end+=offset
  w.time=w.stamp
  w.morningDay=calendar(w).day
  w.version=2
}
function roll(w:World){
  w.rng=(Math.imul(w.rng,1664525)+1013904223)>>>0
  return w.rng/4294967296
}
function pick<T>(w:World,values:T[]){return values[Math.floor(roll(w)*values.length)]}
function note(w:World,text:string,important=false){
  w.journal.unshift({at:w.time,text,important})
  if(w.journal.length>80)w.journal.pop()
}
export function createWorld(seed:number,now:number,mind:Mind):World{
  const time=now
  const home=pickHome(seed,mind)
  const w:World={version:2,seed,rng:seed,time,stamp:now,energy:90,feeling:0,
    home,bag:zeros(items),built:[],collection:[],decor:[],journal:[],beds:plots.map(()=>({kind:0,watered:0,planted:0})),
    job:{act:'rest',route:[home],start:0,end:time,thought:''},wish:'garden',planned:null,affinity:zeros(actions),
    friends:[0,0],village:0,depth:0,tool:0,harvest:0,renovations:0,failedFish:0,modelAt:0,sharedAt:0}
  w.bag.wood=2
  if(calendar(w).hour>=6)morning(w,mind)
  w.job=decide(w,mind)
  return w
}
function pickHome(seed:number,m:Mind){
  const preference={quiet:1,playful:2,gentle:0,warm:0}
  return cottages[noise(seed,701)<.7?preference[m.personality]:Math.floor(noise(seed,702)*cottages.length)]
}
export const goals:Record<Wish,Action[]>={
  garden:['farm','forage','cook'],angler:['fish','cook'],builder:['wood','mine','build','decorate'],
  wander:['explore','mine','craft'],friends:['visit','trade'],ranch:['feed','farm','trade']
}
export const neighbors=['小栗','阿松']
export function neighborAt(w:World){return Math.floor(new Date(w.time).getHours()/3)%2}
export function neighborJob(w:World,i:number){
  const {day,hour,sky,festival}=calendar(w)
  const shift=Math.floor(hour/3)
  if(shift<2||shift===7)return '休息'
  if(i===neighborAt(w))return festival?'主持集会':'在村口等朋友'
  if(shift===4||festival)return '摆摊'
  if(rains(sky)||sky===3)return '制作家具'
  const jobs=i?['采石','修路','采石','巡林']:['采果','伐木','种花','伐木']
  return jobs[Math.floor(noise(w.seed+day,shift+i*7)*jobs.length)]
}
function villageDay(w:World){
  const before=w.village
  const yesterday=new Date(w.time)
  yesterday.setDate(yesterday.getDate()-1)
  const labor=neighbors.map((_,i)=>neighborJob({...w,time:yesterday.setHours(9-3*i,0,0,0)},i))
  w.village+=labor.filter(a=>a!=='摆摊').length+Number(w.friends[0]+w.friends[1]>10)
  const unlock=[4,12,24].find(n=>before<n&&w.village>=n)
  if(unlock)note(w,'邻居们一起修好了'+(unlock===4?'村口路灯':unlock===12?'风车':'集市钟楼')+'。',true)
}
function morning(w:World,m:Mind){
  const {day,festival}=calendar(w)
  if(w.morningDay!==undefined&&w.morningDay>=day)return
  if(w.morningDay!==undefined&&w.morningDay<day){
    villageDay(w)
    w.feeling=Math.trunc(w.feeling/2)
  }
  w.morningDay=day
  const preference:Record<Mind['personality'],Wish[]>={quiet:['angler','garden'],gentle:['garden','ranch'],playful:['wander','builder'],warm:['friends','ranch']}
  const likes=preference[m.personality]
  const everyday=Object.keys(goals) as Wish[]
  const options=[...everyday,...likes,...likes]
  if(m.mood<45||m.stress>40)options.push('angler','garden','angler')
  if(m.mood>78||m.joy>45)options.push('wander','friends','builder')
  if(festival)options.push('friends','friends','friends')
  if(day&&day%7===0)for(const a of Object.keys(actions) as Action[])w.affinity[a]=Math.trunc(w.affinity[a]*.6)
  for(const wish of everyday)if(goals[wish].some(a=>w.affinity[a]>=5))options.push(wish)
  w.wish=w.planned??pick(w,options)
  note(w,(w.planned?'昨晚想好了，':'今天想试试')+wishes[w.wish]+'。'+(festival?festival+'集会开场了！':''))
  w.planned=null
}
export function mature(w:World,i:number){
  const b=w.beds[i]
  return !!b.planted&&b.watered>=2&&w.time-b.planted>=dayLength*.27
}
export function nextSite(w:World):Project|undefined{
  const list:Project[]=['house']
  if(w.wish==='angler'||w.failedFish>=2)list.push('pier')
  if(w.wish==='ranch')list.push('coop','barn')
  list.push('bridge','coop','pier','loft','barn','beacon')
  return list.find(p=>!w.built.includes(p))
}
function missing(w:World,cost:Costs){
  return (Object.keys(cost) as Goods[]).find(k=>w.bag[k]<cost[k]!)
}
function pay(w:World,cost:Costs){
  if(missing(w,cost))return false
  for(const k of Object.keys(cost) as Goods[])w.bag[k]-=cost[k]!
  return true
}
function material(w:World,k:Goods):Action{
  if(k==='wood')return 'wood'
  if(k==='fruit')return 'forage'
  if(k==='coin')return w.bag.fruit>=2||w.bag.fish?'trade':'forage'
  if(k==='iron'&&w.bag.ore>=2)return 'craft'
  return 'mine'
}
function target(w:World,act:Action,project?:Project){
  if(act==='sleep'||act==='decorate')return w.home
  if(act==='build'){
    if(project==='bridge'||project==='beacon')return sites[project]
    if(project==='pier')return sites.fish
    if(project==='barn'||project==='coop')return sites.feed
    return w.home
  }
  return sites[act]
}
function choices(w:World,m:Mind){
  const {sky,festival}=calendar(w),b=w.bag
  const quiet=m.personality==='quiet',lively=m.personality==='playful'
  const low=m.mood+w.feeling<45||m.stress>48
  const weights:Record<Action,number>={
    farm:m.personality==='gentle'?6:3,fish:quiet||m.calm>42?7:2,mine:low?1:3,wood:2,forage:3,
    build:0,rest:low?10:1,cook:b.fruit||b.fish||b.egg?3:0,feed:w.built.includes('coop')&&b.fruit?5:0,
    craft:b.ore>=2||b.iron&&w.tool<4?4:0,explore:lively||m.joy>40?7:2,
    visit:festival?16:m.personality==='warm'||m.social>18?8:2,trade:b.fruit>=2||b.fish?3:0,
    sleep:0,decorate:w.built.includes('house')&&b.wood>=2?4:0
  }
  if(rains(sky)||sky===3){weights.cook*=3;weights.fish*=w.built.includes('pier')?2:.2;weights.explore*=.3}
  if(w.beds.some((_,i)=>mature(w,i)))weights.farm+=8
  for(const a of Object.keys(weights) as Action[]){
    if(!weights[a])continue
    const bias=1+w.affinity[a]*.08
    weights[a]*=bias*(goals[w.wish].includes(a)?3:1)*(w.job.act===a?.18:1)
  }
  return weights
}
function chooseAction(w:World,m:Mind,project?:Project):[Action,string]{
  const {hour,sky,festival}=calendar(w)
  if(hour>=22||hour<6)return ['sleep','困了，明天再接着忙吧。']
  if(w.energy<18)return w.bag.fruit||w.bag.fish||w.bag.egg?['cook','肚子咕咕叫了，先做点好吃的。']:['rest','累啦，坐在树荫里歇会儿。']
  if(festival&&w.job.act!=='visit'&&roll(w)<.25)return ['visit','集会开始了，去找朋友们！']
  if(project){
    const [title,cost]:readonly [string,Costs]=projects[project],lack=missing(w,cost)
    if(!lack)return ['build','材料够啦，去建'+title+'！']
    if(roll(w)<(w.wish==='builder'||project==='house'?.66:.34))
      return [material(w,lack),'为了建'+title+'，还得攒 '+(cost[lack]!-w.bag[lack])+' 份'+items[lack]+'。']
  }
  if(w.energy>45&&roll(w)<.07)return ['rest','什么也不做，听一会儿风。']
  const weights=choices(w,m)
  let n=roll(w)*Object.values(weights).reduce((s,v)=>s+v,0)
  const a=(Object.keys(weights) as Action[]).find(k=>(n-=weights[k])<0)??'rest'
  const reason=rains(sky)&&a==='fish'?'听着雨声钓鱼，真好。':m.mood+w.feeling<45?'心情有些低落，想换换空气。':
    goals[w.wish].includes(a)?'惦记着「'+wishes[w.wish]+'」，先去'+actions[a]+'。':'忽然想去'+actions[a]+'。'
  return [a,reason]
}
function decide(w:World,m:Mind):Job{
  const project=nextSite(w),[act,thought]=chooseAction(w,m,project)
  const ready=w.beds.findIndex((_,i)=>mature(w,i))
  const thirsty=w.beds.findIndex(b=>b.planted&&b.watered<2)
  const plot=act==='farm'?(ready>=0?ready:thirsty>=0?thirsty:w.beds.findIndex(b=>!b.planted)):undefined
  const to=plot!==undefined&&plot>=0?plots[plot]:target(w,act,project)
  const route=path(w.seed,w.job.route[w.job.route.length-1],to)
  if(!route.length)throw Error('地图目的地不可达')
  const start=w.time
  const end=act==='sleep'?wakeAt(start):start+(route.length-1)*stepMs+30000+Math.floor(roll(w)*60000)
  return {act,route,start,end,thought,plot,project:act==='build'?project:undefined}
}

function collect(w:World,name:string){
  if(!w.collection.includes(name)){
    w.collection.push(name)
    note(w,'第一次发现了「'+name+'」！',true)
  }
}
function farm(w:World,i:number){
  if(i<0)return '菜园长势不错，拔了些杂草。'
  const b=w.beds[i]
  if(!b.planted){
    b.planted=w.time;b.kind=calendar(w).season;b.watered=rains(calendar(w).sky)?2:1
    return '刚种下一株'+crops[b.kind]+'。'
  }
  if(!mature(w,i)){b.watered++;return '给'+crops[b.kind]+'浇过水了。'}
  w.bag.fruit+=3;w.harvest++;b.planted=0
  collect(w,crops[b.kind])
  return '收获了满满一篮'+crops[b.kind]+'。'
}
function fishing(w:World){
  if(roll(w)>.64+w.tool*.045+(w.built.includes('pier')?.1:0)){
    w.failedFish++
    return '鱼又溜走了，下次试试别的饵。'
  }
  const caught=roll(w)<.09?fish[3]:pick(w,fish.slice(0,3))
  w.bag.fish++;w.failedFish=0;collect(w,caught)
  return '钓到了一条'+caught+'！'
}
function produce(w:World,act:Action){
  const b=w.bag
  switch(act){
    case 'mine':
      w.depth++;b.stone+=2+w.tool;b.ore+=1+Number(roll(w)<.4)
      if(w.depth%5===0||roll(w)<.13){b.gem++;collect(w,'星辉晶石');return '矿洞深处有晶石在发光！'}
      return '从矿洞第 '+w.depth+' 层带回了石头和铁矿。'
    case 'wood':b.wood+=2+w.tool;return '捡回了几捆新木材。'
    case 'forage':b.fruit+=2;return '林子里的野果真甜。'
    case 'craft':
      if(w.tool<4&&(!nextSite(w)||b.iron>2)&&pay(w,{iron:1})){
        w.tool++;return '把工具打磨到了 '+w.tool+' 级。'
      }
      if(pay(w,{ore:2})){b.iron++;return '熔炉里出了新铁锭。'}
      return '整理好了工作台。'
    case 'cook':{
      const dish=pay(w,{egg:1,milk:1})?'牛奶布丁':pay(w,{fish:1})?'盐烤鱼':pay(w,{egg:1})?'煎蛋':pay(w,{fruit:1})?'果酱':''
      if(!dish)return '再去找些食材吧。'
      collect(w,dish);w.energy+=42
      return '自己做的'+dish+'，真好吃。'
    }
    case 'feed':
      if(!w.built.includes('coop')||!pay(w,{fruit:1}))return '检查了牧场的围栏。'
      b.egg++
      if(w.built.includes('barn')){b.milk++;return '喂过鸡和奶牛，收了蛋和鲜奶。'}
      return '小鸡吃饱了，捡到一枚鸡蛋。'
    case 'trade':
      if(pay(w,{fish:1})||pay(w,{fruit:2})){b.coin+=3;return '在集市换到了三枚贝币。'}
      return '逛了一圈集市。'
  }
}
const furnishings=['花窗','蓝色信箱','长椅','矮篱笆','盆栽','彩旗']
function finish(w:World){
  const {act,project,plot}=w.job
  switch(act){
    case 'farm':return farm(w,plot!)
    case 'fish':return fishing(w)
    case 'build':
      if(project&&!w.built.includes(project)&&pay(w,projects[project][1])){
        w.built.push(project)
        return '终于建好了'+projects[project][0]+'！'
      }
      return '材料不够，先放一放。'
    case 'decorate':{
      const left=furnishings.filter(s=>!w.decor.includes(s))
      if(!pay(w,{wood:2}))return '还缺一些木材。'
      w.renovations++
      if(!left.length)return '给屋顶换了个颜色。'
      const item=pick(w,left)
      w.decor.push(item)
      return '给家里添了'+item+'。'
    }
    case 'visit':{
      const i=neighborAt(w)
      if(neighborJob(w,i)==='休息')return '邻居已经歇下了，明天再聊吧。'
      w.friends[i]++
      const festival=calendar(w).festival
      if(festival){collect(w,festival+'纪念章');return '和'+neighbors[i]+'在'+festival+'集会上交换了纪念章。'}
      if(w.friends[i]%4===0){w.bag.wood+=2;return neighbors[i]+'送了我两捆木头！'}
      return '和'+neighbors[i]+'聊了会儿天。'
    }
    case 'explore':{
      const treasure=pick(w,finds)
      collect(w,treasure);w.bag.coin++
      return '在遗迹里捡到了'+treasure+'和一枚贝币。'
    }
    case 'sleep':w.energy=100;return '一觉睡到了天亮。'
    case 'rest':w.energy+=38;return '坐在树下，看了一阵云。'
    default:return produce(w,act)!
  }
}
function complete(w:World,m:Mind){
  const {act}=w.job,builds=w.built.length
  const text=finish(w)
  const win=w.built.length>builds,miss=act==='fish'&&w.failedFish>0
  const delta=miss?-2:win?4:goals[w.wish].includes(act)?1:0
  w.feeling=Math.min(15,Math.max(-15,w.feeling+delta))
  const learned=miss?-2:win||goals[w.wish].includes(act)?1:0
  w.affinity[act]=Math.min(7,Math.max(-6,w.affinity[act]+learned))
  w.energy=Math.max(0,Math.min(100,w.energy-(['sleep','rest','cook'].includes(act)?0:['wood','mine','build'].includes(act)?13:6)))
  note(w,text,win)
  if(act==='sleep')morning(w,m)
  w.job=decide(w,m)
}
export function advance(w:World,now:number,m:Mind){
  const before=w.job
  if(now<w.time||now-w.time>offlineLimit){
    w.time=now<w.time?now:now-offlineLimit
    const {hour,day}=calendar(w)
    if(hour>=6&&(w.morningDay===undefined||w.morningDay<day)){
      w.energy=100
      morning(w,m)
    }
    w.job=decide(w,m)
  }
  while(w.job.end<=now){
    w.time=w.job.end
    complete(w,m)
  }
  w.time=now;w.stamp=now
  const {hour,sky}=calendar(w)
  const sleeping=hour>=22||hour<6
  if(sleeping!==(w.job.act==='sleep')||sleeping&&w.job.end!==wakeAt(now)){
    if(!sleeping)morning(w,m)
    w.job=decide(w,m)
  }
  let changed=before!==w.job
  if(rains(sky))for(const b of w.beds){
    if(b.planted&&b.watered<2){b.watered=2;changed=true}
  }
  return changed
}
export function location(w:World){
  const {route,start}=w.job
  const t=Math.max(0,(w.time-start)/stepMs),i=Math.min(route.length-1,Math.floor(t))
  return {from:route[i],to:route[i+1]??route[i],fraction:t-i,walking:i<route.length-1}
}
