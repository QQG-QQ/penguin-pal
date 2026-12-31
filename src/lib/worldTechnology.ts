import type {Society} from './worldSociety'
import type {Network} from './worldCivilization'
import {techEras,type TownDefense,type MonsterMaterial} from './worldAbyssData'
import {adjust,firm,projectFunding,record,transfer,type Region,type Lot} from './worldLedger'
import {industry} from './worldTrades'
import {service} from './worldTown'

type Trial={name:string;after?:string;site?:string;practice?:(r:Region)=>boolean;requires?:string}
const trials:Trial[][]=[
  [],
  [{name:'农业 · 灌溉',practice:r=>!!r.water,requires:'供水'},
   {name:'材料 · 选矿'}],
  [{name:'教育 · 工匠传习'},
   {name:'军事 · 火药配制',after:'教育 · 工匠传习',practice:r=>r.orders>0,requires:'工厂交货'}],
  [{name:'能源 · 蒸汽动力',practice:r=>!!r.upkeep?.power,requires:'供电'},
   {name:'工业 · 精密机械',after:'能源 · 蒸汽动力',practice:r=>r.orders>=3,requires:'完成三笔生产订单'},
   {name:'交通 · 机械运输',after:'工业 · 精密机械',site:'车站'}],
  [{name:'通信 · 电信网络',site:'通信站',practice:r=>!!r.upkeep?.signal,requires:'通信恢复'},
   {name:'金融 · 联网清算',after:'通信 · 电信网络',site:'银行'}],
  [{name:'医疗 · 精密诊疗',site:'医院'},
   {name:'工业 · 自动化',site:'科研站',practice:r=>r.orders>=10,requires:'完成十笔生产订单'}],
  [{name:'航天 · 观测与测绘',practice:r=>(r.industry?.surveys??0)>=6,requires:'六次野外测绘'},
   {name:'航天 · 轨道工程',after:'航天 · 观测与测绘',site:'科研站'}]
]

export function researchShift(s:Society,i:number){
  const team=s.civic?.regions[i]?.industry?.faculty
  return team?.day===s.day&&s.counts[i].people>0?team:undefined
}

function instability(s:Society,t:TownDefense){
  if(t.fallen)return '城镇陷落'
  if(s.counts[t.town].people<Math.floor(techEras[t.techEra].minPopulation*.45))return '人口流失'
  if((s.civic?.regions[t.town]?.outages??0)>=3)return '水电和环卫中断'
  return ''
}

export function researchStatus(map:Network,s:Society,t:TownDefense){
  const i=t.town,c=s.counts[i],b=s.civic,r=b?.regions[i],d=t.development
  const next=techEras[t.techEra+1],team=researchShift(s,i),staff=team?.members.length??0
  const risk=instability(s,t)
  if(!next||!r||!b)return
  const funding=projectFunding(b,i,Math.ceil(next.minBudget/3))
  const prerequisites=[
    {name:'登记人口',value:c.people,need:next.minPopulation},
    {name:'在岗研发',value:staff,need:next.minResearchers},
    {name:'本地教育',value:team?.education??0,need:next.minEducation},
    {name:'民用技术',value:r.tech,need:next.minCivil}
  ]
  const checks=[
    {name:'科研点',value:t.techProgress,need:next.needPoints},...prerequisites,
    {name:'投入矿材',value:d?.ore??0,need:next.minOre},
    {name:'投入能源',value:d?.energy??0,need:next.minEnergy},
    {name:funding.label+'可投产',value:funding.available,need:funding.need}
  ]
  const projects=trials[next.era].map(({name,after,site,practice,requires})=>{
    const done=d?.projects.includes(name)??false
    const missing=after&&!d?.projects.includes(after)?after:
      site&&!service(map.layout.districts[i],c,site)?site:practice&&!practice(r)?requires:''
    return {name,done,missing,build:!done&&missing===site?site:undefined}
  })
  const factory=r.companies[1]
  const hold=risk||(!c.people?'无人居住':c.event==='洪水'?'洪水':r.food?.pressure?'缺粮':!staff?'等待研发人员到岗':'')
  const plant=factory.closed?'工厂停业':!factory.staff?'等待生产人员到岗':''
  const canInvest=!plant&&prerequisites.every(a=>a.value>=a.need)
  return {next,checks,projects,hold,plant,canInvest,funding,ready:!hold&&canInvest&&checks.every(a=>a.value>=a.need)&&projects.every(p=>p.done)}
}

export function changeResearch(t:TownDefense,delta:number){
  const next=techEras[t.techEra+1]
  const before=t.techProgress
  t.techProgress=next?Math.max(0,Math.min(next.needPoints,before+delta)):0
  return t.techProgress-before
}

