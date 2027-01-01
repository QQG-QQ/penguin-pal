import type {Network} from './worldCivilization'
import type {Society} from './worldSociety'
import {adjust,firm,fits,office,person,record,stock,transfer,type Region} from './worldLedger'
import {service} from './worldTown'

export type Industry={
  faculty?:{day:number;members:number[];education:number}
  demand:number[];staff:number[];last:string[];sites:number[]
  study:number;surveys:number;lastField:number;lastReport:number;tools:number;bought:number
  previousOrders:number;previousImports:number
}
type Trade={name:string;sector:number;place:string;level:number;skill:number;needed:(r:Region)=>boolean}
export const trades:Trade[]=[
  {name:'木匠',sector:0,place:'粮仓',level:0,skill:1,needed:r=>r.tech<5&&(r.stock.工具??0)<8},
  {name:'铁匠',sector:1,place:'工坊',level:1,skill:2,needed:r=>r.tech<7&&(r.stock.工具??0)<10},
  {name:'农艺师',sector:0,place:'农场',level:2,skill:3,needed:r=>r.area>=3||!!r.food?.pressure},
  {name:'采购员',sector:2,place:'杂货铺',level:1,skill:2,needed:r=>(r.food?.imports??0)>r.industry!.previousImports||!r.stock.工具||r.price>5},
  {name:'测绘员',sector:2,place:'杂货铺',level:1,skill:2,needed:r=>!r.food?.pressure&&r.tech<10},
  {name:'农机技师',sector:1,place:'工坊',level:5,skill:4,needed:r=>r.orders>r.industry!.previousOrders&&r.upkeep?.power===true},
  {name:'研究员',sector:3,place:'学校',level:3,skill:4,needed:r=>r.tech<10&&!!r.upkeep?.power},
  {name:'信贷分析师',sector:4,place:'银行',level:4,skill:4,needed:r=>!!r.upkeep?.signal},
  {name:'调度员',sector:5,place:'车站',level:3,skill:3,needed:r=>!!r.upkeep?.signal},
  {name:'电工',sector:1,place:'电力站',level:2,skill:3,needed:r=>r.orders>r.industry!.previousOrders},
  {name:'水利员',sector:0,place:'水井',level:1,skill:2,needed:r=>!!r.water},
  {name:'回收技师',sector:1,place:'回收站',level:4,skill:3,needed:r=>(r.stock.废料??0)>4}
]
export function industry(r:Region):Industry{
  return r.industry??={demand:trades.map(()=>0),staff:trades.map(()=>-1),last:[],sites:[],
    study:0,surveys:0,lastField:0,lastReport:0,tools:0,bought:0,previousOrders:r.orders,previousImports:r.food?.imports??0}
}
function bulletin(s:Society,i:number,message:string){
  const b=s.civic!,a=industry(b.regions[i])
  a.last.unshift(new Date(s.day*86400000).toISOString().slice(0,7)+' · '+message)
  if(a.last.length>6)a.last.pop()
  record(b,i,message)
}
export function employment(map:Network,s:Society,i:number,workers:number[]){
  const b=s.civic!,r=b.regions[i],a=industry(r),plan=map.layout.districts[i]
  const placed=new Set<number>()
  for(const [j,t] of trades.entries()){
    const site=t.place==='工坊'?plan.parcels[7]?.kind:t.place
    const open=site&&service(plan,s.counts[i],site)&&!r.companies[t.sector].closed
    const demand=open&&r.tech>=t.level&&t.needed(r)
    const old=a.demand[j],prior=a.staff[j]
    // Two monthly reviews to open, three weak months to retire an established post.
    const now=a.demand[j]=demand?(old?4:1):old<=2?0:old-1
    if(old<2&&now>=2)bulletin(s,i,'新增'+t.name+'岗位')
    if(old>=2&&now<2)bulletin(s,i,t.name+'岗位撤销，人员回到原行业')
    a.staff[j]=-1
    if(!open||now<2)continue
    let best=-1
    for(const key of workers){
      const [sector,skill,education]=b.workers[key]
      if(sector!==t.sector||placed.has(key)||skill+education<t.skill)continue
      const score=skill+education+Number(key===prior)*4
      if(score>best){a.staff[j]=key;best=score}
    }
    const key=a.staff[j]
    if(key<0)continue
    placed.add(key)
    if(prior!==key)record(b,i,'居民 '+key+' 就任'+t.name)
  }
  a.previousOrders=r.orders;a.previousImports=r.food?.imports??0
}
export function specialist(r:Region,name:string){
  return r.industry?.staff[trades.findIndex(t=>t.name===name)]??-1
}
export function staffed(s:Society,i:number,name:string){
  const b=s.civic!,r=b.regions[i],key=specialist(r,name)
  if(key<0||b.visitors?.[key]||b.lines.some(l=>l.riders.includes(key)))return false
  const role=trades[r.industry!.staff.indexOf(key)],worker=b.workers[key]
  return worker?.[0]===role.sector&&!r.companies[role.sector].closed&&s.registry!.rows.some(a=>
    a[0]===key&&a[3]===i&&a[5]>=0&&a[5]<=s.day)
}
export function toolmaking(s:Society,i:number,onDuty:Set<number>){
  const b=s.civic!,r=b.regions[i],a=industry(r),farm=firm(i,0)
  if(stock(s,i,'工具')>=6||!onDuty.size||s.counts[i].event==='洪水')return
  const smith=specialist(r,'铁匠'),mechanic=specialist(r,'农机技师'),carpenter=specialist(r,'木匠')
  const mechanized=onDuty.has(mechanic)&&r.upkeep?.power&&stock(s,i,'零件')&&stock(s,i,'电力')
  const forge=onDuty.has(smith)&&stock(s,i,'钢材')&&stock(s,i,'燃料')
  const key=mechanized?mechanic:forge?smith:carpenter
  const units=mechanized?5:forge?3:2
  if(!onDuty.has(key)||b.cash[farm]<units)return
  if(!adjust(s,i,mechanized?{零件:-1,电力:-1,木材:-2,工具:units}:forge?{钢材:-1,燃料:-1,木材:-2,工具:units}:
    {木材:-3,工具:units}))return
  transfer(b,farm,person(key),units,'加工')
  a.tools+=units
  record(b,i,trades[a.staff.indexOf(key)].name+'交付 '+units+' 件农具')
}
export function discovery(s:Society,i:number,p:number,key:number){
  const b=s.civic!,r=b.regions[i],a=industry(r),worker=b.workers[key]
  if(!worker||a.lastField===s.day||a.sites.includes(p))return false
  a.lastField=s.day;a.sites.push(p);a.surveys++
  if(a.sites.length>32)a.sites.shift()
  worker[1]=Math.min(9,worker[1]+1)
  a.study=Math.min(24,a.study+1)
  bulletin(s,i,'居民 '+key+' 完成野外测绘，带回样本')
  return true
}
export function researchTeam(map:Network,s:Society,i:number,onDuty:Set<number>,monthly:boolean){
  const b=s.civic!,r=b.regions[i],a=industry(r),plan=map.layout.districts[i],c=s.counts[i]
  const school=service(plan,c,'学校')||service(plan,c,'图书馆')||service(plan,c,'科研站')
  const lead=specialist(r,'研究员'),members:number[]=[]
  let education=0,apprentice=-1
  for(const key of onDuty){
    const [sector,skill,level]=b.workers[key]
    education+=level
    const practical=sector===1||sector===0&&c.farms>0
    const qualified=key===lead||practical&&skill+level>=3||school&&(sector===3||level>=3)&&skill+level>=4
    if(qualified)members.push(key)
    else if(level<3&&apprentice<0)apprentice=key
  }
  const score=(key:number)=>key===lead?100:b.workers[key][1]+b.workers[key][2]
  members.sort((a,b)=>score(b)-score(a))
  if(members.length>12)members.length=12
  if(monthly&&apprentice>=0&&members.length&&(school||members.some(k=>b.workers[k][0]===1))&&
    b.cash[office(i)]>=6&&fits(s,i,{废料:-1})&&transfer(b,office(i),person(members[0]),3,'培训')){
    adjust(s,i,{废料:-1})
    b.workers[apprentice][2]++
    bulletin(s,i,'居民 '+apprentice+' 完成师徒实训，导师 '+members[0])
  }
  const base=Math.round(education*25/Math.max(1,onDuty.size))
  // Cap team-size bonus so education reflects genuine multi-generation schooling/training rather than raw headcount.
  a.faculty={day:s.day,members,education:Math.min(100,base+Math.min(15,members.length*3)+r.tech*5)}
}
export function research(map:Network,s:Society,i:number,onDuty:Set<number>){
  const b=s.civic!,r=b.regions[i],a=industry(r),c=s.counts[i],plan=map.layout.districts[i]
  if(r.tech>=10||!onDuty.size||c.event==='洪水'||r.food?.pressure||!c.stores)return
  const lab=service(plan,c,'科研站')&&r.companies[3].staff
  const college=service(plan,c,'学校')||service(plan,c,'图书馆')
  const scientist=onDuty.has(specialist(r,'研究员'))
  if(r.tech>=3&&!college&&!lab||r.tech>=5&&!r.orders||r.tech>=7&&(!lab&&!scientist||a.surveys<(r.tech-6)*3))return
  const monthIdx=Math.floor(s.day/30)
  // Multi-generation civil tech pacing: periodic quarterly/seasonal breakthroughs instead of racing 0→9 in 18 months.
  if(lab&&monthIdx%3===i%3&&adjust(s,i,{电力:-2,成品:-1}))a.study=Math.min(24,a.study+1)
  else if((scientist&&monthIdx%4===i%4)||((r.tech<2&&r.companies[0].staff||college&&r.tech<5)&&monthIdx%6===i%6)){
    const payer=college?office(i):firm(i,0)
    const teacher=scientist?specialist(r,'研究员'):onDuty.values().next().value!
    if(b.cash[payer]>=3&&adjust(s,i,scientist?{电力:-1,废料:-1}:{废料:-1})){
      transfer(b,payer,person(teacher),3,'培训')
      a.study=Math.min(24,a.study+1)
    }
  }
  const cost=researchCost(r.tech)
  if(a.study<cost)return
  a.study=Math.min(24,a.study-cost)
  r.tech++
  bulletin(s,i,'技术提升至 '+r.tech+' 级')
}
export const researchCost=(level:number)=>4+2*level
