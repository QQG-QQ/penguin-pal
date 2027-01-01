import type {Network} from './worldCivilization'
import type {Society} from './worldSociety'
import type {AbyssState,TechEra} from './worldAbyssData'
import type {CivState,CivStock,EnergyKind,RailGauge,TownCivState,ZoneKind} from './worldCivData'
import {energySpecMap,zoneBuildSpecs} from './worldCivData'
import {firm,office,person} from './worldLedger'
import {profile} from './worldPopulation'

// Safe integer ceiling across TypeScript (MAX_SAFE_INTEGER ~9e15), Rust i64, and Python int.
export const MAX_ECON_MONEY=1_000_000_000_000_000

const clampInt=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,Math.round(Number.isFinite(v)?v:0)))
const clampMoney=(v:number)=>clampInt(v,0,MAX_ECON_MONEY)
const clampSigned=(v:number)=>clampInt(v,-MAX_ECON_MONEY,MAX_ECON_MONEY)

// Exact deterministic exchange rate (yuan per 1 micro civic coin) by era, ensuring zero rounding drift across layers.
const YUAN_PER_COIN:readonly number[]=[1_000,2_500,6_000,25_000,80_000,200_000,500_000]
export function yuanPerMicroCoin(era:TechEra|number=0):number{
  return YUAN_PER_COIN[Math.max(0,Math.min(6,Math.trunc(era)))]??1_000
}

export interface CurrencySpec {
  era:TechEra
  regimeName:string
  unitName:string
  symbol:string
  centralBank:boolean
  baseRateBps:number
  targetInflationBps:number
  baseWageMonthly:number
  landBasePerSqm:number
}

export const currencyByEra:readonly CurrencySpec[]=[
  {era:0,regimeName:'以物易物 / 贝壳记账',unitName:'贝',symbol:'贝',centralBank:false,baseRateBps:0,targetInflationBps:50,baseWageMonthly:650,landBasePerSqm:25},
  {era:1,regimeName:'铜钱与碎银本位',unitName:'银两',symbol:'银',centralBank:false,baseRateBps:650,targetInflationBps:120,baseWageMonthly:1450,landBasePerSqm:110},
  {era:2,regimeName:'银元与票号汇票',unitName:'银元',symbol:'银元',centralBank:false,baseRateBps:550,targetInflationBps:160,baseWageMonthly:2800,landBasePerSqm:420},
  {era:3,regimeName:'金本位工业纸币',unitName:'元',symbol:'¥',centralBank:true,baseRateBps:450,targetInflationBps:220,baseWageMonthly:5200,landBasePerSqm:2200},
  {era:4,regimeName:'现代信用法币',unitName:'元',symbol:'¥',centralBank:true,baseRateBps:350,targetInflationBps:240,baseWageMonthly:11500,landBasePerSqm:14500},
  {era:5,regimeName:'算力信用数字货币',unitName:'数字元',symbol:'D¥',centralBank:true,baseRateBps:250,targetInflationBps:200,baseWageMonthly:32000,landBasePerSqm:36000},
  {era:6,regimeName:'星际能源本位信用点',unitName:'星元',symbol:'S¥',centralBank:true,baseRateBps:180,targetInflationBps:150,baseWageMonthly:78000,landBasePerSqm:85000}
] as const

export interface ResourceUnitSpec {
  unit:string
  packQty:number
  unitPriceYuan:number
  packBaseYuan:number
  category:'food'|'energy'|'raw'|'industry'|'equipment'|'abyss'
}

export const resourceUnits:Record<string,ResourceUnitSpec>={
  粮食:{unit:'吨',packQty:1,unitPriceYuan:2800,packBaseYuan:2800,category:'food'},
  果蔬:{unit:'公斤',packQty:100,unitPriceYuan:6,packBaseYuan:600,category:'food'},
  肉类:{unit:'公斤',packQty:50,unitPriceYuan:36,packBaseYuan:1800,category:'food'},
  蛋奶:{unit:'升',packQty:50,unitPriceYuan:12,packBaseYuan:600,category:'food'},
  鲜鱼:{unit:'公斤',packQty:50,unitPriceYuan:26,packBaseYuan:1300,category:'food'},
  耐储食品:{unit:'公斤',packQty:100,unitPriceYuan:18,packBaseYuan:1800,category:'food'},
  水:{unit:'吨',packQty:50,unitPriceYuan:4,packBaseYuan:200,category:'raw'},
  种子:{unit:'公斤',packQty:50,unitPriceYuan:16,packBaseYuan:800,category:'food'},
  饲料:{unit:'吨',packQty:1,unitPriceYuan:2100,packBaseYuan:2100,category:'food'},
  纤维:{unit:'公斤',packQty:50,unitPriceYuan:22,packBaseYuan:1100,category:'raw'},
  原皮羊毛:{unit:'公斤',packQty:40,unitPriceYuan:45,packBaseYuan:1800,category:'raw'},
  草药:{unit:'公斤',packQty:20,unitPriceYuan:85,packBaseYuan:1700,category:'raw'},
  有机肥:{unit:'吨',packQty:2,unitPriceYuan:700,packBaseYuan:1400,category:'raw'},
  化肥:{unit:'吨',packQty:2,unitPriceYuan:3200,packBaseYuan:6400,category:'industry'},
  原木:{unit:'立方米',packQty:5,unitPriceYuan:1200,packBaseYuan:6000,category:'raw'},
  薪柴:{unit:'吨',packQty:5,unitPriceYuan:450,packBaseYuan:2250,category:'energy'},
  木炭:{unit:'吨',packQty:2,unitPriceYuan:2400,packBaseYuan:4800,category:'energy'},
  石材:{unit:'吨',packQty:10,unitPriceYuan:180,packBaseYuan:1800,category:'raw'},
  黏土砂石:{unit:'吨',packQty:15,unitPriceYuan:90,packBaseYuan:1350,category:'raw'},
  煤炭:{unit:'吨',packQty:10,unitPriceYuan:850,packBaseYuan:8500,category:'energy'},
  铁矿:{unit:'吨',packQty:10,unitPriceYuan:920,packBaseYuan:9200,category:'raw'},
  铜矿:{unit:'吨',packQty:5,unitPriceYuan:6800,packBaseYuan:34000,category:'raw'},
  稀土矿:{unit:'吨',packQty:1,unitPriceYuan:180000,packBaseYuan:180000,category:'raw'},
  原油:{unit:'吨',packQty:5,unitPriceYuan:4400,packBaseYuan:22000,category:'energy'},
  天然气:{unit:'立方米',packQty:2000,unitPriceYuan:4,packBaseYuan:8000,category:'energy'},
  燃油:{unit:'升',packQty:1000,unitPriceYuan:8,packBaseYuan:8000,category:'energy'},
  核燃料:{unit:'公斤',packQty:10,unitPriceYuan:35000,packBaseYuan:350000,category:'energy'},
  电力:{unit:'千瓦时',packQty:10000,unitPriceYuan:0.65,packBaseYuan:6500,category:'energy'},
  砖瓦水泥:{unit:'吨',packQty:10,unitPriceYuan:480,packBaseYuan:4800,category:'industry'},
  钢材:{unit:'吨',packQty:5,unitPriceYuan:4200,packBaseYuan:21000,category:'industry'},
  铜材线缆:{unit:'吨',packQty:1,unitPriceYuan:74000,packBaseYuan:74000,category:'industry'},
  特种合金:{unit:'吨',packQty:1,unitPriceYuan:96000,packBaseYuan:96000,category:'industry'},
  化工火药:{unit:'吨',packQty:2,unitPriceYuan:9500,packBaseYuan:19000,category:'industry'},
  布匹成衣:{unit:'件',packQty:50,unitPriceYuan:120,packBaseYuan:6000,category:'industry'},
  皮革制品:{unit:'件',packQty:30,unitPriceYuan:260,packBaseYuan:7800,category:'industry'},
  基础工具:{unit:'套',packQty:20,unitPriceYuan:180,packBaseYuan:3600,category:'industry'},
  机械零件:{unit:'套',packQty:1,unitPriceYuan:18500,packBaseYuan:18500,category:'industry'},
  电子芯片:{unit:'千片',packQty:1,unitPriceYuan:125000,packBaseYuan:125000,category:'industry'},
  现代医药:{unit:'盒',packQty:100,unitPriceYuan:65,packBaseYuan:6500,category:'industry'},
  工业机械:{unit:'台',packQty:1,unitPriceYuan:420000,packBaseYuan:420000,category:'equipment'},
  农业机械:{unit:'台',packQty:1,unitPriceYuan:260000,packBaseYuan:260000,category:'equipment'},
  运输载具:{unit:'辆',packQty:1,unitPriceYuan:480000,packBaseYuan:480000,category:'equipment'},
  航天器:{unit:'艘',packQty:1,unitPriceYuan:320000000,packBaseYuan:320000000,category:'equipment'},
  冷兵器甲胄:{unit:'套',packQty:5,unitPriceYuan:2400,packBaseYuan:12000,category:'equipment'},
  热兵器弹药:{unit:'箱',packQty:2,unitPriceYuan:18000,packBaseYuan:36000,category:'equipment'},
  高能军备:{unit:'套',packQty:1,unitPriceYuan:1800000,packBaseYuan:1800000,category:'equipment'},
  高能晶胞:{unit:'兆瓦时',packQty:50,unitPriceYuan:12000,packBaseYuan:600000,category:'energy'},
  工业废料:{unit:'吨',packQty:5,unitPriceYuan:120,packBaseYuan:600,category:'raw'},
  甲壳:{unit:'公斤',packQty:10,unitPriceYuan:4500,packBaseYuan:45000,category:'abyss'},
  晶核:{unit:'枚',packQty:1,unitPriceYuan:380000,packBaseYuan:380000,category:'abyss'},
  孢子:{unit:'公斤',packQty:5,unitPriceYuan:16000,packBaseYuan:80000,category:'abyss'},
  灵质:{unit:'克',packQty:100,unitPriceYuan:2400,packBaseYuan:240000,category:'abyss'}
}

