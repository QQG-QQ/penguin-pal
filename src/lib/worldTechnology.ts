import type {Society} from './worldSociety'
import type {Network} from './worldCivilization'
import {techEras,type TechEra,type TownDefense,type MonsterMaterial} from './worldAbyssData'
import {buildingEraOf,eraTargetKind,isUpgradeableBuilding,type CivState,type TownCivState,type TownDomains} from './worldCivData'
import {adjust,firm,projectFunding,record,transfer,type Region,type Lot} from './worldLedger'
import {industry} from './worldTrades'
import {cityLots,service} from './worldTown'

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

// Epic multi-generation research cadence (days per breakthrough batch) in full civilization simulation:
// Higher eras represent exponentially deeper scientific/engineering accumulation rather than scaling up linearly with headcount.
const eraCadenceDays=[0,26,30,34,42,40,38] as const
const eraBaseGain=[0,1.0,1.2,1.2,1.3,1.4,1.5] as const

function runTrials(map:Network,s:Society,t:TownDefense,civ?:CivState){
  const i=t.town,b=s.civic!,r=b.regions[i],d=t.development!
  const state=researchStatus(map,s,t)!
  const {next,canInvest,projects,hold}=state
  if(hold)return
  const team=researchShift(s,i)!
  if(civ){
    const cadence=eraCadenceDays[next.era]??24
    if(s.day%cadence===i%cadence){
      const sample=(['chitin','core','spore','ectoplasm'] as MonsterMaterial[]).find(k=>t.materials[k]>0)
      const bonus=sample&&t.techProgress+2<next.needPoints
      if(bonus)t.materials[sample]--
      const teamRatio=Math.min(1.5,team.members.length/Math.max(1,next.minResearchers))
      const eduFactor=0.5+(team.education/100)*0.75
      const labBonus=service(map.layout.districts[i],s.counts[i],'科研站')?1.2:1.0
      const gain=Math.max(1,Math.round(eraBaseGain[next.era]*teamRatio*eduFactor*labBonus))
      changeResearch(t,gain+(bonus?1:0))
    }
    if(!canInvest)return
    if(s.day%10===i%10)invest(s,t)
  }else{
    const sample=(['chitin','core','spore','ectoplasm'] as MonsterMaterial[]).find(k=>t.materials[k]>0)
    const bonus=sample&&t.techProgress+3<next.needPoints
    if(bonus)t.materials[sample]--
    const gain=Math.ceil(Math.min(team.members.length,next.minResearchers+1)*(.5+team.education/100))
    changeResearch(t,gain+(bonus?2:0))
    if(!canInvest)return
    invest(s,t)
  }
  const n=d.projects.length+1
  if(t.techProgress*projects.length<next.needPoints*n||d.ore*projects.length<next.minOre*n||
     d.energy*projects.length<next.minEnergy*n)return
  const trial=projects.find(p=>!p.done&&!p.missing)
  if(!trial)return
  d.projects.push(trial.name)
  const a=industry(r)
  a.study=Math.min(24,a.study+(civ?1:2))
  record(b,i,'完成试制 '+trial.name+'，成果用于民用研究')
}

const clamp100=(n:number)=>Math.max(0,Math.min(100,Math.round(n)))

