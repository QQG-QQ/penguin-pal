import type {Society} from './worldSociety'
import {locality,type Network} from './worldCivilization'
import {rules} from './worldClimate'
import {noise,xOf,yOf,cols,rows} from './worldMap'
import {suitable} from './worldEcology'
import {inhabitants} from './worldSpecies'
import {environment} from './worldNature'
import {basinAt,basins} from './worldBiosphere'
import {file} from './worldLaw'
import {service} from './worldTown'
import {employment,industry,research,researchTeam,specialist,toolmaking,trades} from './worldTrades'
import {profile} from './worldPopulation'
import {abandon,adjust,availableFood,contract,debitFood,firm,foodReserve,office,person,provisions,resettleTown,stock,transfer,record,fits,rotateFood,shopOpen,capacity,updateOutages,type Good,type Lot} from './worldLedger'

type Crop={name:string;group:string;good:Good;days:number;warm:number;wet:number;months:number[]}
export const varieties:Crop[]=[
  {name:'小麦',group:'粮食',good:'粮食',days:12,warm:8,wet:.28,months:[0,2,3]},
  {name:'玉米',group:'粮食',good:'粮食',days:10,warm:16,wet:.38,months:[0,1]},
  {name:'萝卜',group:'蔬菜',good:'果蔬',days:6,warm:5,wet:.35,months:[0,2,3]},
  {name:'草莓',group:'水果',good:'果蔬',days:9,warm:13,wet:.48,months:[0,1]},
  {name:'亚麻',group:'工业原料',good:'纤维',days:15,warm:11,wet:.31,months:[0,1,2]},
  {name:'油菜',group:'经济作物',good:'燃料',days:13,warm:7,wet:.35,months:[0,2,3]},
  {name:'薄荷',group:'药用植物',good:'药材',days:8,warm:12,wet:.52,months:[0,1,2]},
  {name:'香菇',group:'食用菌',good:'粮食',days:7,warm:5,wet:.61,months:[0,2,3]},
  {name:'苜蓿',group:'饲料',good:'饲料',days:6,warm:6,wet:.2,months:[0,1,2,3]}
]
export const recipes:{name:string;sites:string[];days:number;lot:Lot}[]=[
  {name:'采选',sites:['冶炼厂','木工坊','船坞','磨坊'],days:1,lot:{电力:-1,矿砂:6,废料:1}},
  {name:'冶炼',sites:['冶炼厂'],days:2,lot:{电力:-2,矿砂:-3,钢材:2,废料:1}},
  {name:'零件',sites:['冶炼厂','船坞','木工坊'],days:1,lot:{电力:-1,钢材:-1,零件:3}},
  {name:'装配',sites:['装配厂','木工坊','冶炼厂','船坞'],days:2,lot:{电力:-1,零件:-1,木材:-2,工具:5}},
  {name:'纺织',sites:['木工坊','磨坊'],days:1,lot:{电力:-1,纤维:-2,成品:2}},
  {name:'加工饲料',sites:['磨坊'],days:1,lot:{电力:-1,饲料:-4,粮食:2,肥料:1}},
  {name:'堆肥',sites:['回收站','粮仓','排水站'],days:1,lot:{电力:-1,废料:-3,肥料:3}},
  {name:'木炭',sites:['木工坊','磨坊','船坞','冶炼厂'],days:1,lot:{木材:-3,燃料:4,废料:1}}
]
const sites=['粮仓','工坊','杂货铺','公所','银行','车站']
const {adult,retire,yearDays}=rules.population
function workplaces(map:Network,s:Society,i:number){
  const plan=map.layout.districts[i],c=s.counts[i]
  const extra=(c.city?.extra??[]).filter(e=>(e.hp??100)>0)
  const subInd=extra.filter(e=>/工坊|机械厂|冶炼|砖窑|化肥|炼油|加工厂|晶圆|自动化|机甲|制造/.test(e.kind)).length
  const subCom=extra.filter(e=>/集市|商行|货栈|冷链|粮仓/.test(e.kind)).length
  const subPub=extra.filter(e=>/学校|书院|私塾|医院|诊所|科研|量子|巡防|警察|兵营|兵工厂|通信|发射港|船坞/.test(e.kind)).length
  const subTrans=extra.filter(e=>/车站|物流/.test(e.kind)).length
  const coreInd=service(plan,c,plan.parcels[7]?.kind)?1:0
  // Nascent villages before parcel 7 is built (<8 core lots) organize a basic community craft/builder crew
  // so residents can build their first workshop and bootstrap construction instead of stalling 365 days.
  const nascentCraft=!coreInd&&!subInd&&!!c.city&&c.city.levels.length<8&&c.people>=10?1:0
  return sites.map((name,j)=>{
    if(j===0)return c.farms>0&&!!service(plan,c,'水井')?1:0
    if(j===1)return coreInd+subInd+nascentCraft
    if(j===2)return (c.people&&service(plan,c,'水井')?1:0)+subCom
    if(j===3)return (service(plan,c,name)?1:0)+subPub
    if(j===5)return (service(plan,c,name)?1:0)+subTrans
    return service(plan,c,name)?1:0
  })
}
export function initializeServices(map:Network,s:Society){
  basins(s,map.seed)
  for(const [i,r] of s.civic!.regions.entries()){
    const power=stock(s,i,'电力')>0
    const signal=power&&!!service(map.layout.districts[i],s.counts[i],'通信站')
    r.upkeep??={houses:0,road:0,fleet:0,sewage:0,signal,power}
  }
}
export function firstShifts(map:Network,s:Society){
  for(const i of s.counts.keys()){
    const adults=s.registry!.rows.filter(([,born,,town,,health])=>town===i&&health>=0&&s.day-born>=adult*yearDays&&s.day-born<retire*yearDays)
    hiring(map,s,i,adults.map(row=>row[0]),true)
  }
}
function settleAccruedHours(s:Society,i:number,key:number,oldSector:number,reason:string,taxRate=12){
  const b=s.civic!
  const hours=b.paidHours?.[key]??0
  if(b.paidHours)delete b.paidHours[key]
  const worker=b.workers[key]
  if(!hours||oldSector<0||!worker||worker[7]<=0)return
  const wage=Math.ceil(worker[7]*Math.min(40,hours)/40)
  if(!wage)return
  if(!transfer(b,firm(i,oldSector),person(key),wage,'工资')){
    file(b,{town:i,law:4,actor:firm(i,oldSector),claimant:person(key),amount:wage,proof:[reason+'前累计工时 '+hours+' 小时']})
  }else if(wage>2){
    const incomeTax=Math.max(1,Math.floor(wage*Math.max(0.05,Math.min(0.30,taxRate/100))))
    transfer(b,person(key),office(i),incomeTax,'纳税')
  }
}
function hiring(map:Network,s:Society,i:number,workers:number[],initial=false,agroMech=0,autoRate=0,taxRate=12){
  const b=s.civic!,r=b.regions[i]
  const next=r.companies.map(()=>-1)
  // Agricultural mechanization & industrial automation dynamically shift labor from farms to industry & services.
  const farmShare=Math.max(0.10,0.27-agroMech*0.14)
  const indShare=Math.min(0.24,0.17+agroMech*0.06-autoRate*0.04)
  const comShare=Math.min(0.23,0.18+agroMech*0.04+autoRate*0.02)
  const pubShare=Math.min(0.27,0.22+agroMech*0.03+autoRate*0.02)
  const finShare=Math.min(0.10,0.08+agroMech*0.01)
  const shares=[farmShare,indShare,comShare,pubShare,finShare,finShare]
  const wp=workplaces(map,s,i)
  const positions=wp.map((level,j)=>{
    const company=r.companies[j]
    if(initial)company.staff=0
    company.wage=Math.min(8,2+Math.floor(r.price/4)+Number(company.profit>60))
    if(!level||company.closed)return 0
    // Suburban factories, shops, labs, and stations expand real hiring capacity beyond the core lot.
    const suburbSlots=Math.max(0,level-1)*2
    return Math.ceil((shares[j]??0.08)*workers.length)+suburbSlots
  })
  for(const key of workers){
    const worker=b.workers[key],old=worker[0]
    let best=-1,high=-1
    for(const [j,n] of positions.entries()){
      if(!n||j===4&&worker[2]<2)continue
      const qualified=j===3?worker[2]+worker[3]/100:j===1?worker[1]/3:0
      const score=noise(key+map.seed,j)*4+r.companies[j].wage+(old===j?2:0)+qualified
      if(score>high){best=j;high=score}
    }
    if(old!==best&&old>=0)settleAccruedHours(s,i,key,old,best<0?'离岗':'转岗',taxRate)
    worker[0]=best
    if(best<0){worker[6]=worker[7]=0;continue}
    if(old!==best)worker[6]=b.day
    worker[7]=r.companies[best].wage+Math.floor(worker[1]/4)
    positions[best]--
    const co=r.companies[best]
    if(initial)co.staff++
    if(best!==3&&(next[best]<0||co.owner===key))next[best]=key
  }
  for(const [j,key] of next.entries()){
    const co=r.companies[j]
    if(co.owner===key)continue
    const previous=b.contracts.find(t=>t.kind==='合作'&&t.b===firm(i,j)&&t.state==='有效')
    if(previous)previous.state='履行'
    co.owner=key
    if(key<0)continue
    record(b,i,'居民 '+key+' 接手了'+sites[j])
    contract(b,{kind:'合作',town:i,a:person(key),b:firm(i,j),sum:0,due:b.day+365,rate:0})
  }
}
export function workforce(map:Network,s:Society,i:number,monthly:boolean,taxRate=12){
  const b=s.civic!,r=b.regions[i],slots=s.registry!.rows
  const available:number[]=[],absent=new Set(b.lines.flatMap(t=>t.riders))
  const a=b.attendance,tracked=!!a&&a.hour>=7,sick=new Set<number>()
  const plan=map.layout.districts[i],c=s.counts[i]
  // Offline schooling requires an actual healthy working-age on-duty public-sector (sector 3) teacher or educated educator.
  const hasTeacher=slots.some((row,slot)=>{
    if(row[3]!==i||row[5]<0||row[5]>s.day||absent.has(row[0])||b.visitors?.[row[0]])return false
    const prof=profile(s,slot)
    return prof.age>=adult&&prof.age<retire&&b.workers[row[0]]?.[0]===3&&(prof.role==='教师'||(b.workers[row[0]]?.[2]??0)>=2)
  })
  const schoolOpen=service(plan,c,'学校')>0&&!r.companies[3].closed&&r.companies[3].staff>0&&hasTeacher
  const vocationalOpen=schoolOpen&&service(plan,c,'图书馆')>0&&r.companies[3].staff>=2
  for(const [slot,row] of slots.entries()){
    if(row[3]!==i||row[5]<0)continue
    const key=row[0],worker=b.workers[key],age=profile(s,slot).age
    if(age<adult||age>=retire){
      if(age>=retire&&worker[0]>=0)settleAccruedHours(s,i,key,worker[0],'退休',taxRate)
      worker[0]=-1;worker[6]=worker[7]=0
      if(monthly&&age>=6&&age<adult&&row[5]<=s.day&&!absent.has(key)){
        const attended=tracked?(a!.lessons[key]??0)>=12:(schoolOpen&&noise(s.day+17,key)<0.28)
        if(attended)worker[2]=Math.min(9,worker[2]+1)
      }
    }else{
      available.push(key)
      // Paid adult vocational training when staffed school + library exist.
      if(monthly&&vocationalOpen&&worker[2]<5&&row[5]<=s.day&&!absent.has(key)&&
        (b.cash[person(key)]??0)>=12&&noise(s.day+29,key)<0.08&&transfer(b,person(key),firm(i,3),2,'职业培训')){
        worker[2]=Math.min(9,worker[2]+1)
      }
    }
    if(row[5]>s.day)sick.add(key)
    if(row[5]>s.day||b.visitors?.[key])absent.add(key)
  }
  const open=workplaces(map,s,i)
  const vacancy=r.companies.some((co,j)=>co.owner>=0&&b.workers[co.owner]?.[0]!==j)
  const hire=monthly||vacancy||!available.some(key=>b.workers[key][0]>=0)
  const labor=r.companies.map(co=>{co.staff=0;return 0})
  const onDuty=new Set<number>()
  for(const key of available){
    const worker=b.workers[key],j=worker[0],co=r.companies[j]
    if(!co||co.closed||!open[j]){
      if(j>=0&&b.paidHours?.[key])settleAccruedHours(s,i,key,j,'停业',taxRate)
      continue
    }
    const shift=tracked?a!.work[key]:undefined
    const hours=shift&&shift[0]===i&&shift[1]===j?shift[2]:0
    const week=b.paidHours??={}
    // Pro-rate a contracted week. Count certified sick leave at half a shift.
    // During multi-day offline catchup (a.hour < 7), hourly attendance wasn't stepped, so fall back to standard shift.
    if(tracked)week[key]=Math.min(56,(week[key]??0)+(sick.has(key)?4:Math.min(8,hours)))
    const worked=tracked?week[key]:40
    const wage=Math.ceil(worker[7]*Math.min(40,worked)/40)+Number(worked>=40&&(!tracked||hours>=8)&&co.profit>60&&b.cash[firm(i,j)]>worker[7])
    if(key%7===s.day%7){
      delete week[key]
      if(wage&&!transfer(b,firm(i,j),person(key),wage,'工资')){
        const proof=['约定工资与支付失败记录']
        if(hours)proof.push('上日到岗 '+hours+' 小时')
        file(b,{town:i,law:4,actor:firm(i,j),claimant:person(key),amount:wage,proof})
        worker[0]=-1;worker[6]=worker[7]=0
        continue
      }
      const incomeTax=wage>2?Math.max(1,Math.floor(wage*Math.max(0.05,Math.min(0.30,taxRate/100)))):0
      if(incomeTax>0)transfer(b,person(key),office(i),incomeTax,'纳税')
    }
    if(absent.has(key)||tracked&&!hours)continue
    if(monthly&&worker[1]<9&&noise(s.day,key)<.2+worker[2]*.04)worker[1]++
    co.staff++
    onDuty.add(key)
    labor[j]+=worker[1]*(tracked?Math.min(1,hours/8):1)
  }
  if(r.industry)for(const [j,key] of r.industry.staff.entries()){
    const sector=trades[j].sector
    if(key>=0&&(b.workers[key]?.[0]!==sector||r.companies[sector].closed||!open[sector]))r.industry.staff[j]=-1
  }
  const candidates=hire?available.filter(key=>!absent.has(key)):undefined
  return {labor:labor.map(Math.round),onDuty,candidates}
}
function agriculture(map:Network,s:Society,i:number,hands:number,season:number){
  const c=s.counts[i],t=map.towns[i],b=s.civic!,r=b.regions[i]
  if(!hands||!c.farms||!c.people)return
  const climate=environment(map.seed,xOf(t.p),yOf(t.p))
  const basin=basinAt(s,t.p)
  const temp=climate.temperature+[1,7,-1,-7][season]+(basin?Math.max(-4,Math.min(4,(basin.temperature-climate.temperature)/3)):0)
  if(r.crop<0){
    const suit=varieties.map((v,k)=>({k,v})).filter(({v})=>v.months.includes(season)&&temp+r.tech>=v.warm&&t.water+.15>=v.wet)
    const short=availableFood(s,i)<foodReserve(s,i)
    const pick=suit.sort((a,d)=>need(d.v.good)-need(a.v.good)||(short?a.v.days-d.v.days:0))[0]
    const tool=stock(s,i,'工具')>0
    const area=Math.min(c.farms,tool?hands:Math.min(4,Math.ceil(hands/3)),stock(s,i,'种子'),stock(s,i,'水'))
    if(!pick||!area||!adjust(s,i,{种子:-area,水:-area,工具:tool?-1:0}))return
    if(!tool)record(b,i,'农具不足，农户手播'+pick.v.name+' '+area+' 块地')
    r.crop=pick.k;r.area=area;r.health=100;r.growth=0
    r.fertile=Number(adjust(s,i,{肥料:-1}))
    return
  }
  const v=varieties[r.crop]
  const waterNeed=c.event==='干旱'?Math.ceil(r.area/2)+1:Math.ceil(r.area/(r.tech>=3?5:3))
  const watered=adjust(s,i,{水:-waterNeed})
  const pests=noise(t.p,s.day)<.02+(basin?.pests??15)/1000
  if(c.event==='洪水'||c.event==='干旱'||pests&&!adjust(s,i,{药材:-1}))r.health=Math.max(15,r.health-(c.event==='干旱'?14:18))
  const droughtRate=c.event==='干旱'?0.45:1
  const rate=(watered?1:.3)*droughtRate*(temp>=v.warm?1:.55)*(1+r.tech*.06)*Math.min(1,hands/r.area)
  r.growth+=Math.round(rate*100)
  if(r.growth<v.days*100)return
  const pollinated=season!==3&&r.pollution<50&&noise(map.seed+t.p,s.day)<.32+(basin?.bees??33)/100
  const yieldPer=(4+t.soils*6+r.fertile*2+Number(pollinated)*2+(basin?.humus??40)/40)*(r.health/100)*(c.event==='干旱'?0.35:1)
  const units=Math.min(v.good==='粮食'?200-c.stores:10000-stock(s,i,v.good),Math.max(1,Math.floor(r.area*yieldPer)))
  if(!units)return
  const residue=Math.ceil(r.area/2),stored=Math.min(residue,capacity('废料')-stock(s,i,'废料'))
  const harvest:Lot={[v.good]:units,种子:Math.min(r.area+1,capacity('种子')-stock(s,i,'种子')),废料:stored}
  if(!adjust(s,i,harvest))return
  if(basin)basin.humus=Math.min(100,Math.max(0,basin.humus-Math.ceil(r.area/3)+residue-stored))
  record(b,i,v.name+' 收获 '+units+' 份')
  r.crop=-1;r.area=0;r.growth=0
  function need(g:Good){return g==='粮食'?Math.max(0,155-c.stores):Math.max(0,36-stock(s,i,g))}
}
function recovery(s:Society,i:number,labor:number[],p:number){
  const b=s.civic!,r=b.regions[i],basin=basinAt(s,p),g=r.upkeep!
  if(!labor[0]&&!labor[1]&&!labor[3])return
  if(basin&&!r.protected&&stock(s,i,'木材')<5&&basin.reserves[2]>=3&&adjust(s,i,{木材:2}))basin.reserves[2]-=3
  if(labor[0]&&stock(s,i,'肥料')<5&&stock(s,i,'废料')>=4)adjust(s,i,{废料:-4,肥料:1})
  if((labor[0]||labor[1]||labor[3])&&stock(s,i,'废料')>24){
    const waste=stock(s,i,'废料')
    const clear=Math.min(waste-12,Math.max(8,Math.ceil(waste*0.25)))
    const wantFert=stock(s,i,'肥料')<40?Math.min(Math.floor(clear/4),40-stock(s,i,'肥料')):0
    adjust(s,i,wantFert?{废料:-clear,肥料:wantFert}:{废料:-clear})
  }
  if(!labor[1]&&!labor[3])return
  if(labor[1]&&stock(s,i,'燃料')<5&&adjust(s,i,{废料:-2,燃料:1}))r.pollution++
  if(labor[1]&&g.fleet>=45&&!stock(s,i,'零件')&&stock(s,i,'废料')>=4)
    adjust(s,i,{废料:-4,燃料:-1,零件:1})
  if(g.houses>=80&&b.cash[office(i)]>=8&&adjust(s,i,{木材:-3,水:-2})){
    transfer(b,office(i),firm(i,1),8,'抢修')
    g.houses-=25
    record(b,i,'工匠抢修水电管网')
  }
  if(s.day%7===i%7&&labor[1]&&b.cash[office(i)]>=12&&adjust(s,i,{废料:-1,水:-1})){
    g.sewage=Math.max(0,g.sewage-18)
    r.pollution=Math.max(0,r.pollution-4)
    transfer(b,office(i),firm(i,1),6,'服务')
  }
}
function services(map:Network,s:Society,i:number,crew:ReturnType<typeof workforce>){
  const {labor,onDuty}=crew
  const b=s.civic!,c=s.counts[i],r=b.regions[i],t=map.towns[i],plan=map.layout.districts[i]
  const level=(k:string)=>service(plan,c,k)
  const source=Math.ceil(t.water*(4+level('水井')*5+level('水塔')*3))
  const basin=basinAt(s,t.p),grid=r.upkeep!
  const surface=Math.min(source,Math.floor(t.fresh*(onDuty.has(specialist(r,'水利员'))?8:6)))
  const groundAvail=Math.max(0,(basin?.water??0)-18)
  const supply=Math.min(source,surface+groundAvail)
  r.water=c.event==='干旱'?Math.floor(supply/3):grid.houses>=80?Math.floor(supply/2):supply
  const pumped=Math.min(r.water,Math.max(0,80-stock(s,i,'水')))
  if((labor[0]||labor[3])&&pumped&&adjust(s,i,{水:pumped})&&basin)basin.water=Math.max(18,basin.water-Math.max(0,pumped-surface))
  recovery(s,i,labor,t.p)
  if(labor[1]&&stock(s,i,'电力')<8){
    if(adjust(s,i,{燃料:-1,电力:4+level('电力站')*4+Number(onDuty.has(specialist(r,'电工')))*2,废料:1}))r.pollution++
  }
  if(labor[1]&&stock(s,i,'燃料')<10&&adjust(s,i,{木材:-2,燃料:3,废料:1}))r.pollution++
  if(labor[1]&&r.trees>=3&&stock(s,i,'木材')<30&&r.protected===0&&adjust(s,i,{木材:3}))r.trees-=3
  toolmaking(s,i,onDuty)
  if((labor[1]||labor[0])&&stock(s,i,'工具')<2&&c.event!=='洪水'&&
    (adjust(s,i,{木材:-2,废料:-1,工具:1})||adjust(s,i,{木材:-2,矿砂:-1,工具:1}))){
    industry(r).tools++
    record(b,i,'用木材和余料制成农具')
  }
  if(onDuty.has(specialist(r,'回收技师'))&&stock(s,i,'零件')<4)adjust(s,i,{废料:-4,电力:-1,零件:1})
  if((labor[1]||labor[3])&&(level('排水站')||level('回收站'))){
    const waste=stock(s,i,'废料')
    const clear=waste>20?Math.min(waste,4+level('排水站')*3+level('回收站')*4):waste>0?1:0
    if(clear&&adjust(s,i,{电力:-1,废料:-clear}))r.pollution=Math.max(0,r.pollution-3)
  }
  if(labor[0]&&t.harbor&&basin&&s.day%7===0&&basin.reserves[0]>=6&&stock(s,i,'鱼')<10&&
    !r.protected&&c.event!=='洪水'&&adjust(s,i,{燃料:-1,鱼:3})){
    basin.reserves[0]-=3;provisions(r).fished+=3
  }
  if(s.day%30===0)grid.houses=Math.min(100,grid.houses+1+Number(!!r.outages))
  maintain(s,i,labor)
  grid.power=!grid.blackout&&!!stock(s,i,'电力')&&grid.houses<95
  grid.signal=grid.power&&!!level('通信站')
  return !!(level('鱼市')||level('粮仓')||r.tech>=3)
}
function sanitation(map:Network,s:Society,i:number){
  const r=s.civic!.regions[i],c=s.counts[i],grid=r.upkeep!
  const drain=grid.blackout?0:grid.power&&service(map.layout.districts[i],c,'排水站')?6:1
  grid.sewage=Math.max(0,Math.min(100,grid.sewage+Math.ceil(c.people/(grid.blackout?35:60))-drain))
  if(grid.sewage>70&&s.day%7===0)r.pollution++
  updateOutages(s,i)
}
export function preserve(s:Society,i:number,storage:boolean){
  const b=s.civic!,r=b.regions[i]
  const cold=storage&&r.upkeep?.power&&(stock(s,i,'鱼')||stock(s,i,'果蔬'))&&
    stock(s,i,'电力')>1&&adjust(s,i,{电力:-1})
  for(const k of ['鱼','果蔬'] as const){
    rotateFood(s,i,k,0)
    const limit=k==='鱼'?6:15
    const excess=r.batches!.reduce((n,v)=>v[0]===k?n+v[1]:n,0)-stock(s,i,k)
    if(excess>0)debitFood(r,k,excess)
    let loss=0
    for(const batch of r.batches!)if(batch[0]===k){
      batch[2]+=cold?1:3
      if(batch[2]>=limit)loss+=batch[1]
    }
    const actualLoss=Math.min(loss,stock(s,i,k))
    const recycled=Math.min(actualLoss,capacity('废料')-stock(s,i,'废料'))
    if(actualLoss&&adjust(s,i,{[k]:-actualLoss,废料:recycled})){
      r.pollution+=actualLoss-recycled
      record(b,i,k+'变质 '+actualLoss+' 份，回收 '+recycled+' 份')
    }
    r.batches=r.batches!.filter(batch=>batch[0]!==k||batch[2]<limit)
  }
}
function maintain(s:Society,i:number,labor:number[]){
  const b=s.civic!,grid=b.regions[i].upkeep!
  if(!labor[1]&&!labor[3])return
  for(const part of ['houses','road','fleet'] as const){
    const from=part==='fleet'?firm(i,5):office(i)
    if(grid[part]<45||b.cash[from]<3)continue
    if(!adjust(s,i,part==='fleet'?{零件:-1}:{木材:-2,工具:-1}))continue
    transfer(b,from,firm(i,1),3,'维修')
    grid[part]=Math.max(0,grid[part]-45)
    record(b,i,({houses:'房屋与管网',road:'道路',fleet:'车队'})[part]+'完成维修')
  }
}
export function factory(map:Network,s:Society,i:number,hands:number,era=0,autoRate=0){
  const r=s.civic!.regions[i],c=s.counts[i],plan=map.layout.districts[i]
  if(!hands||c.event==='洪水')return
  const lowPower=r.upkeep?.power===false
  if(lowPower&&(r.tech>=5||era>=3))return
  const adaptedLot=(lot:Lot):Lot=>{
    if(!lowPower||!lot.电力)return lot
    const next:Lot={...lot}
    delete next.电力
    return next
  }
  if(r.wear>=24){
    if(!adjust(s,i,{零件:-1,工具:-1})&&!adjust(s,i,{钢材:-2,木材:-1,电力:-1,废料:1})&&
      !adjust(s,i,{矿砂:-4,燃料:-2,废料:1})&&!adjust(s,i,{废料:-4,木材:-2,燃料:-1}))return
    record(s.civic!,i,'消耗维修材料，生产线恢复')
    r.wear=0
  }
  if(r.order<0){
    const wanted=['矿砂','钢材','零件','工具','成品','粮食','肥料','燃料'] as const
    const urgency=(j:number)=>(j===6?Math.min(12,stock(s,i,'废料')):0)+(j===7&&stock(s,i,'燃料')<4?30:0)
      +(j===2&&stock(s,i,'零件')<2||j===3&&stock(s,i,'工具')<4?20:0)-stock(s,i,wanted[j])
    const possible=recipes.map((_,j)=>j).filter(j=>(j!==6||stock(s,i,'肥料')<24)&&
      (j!==7||stock(s,i,'燃料')<12)&&(j!==0||stock(s,i,'矿砂')<36)&&recipes[j].sites.some(k=>service(plan,c,k))&&
      (j!==0||r.ore>=6&&!r.protected)&&fits(s,i,adaptedLot(recipes[j].lot)))
    r.order=possible.sort((a,d)=>urgency(d)-urgency(a))[0]??-1
  }
  const recipe=recipes[r.order]
  if(!recipe)return
  if(!recipe.sites.some(k=>service(plan,c,k))||r.order===0&&(r.ore<6||r.protected)){
    r.order=-1;r.work=0;return
  }
  r.work+=Math.min(8,hands)+r.tech
  if(r.work<recipe.days*4)return
  const rawLot=adaptedLot(recipe.lot)
  const lot=rawLot.肥料&&stock(s,i,'肥料')>=40?({...rawLot,肥料:0}):rawLot
  // A staffed industrial line can run a second batch; automated Era 4+ lines with machinery/robots can run a third batch.
  const mechanized=era>=3&&!lowPower&&r.companies[1].staff>=3&&!r.companies[1].closed&&hands>=recipe.days*4&&!!lot.电力
  const automated=mechanized&&era>=4&&autoRate>=0.35
  const batches=automated?3:mechanized?2:1
  for(let batch=0;batch<batches;batch++){
    if(r.wear>=24||r.order===0&&(r.ore<6||stock(s,i,'矿砂')>=36))break
    if(!adjust(s,i,batch?{...lot,电力:lot.电力!-1}:lot))break
    if(r.order===0)r.ore-=6
    if(lot.工具){
      industry(r).tools+=lot.工具
      transfer(s.civic!,firm(i,0),firm(i,1),lot.工具*3,'采购')
    }
    r.pollution+=Number((lot.废料??0)>0)
    if(batch<2)r.wear++
    r.orders++
  }
  r.work=0;r.order=-1
}
function subsistence(map:Network,s:Society,i:number,season:number){
  const b=s.civic!,r=b.regions[i],t=map.towns[i],c=s.counts[i],basin=basinAt(s,t.p)
  if(!basin||r.protected||c.event==='洪水'||availableFood(s,i)>=foodReserve(s,i))return
  const f=provisions(r),res=basin.reserves
  if((t.harbor||t.fresh)&&res[0]>=6&&s.day%2===i%2&&adjust(s,i,{鱼:2})){
    res[0]-=2;f.fished+=2
  }
  if(season!==3&&res[3]>4&&basin.soil>=20&&adjust(s,i,{果蔬:1})){
    res[3]--;f.gathered++
  }
  if(season<2||s.day%7!==i%7||!stock(s,i,'工具')||!basin.game||basin.game<=rules.food.breedingStock)return
  for(let j=0;j<6;j++){
    const angle=noise(t.p+j,s.day)*Math.PI*2
    const x=xOf(t.p)+Math.round(Math.cos(angle)*21),y=yOf(t.p)+Math.round(Math.sin(angle)*21)
    if(x<0||x>=cols||y<0||y>=rows)continue
    const cell=environment(map.seed,x,y),site=locality(map,s.counts,cell)
    if(site.zone!==2||site.farm||site.lot||basinAt(s,y*cols+x)!==basin)continue
    const prey=inhabitants.get(cell.habitat)?.find(a=>(a.sprite==='deer'||a.sprite==='boar')&&suitable(a,cell,season))
    if(!prey||!adjust(s,i,{工具:-1,粮食:6}))continue
    basin.game--;f.hunted+=6
    record(b,i,'限猎一头'+prey.name+'，制成 6 份干粮')
    break
  }
}
function serve(s:Society,i:number,key:number){
  const b=s.civic!,r=b.regions[i],stall=b.stall,buyer=person(key),shop=firm(i,2)
  const open=shopOpen(r),pay=open&&b.cash[buyer]>=r.price
  if(pay&&stall?.town===i&&stall.units&&noise(s.day,key)<.55&&transfer(b,buyer,'pet',r.price,'零售')){
    stall.units--;stall.sold++;stall.revenue+=r.price
    return true
  }
  const good=stock(s,i,'鱼')?'鱼':stock(s,i,'果蔬')?'果蔬':'粮食'
  if(!stock(s,i,good))return false
  const cost=pay?r.price:Math.min(3,r.price)
  const paid=transfer(b,pay?buyer:office(i),shop,cost,pay?'零售':'救济')
  if(!paid&&pay||!adjust(s,i,{[good]:-1}))return false
  if(paid)transfer(b,shop,firm(i,0),Math.max(1,Math.floor(cost*.6)),'采购')
  else record(b,i,'救济金不足，商行向居民 '+key+' 捐赠一份'+good)
  if(!pay)provisions(r).aid++
  return true
}
function retail(s:Society,i:number){
  const b=s.civic!,r=b.regions[i],c=s.counts[i],f=provisions(r)
  const cost=2+r.outages+Math.floor(r.companies[0].wage/3)
  const demand=Math.ceil(c.people/10)
  const freight=Number(b.lines.some(l=>l.to===i&&l.cargo.粮食&&(l.delay||l.mode!==0)))
  const competition=Number(!!b.stall?.units&&b.stall.town===i)
  const supply=availableFood(s,i)
  const affordability=Number(r.demand>demand/2&&supply>2*demand)
  const price=cost+Math.ceil(demand*8/(supply+1))+Number(r.companies[2].staff<3)-Number(supply>130)
    +freight-competition-affordability
  r.price=Math.max(2,Math.min(14,price))
  f.due=0;r.demand=0
  for(const [key,,,town,,ill] of s.registry!.rows){
    if(town!==i||ill<0||key%10!==s.day%10||b.visitors?.[key]||b.lines.some(l=>l.riders.includes(key))||
      b.attendance?.trails.includes(key))continue
    f.due++
    if(!serve(s,i,key))r.demand++
  }
  if(!f.due)return
  const before=f.pressure
  const change=r.demand?Math.max(1,Math.round(r.demand*10/c.people)):-Math.max(1,Math.round(f.due*10/c.people))
  f.pressure=Math.max(0,Math.min(rules.food.maxPressure,before+change))
  if(before<rules.food.evacuate&&f.pressure>=rules.food.evacuate)record(b,i,'长期缺粮，居民开始寻找安置地')
  if(before&&f.pressure===0)record(b,i,'居民口粮供应恢复')
}
export function produceDay(map:Network,s:Society,i:number,season:number,monthly:boolean,era=0,agroMech=0,autoRate=0,taxRate=12){
  if(!s.civic!.regions[i].upkeep)initializeServices(map,s)
  if(!s.counts[i].people){
    abandon(s,i)
    preserve(s,i,false)
    return
  }
  resettleTown(s,i)
  const crew=workforce(map,s,i,monthly,taxRate),{labor,onDuty,candidates}=crew
  const storage=services(map,s,i,crew)
  researchTeam(map,s,i,onDuty,monthly)
  if(monthly)research(map,s,i,onDuty)
  if(onDuty.has(specialist(s.civic!.regions[i],'农艺师')))labor[0]+=3
  agriculture(map,s,i,labor[0],season)
  factory(map,s,i,labor[1],era,autoRate)
  preserve(s,i,storage)
  if(labor[0]||labor[3])subsistence(map,s,i,season)
  sanitation(map,s,i)
  retail(s,i)
  if(candidates){
    hiring(map,s,i,candidates,false,agroMech,autoRate,taxRate)
    if(monthly)employment(map,s,i,candidates)
  }
}