export const trackedMarketGoods=[
  '粮食','肉类','水','原木','煤炭','铁矿','钢材','砖瓦水泥','电力','燃油','机械零件','电子芯片','特种合金'
] as const

export const sectorNames=['农牧渔业','工矿制造','商贸零售','公共科教医','金融银行','交通物流'] as const

export interface SectorFinancials {
  sector:number
  cash:number
  inventoryVal:number
  fixedAssets:number
  debt:number
  equity:number
  revenue:number
  cost:number
  profit:number
  bankrupt:boolean
}

export type EconJournalKind='issue'|'loan'|'repay'|'tax'|'fiscal'|'writeoff'|'project'|'wage'
export type EconJournalEntry=[day:number,kind:EconJournalKind,debit:string,credit:string,amount:number,memo:string]

export interface TownEconomyState {
  version:1
  currencyEra:TechEra
  macroPop:number
  cpi:number
  inflationBps:number
  policyRateBps:number
  landPrice:number
  avgWageMonthly:number
  householdConsumption:number
  unemploymentBps:number
  giniBps:number
  gdpAnnual:number
  gdpPerCapita:number
  fiscalRevenue:number
  fiscalExpense:number
  fiscalDeficit:number
  treasury:number
  govDebt:number
  militaryBudget:number
  publicServiceCost:number
  monetaryBase:number
  bankDeposits:number
  bankLoans:number
  m2:number
  writeOffs:number
  prices:Record<string,number>
  cpiHistory:number[]
  firms:SectorFinancials[]
  householdTiers:[number,number,number]
  ledger:EconJournalEntry[]
  monthExports?:number
  monthImports?:number
  monthProjectSpend?:number
}

// Reconcile all cross-account accounting identities deterministically after ANY live transaction or monthly close.
export function syncTownEconAggregates(econ:TownEconomyState){
  let totalLoans=0,totalFirmCash=0
  for(const f of econ.firms){
    f.cash=clampMoney(f.cash)
    f.inventoryVal=clampMoney(f.inventoryVal)
    f.fixedAssets=clampMoney(f.fixedAssets)
    f.debt=clampMoney(f.debt)
    f.equity=clampSigned(f.cash+f.inventoryVal+f.fixedAssets-f.debt)
    totalLoans+=f.debt
    totalFirmCash+=f.cash
  }
  econ.bankLoans=clampMoney(totalLoans)
  econ.bankDeposits=clampMoney(Math.max(totalFirmCash,econ.bankDeposits))
  econ.fiscalDeficit=clampSigned(econ.fiscalExpense-econ.fiscalRevenue)
  econ.m2=clampMoney(econ.bankDeposits+Math.floor(econ.monetaryBase/4))
}

export function recordEconProjectPayment(
  econ:TownEconomyState,day:number,payerKind:'office'|'firm',payerSector:number,yuanAmount:number,memo:string
):boolean{
  const amt=clampMoney(yuanAmount)
  if(amt<=0)return true
  const contractor=econ.firms[1]
  if(!contractor)return false
  if(payerKind==='office'){
    if(econ.treasury<amt)return false
    econ.treasury=clampMoney(econ.treasury-amt)
    contractor.cash=clampMoney(contractor.cash+amt)
    econ.monthProjectSpend=clampMoney((econ.monthProjectSpend??0)+amt)
    pushJournal(econ,[day,'project','工矿制造现金','财政国库',amt,memo])
  }else{
    const src=econ.firms[payerSector]
    if(!src||src.cash<amt)return false
    src.cash=clampMoney(src.cash-amt)
    contractor.cash=clampMoney(contractor.cash+amt)
    econ.monthProjectSpend=clampMoney((econ.monthProjectSpend??0)+amt)
    pushJournal(econ,[day,'project','工矿制造现金',`${sectorNames[payerSector]??'企业'}现金`,amt,memo])
  }
  syncTownEconAggregates(econ)
  return true
}

export function recordEconProjectRefund(
  econ:TownEconomyState,day:number,payerKind:'office'|'firm',payerSector:number,yuanAmount:number,memo:string
){
  const amt=clampMoney(yuanAmount)
  const contractor=econ.firms[1]
  if(amt<=0||!contractor)return
  const back=Math.min(amt,contractor.cash)
  if(back<=0)return
  contractor.cash=clampMoney(contractor.cash-back)
  if(payerKind==='office'){
    econ.treasury=clampMoney(econ.treasury+back)
    pushJournal(econ,[day,'project','财政国库','工矿制造退款',back,memo])
  }else{
    const dst=econ.firms[payerSector]
    if(dst){
      dst.cash=clampMoney(dst.cash+back)
      pushJournal(econ,[day,'project',`${sectorNames[payerSector]??'企业'}现金`,'工矿制造退款',back,memo])
    }else{
      econ.treasury=clampMoney(econ.treasury+back)
      pushJournal(econ,[day,'project','财政国库','工矿制造退款',back,memo])
    }
  }
  syncTownEconAggregates(econ)
}

export function recordEconBondIssue(econ:TownEconomyState,day:number,yuanAmount:number,memo:string){
  const amt=clampMoney(yuanAmount)
  if(amt<=0)return
  econ.govDebt=clampMoney(econ.govDebt+amt)
  econ.treasury=clampMoney(econ.treasury+amt)
  pushJournal(econ,[day,'fiscal','财政国库','政府基建公债',amt,memo])
  syncTownEconAggregates(econ)
}

export function recordEconTradeDelivery(
  fromEcon:TownEconomyState|undefined,toEcon:TownEconomyState|undefined,cargoValueYuan:number
){
  const amt=clampMoney(cargoValueYuan)
  if(amt<=0)return
  if(fromEcon)fromEcon.monthExports=clampMoney((fromEcon.monthExports??0)+amt)
  if(toEcon)toEcon.monthImports=clampMoney((toEcon.monthImports??0)+amt)
}

