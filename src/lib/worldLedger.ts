import type {Society} from './worldSociety'
import type {World} from './companionWorld'
import type {TownDefense} from './worldAbyssData'
import type {Network} from './worldCivilization'
import type {Report} from './worldEventData'
import type {Basin} from './worldBiosphere'
import type {DailyLife} from './worldCommunity'
import type {Industry} from './worldTrades'
import {noise} from './worldMap'
import {rules} from './worldClimate'

export const products=['粮食','种子','水','肥料','工具','矿砂','钢材','零件','燃料','电力','废料','药材','果蔬','鱼','饲料','纤维','木材','成品'] as const
export type Good=typeof products[number]
export type Lot=Partial<Record<Good,number>>
export const sectors=['农场','工厂','商行','公署','银行','运输社'] as const
export type Company={owner:number;wage:number;staff:number;revenue:number;expense:number;profit:number;value:number;closed:boolean}
export type Worker=[sector:number,skill:number,education:number,reputation:number,credit:number,opinion:number,hired:number,wage:number,values:number]
export type Region={
  industry?:Industry
  relocation?:{to:number;left:number;until:number;relief:boolean}
  food?:{pressure:number;due:number;aid:number;hunted:number;gathered:number;fished:number;imports:number;departed:number;abandoned?:number;suspended?:number[]}
  upkeep?:{houses:number;road:number;fleet:number;sewage:number;signal:boolean;power:boolean;blackout?:true}
  batches?:[good:'鱼'|'果蔬',quantity:number,age:number,source:number][]
  stock:Lot;depot:Lot;companies:Company[];price:number;pollution:number;tech:number;wear:number;ore:number;trees:number
  crop:number;area:number;growth:number;health:number;fertile:number;order:number;work:number
  stress:number;vacant:number;green:number;works:number;budget:number;orders:number;demand:number
  outages:number;foodLast:number;water:number;district:number;protected:number
}
export type ContractKind='租赁'|'雇佣'|'买卖'|'借贷'|'运输'|'保险'|'合作'|'存款'|'股权'|'债券'
export type Contract={id:number;town:number;kind:ContractKind;a:string;b:string;sum:number;due:number;rate:number;
  signed:number;state:'有效'|'履行'|'违约'|'清算';asset?:string}
export type Title={owner:string;user:string;tenant:string;manager:string;pledge?:number}
export type Docket={id:number;law:number;revision:number;town:number;filed:number;due:number;actor:string;claimant:string;
  stage:number;proof:string[];witness:number[];amount:number;review:boolean;result:string;contract?:number;officer?:number}
export type Run={id:number;link:number;from:number;to:number;mode:number;depart:number;duration:number;elapsed:number;
  knowledge?:[civil:number,era:number]
  relocation?:'evacuate'|'relief'
  withdrawing?:true
  aid?:number
  guests?:number[];boarding?:[key:number,origin:number,fee:number,payer:string][]
  supplies?:[meals:number,water:number];metres?:number;track?:number[]
  foot?:true
  fresh?:[age:number,origin:number]
  bulk?:Partial<Record<string,number>>
  seats:number;capacity:number;cargo:Lot;contract?:number;mail:Report[];riders:number[];letters:number;delay:number;held:boolean}