export function normalizeTechnology(t:TownDefense){
  t.techPeak=Math.max(t.techPeak,t.techEra) as TownDefense['techEra']
  if(t.techProgress<0&&!t.development){
    t.development={ore:0,energy:0,projects:[],decline:Math.min(11,Math.ceil(-t.techProgress/2))}
  }
  changeResearch(t,0)
}

function invest(s:Society,t:TownDefense){
  const i=t.town,d=t.development!,r=s.civic!.regions[i],next=techEras[t.techEra+1]
  const steel=Number(next.minOre>d.ore&&(r.stock.钢材??0)>1)
  const ore=steel?0:Math.min(2,next.minOre-d.ore,Math.max(0,(r.stock.矿砂??0)-1))
  const fuel=Math.min(2,next.minEnergy-d.energy,Math.max(0,(r.stock.燃料??0)-2))
  const power=Number(next.minEnergy-d.energy>fuel&&(r.stock.电力??0)>2)
  if(!steel&&!ore&&!fuel&&!power)return
  const lot:Lot={}
  if(steel)lot.钢材=-steel
  if(ore)lot.矿砂=-ore
  if(fuel)lot.燃料=-fuel
  if(power)lot.电力=-power
  if(!adjust(s,i,lot))return
  d.ore=Math.min(next.minOre,d.ore+ore+2*steel)
  d.energy=Math.min(next.minEnergy,d.energy+fuel+2*power)
}

function runTrials(map:Network,s:Society,t:TownDefense){
  const i=t.town,b=s.civic!,r=b.regions[i],d=t.development!
  const state=researchStatus(map,s,t)!
  const {next,canInvest,projects,hold}=state
  if(hold)return
  const team=researchShift(s,i)!
  const sample=(['chitin','core','spore','ectoplasm'] as MonsterMaterial[]).find(k=>t.materials[k]>0)
  const bonus=sample&&t.techProgress+3<next.needPoints
  if(bonus)t.materials[sample]--
  const gain=Math.ceil(Math.min(team.members.length,next.minResearchers+1)*(.5+team.education/100))
  changeResearch(t,gain+(bonus?2:0))
  if(!canInvest)return
  invest(s,t)
  const n=d.projects.length+1
  if(t.techProgress*projects.length<next.needPoints*n||d.ore*projects.length<next.minOre*n||
     d.energy*projects.length<next.minEnergy*n)return
  const trial=projects.find(p=>!p.done&&!p.missing)
  if(!trial)return
  d.projects.push(trial.name)
  const a=industry(r)
  a.study=Math.min(24,a.study+2)
  record(b,i,'完成试制 '+trial.name+'，成果用于民用研究')
}

export function stepTechnology(map:Network,s:Society,t:TownDefense){
  const i=t.town,b=s.civic
  const d=t.development??={ore:0,energy:0,projects:[],decline:0}
  const risk=instability(s,t)
  d.decline=t.techEra&&risk?d.decline+1:Math.max(0,d.decline-1)
  if(d.decline>=12){
    t.techEra=(t.techEra-1) as TownDefense['techEra']
    t.techProgress=0
    delete t.development
    return risk+'，科技退回「'+techEras[t.techEra].name+'」'
  }
  if(!b||risk||!techEras[t.techEra+1]||!b.regions[i])return
  runTrials(map,s,t)
  if(d.projects.length<trials[t.techEra+1].length)return
  const state=researchStatus(map,s,t)!
  if(!state.ready)return
  const {next,funding}=state
  if(!transfer(b,funding.payer,firm(i,1),funding.need,'科研投入'))return
  t.techEra=next.era
  t.techPeak=Math.max(t.techPeak,next.era) as TownDefense['techEra']
  t.techProgress=0
  delete t.development
  return '完成试制，由'+funding.label+'出资 '+funding.need+' 投产，迈入「'+next.name+'」'
}

export function validDevelopment(t:TownDefense){
  const d=t.development
  if(d===undefined)return true
  const next=techEras[t.techEra+1]
  const bounded=(n:number,max:number)=>Number.isSafeInteger(n)&&n>=0&&n<=max
  if(!d||!bounded(d.ore,next?.minOre??0)||!bounded(d.energy,next?.minEnergy??0)||!bounded(d.decline,11)||
    !Array.isArray(d.projects)||d.projects.length>3||new Set(d.projects).size!==d.projects.length)return false
  return d.projects.every((name,i)=>trials[next?.era??0].some(p=>p.name===name&&(!p.after||d.projects.slice(0,i).includes(p.after))))
}