export function formatMoney(yuan:number,era:TechEra=4):string{
  const spec=currencyByEra[era]??currencyByEra[4]
  const sign=yuan<0?'-':''
  const abs=Math.abs(Math.round(yuan))
  const pre=spec.symbol==='¥'||spec.symbol==='D¥'||spec.symbol==='S¥'?spec.symbol:''
  const unit=pre?'元':spec.unitName
  if(abs>=1_000_000_000_000)return `${sign}${pre}${(abs/1_000_000_000_000).toFixed(2)}万亿${unit}`
  if(abs>=100_000_000)return `${sign}${pre}${(abs/100_000_000).toFixed(2)}亿${unit}`
  if(abs>=10_000)return `${sign}${pre}${(abs/10_000).toFixed(abs>=1_000_000?1:2)}万${unit}`
  return `${sign}${pre}${abs.toLocaleString('en-US')}${unit}`
}

export function formatResourceQty(good:string,packs:number):string{
  const spec=resourceUnits[good]
  if(!spec)return `${packs}`
  const total=packs*spec.packQty
  if(total>=1_000_000)return `${(total/1_000_000).toFixed(2)}百万${spec.unit}`
  if(total>=10_000)return `${(total/10_000).toFixed(1)}万${spec.unit}`
  return `${total.toLocaleString('en-US')}${spec.unit}`
}

export interface ProjectBudgetBreakdown {
  materialCost:number
  laborCost:number
  landCost:number
  equipmentCost:number
  logisticsCost:number
  totalCost:number
  areaSqm:number
  distanceKm:number
  days:number
}

export function estimateProjectCostYuan(
  econ:TownEconomyState,
  era:TechEra,
  spec:{category:'facility'|'zone'|'rail'|'building';kind:string;cost:Partial<Record<string,number>>;days:number;distanceKm?:number;areaSqm?:number}
):ProjectBudgetBreakdown{
  const cpiMult=econ.cpi/10000
  let materialCost=0
  for(const [g,qty] of Object.entries(spec.cost)){
    if(!qty)continue
    const unitPack=econ.prices[g]??Math.round((resourceUnits[g]?.packBaseYuan??5000)*cpiMult)
    // Scale physical engineering volume by era (industrial/modern plants require hundreds to thousands of tons of concrete & steel!).
    const scaleFactor=spec.category==='rail'?12*(1+era*0.8):spec.category==='facility'?(era>=5?180:era===4?45:era===3?16:3):spec.category==='zone'?(era>=4?14:3):Math.max(1,era*2)
    materialCost+=Math.round(qty*unitPack*scaleFactor)
  }
  const areaSqm=spec.areaSqm??(
    spec.category==='rail'?Math.round((spec.distanceKm??15)*1000*18)
    :spec.category==='facility'?(era>=5?80000:era>=3?28000:3600)
    :spec.category==='zone'?42000
    :600+era*450
  )
  const crew=spec.category==='rail'?Math.max(40,Math.round((spec.distanceKm??15)*18))
    :spec.category==='facility'?(era>=5?480:era>=3?180:24)
    :spec.category==='zone'?60:18+era*12
  const dailyWage=Math.max(30,Math.round(econ.avgWageMonthly/22))
  const laborCost=clampMoney(crew*spec.days*dailyWage)
  const landMult=spec.category==='rail'?0.12:spec.category==='zone'?0.18:spec.category==='facility'?0.35:1.0
  const landCost=clampMoney(Math.round(areaSqm*econ.landPrice*landMult))
  const equipPerDay=era>=5?2_400_000:era===4?680_000:era===3?180_000:era===2?24_000:4_000
  const equipmentCost=clampMoney(Math.round(spec.days*equipPerDay*(spec.category==='building'?0.25:1)))
  const distanceKm=Math.max(1,Math.round(spec.distanceKm??(spec.category==='rail'?18:6)))
  const totalQty=Object.values(spec.cost).reduce<number>((n,v)=>n+(v??0),0)
  const logisticsCost=clampMoney(Math.round(distanceKm*Math.max(1,totalQty)*1400*cpiMult*(1+era*0.35)))
  const totalCost=clampMoney(materialCost+laborCost+landCost+equipmentCost+logisticsCost)
  return {materialCost:clampMoney(materialCost),laborCost,landCost,equipmentCost,logisticsCost,totalCost,areaSqm,distanceKm,days:spec.days}
}

export function previewTownInfraBudgets(econ:TownEconomyState,era:TechEra){
  const facKind:EnergyKind=era>=5?'fusion_plant':era===4?'nuclear_plant':era===3?'thermal_plant':era===2?'coal_shallow':'charcoal_kiln'
  const sp=energySpecMap.get(facKind)!
  const railGauge:RailGauge=era>=5?'maglev':era>=4?'electric':'steam'
  const railCost:Partial<Record<string,number>>=railGauge==='maglev'?{特种合金:8,电子芯片:4}:railGauge==='electric'?{钢材:8,铜材线缆:6}:{钢材:8,原木:8}
  const zoneKind:ZoneKind=era>=5?'vertical_farm':era===4?'greenhouse':'farm_belt'
  const zs=zoneBuildSpecs[zoneKind]
  return {
    powerPlant:{name:sp.name,...estimateProjectCostYuan(econ,era,{category:'facility',kind:facKind,cost:sp.buildCost,days:sp.buildDays,distanceKm:8})},
    railway:{name:railGauge==='maglev'?'磁悬浮干线':railGauge==='electric'?'电气化铁路':'蒸汽铁路',...estimateProjectCostYuan(econ,era,{category:'rail',kind:railGauge,cost:railCost,days:24,distanceKm:22})},
    agroZone:{name:zoneKind==='vertical_farm'?'垂直农塔':zoneKind==='greenhouse'?'智能温室':'连片大农场',...estimateProjectCostYuan(econ,era,{category:'zone',kind:zoneKind,cost:zs.cost,days:zs.days,distanceKm:5})}
  }
}

function pushJournal(econ:TownEconomyState,entry:EconJournalEntry){
  if(entry[4]<=0)return
  econ.ledger.push(entry)
  if(econ.ledger.length>24)econ.ledger.shift()
}

function stockValuationYuan(st:CivStock,prices:Record<string,number>,cpi:number):number{
  let sum=0
  const mult=cpi/10000
  for(const [g,q] of Object.entries(st)){
    if(!q||q<=0)continue
    const p=prices[g]??Math.round((resourceUnits[g]?.packBaseYuan??3000)*mult)
    sum+=q*p
  }
  return clampMoney(sum)
}

function urbanMacroPopTarget(s:Society,abyss:AbyssState|undefined,tc:TownCivState,i:number,era:TechEra):number{
  const visible=s.counts[i]?.people??0
  if(visible<=0&&tc.demo.total<=0)return 0
  const td=abyss?.towns[i]
  if(td?.fallen)return Math.max(visible,tc.demo.total)
  // Physically grounded macro scale: bounded by built housing density (demo.capacity), real food supply, AND power supply!
  // Never double-multiplies era housing density into 12,000,000 pop on a 131-person settlement.
  const housingMult=[2,2,3,4,6,8,10][era]??2
  const foodStress=s.civic?.regions[i]?.food?.pressure??0
  const occ=Math.max(0.25,Math.min(0.85,(0.60+era*0.03)*(td?.underSiege?0.7:1)*(1-Math.min(0.45,foodStress*0.008))))
  const housingCap=Math.round(Math.max(tc.demo.capacity,tc.demo.total)*housingMult*occ)
  const foodAvail=(tc.foodOutput+tc.livestockOutput)*14+(tc.stock.粮食??0)*8+(tc.stock.耐储食品??0)*10+Math.max(0,s.counts[i]?.stores??0)*6
  const foodCap=Math.max(tc.demo.total,Math.round(foodAvail*(2.2+era*1.2)))
  const powerCap=era>=3?Math.max(tc.demo.total,Math.round((tc.powerGen+(tc.stock.电力??0))*(55+era*45))):2_000_000
  const floorPop=Math.max(visible,tc.demo.total)
  const bounded=Math.min(housingCap,foodCap,powerCap,2_000_000)
  return clampInt(Math.max(floorPop,bounded),floorPop,2_000_000)
}

