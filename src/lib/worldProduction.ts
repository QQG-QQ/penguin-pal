import type {Society} from './worldSociety'
import type {Network} from './worldCivilization'
import {rules} from './worldClimate'
import {noise,xOf,yOf} from './worldMap'
import {environment} from './worldNature'
import {basinAt,basins} from './worldBiosphere'
import {file} from './worldLaw'
import {service} from './worldTown'
import {profile} from './worldPopulation'
import {adjust,contract,firm,office,person,stock,transfer,record,fits,rotateFood,shopOpen,capacity,type Good,type Lot} from './worldLedger'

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
  return sites.map((name,j)=>{
    if(j===0)return c.farms>0&&!!service(plan,c,'水井')
    if(j===2)return !!c.people&&!!service(plan,c,'水井')
    return !!service(plan,c,j===1?plan.parcels[7]?.kind:name)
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
    hiring(map,s,i,adults.map(row=>row[0]))
  }
}
function hiring(map:Network,s:Society,i:number,workers:number[]){
  const b=s.civic!,r=b.regions[i]
  const next=r.companies.map(()=>-1)
  const positions=workplaces(map,s,i).map((level,j)=>{
    const company=r.companies[j]
    company.staff=0
    company.wage=Math.min(8,2+Math.floor(r.price/4)+Number(company.profit>60))
    return !level||company.closed?0:Math.ceil((j===0?.27:j===1?.17:j===2?.18:j===3?.22:.08)*workers.length)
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
    worker[0]=best
    if(best<0){worker[6]=worker[7]=0;continue}
    if(old!==best)worker[6]=b.day
    worker[7]=r.companies[best].wage+Math.floor(worker[1]/4)
    positions[best]--
    const co=r.companies[best]
    co.staff++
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
export function workforce(map:Network,s:Society,i:number,monthly:boolean){
  const b=s.civic!,r=b.regions[i],slots=s.registry!.rows
  const available:number[]=[],absent=new Set(b.lines.flatMap(t=>t.riders))
  for(const [slot,row] of slots.entries()){
    if(row[3]!==i||row[5]<0)continue
    const key=row[0],worker=b.workers[key],age=profile(s,slot).age
    if(age<adult||age>=retire){
      worker[0]=-1;worker[6]=worker[7]=0
      if(monthly&&age>=6&&age<adult&&service(map.layout.districts[i],s.counts[i],'学校'))worker[2]=Math.min(9,worker[2]+1)
    }else available.push(key)
    if(row[5]>s.day)absent.add(key)
  }
  const open=workplaces(map,s,i)
  const vacancy=r.companies.some((co,j)=>co.owner>=0&&b.workers[co.owner]?.[0]!==j)
  if(monthly||vacancy||!r.companies.some(f=>f.staff))hiring(map,s,i,available.filter(key=>!absent.has(key)))
  const labor=r.companies.map(co=>{co.staff=0;return 0})
  for(const key of available){
    const worker=b.workers[key],j=worker[0],co=r.companies[j]
    if(!co||co.closed||!open[j]||absent.has(key))continue
    if(monthly&&worker[1]<9&&noise(s.day,key)<.2+worker[2]*.04)worker[1]++
    const wage=worker[7]
    if(key%7===s.day%7){
      if(!transfer(b,firm(i,j),person(key),wage,'工资')){
        file(b,{town:i,law:4,actor:firm(i,j),claimant:person(key),amount:wage,proof:['考勤和工资单']})
        worker[0]=-1;worker[6]=worker[7]=0
        continue
      }
      if(wage>2)transfer(b,person(key),office(i),1,'纳税')
    }
    co.staff++
    labor[j]+=worker[1]
  }
  return labor
}
function agriculture(map:Network,s:Society,i:number,hands:number,season:number){
  const c=s.counts[i],t=map.towns[i],b=s.civic!,r=b.regions[i]
  if(!hands||!c.farms||!c.people)return
  const climate=environment(map.seed,xOf(t.p),yOf(t.p))
  const basin=basinAt(s,t.p)
  const temp=climate.temperature+[1,7,-1,-7][season]+(basin?Math.max(-4,Math.min(4,(basin.temperature-climate.temperature)/3)):0)
  if(r.crop<0){
    const suit=varieties.map((v,k)=>({k,v})).filter(({v})=>v.months.includes(season)&&temp+r.tech>=v.warm&&t.water+.15>=v.wet)
    const pick=suit.sort((a,d)=>need(d.v.good)-need(a.v.good))[0]
    const area=Math.min(c.farms,hands,stock(s,i,'种子'),stock(s,i,'水'))
    if(!pick||!area||!adjust(s,i,{种子:-area,水:-area,工具:-1}))return
    if(r.companies[1].staff)transfer(b,firm(i,0),firm(i,1),Math.min(12,area*2),'采购')
    r.crop=pick.k;r.area=area;r.health=100;r.growth=0
    r.fertile=Number(adjust(s,i,{肥料:-1}))
    return
  }
  const v=varieties[r.crop]
  const watered=adjust(s,i,{水:-Math.ceil(r.area/3)})
  const pests=noise(t.p,s.day)<.02+(basin?.pests??15)/1000
  if(c.event==='洪水'||pests&&!adjust(s,i,{药材:-1}))r.health=Math.max(15,r.health-18)
  const rate=(watered?1:.3)*(temp>=v.warm?1:.55)*(1+r.tech*.06)*Math.min(1,hands/r.area)
  r.growth+=Math.round(rate*100)
  if(r.growth<v.days*100)return
  const pollinated=season!==3&&r.pollution<50&&noise(map.seed+t.p,s.day)<.32+(basin?.bees??33)/100
  const yieldPer=(4+t.soils*6+r.fertile*2+Number(pollinated)*2+(basin?.humus??40)/40)*r.health/100
  const units=Math.min(v.good==='粮食'?200-c.stores:10000-stock(s,i,v.good),Math.max(1,Math.floor(r.area*yieldPer)))
  if(!units)return
  const harvest:Lot={[v.good]:units,种子:r.area+1,废料:Math.ceil(r.area/2)}
  if(!adjust(s,i,harvest))return
  if(basin)basin.humus=Math.max(0,basin.humus-Math.ceil(r.area/3))
  record(b,i,v.name+' 收获 '+units+' 份')
  r.crop=-1;r.area=0;r.growth=0
  function need(g:Good){return g==='粮食'?Math.max(0,155-c.stores):Math.max(0,36-stock(s,i,g))}
}
function recovery(s:Society,i:number,labor:number[],p:number){
  const b=s.civic!,r=b.regions[i],basin=basinAt(s,p),g=r.upkeep!
  if(!labor[1]&&!labor[3])return
  if(basin&&!r.protected&&stock(s,i,'木材')<5&&basin.reserves[2]>=3&&adjust(s,i,{木材:2}))basin.reserves[2]-=3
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
function services(map:Network,s:Society,i:number,labor:number[]){
  const b=s.civic!,c=s.counts[i],r=b.regions[i],t=map.towns[i],plan=map.layout.districts[i]
  const level=(k:string)=>service(plan,c,k)
  const source=Math.ceil(t.water*(4+level('水井')*5+level('水塔')*3))
  const basin=basinAt(s,t.p),grid=r.upkeep!
  const supply=Math.min(source,basin?.water??source)
  r.water=c.event==='干旱'?Math.floor(supply/3):grid.houses>=80?Math.floor(supply/2):supply
  const pumped=Math.min(r.water,Math.max(0,80-stock(s,i,'水')))
  if((labor[0]||labor[3])&&pumped&&adjust(s,i,{水:pumped})&&basin)basin.water-=pumped
  recovery(s,i,labor,t.p)
  if(labor[1]&&stock(s,i,'电力')<8){
    if(adjust(s,i,{燃料:-1,电力:4+level('电力站')*4,废料:1}))r.pollution++
  }
  if(labor[1]&&stock(s,i,'燃料')<10&&adjust(s,i,{木材:-2,燃料:3,废料:1}))r.pollution++
  if(labor[1]&&r.trees>=3&&stock(s,i,'木材')<30&&r.protected===0&&adjust(s,i,{木材:3}))r.trees-=3
  if(labor[1]&&stock(s,i,'工具')<2&&stock(s,i,'木材')>=3&&
    (adjust(s,i,{木材:-2,废料:-1,工具:1})||adjust(s,i,{木材:-2,矿砂:-1,工具:1})))
    record(b,i,'工匠用回收材料制成农具')
  if(labor[3]&&level('排水站')&&adjust(s,i,{电力:-1,废料:-1}))r.pollution=Math.max(0,r.pollution-3)
  if(level('科研站')&&labor[3]&&s.day%30===0&&adjust(s,i,{电力:-2,成品:-1}))r.tech=Math.min(10,r.tech+1)
  if(labor[0]&&t.harbor&&basin&&s.day%7===0&&basin.reserves[0]>=3&&stock(s,i,'鱼')<10&&
    !r.protected&&c.event!=='洪水'&&adjust(s,i,{燃料:-1,鱼:3}))basin.reserves[0]-=3
  if(s.day%30===0)grid.houses=Math.min(100,grid.houses+1+Number(!!r.outages))
  maintain(s,i,labor)
  grid.power=!!stock(s,i,'电力')&&grid.houses<95
  grid.signal=grid.power&&!!level('通信站')
  return !!(level('鱼市')||level('粮仓')||r.tech>=3)
}
function sanitation(map:Network,s:Society,i:number){
  const b=s.civic!,r=b.regions[i],c=s.counts[i],grid=r.upkeep!,before=r.outages
  const drain=grid.power&&service(map.layout.districts[i],c,'排水站')?6:1
  grid.sewage=Math.max(0,Math.min(100,grid.sewage+Math.ceil(c.people/60)-drain))
  if(grid.sewage>70&&s.day%7===0)r.pollution++
  r.outages=Number(!stock(s,i,'水'))+Number(!grid.power)+Number(stock(s,i,'废料')>40||grid.sewage>70)
  if(!before!==!r.outages)record(b,i,r.outages?'公共设施出现故障':'公共服务恢复')
}
export function preserve(s:Society,i:number,storage:boolean){
  const b=s.civic!,r=b.regions[i]
  const cold=storage&&r.upkeep?.power&&(stock(s,i,'鱼')||stock(s,i,'果蔬'))&&
    stock(s,i,'电力')>1&&adjust(s,i,{电力:-1})
  for(const k of ['鱼','果蔬'] as const){
    rotateFood(s,i,k,0)
    let loss=0
    for(const batch of r.batches!)if(batch[0]===k){
      batch[2]+=cold?1:3
      if(batch[2]>=(k==='鱼'?6:15))loss+=batch[1]
    }
    const recycled=Math.min(loss,capacity('废料')-stock(s,i,'废料'))
    if(loss&&adjust(s,i,{[k]:-loss,废料:recycled})){
      r.pollution+=loss-recycled
      record(b,i,k+'变质 '+loss+' 份，回收 '+recycled+' 份')
    }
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
function factory(map:Network,s:Society,i:number,hands:number){
  const r=s.civic!.regions[i],c=s.counts[i],plan=map.layout.districts[i]
  if(!hands||c.event==='洪水'||r.upkeep?.power===false)return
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
    const possible=recipes.map((_,j)=>j).filter(j=>(j!==6||stock(s,i,'肥料')<24||stock(s,i,'废料')>12)&&
      (j!==7||stock(s,i,'燃料')<12)&&(j!==0||stock(s,i,'矿砂')<36)&&recipes[j].sites.some(k=>service(plan,c,k))&&
      (j!==0||r.ore>=6&&!r.protected)&&fits(s,i,recipes[j].lot))
    r.order=possible.sort((a,d)=>urgency(d)-urgency(a))[0]??-1
  }
  const recipe=recipes[r.order]
  if(!recipe)return
  if(!recipe.sites.some(k=>service(plan,c,k))||r.order===0&&(r.ore<6||r.protected)){
    r.order=-1;r.work=0;return
  }
  r.work+=Math.min(8,hands)+r.tech
  if(r.work<recipe.days*4)return
  if(adjust(s,i,recipe.lot)){
    if(r.order===0)r.ore-=6
    r.pollution+=Number((recipe.lot.废料??0)>0)
    r.wear++;r.orders++
  }
  r.work=0;r.order=-1
}
function retail(s:Society,i:number){
  const b=s.civic!,r=b.regions[i],c=s.counts[i]
  const cost=2+r.outages+Math.floor(r.companies[0].wage/3)
  const demand=Math.ceil(c.people/10)
  const freight=Number(b.lines.some(l=>l.to===i&&l.cargo.粮食&&(l.delay||l.mode!==0)))
  const competition=Number(!!b.stall?.units&&b.stall.town===i)
  const affordability=Number(r.demand>demand/2&&c.stores>2*demand)
  const price=cost+Math.ceil(demand*8/(c.stores+1))+Number(r.companies[2].staff<3)-Number(c.stores>130)
    +freight-competition-affordability
  r.price=Math.max(2,Math.min(14,price))
  if(!shopOpen(r)){r.demand=demand;return}
  let sold=0
  for(const [key,,,town,,ill] of s.registry!.rows){
    if(town!==i||ill<0||key%10!==s.day%10||b.lines.some(l=>l.riders.includes(key)))continue
    const budget=b.cash[person(key)],stall=b.stall
    if(stall?.town===i&&stall.units&&budget>=r.price&&noise(s.day,key)<.55&&transfer(b,person(key),'pet',r.price,'零售')){
      stall.units--;stall.sold++;stall.revenue+=r.price;sold++
      continue
    }
    if(!c.stores)continue
    if(budget<r.price||!transfer(b,person(key),firm(i,2),r.price,'零售'))continue
    adjust(s,i,{粮食:-1});sold++
    transfer(b,firm(i,2),firm(i,0),Math.max(1,Math.floor(r.price*.6)),'采购')
  }
  r.demand=Math.max(0,demand-sold)
}
export function produceDay(map:Network,s:Society,i:number,season:number,monthly:boolean){
  if(!s.civic!.regions[i].upkeep)initializeServices(map,s)
  const labor=workforce(map,s,i,monthly)
  const storage=services(map,s,i,labor)
  agriculture(map,s,i,labor[0],season)
  factory(map,s,i,labor[1])
  preserve(s,i,storage)
  sanitation(map,s,i)
  retail(s,i)
}
