import {planWalk,prepare} from './worldJourney'
import type {World} from './companionWorld'
import {civilization,nearTown} from './worldCivilization'
import {adjust,civilRooms,contract,firm,fits,petPay,record,sectors,stock,title,shopOpen,type Good} from './worldLedger'
import {savings} from './worldFinance'
import {desk} from './worldLaw'
import {modes,position} from './worldTransit'
import {hourMs} from './worldEventData'
import {calendar,dayLength} from './worldCalendar'
import {basinAt} from './worldBiosphere'
import {distance,noise,passable,regionOf,terrain} from './worldMap'
import {crops,unlocked} from './worldRegions'
import {recipes,varieties} from './worldProduction'
import type {ObjectKind,Place} from './worldInteriors'

function consign(w:World,i:number){
  const b=w.society.civic!
  if(!shopOpen(b.regions[i]))return
  if(w.bag.fruit<6||!w.built.includes('house')||w.wish!=='garden'&&w.wish!=='ranch')return
  if(!b.stall){
    if(w.bag.coin<5||!petPay(w,firm(i,2),3,'服务'))return
    b.stall={town:i,units:0,sold:0,revenue:0}
    b.titles.pet_stall=title('pet',firm(i,2))
    record(b,i,'登记私人牧场摊位')
  }
  if(b.stall.town!==i||b.stall.units>=12)return
  const units=Math.min(12-b.stall.units,w.bag.fruit-3)
  w.bag.fruit-=units;b.stall.units+=units
  return '给自己的小摊补了 '+units+' 份果蔬。'
}
export function sale(w:World,i:number){
  const b=w.society.civic!,r=b.regions[i],bag=w.bag
  if(!r||!shopOpen(r))return '店铺尚未营业。'
  const display=consign(w,i)
  if(display)return display
  const shop=firm(i,2)
  if((w.animals?.meat??0)>=2){
    const price=Math.max(2,r.price)*2
    if(b.cash[shop]>=price&&bag.coin===b.cash.pet){
      const order=contract(b,{town:i,kind:'买卖',a:shop,b:'pet',sum:price,due:b.day,rate:0})
      if(order&&petPay(w,shop,-price,'采购')){
        w.animals!.meat=w.animals!.meat!-2
        const tc=w.civ?.towns[i]
        if(tc)tc.stock.肉类=Math.min(999999,(tc.stock.肉类??0)+2)
        order.state='履行'
        return '卖出2份牧场鲜肉，收到 '+price+' 枚贝币。'
      }
    }
  }
  const item=bag.fish?'fish':bag.fruit>=2?'fruit':bag.egg>=4?'egg':bag.milk>=3?'milk':'fruit'
  if(item==='egg'||item==='milk'){
    const n=item==='egg'?4:3,label=item==='egg'?'鸡蛋':'鲜奶'
    const price=Math.max(1,r.price-1)*2
    if(b.cash[shop]<price||bag.coin!==b.cash.pet)return '店里暂时收不下这批货。'
    const order=contract(b,{town:i,kind:'买卖',a:shop,b:'pet',sum:price,due:b.day,rate:0})
    if(!order||!petPay(w,shop,-price,'采购'))return '这次没有成交。'
    bag[item]-=n
    const tc=w.civ?.towns[i]
    if(tc)tc.stock.蛋奶=Math.min(999999,(tc.stock.蛋奶??0)+2)
    order.state='履行'
    return '卖出'+n+'份'+label+'，收到 '+price+' 枚贝币。'
  }
  const n=item==='fish'?1:2,k=item==='fish'?'鱼':'果蔬'
  if(bag[item]<n)return '暂时没有准备出售的东西。'
  const price=Math.max(1,r.price-1)*n
  if(!fits(w.society,i,{[k]:n})||b.cash[shop]<price||bag.coin!==b.cash.pet)return '店里暂时收不下这批货。'
  const order=contract(b,{town:i,kind:'买卖',a:shop,b:'pet',sum:price,due:b.day,rate:0})
  if(!order||!petPay(w,shop,-price,'采购'))return '这次没有成交。'
  adjust(w.society,i,{[k]:n});bag[item]-=n
  order.state='履行'
  return '卖出'+n+'份'+k+'，收到 '+price+' 枚贝币。'
}
function buy(w:World,i:number,kind:ObjectKind){
  const b=w.society.civic!,r=b.regions[i]
  if(!shopOpen(r))return '店铺暂时歇业。'
  const good:Good=kind==='鱼箱'?'鱼':kind==='货架'||kind==='粮箱'?'果蔬':kind==='药柜'?'药材':'粮食'
  const price=r.price+Number(stock(w.society,i,good)<5)
  if(!stock(w.society,i,good))return '货物还没送到。'
  if(!petPay(w,firm(i,2),price,'零售'))return '想了想，还是先留着零钱。'
  adjust(w.society,i,{[good]:-1})
  if(good==='鱼')w.bag.fish++
  else if(good==='果蔬')w.bag.fruit++
  else w.energy=Math.min(100,w.energy+35)
  return '花了 '+price+' 枚贝币，'+(good==='粮食'?'吃了顿热饭。':good==='药材'?'取了药。':'买了'+good+'。')
}
export function serviceDisplay(w:World,p:Place){
  const b=w.society.civic,i=p.town,r=b?.regions[i]
  if(!b||!r)return ''
  switch(p.kind){
    case '牧场摊位':return '在售 '+(b.stall?.units??0)+' 份 · 已售 '+(b.stall?.sold??0)+' 份'
    case '证券交易所':return [0,1,2,5].map(j=>sectors[j]+' '+r.companies[j].value).join(' · ')
    case '物流中心':return '待入库 '+Object.values(r.depot).reduce<number>((sum,n)=>sum+(n??0),0)+' 份 · 在途 '+b.lines.filter(l=>l.to===i).length+' 班'
    case '通信站':return '本地已收到 '+(w.events?.reports.filter(a=>a.town===i&&a.at<=w.time).length??0)+' 条消息'
    case '回收站':return '待处理废料 '+stock(w.society,i,'废料')+' 份'
    case '装配厂':return r.order<0?'车间待排产':'工单 · '+recipes[r.order].name
    case '农场':return r.crop<0?'正在休耕':varieties[r.crop].name+' · '+r.area+' 块田'
    case '法院':case '律师事务所':case '警察局':return '本地在办案件 '+b.cases.filter(c=>c.town===i&&c.stage<8).length+' 件'
    case '金融监管局':return '本地逾期合同 '+b.contracts.filter(c=>c.town===i&&c.state==='违约').length+' 份'
    case '环境监管局':return '排放监测 '+r.pollution+' · 林木 '+r.trees
    case '应急中心':return '区域通报 · '+w.society.counts[i].event
    default:return ''
  }
}
export function business(w:World,p:Place,kind:ObjectKind,room:string){
  const i=p.town,b=w.society.civic!
  if(p.id==='home'&&kind==='粮箱')return '检查了自己的储藏室。'
  if(p.kind==='牧场摊位'&&kind==='收银台')return consign(w,i)??'清点了摊位上的果蔬。'
  if(kind==='收银台')return sale(w,i)
  if(['鱼箱','货架','粮箱','餐桌','菜单','药柜','邮筒','前台','售票机','包裹架','柜台'].includes(kind)){
    if(i<0)return '附近没有营业中的服务点。'
    if(kind==='柜台'){
      if(p.kind==='银行'&&room==='营业厅')return savings(w,i)
      if(civilRooms.includes(room)||p.kind==='公所')return desk(w.society,i,room)
      const notice=serviceDisplay(w,p)
      if(notice)return '在'+p.name+'看了公示。'+notice+'。'
      if(['商贸公司','航运公司','杂货铺','集市'].includes(p.kind)&&w.time-w.job.start>=30*60000){
        const shift=privateWork(w,i)
        if(shift)return shift
      }
      return '问了问当地的风土人情。'
    }
    if(kind==='包裹架'){
      if(!b.delivered[i])return '今天没有新信。'
      b.delivered[i]--;return '收到了从远方捎来的信。'
    }
    if(kind==='邮筒'||kind==='前台'||kind==='售票机'){
      if(!petPay(w,kind==='前台'?firm(i,2):firm(i,5),1,'服务'))return '零钱不够，改天再来。'
      if(kind==='邮筒')b.letters[i]++
      if(kind==='前台')w.energy=Math.min(100,w.energy+60)
      if(kind==='售票机')w.spaces!.pass=1
      return kind==='邮筒'?'把信交给了下一班邮车。':kind==='前台'?'办好入住，休息了一会儿。':'买好了乘车抵用票。'
    }
    return buy(w,i,kind)
  }
  if(kind==='熔炉'){
    if(w.bag.ore<2)return '还差一些矿石。'
    w.bag.ore-=2;w.bag.iron++
    return '把两份矿石炼成了铁锭。'
  }
  if(kind==='育苗床'){
    const g=b.garden
    if(!g.seed||!g.water)return '留着育苗床等下一批种子。'
    g.seed--;g.water--
  }
}
export function boarding(w:World,from:number){
  const map=civilization(w.seed),b=w.society.civic!,origin=nearTown(map,from)
  if(origin<0||w.energy<32||noise(w.seed,Math.floor(w.time/60000))>.35)return
  const route=b.lines.find(l=>{
    if(l.foot||l.from!==origin||l.depart<=w.time+60000||l.held||l.riders.length+(l.guests?.length??0)>=l.seats)return false
    const p=map.towns[l.to].p
    return unlocked(regionOf(p),w.built)&&passable(terrain(w.seed,p),w.built)&&
      (w.wish==='wander'||b.knowledge.roads.includes(l.link))
  })
  if(!route||distance(from,map.towns[origin].p)>24)return
  const fare=modes[route.mode].cost-Number(!!w.spaces?.pass)
  const islandSave=unlocked(11,w.built)&&!w.lands[11]?.visits?modes[1].cost*2:0
  if(w.bag.coin<fare+(origin===0?modes[route.mode].cost:0)+islandSave)return
  return {to:map.towns[origin].p,route,fare,label:modes[route.mode].name}
}
export function onBoard(w:World){
  const trip=w.society.civic?.lines.find(l=>l.id===w.job.ride)
  if(!trip||w.time<trip.depart)return
  const a=position(w,civilization(w.seed),trip)
  return {from:a.p,to:a.q,fraction:a.fraction,walking:false}
}
export function rideJob(w:World,plan:NonNullable<ReturnType<typeof boarding>>,route:number[]){
  if(!route.length||route.length>120)return
  const march=planWalk(w,route)
  const reserve=plan.fare+(plan.route.from===0?modes[plan.route.mode].cost:0)
  const wait=plan.route.depart-march.arrival+Math.ceil(plan.route.duration/hourMs)*hourMs
  if(march.arrival>=plan.route.depart||prepare(w,route,march,wait,{coin:reserve}))return
  if(!petPay(w,firm(plan.route.from,5),plan.fare,'售票'))return
  if(w.spaces?.pass)w.spaces.pass=0
  march.paid=plan.fare
  return {act:'explore' as const,ride:plan.route.id,route,march,start:w.time,end:plan.route.depart+hourMs,thought:'想搭下一班'+plan.label+'，看看沿途的风景。'}
}
export function farmDuration(w:World,i:number){
  const name=crops[w.beds[i].kind],crop=varieties.find(v=>v.name===name)
  const days=crop?.days??(['南瓜','西瓜','棉花','高粱'].includes(name)?14:8)
  const glass=i>=140&&w.built.includes('glasshouse')
  const ashFactor=!glass&&(w.tectonics?.ashDays??0)>0?1.3:1
  return dayLength*Math.max(2,Math.ceil(days*(glass?.4:.65)*ashFactor))
}
export function useHoe(w:World){
  const garden=w.society.civic!.garden
  if(!garden.tools&&w.bag.iron){w.bag.iron--;garden.tools=20}
  if(!garden.tools)return false
  garden.tools--
  return true
}
export function tend(w:World,plant:boolean){
  const garden=w.society.civic!.garden
  if(!garden.seed&&plant&&w.bag.fruit){w.bag.fruit--;garden.seed+=3}
  if(!garden.water&&adjust(w.society,0,{水:-2}))garden.water=8
  if(!garden.water||plant&&(!garden.seed||!useHoe(w)))return false
  garden.water--
  if(plant)garden.seed--
  return true
}
export function gather(w:World,p:number,slot:number,limit:number){
  const b=w.society.civic!,g=b.garden,day=calendar(w).day
  const index=regionOf(p)*4+slot
  const used=(g.cut[index]??0)-day*100
  const n=Math.max(0,used)
  const patch=basinAt(w.society,p)
  if(n>=limit||patch&&!patch.reserves[slot])return false
  if(patch)patch.reserves[slot]--
  while(g.cut.length<=index)g.cut.push(0)
  g.cut[index]=day*100+n+1
  return true
}
function privateWork(w:World,town:number){
  if(town<0||w.energy<45)return
  const b=w.society.civic!,shop=firm(town,2)
  if(w.bag.coin>10&&w.wish!=='builder')return
  if(!shopOpen(b.regions[town])||b.cash[shop]<3||b.contracts.some(c=>c.kind==='雇佣'&&c.a==='pet'&&c.signed===b.day))return
  const job=contract(b,{town,kind:'雇佣',a:'pet',b:shop,sum:3,due:b.day,rate:0})
  if(!job||!petPay(w,shop,-3,'工资'))return
  job.state='履行'
  w.energy-=8
  return '帮商行整理货架，领取了三枚贝币。'
}
export function property(w:World,key:string){
  const b=w.society.civic!
  b.titles['pet_'+key]=title('pet')
  record(b,0,'登记了企鹅的私人建筑')
}