function buildSectorFirms(
  s:Society,civ:CivState,tc:TownCivState,i:number,era:TechEra,prices:Record<string,number>,cpi:number,macroPop:number
):SectorFinancials[]{
  const r=s.civic?.regions[i],b=s.civic
  const cur=currencyByEra[era]
  const pop=Math.max(1,macroPop)
  const monthlyWageBill=pop*0.62*cur.baseWageMonthly
  const townFacs=civ.facilities.filter(f=>f.town===i&&f.hp>0).length
  const townZones=civ.zones.filter(z=>z.town===i&&z.hp>0).length
  const assets=tc.assets
  const equipVal=
    (assets?.machines??0)*resourceUnits.工业机械.packBaseYuan+
    (assets?.tractors??0)*resourceUnits.农业机械.packBaseYuan+
    ((assets?.trucks??0)+(assets?.locomotives??0)*6)*resourceUnits.运输载具.packBaseYuan+
    (assets?.robots??0)*1_600_000+
    (assets?.spacecraft??0)*resourceUnits.航天器.packBaseYuan
  const totalInv=stockValuationYuan(tc.stock,prices,cpi)
  const invShares=[0.22,0.34,0.24,0.06,0.02,0.12]
  const sectorWeights=[0.18,0.32,0.20,0.12,0.08,0.10]
  const eraAssetMult=era===0?0.35:era===1?0.7:era===2?1.2:era===3?2.4:era===4?4.5:era===5?6.5:9.0
  const fixedBase=[
    monthlyWageBill*1.4*eraAssetMult+townZones*cur.baseWageMonthly*40,
    monthlyWageBill*2.8*eraAssetMult+townFacs*cur.baseWageMonthly*90+equipVal*0.65,
    monthlyWageBill*1.2*eraAssetMult,
    monthlyWageBill*1.6*eraAssetMult,
    monthlyWageBill*1.1*eraAssetMult,
    monthlyWageBill*1.5*eraAssetMult+(civ.railways?.filter(rl=>rl.builtPct>=100).length??0)*cur.baseWageMonthly*350+equipVal*0.35
  ]
  return [0,1,2,3,4,5].map(sec=>{
    const co=r?.companies[sec]
    const microCash=b?(b.cash[firm(i,sec)]??0):100
    const liquidityRatio=Math.max(0.4,Math.min(2.2,microCash/250))
    const cash=clampMoney(Math.round(monthlyWageBill*sectorWeights[sec]*(2.4+era*0.35)*liquidityRatio))
    const inventoryVal=clampMoney(Math.round(Math.min(fixedBase[sec]*0.6,totalInv*invShares[sec]*(0.4+era*0.35))))
    const fixedAssets=clampMoney(Math.round(fixedBase[sec]*(cpi/10000)))
    const microDebt=b?b.contracts.filter(c=>c.b===firm(i,sec)&&c.state==='有效'&&c.kind==='借贷').reduce((n,c)=>n+c.sum,0):0
    const debt=clampMoney(Math.round(fixedAssets*(sec===1||sec===5?0.22:0.12)+microDebt*cur.baseWageMonthly*0.5))
    const equity=clampSigned(cash+inventoryVal+fixedAssets-debt)
    return {
      sector:sec,cash,inventoryVal,fixedAssets,debt,equity,
      revenue:0,cost:0,profit:0,bankrupt:!!co?.closed
    }
  })
}

// One-time deterministic legacy save migration into full realistic RMB-scale economic state (preserves all old saves!).
export function migrateTownEconomy(_map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,tc:TownCivState,i:number):TownEconomyState{
  const era=(abyss?.towns[i]?.techEra??0) as TechEra
  const cur=currencyByEra[era]
  const macroPop=urbanMacroPopTarget(s,abyss,tc,i,era)
  const pop=Math.max(1,macroPop)
  const cpi=10000
  const prices:Record<string,number>={}
  for(const g of trackedMarketGoods){
    const spec=resourceUnits[g]
    // Early eras reflect real scarcity of refined steel/chips while basic staples align with era purchasing power.
    const eraAdj=era<=1&&spec.category==='food'?0.45:era<=2&&spec.category==='food'?0.7:1.0
    prices[g]=Math.max(1,Math.round(spec.packBaseYuan*eraAdj))
  }
  const firms=buildSectorFirms(s,civ,tc,i,era,prices,cpi,macroPop)
  const microTreasury=s.civic?(s.civic.cash[office(i)]??0):100
  const landPrice=clampMoney(Math.round(cur.landBasePerSqm*(0.75+Math.min(2.5,Math.log10(Math.max(10,pop))*0.35))))
  const avgWageMonthly=cur.baseWageMonthly
  const householdConsumption=clampMoney(Math.round(avgWageMonthly*0.64))
  const adultShare=tc.demo.total>0?Math.max(0.45,Math.min(0.72,tc.demo.adult/tc.demo.total)):0.62
  const macroAdults=Math.max(1,Math.round(pop*adultShare))
  const annualWageBill=clampMoney(Math.round(macroAdults*avgWageMonthly*12))
  const gdpAnnual=macroPop<=0?0:clampMoney(Math.round(annualWageBill*1.85))
  const gdpPerCapita=macroPop<=0?0:clampMoney(Math.round(gdpAnnual/pop))
  const treasury=clampMoney(Math.round(Math.max(cur.baseWageMonthly*40,gdpAnnual*0.06*(0.6+Math.min(1.5,microTreasury/300)))))
  const microGovDebt=s.civic?s.civic.contracts.filter(c=>c.b===office(i)&&c.kind==='债券'&&c.state==='有效').reduce((n,c)=>n+c.sum,0):0
  const govDebt=clampMoney(Math.round(microGovDebt*cur.baseWageMonthly*4))
  const bankDeposits=clampMoney(firms.reduce((n,f)=>n+f.cash,0)+Math.round(pop*avgWageMonthly*(1.2+era*0.6)))
  const bankLoans=clampMoney(firms.reduce((n,f)=>n+f.debt,0))
  const monetaryBase=clampMoney(Math.round(bankDeposits*0.28+treasury*0.5))
  const m2=clampMoney(bankDeposits+Math.floor(monetaryBase/4))
  const lowA=clampMoney(Math.round(avgWageMonthly*4))
  const midA=clampMoney(Math.round(avgWageMonthly*22))
  const highA=clampMoney(Math.round(avgWageMonthly*(85+era*45)))
  const fiscRev=macroPop<=0?0:Math.round(gdpAnnual*0.15)
  const fiscExp=macroPop<=0?0:Math.round(gdpAnnual*0.14)
  const econ:TownEconomyState={
    version:1,currencyEra:era,macroPop,cpi,inflationBps:cur.targetInflationBps,policyRateBps:cur.baseRateBps,
    landPrice,avgWageMonthly,householdConsumption:macroPop<=0?0:householdConsumption,unemploymentBps:macroPop<=0?10000:420,giniBps:2800+era*220,
    gdpAnnual,gdpPerCapita,fiscalRevenue:fiscRev,fiscalExpense:fiscExp,
    fiscalDeficit:clampSigned(fiscExp-fiscRev),treasury,govDebt,militaryBudget:Math.round(gdpAnnual*0.025),publicServiceCost:Math.round(gdpAnnual*0.065),
    monetaryBase,bankDeposits,bankLoans,m2,writeOffs:0,
    prices,cpiHistory:[cpi],firms,householdTiers:[lowA,midA,highA],
    ledger:[[civ.day,'issue','中央银行储备','基础货币',Math.max(1,monetaryBase),`按${cur.regimeName}完成历史经济规模建账迁移`]]
  }
  syncTownEconAggregates(econ)
  return econ
}

export function ensureWorldEconomy(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState){
  for(let i=0;i<civ.towns.length;i++){
    const tc=civ.towns[i]
    if(!tc.econ)tc.econ=migrateTownEconomy(map,s,abyss,civ,tc,i)
  }
  civ.econVersion=1
}