export type Knowledge={cells:number[];roads:number[];people:number[];learned:string[];layers:string[];locals:Record<number,number[]>}
export type Settlement={
  trained?:number
  id?:number;p:number;town:number;year:number;homes:number;empty:number;spur:number[];yards?:number[]
  name?:string;people?:number;kinds?:string[];refugee?:boolean
  wall?:number;techEra?:number;alert?:number;underSiege?:boolean;fallen?:boolean;raidsRepelled?:number
}
export type Civic={
  attendance?:import('./worldSociety').Attendance
  visitors?:Record<number,{town:number;at:number;until:number;purpose:'出差'|'探亲';host:number}>
  basins?:Basin[]
  lives?:Record<number,DailyLife>
  paidHours?:Record<number,number>
  version:1;day:number;serial:number;supply:number;cash:Record<string,number>;workers:Record<number,Worker>
  entries:[number,string,string,number,string][];turnover:number;regions:Region[];contracts:Contract[];titles:Record<string,Title>
  cases:Docket[];policies:[number,number,number,number][];history:[number,number,string][];mode:0|1|2
  lines:Run[];arrivals:Record<number,number>;post:[number,number,Report][];roads:number[];bridges:number[];letters:number[];delivered:number[]
  knowledge:Knowledge;garden:{seed:number;water:number;manure:number;tools:number;fed:number;cut:number[]}
  years:[number,number,number,number,number][];settlements:Settlement[]
  losses:number;issued:number;resolved:number;stall?:{town:number;units:number;sold:number;revenue:number}
}
export const outpostKinds=[
  '驿路客栈','粮仓','货栈','诊所','民居','木工坊','菜市场','学校','巡防所','医院',
  '面包店','图书馆','科研站','公园','电力站','银行','应急中心','冶炼厂','餐厅','剧院'
]
const townNameA=['青岚','松溪','望海','白杨','石桥','明川','风鸣','星野','晨露','云杉','翠谷','芦洲','赤岩','暖泉','霜林','新禾','晴沙','碧湾','安澜','栖霞','南坡','北渡','清河','远帆']
const townNameB=['村','镇','庄','集','湾','坪','里','堡','营','渡']
export function settlementName(seed:number,p:number,existing:Set<string>,refugee=false){
  const bPool=refugee?['避难营','新镇','安居村','栖霞庄','望川堡','明灯镇']:townNameB
  for(let k=0;k<townNameA.length*bPool.length;k++){
    const a=townNameA[Math.abs(seed+p*7+k*13)%townNameA.length]
    const b=bPool[Math.abs(Math.floor(p/17)+k*5)%bPool.length]
    const name=refugee&&b.length>1?a.slice(0,1)+b:a+b
    if(!existing.has(name))return name
  }
  return '新垦镇'
}
export function settlementTier(site:Settlement){
  const h=site.homes,pop=site.people??h*4
  if(h>=10||pop>=48)return '独立新城'
  if(h>=6||pop>=24)return '成长小镇'
  if(h>=3||pop>=12)return '新兴村落'
  return site.refugee?'避难营地':'拓荒营地'
}
export function outpostLots(site:Settlement){
  const baseId=site.id!==undefined?'s'+site.id:'out'+site.town
  return (site.yards??[site.p]).map((p,j)=>({
    p,id:baseId+(j?'_'+j:''),kind:site.kinds?.[j]??outpostKinds[j%outpostKinds.length]
  }))
}
export const person=(id:number)=>'r'+id
export const firm=(town:number,sector:number)=>'f'+town+'_'+sector
export const office=(town:number)=>firm(town,3)
export const bank=(town:number)=>firm(town,4)
export function projectFunding(b:Civic,i:number,need:number){
  const treasury=office(i)
  const local={payer:treasury,label:sectors[3],available:b.cash[treasury]??0,need}
  if(local.available>=need)return local
  for(const j of [2,5,0]){
    const co=b.regions[i].companies[j]
    if(co.closed||!co.staff)continue
    const payer=firm(i,j),reserve=60+5*co.staff*Math.max(3,co.wage)
    const available=b.cash[payer]-reserve
    if(available<need)continue
    const debt=b.contracts.reduce((n,c)=>n+(c.state==='有效'&&c.kind==='借贷'&&c.b===payer?c.sum:0),0)
    if(available-debt>=need)return {payer,label:sectors[j],available:available-debt,need}
  }
  return local
}
export const pet='pet'
export function title(owner:string,manager=owner):Title{return {owner,user:owner,tenant:'',manager}}
export function record(b:Civic,town:number,text:string){
  b.history.push([b.day,town,text])
  if(b.history.length>128)b.history.shift()
}
export function account(b:Civic,key:string){
  const match=/^f(\d+)_(\d+)$/.exec(key)
  return match?b.regions[Number(match[1])]?.companies[Number(match[2])]:undefined
}
export function ledgerPartyName(map:Network,key:string,residentName?:(id:number)=>string){
  if(key===pet)return '桌宠'
  if(key==='escrow')return '在途托管'
  const firmMatch=/^f(\d+)_(\d+)$/.exec(key)
  if(firmMatch){
    const town=map.towns[Number(firmMatch[1])]?.name??'城镇'
    const sector=sectors[Number(firmMatch[2])]??'机构'
    return town+sector
  }
  const personMatch=/^r(\d+)$/.exec(key)
  if(personMatch)return residentName?residentName(Number(personMatch[1])):'居民'
  return key
}
export function summarizeLedger(entries:Civic['entries'],match:(key:string)=>boolean){
  let income=0,expense=0
  const byItem=new Map<string,{item:string;income:number;expense:number}>()
  const rows:{day:number;dir:'in'|'out';amount:number;item:string;party:string}[]=[]
  for(const [day,from,to,amount,item] of entries){
    const isIn=match(to),isOut=match(from)
    if(isIn===isOut)continue
    const row=byItem.get(item)??{item,income:0,expense:0}
    if(isIn){income+=amount;row.income+=amount;rows.push({day,dir:'in',amount,item,party:from})}
    else{expense+=amount;row.expense+=amount;rows.push({day,dir:'out',amount,item,party:to})}
    byItem.set(item,row)
  }
  const items=[...byItem.values()].sort((a,b)=>(b.income+b.expense)-(a.income+a.expense))
  return {income,expense,net:income-expense,items,rows:rows.reverse()}
}
export function transfer(b:Civic,from:string,to:string,n:number,why:string){
  if(!Number.isSafeInteger(n)||n<=0||from===to||!(b.cash[from]>=n)||!Number.isSafeInteger(b.cash[to]+n))return false
  b.cash[from]-=n;b.cash[to]+=n
  b.entries.push([b.day,from,to,n,why])
  if(b.entries.length>96)b.entries.shift()
  b.turnover+=n
  if(['工资','采购','零售','运费','纳税','加工','服务','维修','货款','工程','售票','保险费','赔付','利息','科研投入','培训','翻新','联建翻新','企业联建','设备维修','铁路联建','抢修','战后重建','医疗','医疗救助','狱政经费'].includes(why)){
    const a=account(b,from),c=account(b,to)
    if(a)a.expense+=n
    if(c)c.revenue+=n
  }
  return true
}
export function petPay(w:World,other:string,amount:number,why:string){
  const b=w.society.civic
  if(!b||w.bag.coin!==b.cash.pet)return false
  if(!transfer(b,amount>0?pet:other,amount>0?other:pet,Math.abs(amount),why))return false
  w.bag.coin=b.cash.pet
  return true
}
export function stock(s:Society,i:number,k:Good){
  return k==='粮食'?s.counts[i].stores:s.civic!.regions[i].stock[k]??0
}
export function provisions(r:Region){
  return r.food??={pressure:0,due:0,aid:0,hunted:0,gathered:0,fished:0,imports:0,departed:0}
}
export const availableFood=(s:Society,i:number)=>s.counts[i].stores+stock(s,i,'鱼')+stock(s,i,'果蔬')
export const foodReserve=(s:Society,i:number)=>Math.ceil(s.counts[i].people*rules.food.reserveDays/10)
export function abandon(s:Society,i:number,td?:TownDefense,civ?:World['civ']){
  const c=s.counts[i]
  if(c.people)return
  if(td){
    for(const role of Object.keys(td.roles) as (keyof typeof td.roles)[])td.roles[role]=0
    td.underSiege=td.curfew=td.conscription=false
    td.scoutNet=td.evacuated=td.patrol=td.siegeDays=td.alert=td.warTax=0
  }
  const tc=civ?.towns[i]
  if(tc&&civ){
    const d=tc.demo
    if(d.total){
      d.displaced=(d.displaced??0)+d.total
      civ.totalMacroPop=Math.max(0,civ.totalMacroPop-d.total)
      if(s.civic)record(s.civic,i,d.total+' 名外围居民转入城外临时避难')
    }
    d.total=d.young=d.adult=d.elder=0
    tc.foodOutput=tc.livestockOutput=tc.powerGen=tc.powerDemand=tc.powerDeficit=0
    tc.gov.police=tc.gov.drones=tc.gov.crimeRate=tc.citizenArmedPct=0
    const force=tc.forces
    force.army=force.militia=force.adventurer=force.vigilante=force.coalition=0
    for(const fac of civ.facilities)if(fac.town===i)fac.active=false
    for(const link of civ.energyLinks)if(link.from===i||link.to===i)link.flow=0
  }
  if(!s.civic)return
  const b=s.civic,r=b.regions[i],f=provisions(r)
  r.water=0
  if(r.upkeep){
    r.upkeep.signal=r.upkeep.power=false
    delete r.upkeep.blackout
  }
  if(f.abandoned!==undefined)return
  f.abandoned=b.day;f.due=r.demand=c.farms=r.area=r.growth=r.work=0
  r.crop=r.order=-1
  f.suspended=r.companies.flatMap((co,j)=>co.closed?[]:[j])
  for(const co of r.companies){co.staff=0;co.closed=true}
  r.industry?.staff.fill(-1);r.industry?.demand.fill(0)
  record(b,i,'最后一位居民离开，聚落废弃，房屋逐渐荒芜')
}
export function resettleTown(s:Society,i:number){
  const b=s.civic!,r=b.regions[i],f=r.food
  if(!s.counts[i].people||f?.abandoned===undefined)return
  for(const j of f.suspended??[3,4])r.companies[j].closed=false
  delete f.abandoned;delete f.suspended
  f.pressure=0
  record(b,i,'居民重新定居，恢复因弃城暂停的机构和招聘')
}
export const capacity=(k:Good)=>k==='粮食'?200:10000
export function updateOutages(s:Society,i:number){
  const b=s.civic!,r=b.regions[i],grid=r.upkeep!,before=r.outages
  r.outages=Number(!stock(s,i,'水'))+Number(!grid.power)+Number(stock(s,i,'废料')>40||grid.sewage>70)
  if(!before!==!r.outages)record(b,i,r.outages?'公共设施出现故障':'公共服务恢复')
}
export function fits(s:Society,i:number,lot:Lot){
  return (Object.keys(lot) as Good[]).every(k=>{
    const next=stock(s,i,k)+lot[k]!
    return Number.isSafeInteger(next)&&next>=0&&next<=capacity(k)
  })
}
export const shopOpen=(r:Region)=>!!r?.companies[2].staff&&!r.companies[2].closed&&r.upkeep?.houses!==100
export function adjust(s:Society,i:number,lot:Lot,source=i,age=0){
  if(!fits(s,i,lot))return false
  for(const k of Object.keys(lot) as Good[]){
    if(k==='鱼'||k==='果蔬')rotateFood(s,i,k,lot[k]!,source,age)
    const n=stock(s,i,k)+lot[k]!
    if(k==='粮食')s.counts[i].stores=n
    else s.civic!.regions[i].stock[k]=n
    const grid=s.civic!.regions[i].upkeep
    if(k==='电力'&&!n&&grid)grid.power=grid.signal=false
  }
  return true
}
export function debitFood(r:Region,k:'鱼'|'果蔬',amount:number){
  const batches=r.batches!
  for(const a of batches){
    if(amount<=0)break
    if(a[0]!==k)continue
    const used=Math.min(a[1],amount)
    a[1]-=used;amount-=used
  }
  r.batches=batches.filter(a=>a[1])
}
export function rotateFood(s:Society,i:number,k:'鱼'|'果蔬',delta:number,source=i,age=0){
  const r=s.civic!.regions[i],batches=r.batches??=[]
  const stored=batches.reduce((n,a)=>a[0]===k?n+a[1]:n,0)
  const untracked=stock(s,i,k)-stored
  if(untracked>0)batches.push([k,untracked,0,i])
  if(delta>0){
    const same=batches.find(a=>a[0]===k&&a[2]===age&&a[3]===source)
    if(same)same[1]+=delta
    else batches.push([k,delta,age,source])
    if(age)batches.sort((a,b)=>b[2]-a[2])
  }
  if(delta<0)debitFood(r,k,-delta)
}
export function contract(b:Civic,terms:Omit<Contract,'id'|'signed'|'state'>){
  if(b.contracts.length>=180){
    const old=b.contracts.findIndex(c=>(c.state==='履行'||c.state==='清算')&&!b.cases.some(d=>d.contract===c.id&&d.stage<8))
    if(old<0)return
    b.contracts.splice(old,1)
  }
  const c:Contract={...terms,id:++b.serial,signed:b.day,state:'有效'}
  b.contracts.push(c)
  return c
}
export function registerWorker(b:Civic,key:number,seed:number){
  b.workers[key]=[-1,1,Math.floor(noise(seed,key)*4),50,60,0,0,0,Math.floor(noise(seed+17,key)*100)]
  b.cash[person(key)]=0
}
export function districtTitles(b:Civic,map:Network,i:number,index:number){
  b.titles['t'+i+'_'+index]=title(office(i))
  for(const a of map.layout.districts[i].annexes){
    if(a.parent===index)b.titles[a.id]=title(office(i))
  }
}
export function startCivic(w:World,map:Network){
  const s=w.society
  if(s.civic)return s.civic
  const b:Civic={version:1,day:s.day,serial:0,supply:0,cash:{pet:w.bag.coin,escrow:0},workers:{},entries:[],turnover:0,
    regions:[],contracts:[],titles:{home:title(pet),ranch:title(pet)},cases:[],policies:[],history:[],mode:1,
    lines:[],arrivals:{},post:[],roads:[],bridges:[],letters:map.towns.map(()=>0),delivered:map.towns.map(()=>0),
    knowledge:{cells:[],roads:[],people:[],learned:[],layers:[],locals:{}},
    garden:{seed:16,water:24,manure:8,tools:20,fed:-1,cut:[]},years:[],settlements:[],losses:0,issued:0,resolved:0}
  for(const [key,,,,,until] of s.registry!.rows){
    if(until<0)continue
    registerWorker(b,key,w.seed)
    b.cash[person(key)]=25+Math.floor(noise(w.seed,key)*40)
  }
  for(const [i,n] of w.friends.entries()){
    const row=s.registry!.rows[i]
    if(n>0&&row&&row[5]>=0)b.knowledge.people.push(row[0])
  }
  for(const [i,t] of map.towns.entries()){
    const c=s.counts[i],companies=sectors.map((_,j)=>{
      b.cash[firm(i,j)]=400+c.people*(j===4?16:6)
      return {owner:-1,wage:2,staff:0,revenue:0,expense:0,profit:0,value:10,closed:false}
    })
    b.regions.push({companies,depot:{},stock:{种子:36,水:50,肥料:16,工具:16,矿砂:5,钢材:4,零件:6,燃料:21,电力:6,废料:0,药材:4,果蔬:9,鱼:t.harbor?12:0,饲料:8,纤维:6,木材:20,成品:4},
      price:3,pollution:0,tech:0,wear:0,ore:Math.floor(t.ore*1800+180),trees:Math.floor(t.resource*750+120),
      crop:-1,area:0,growth:0,health:100,fertile:0,order:-1,work:0,stress:0,vacant:0,green:0,works:0,
      budget:0,orders:0,demand:0,outages:0,foodLast:c.stores,water:0,district:0,protected:0})
    for(let j=0;j<(c.city?.levels.length??0);j++)districtTitles(b,map,i,j)
    b.titles['field'+i]=title(office(i),firm(i,0))
  }
  for(const key of w.built)b.titles['pet_'+key]=title(pet)
  b.supply=Object.values(b.cash).reduce((a,n)=>a+n,0)
  s.civic=b
  return b
}
export const civilJobs=['行政员','法官','律师','调解员','警察','环保员','金融监管员','救援员']
export const civilRooms=['服务大厅','法院','法律援助','调解室','警务接待','环境监管','金融监管','应急服务']
export const civilSites=['公所','公所','公所','公所','巡防所','巡防所','银行','消防站']
export function sectorRole(sector:number,key:number,original:string){
  if(sector===3&&['医生','教师','草药师','科研员','护林员'].includes(original))return original
  if(sector===3)return civilJobs[key%civilJobs.length]
  if(sector===4)return '银行职员'
  if(sector===2&&!['教师','医生','护林员','科研员','草药师'].includes(original)&&key%3===0)return '商人'
  if(sector===5)return original==='船长'?'船长':'车站职员'
  if(sector===1)return ['铁匠','木匠','矿工'].includes(original)?original:'工人'
  if(sector===0)return ['果农','养蜂人','牧场主'].includes(original)?original:'农户'
  if(sector<0)return '待业居民'
  return original
}