export function computeTownDomains(map:Network,s:Society,i:number,td:TownDefense|undefined,tc:TownCivState,civ:CivState):TownDomains{
  const c=s.counts[i],r=s.civic?.regions[i],plan=map.layout.districts[i]
  const era=(td?.techEra??0) as TechEra
  const lots=c.city?cityLots(plan,c.city).filter(l=>l.primary&&!l.removed&&l.hp>0):[]
  const upgradeable=lots.filter(l=>isUpgradeableBuilding(l.kind))
  const avgLotEra=upgradeable.length?upgradeable.reduce((sum,l)=>sum+buildingEraOf(l.kind),0)/upgradeable.length:0
  const pending=upgradeable.filter(l=>eraTargetKind(l.kind,era)).length
  const buildCompletion=upgradeable.length?(upgradeable.length-pending)/upgradeable.length:1
  const team=researchShift(s,i)
  const assets=tc.assets
  const ops=tc.assetOps
  const actTractors=ops?ops.activeTractors:(assets?.tractors??0)
  const actLocos=ops?ops.activeLocomotives:(assets?.locomotives??0)
  const actTrucks=ops?ops.activeTrucks:(assets?.trucks??0)
  const actMachines=ops?ops.activeMachines:(assets?.machines??0)
  const actRobots=ops?ops.activeRobots:(assets?.robots??0)
  const actSpacecraft=ops?ops.activeSpacecraft:(assets?.spacecraft??0)
  const townFacs=civ.facilities.filter(f=>f.town===i&&f.hp>0)
  const townZones=civ.zones.filter(z=>z.town===i&&z.hp>0)
  const townRails=(civ.railways??[]).filter(rl=>(map.links[rl.link]?.a===i||map.links[rl.link]?.b===i)&&rl.builtPct>=100&&rl.hp>20)
  const pavedRoads=(s.civic?.roads??[]).filter(idx=>map.links[idx]?.a===i||map.links[idx]?.b===i).length

  const science=clamp100(
    (r?.tech??0)*6+service(plan,c,'科研站')*14+Math.min(20,(team?.members.length??0)*3)+Math.min(18,(r?.industry?.surveys??0)*3)
  )
  const industryScore=clamp100(
    Math.min(24,(r?.orders??0)*0.8)+Math.min(24,actMachines*8)+Math.min(16,actRobots*8)+
    (service(plan,c,'木工坊')+service(plan,c,'冶炼厂')+service(plan,c,'化工')+service(plan,c,'电子'))*6+
    (r?.companies[1]?.closed?0:10)
  )
  const agro=clamp100(
    Math.min(24,townZones.length*6)+Math.min(28,actTractors*7)+
    townZones.filter(z=>z.kind==='greenhouse').length*12+townZones.filter(z=>z.kind==='vertical_farm'||z.kind==='protein_lab').length*18+
    ((tc.stock.化肥??0)>0?10:0)+((r?.food?.pressure??0)>0?-15:10)
  )
  const urban=clamp100(avgLotEra*14+buildCompletion*16+Math.min(12,lots.length*0.4)-(r?.upkeep?.sewage??0)*0.15)
  const powerRatio=tc.powerDemand>0?Math.min(1,Math.max(0,(tc.powerDemand-tc.powerDeficit)/tc.powerDemand)):(townFacs.some(f=>f.active)?0.85:0.4)
  const energy=clamp100(
    powerRatio*42+Math.min(30,townFacs.filter(f=>f.active).length*7)+
    (service(plan,c,'电力站')?12:0)+((tc.grid?.storageCap??0)>0?10:0)+
    (townFacs.some(f=>f.active&&f.era>=5)?14:townFacs.some(f=>f.active&&f.era>=4)?8:0)
  )
  const transit=clamp100(
    service(plan,c,'车站')*14+pavedRoads*8+townRails.length*18+
    townRails.filter(rl=>rl.gauge==='electric').length*10+townRails.filter(rl=>rl.gauge==='maglev').length*18+
    Math.min(18,actLocos*6+actTrucks*4)+Math.min(14,actSpacecraft*14)
  )
  const military=clamp100(
    Math.min(30,(td?.wall??0)*0.25)+Math.min(25,(tc.forces.army+tc.forces.militia)*1.2)+
    Math.min(20,tc.forces.vehicles*5)+Math.min(15,tc.gov.drones*3)+((tc.stock.高能军备??0)>0?15:(tc.stock.热兵器弹药??0)>0?8:0)
  )
  const hospPower=tc.grid!==undefined?tc.grid.hospitalPowered:(r?.upkeep?.power!==false)
  const medical=clamp100(
    service(plan,c,'诊所')*10+service(plan,c,'医院')*(hospPower?22:8)+
    Math.min(20,((r?.stock.药材??0)+(tc.stock.现代医药??0))*1.5)+
    (lots.some(l=>l.kind==='医疗舱中心'||l.kind==='行星医疗中枢')?24:0)+Math.max(0,15-(tc.env?.aqi??0)*0.25)
  )
  const education=clamp100(
    service(plan,c,'学校')*18+service(plan,c,'图书馆')*10+Math.min(50,(team?.education??0)*0.65)
  )
  const info=clamp100(
    (r?.upkeep?.signal?28:0)+service(plan,c,'通信站')*16+service(plan,c,'电子')*14+
    Math.min(22,(tc.stock.电子芯片??0)*1.5)+Math.min(20,tc.gov.drones*4)
  )
  const automation=clamp100(
    Math.min(36,actMachines*6)+Math.min(40,actRobots*12)+
    lots.filter(l=>l.kind==='自动化工厂'||l.kind==='自主机械工厂'||l.kind==='机甲工坊').length*12+
    ((tc.stock.电子芯片??0)>0?10:0)
  )
  const living=clamp100(
    45+(tc.gov.approval-50)*0.5-((tc.env?.aqi??0)*0.35)-((r?.food?.pressure??0)*0.8)+
    ((tc.stock.布匹成衣??0)>0?8:0)+((tc.stock.耐储食品??0)>0?6:0)+(hospPower?6:-10)
  )
  // Derived comprehensive civEra: requires at least 4 of 6 core physical domains to meet era thresholds.
  const core=[industryScore,agro,urban,energy,transit,living]
  const thresholds=[0,16,30,44,58,72,84]
  let civEra:TechEra=0
  for(let e=1 as TechEra;e<=6;e=(e+1) as TechEra){
    if(core.filter(v=>v>=thresholds[e]).length>=4&&science>=thresholds[e]-6)civEra=e
  }
  return {science,industry:industryScore,agro,urban,energy,transit,military,medical,education,info,automation,living,civEra}
}

export type ReadinessCode='build'|'power'|'grid'|'electronics'|'aerospace'|'maturity'