// Monthly real-scale macro simulation: dynamic market prices, CPI inflation, Taylor-rule monetary policy,
// fiscal budget, enterprise income statements & balance sheets, bankruptcy/recovery, GDP & Gini!
export function stepTownEconomyMonth(
  map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,tc:TownCivState,i:number
){
  const econ=tc.econ??(tc.econ=migrateTownEconomy(map,s,abyss,civ,tc,i))
  const era=(abyss?.towns[i]?.techEra??0) as TechEra
  const cur=currencyByEra[era]
  const c=s.counts[i],r=s.civic?.regions[i],td=abyss?.towns[i]
  const isGhostTown=c.people<=0&&tc.demo.total<=0
  const targetMacroPop=isGhostTown?0:urbanMacroPopTarget(s,abyss,tc,i,era)
  const floorPop=isGhostTown?0:Math.max(c.people,tc.demo.total)
  econ.macroPop=isGhostTown?0:clampInt(Math.round(econ.macroPop*0.84+targetMacroPop*0.16),floorPop,2_000_000)

  // E05: Ghost / fallen cities halt ALL local production, wages, consumption, and local taxes (custody & debt service only!).
  if(isGhostTown){
    const monthlyRate=econ.policyRateBps/120000
    let totalFirmCash=0
    for(const sf of econ.firms){
      const interestCost=Math.round(sf.debt*monthlyRate)
      sf.revenue=0
      sf.cost=clampMoney(interestCost)
      sf.profit=clampSigned(-sf.cost)
      if(interestCost>0){
        if(sf.cash>=interestCost)sf.cash-=interestCost
        else{
          const unpaid=interestCost-sf.cash
          sf.cash=0
          sf.debt=clampMoney(sf.debt+unpaid)
        }
      }
      sf.fixedAssets=clampMoney(Math.round(sf.fixedAssets*0.996))
      sf.inventoryVal=0
      sf.equity=clampSigned(sf.cash+sf.inventoryVal+sf.fixedAssets-sf.debt)
      totalFirmCash+=sf.cash
    }
    const debtServiceMonth=Math.round(econ.govDebt*monthlyRate)
    if(debtServiceMonth>0){
      if(econ.treasury>=debtServiceMonth)econ.treasury-=debtServiceMonth
      else{
        const unpaid=debtServiceMonth-econ.treasury
        econ.treasury=0
        econ.govDebt=clampMoney(econ.govDebt+unpaid)
      }
    }
    econ.unemploymentBps=10000
    econ.householdConsumption=0
    econ.gdpAnnual=0
    econ.gdpPerCapita=0
    econ.fiscalRevenue=0
    econ.fiscalExpense=clampMoney(debtServiceMonth*12)
    econ.militaryBudget=0
    econ.publicServiceCost=0
    econ.bankDeposits=clampMoney(totalFirmCash)
    econ.monthExports=0;econ.monthImports=0;econ.monthProjectSpend=0
    syncTownEconAggregates(econ)
    return
  }

  const pop=econ.macroPop
  const adultShare=tc.demo.total>0?Math.max(0.45,Math.min(0.72,tc.demo.adult/tc.demo.total)):0.62
  const adults=Math.max(1,Math.round(pop*adultShare))

  // 1. Era currency regime upgrade (with formal central-bank monetary transition entry).
  if(era!==econ.currencyEra){
    const prevRegime=currencyByEra[econ.currencyEra]?.regimeName??'旧币制'
    econ.currencyEra=era
    econ.policyRateBps=cur.baseRateBps
    if(cur.centralBank){
      const issue=clampMoney(Math.round(Math.max(100_000,econ.gdpAnnual*0.02)))
      econ.monetaryBase=clampMoney(econ.monetaryBase+issue)
      econ.m2=clampMoney(econ.m2+issue)
      pushJournal(econ,[civ.day,'issue','央行储备资产','基础货币发行',issue,`币制由${prevRegime}演进至${cur.regimeName}`])
    }
  }

  // 2. Dynamic market supply/demand pricing & CPI computation (damped for 100-year stability).
  const foodStress=r?.food?.pressure??0
  const blackout=!!r?.upkeep?.blackout||(tc.powerDemand>0&&tc.powerDeficit>tc.powerDemand*0.5)
  const warActive=!!(td?.underSiege||(td?.alert??0)>=35)
  const flood=c.event==='洪水'||c.event==='干旱'
  const prevCpi=econ.cpi
  let basketRatioSum=0,basketCount=0
  for(const g of trackedMarketGoods){
    const spec=resourceUnits[g]
    const base=Math.max(1,Math.round(spec.packBaseYuan*(era<=1&&spec.category==='food'?0.45:era<=2&&spec.category==='food'?0.7:1.0)))
    const oldP=econ.prices[g]??base
    const inv=tc.stock[g]??0
    const targetInv=g==='粮食'?45:g==='电力'?Math.max(20,tc.powerDemand):28
    const scarcity=(targetInv-Math.min(targetInv*2.2,inv))/Math.max(1,targetInv)
    const shock=(g==='粮食'||g==='肉类'?(foodStress*0.004+(flood?0.12:0)):0)+(g==='电力'||g==='煤炭'?(blackout?0.18:0):0)+(warActive&&spec.category==='industry'?0.1:0)
    const moneyPressure=econ.gdpAnnual>0?Math.max(-0.04,Math.min(0.06,(econ.m2/Math.max(1,econ.gdpAnnual)-1.25)*0.05)):0
    const targetP=Math.max(Math.round(base*0.45),Math.min(Math.round(base*4.5),Math.round(base*(1+scarcity*0.35+shock+moneyPressure))))
    const nextP=Math.max(1,Math.round(oldP*0.82+targetP*0.18))
    econ.prices[g]=nextP
    if(spec.category==='food'||spec.category==='energy'||g==='钢材'||g==='砖瓦水泥'){
      basketRatioSum+=nextP/base
      basketCount++
    }
  }
  const targetCpi=clampInt(Math.round((basketRatioSum/Math.max(1,basketCount))*10000),3500,85000)
  econ.cpi=clampInt(Math.round(prevCpi*0.85+targetCpi*0.15),3500,85000)
  econ.cpiHistory.push(econ.cpi)
  if(econ.cpiHistory.length>24)econ.cpiHistory.shift()
  // E09: True 12-month YoY requires 12 intervals (length - 13 once >= 13 points exist; cumulative otherwise).
  const baseCpi12=econ.cpiHistory.length>=13?econ.cpiHistory[econ.cpiHistory.length-13]:econ.cpiHistory[0]
  econ.inflationBps=clampInt(Math.round(((econ.cpi-baseCpi12)/Math.max(1,baseCpi12))*10000),-4000,15000)

  // 3. Real unemployment from actual registered working-age residents (never penalizes early eras for unbuilt banks/stations!).
  const openNonBankrupt=econ.firms.filter(f=>{
    const co=r?.companies[f.sector]
    return !f.bankrupt&&(!co||!co.closed)
  }).length
  const activeSectors=econ.firms.filter(f=>{
    const co=r?.companies[f.sector]
    return !f.bankrupt&&(!co||(!co.closed&&co.staff>0))
  }).length
  let workforce=0,employedVis=0
  if(s.registry&&s.civic){
    for(const row of s.registry.rows){
      if(row[3]!==i||row[5]<0)continue
      const ageDays=s.day-row[1]
      if(ageDays<18*365||ageDays>=65*365)continue
      workforce++
      const sec=s.civic.workers[row[0]]?.[0]??-1
      if(sec>=0&&!r?.companies[sec]?.closed&&!econ.firms[sec]?.bankrupt)employedVis++
    }
  }
  const microUnemp=workforce>0?Math.round(((workforce-employedVis)/workforce)*10000):Math.round(((6-activeSectors)/6)*8500)
  const closedPenalty=Math.round(((6-openNonBankrupt)/6)*2500)
  const baseUnemp=activeSectors===0?9600:Math.max(180,Math.min(9200,Math.round(microUnemp*0.8+closedPenalty*0.2)+(blackout?550:0)+(warActive?450:0)+(foodStress*10)))
  econ.unemploymentBps=activeSectors===0?9600:clampInt(Math.round(econ.unemploymentBps*0.65+baseUnemp*0.35),120,9600)
  if(cur.centralBank){
    const inflGap=econ.inflationBps-cur.targetInflationBps
    const unempGap=econ.unemploymentBps-450
    const nextRate=cur.baseRateBps+Math.round(inflGap*0.45-unempGap*0.25)
    econ.policyRateBps=clampInt(Math.round(econ.policyRateBps*0.75+nextRate*0.25),50,1800)
  }else{
    econ.policyRateBps=cur.baseRateBps
  }

  // 4. Wages, household consumption, land price & real productivity.
  const prodFactor=(0.75+(tc.domains?.industry??30)/120)*(blackout?0.78:1)*(warActive?0.85:1)
  const targetWage=Math.round(cur.baseWageMonthly*(econ.cpi/10000)*prodFactor*(1-econ.unemploymentBps/25000))
  econ.avgWageMonthly=clampMoney(Math.max(200,Math.round(econ.avgWageMonthly*0.78+targetWage*0.22)))
  const employedAdults=activeSectors===0?0:Math.max(0,Math.round(adults*(1-econ.unemploymentBps/10000)))
  const wageBillMonth=clampMoney(employedAdults*econ.avgWageMonthly)
  const propCons=Math.min(0.88,Math.max(0.48,0.74-era*0.035+(foodStress>10?0.08:0)))
  econ.householdConsumption=employedAdults===0?0:clampMoney(Math.round(econ.avgWageMonthly*propCons))
  const totalConsumptionMonth=clampMoney(Math.round(employedAdults*econ.householdConsumption))
  const targetLand=Math.round(cur.landBasePerSqm*(econ.cpi/10000)*(0.7+Math.min(3.5,Math.log10(Math.max(10,pop))*0.55))*(warActive?0.8:1))
  econ.landPrice=clampMoney(Math.max(10,Math.round(econ.landPrice*0.85+targetLand*0.15)))

  // 5. Six-sector enterprise income statements, strict counterparty restructuring, real dividend payouts & solvency!
  const sectorWeights=[0.18,0.32,0.20,0.12,0.08,0.10]
  const sectorInputRatio=[0.36,0.46,0.48,0.30,0.24,0.38]
  const demandUtil=wageBillMonth>0?Math.max(0.62,Math.min(1.22,(totalConsumptionMonth/Math.max(1,wageBillMonth*0.58))*(1-Math.min(0.28,foodStress*0.006)))):0
  let totalInvMonth=0,totalTaxMonth=0,totalDivToHouseholds=0,totalDivTax=0
  const taxRate=Math.max(0.08,Math.min(0.32,tc.gov.taxRate/100))
  const monthlyRate=econ.policyRateBps/120000
  const totalStockVal=stockValuationYuan(tc.stock,econ.prices,econ.cpi)
  const bankOpen=!r?.companies[4]?.closed
  for(const sf of econ.firms){
    const wShare=sectorWeights[sf.sector]??0.1
    const inRatio=sectorInputRatio[sf.sector]??0.38
    const co=r?.companies[sf.sector]
    const microClosed=!!co?.closed
    const noStaff=!!co&&co.staff<=0
    if(sf.bankrupt){
      // E02: Strict double-entry restructuring — NEVER conjures equity out of thin air!
      if(!microClosed&&!noStaff&&!warActive&&!blackout){
        const seedCap=clampMoney(Math.round(Math.max(50_000,wageBillMonth*wShare*1.2)))
        const bankCapacity=Math.max(0,econ.bankDeposits-econ.bankLoans)
        if(bankOpen&&bankCapacity>=seedCap){
          // 100% Bank Loan Restructuring: +seedCap Cash, +seedCap Debt (exact 1:1, 0 conjured equity!).
          const maxHealthyDebt=Math.round(sf.fixedAssets*0.40+sf.inventoryVal*0.25)
          if(sf.debt>maxHealthyDebt){
            const haircut=sf.debt-maxHealthyDebt
            sf.debt=maxHealthyDebt
            econ.writeOffs=clampMoney(econ.writeOffs+haircut)
            pushJournal(econ,[civ.day,'writeoff','商业银行坏账核销',`${sectorNames[sf.sector]}债务减记`,haircut,`${sectorNames[sf.sector]}重整削债`])
          }
          sf.cash=clampMoney(sf.cash+seedCap)
          sf.debt=clampMoney(sf.debt+seedCap)
          sf.bankrupt=false
          sf.revenue=0;sf.cost=0;sf.profit=0
          sf.equity=clampSigned(sf.cash+sf.inventoryVal+sf.fixedAssets-sf.debt)
          econ.bankLoans=clampMoney(econ.bankLoans+seedCap)
          pushJournal(econ,[civ.day,'loan','商业银行贷款',`${sectorNames[sf.sector]}重整贷款`,seedCap,`${sectorNames[sf.sector]}完成银行贷款重整复产`])
          continue
        }else if(econ.treasury>=seedCap){
          // 100% Fiscal Recapitalization when bank is closed/illiquid: -seedCap Treasury, +seedCap Firm Cash, 0 fake bank loan!
          econ.treasury=clampMoney(econ.treasury-seedCap)
          sf.cash=clampMoney(sf.cash+seedCap)
          sf.bankrupt=false
          sf.revenue=0;sf.cost=0;sf.profit=0
          sf.equity=clampSigned(sf.cash+sf.inventoryVal+sf.fixedAssets-sf.debt)
          pushJournal(econ,[civ.day,'fiscal',`${sectorNames[sf.sector]}财政注资`,'财政国库',seedCap,`${sectorNames[sf.sector]}获财政拨款重整复产`])
          continue
        }
      }
      sf.revenue=0;sf.cost=0;sf.profit=0
      sf.equity=clampSigned(sf.cash+sf.inventoryVal+sf.fixedAssets-sf.debt)
      continue
    }
    const interestCost=Math.round(sf.debt*monthlyRate)
    // E06: Closed or unstaffed enterprises CANNOT manufacture fake revenue! Only debt interest & depreciation apply.
    if(microClosed||noStaff){
      sf.revenue=0
      sf.cost=clampMoney(interestCost)
      sf.profit=clampSigned(-sf.cost)
      if(interestCost>0){
        if(sf.cash>=interestCost)sf.cash-=interestCost
        else{
          const need=interestCost-sf.cash
          sf.cash=0
          if(sf.debt+need<sf.fixedAssets*0.85+sf.inventoryVal){
            sf.debt=clampMoney(sf.debt+need)
          }else{
            const writeOff=clampMoney(Math.round(sf.debt*0.45))
            sf.debt=Math.max(0,sf.debt-writeOff)
            sf.fixedAssets=Math.round(sf.fixedAssets*0.65)
            sf.bankrupt=true
            econ.writeOffs=clampMoney(econ.writeOffs+writeOff)
            pushJournal(econ,[civ.day,'writeoff','坏账核销准备','商业银行贷款',writeOff,`${sectorNames[sf.sector]}停业违约触发破产核销`])
          }
        }
      }
      sf.fixedAssets=clampMoney(Math.round(sf.fixedAssets*0.996))
      sf.inventoryVal=clampMoney(Math.round(Math.min(sf.fixedAssets*0.6+50_000,totalStockVal*wShare*(0.4+era*0.3))))
      sf.equity=clampSigned(sf.cash+sf.inventoryVal+sf.fixedAssets-sf.debt)
      continue
    }
    const payrollCost=Math.round(wageBillMonth*wShare)
    const shockMult=(blackout?(sf.sector===1?0.48:0.78):1)*(warActive?0.74:1)
    const baseGrossRev=Math.round((payrollCost*1.26)/(1-inRatio))
    const demandRev=Math.round(baseGrossRev*demandUtil*shockMult)
    const inputCost=Math.round(demandRev*inRatio)
    sf.revenue=clampMoney(demandRev)
    sf.cost=clampMoney(payrollCost+inputCost+interestCost)
    sf.profit=clampSigned(sf.revenue-sf.cost)
    const corpTax=sf.profit>0?Math.round(sf.profit*taxRate):0
    totalTaxMonth+=corpTax
    const netCashDelta=sf.profit-corpTax
    if(netCashDelta>=0){
      sf.cash=clampMoney(sf.cash+netCashDelta)
      const capex=Math.round(netCashDelta*0.26)
      if(capex>0&&sf.cash>=capex){
        sf.cash-=capex
        sf.fixedAssets=clampMoney(sf.fixedAssets+capex)
        totalInvMonth+=capex
      }
      const repay=Math.min(sf.debt,Math.round(netCashDelta*0.14))
      if(repay>0&&sf.cash>=repay){
        sf.cash-=repay;sf.debt-=repay
        pushJournal(econ,[civ.day,'repay',`${sectorNames[sf.sector]}负债`,'商业银行贷款',repay,`${sectorNames[sf.sector]}按期归还本金`])
      }
      // E03: Real double-entry dividend distribution — 20% dividend tax to treasury + 80% net cash dividend to household shareholders!
      const maxCash=Math.max(100_000,Math.round(payrollCost*8))
      if(sf.profit>0&&sf.cash>maxCash){
        const grossDiv=Math.min(sf.cash-maxCash,Math.max(1,Math.round((sf.cash-maxCash)*0.15)))
        const divTax=Math.round(grossDiv*0.20)
        const netDiv=grossDiv-divTax
        sf.cash=clampMoney(sf.cash-grossDiv)
        if(divTax>0){
          totalDivTax+=divTax
          pushJournal(econ,[civ.day,'tax',`${sectorNames[sf.sector]}股息代扣税`,'财政国库',divTax,`${sectorNames[sf.sector]}分红缴纳股息所得税`])
        }
        if(netDiv>0){
          totalDivToHouseholds+=netDiv
          pushJournal(econ,[civ.day,'wage',`${sectorNames[sf.sector]}现金分红`,'持股居民家庭账户',netDiv,`${sectorNames[sf.sector]}向持股居民派发现金分红`])
        }
      }
    }else{
      const loss=-netCashDelta
      if(sf.cash>=loss){
        sf.cash-=loss
      }else{
        const need=loss-sf.cash
        sf.cash=0
        if(bankOpen&&sf.debt+need<sf.fixedAssets*0.85+sf.inventoryVal){
          sf.debt=clampMoney(sf.debt+need)
          pushJournal(econ,[civ.day,'loan','商业银行贷款',`${sectorNames[sf.sector]}流动资金`,need,`${sectorNames[sf.sector]}借入经营周转贷款`])
        }else{
          // Insolvency -> formal bankruptcy & bad debt write-off!
          const writeOff=clampMoney(Math.round(sf.debt*0.45))
          sf.debt=Math.max(0,sf.debt-writeOff)
          sf.fixedAssets=Math.round(sf.fixedAssets*0.65)
          sf.bankrupt=true
          econ.writeOffs=clampMoney(econ.writeOffs+writeOff)
          pushJournal(econ,[civ.day,'writeoff','坏账核销准备','商业银行贷款',writeOff,`${sectorNames[sf.sector]}资不抵债触发破产核销`])
        }
      }
    }
    sf.fixedAssets=clampMoney(Math.round(sf.fixedAssets*0.994))
    sf.inventoryVal=clampMoney(Math.round(Math.min(sf.fixedAssets*0.6+100_000,totalStockVal*wShare*(0.5+era*0.35))))
    sf.equity=clampSigned(sf.cash+sf.inventoryVal+sf.fixedAssets-sf.debt)
  }

  // 6. Fiscal budget: tax revenue (VAT + corporate + personal + dividend tax), military, public services, REAL project spend!
  const vatMonth=Math.round(totalConsumptionMonth*Math.max(0.05,taxRate*0.65))
  const personalTaxMonth=Math.round(wageBillMonth*Math.max(0.04,taxRate*0.5))
  const fiscalRevMonth=clampMoney(totalTaxMonth+personalTaxMonth+vatMonth+totalDivTax)
  const debtToGdp=econ.gdpAnnual>0?econ.govDebt/econ.gdpAnnual:0
  const austerity=debtToGdp>0.85?Math.max(0.55,1-(debtToGdp-0.85)*0.45):1
  const milMonth=clampMoney(Math.round(Math.min(Math.max(econ.avgWageMonthly*4,fiscalRevMonth*0.32),(tc.forces.army+tc.forces.militia*0.35+tc.forces.vehicles*4)*econ.avgWageMonthly*(1.2+era*0.25)*(warActive?1.4:0.85))))
  const pubMonth=clampMoney(Math.round(pop*econ.avgWageMonthly*(0.052+era*0.005)*austerity+(tc.gov.prison.inmates+tc.gov.prison.lifeInmates)*econ.avgWageMonthly*0.45))
  const debtServiceMonth=Math.round(econ.govDebt*monthlyRate)
  // Real actual project cash spend this month (NOT a fake queue.length*wage estimate!).
  const actualProjMonth=econ.monthProjectSpend??0
  const fiscalExpMonth=clampMoney(milMonth+pubMonth+debtServiceMonth)
  const monthlyBal=fiscalRevMonth-fiscalExpMonth
  if(monthlyBal>=0){
    econ.treasury=clampMoney(econ.treasury+monthlyBal)
    const debtPay=Math.min(econ.govDebt,Math.round(monthlyBal*0.35))
    if(debtPay>0&&econ.treasury>=debtPay){
      econ.treasury-=debtPay;econ.govDebt-=debtPay
      pushJournal(econ,[civ.day,'repay','政府债务','财政国库',debtPay,'财政盈余偿还政府债券'])
    }
  }else{
    const deficit=-monthlyBal
    if(econ.treasury>=deficit){
      econ.treasury-=deficit
    }else{
      const borrow=deficit-econ.treasury
      econ.treasury=0
      econ.govDebt=clampMoney(econ.govDebt+borrow)
      if(cur.centralBank){
        const monetize=Math.round(borrow*0.2)
        econ.monetaryBase=clampMoney(econ.monetaryBase+monetize)
        pushJournal(econ,[civ.day,'issue','国债持有资产','基础货币',monetize,'央行购债调节财政流动性'])
      }
      pushJournal(econ,[civ.day,'fiscal','财政赤字支出','政府债务',borrow,'发行政府公债弥补财政赤字'])
    }
  }
  econ.fiscalRevenue=clampMoney(fiscalRevMonth*12)
  econ.fiscalExpense=clampMoney((fiscalExpMonth+actualProjMonth)*12)
  econ.militaryBudget=clampMoney(milMonth*12)
  econ.publicServiceCost=clampMoney(pubMonth*12)

  // 7. GDP (C + I + G + REAL Delivered Net Exports ONLY!), Per-Capita GDP, Household wealth tiers (with real dividends!) & Gini!
  // E10: Strictly uses actual delivered trade value (monthExports - monthImports), NEVER counts unrelated or broken railways!
  const netExportsMonth=(econ.monthExports??0)-(econ.monthImports??0)
  const gdpMonth=Math.max(0,totalConsumptionMonth+totalInvMonth+pubMonth+milMonth+actualProjMonth+netExportsMonth)
  econ.gdpAnnual=clampMoney(Math.round(econ.gdpAnnual*0.65+gdpMonth*12*0.35))
  econ.gdpPerCapita=clampMoney(Math.round(econ.gdpAnnual/Math.max(1,pop)))

  const [lowA,midA,highA]=econ.householdTiers
  const saveLow=Math.round(econ.avgWageMonthly*0.08*(1-econ.unemploymentBps/10000))
  const saveMid=Math.round(econ.avgWageMonthly*0.26*(1-econ.unemploymentBps/10000))
  const saveHigh=Math.round(econ.avgWageMonthly*0.95*(1-econ.unemploymentBps/10000))
  // Credit real dividend income directly to shareholder household tiers (75% to top 10% tier, 25% to mid 40% tier).
  const midPop=Math.max(1,Math.round(pop*0.4)),highPop=Math.max(1,Math.round(pop*0.1))
  const divPerMid=totalDivToHouseholds>0?Math.round((totalDivToHouseholds*0.25)/midPop):0
  const divPerHigh=totalDivToHouseholds>0?Math.round((totalDivToHouseholds*0.75)/highPop):0
  const nextLow=clampMoney(Math.max(500,Math.round(lowA*0.985+saveLow)))
  const nextMid=clampMoney(Math.max(nextLow+1000,Math.round(midA*0.99+saveMid)+divPerMid))
  const nextHigh=clampMoney(Math.max(nextMid+5000,Math.round(highA*0.992+saveHigh)+divPerHigh))
  econ.householdTiers=[nextLow,nextMid,nextHigh]
  const totalW=0.5*nextLow+0.4*nextMid+0.1*nextHigh
  const lorenzArea=totalW>0?(0.5*(0.5*nextLow)+0.4*(0.5*nextLow+0.2*nextMid)+0.1*(0.5*nextLow+0.4*nextMid+0.05*nextHigh))/totalW:0.35
  econ.giniBps=clampInt(Math.round((1-2*lorenzArea)*10000),1600,7800)

  const totalFirmCash=econ.firms.reduce((n,f)=>n+f.cash,0)
  const hhDeposits=clampMoney(Math.round(pop*(0.5*nextLow+0.4*nextMid+0.1*nextHigh)*0.35))
  econ.bankDeposits=clampMoney(totalFirmCash+hhDeposits)
  econ.monthExports=0;econ.monthImports=0;econ.monthProjectSpend=0
  syncTownEconAggregates(econ)
}

export interface ResidentRealEcon {
  id:number
  name:string
  role:string
  status:string
  hoursWorked:number
  monthlyWage:number
  personalAssets:number
  monthlyExpense:number
}

// Map visible micro-residents to realistic RMB-scale monthly wages & personal assets reconciled with actual employment,
// contracted wage (w[7]), retirement, sick leave, and tracked paidHours (zero double counting!).
export function sampleResidentEconomics(s:Society,civ:CivState,i:number,limit=6):ResidentRealEcon[]{
  const tc=civ.towns[i],econ=tc?.econ,b=s.civic
  if(!econ||!s.registry||!b)return []
  // Personal micro-coin purchasing power anchored to real town average monthly wage (~18 micro coins/month = 4.5 coins/week),
  // distinct from macro urban infrastructure yuanPerMicroCoin(era) so individual wages/assets never inflate by 20x-80x.
  const personalCoinYuan=Math.max(10,econ.avgWageMonthly/18)
  const out:ResidentRealEcon[]=[]
  for(const [slot,row] of s.registry.rows.entries()){
    if(row[3]!==i||row[5]<0)continue
    const key=row[0],prof=profile(s,slot)
    if(prof.age<18)continue
    const w=b.workers[key]
    const skill=w?.[1]??1,edu=w?.[2]??1,sec=w?.[0]??-1,contractWeekly=w?.[7]??0
    const retired=prof.age>=65
    const sick=row[5]>s.day
    const empCo=sec>=0?b.regions[i]?.companies[sec]:undefined
    const employerClosed=sec>=0&&(!!empCo?.closed||!!econ.firms[sec]?.bankrupt)
    const employed=!retired&&sec>=0&&!employerClosed&&(!empCo||empCo.staff>0)
    const hoursWorked=b.paidHours?.[key]??0
    const secMult=sec===4?1.45:sec===1?1.15:sec===3?1.1:sec===5?1.08:sec===2?1.0:sec===0?0.82:0.35
    const modelWage=Math.round(econ.avgWageMonthly*secMult*(0.72+skill*0.06+edu*0.08))
    const contractedYuan=contractWeekly>0?Math.round((contractWeekly/4.5)*econ.avgWageMonthly*secMult):modelWage
    const baseWage=contractWeekly>0?Math.round(contractedYuan*0.6+modelWage*0.4):modelWage
    const wage=!employed?0:clampMoney(Math.round(baseWage*(sick?0.5:1)))
    const status=retired?'退休':sick?'休病假':employerClosed?'停业待岗':employed?'在岗':'待业'
    const tierBase=edu>=4||skill>=7?econ.householdTiers[2]*0.35:edu>=2||skill>=4?econ.householdTiers[1]:econ.householdTiers[0]
    const microCash=b.cash[person(key)]??0
    const personalAssets=clampMoney(Math.round(tierBase+microCash*personalCoinYuan))
    const monthlyExpense=clampMoney(Math.round(econ.householdConsumption*(0.7+edu*0.08)))
    out.push({id:key,name:prof.name,role:prof.role,status,hoursWorked,monthlyWage:wage,personalAssets,monthlyExpense})
    if(out.length>=limit)break
  }
  return out
}