export function eraReadiness(map:Network,s:Society,t:TownDefense,civ?:CivState):{ok:boolean;missing:string;code?:ReadinessCode}{
  if(!civ)return {ok:true,missing:''}
  const i=t.town,c=s.counts[i],plan=map.layout.districts[i],tc=civ.towns[i],next=techEras[t.techEra+1]
  if(!next||!tc||!c.city)return {ok:true,missing:''}
  // Measure upgrade adoption across ALL non-removed upgradeable lots (including war-damaged hp===0 ruins in denominator)
  // and require >=2 standing upgradeable lots so destroying old buildings can NEVER artificially inflate builtRatio to 100%!
  const allUpgradeable=cityLots(plan,c.city).filter(l=>l.primary&&!l.removed&&isUpgradeableBuilding(l.kind))
  const standingUpgradeable=allUpgradeable.filter(l=>l.hp>0)
  const prevEra=t.techEra
  const builtRatio=allUpgradeable.length>=2&&standingUpgradeable.length>=2
    ?standingUpgradeable.filter(l=>buildingEraOf(l.kind)>=prevEra).length/allUpgradeable.length
    :0
  if(next.era>=2&&builtRatio<0.4)return {ok:false,code:'build',missing:`需完成更多「${techEras[prevEra].name}」配套建设`}
  if(next.era===3){
    // Require real power generation or Era 1+ industrial energy facilities (not an unpowered city parcel stub).
    const hasPower=tc.powerGen>0||
      civ.facilities.some(f=>f.town===i&&f.hp>0&&f.active&&f.era>=2)||
      (civ.facilities.some(f=>f.town===i&&f.hp>0&&f.era>=1)&&((tc.stock.煤炭??0)>=6||(tc.stock.木炭??0)>=10||(tc.stock.原木??0)>=16))
    if(!hasPower)return {ok:false,code:'power',missing:'缺少在运工业动力/矿能设施'}
  }
  const dom=next.era>=4?(tc.domains??computeTownDomains(map,s,i,t,tc,civ)):undefined
  if(next.era===4){
    if(tc.powerDemand>0&&tc.powerDeficit>tc.powerDemand*0.5)return {ok:false,code:'grid',missing:'城市供电尚不稳定'}
    if(builtRatio<0.5)return {ok:false,code:'build',missing:'工业时代建筑普及不足'}
    if(dom&&dom.civEra<2)return {ok:false,code:'maturity',missing:'综合工业与城市基础尚未成熟'}
  }
  if(next.era===5){
    const healthyMachines=tc.assetOps?tc.assetOps.activeMachines:(tc.assets?.machines??0)
    const hasElecSite=service(plan,c,'电子')>0||(c.city.extra??[]).some(e=>(e.hp??100)>0&&/电子晶圆厂|芯片厂/.test(e.kind))
    // Require real domestic electronics capacity or established automated industrial base (1 traded chip is NOT enough!).
    const hasModernInd=hasElecSite||(healthyMachines>=2&&(tc.stock.电子芯片??0)>=8)
    if(!hasModernInd)return {ok:false,code:'electronics',missing:'缺少电子晶圆厂或规模化自动化产线'}
    if(builtRatio<0.6)return {ok:false,code:'build',missing:'信息时代设施普及不足'}
    if(dom&&(dom.civEra<3||dom.info<38))return {ok:false,code:'maturity',missing:'信息化与综合文明成熟度不足'}
  }
  if(next.era===6){
    const healthySpace=tc.assetOps?tc.assetOps.activeSpacecraft:(tc.assets?.spacecraft??0)
    const healthyMach=tc.assetOps?tc.assetOps.activeMachines:(tc.assets?.machines??0)
    const healthyBots=tc.assetOps?tc.assetOps.activeRobots:(tc.assets?.robots??0)
    const hasAeroSite=service(plan,c,'航天设施')>0||(c.city.extra??[]).some(e=>(e.hp??100)>0&&/轨道发射港|轨道船坞/.test(e.kind))
    const hasAero=healthySpace>=1||(hasAeroSite&&(healthyBots>=1||healthyMach>=2))
    if(!hasAero)return {ok:false,code:'aerospace',missing:'缺少在用航天设施与高阶自动化产线'}
    if(builtRatio<0.7)return {ok:false,code:'build',missing:'未来时代设施普及不足'}
    if(dom&&(dom.civEra<4||dom.automation<40||dom.energy<55))return {ok:false,code:'maturity',missing:'高阶自动化、能源与综合文明成熟度不足'}
  }
  return {ok:true,missing:''}
}

export function stepTechnology(map:Network,s:Society,t:TownDefense,civ?:CivState){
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
  runTrials(map,s,t,civ)
  if(d.projects.length<trials[t.techEra+1].length)return
  // Re-verify all required trial sites still exist (destroyed key buildings cannot be bypassed).
  if(trials[t.techEra+1].some(p=>p.site&&!service(map.layout.districts[i],s.counts[i],p.site)))return
  const state=researchStatus(map,s,t)!
  if(!state.ready)return
  if(!eraReadiness(map,s,t,civ).ok)return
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