export function validTownEconomy(e:unknown):boolean{
  if(!e||typeof e!=='object'||Array.isArray(e))return false
  const ec=e as TownEconomyState
  const okU=(v:unknown,hi=MAX_ECON_MONEY)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=hi
  const okS=(v:unknown,lo=-MAX_ECON_MONEY,hi=MAX_ECON_MONEY)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=lo&&v<=hi
  if(ec.version!==1||!okU(ec.currencyEra,6)||!okU(ec.macroPop,12_000_000)||!okU(ec.cpi,500000)||ec.cpi<2000)return false
  if(!okS(ec.inflationBps,-5000,20000)||!okU(ec.policyRateBps,3000)||!okU(ec.landPrice))return false
  if(!okU(ec.avgWageMonthly)||!okU(ec.householdConsumption)||!okU(ec.unemploymentBps,10000))return false
  if(!okU(ec.giniBps,9000)||ec.giniBps<1000)return false
  if(!okU(ec.gdpAnnual)||!okU(ec.gdpPerCapita)||!okU(ec.fiscalRevenue)||!okU(ec.fiscalExpense)||!okS(ec.fiscalDeficit))return false
  if(!okU(ec.treasury)||!okU(ec.govDebt)||!okU(ec.militaryBudget)||!okU(ec.publicServiceCost))return false
  if(!okU(ec.monetaryBase)||!okU(ec.bankDeposits)||!okU(ec.bankLoans)||!okU(ec.m2)||!okU(ec.writeOffs))return false
  if(!ec.prices||typeof ec.prices!=='object'||Array.isArray(ec.prices)||Object.keys(ec.prices).length>64)return false
  for(const [k,v] of Object.entries(ec.prices))if(!k||k.length>32||!okU(v,1_000_000_000)||v<1)return false
  if(!Array.isArray(ec.cpiHistory)||ec.cpiHistory.length===0||ec.cpiHistory.length>24||!ec.cpiHistory.every(v=>okU(v,500000)&&v>=2000))return false
  if(!Array.isArray(ec.firms)||ec.firms.length!==6)return false
  let sumDebt=0,sumFirmCash=0
  for(let idx=0;idx<6;idx++){
    const f=ec.firms[idx]
    if(!f||f.sector!==idx||!okU(f.cash)||!okU(f.inventoryVal)||!okU(f.fixedAssets)||!okU(f.debt)||!okS(f.equity))return false
    if(f.equity!==f.cash+f.inventoryVal+f.fixedAssets-f.debt)return false
    if(!okU(f.revenue)||!okU(f.cost)||!okS(f.profit)||typeof f.bankrupt!=='boolean')return false
    sumDebt+=f.debt;sumFirmCash+=f.cash
  }
  // E04: Full cross-account accounting identity checks!
  if(ec.bankLoans!==sumDebt)return false
  if(ec.fiscalDeficit!==ec.fiscalExpense-ec.fiscalRevenue)return false
  if(ec.bankDeposits<sumFirmCash)return false
  if(ec.m2!==ec.bankDeposits+Math.floor(ec.monetaryBase/4))return false
  if(ec.monthExports!==undefined&&!okU(ec.monthExports))return false
  if(ec.monthImports!==undefined&&!okU(ec.monthImports))return false
  if(ec.monthProjectSpend!==undefined&&!okU(ec.monthProjectSpend))return false
  if(!Array.isArray(ec.householdTiers)||ec.householdTiers.length!==3||!ec.householdTiers.every(v=>okU(v)))return false
  if(!Array.isArray(ec.ledger)||ec.ledger.length>24)return false
  const kinds=new Set(['issue','loan','repay','tax','fiscal','writeoff','project','wage'])
  for(const row of ec.ledger){
    if(!Array.isArray(row)||row.length!==6||!okS(row[0],-50000,10_000_000)||!kinds.has(row[1])||
      typeof row[2]!=='string'||!row[2]||row[2].length>48||typeof row[3]!=='string'||!row[3]||row[3].length>48||
      !okU(row[4])||row[4]<1||typeof row[5]!=='string'||row[5].length>128)return false
  }
  return true
}
