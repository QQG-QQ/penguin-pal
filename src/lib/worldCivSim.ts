import type {World} from './companionWorld'
import {changeResearch,computeTownDomains,eraReadiness,researchStatus} from './worldTechnology'
import {
  ensureWorldEconomy,recordEconBondIssue,recordEconProjectPayment,recordEconProjectRefund,
  stepTownEconomyMonth,yuanPerMicroCoin
} from './worldEconomy'
import {calendar} from './worldCalendar'
import {basinAt} from './worldBiosphere'
import {rules} from './worldClimate'
import {advanceField,fieldPace,patrolLeg,patrolPost,reverseUnit,shiftMs} from './worldField'
import {civilization,nearTown,type Network} from './worldCivilization'
import {arrivalTime,footPosition} from './worldJourney'
export {petPersonalVehicle} from './worldCivData'
import type {Society} from './worldSociety'
import type {AbyssState,MonsterMaterial,TechEra} from './worldAbyssData'
import {clades,materialNames,techEras} from './worldAbyssData'
import {cols,distance,elevation,noise,passable,regionOf,rows,terrain,wet,xOf,yOf} from './worldMap'
import {abandon,adjust,bank,contract,firm,office,petPay,provisions,record,stock,transfer,updateOutages} from './worldLedger'
import {canRelocateAdults,censusByAge,relocateAdults} from './worldPopulation'
import {bindSiteContext,boundSiteContext,service,conflictsWithSites,offsets,reservedSites,lotRemoved,lotHp,type SiteContext} from './worldTown'
import {campSite,expandSuburb,foundRefugeeSettlement} from './worldDevelopment'
import type {TectonicState} from './worldTectonics'
import {isCleanMitigationBuilding,isDirtyBuilding,minSpacingFor,nearTectonicGeothermal,scoreBuildingSite} from './worldZoning'
import {
  buildingEraOf,civGoods,energySpecMap,energySpecs,eraHousingDensity,eraTargetKind,
  gangKindNames,personalGearSpecs,personalVehicleSpecs,regimeNames,renovationCostForEra,zoneBuildSpecs,zoneNames,
  type AgroZone,type BattleKind,type BuildProject,type ButterflyChain,type ButterflyStep,type ChaosDomain,type ChaosState,
  type CivLog,type CivState,type CivStock,type DamageType,type DemoStage,
  type EnergyFacility,type EnergyKind,type FieldUnit,
  type GangKind,type GovernanceState,type LiveBattle,type OrgForces,type PenaltyKind,
  type PetCivState,type RailGauge,type TownAssetOps,type TownAssets,type TownCivState,type ZoneKind
} from './worldCivData'

const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v))
const rng=(seed:number,a:number,b:number)=>noise(seed+a*7919+b*104729,a*31+b*17)
export function relationKey(a:number,b:number){return a<b?`${a}-${b}`:`${b}-${a}`}
export function townRelation(civ:CivState,a:number,b:number){
  if(a===b)return {trust:100,pact:'alliance' as const}
  const rels=civ.relations??={}
  return rels[relationKey(a,b)]??={trust:55,pact:'none'}
}
function adjustTownRelation(civ:CivState,map:Network,a:number,b:number,delta:number){
  if(a===b||!civ.towns[a]||!civ.towns[b])return
  const rel=townRelation(civ,a,b),prev=rel.pact
  rel.trust=clamp(rel.trust+delta,0,100)
  rel.pact=rel.trust>=85?'alliance':rel.trust>=68?'trade':rel.trust<=28?'rivalry':'none'
  if(rel.pact!==prev&&rel.pact!=='none'){
    const label=rel.pact==='alliance'?'缔结攻守同盟':rel.pact==='trade'?'签署通商协定':'出现边境摩擦'
    addCivLog(civ,civ.day,`${map.towns[a].name}与${map.towns[b].name}${label}。`,'economy',map.towns[a].p)
  }
}
function townEnvGeo(map:Network,i:number){
  const t=map.towns[i],reg=regionOf(t.p)
  const desert=reg===7||reg===8||t.water<0.32
  const forest=reg===2||reg===3||t.resource>=0.48
  const wind=reg===9||reg===6||t.harbor||t.soils>=0.5
  return {cover:t.resource,vein:t.ore,desert,forest,wind,reg}
}

const gangPrefix=['黑岩','断桥','赤铁','暗潮','灰港','夜鸦','铁棘','残月','沙狼','雾巷','冷锋','红砂']
const gangSuffix:Record<GangKind,string[]>={
  bandit:['匪帮','马帮','劫掠团','山寨'],
  street:['黑帮','社团','堂口','暗帮'],
  smuggler:['走私会','辛迪加','暗市帮','密运团']
}

function naturalGangName(seed:number,id:number,kind:GangKind){
  const a=gangPrefix[Math.abs(seed+id*7)%gangPrefix.length]
  const pool=gangSuffix[kind]
  const b=pool[Math.abs(seed*3+id*11)%pool.length]
  return a+b
}

function emptyPenalties():Record<PenaltyKind,number>{
  return {warn:0,fine:0,disbar:0,labor:0,prison:0,life:0,exile:0,death:0}
}

function addCivLog(c:CivState,day:number,text:string,kind:CivLog['kind'],p?:number){
  c.logs.push({day,text,kind,...(p!==undefined?{p}:{})})
  if(c.logs.length>180)c.logs.shift()
}

function addStock(st:CivStock,good:string,delta:number){
  if(!delta)return
  const next=Math.max(0,Math.min(999999,Math.round((st[good]??0)+delta)))
  if(next>0)st[good]=next
  else delete st[good]
}

function takeStock(st:CivStock,cost:Partial<Record<string,number>>):boolean{
  for(const [k,v] of Object.entries(cost)){
    if(!v||v<=0)continue
    if((st[k]??0)<v)return false
  }
  for(const [k,v] of Object.entries(cost)){
    if(v&&v>0)addStock(st,k,-v)
  }
  return true
}

function findOutskirtsTile(
  map:Network,salt:number,townIdx:number,used:Set<number>,kind:string,
  minR=8,maxR=26,tectonics?:TectonicState
):number{
  const center=map.towns[townIdx].p,cx=xOf(center),cy=yOf(center),seed=map.seed
  const spacing=Math.max(4,minSpacingFor(kind))
  const fits=(p:number)=>!map.layout.land.has(p)&&!map.layout.districts.some(plan=>plan.arable.has(p))&&!conflictsWithSites(p,used,spacing)&&
    offsets.every(d=>!map.layout.land.has(p+d)&&!map.layout.districts.some(plan=>plan.arable.has(p+d))&&!wet(terrain(seed,p+d)))
  const search=(strict:boolean)=>{
    let bestP:number|undefined,bestScore=-Infinity
    for(let r=minR;r<=maxR;r+=3){
      for(let k=0;k<18;k++){
        const ang=(k*Math.PI*2)/18+(salt%11)*0.17
        const x=clamp(Math.round(cx+Math.cos(ang)*r),4,cols-5)
        const y=clamp(Math.round(cy+Math.sin(ang)*r),5,rows-5)
        const p=y*cols+x
        if(!fits(p))continue
        const tr=terrain(seed,p)
        if(wet(tr)||!passable(tr,[]))continue
        const sc=scoreBuildingSite(map,seed,townIdx,p,kind,tectonics,strict)
        if(sc>bestScore){bestScore=sc;bestP=p}
      }
      if(bestP!==undefined&&bestScore>=40)break
    }
    return bestP
  }
  const found=search(true)??search(false)
  if(found!==undefined){used.add(found);return found}
  // Safe dry passable fallback: never drop facilities/prisons into water or onto town lots.
  for(let r=minR;r<=maxR+14;r+=2){
    for(let k=0;k<16;k++){
      const ang=(k*Math.PI*2)/16
      const x=clamp(Math.round(cx+Math.cos(ang)*r),4,cols-5)
      const y=clamp(Math.round(cy+Math.sin(ang)*r),5,rows-5)
      const p=y*cols+x
      if(!fits(p))continue
      const tr=terrain(seed,p)
      if(!wet(tr)&&passable(tr,[])){used.add(p);return p}
    }
  }
  // Never use the town centre as a fallback on a crowded coast.
  for(let r=maxR+1;r<=(kind==='红砖监狱'?Math.max(cols,rows):maxR+36);r++){
    for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
      if(Math.max(Math.abs(dx),Math.abs(dy))!==r)continue
      const x=cx+dx,y=cy+dy
      if(x<4||y<5||x>=cols-4||y>=rows-4)continue
      const p=y*cols+x,tr=terrain(seed,p)
      if(!wet(tr)&&passable(tr,[])&&fits(p)){used.add(p);return p}
    }
  }
  return -1
}

function townEra(abyss:AbyssState|undefined,i:number):TechEra{
  return (abyss?.towns[i]?.techEra??0) as TechEra
}

function damageTypeForEra(era:TechEra):DamageType{
  if(era<=1)return 'melee'
  if(era===2)return 'ballistic'
  if(era===3)return 'explosive'
  if(era===4)return 'ballistic'
  return 'energy'
}

function initialStock(map:Network,i:number):CivStock{
  const t=map.towns[i],{cover,vein}=townEnvGeo(map,i)
  const st:CivStock={
    薪柴:36,木炭:12,石材:24,黏土砂石:20,铁矿:Math.round(10+vein*24),铜矿:Math.round(6+vein*14),
    原木:Math.round(24+cover*30),粮食:70,果蔬:28,饲料:24,纤维:16,草药:10,种子:24,水:50,
    肉类:14,蛋奶:12,原皮羊毛:10,有机肥:12,耐储食品:18,基础工具:12,钢材:8,砖瓦水泥:8,冷兵器甲胄:8
  }
  if(t.harbor)st.鲜鱼=26
  return st
}

function makeDemo(people:number,era:TechEra,cap:number):TownCivState['demo']{
  const total=people
  const young=Math.round(total*0.26),elder=Math.round(total*0.14),adult=Math.max(0,total-young-elder)
  return {
    total,young,adult,elder,births:0,deaths:0,
    stage:(era<=1?1:era<=3?2:era===4?3:4) as DemoStage,
    capacity:Math.max(cap,total+20),
    birthRate:34,deathRate:28,lifeExp:46+era*10,babyBoom:0
  }
}

function makeForces(people:number):OrgForces{
  const base=Math.max(2,Math.round(Math.sqrt(people)*1.4))
  return {
    militia:base,army:Math.max(1,Math.floor(base*0.6)),adventurer:Math.max(1,Math.floor(base*0.4)),
    coalition:0,vigilante:0,vehicles:0,morale:72,training:42,ammoSupply:80,rationSupply:85,fuelSupply:80
  }
}

function makeGov(prisonP:number,era:TechEra,harbor:boolean):GovernanceState{
  return {
    regime:harbor?'merchant_guild':'rule_of_law',
    order:76,approval:72,corruption:8,taxRate:12,
    gunControl:era>=1,deathPenalty:era<=3,rationing:false,
    police:4,drones:era>=4?2:0,crimeRate:6,
    penalties:emptyPenalties(),
    prison:{p:prisonP,era,hp:100,inmates:0,lifeInmates:0,laborInmates:0,security:72,powerLost:false}
  }
}

function defaultPetCiv():PetCivState{
  const g=personalGearSpecs[0]
  return {knownEra:0,gearEra:0,weapon:g.weapon,armor:g.armor,vehicleFuel:100,battlesSeen:0,bounties:0,wanted:0}
}

function wrapChaos(v:number):number{
  let u=v-Math.floor(v)
  if(u<0.04)u=0.04+(0.04-u)
  if(u>0.96)u=0.96-(u-0.96)
  return Math.round(clamp(u,0.04,0.96)*1e6)/1e6
}

function makeChaos(seed:number,day:number):ChaosState{
  return {
    x:wrapChaos(0.17+rng(seed,37,1)*0.66),
    y:wrapChaos(0.19+rng(seed,73,2)*0.64),
    tension:14,
    lastDay:day,
    chains:[],
    history:[]
  }
}

export function createCiv(map:Network,s:Society,abyss?:AbyssState):CivState{
  const used=reservedSites(s)
  let nextId=1
  const towns:TownCivState[]=[]
  const facilities:EnergyFacility[]=[]
  const zones:AgroZone[]=[]

  for(let i=0;i<s.counts.length;i++){
    const t=map.towns[i],era=townEra(abyss,i)
    const {cover}=townEnvGeo(map,i)
    const prisonP=findOutskirtsTile(map,map.seed+i*13,i,used,'红砖监狱',13,28)
    const cap=Math.max(t.capacity,24)*Math.max(1,Math.round(eraHousingDensity[era]/6))
    towns.push({
      town:i,demo:makeDemo(s.counts[i].people,era,cap),
      stock:initialStock(map,i),forces:makeForces(s.counts[i].people),
      gov:makeGov(prisonP,era,t.harbor),env:{air:8,water:6,soil:5,aqi:7},renovationDue:0,
      powerGen:0,powerDemand:0,powerDeficit:0,foodOutput:0,livestockOutput:0,deepBreaches:0,citizenArmedPct:era===0?35:12
    })
    const initEnergy:EnergyKind=cover>0.38?'woodyard':t.water>0.45?'waterwheel':'windmill'
    const ep=findOutskirtsTile(map,map.seed+i*29+3,i,used,initEnergy,8,24)
    if(ep>=0)facilities.push({id:nextId++,town:i,kind:initEnergy,p:ep,era:0,hp:100,active:true})
    const fp=findOutskirtsTile(map,map.seed+i*41+5,i,used,'farm_belt',9,24)
    if(fp>=0)zones.push({id:nextId++,town:i,kind:'farm_belt',p:fp,era,scale:2,hp:100})
    const pp=findOutskirtsTile(map,map.seed+i*53+7,i,used,'pasture',10,26)
    if(pp>=0)zones.push({id:nextId++,town:i,kind:'pasture',p:pp,era,scale:1,hp:100,livestock:16})
  }

  const totalMacroPop=towns.reduce((n,t)=>n+t.demo.total,0)
  return {
    version:1,day:s.day,nextId,towns,facilities,energyLinks:[],zones,
    gangs:[],units:[],battles:[],groupAdapt:{},pet:defaultPetCiv(),logs:[],exiles:0,totalMacroPop,
    chaos:makeChaos(map.seed,s.day)
  }
}

export function ensureCiv(w:Pick<World,'seed'|'society'|'abyss'|'civ'>&Partial<SiteContext>):CivState{
  if(!w.civ){
    w.civ=createCiv(civilization(w.seed),w.society,w.abyss)
  }
  const c=w.civ
  if(c.towns.length<w.society.counts.length){
    const fresh=createCiv(civilization(w.seed),w.society,w.abyss)
    for(let i=c.towns.length;i<fresh.towns.length;i++)c.towns.push(fresh.towns[i])
  }
  if(!c.chaos)c.chaos=makeChaos(w.seed,c.day)
  c.totalMacroPop=c.towns.reduce((n,t)=>n+t.demo.total,0)
  ensureWorldEconomy(civilization(w.seed),w.society,w.abyss,c)
  bindSiteContext(w.society,{...w,civ:c})
  return c
}

export function effectiveTownPopulation(w:Pick<World,'society'|'civ'>,town:number){
  return Math.max(w.society.counts[town]?.people??0,w.civ?.towns[town]?.demo.total??0)
}

export function totalWorldPopulation(w:Pick<World,'society'|'civ'>){
  let sum=0
  for(let i=0;i<w.society.counts.length;i++)sum+=effectiveTownPopulation(w,i)+(w.civ?.towns[i]?.demo.displaced??0)
  for(const st of w.society.civic?.settlements??[])if(!st.fallen&&!st.empty)sum+=st.people??st.homes*4
  for(const u of w.civ?.units??[])sum+=u.settlers??0
  return sum
}

function petOnLand(w:Pick<World,'seed'|'home'>&Partial<Pick<World,'job'|'time'>>,at=w.time){
  const job=w.job
  if(!job)return w.home
  if(job.ride||at===undefined||at<job.start||job.survey&&job.march&&at>=job.march.arrival)return
  return job.route[footPosition({seed:w.seed,job,time:at}).i]
}

// True housing capacity computed strictly from ACTUAL built residential buildings' individual eras (no fake urbanBoost).
function townHousingCapacity(map:Network,s:Society,i:number,_era:TechEra):number{
  const plan=map.layout.districts[i],city=s.counts[i].city
  let cap=0
  if(city){
    for(let k=0;k<city.levels.length;k++){
      if(lotRemoved(city,k)||lotHp(city,k)===0)continue
      const kind=city.kinds?.[String(k)]??plan.parcels[k]?.kind??''
      if(/民居|茅草屋|联排楼|公寓|高层|塔楼|穹顶社区/.test(kind)){
        const bEra=buildingEraOf(kind)
        cap+=city.levels[k]*eraHousingDensity[bEra]
      }
    }
    for(const ex of city.extra??[]){
      if((ex.hp??100)>0&&/民居|茅草屋|联排楼|公寓|高层|塔楼|穹顶社区/.test(ex.kind)){
        const bEra=buildingEraOf(ex.kind)
        cap+=ex.level*eraHousingDensity[bEra]
      }
    }
  }
  return Math.max(map.towns[i].capacity,cap)
}

function stepDemographics(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,tc:TownCivState,i:number,monthly:boolean){
  const era=townEra(abyss,i),td=abyss?.towns[i],c=s.counts[i],r=s.civic?.regions[i],plan=map.layout.districts[i]
  const d=tc.demo
  d.capacity=townHousingCapacity(map,s,i,era)
  const hospPower=tc.grid!==undefined?tc.grid.hospitalPowered:(r?.upkeep?.power!==false)
  const clinics=service(plan,c,'诊所')
  const hospitals=service(plan,c,'医院')
  const care=clinics+(hospPower?2*hospitals:Math.min(1,hospitals))
  const facultyEdu=r?.industry?.faculty?.education??0
  const edu=Math.min(100,(service(plan,c,'学校')+service(plan,c,'图书馆')+service(plan,c,'科研站'))*12+Math.round(facultyEdu*0.5))
  // Registry residents already buy food in retail(). Charge only unrepresented
  // residents and satellite settlements here, in the same ten-person ration units.
  const satellites=s.civic?.settlements.reduce((n,v)=>n+(v.town===i&&!v.empty&&!v.fallen?(v.people??v.homes*4):0),0)??0
  const extra=Math.max(0,d.total-c.people)+satellites
  // Supply the local retail ledger from the regional food and water warehouse only
  // when an equivalent lot can actually be received.
  if(r){
    for(const [source,target] of [['鲜鱼','鱼'],['果蔬','果蔬'],['耐储食品','粮食']] as const){
      const n=Math.min(tc.stock[source]??0,Math.max(0,Math.ceil(c.people/8)-stock(s,i,target)))
      if(n&&adjust(s,i,{[target]:n}))addStock(tc.stock,source,-n)
    }
    const needWater=Math.min(tc.stock.水??0,Math.max(0,12-stock(s,i,'水')))
    if(needWater&&adjust(s,i,{水:needWater}))addStock(tc.stock,'水',-needWater)
    const servings=Math.floor((c.people+(civ.day+i)%20)/20)
    const meat=Math.min(servings,tc.stock.肉类??0)
    addStock(tc.stock,'肉类',-meat)
    addStock(tc.stock,'蛋奶',-Math.min(servings-meat,tc.stock.蛋奶??0))
    if(civ.day%7===i%7){
      addStock(tc.stock,'布匹成衣',-Math.ceil(c.people/40))
      addStock(tc.stock,'皮革制品',-Math.ceil(c.people/60))
      addStock(tc.stock,'基础工具',-Math.ceil(c.people/80))
    }
  }
  const meals=Math.floor((extra+(civ.day+i)%10)/10)
  let unmet=meals
  for(const good of ['鲜鱼','肉类','蛋奶','果蔬','粮食','耐储食品']){
    const used=Math.min(unmet,tc.stock[good]??0)
    if(used)addStock(tc.stock,good,-used)
    unmet-=used
    if(!unmet)break
  }
  const shortage=unmet/Math.max(1,meals)
  if(extra){
    addStock(tc.stock,'水',-Math.ceil(extra/25))
    if(civ.day%7===i%7)addStock(tc.stock,'布匹成衣',-Math.ceil(extra/100))
  }
  // E08: Physically couple unrepresented macro urban population (macroPop - demo.total) to scaled grain & water demand!
  const macroUrban=Math.max(0,(tc.econ?.macroPop??d.total)-d.total)
  if(macroUrban>=400){
    const urbanGrain=Math.min(Math.floor((tc.stock.粮食??0)*0.15),Math.floor(macroUrban/400))
    if(urbanGrain>0)addStock(tc.stock,'粮食',-urbanGrain)
    const urbanWater=Math.min(Math.floor((tc.stock.水??0)*0.15),Math.floor(macroUrban/500))
    if(urbanWater>0)addStock(tc.stock,'水',-urbanWater)
  }
  const foodAvail=(tc.stock.粮食??0)+(tc.stock.肉类??0)*1.5+(tc.stock.蛋奶??0)+(tc.stock.耐储食品??0)*2+c.stores*2
  const foodRatio=clamp(foodAvail/Math.max(30,Math.sqrt(d.total)*8,meals*3),0.15,2.2)*(1-shortage)
  const pressure=(r?.food?.pressure??0)+(tc.powerDeficit>20?12:0)
  const warShock=td?.underSiege?1.8:td?.fallen?4:1

  const stage:DemoStage=era<=1?1:(era===2||(era===3&&edu<58))?2:era<=4?3:4
  d.stage=stage
  const baseBirth=stage===1?38:stage===2?34:stage===3?14:10
  const baseDeath=stage===1?32:stage===2?11:stage===3?8:6
  const boom=d.babyBoom>0?12:0
  const crowd=clamp(1.25-d.total/Math.max(1,d.capacity*1.15),0.1,1.2)
  const birthPermille=clamp(Math.round((baseBirth+boom)*crowd*clamp(foodRatio,0.25,1.25)-(td?.underSiege?10:0)),2,65)
  const famineDeath=Math.round(shortage*80+Math.max(0,pressure-20)*0.6)
  const patients=s.registry?.rows.filter(row=>row[3]===i&&row[5]>s.day)??[]
  if(care)for(const row of patients.slice(0,care*2)){
    const modern=takeStock(tc.stock,{现代医药:1})
    const herbal=!modern&&takeStock(tc.stock,{草药:1})
    if(!modern&&!herbal)break
    const nextUntil=row[5]-(modern?2:1)
    row[5]=nextUntil<=s.day?0:nextUntil
  }
  const medQty=Math.ceil(extra/500)
  const treatedModern=extra>0&&takeStock(tc.stock,{现代医药:medQty})
  const treatedHerb=extra>0&&!treatedModern&&takeStock(tc.stock,{草药:medQty})
  const medSave=Math.min(18,care*2.4+(treatedModern?5:treatedHerb?3:0))
  const pollRisk=tc.env&&tc.env.aqi>=55?Math.round((tc.env.aqi-50)*0.22):0
  const deathPermille=clamp(Math.round((baseDeath-medSave*0.6+famineDeath+pollRisk+(c.event==='洪水'?8:0))*warShock),3,140)

  d.birthRate=birthPermille
  d.deathRate=deathPermille
  const cleanBonus=tc.env&&tc.env.aqi<=25?4:0
  const livingBonus=Math.round((edu*0.18)+(care*3.2)+cleanBonus+((tc.stock.耐储食品??0)>0?3:0))
  d.lifeExp=clamp(Math.round(46+livingBonus-(famineDeath>10?10:0)-(tc.env&&tc.env.aqi>=55?Math.round((tc.env.aqi-50)/5):0)-(hospPower?0:4)),32,124)

  if(d.babyBoom>0&&monthly)d.babyBoom--
  if(td?.raidsRepelled&&td.raidsRepelled>0&&!td.underSiege&&d.babyBoom===0&&monthly&&rng(map.seed,i,civ.day)<0.08){
    d.babyBoom=6
  }

  // Annual rates, sampled once per day. Individual births are counted separately.
  const represented=s.registry?Math.max(0,d.total-c.people):d.total
  let births=Math.min(Math.max(0,d.capacity-d.total),Math.floor(represented*birthPermille/365000+rng(map.seed+7,i,civ.day)))
  // Monthly natural urban demographic expansion toward built housing capacity when food, peace, and carrying room allow.
  // Counted strictly in d.births so d.total === init + births - deaths - settlers and age cohorts always conserve!
  if(monthly&&c.people>0&&d.capacity>d.total+20&&foodRatio>=0.85&&shortage===0&&!td?.underSiege&&!td?.fallen){
    const room=d.capacity-d.total
    const foodCap=Math.max(4,Math.floor(((tc.stock.粮食??0)+(tc.stock.耐储食品??0)*2+tc.foodOutput)*0.6))
    const basePop=Math.max(d.total,c.people*2)
    const pullRate=birthPermille/10000+(d.total<d.capacity*0.7?0.025+era*0.008:0.005)
    const housingPull=Math.round(Math.sqrt(room)*(0.22+era*0.06))
    const urbanGrowth=Math.min(room,foodCap,Math.max(8,Math.round(basePop*0.12)+housingPull),Math.max(2,Math.round(basePop*pullRate)+housingPull))
    births=Math.min(room,births+urbanGrowth)
  }
  let deaths=Math.floor(represented*deathPermille/365000+rng(map.seed+19,i,civ.day))
  if(td?.fallen)deaths+=Math.max(1,Math.floor(d.total*0.015))
  deaths=Math.min(deaths,Math.max(0,d.total+births-c.people))
  const nextTotal=Math.max(c.people,Math.min(950000,d.total+births-deaths))
  d.births+=births
  d.deaths+=deaths
  d.total=nextTotal
  // Keep registered age cohorts exact and age only the unrepresented macro surplus.
  const real=s.registry?censusByAge(s)[i]:undefined
  const macro=real?Math.max(0,d.total-c.people):d.total
  if(!real||macro>0){
    const prevYoung=real?Math.max(0,d.young-real.young):d.young
    const prevElder=real?Math.max(0,d.elder-real.old):d.elder
    const prevAdult=Math.max(0,macro-prevYoung-prevElder)
    const aged=Math.min(prevYoung,Math.floor(prevYoung/(18*365)+rng(map.seed+39,i,civ.day)))
    const retired=Math.min(prevAdult,Math.floor(prevAdult/(47*365)+rng(map.seed+40,i,civ.day)))
    const mYoung=Math.min(macro,Math.max(0,prevYoung+births-aged))
    const mElder=Math.min(macro-mYoung,Math.max(0,prevElder+retired-deaths))
    d.young=(real?.young??0)+mYoung
    d.elder=(real?.old??0)+mElder
    d.adult=Math.max(0,d.total-d.young-d.elder)
  }else{
    d.young=real.young
    d.elder=real.old
    d.adult=Math.max(0,d.total-d.young-d.elder)
  }

  const targetFarms=clamp(Math.ceil(Math.sqrt(d.total)*1.4),c.people?2:0,512)
  if(c.farms<targetFarms&&c.people&&takeStock(tc.stock,{基础工具:1}))c.farms+=Math.min(2,targetFarms-c.farms)
}

function terrainSupports(map:Network,_seed:number,i:number,tType:string):boolean{
  const t=map.towns[i],g=townEnvGeo(map,i)
  if(tType==='any')return true
  if(tType==='forest')return g.forest||g.cover>=0.28
  if(tType==='river')return t.water>=0.42
  if(tType==='wind')return g.wind
  if(tType==='ore')return g.vein>=0.32
  if(tType==='desert')return g.desert
  if(tType==='coast')return t.harbor||g.reg>=10
  if(tType==='volcanic')return g.reg===5||g.vein>=0.58
  return true
}

function stepTownPollution(
  map:Network,s:Society,civ:CivState,tc:TownCivState,i:number,
  season:number,monthly:boolean,ashDays:number,pollutionAdd:number,activeParks=0
){
  const t=map.towns[i],c=s.counts[i],r=s.civic?.regions[i],plan=map.layout.districts[i]
  const basin=basinAt(s,t.p)
  const env=tc.env??={air:Math.min(100,r?.pollution??6),water:6,soil:5,aqi:Math.min(100,r?.pollution??6)}

  // Sources: dirty energy, nuclear damage leakage, dirty suburb industry (amplified if poorly zoned near town square),
  // unhandled waste, sewage overflow, volcanic ash, and active explosives battles.
  let airIn=pollutionAdd*0.55+(ashDays>0?6:0)+(season===3?1:0)
  let waterIn=pollutionAdd*0.25+((r?.upkeep?.sewage??0)>60?Math.ceil(((r!.upkeep!.sewage)-55)/10):0)
  let soilIn=pollutionAdd*0.28+((r?.stock.废料??0)>60?Math.ceil(((r!.stock.废料??0)-50)/40):0)

  for(const fac of civ.facilities){
    if(fac.town!==i)continue
    if(fac.kind==='nuclear_plant'&&fac.hp<50){airIn+=5;waterIn+=5;soilIn+=6}
    if(fac.active&&isDirtyBuilding(fac.kind)&&distance(fac.p,plan.square)<11){
      airIn+=2;soilIn+=1
    }
  }
  const hasCrew=tc.demo.adult>0&&(!r||(!r.companies[1].closed&&r.companies[1].staff>0))
  for(const ex of c.city?.extra??[]){
    if((ex.hp??100)<=0||!hasCrew)continue
    if(isDirtyBuilding(ex.kind)){
      const nearCore=distance(ex.p,plan.square)<11?1.5:1
      airIn+=1.2*nearCore;soilIn+=1*nearCore;waterIn+=0.6*nearCore
    }
  }
  // Only count processing_park emissions when parks actually operated this day.
  if(activeParks>0){
    airIn+=1.2*activeParks;waterIn+=1.4*activeParks;soilIn+=1*activeParks
  }
  for(const b of civ.battles){
    if(b.status==='active'&&b.town===i&&(b.damageType==='explosive'||b.damageType==='energy')){airIn+=2.5;soilIn+=2}
  }

  // Natural & built sinks: realistic persistence (soil lingers long), active treatment requires REAL grid power & workers.
  const trees=basin?basin.plants[0]+basin.plants[1]*0.5:30
  const hasRealPower=(tc.stock.电力??0)>=2&&!r?.upkeep?.blackout&&(tc.powerDemand===0||tc.powerDeficit<tc.powerDemand)
  const hasGridPower=r?.upkeep?.power!==false&&(hasRealPower||tc.powerGen>0)
  const envBureau=hasCrew&&hasGridPower?service(plan,c,'环境监管局'):0
  const recycle=hasCrew&&hasGridPower?service(plan,c,'回收站'):0
  const drain=hasCrew&&hasGridPower?service(plan,c,'排水站'):0
  const parks=service(plan,c,'公园')
  const cleanSuburbs=(c.city?.extra??[]).filter(e=>(e.hp??100)>0&&isCleanMitigationBuilding(e.kind)).length
  const rainWash=c.event==='洪水'||season===1?1.2:0
  // Vehicle exhaust strictly from ACTIVE staffed/fueled vehicles (never broken or parked equipment!).
  const actTrucks=tc.assetOps?tc.assetOps.activeTrucks:(tc.assets?.trucks??0)
  const actTractors=tc.assetOps?tc.assetOps.activeTractors:(tc.assets?.tractors??0)
  const actMilVeh=tc.forces.fuelSupply>0?tc.forces.vehicles:0
  const vehExhaust=Math.min(4,actTrucks*0.35+actTractors*0.35+actMilVeh*0.25)
  const herdRunoff=civ.zones.filter(z=>z.town===i&&z.kind==='pasture'&&z.hp>0).reduce((n,z)=>n+Math.floor((z.livestock??0)/45),0)
  airIn+=vehExhaust
  waterIn+=Math.min(5,herdRunoff*0.6)
  soilIn+=Math.min(4,herdRunoff*0.4)

  const airSink=0.8+trees*0.022+(r?.green??20)*0.01+parks*0.6+envBureau*1.6+recycle*0.7+cleanSuburbs*0.4+rainWash
  const waterSink=0.7+t.water*1.4+drain*1.9+envBureau*1.6+cleanSuburbs*0.4-(rainWash&&!drain?0.8:0)
  const soilSink=0.35+trees*0.012+recycle*1.5+envBureau*1.4+cleanSuburbs*0.45

  env.air=clamp(Math.round(env.air*0.97+airIn-airSink),0,100)
  env.water=clamp(Math.round(env.water*0.975+waterIn-waterSink),0,100)
  env.soil=clamp(Math.round(env.soil*0.992+soilIn-soilSink),0,100)

  // Municipal environmental remediation when pollution rises: strictly requires real cash, water, grid power & labor.
  if(monthly&&s.civic&&r&&hasCrew&&hasRealPower&&(env.air>=55||env.water>=55||env.soil>=55)){
    const cost=14
    if(s.civic.cash[office(i)]<cost+6&&tc.gov.taxRate<28)tc.gov.taxRate=Math.min(28,tc.gov.taxRate+2)
    if(s.civic.cash[office(i)]>=cost+6&&takeStock(tc.stock,{水:4,电力:2})){
      if(transfer(s.civic,office(i),firm(i,1),cost,'治污')){
        env.air=Math.max(0,env.air-9);env.water=Math.max(0,env.water-9);env.soil=Math.max(0,env.soil-6)
        addCivLog(civ,civ.day,`${t.name}投入人力水电开展市政治污，削减了空气与水土污染。`,'economy',t.p)
      }else{
        addStock(tc.stock,'水',4);addStock(tc.stock,'电力',2)
      }
    }
  }

  env.aqi=clamp(Math.round(env.air*0.45+env.water*0.3+env.soil*0.25),0,100)
  if(r)r.pollution=clamp(Math.round(r.pollution*0.5+env.aqi*0.5),0,100)

  // Biosphere linkage: polluted water harms fish & humus; polluted air harms pollinators.
  if(basin&&monthly){
    if(env.water>=55&&basin.reserves[0]>4)basin.reserves[0]=Math.max(4,basin.reserves[0]-2)
    if(env.soil>=60&&basin.humus>8)basin.humus=Math.max(8,basin.humus-2)
    if(env.air>=60&&basin.bees>8)basin.bees=Math.max(8,basin.bees-3)
  }
}

function ensureAssets(tc:TownCivState):TownAssets{
  return tc.assets??={tractors:0,locomotives:0,trucks:0,machines:0,robots:0,spacecraft:0,orbitalCollectors:0}
}

function ensureAssetOps(tc:TownCivState):TownAssetOps{
  return tc.assetOps??={
    brokenTractors:0,brokenLocomotives:0,brokenTrucks:0,brokenMachines:0,brokenRobots:0,brokenSpacecraft:0,
    activeTractors:0,activeLocomotives:0,activeTrucks:0,activeMachines:0,activeRobots:0,activeSpacecraft:0,
    drivers:0,agroCrew:0,techCrew:0
  }
}

// 6-stage equipment lifecycle: dedicated crew quotas, operational wear, paid parts repair, and scrapping.
function stepEquipmentLifecycle(map:Network,s:Society,civ:CivState,tc:TownCivState,i:number,era:TechEra,monthly:boolean):TownAssetOps{
  const assets=ensureAssets(tc),ops=ensureAssetOps(tc),r=s.civic?.regions[i],st=tc.stock,t=map.towns[i]
  // Clamp broken counts to total owned counts.
  ops.brokenTractors=clamp(ops.brokenTractors,0,assets.tractors)
  ops.brokenLocomotives=clamp(ops.brokenLocomotives,0,assets.locomotives)
  ops.brokenTrucks=clamp(ops.brokenTrucks,0,assets.trucks)
  ops.brokenMachines=clamp(ops.brokenMachines,0,assets.machines)
  ops.brokenRobots=clamp(ops.brokenRobots,0,assets.robots)
  ops.brokenSpacecraft=clamp(ops.brokenSpacecraft,0,assets.spacecraft)

  // Dedicated personnel quotas (unmanned equipment stays parked idle in depot!).
  const drivers=r&&!r.companies[5].closed?r.companies[5].staff:0
  const agroCrew=r&&!r.companies[0].closed?r.companies[0].staff:Math.floor(tc.demo.adult/25)
  const indCrew=r&&!r.companies[1].closed?r.companies[1].staff:Math.floor(tc.demo.adult/30)
  const facultyCrew=r?.industry?.faculty?.members.length??0
  const techCrew=indCrew+facultyCrew
  ops.drivers=drivers;ops.agroCrew=agroCrew;ops.techCrew=techCrew

  if(monthly&&tc.demo.adult>0){
    const specs:[keyof TownAssets,keyof TownAssetOps,TechEra,Partial<Record<string,number>>,number,string][]=[
      ['tractors','brokenTractors',3,{钢材:1,机械零件:1},6,'农机拖拉机'],
      ['locomotives','brokenLocomotives',3,{钢材:2,机械零件:1},10,'铁路机车'],
      ['trucks','brokenTrucks',3,{钢材:1,机械零件:1},8,'货运重卡'],
      ['machines','brokenMachines',3,{钢材:2,机械零件:1},8,'工业机床'],
      ['robots','brokenRobots',5,{特种合金:1,电子芯片:1},14,'工业机器人'],
      ['spacecraft','brokenSpacecraft',6,{特种合金:2,电子芯片:2},20,'航天器']
    ]
    const canRepair=indCrew>0&&(!r||!r.companies[1].closed)
    for(let idx=0;idx<specs.length;idx++){
      const [aKey,bKey,minEra,parts,cash,label]=specs[idx]
      const total=assets[aKey]
      if(total<=0)continue
      const healthy=total-ops[bKey]
      // Operational wear + accelerated failure under tech regression (era < minEra).
      const wearProb=era<minEra?0.45:0.14
      if(healthy>0&&rng(map.seed+701+idx*31,i,civ.day)<wearProb){
        ops[bKey]=Math.min(total,ops[bKey]+1)
      }
      // Mechanics repair broken units using real spare parts + workshop funds.
      if(ops[bKey]>0&&canRepair){
        const hasCash=!s.civic||(s.civic.cash[office(i)]??0)>=cash+6
        if(hasCash&&takeStock(st,parts)){
          if(s.civic)transfer(s.civic,office(i),firm(i,1),cash,'设备维修')
          ops[bKey]=Math.max(0,ops[bKey]-1)
        }else if(ops[bKey]>Math.max(2,Math.ceil(total*0.6))&&rng(map.seed+911+idx*17,i,civ.day)<0.35){
          // Long-term unrepaired equipment is permanently scrapped into industrial scrap.
          assets[aKey]=Math.max(0,assets[aKey]-1)
          ops[bKey]=Math.max(0,ops[bKey]-1)
          addStock(st,'工业废料',2)
          addCivLog(civ,civ.day,`${t.name}一台长期失修的${label}报废拆解。`,'economy',t.p)
        }
      }
    }
  }

  const hTractors=Math.max(0,assets.tractors-ops.brokenTractors)
  const hLocos=Math.max(0,assets.locomotives-ops.brokenLocomotives)
  const hTrucks=Math.max(0,assets.trucks-ops.brokenTrucks)
  const hMachines=Math.max(0,assets.machines-ops.brokenMachines)
  const hRobots=Math.max(0,assets.robots-ops.brokenRobots)
  const hSpace=Math.max(0,assets.spacecraft-ops.brokenSpacecraft)

  ops.activeTractors=Math.min(hTractors,agroCrew)
  ops.activeLocomotives=Math.min(hLocos,drivers)
  ops.activeTrucks=Math.min(hTrucks,Math.max(0,drivers*2-ops.activeLocomotives))
  ops.activeMachines=Math.min(hMachines,techCrew*2)
  ops.activeRobots=Math.min(hRobots,Math.floor(techCrew/2))
  ops.activeSpacecraft=Math.min(hSpace,Math.max(facultyCrew,Math.floor(techCrew/4)))
  return ops
}

function canIssueMunicipalBond(s:Society,i:number,shortfall:number):boolean{
  const b=s.civic
  if(!b||shortfall<=0)return false
  const r=b.regions[i]
  // Bank MUST be open (not closed), solvent above reserve floor, and municipality MUST have zero unpaid defaulted bonds!
  if(!r||r.companies[4]?.closed)return false
  const bk=bank(i),of=office(i)
  const hasDefault=b.contracts.some(c=>c.b===of&&c.kind==='债券'&&c.state==='违约')
  if(hasDefault)return false
  const activeBonds=b.contracts.filter(c=>c.b===of&&c.kind==='债券'&&c.state==='有效')
  const unpaidPrincipal=activeBonds.reduce((n,c)=>n+c.sum,0)
  return activeBonds.length<4&&unpaidPrincipal+shortfall<=300&&(b.cash[bk]??0)>=shortfall+60
}

function canFundBuild(s:Society,i:number,cash:number,civ?:CivState):boolean{
  const b=s.civic
  if(!b||cash<=0)return true
  const resolvedCiv=civ??boundSiteContext(s)?.civ
  const econ=resolvedCiv?.towns[i]?.econ
  const yuanNeed=econ?cash*yuanPerMicroCoin(econ.currencyEra):0
  if((b.cash[office(i)]??0)>=cash&&(!econ||econ.treasury>=yuanNeed))return true
  const r=b.regions[i]
  if([2,0,5].some(j=>!r?.companies[j]?.closed&&(b.cash[firm(i,j)]??0)>=cash+100&&(!econ||(!econ.firms[j]?.bankrupt&&(econ.firms[j]?.cash??0)>=yuanNeed))))return true
  if(econ&&econ.treasury>=yuanNeed)return true
  const shortfall=Math.max(1,cash-(b.cash[office(i)]??0))
  return canIssueMunicipalBond(s,i,shortfall)
}

export function payBuildCost(
  s:Society,i:number,st:CivStock,cost:Partial<Record<string,number>>,cash:number,
  out?:{payer?:string;paidYuan?:number;paidCash?:number},civ?:CivState
):boolean{
  const b=s.civic
  const hasMat=Object.entries(cost).every(([k,v])=>!v||(st[k]??0)>=v)
  if(!hasMat)return false
  const resolvedCiv=civ??boundSiteContext(s)?.civ
  const econ=resolvedCiv?.towns[i]?.econ
  const rate=econ?yuanPerMicroCoin(econ.currencyEra):0
  const yuanNeed=econ&&cash>0?cash*rate:0
  const day=resolvedCiv?.day??s.day

  let payer=office(i)
  let usePureTreasuryYuan=false
  let microPay=cash

  if(b&&cash>0){
    const officeMicroOk=(b.cash[office(i)]??0)>=cash
    const officeYuanOk=!econ||econ.treasury>=yuanNeed
    if(officeMicroOk&&officeYuanOk){
      payer=office(i)
    }else{
      // Try solvent sister enterprise co-funding first (preserves R03/enterprise co-funding).
      const r=b.regions[i]
      const coIdx=[2,0,5].find(j=>!r?.companies[j]?.closed&&(b.cash[firm(i,j)]??0)>=cash+100&&(!econ||!econ.firms[j]?.bankrupt))
      if(coIdx!==undefined){
        payer=firm(i,coIdx)
      }else if(econ&&econ.treasury>=yuanNeed){
        // E01: Authoritative RMB treasury directly funds the project even when legacy micro office cash is 0 (0 supply violation!).
        payer=office(i)
        usePureTreasuryYuan=true
        microPay=0
      }else{
        // Try municipal bond issuance if bank is open & solvent (synchronized across both ledgers!).
        const bk=bank(i)
        const shortfall=Math.max(0,cash-(b.cash[office(i)]??0))
        const bondNeed=shortfall>0?shortfall:cash
        if(bondNeed>0&&canIssueMunicipalBond(s,i,bondNeed)){
          const bond=contract(b,{town:i,kind:'债券',a:bk,b:office(i),sum:bondNeed,rate:4,due:b.day+180})
          if(bond&&transfer(b,bk,office(i),bondNeed,'基建公债')){
            record(b,i,'发行基建公债 '+bondNeed)
            if(econ)recordEconBondIssue(econ,day,bondNeed*rate,'发行基建公债筹措工程资金')
          }
        }
        const okNow=(b.cash[office(i)]??0)>=cash&&(!econ||econ.treasury>=yuanNeed)
        if(!okNow)return false
      }
    }
  }

  if(!takeStock(st,cost))return false
  if(b&&microPay>0&&!transfer(b,payer,firm(i,1),microPay,payer===office(i)?'工程':'企业联建')){
    for(const [k,v] of Object.entries(cost))if(v)addStock(st,k,v)
    return false
  }
  let paidYuan=0
  if(econ&&yuanNeed>0){
    const isOffice=payer===office(i)
    const sec=isOffice?3:Number(payer.split('_')[1]??2)
    if(isOffice||usePureTreasuryYuan){
      if(!recordEconProjectPayment(econ,day,'office',3,yuanNeed,'市政工程建设支出')){
        if(b&&microPay>0)transfer(b,firm(i,1),payer,microPay,'工程退回')
        for(const [k,v] of Object.entries(cost))if(v)addStock(st,k,v)
        return false
      }
      paidYuan=yuanNeed
    }else if(econ.firms[sec]){
      const firmYuan=Math.min(econ.firms[sec].cash,yuanNeed)
      if(firmYuan>0&&recordEconProjectPayment(econ,day,'firm',sec,firmYuan,'企业联建工程出资')){
        paidYuan=firmYuan
      }
    }
  }
  if(out){
    out.payer=payer
    out.paidCash=microPay
    out.paidYuan=paidYuan
  }
  return true
}

function payJointRailCost(
  s:Society,a:number,b:number,civ:CivState,cost:Partial<Record<string,number>>,cash:number,
  out?:{payer?:string;shares?:Record<string,number>;paidCash?:number;paidYuan?:number}
):boolean{
  const ta=civ.towns[a],tb=civ.towns[b]
  if(!ta)return false
  const single:{payer?:string;paidCash?:number;paidYuan?:number}={}
  if(payBuildCost(s,a,ta.stock,cost,cash,single,civ)){
    if(out){
      out.payer=single.payer
      out.paidCash=single.paidCash
      out.paidYuan=single.paidYuan
      if(single.payer&&(single.paidCash??0)>0)out.shares={[single.payer]:single.paidCash!}
    }
    return true
  }
  if(!tb||townRelation(civ,a,b).pact==='rivalry')return false
  const bank=s.civic
  const sources:[string,number][]=[
    [office(a),Math.max(0,(bank?.cash[office(a)]??0)-6)],
    [firm(a,5),Math.max(0,(bank?.cash[firm(a,5)]??0)-6)],
    [office(b),Math.max(0,(bank?.cash[office(b)]??0)-6)]
  ]
  const totalAvail=sources.reduce((n,x)=>n+x[1],0)
  if(bank&&cash>0&&totalAvail<cash)return false
  const plan:[string,number,number][]=[]
  for(const [k,need] of Object.entries(cost)){
    if(!need)continue
    const fromA=Math.min(need,ta.stock[k]??0)
    const fromB=need-fromA
    if(fromB>(tb.stock[k]??0))return false
    plan.push([k,fromA,fromB])
  }
  const moved:[string,number][]=[]
  if(bank&&cash>0){
    let rem=cash
    for(const [src,avail] of sources){
      if(rem<=0)break
      const take=Math.min(rem,avail)
      if(take>0){
        if(!transfer(bank,src,firm(a,1),take,'铁路联建')){
          for(const [ms,mt] of moved)transfer(bank,firm(a,1),ms,mt,'退回')
          return false
        }
        moved.push([src,take]);rem-=take
      }
    }
  }
  for(const [k,fromA,fromB] of plan){
    if(fromA)addStock(ta.stock,k,-fromA)
    if(fromB)addStock(tb.stock,k,-fromB)
  }
  if(out&&moved.length){
    out.payer=moved[0][0]
    out.shares={}
    for(const [ms,mt] of moved)out.shares[ms]=(out.shares[ms]??0)+mt
  }
  return true
}

function facilitySlotPolicy(civ:CivState,tc:TownCivState,i:number,kind:EnergyKind,excludeProjId?:number){
  const sp=energySpecMap.get(kind)
  const isPower=(sp?.outputs.电力??0)>0
  const maxAllowed=isPower?2:1
  const liveCount=civ.facilities.filter(f=>f.town===i&&f.kind===kind&&f.hp>0).length
  const ruin=civ.facilities.find(f=>f.town===i&&f.kind===kind&&f.hp===0)
  const queuedCount=(tc.queue??[]).filter(q=>q.id!==excludeProjId&&q.category==='facility'&&q.kind===kind).length
  return {sp,isPower,maxAllowed,liveCount,ruin,queuedCount}
}

function settlePendingRefunds(s:Society,_civ:CivState,tc:TownCivState,i:number){
  const b=s.civic,list=tc.pendingRefunds
  if(!b||!list?.length)return
  for(let idx=list.length-1;idx>=0;idx--){
    const pr=list[idx]
    if(pr.amount<=0||pr.from===pr.payer||b.cash[pr.from]===undefined||b.cash[pr.payer]===undefined){
      list.splice(idx,1);continue
    }
    const avail=Math.min(pr.amount,b.cash[pr.from]??0)
    if(avail>0&&transfer(b,pr.from,pr.payer,avail,'工程退款')){
      pr.amount-=avail
    }
    if(pr.amount<=0){
      list.splice(idx,1);continue
    }
    const c=contract(b,{town:i,kind:'借贷',a:pr.payer,b:pr.from,sum:pr.amount,rate:0,due:b.day+90})
    if(c){
      list.splice(idx,1)
      record(b,i,`待结退款 ${pr.amount} 已转为正式应收债权`)
    }
  }
  if(!list.length)delete tc.pendingRefunds
}

function projectRefundBounds(proj:BuildProject):{cost:Partial<Record<string,number>>;cash:number}{
  if(proj.category==='facility'){
    const sp=energySpecMap.get(proj.kind as EnergyKind)
    if(!sp)return {cost:{},cash:0}
    const clean=['hydro_dam','wind_farm','tidal_plant','solar_farm'].includes(proj.kind)
    const allowed:Partial<Record<string,number>>={...sp.buildCost}
    if(clean){
      allowed.原木=Math.max(allowed.原木??0,8)
      allowed.石材=Math.max(allowed.石材??0,6)
    }
    return {cost:allowed,cash:Math.max(sp.buildCash,clean?12:0)}
  }
  if(proj.category==='zone'||proj.category==='zone_upgrade'){
    const zs=zoneBuildSpecs[proj.kind as ZoneKind]
    return zs?{cost:zs.cost,cash:zs.cash}:{cost:{},cash:0}
  }
  if(proj.category==='rail'){
    const lim=proj.kind==='maglev'?{特种合金:16,电子芯片:8}:proj.kind==='electric'?{钢材:16,铜材线缆:12}:{钢材:24,原木:24,石材:16}
    return {cost:lim,cash:120}
  }
  return {cost:{},cash:0}
}

function refundProject(s:Society,i:number,civ:CivState,tc:TownCivState,proj:BuildProject,reason:string){
  // Strictly refund ONLY validated paid materials & cash ONCE, back to the EXACT original payer(s)!
  const bounds=projectRefundBounds(proj)
  const cost=proj.paidCost
  const cash=Math.min(bounds.cash,Math.max(0,proj.paidCash??0))
  const sharesEntries:[string,number][]=proj.paidShares&&Object.keys(proj.paidShares).length
    ?Object.entries(proj.paidShares).filter(([acc,amt])=>s.civic?.cash[acc]!==undefined&&amt>0)
    :[[proj.paidPayer&&s.civic?.cash[proj.paidPayer]!==undefined?proj.paidPayer:office(i),cash]]
  const paidYuan=Math.max(0,proj.paidYuan??0)
  const yuanPayer=proj.paidPayer??office(i)
  proj.paidCost=undefined;proj.paidCash=0;proj.paidYuan=0;proj.paidShares=undefined
  if(paidYuan>0&&tc.econ){
    const isOff=yuanPayer===office(i)
    const sec=isOff?3:Number(yuanPayer.split('_')[1]??2)
    recordEconProjectRefund(tc.econ,civ.day,isOff?'office':'firm',sec,paidYuan,`${reason}退款`)
  }
  let matCount=0
  if(cost){
    for(const [k,v] of Object.entries(cost)){
      const cap=bounds.cost[k]??0
      const safeQty=Math.min(cap,Math.max(0,v??0))
      if(safeQty>0){addStock(tc.stock,k,safeQty);matCount+=safeQty}
    }
  }
  let cashReturned=0,receivable=0,pendingAmt=0,remBudget=cash
  if(s.civic&&cash>0){
    for(const [recipient,rawShare] of sharesEntries){
      const due=Math.min(remBudget,Math.max(0,rawShare))
      if(due<=0)continue
      remBudget-=due
      const back=Math.min(due,s.civic.cash[firm(i,1)]??0)
      if(back>0&&transfer(s.civic,firm(i,1),recipient,back,'工程退款'))cashReturned+=back
      const shortfall=due-back
      if(shortfall>0&&recipient!==firm(i,1)){
        // Check contract() return value: if 180-slot contract cap is full, persist in tc.pendingRefunds instead of silently dropping!
        const created=contract(s.civic,{town:i,kind:'借贷',a:recipient,b:firm(i,1),sum:shortfall,rate:0,due:s.civic.day+90})
        if(created)receivable+=shortfall
        else{
          tc.pendingRefunds??=[]
          tc.pendingRefunds.push({payer:recipient,from:firm(i,1),amount:shortfall})
          pendingAmt+=shortfall
        }
      }
    }
  }
  const detail=matCount>0||cashReturned>0||receivable>0||pendingAmt>0
    ?`已退还${matCount>0?'实付建材':''}${matCount>0&&cashReturned>0?'与':''}${cashReturned>0?`实付经费 ${cashReturned}`:''}${receivable>0?`（余款 ${receivable} 已立应收账款待偿）`:''}${pendingAmt>0?`（合同额满，余款 ${pendingAmt} 已挂入待结退款队列持续追偿）`:''}`
    :'无实付凭证可退'
  addCivLog(civ,civ.day,`${reason}，${detail}。`,'economy',proj.p)
}

function stepConstructionQueue(map:Network,s:Society,civ:CivState,tc:TownCivState,i:number,pool:{machines:number},tectonics?:TectonicState,host?:SiteContext){
  const q=tc.queue
  if(!q?.length||!tc.demo.adult||s.counts[i].event==='洪水')return
  const r=s.civic?.regions[i],t=map.towns[i],city=s.counts[i].city
  let totalWorkPool=0
  if(r&&(r.companies[1].closed||r.companies[1].staff<=0)){
    // Explicitly closed/bankrupt factory or post-workshop town with 0 builders gets 0 progress.
    // Only nascent pre-workshop villages (<8 core lots, open company) can mobilize paid temporary builders (grain+cash).
    const nascent=!r.companies[1].closed&&!!city&&city.levels.length<8
    if(!nascent)return
    const hasCash=!s.civic||(s.civic.cash[office(i)]??0)>=6
    if(!hasCash||!takeStock(tc.stock,{粮食:1}))return
    if(s.civic&&!transfer(s.civic,office(i),firm(i,1),2,'临时施工')){
      addStock(tc.stock,'粮食',1)
      return
    }
    totalWorkPool=1
  }else{
    const staff=r?r.companies[1].staff:Math.max(1,Math.floor(tc.demo.adult/20))
    // Allocate construction machinery strictly from the unified city daily pool (never double-used with mining/industry!).
    let powerBoost=0
    if(pool.machines>0&&r?.upkeep?.power!==false&&(tc.stock.燃油??0)>=1){
      if(takeStock(tc.stock,{燃油:1})){pool.machines--;powerBoost=2}
    }else if(pool.machines>0&&r?.upkeep?.power!==false&&(tc.stock.电力??0)>=2){
      if(takeStock(tc.stock,{电力:2})){pool.machines--;powerBoost=2}
    }
    totalWorkPool=Math.max(1,Math.min(8,Math.ceil(staff*0.6+tc.demo.adult/40)+powerBoost))
  }
  // Split total daily builder capacity across all queued projects (never multiply capacity by queue length).
  const baseShare=Math.floor(totalWorkPool/q.length)
  let extraShare=totalWorkPool%q.length
  for(let idx=0;idx<q.length;){
    const proj=q[idx]
    const share=baseShare+(extraShare>0?1:0)
    if(extraShare>0)extraShare--
    if(share<=0){idx++;continue}
    proj.progress=Math.min(proj.totalWork,proj.progress+share)
    if(proj.progress<proj.totalWork){idx++;continue}
    q.splice(idx,1)
    if(proj.category==='facility'){
      const kind=proj.kind as EnergyKind
      const {sp,maxAllowed,liveCount,ruin}=facilitySlotPolicy(civ,tc,i,kind,proj.id)
      // Unified capacity rule with initiation: allow rebuilding an hp===0 ruin in place OR up to maxAllowed (2 for power plants, 1 otherwise).
      if(!sp||(!ruin&&liveCount>=maxAllowed)){
        refundProject(s,i,civ,tc,proj,`${t.name}工程「${sp?.name??proj.kind}」已达同类上限或无需重复建设`)
        continue
      }
      if(ruin){
        const otherUsed=reservedSites(s,{...host,civ,ignoreFacilityId:ruin.id})
        if(!conflictsWithSites(ruin.p,otherUsed,4)){
          ruin.hp=100;ruin.active=true;ruin.era=sp.era
          addCivLog(civ,civ.day,`${t.name}原址重建投产能源设施「${sp.name}」。`,'energy',ruin.p)
          continue
        }
        const rIdx=civ.facilities.indexOf(ruin)
        if(rIdx>=0)civ.facilities.splice(rIdx,1)
      }
      const used=reservedSites(s,{...host,civ})
      let place=conflictsWithSites(proj.p,used,4)
        ?findOutskirtsTile(map,map.seed+proj.id*19,i,used,kind,9,32,tectonics)
        :proj.p
      if(place<0)place=findOutskirtsTile(map,map.seed+proj.id*37,i,used,kind,6,40,tectonics)
      if(place>=0){
        civ.facilities.push({id:civ.nextId++,town:i,kind,p:place,era:sp.era,hp:100,active:true})
        addCivLog(civ,civ.day,`${t.name}竣工投产能源设施「${sp.name}」。`,'energy',place)
      }else{
        refundProject(s,i,civ,tc,proj,`${t.name}周边空间饱和，无法落成「${sp.name}」`)
      }
    }else if(proj.category==='zone'){
      if(!(proj.kind in zoneNames)){
        refundProject(s,i,civ,tc,proj,`${t.name}无效园区工程取消`)
        continue
      }
      const kind=proj.kind as ZoneKind
      const used=reservedSites(s,{...host,civ})
      let place=conflictsWithSites(proj.p,used,4)
        ?findOutskirtsTile(map,map.seed+proj.id*23,i,used,kind,9,32,tectonics)
        :proj.p
      if(place<0)place=findOutskirtsTile(map,map.seed+proj.id*41,i,used,kind,6,40,tectonics)
      if(place>=0){
        civ.zones.push({id:civ.nextId++,town:i,kind,p:place,era:proj.era,scale:1+Math.floor(proj.era/2),hp:100,...(kind==='pasture'?{livestock:20+proj.era*8}:{})})
        addCivLog(civ,civ.day,`${t.name}城郊建成投用新园区。`,'economy',place)
      }else{
        refundProject(s,i,civ,tc,proj,`${t.name}周边无可用空地，园区工程取消`)
      }
    }else if(proj.category==='zone_upgrade'){
      if(!(proj.kind in zoneNames)){
        refundProject(s,i,civ,tc,proj,`${t.name}无效园区改造工程取消`)
        continue
      }
      const z=civ.zones.find(x=>x.id===proj.targetId&&x.town===i)
      if(!z){
        refundProject(s,i,civ,tc,proj,`${t.name}待改造园区已不存在`)
        continue
      }
      const nextKind=proj.kind as ZoneKind
      // Final completion guard: always keep at least 1 intact traditional pasture if converting pasture -> protein_lab!
      if(z.kind==='pasture'&&nextKind!=='pasture'){
        const livePastures=civ.zones.filter(x=>x.town===i&&x.kind==='pasture'&&x.hp>0).length
        if(livePastures<2){
          refundProject(s,i,civ,tc,proj,`${t.name}需保留最后一座传统牧场，取消转型改造`)
          continue
        }
        let rem=z.livestock??0
        if(rem>0){
          for(const other of civ.zones){
            if(other.id===z.id||other.town!==i||other.kind!=='pasture'||other.hp<=0)continue
            const maxHerd=Math.min(400,Math.max(16,120*other.scale))
            const room=Math.max(0,maxHerd-(other.livestock??0))
            const moved=Math.min(rem,room)
            if(moved>0){other.livestock=(other.livestock??0)+moved;rem-=moved}
            if(rem<=0)break
          }
          if(rem>0){
            addStock(tc.stock,'肉类',rem*4)
            addStock(tc.stock,'原皮羊毛',rem)
            addStock(tc.stock,'有机肥',Math.ceil(rem/4))
          }
          addCivLog(civ,civ.day,`${t.name}牧场转型改造前已妥善转移/出栏原存栏牲畜 ${z.livestock} 头。`,'economy',z.p)
        }
        delete z.livestock
      }
      z.kind=nextKind
      z.era=proj.era
      addCivLog(civ,civ.day,`${t.name}完成农牧园区现代化改造。`,'economy',z.p)
    }else if(proj.category==='rail'&&proj.targetId!==undefined){
      const link=map.links[proj.targetId]
      if(!link)continue
      const rails=civ.railways??=[]
      const existing=rails.find(x=>x.link===proj.targetId)
      const gauge=(proj.kind as RailGauge)
      const rank:Record<RailGauge,number>={steam:1,electric:2,maglev:3}
      if(existing){
        // Monotonic gauge upgrade: never downgrade an existing higher-tier railway!
        if((rank[gauge]??0)>(rank[existing.gauge]??0))existing.gauge=gauge
        existing.builtPct=100;existing.hp=100
      }else{
        rails.push({link:proj.targetId,gauge,hp:100,builtPct:100,freightTotal:0})
      }
      if(s.civic&&!s.civic.roads.includes(proj.targetId))s.civic.roads.push(proj.targetId)
      const finalGauge=existing?.gauge??gauge
      const gLabel=finalGauge==='maglev'?'磁悬浮干线':finalGauge==='electric'?'电气化铁路':'蒸汽铁路'
      addCivLog(civ,civ.day,`${map.towns[link.a].name}↔${map.towns[link.b].name}${gLabel}正式通车！`,'economy',t.p)
    }
  }
  if(!q.length)delete tc.queue
}

function stepEnergyAndMaterials(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,tc:TownCivState,i:number,season:number,monthly:boolean,ashDays=0,tectonics?:TectonicState,host?:SiteContext){
  const era=townEra(abyss,i),c=s.counts[i],r=s.civic?.regions[i],st=tc.stock,t=map.towns[i],plan=map.layout.districts[i]
  const assets=ensureAssets(tc)
  const ops=stepEquipmentLifecycle(map,s,civ,tc,i,era,monthly)
  // Unified conserved city-wide daily equipment dispatch pool across construction -> mining -> agriculture -> industry!
  const equipPool={machines:ops.activeMachines}
  let freeTractors=ops.activeTractors
  let freeRobots=ops.activeRobots
  stepConstructionQueue(map,s,civ,tc,i,equipPool,tectonics,host)
  let freeMachines=equipPool.machines
  const {cover,vein}=townEnvGeo(map,i)
  const scale=1+Math.log10(Math.max(10,tc.demo.total))*0.85
  const basin=basinAt(s,t.p)
  const capacity=Math.max(100,Math.ceil(tc.demo.total*0.8))
  const batteries=civ.facilities.filter(f=>f.town===i&&f.kind==='battery_station'&&f.hp>0).length
  const storageCap=batteries*180
  const urbanPower=era<=2?0:Math.floor(Math.max(0,(tc.econ?.macroPop??tc.demo.total)-tc.demo.total)/900)
  const expectedDemand=era<=2?0:Math.round((6+era*9)*scale+tc.gov.drones*2+urbanPower)
  const powerCap=Math.max(60,expectedDemand*2)+storageCap
  const capFor=(g:string)=>g==='电力'?powerCap:g==='粮食'||g==='饲料'?capacity*2:capacity
  const addCapped=(g:string,qty:number)=>{
    const room=Math.max(0,capFor(g)-(st[g]??0))
    if(room>0)addStock(st,g,Math.min(qty,room))
  }
  function gather(slot:number,goods:Record<string,number>){
    if(!Object.keys(goods).some(g=>(st[g]??0)<capacity)||!basin||basin.reserves[slot]<=(slot===2?6:slot===0?8:0))return
    basin.reserves[slot]--
    for(const [good,qty] of Object.entries(goods))addCapped(good,qty)
  }
  // Deep geological prospecting & scrap recycling prevent permanent 50-year mineral wipeout.
  if(monthly&&basin&&tc.demo.adult>0){
    if(basin.reserves[1]<14&&era>=3&&takeStock(st,{机械零件:1,电力:2})){
      basin.reserves[1]=Math.min(120,basin.reserves[1]+16)
      addCivLog(civ,civ.day,`${t.name}深层地质勘探发现新矿脉，补充了矿产储量。`,'economy',t.p)
    }
    if(service(plan,c,'回收站')&&(st.工业废料??0)>=6&&r?.upkeep?.power!==false&&takeStock(st,{工业废料:6,电力:2})){
      addCapped('钢材',3);if(era>=4)addCapped('稀土矿',2)
    }
  }
  // Cold-chain refrigeration MUST actively consume electricity (2 units/day) from live power generation or a real buffer (>=10),
  // preventing tiny leftover electricity (e.g. 1 unit) from providing infinite free refrigeration!
  const hasPerishables=['鲜鱼','果蔬','蛋奶','肉类'].some(g=>(st[g]??0)>=10)
  const coldChain=hasPerishables&&era>=3&&((tc.powerGen>0&&tc.powerDeficit<tc.powerDemand*0.5)||(st.电力??0)>=10)&&takeStock(st,{电力:2})
  for(const good of ['鲜鱼','果蔬','蛋奶','肉类']){
    const qty=st[good]??0
    if(qty>0)addStock(st,good,-Math.floor(qty/(coldChain?30:10)))
  }
  if(monthly){
    if((st.耐储食品??0)>0)addStock(st,'耐储食品',-Math.floor((st.耐储食品??0)/24))
    if((st.现代医药??0)>0)addStock(st,'现代医药',-Math.floor((st.现代医药??0)/36))
  }

  const td=abyss?.towns[i]
  const matBefore:Record<MonsterMaterial,number>={chitin:td?.materials.chitin??0,core:td?.materials.core??0,spore:td?.materials.spore??0,ectoplasm:td?.materials.ectoplasm??0}
  const matVisible:Record<MonsterMaterial,number>={chitin:0,core:0,spore:0,ectoplasm:0}
  if(td){
    for(const k of Object.keys(materialNames) as MonsterMaterial[]){
      const vis=Math.min(capacity,matBefore[k])
      matVisible[k]=vis
      st[materialNames[k]]=vis
    }
  }

  if(tc.demo.adult>0){
    const waterRoom=Math.max(0,capacity-(st.水??0))
    const surface=Math.round((4+t.water*12)*scale)
    const groundAvail=Math.max(0,(basin?.water??0)-20)
    const want=Math.min(waterRoom,Math.round((8+t.water*16)*scale))
    const fromSurface=Math.min(want,surface)
    const fromGround=Math.min(want-fromSurface,groundAvail)
    if(fromSurface+fromGround>0){
      if(fromGround&&basin)basin.water-=Math.ceil(fromGround/20)
      addStock(st,'水',fromSurface+fromGround)
    }
    gather(2,{原木:Math.round((2+cover*10)*scale)})
    const needsOre=(st.石材??0)<capacity||(st.黏土砂石??0)<capacity||(st.铁矿??0)<capacity||(st.铜矿??0)<capacity||(era>=3&&(st.稀土矿??0)<capacity)
    let mineMachBonus=1
    if(needsOre&&basin&&basin.reserves[1]>0){
      const useM=Math.min(freeMachines,2)
      const useR=Math.min(freeRobots,1)
      // Powered mining machinery consumes real electricity or fuel (zero free unpowered mining boost!).
      if(useM+useR>0&&(takeStock(st,{电力:useM+useR})||takeStock(st,{燃油:Math.max(1,Math.ceil((useM+useR)/2))}))){
        freeMachines-=useM;freeRobots-=useR
        mineMachBonus=1+Math.min(1.5,useM*0.2+useR*0.25)
      }
    }
    gather(1,{石材:Math.round((2+vein*8)*scale),黏土砂石:Math.round((3+(1-vein)*6)*scale),
      铁矿:Math.round((1+vein*10)*mineMachBonus*scale),铜矿:Math.round((0.8+vein*7)*mineMachBonus*scale),
      ...(era>=3?{稀土矿:Math.round((0.5+vein*5)*mineMachBonus*scale)}:{})})
    if(t.harbor)gather(0,{鲜鱼:Math.round((c.event==='干旱'?4:8)*scale)})
  }

  // Single unified, labor-gated, paid, footprint-verified repair pass (eliminating duplicate free unstaffed repair!).
  // Never repairs hp===0 ruins on top of another structure; never repairs when factory is closed or has 0 staff!
  if((monthly||civ.day%7===i%7)&&!abyss?.towns[i]?.underSiege&&tc.demo.adult>0&&(!r||(!r.companies[1].closed&&r.companies[1].staff>0))){
    const repairTargets:[{hp:number;era:TechEra;p:number;id?:number},'fac'|'zone'|'prison'][]=[
      ...civ.facilities.filter(f=>f.town===i&&f.hp>0&&f.hp<100&&f.era<=era).map(f=>[f,'fac'] as [typeof f,'fac']),
      ...civ.zones.filter(z=>z.town===i&&z.hp>0&&z.hp<100&&z.era<=era).map(z=>[z,'zone'] as [typeof z,'zone']),
      ...(tc.gov.prison.hp>0&&tc.gov.prison.hp<100&&tc.gov.prison.era<=era?[[tc.gov.prison,'prison'] as [typeof tc.gov.prison,'prison']]:[])
    ]
    for(const [asset,kindTag] of repairTargets){
      if(kindTag!=='prison'){
        const otherUsed=reservedSites(s,{...host,civ,ignoreFacilityId:kindTag==='fac'?asset.id:undefined,ignoreZoneId:kindTag==='zone'?asset.id:undefined})
        if(otherUsed.has(asset.p))continue
      }
      const repCost:Partial<Record<string,number>>=asset.era>=4?{钢材:2,机械零件:1}:asset.era>=2?{砖瓦水泥:2,钢材:1}:{原木:3,石材:2}
      const repCash=asset.era>=3?6:4
      if(payBuildCost(s,i,st,repCost,repCash,undefined,civ)){
        asset.hp=Math.min(100,asset.hp+25)
        if(asset.hp===100)addCivLog(civ,civ.day,t.name+'完成设施维修。','economy',asset.p)
        break
      }
    }
  }

  // Paid queued energy facility construction (NO MORE FREE SPAWNS) + coal-exhaustion clean transition rescue.
  const needPower=tc.powerDeficit>0||tc.powerGen<expectedDemand+10
  const coalDepleted=era>=3&&(st.煤炭??0)<8&&(basin?.reserves[1]??0)<8
  // If coal-depleted and in power crisis, try emergency inter-city procurement of coal/steel from non-rival neighbor.
  if(monthly&&needPower&&coalDepleted&&s.civic){
    for(const l of map.links){
      if(l.a!==i&&l.b!==i)continue
      const other=l.a===i?l.b:l.a,otc=civ.towns[other]
      if(!otc||townRelation(civ,i,other).pact==='rivalry')continue
      if((otc.stock.煤炭??0)>=24&&(s.civic.cash[office(i)]??0)>=18&&transfer(s.civic,office(i),office(other),12,'能源调拨')){
        addStock(otc.stock,'煤炭',-12);addCapped('煤炭',12)
        addCivLog(civ,civ.day,`${t.name}向${map.towns[other].name}紧急采购煤炭以缓解供电危机。`,'energy',t.p)
        break
      }
    }
  }
  const liveFacs=civ.facilities.filter(f=>f.town===i&&f.hp>0)
  if((monthly||(needPower&&civ.day%7===0))&&liveFacs.length+(tc.queue?.filter(q=>q.category==='facility').length??0)<4+era*2&&(tc.queue?.length??0)<3){
    const ownedCount=new Map<EnergyKind,number>()
    for(const f of liveFacs)ownedCount.set(f.kind,(ownedCount.get(f.kind)??0)+1)
    for(const q of tc.queue??[])if(q.category==='facility')ownedCount.set(q.kind as EnergyKind,(ownedCount.get(q.kind as EnergyKind)??0)+1)
    const preferClean=(tc.env?.aqi??0)>=55||coalDepleted
    const eligible=energySpecs.filter(sp=>{
      const pol=facilitySlotPolicy(civ,tc,i,sp.kind)
      const cap=needPower&&pol.isPower?pol.maxAllowed:1
      if(sp.era>era||pol.liveCount+pol.queuedCount>=cap||!terrainSupports(map,map.seed,i,sp.terrain))return false
      if(civ.facilities.some(f=>f.town===i&&f.kind===sp.kind&&f.hp>0&&f.hp<100))return false
      if(sp.kind==='orbital_receiver'&&assets.orbitalCollectors<1&&assets.spacecraft<1)return false
      if(sp.kind==='thermal_plant'&&coalDepleted&&(st.燃油??0)<12&&(st.天然气??0)<12&&(st.木炭??0)<16)return false
      return true
    })
    const powerEligible=needPower?eligible.filter(sp=>(sp.outputs.电力??0)>0||sp.kind==='battery_station'):eligible
    const pool=(powerEligible.length?powerEligible:eligible).slice().sort((a,b)=>{
      const aClean=preferClean&&a.pollution===0?1:0,bClean=preferClean&&b.pollution===0?1:0
      if(aClean!==bClean)return bClean-aClean
      return (b.outputs.电力??0)-(a.outputs.电力??0)
    })
    const canAfford=(sp:typeof energySpecs[number])=>Object.entries(sp.buildCost).every(([k,v])=>!v||(st[k]??0)>=v)&&canFundBuild(s,i,sp.buildCash,civ)
    let candidate=pool.find(canAfford)
    let useEmergencyCost=false
    if(!candidate&&needPower&&coalDepleted){
      const emergencyClean=pool.find(sp=>sp.pollution===0&&(sp.outputs.电力??0)>0&&(sp.kind==='hydro_dam'||sp.kind==='wind_farm'||sp.kind==='tidal_plant'||sp.kind==='solar_farm'))
      const fbCost={原木:8,石材:6}
      if(emergencyClean&&Object.entries(fbCost).every(([k,v])=>(st[k]??0)>=v)&&canFundBuild(s,i,12,civ)){
        candidate=emergencyClean;useEmergencyCost=true
      }
    }
    if(candidate){
      const used=reservedSites(s,{...host,civ})
      for(const qp of tc.queue??[])used.add(qp.p)
      const minR=isDirtyBuilding(candidate.kind)||candidate.kind==='nuclear_plant'||candidate.kind==='antimatter_core'?13:9
      const p=findOutskirtsTile(map,map.seed+civ.nextId*17,i,used,candidate.kind,minR,30,tectonics)
      const costToPay=useEmergencyCost?{原木:8,石材:6}:candidate.buildCost
      const cashToPay=useEmergencyCost?12:candidate.buildCash
      const paid:{payer?:string;paidCash?:number;paidYuan?:number}={}
      if(p>=0&&payBuildCost(s,i,st,costToPay,cashToPay,paid,civ)){
        tc.queue??=[]
        tc.queue.push({id:civ.nextId++,category:'facility',kind:candidate.kind,p,era:candidate.era,progress:0,totalWork:candidate.buildDays,paidCost:{...costToPay},paidCash:paid.paidCash??cashToPay,paidYuan:paid.paidYuan||undefined,paidPayer:paid.payer})
        addCivLog(civ,civ.day,`${t.name}${useEmergencyCost?'启动应急清洁能源转型，':''}立项开工建设「${candidate.name}」（预计工期 ${candidate.buildDays} 天）。`,'energy',p)
      }
    }
  }

  let powerGen=0,pollutionAdd=0
  const smogThrottle=(tc.env?.aqi??0)>=68&&(st.电力??0)>=expectedDemand+12
  for(const fac of civ.facilities){
    if(fac.town!==i)continue
    if(fac.hp<=0){fac.active=false;continue}
    const sp=energySpecMap.get(fac.kind)
    if(!sp)continue
    // Tech regression maintenance constraint: facilities above current techEra need spare parts or mothball & decay.
    if(fac.era>era){
      const maintCost:Partial<Record<string,number>>=fac.era>=5?{特种合金:1,电子芯片:1}:{机械零件:1}
      if(monthly&&!takeStock(st,maintCost)){
        fac.active=false
        fac.hp=Math.max(10,fac.hp-10)
        continue
      }
      if(fac.hp<=35){fac.active=false;continue}
    }
    if(fac.kind==='battery_station'){
      // Pure grid storage — NEVER generates electricity from nothing.
      fac.active=fac.hp>0
      continue
    }
    if(fac.kind==='orbital_receiver'&&assets.orbitalCollectors<1&&assets.spacecraft<1){
      fac.active=false;continue
    }
    if(smogThrottle&&(sp.outputs.电力??0)>0&&sp.pollution>=4){fac.active=false;continue}
    let mult=fac.hp/100
    if(sp.weather==='water'&&c.event==='干旱')mult*=0.35
    if(sp.weather==='sun'&&(season===3||c.event==='洪水'||ashDays>0))mult*=0.55
    if(sp.weather==='wind'&&c.event==='洪水')mult*=1.2
    if(fac.kind==='geothermal'&&nearTectonicGeothermal(tectonics,fac.p))mult*=1.35
    const source=fac.kind==='woodyard'?2:sp.terrain==='ore'||fac.kind==='oil_rig'?1:-1
    const demand=Object.keys(sp.outputs).some(g=>(st[g]??0)<capFor(g))
    const takeFacInput=()=>takeStock(st,sp.inputs)||(fac.kind==='thermal_plant'&&(takeStock(st,{燃油:6})||takeStock(st,{天然气:6})||takeStock(st,{木炭:10})))
    const ok=demand&&tc.demo.adult>0&&(source<0||(basin?.reserves[source]??0)>(source===2?6:0))&&takeFacInput()
    if(ok&&basin&&source>=0)basin.reserves[source]--
    fac.active=ok
    if(!ok)continue
    for(const [g,v] of Object.entries(sp.outputs)){
      if(!v)continue
      const qty=Math.max(1,Math.round(v*mult*scale))
      const room=Math.max(0,capFor(g)-(st[g]??0))
      const added=Math.min(qty,room)
      if(added>0)addStock(st,g,added)
      if(g==='电力')powerGen+=added
    }
    pollutionAdd+=sp.pollution
    if(sp.deepRisk>0&&abyss){
      const hidden=abyss.sites.filter(site=>!site.discovered&&!site.surface&&distance(site.p,fac.p)<110)
        .sort((a,b)=>distance(a.p,fac.p)-distance(b.p,fac.p))[0]
      if(hidden){
        const dSite=distance(hidden.p,fac.p)
        const breachProb=dSite<25?sp.deepRisk*0.65:sp.deepRisk*0.2
        if(rng(map.seed+fac.id*43,i,civ.day)<breachProb){
          hidden.discovered=true
          abyss.seismic=clamp(abyss.seismic+14,0,100)
          tc.deepBreaches++
          for(const g of abyss.groups)if(g.siteId===hidden.id&&g.dormantUntil>abyss.day)g.dormantUntil=abyss.day
          const msg=`${t.name}的${sp.name}深层掘进挖穿岩层，惊动了地下「${hidden.name}」！`
          addCivLog(civ,civ.day,msg,'energy',hidden.p)
          abyss.history.push({day:abyss.day,text:msg,major:true,p:hidden.p})
          if(r)record(s.civic!,i,msg)
        }
      }
    }
  }

  const winterHeat=season===3?Math.round(scale*6):0
  if(winterHeat>0){
    const heatGood=era<=1?'薪柴':era===2?'煤炭':era===3?'天然气':'电力'
    addStock(st,heatGood,-Math.min(st[heatGood]??0,winterHeat))
  }

  // Paid queued AgroZone construction (NO MORE FREE ZONES).
  if(monthly&&civ.zones.filter(z=>z.town===i).length+(tc.queue?.filter(q=>q.category==='zone').length??0)<2+Math.floor(Math.log10(Math.max(10,tc.demo.total)))+era&&(tc.queue?.length??0)<3){
    const used=reservedSites(s,{...host,civ})
    for(const qp of tc.queue??[])used.add(qp.p)
    const existingKinds=civ.zones.filter(z=>z.town===i).map(z=>z.kind)
    const wantKind:ZoneKind=!existingKinds.includes('pasture')?'pasture'
      :!existingKinds.includes('processing_park')&&era>=1?'processing_park'
      :era>=5&&!existingKinds.includes('protein_lab')?'protein_lab'
      :era>=5?'vertical_farm':era>=4?'greenhouse':existingKinds.length%2?'pasture':'farm_belt'
    const zSpec=zoneBuildSpecs[wantKind]
    const zp=findOutskirtsTile(map,map.seed+civ.nextId*23,i,used,wantKind,wantKind==='processing_park'?12:9,28,tectonics)
    const zPaid:{payer?:string;paidCash?:number;paidYuan?:number}={}
    if(zp>=0&&payBuildCost(s,i,st,zSpec.cost,zSpec.cash,zPaid,civ)){
      tc.queue??=[]
      tc.queue.push({id:civ.nextId++,category:'zone',kind:wantKind,p:zp,era,progress:0,totalWork:zSpec.days,paidCost:{...zSpec.cost},paidCash:zPaid.paidCash??zSpec.cash,paidYuan:zPaid.paidYuan||undefined,paidPayer:zPaid.payer})
      addCivLog(civ,civ.day,`${t.name}城郊开工建设新农牧加工园区。`,'economy',zp)
    }
  }

  // Mechanized agriculture: allocate strictly from remaining city-wide pool ONLY on active crop days.
  let foodOut=0,liveOut=0,activeParks=0
  for(const z of civ.zones){
    if(z.town!==i||z.hp<=0||!tc.demo.adult||c.event==='洪水'&&z.kind==='processing_park')continue
    // Tech regression maintenance constraint for high-era agro zones (greenhouse, vertical_farm, protein_lab).
    if(z.era>era&&z.era>=4){
      const zMaint:Partial<Record<string,number>>=z.era>=5?{电子芯片:1}:{机械零件:1}
      if(monthly&&!takeStock(st,zMaint)){
        z.hp=Math.max(10,z.hp-12)
        continue
      }
      if(z.hp<=40)continue
    }
    const baseEff=(z.hp/100)*z.scale*scale
    if(z.kind==='farm_belt'||z.kind==='greenhouse'||z.kind==='vertical_farm'){
      const cycle=z.kind==='vertical_farm'?3:z.kind==='greenhouse'?5:7
      if((civ.day+z.id)%cycle!==0||(st.粮食??0)>=capacity*2)continue
      if((st.种子??0)<1&&takeStock(st,{粮食:2}))addCapped('种子',2)
      if(!takeStock(st,{种子:1,水:z.kind==='farm_belt'?4:2,...(z.kind==='vertical_farm'?{电力:4}:z.kind==='greenhouse'?{电力:2}:{})}))continue
      let zoneMechBonus=1
      if(freeTractors>0){
        const useT=Math.min(freeTractors,Math.max(1,z.scale))
        const fuelNeed=Math.max(1,Math.ceil(useT/2))
        if(takeStock(st,{燃油:fuelNeed})||takeStock(st,{电力:useT})){
          freeTractors-=useT
          zoneMechBonus+=Math.min(1.4,useT*0.28)
        }
      }
      if(freeRobots>0){
        const useR=Math.min(freeRobots,2)
        if(takeStock(st,{电力:useR})){
          freeRobots-=useR
          zoneMechBonus+=Math.min(0.8,useR*0.2)
        }
      }
      const eff=baseEff*zoneMechBonus
      const usedChemFert=takeStock(st,{化肥:2})
      const fert=usedChemFert?1.65:takeStock(st,{有机肥:2})?1.35:1
      if(usedChemFert){
        pollutionAdd+=1.5
        if(basin&&basin.humus>6)basin.humus=Math.max(6,basin.humus-1)
      }
      const ashMult=z.kind==='farm_belt'&&ashDays>0?0.6:1
      const soilPollMult=z.kind==='farm_belt'&&tc.env&&(tc.env.soil>=45||tc.env.water>=55)?Math.max(0.6,1-(Math.max(tc.env.soil,tc.env.water)-40)/130):1
      // Severe drought realistically slashes open-field yields (0.22x), while greenhouses/vertical farms buffer weather.
      const weatherMult=(z.kind==='farm_belt'?(c.event==='干旱'?0.22:c.event==='洪水'?0.45:1):1.1)*ashMult*soilPollMult
      const grain=Math.max(1,Math.round(7*eff*fert*weatherMult))
      const veg=Math.max(1,Math.round(3*eff*fert*weatherMult))
      const feed=Math.max(1,Math.round(4*eff*fert*weatherMult))
      addCapped('粮食',grain);addCapped('果蔬',veg);addCapped('饲料',feed)
      addCapped('纤维',Math.max(1,Math.round(2*eff*weatherMult)));addCapped('草药',Math.max(1,Math.round(1.4*eff)))
      if(grain>2)addCapped('种子',1)
      foodOut+=grain+veg
    }else if(z.kind==='pasture'||z.kind==='protein_lab'){
      if(z.kind==='protein_lab'){
        if(!takeStock(st,{电力:4,水:4}))continue
        let labBonus=1
        if(freeRobots>0&&takeStock(st,{电力:1})){freeRobots--;labBonus=1.25}
        const meat=Math.round(6*baseEff*labBonus),dairy=Math.round(4*baseEff*labBonus)
        addCapped('肉类',meat);addCapped('蛋奶',dairy)
        liveOut+=meat+dairy
        continue
      }
      let herd=z.livestock??16
      const need=Math.max(1,Math.ceil(herd/6))
      if(herd<=0){
        if(monthly&&(takeStock(st,{饲料:6,水:2})||takeStock(st,{粮食:6,水:2})))z.livestock=2
        continue
      }
      if(herd===1&&(monthly||(civ.day+z.id)%14===0)&&(takeStock(st,{饲料:4,水:2})||takeStock(st,{粮食:4,水:2}))){
        herd=2;z.livestock=2
      }
      if(!takeStock(st,{饲料:need,水:need})&&!takeStock(st,{粮食:need,水:need})){
        if((civ.day+z.id)%5===0)z.livestock=herd-1
        continue
      }
      const dairy=Math.floor(herd/4)
      const feedStock=(st.饲料??0)+(st.粮食??0)
      const maxHerd=Math.min(400,Math.max(16,120*z.scale))
      if((civ.day+z.id)%7===0&&herd>=2&&feedStock>=need*3)herd=Math.min(maxHerd,herd+Math.ceil(herd/6))
      const crowded=herd>160*z.scale||(r?.upkeep?.sewage??0)>65||(tc.env?.water??0)>=55||(tc.env?.air??0)>=65
      if(crowded&&herd>=10&&rng(map.seed+z.id*29,i,civ.day)<0.04){
        const treated=takeStock(st,{现代医药:1})||takeStock(st,{草药:2})
        const sickLoss=treated?Math.max(1,Math.floor(herd*0.03)):Math.max(2,Math.ceil(herd*0.12))
        herd=Math.max(2,herd-sickLoss)
        if(!treated)addCivLog(civ,civ.day,`${t.name}牧场爆发畜疫，损失 ${sickLoss} 只牲畜。`,'economy',z.p)
      }
      const feedCull=feedStock<need*3&&herd>4?Math.min(herd-4,Math.max(1,Math.ceil(herd*0.15))):0
      const demandCull=Math.min(Math.max(0,herd-8*z.scale),Math.max(0,Math.ceil((tc.demo.total/8-(st.肉类??0))/4)))
      const slaughter=Math.min(Math.max(0,herd-2),Math.max(demandCull,feedCull))
      z.livestock=herd-slaughter
      addStock(st,'肉类',slaughter*4);addCapped('蛋奶',dairy)
      addCapped('原皮羊毛',slaughter+Math.floor(herd/12))
      addCapped('有机肥',Math.ceil(herd/6))
      liveOut+=slaughter*4+dairy
    }else if(z.kind==='processing_park'){
      if(era>=3&&!takeStock(st,{电力:2}))continue
      let produced=false
      if((st.耐储食品??0)<capacity&&takeStock(st,{粮食:4,肉类:2})){addCapped('耐储食品',Math.round(7*scale));produced=true}
      if((st.布匹成衣??0)<capacity&&takeStock(st,{纤维:3})){addCapped('布匹成衣',Math.round(4*scale));produced=true}
      if((st.皮革制品??0)<capacity&&takeStock(st,{原皮羊毛:3})){addCapped('皮革制品',Math.round(4*scale));produced=true}
      if(era>=3&&(st.化肥??0)<capacity&&takeStock(st,{天然气:3,电力:2})){addCapped('化肥',Math.round(8*scale));produced=true}
      if(era>=3&&(st.现代医药??0)<capacity&&takeStock(st,{草药:2,化工火药:1})){addCapped('现代医药',Math.round(5*scale));produced=true}
      if(produced)activeParks++
    }
  }

  // Real facility-gated multi-line industry with ATOMIC base+recipe power deduction (0 underpowered output, 0 idle burn!).
  const extraActive=(c.city?.extra??[]).filter(e=>(e.hp??100)>0)
  const hasWorkshop=service(plan,c,plan.parcels[7]?.kind)>0||extraActive.some(e=>/作坊|工坊|磨坊|冶炼|机械|工厂|厂/.test(e.kind))
  const hasMechPlant=service(plan,c,'机械厂')>0||extraActive.some(e=>/机械厂|装配厂|自动化工厂|机甲工坊|自主机械工厂/.test(e.kind))
  const hasChemPlant=service(plan,c,'化工')>0||extraActive.some(e=>/化肥厂|炼油厂|火药工坊/.test(e.kind))||civ.facilities.some(f=>f.town===i&&f.hp>0&&f.kind==='refinery')
  // Data centers are NOT semiconductor wafer fabs!
  const hasElecPlant=service(plan,c,'电子')>0||extraActive.some(e=>/电子晶圆厂|芯片厂/.test(e.kind))
  const hasAutoPlant=extraActive.some(e=>/自动化工厂|自主机械工厂|机甲工坊/.test(e.kind))||(hasMechPlant&&hasElecPlant)
  const hasFoodPlant=service(plan,c,'食品加工')>0||extraActive.some(e=>e.kind==='食品加工厂')
  const hasAeroPlant=service(plan,c,'航天设施')>0||extraActive.some(e=>/轨道发射港|轨道船坞/.test(e.kind))
  // Era 3+ steel smelting requires an actual metallurgy/foundry facility, not a generic wooden workshop!
  const hasSmelter=service(plan,c,'冶炼厂')>0||hasMechPlant||extraActive.some(e=>/冶炼|铁匠|兵工厂|炼钢/.test(e.kind))||(era<=2&&hasWorkshop)
  const autoMult=1+Math.min(0.8,freeMachines*0.1+freeRobots*0.15)
  const smogIndCut=(tc.env?.aqi??0)>=82?0.7:1
  const canRunInd=tc.demo.adult>0&&c.event!=='洪水'&&(!r||(!r.companies[1].closed&&r.companies[1].staff>0))&&(era<=2||(st.电力??0)>=2)
  let basePowerPaid=era<=2
  const takeInd=(req:Partial<Record<string,number>>)=>{
    if(basePowerPaid)return takeStock(st,req)
    const combined:Partial<Record<string,number>>={...req,电力:(req.电力??0)+2}
    if(!takeStock(st,combined))return false
    basePowerPaid=true
    return true
  }
  // Emergency coal/charcoal blast-furnace steel smelting during Era 3+ blackouts (escapes Steel <-> Power Catch-22!):
  if(!canRunInd&&era>=3&&tc.demo.adult>0&&c.event!=='洪水'&&(!r||(!r.companies[1].closed&&r.companies[1].staff>0))&&
    (hasSmelter||hasWorkshop)&&(st.钢材??0)<8){
    if(takeStock(st,{铁矿:4,煤炭:3})||takeStock(st,{铁矿:4,木炭:4})){
      addCapped('钢材',Math.max(1,Math.round(3*scale)))
      addCapped('工业废料',1);pollutionAdd+=2
    }
  }
  if(canRunInd){
    if((st.砖瓦水泥??0)<capacity&&takeInd({石材:3,黏土砂石:3}))addCapped('砖瓦水泥',Math.round(6*scale*autoMult))
    const smelt=era<=1?{铁矿:4,木炭:2}:era===2?{铁矿:4,煤炭:2}:{铁矿:4,煤炭:2,电力:2}
    if(hasSmelter&&(st.钢材??0)<capacity&&takeInd(smelt)){addCapped('钢材',Math.max(1,Math.round(5*scale*autoMult*smogIndCut)));addCapped('工业废料',1);pollutionAdd+=1}
    if(era>=2&&(hasSmelter||hasWorkshop)&&(st.铜材线缆??0)<capacity&&takeInd({铜矿:3}))addCapped('铜材线缆',Math.round(4*scale*autoMult))
    if(era>=2&&(hasChemPlant||(era===2&&hasWorkshop))&&(st.化工火药??0)<capacity&&takeInd({煤炭:2,石材:1})){addCapped('化工火药',Math.round((hasChemPlant?6:3)*scale));pollutionAdd+=1}
    if(hasChemPlant&&era>=3&&(st.化肥??0)<capacity&&takeInd({天然气:2,电力:1}))addCapped('化肥',Math.round(8*scale))
    if(hasFoodPlant&&(st.耐储食品??0)<capacity&&takeInd({粮食:4,水:2}))addCapped('耐储食品',Math.round(8*scale))
    if((st.基础工具??0)<capacity&&takeInd({原木:2,钢材:1}))addCapped('基础工具',Math.round(4*scale))
    // Specialized industrial lines STRICTLY require their real built factories & full atomic base+recipe power!
    if(era>=3&&hasMechPlant&&(st.机械零件??0)<capacity&&takeInd({钢材:3,铜材线缆:2,电力:2}))addCapped('机械零件',Math.round(7*scale*autoMult))
    if(era>=4&&hasElecPlant&&(st.电子芯片??0)<capacity&&takeInd({稀土矿:2,铜材线缆:2,水:1,电力:4}))addCapped('电子芯片',Math.round(6*scale*autoMult))
    if((st.冷兵器甲胄??0)<capacity&&takeInd({钢材:2,原木:2,皮革制品:1}))addCapped('冷兵器甲胄',Math.round(4*scale))
    if(era>=2&&(st.热兵器弹药??0)<capacity&&takeInd({钢材:2,铜材线缆:1,化工火药:2}))addCapped('热兵器弹药',Math.round(5*scale))
    if(era>=4&&hasMechPlant&&(st.高能军备??0)<capacity&&takeInd({特种合金:2,电子芯片:2,高能晶胞:1}))addCapped('高能军备',Math.round(3*scale))
    if((st.甲壳??0)>=1&&(st.特种合金??0)<capacity&&takeInd({钢材:2})){
      addStock(st,'甲壳',-1);addCapped('特种合金',Math.round(4*scale))
    }else if(era>=4&&hasSmelter&&(st.特种合金??0)<capacity&&takeInd({钢材:3,稀土矿:2,电力:3})){
      addCapped('特种合金',Math.round(3*scale))
    }
    if((st.孢子??0)>=1&&((st.现代医药??0)<capacity||(st.有机肥??0)<capacity)&&takeInd({草药:1})){
      addStock(st,'孢子',-1);addCapped('现代医药',Math.round(6*scale));addCapped('有机肥',Math.round(6*scale))
    }
    if((st.晶核??0)>=1&&(st.高能晶胞??0)<capacity&&era>=4&&takeInd({})){
      addStock(st,'晶核',-1);addCapped('高能晶胞',Math.round(5*scale))
    }
    if((st.灵质??0)>=1&&(st.高能军备??0)<capacity&&era>=5&&takeInd({电子芯片:1})){
      addStock(st,'灵质',-1);addCapped('高能军备',Math.round(4*scale))
    }
    // Manufacture real capital equipment assets (strictly gated by mech/auto/aero factories!).
    if(era>=3&&hasMechPlant&&civ.day%7===i%7){
      const targetMachines=Math.min(12,2+era*2)
      if(assets.machines<targetMachines&&takeInd({钢材:4,机械零件:3,电力:2})){
        assets.machines++;addCapped('工业机械',1)
      }
      const targetTractors=Math.min(10,1+civ.zones.filter(z=>z.town===i&&z.kind==='farm_belt').length*2)
      if(assets.tractors<targetTractors&&takeInd({钢材:4,机械零件:2,铜材线缆:1})){
        assets.tractors++;addCapped('农业机械',1)
      }
      const targetTrucks=Math.min(8,1+Math.floor(era))
      if(assets.trucks<targetTrucks&&takeInd({钢材:4,机械零件:2})){
        assets.trucks++;addCapped('运输载具',1)
      }
      const targetLocos=Math.min(6,1+era-2)
      if(assets.locomotives<targetLocos&&takeInd({钢材:6,机械零件:3,铜材线缆:2})){
        assets.locomotives++;addCapped('运输载具',1)
      }
    }
    if(era>=5&&hasAutoPlant&&monthly&&assets.robots<10&&takeInd({特种合金:4,电子芯片:3,机械零件:2,电力:4})){
      assets.robots++
    }
    // Era 6 Aerospace: strictly requires built aerospace facility (`轨道发射港`/`轨道船坞`) to assemble spacecraft!
    if(era>=6&&monthly&&hasAeroPlant){
      if(assets.spacecraft<4&&takeInd({特种合金:8,电子芯片:6,高能晶胞:4})){
        assets.spacecraft++;addCapped('航天器',1)
        addCivLog(civ,civ.day,`${t.name}航天产线总装完成一艘轨道穿梭航天器。`,'economy',t.p)
      }
      if(ops.activeSpacecraft>0&&takeInd({高能晶胞:2,电子芯片:1})){
        assets.orbitalCollectors=Math.min(6,assets.orbitalCollectors+1)
        addCapped('稀土矿',12);addCapped('铁矿',14);addCapped('特种合金',6)
        addCivLog(civ,civ.day,`${t.name}航天器完成轨道采矿与太阳能阵部署，带回特种矿产。`,'energy',t.p)
      }
    }
  }

  if(td){
    // Apply only the net industrial consumption/production delta back to authoritative td.materials
    // so warehouse cap (capacity) NEVER truncates/destroys stored abyss materials!
    for(const k of Object.keys(materialNames) as MonsterMaterial[]){
      const delta=(st[materialNames[k]]??0)-matVisible[k]
      td.materials[k]=clamp(matBefore[k]+delta,0,400)
      st[materialNames[k]]=Math.min(capacity,td.materials[k])
    }
  }
  tc.powerGen=Math.round(powerGen)
  tc.powerDemand=expectedDemand
  tc.foodOutput=foodOut
  tc.livestockOutput=liveOut
  stepTownPollution(map,s,civ,tc,i,season,monthly,ashDays,pollutionAdd,activeParks)
  if(r){
    // Conserved dual-economy bridge: macro stock <-> classic civic ledger (including modern medicine & surplus power!).
    const bridge:[string,keyof typeof r.stock,number,number][]=[
      ['原木','木材',14,6],['钢材','钢材',10,4],['铁矿','矿砂',12,4],['基础工具','工具',10,4],
      ['煤炭','燃料',12,5],['木炭','燃料',12,4],['水','水',18,6],['鲜鱼','鱼',10,4],
      ['机械零件','零件',8,3],['草药','药材',8,3],['现代医药','药材',10,3],['纤维','纤维',10,4],['果蔬','果蔬',12,4],['有机肥','肥料',10,4]
    ]
    for(const [macroGood,civicGood,target,maxStep] of bridge){
      const curCivic=r.stock[civicGood]??0
      const curMacro=st[macroGood]??0
      if(curCivic<target&&curMacro>12){
        const move=Math.min(maxStep,target-curCivic,Math.floor((curMacro-12)/2))
        if(move>0&&adjust(s,i,{[civicGood]:move}))addStock(st,macroGood,-move)
      }else if(curMacro<6&&curCivic>target+8&&macroGood!=='现代医药'){
        const back=Math.min(maxStep,6-curMacro,Math.floor((curCivic-target)/2))
        if(back>0&&adjust(s,i,{[civicGood]:-back}))addStock(st,macroGood,back)
      }
    }
    // Conserved unified power bridge: feed surplus city grid electricity to classic rail/services
    // (only when macro stock exceeds demand + 12, never draining empty macro stock).
    const curCivicP=r.stock.电力??0,curMacroP=st.电力??0
    if(curCivicP<14&&curMacroP>tc.powerDemand+14){
      const pMove=Math.min(6,14-curCivicP,curMacroP-tc.powerDemand-12)
      if(pMove>0&&adjust(s,i,{电力:pMove}))addStock(st,'电力',-pMove)
    }
    if(c.stores<180){
      const grain=Math.min(st.粮食??0,12,Math.floor((foodOut+liveOut)/12))
      if(grain&&adjust(s,i,{粮食:grain}))addStock(st,'粮食',-grain)
    }
  }
}

function fundEnergyWork(s:Society,civ:CivState,a:number,b:number,kind:'power'|'pipeline',repair:boolean){
  const cost=repair?6:16
  const primary=kind==='power'
    ?(repair?{钢材:2,铜材线缆:2}:{钢材:6,铜材线缆:6,基础工具:2})
    :(repair?{钢材:3,机械零件:1}:{钢材:8,机械零件:2,基础工具:2})
  const fallback=kind==='power'
    ?(repair?{钢材:3}:{钢材:8,基础工具:2})
    :(repair?{钢材:4}:{钢材:10,基础工具:2})
  for(const town of [a,b]){
    const tc=civ.towns[town],reg=s.civic?.regions[town]
    if(!tc||!s.counts[town]?.people||!tc.demo.adult)continue
    if(reg&&(reg.companies[1].closed||reg.companies[1].staff<=0))continue
    if(s.civic&&(s.civic.cash[office(town)]??0)<cost)continue
    if(!takeStock(tc.stock,primary)&&!takeStock(tc.stock,fallback))continue
    if(s.civic&&!transfer(s.civic,office(town),firm(town,1),cost,repair?'抢修':'工程')){
      for(const [g,q] of Object.entries(fallback))addStock(tc.stock,g,q)
      continue
    }
    if(tc.econ&&cost>0){
      const yuan=cost*yuanPerMicroCoin(tc.econ.currencyEra)
      if(tc.econ.treasury>=yuan)recordEconProjectPayment(tc.econ,civ.day,'office',3,yuan,repair?`抢修跨城${kind==='power'?'电网':'油管'}`:`建设跨城${kind==='power'?'电网':'油管'}`)
    }
    return true
  }
  return false
}

function stepEnergyLinks(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,monthly:boolean){
  if(monthly){
    for(let idx=0;idx<map.links.length;idx++){
      const l=map.links[idx]
      if(l.sea||!s.counts[l.a].people||!s.counts[l.b].people)continue
      const eraA=townEra(abyss,l.a),eraB=townEra(abyss,l.b)
      if(Math.max(eraA,eraB)<3)continue
      const hasPower=civ.energyLinks.some(e=>e.link===idx&&e.kind==='power')
      if(!hasPower&&fundEnergyWork(s,civ,l.a,l.b,'power',false)){
        civ.energyLinks.push({id:civ.nextId++,kind:'power',from:l.a,to:l.b,link:idx,capacity:45+Math.max(eraA,eraB)*25,flow:0,hp:100,broken:false})
        addCivLog(civ,civ.day,`${map.towns[l.a].name}与${map.towns[l.b].name}架通跨城高压输电网。`,'energy',map.towns[l.a].p)
      }
      const hasPipe=civ.energyLinks.some(e=>e.link===idx&&e.kind==='pipeline')
      if(!hasPipe&&((civ.towns[l.a].stock.原油??0)>15||(civ.towns[l.b].stock.原油??0)>15)&&fundEnergyWork(s,civ,l.a,l.b,'pipeline',false)){
        civ.energyLinks.push({id:civ.nextId++,kind:'pipeline',from:l.a,to:l.b,link:idx,capacity:30,flow:0,hp:100,broken:false})
        addCivLog(civ,civ.day,`${map.towns[l.a].name}与${map.towns[l.b].name}铺设跨城输油管道。`,'energy',map.towns[l.a].p)
      }
    }
  }
  for(const e of civ.energyLinks){
    if(!s.counts[e.from].people||!s.counts[e.to].people){e.flow=0;continue}
    if(e.broken||e.hp<=0){
      e.flow=0;e.broken=true
      if(monthly&&e.hp<100&&fundEnergyWork(s,civ,e.from,e.to,e.kind,true)){
        e.hp=Math.min(100,e.hp+35)
        if(e.hp>=80){e.broken=false;addCivLog(civ,civ.day,`工程队修复了跨城${e.kind==='power'?'高压输电网':'输油管道'}。`,'energy',map.towns[e.from].p)}
      }
      continue
    }
    const ta=civ.towns[e.from],tb=civ.towns[e.to]
    if(!ta||!tb)continue
    const rel=townRelation(civ,e.from,e.to)
    if(rel.pact==='rivalry'){e.flow=0;continue}
    const effCap=rel.pact==='alliance'?Math.round(e.capacity*1.25):e.capacity
    const good=e.kind==='power'?'电力':'原油'
    const sa=ta.stock[good]??0,sb=tb.stock[good]??0
    const a=sa-(e.kind==='power'?ta.powerDemand:0),b=sb-(e.kind==='power'?tb.powerDemand:0)
    const diff=Math.trunc((a-b)/3)
    const move=clamp(diff,-Math.min(effCap,Math.max(0,b)),Math.min(effCap,Math.max(0,a)))
    e.flow=Math.abs(move)
    if(!move)continue
    if(e.kind==='power'){
      const sender=move>0?ta:tb,recv=move>0?tb:ta,sent=Math.abs(move)
      const loss=Math.max(0,Math.round(sent*(sender.grid?.lossPct??8)/100))
      addStock(sender.stock,good,-sent);addStock(recv.stock,good,Math.max(0,sent-loss))
    }else{
      addStock(ta.stock,good,-move);addStock(tb.stock,good,move)
    }
  }
  // Monthly railway track inspection & paid maintenance crew repairs (consumes steel/wood/cable/alloy + cash).
  if(monthly&&civ.railways?.length){
    for(const rl of civ.railways){
      if(rl.builtPct<100||rl.hp>=100)continue
      const edge=map.links[rl.link]
      if(!edge)continue
      const wasDown=rl.hp<=20
      const rCost:Partial<Record<string,number>>=rl.gauge==='maglev'?{特种合金:2,电子芯片:1}:rl.gauge==='electric'?{钢材:2,铜材线缆:1}:{钢材:2,原木:2}
      for(const ti of [edge.a,edge.b]){
        const tc=civ.towns[ti],reg=s.civic?.regions[ti]
        if(!tc||!s.counts[ti]?.people||(reg&&(reg.companies[1].closed||reg.companies[1].staff<=0)))continue
        if(payBuildCost(s,ti,tc.stock,rCost,8,undefined,civ)){
          rl.hp=Math.min(100,rl.hp+25)
          if(wasDown&&rl.hp>20)addCivLog(civ,civ.day,`养路工程队抢通了${map.towns[edge.a].name}↔${map.towns[edge.b].name}铁路干线。`,'economy',map.towns[ti].p)
          break
        }
      }
    }
  }
}

function payRenovation(s:Society,i:number,st:CivStock,cost:{primary:Partial<Record<string,number>>;fallback:Partial<Record<string,number>>;cash:number},civ?:CivState):boolean{
  const b=s.civic
  const hasStock=(req:Partial<Record<string,number>>)=>Object.entries(req).every(([k,v])=>!v||(st[k]??0)>=v)
  if(!hasStock(cost.primary)&&!hasStock(cost.fallback))return false
  const resolvedCiv=civ??boundSiteContext(s)?.civ
  const econ=resolvedCiv?.towns[i]?.econ
  const rate=econ?yuanPerMicroCoin(econ.currencyEra):0
  const yuanNeed=econ&&cost.cash>0?cost.cash*rate:0
  const day=resolvedCiv?.day??s.day
  let payer=office(i)
  let microPay=cost.cash
  if(b&&cost.cash>0&&(b.cash[payer]??0)<cost.cash){
    const bk=bank(i)
    const shortfall=cost.cash-(b.cash[payer]??0)
    if(canIssueMunicipalBond(s,i,shortfall)){
      const bond=contract(b,{town:i,kind:'债券',a:bk,b:office(i),sum:shortfall,rate:4,due:b.day+180})
      if(bond&&transfer(b,bk,office(i),shortfall,'市政债')){
        record(b,i,'发行市政更新专债 '+shortfall)
        if(econ)recordEconBondIssue(econ,day,shortfall*rate,'发行市政更新专债')
      }
    }
    if((b.cash[payer]??0)<cost.cash){
      const r=b.regions[i]
      const flushIdx=[2,0,5].find(j=>!r?.companies[j]?.closed&&(b.cash[firm(i,j)]??0)>=cost.cash+80)
      if(flushIdx!==undefined){
        payer=firm(i,flushIdx)
      }else if(econ&&econ.treasury>=yuanNeed){
        microPay=0
      }else return false
    }
  }
  const used=takeStock(st,cost.primary)?cost.primary:takeStock(st,cost.fallback)?cost.fallback:undefined
  if(!used)return false
  if(b&&microPay>0&&!transfer(b,payer,firm(i,1),microPay,payer===office(i)?'翻新':'联建翻新')){
    for(const [k,v] of Object.entries(used))if(v)addStock(st,k,v)
    return false
  }
  if(econ&&yuanNeed>0){
    const isOff=payer===office(i)
    const sec=isOff?3:Number(payer.split('_')[1]??2)
    if(isOff&&econ.treasury>=yuanNeed)recordEconProjectPayment(econ,day,'office',3,yuanNeed,'城市建筑更新翻新支出')
    else if(!isOff&&econ.firms[sec]&&econ.firms[sec].cash>=yuanNeed)recordEconProjectPayment(econ,day,'firm',sec,yuanNeed,'企业联建翻新支出')
  }
  return true
}

function renovateTownBuildings(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,tc:TownCivState,i:number,monthly:boolean){
  const era=townEra(abyss,i),city=s.counts[i].city,plan=map.layout.districts[i],r=s.civic?.regions[i]
  if(!city||era===0)return
  // Builder capacity scales with active industrial staff & machinery (weekly renovation, step-by-step per era).
  const canBuild=!r||(!r.companies[1].closed&&r.companies[1].staff>0)
  const staff=r?r.companies[1].staff:1
  const maxStep=canBuild?Math.min(4,Math.max(1,1+Math.floor(staff/3)+((tc.assetOps?.activeMachines??0)>=2?1:0))):0
  let upgraded=0
  // Prioritize workshop (parcel 7) & lowest-era housing/critical lots instead of fixed index 0.
  const order=city.levels.map((_,idx)=>idx).filter(k=>!lotRemoved(city,k)&&lotHp(city,k)>0)
  order.sort((a,b)=>{
    const ka=city.kinds?.[String(a)]??plan.parcels[a]?.kind??''
    const kb=city.kinds?.[String(b)]??plan.parcels[b]?.kind??''
    if(era>=3&&(a===7||b===7))return a===7?-1:1
    return buildingEraOf(ka)-buildingEraOf(kb)
  })
  for(const k of order){
    if(upgraded>=maxStep)break
    const cur=city.kinds?.[String(k)]??plan.parcels[k]?.kind
    if(!cur)continue
    const next=eraTargetKind(cur,era)
    if(!next||next===cur)continue
    const cost=renovationCostForEra(buildingEraOf(next))
    // Use continue (not break) so an expensive high-era lot doesn't block cheaper lower-era lots!
    if(!payRenovation(s,i,tc.stock,cost,civ))continue
    city.kinds=city.kinds??{}
    city.kinds[String(k)]=next
    upgraded++
  }
  for(const ex of city.extra??[]){
    if(upgraded>=maxStep+1||!canBuild)break
    if(ex.hp===0)continue
    const next=eraTargetKind(ex.kind,era)
    if(!next||next===ex.kind)continue
    const cost=renovationCostForEra(buildingEraOf(next))
    if(!payRenovation(s,i,tc.stock,cost,civ))continue
    ex.kind=next
    ex.level=Math.min(5,ex.level+1)
    upgraded++
  }
  if(upgraded>0){
    addCivLog(civ,civ.day,`${map.towns[i].name}按「${techEras[era].name}」标准循序翻新了 ${upgraded} 处城区建筑。`,'economy',map.towns[i].p)
  }
  // Prison upgrades step-by-step with real materials + cash.
  if(canBuild&&tc.gov.prison.era<era){
    const nextPEra=(tc.gov.prison.era+1) as TechEra
    const pCost=renovationCostForEra(nextPEra)
    if(payRenovation(s,i,tc.stock,pCost,civ)){
      tc.gov.prison.era=nextPEra
    }
  }
  // AgroZone era upgrades MUST go through paid construction queue; subtract pending upgrades so the last pasture is ALWAYS reserved!
  if(monthly&&(tc.queue?.length??0)<3){
    const pastureCount=civ.zones.filter(z=>z.town===i&&z.kind==='pasture'&&z.hp>0).length
    const pendingPastureUpgrades=(tc.queue??[]).filter(q=>q.category==='zone_upgrade'&&q.kind!=='pasture'&&civ.zones.some(z=>z.id===q.targetId&&z.town===i&&z.kind==='pasture')).length
    for(const z of civ.zones){
      if(z.town!==i||z.era>=era||z.hp<=0)continue
      if(tc.queue?.some(q=>q.category==='zone_upgrade'&&q.targetId===z.id))continue
      const targetKind:ZoneKind|undefined=z.kind==='farm_belt'&&era>=4?'greenhouse'
        :z.kind==='greenhouse'&&era>=5?'vertical_farm'
        :z.kind==='pasture'&&era>=5&&(pastureCount-pendingPastureUpgrades)>=2?'protein_lab':undefined
      if(!targetKind)continue
      const zSpec=zoneBuildSpecs[targetKind]
      const zuPaid:{payer?:string;paidCash?:number;paidYuan?:number}={}
      if(payBuildCost(s,i,tc.stock,zSpec.cost,zSpec.cash,zuPaid,civ)){
        tc.queue??=[]
        tc.queue.push({id:civ.nextId++,category:'zone_upgrade',kind:targetKind,p:z.p,era,progress:0,totalWork:zSpec.days,targetId:z.id,paidCost:{...zSpec.cost},paidCash:zuPaid.paidCash??zSpec.cash,paidYuan:zuPaid.paidYuan||undefined,paidPayer:zuPaid.payer})
        break
      }
    }
  }
  // Update pending renovation counter accurately.
  let due=0
  for(let k=0;k<city.levels.length;k++){
    if(lotRemoved(city,k)||lotHp(city,k)===0)continue
    const cur=city.kinds?.[String(k)]??plan.parcels[k]?.kind
    if(cur&&eraTargetKind(cur,era))due++
  }
  for(const ex of city.extra??[])if((ex.hp??100)>0&&eraTargetKind(ex.kind,era))due++
  tc.renovationDue=due
}

const vehicleFuel=(era:TechEra)=>era<=2?'饲料':era===3?'燃油':era===4?'电力':'高能晶胞'

function syncPower(map:Network,s:Society,tc:TownCivState,era:TechEra,civ:CivState){
  const i=tc.town,grid=s.civic?.regions[i].upkeep
  const batteries=civ.facilities.filter(f=>f.town===i&&f.kind==='battery_station'&&f.hp>0).length
  const storageCap=batteries*180
  const gState=tc.grid??={storage:0,storageCap,hospitalPowered:true,priorityCut:0,lossPct:era>=5?3:era===4?6:10}
  gState.storageCap=storageCap
  // Always clamp stored energy to current surviving battery capacity (preventing storage > storageCap after facility loss).
  gState.storage=Math.min(gState.storage,storageCap)
  gState.lossPct=era>=5?3:era===4?6:10
  // Charge battery storage from post-demand surplus power or discharge to buffer deficits.
  if(storageCap>0){
    const surplus=Math.max(0,(tc.stock.电力??0)-6)
    if(tc.powerDeficit===0&&surplus>0&&gState.storage<storageCap){
      const charge=Math.min(Math.floor(surplus*0.45)+1,storageCap-gState.storage,25)
      if(charge>0){addStock(tc.stock,'电力',-charge);gState.storage+=charge}
    }else if(tc.powerDeficit>0&&gState.storage>0){
      const discharge=Math.min(tc.powerDeficit,gState.storage)
      gState.storage-=discharge
      tc.powerDeficit-=discharge
    }
  }else gState.storage=0
  // Priority power shedding: protect hospital first if any electricity remains.
  const supplied=Math.max(0,tc.powerDemand-tc.powerDeficit)
  gState.hospitalPowered=tc.powerDemand===0||supplied>=Math.min(4,tc.powerDemand)||gState.storage>=2
  gState.priorityCut=tc.powerDeficit
  tc.gov.prison.powerLost=era>=4&&tc.powerDeficit>12
  tc.gov.drones=era>=4&&tc.powerDeficit<12?Math.max(2,Math.floor(Math.round(Math.sqrt(tc.demo.total))*.6)):0
  if(!grid)return
  if(tc.powerDemand&&tc.powerDeficit>=tc.powerDemand*.65)grid.blackout=true
  else delete grid.blackout
  grid.power=!grid.blackout&&grid.houses<95&&(tc.powerDemand>0||!!stock(s,i,'电力'))
  grid.signal=grid.power&&!!service(map.layout.districts[i],s.counts[i],'通信站')
  updateOutages(s,i)
}

function stepForcesAndGovernance(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,tc:TownCivState,i:number,monthly:boolean){
  const era=townEra(abyss,i),td=abyss?.towns[i],gov=tc.gov,f=tc.forces,st=tc.stock,t=map.towns[i]
  const popScale=Math.max(1,Math.round(Math.sqrt(tc.demo.total)))
  const warActive=!!(td?.underSiege||(td?.alert??0)>=35)
  const localGangs=civ.gangs.filter(g=>g.town===i&&g.members>0)
  const gangPower=localGangs.reduce((n,g)=>n+g.members,0)

  const foodStress=s.civic?.regions[i]?.food?.pressure??0
  syncPower(map,s,tc,era,civ)
  const availAdults=Math.max(0,tc.demo.adult)
  const maxForces=availAdults<=0?0:Math.min(availAdults,Math.floor(availAdults*(warActive?0.5:0.25)))
  gov.police=availAdults<=0?0:Math.min(Math.max(0,availAdults-maxForces),Math.max(1,Math.floor(popScale*(gov.regime==='martial_law'?0.9:0.55))))

  const blackout=!!s.civic?.regions[i]?.upkeep?.blackout
  const crimePush=Math.round(foodStress*0.45+(blackout?22:tc.powerDeficit>15?10:0)+(td?.refugees??0)*0.25+gangPower*0.7+gov.corruption*0.5-gov.police*1.2-gov.drones*2.2)
  gov.crimeRate=clamp(Math.round(gov.crimeRate*0.75+clamp(crimePush,2,95)*0.25),1,98)
  gov.order=clamp(100-gov.crimeRate+Math.min(18,gov.police+gov.drones)-Math.round(gov.corruption*0.4),5,100)
  const pollDislike=(tc.env?.aqi??0)>=60?1:0
  const powerPenalty=blackout?3:tc.powerDeficit>15?1:0
  // High taxes weigh on citizen approval (preventing AI from blindly maxing taxRate); fiscal AI balances treasury & taxRate.
  const taxPenalty=monthly&&gov.taxRate>=22?1:0
  gov.approval=clamp(gov.approval+(gov.order>60&&foodStress<10&&!pollDislike&&!powerPenalty?1:gov.order<35||foodStress>25||pollDislike?-2:0)-powerPenalty-taxPenalty-(gov.regime==='martial_law'?1:0),5,100)
  if(monthly&&s.civic){
    const treasury=s.civic.cash[office(i)]??0
    if(treasury<32&&(tc.renovationDue>0||(tc.env?.aqi??0)>=55)&&gov.approval>=42&&gov.taxRate<24){
      gov.taxRate=Math.min(24,gov.taxRate+2)
    }else if(treasury>=100&&gov.taxRate>12){
      gov.taxRate=Math.max(12,gov.taxRate-1)
    }
  }

  if(td?.underSiege||td?.curfew){
    gov.regime='martial_law';gov.rationing=true;gov.gunControl=false;gov.deathPenalty=true
  }else if(gangPower>gov.police*2.6&&gov.order<30){
    if(gov.regime!=='gang_rule'){
      gov.regime='gang_rule'
      addCivLog(civ,civ.day,`${t.name}治安崩坏，沦为黑帮实际控制的「${regimeNames.gang_rule}」！`,'crime',t.p)
    }
  }else{
    gov.regime=t.harbor&&gov.order>=50?'merchant_guild':'rule_of_law'
    gov.rationing=foodStress>25
    gov.gunControl=era>=1&&!warActive
    if(era>=4&&gov.regime==='rule_of_law'&&gov.order>=72)gov.deathPenalty=false
  }

  tc.citizenArmedPct=gov.gunControl?clamp(8+Math.floor(era*2),5,25):clamp(38+Math.floor(f.militia/2),25,75)

  // Real manpower & fiscal payroll constraints on standing army and militia (hard ceiling <= adult pool, zero when adult===0!).
  f.militia=maxForces<=0?0:Math.min(Math.floor(maxForces*0.55),Math.max(1,Math.round(popScale*(warActive?1.5:0.7))))
  const maxArmy=Math.max(0,maxForces-f.militia)
  const targetArmy=maxArmy<=0?0:Math.min(maxArmy,Math.max(1,Math.round(popScale*(warActive?1.3:0.65)*(gov.regime==='gang_rule'?0.3:1))))
  // Immediate hard manpower clamp when population collapses (never keep 29 soldiers with only 12 living adults!).
  if(f.army>maxArmy)f.army=maxArmy
  let payrollPaid=true
  if(monthly&&s.civic&&f.army>0){
    const milPay=Math.max(1,Math.floor(f.army/3))
    // Pay military payroll to a local garrison/adult resident when available, else local military logistics supplier (firm 2).
    const garrisonRow=s.registry?.rows.find(row=>row[3]===i&&row[5]>=0&&row[5]<=s.day&&s.day-row[1]>=18*365&&s.civic?.cash['r'+row[0]]!==undefined)
    const milPayee=garrisonRow?'r'+garrisonRow[0]:firm(i,2)
    payrollPaid=transfer(s.civic,office(i),milPayee,milPay,'军饷')
    if(!payrollPaid&&f.army>0)f.army=Math.max(0,f.army-1)
  }
  const recruitPace=!payrollPaid||f.rationSupply<=0?0:f.rationSupply>50&&f.morale>50?2:1
  f.army=f.army<targetArmy?Math.min(targetArmy,f.army+recruitPace):Math.max(targetArmy,f.army-1)
  f.army=Math.min(f.army,maxArmy)
  const spareCiv=Math.max(0,availAdults-f.army-f.militia-gov.police)
  f.adventurer=availAdults<=0?0:Math.min(spareCiv,Math.max(1,Math.round(popScale*0.45)))
  f.coalition=warActive&&era>=2&&availAdults>0?Math.min(spareCiv,Math.round(popScale*0.5)):0
  f.vigilante=(gov.order<45||warActive)&&availAdults>0?Math.min(spareCiv,Math.round(popScale*0.4)):0

  const vehNeed=era>=2?Math.max(1,Math.floor(f.army/6)):0
  const vehGood=era>=5?'高能军备':era>=3?'机械零件':'钢材'
  if(f.vehicles<vehNeed&&takeStock(st,{[vehGood]:2}))f.vehicles++

  const ammoGood=era<=1?'冷兵器甲胄':era<=4?'热兵器弹药':'高能军备'
  // Supply percentages track reserves. Refilling consumes real stock even in peace.
  const replenish=(level:number,cost:Record<string,number>,loss:number,alternate?:Record<string,number>)=>{
    const after=Math.max(0,level-(warActive?loss:0))
    if(after>=100)return after
    return takeStock(st,cost)||(alternate&&takeStock(st,alternate))?Math.min(100,after+8):after
  }
  f.ammoSupply=replenish(f.ammoSupply,{[ammoGood]:2},6)
  f.rationSupply=replenish(f.rationSupply,{耐储食品:2},7,{粮食:3})
  if(f.vehicles)f.fuelSupply=replenish(f.fuelSupply,{[vehicleFuel(era)]:2},6)
  f.morale=clamp(Math.round(50+gov.approval*0.3+(f.rationSupply>40?10:-15)-(payrollPaid?0:10)),15,100)

  const prisonCap=Math.max(4,Math.round((8+gov.prison.era*10)*(gov.prison.hp/100)))
  const maxPrisoners=Math.min(prisonCap*2,Math.max(4,Math.floor(tc.demo.adult*0.25)))
  const curInmates=gov.prison.inmates+gov.prison.lifeInmates+gov.prison.laborInmates
  if(rng(map.seed+91,i,civ.day)<gov.crimeRate/220){
    const severity=rng(map.seed+131,i,civ.day)
    let penalty:PenaltyKind='warn'
    if(severity<0.24)penalty='warn'
    else if(severity<0.46)penalty='fine'
    else if(severity<0.56)penalty='disbar'
    else if(severity<0.70)penalty='labor'
    else if(severity<0.85)penalty='prison'
    else if(severity<0.92)penalty='life'
    else if(severity<0.97)penalty='exile'
    else penalty=gov.deathPenalty?'death':'life'

    // Respect prison capacity & population ceiling (overflow minor sentences convert to fine/warning instead of infinite inmates).
    if((penalty==='prison'||penalty==='labor')&&curInmates>=maxPrisoners)penalty='fine'
    if(penalty==='fine'){
      // Fines must only be levied against actual offenders (e.g. discovered criminal gangs with illicit funds),
      // never by randomly deducting coins from an innocent micro-resident.
      const offenderGang=localGangs.find(g=>g.discovered&&g.funds>=4)
      if(offenderGang){
        offenderGang.funds=Math.max(0,offenderGang.funds-Math.min(6,offenderGang.funds))
      }else{
        penalty='warn'
      }
    }
    gov.penalties[penalty]++
    if(penalty==='labor'){gov.prison.laborInmates++;if(td)td.wall=Math.min(200,td.wall+1)}
    if(penalty==='prison')gov.prison.inmates++
    if(penalty==='life'&&curInmates<maxPrisoners)gov.prison.lifeInmates++
    if(penalty==='exile'){
      civ.exiles++
      if(tc.demo.total>s.counts[i].people&&tc.demo.adult>0){tc.demo.total--;tc.demo.adult--}
      const band=localGangs[0]
      if(band)band.members++
    }
    if(penalty==='death'){
      if(tc.demo.total>s.counts[i].people&&tc.demo.adult>0){tc.demo.total--;tc.demo.adult--;tc.demo.deaths++}
      if(gov.regime==='martial_law'&&rng(map.seed+173,i,civ.day)<0.18){
        gov.approval=Math.max(10,gov.approval-12)
        addCivLog(civ,civ.day,`${t.name}戒严极刑跳过复审酿成冤案，引发市民抗议。`,'law',t.p)
      }
    }
  }

  const totalInmates=gov.prison.inmates+gov.prison.lifeInmates+gov.prison.laborInmates
  if(totalInmates>0){
    const rations=Math.ceil(totalInmates/6)
    const fed=takeStock(st,{粮食:rations,水:rations})||takeStock(st,{耐储食品:rations,水:rations})
    const crowdedPenalty=totalInmates>prisonCap?3:0
    let upkeepPenalty=0
    if(monthly&&s.civic){
      const guardCost=Math.max(1,Math.ceil(totalInmates/4))
      // Pay prison ration/operating upkeep to local supply merchant firm (firm 2), NEVER self-transferring office(i)===firm(i,3)!
      if(!transfer(s.civic,office(i),firm(i,2),guardCost,'狱政经费'))upkeepPenalty=5
    }
    gov.prison.security=clamp(gov.prison.security+(fed?1:-4)-crowdedPenalty-upkeepPenalty,20,95)
  }

  if(monthly&&(gov.prison.inmates>0||gov.prison.laborInmates>0)){
    const released=Math.max(1,Math.floor(gov.prison.inmates*0.22))
    gov.prison.inmates=Math.max(0,gov.prison.inmates-released)
    if(gov.prison.laborInmates>0)gov.prison.laborInmates=Math.max(0,gov.prison.laborInmates-1)
  }

  if(monthly&&gov.crimeRate>=22&&localGangs.length<2&&civ.gangs.length<16){
    const used=reservedSites(s,{civ})
    const kind:GangKind=gov.rationing||warActive?'smuggler':rng(map.seed+211,i,civ.day)<0.55?'bandit':'street'
    const gp=findOutskirtsTile(map,map.seed+civ.nextId*37,i,used,'红砖监狱',kind==='street'?8:15,kind==='street'?16:30)
    const id=civ.nextId++
    const name=naturalGangName(map.seed,id,kind)
    civ.gangs.push({
      id,name,kind,town:i,p:gp,era,members:6+Math.floor(gov.crimeRate/8),
      weapons:4+era*2,vehicles:era>=3?1:0,funds:40,hp:100,
      discovered:gov.order>=55||gov.drones>0,notoriety:18,raidedDay:0
    })
    addCivLog(civ,civ.day,`${t.name}周边滋生地下势力「${name}」（${gangKindNames[kind]}）。`,'crime',gp)
  }
  for(const g of localGangs){
    g.era=Math.max(g.era,era) as TechEra
    if(!g.discovered&&rng(map.seed+g.id,i,civ.day)<(gov.police+gov.drones*2)/90){
      g.discovered=true
      addCivLog(civ,civ.day,`${t.name}巡警探明了「${g.name}」的隐蔽据点。`,'law',g.p)
    }
    if(gov.order<50&&monthly){g.members=Math.min(80,g.members+2);g.funds+=15;if(era>=3&&g.vehicles<4)g.vehicles++}
    else if(gov.order>78&&monthly&&g.members>0){g.members=Math.max(0,g.members-1)}
  }
}

type FieldWorld=Pick<World,'seed'|'society'|'abyss'|'civ'|'time'|'bag'|'home'|'job'|'aiOrder'|'aiPlan'|'built'|'events'|'weather'|'clock'|'stamp'>

function availableVehicles(civ:CivState,i:number){
  const used=civ.units.reduce((n,u)=>n+(u.town===i&&u.faction==='civil'?u.vehicles:0),0)
  return Math.max(0,civ.towns[i].forces.vehicles-used)
}

function dispatchPatrol(w:FieldWorld,map:Network,civ:CivState,i:number,now:number){
  const tc=civ.towns[i],{gov,stock}=tc
  const staff=Math.min(gov.police,tc.demo.adult,w.society.counts[i].people)
  if(staff<2||civ.units.length>=36||civ.units.some(u=>u.kind==='patrol'&&u.town===i))return
  const armed=Math.min(3,Math.ceil(staff/3)),era=townEra(w.abyss,i)
  const meal=stock.耐储食品?'耐储食品':'粮食'
  if(!stock[meal]||!stock.水)return
  const fromP=patrolPost(map,w,i),strength=24+armed*4+era*12
  const u:FieldUnit={
    id:civ.nextId,kind:'patrol',name:`${map.towns[i].name}巡防警队`,faction:'civil',town:i,mission:'patrol',era,
    fromP,toP:fromP,p:fromP,progress:0,speed:.09,strength,maxStrength:strength,morale:82,armed,
    vehicles:0,supplies:100,fuel:0,state:'moving',bornAt:now,stepAt:now
  }
  if(!patrolLeg(map,w,u)||!takeStock(stock,{[meal]:1,水:1}))return
  if(era>=2&&availableVehicles(civ,i)>0&&takeStock(stock,{[vehicleFuel(era)]:1})){
    u.vehicles=1;u.fuel=100
    u.drone=era>=4&&gov.drones>0
  }
  u.pace=fieldPace(u,calendar(w).sky)
  civ.nextId++
  civ.units.push(u)
}

function spawnUnit(civ:CivState,spec:Omit<FieldUnit,'id'|'p'|'progress'|'bornAt'|'state'> & {state?:FieldUnit['state']},nowMs:number){
  if(civ.units.length>=36)return undefined
  if(spec.faction==='civil'&&(spec.kind==='army'||spec.kind==='adventurer')){
    const team=provisionTeam(civ,spec.town,spec.era)
    if(!team)return
    spec.vehicles=team.vehicles
    spec.fuel=team.fuel
  }
  const u:FieldUnit={
    ...spec,id:civ.nextId++,p:spec.fromP,progress:0,
    state:spec.state??'moving',bornAt:nowMs
  }
  civ.units.push(u)
  return u
}

function provisionTeam(civ:CivState,i:number,era:TechEra,goods?:{good:string;qty:number}){
  if(civ.units.length>=36)return
  const stock=civ.towns[i].stock,energy=vehicleFuel(era)
  const vehicles=era>=2&&availableVehicles(civ,i)>0&&stock[energy]?1:0
  const cost:CivStock={[stock.耐储食品?'耐储食品':'粮食']:1,水:1}
  if(vehicles)cost[energy]=1
  const qty=goods?Math.min(goods.qty,vehicles?18:6):0
  if(goods)cost[goods.good]=(cost[goods.good]??0)+qty
  if(!takeStock(stock,cost))return
  return {vehicles,fuel:vehicles*100,qty}
}

function dispatchGoods(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,order:{from:number;to:number;good:string;qty:number;now:number}){
  const {from,to,good,now}=order,era=townEra(abyss,from)
  if(order.qty<=0||[from,to].some(i=>!s.counts[i].people||abyss?.towns[i]?.fallen||s.counts[i].event==='洪水')||civ.units.some(u=>u.kind==='caravan'&&u.town===from))return
  if(townRelation(civ,from,to).pact==='rivalry')return
  if(!map.links.some(l=>!l.sea&&(l.a===from&&l.b===to||l.a===to&&l.b===from)))return
  const team=provisionTeam(civ,from,era,order)
  if(!team)return
  const {vehicles,fuel,qty}=team
  spawnUnit(civ,{
    kind:'caravan',name:map.towns[from].name+'武装商队',faction:'civil',town:from,targetTown:to,mission:'trade',era,
    fromP:map.towns[from].p,toP:map.towns[to].p,speed:0.075+era*0.028,
    strength:32+era*18,maxStrength:32+era*18,morale:78,armed:4+era*2,vehicles,
    supplies:100,fuel,cargo:{[good]:qty}
  },now)
  return qty
}

function dispatchSettlers(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,{i,now,host}:{i:number;now:number;host?:SiteContext}){
  const tc=civ.towns[i],d=tc.demo,t=map.towns[i],era=townEra(abyss,i)
  const macroAvail=Math.min(10,d.adult,Math.max(0,d.total-s.counts[i].people))
  const canRelocate=macroAvail<4&&s.counts[i].people>=36
  if(!s.civic||!s.counts[i].people||(macroAvail<4&&!canRelocate)||civ.units.length>=36||civ.units.some(u=>u.town===i&&u.mission==='migrate'))return
  // Atomic pre-check: verify destination AND >=4 eligible settlers BEFORE consuming food/water or mutating registry!
  if(macroAvail<4&&!canRelocateAdults(s,i,4))return
  const hazards=abyss?.sites.filter(st=>st.surface).map(st=>st.p)??[]
  const siteCtx:SiteContext=host?{...host,civ}:{civ}
  const dest=campSite(map,s,i,civ.day,hazards,siteCtx)
  if(dest===undefined)return
  const team=provisionTeam(civ,i,era)
  if(!team)return
  const settlers=macroAvail>=4?macroAvail:relocateAdults(s,i,4,4)
  if(settlers<4)return
  const group=spawnUnit(civ,{
    kind:'refugee',name:t.name+'迁徙队',faction:'civil',town:i,mission:'migrate',era,settlers,
    fromP:t.p,toP:dest,speed:0.055+era*0.015,strength:22,maxStrength:22,morale:68,
    armed:Math.max(2,tc.forces.vigilante),vehicles:team.vehicles,supplies:80,fuel:team.fuel
  },now)
  if(group){d.total=Math.max(s.counts[i].people,d.total-settlers);d.adult=Math.max(0,d.adult-settlers);civ.totalMacroPop-=settlers}
  return group
}

function spawnDailyFieldUnits(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,nowMs:number){
  for(let i=0;i<civ.towns.length;i++){
    const tc=civ.towns[i],t=map.towns[i],era=townEra(abyss,i),td=abyss?.towns[i]
    if(!s.counts[i].people)continue

    if(rng(map.seed+301,i,civ.day)<0.45){
      const links=map.links.filter(l=>!l.sea&&(l.a===i||l.b===i))
      if(links.length){
        const goods=civGoods.filter(g=>g!=='电力'&&g!=='工业废料'&&!Object.values(materialNames).some(n=>n===g))
        const essentials=new Set(['粮食','水','草药','现代医药','基础工具','煤炭','燃油','饲料'])
        const offset=Math.abs(map.seed+i*7+civ.day)%goods.length
        const linkOffset=Math.abs(map.seed+i*13+civ.day)%links.length
        let bestTo=-1,good='',bestGap=5,bestScore=5
        for(let li=0;li<links.length;li++){
          const link=links[(linkOffset+li)%links.length]
          const to=link.a===i?link.b:link.a
          if(!s.counts[to].people||abyss?.towns[to]?.fallen)continue
          const dest=civ.towns[to].stock
          const rel=townRelation(civ,i,to)
          if(rel.pact==='rivalry')continue
          for(let k=0;k<goods.length;k++){
            const candidate=goods[(offset+k)%goods.length]
            // Unify in-transit reservations across BOTH armed caravans (u.cargo) and regular transit (line.bulk)!
            const inTransit=(s.civic?.lines.reduce((n,l)=>n+(l.to===to&&!l.withdrawing?(l.bulk?.[candidate]??0):0),0)??0)
              +civ.units.reduce((n,u)=>n+(u.mission==='trade'&&u.state==='moving'&&u.targetTown===to?(u.cargo?.[candidate]??0):0),0)
            const diff=(tc.stock[candidate]??0)-((dest[candidate]??0)+inTransit)
            if(diff<=5)continue
            const priority=(essentials.has(candidate)&&(dest[candidate]??0)<15?20:0)+(rel.pact==='trade'||rel.pact==='alliance'?12:0)
            const score=diff+priority
            if(score>bestScore){bestTo=to;good=candidate;bestGap=diff;bestScore=score}
          }
        }
        if(bestTo>=0&&good){
          const rel=townRelation(civ,i,bestTo)
          const batch=rel.pact==='alliance'?Math.min(24,Math.floor(bestGap/2)):Math.min(18,Math.floor(bestGap/3))
          dispatchGoods(map,s,abyss,civ,{from:i,to:bestTo,good,qty:batch,now:nowMs})
        }
      }
    }
    const discoveredGang=civ.gangs.find(g=>g.town===i&&g.discovered&&g.members>0&&!civ.units.some(u=>u.mission==='raid_gang'&&u.targetId===g.id))
    if(discoveredGang&&tc.gov.order<85&&tc.forces.army>=2){
      spawnUnit(civ,{
        kind:'army',name:`${t.name}扫黑缉捕军`,faction:'civil',town:i,targetId:discoveredGang.id,mission:'raid_gang',era,
        fromP:t.p,toP:discoveredGang.p,speed:0.095+era*0.025,
        strength:48+tc.forces.army*4+era*24,maxStrength:48+tc.forces.army*4+era*24,
        morale:tc.forces.morale,armed:tc.forces.army,vehicles:availableVehicles(civ,i),
        supplies:tc.forces.rationSupply,fuel:tc.forces.fuelSupply
      },nowMs)
    }

    if(abyss){
      const besiegedIdx=abyss.towns.findIndex((o,idx)=>idx!==i&&o.underSiege&&!o.fallen&&townRelation(civ,i,idx).pact!=='rivalry')
      if(besiegedIdx>=0&&!td?.underSiege&&!civ.units.some(u=>u.town===i&&u.mission==='reinforce'&&u.targetTown===besiegedIdx)){
        const allied=townRelation(civ,i,besiegedIdx).pact==='alliance'
        const baseStr=Math.round((70+tc.forces.army*6+era*34)*(allied?1.25:1))
        spawnUnit(civ,{
          kind:'army',name:`${t.name}${allied?'盟军援城军':'援城远征军'}`,faction:'civil',town:i,targetTown:besiegedIdx,mission:'reinforce',era,
          fromP:t.p,toP:map.towns[besiegedIdx].p,speed:0.1+era*0.03,
          strength:baseStr,maxStrength:baseStr,
          morale:Math.min(100,tc.forces.morale+(allied?12:0)),armed:tc.forces.army+tc.forces.coalition,vehicles:availableVehicles(civ,i),
          supplies:tc.forces.rationSupply,fuel:tc.forces.fuelSupply
        },nowMs)
      }

      const activeNest=td&&!td.fallen&&!td.underSiege&&abyss.day-td.lastExpedition>=7&&
        td.roles.adventurer+td.roles.soldier>=3&&td.arsenal>=8&&
        abyss.sites.find(site=>(site.surface||site.discovered)&&distance(site.p,t.p)<140&&
          hostileGroups(abyss,site.id,i).length)
      if(activeNest&&!civ.units.some(u=>u.town===i&&(u.mission==='purge_nest'||u.mission==='explore_nest'))){
        const isArmy=activeNest.surface||era>=2
        const squad=spawnUnit(civ,{
          kind:isArmy?'army':'adventurer',name:isArmy?`${t.name}清剿远征军`:`${t.name}冒险者小队`,
          faction:'civil',town:i,targetId:activeNest.id,mission:isArmy?'purge_nest':'explore_nest',era,
          fromP:t.p,toP:activeNest.p,speed:0.09+era*0.028,
          strength:(isArmy?64:38)+tc.forces.adventurer*5+era*26,maxStrength:(isArmy?64:38)+tc.forces.adventurer*5+era*26,
          morale:80,armed:tc.forces.adventurer+(isArmy?tc.forces.army:0),vehicles:isArmy?availableVehicles(civ,i):0,
          supplies:tc.forces.rationSupply,fuel:tc.forces.fuelSupply
        },nowMs)
        if(squad)td.lastExpedition=abyss.day
      }
    }

    const boomOverflow=tc.demo.total>tc.demo.capacity*0.92&&tc.demo.stage>=2
    const refugeeRush=!!(td?.underSiege||(td?.refugees??0)>=15)
    if((boomOverflow||refugeeRush)&&rng(map.seed+409,i,civ.day)<0.35)dispatchSettlers(map,s,abyss,civ,{i,now:nowMs})
  }

  for(const g of civ.gangs){
    if(!s.counts[g.town].people||g.members<=0||civ.units.some(u=>u.kind==='bandit'&&u.targetId===g.id))continue
    if(rng(map.seed+503,g.id,civ.day)<0.38){
      const tc=civ.towns[g.town]
      const jailbreak=tc.gov.prison.powerLost&&(tc.gov.prison.inmates+tc.gov.prison.lifeInmates)>0
      const targetCaravan=civ.units.find(u=>u.kind==='caravan'&&distance(u.p,g.p)<90)
      const dest=jailbreak?tc.gov.prison.p:targetCaravan?targetCaravan.p:map.towns[(g.town+1)%map.towns.length].p
      spawnUnit(civ,{
        kind:'bandit',name:jailbreak?`${g.name}劫狱队`:g.kind==='smuggler'?`${g.name}黑市走私队`:`${g.name}劫掠队`,
        faction:'gang',town:g.town,targetId:g.id,mission:jailbreak?'jailbreak':g.kind==='smuggler'?'smuggle':'ambush',
        era:g.era,fromP:g.p,toP:dest,speed:0.095+g.era*0.022,
        strength:20+g.members*3+g.weapons*2,maxStrength:20+g.members*3+g.weapons*2,
        morale:70,armed:g.weapons,vehicles:g.vehicles,supplies:80,fuel:80
      },nowMs)
    }
  }

  if(abyss&&abyss.stage!=='dormant'&&abyss.stage!=='gestation'){
    for(const site of abyss.sites){
      if(!site.surface)continue
      const grp=abyss.groups.find(g=>g.siteId===site.id&&g.pop>=8&&g.dormantUntil<=abyss.day)
      if(!grp||civ.units.some(u=>u.kind==='monster_raid'&&u.targetId===grp.id))continue
      if(wet(terrain(map.seed,site.p))||!passable(terrain(map.seed,site.p),[]))continue
      let bestTown=0,bestD=Infinity
      for(let ti=0;ti<map.towns.length;ti++){
        if(!s.counts[ti].people||abyss.towns[ti].fallen||abyss.towns[ti].truceWith===grp.faction)continue
        const d=distance(site.p,map.towns[ti].p)
        if(d<bestD){bestD=d;bestTown=ti}
      }
      if(bestD>180||rng(map.seed+607,grp.id,civ.day)>=0.32)continue
      const power=Math.round(grp.pop*2.4+grp.tier*16)
      spawnUnit(civ,{
        kind:'monster_raid',name:grp.name,faction:'monster',town:bestTown,targetTown:bestTown,targetId:grp.id,
        mission:'siege',era:0,fromP:site.p,toP:map.towns[bestTown].p,speed:0.085,
        strength:power,maxStrength:power,morale:90,armed:grp.pop,vehicles:0,supplies:100,fuel:100,clade:grp.clade
      },nowMs)
    }
  }
}

function neighborTownOf(map:Network,ti:number,seed:number,salt:number):number{
  const linked=map.links.filter(l=>l.a===ti||l.b===ti).map(l=>l.a===ti?l.b:l.a)
  if(linked.length)return linked[Math.floor(rng(seed,salt,ti+1)*linked.length)]
  return (ti+1)%Math.max(1,map.towns.length)
}

function makeButterflySpark(
  map:Network,abyss:AbyssState|undefined,civ:CivState,
  w:(Pick<World,'seed'|'home'>&Partial<Pick<World,'job'|'harvest'|'depth'|'time'>>)|undefined,
  ti:number,nx:number,ny:number
):{originKind:ButterflyChain['originKind'];step:ButterflyStep}{
  const t=map.towns[ti],era=townEra(abyss,ti),other=map.towns[neighborTownOf(map,ti,map.seed,civ.day)]
  const petP=w&&petOnLand(w)
  const petNear=petP!==undefined&&distance(petP,t.p)<=36
  if(petNear&&nx>0.58){
    const act=w?.job?.act??'visit'
    const petPool:[ChaosDomain,string,string][]=[
      ['market','一笔随手交易被听岔',`企鹅在${t.name}顺手换货时的一句随口闲聊，被集市摊主当成内部行情传开。`],
      ['route','路边拾物碰倒了指路牌',`企鹅在${t.name}郊外${act==='wood'?'伐木':'散步'}时无意碰歪路口木牌，后续车队开始走岔。`],
      ['tech','随手带回的怪石进了工坊',`企鹅带进${t.name}的几块杂矿被学徒当成样品倒进炉子，炉火忽然泛出异色。`]
    ]
    const [domain,title,effect]=petPool[Math.floor(ny*petPool.length)%petPool.length]
    return {originKind:'pet',step:{day:civ.day,town:ti,domain,p:t.p,title,effect}}
  }
  const pool:[ButterflyChain['originKind'],ChaosDomain,string,string][]=[
    ['wildlife',era>=3?'grid':'supply',era>=3?'野猫钻进变电站碰跳主闸':'野鸭卡住水车进水闸',era>=3?`一只流浪野猫钻进${t.name}配电棚碰跳主闸，周边电压骤晃。`:`一群野鸭在${t.name}河道卡死水车闸门，磨坊与作坊被迫停转半日。`],
    ['npc','supply','邮差装反了两城调货信封',`粗心邮差把${t.name}与${other.name}的物资调拨单装反了信封，货栈按错单连夜装车。`],
    ['npc','market','账房先生多点了一位小数点',`${t.name}商行账房核对库存时误把小数点点偏一位，集市顿时人心浮动。`],
    ['npc','tech','学徒把两桶废料倒混进熔炉',`${t.name}工坊学徒手滑把工业废料混进炉渣，意外烧出一块反常坚硬的试样。`],
    ['npc','geo','矿工偏挖三尺打通旧风道',`${t.name}矿工喝迷糊掘偏三尺，撬开一道多年封存的地下旧裂隙。`],
    ['wildlife','route','耕牛受惊撞翻桥头粮车',`一头受惊的耕牛冲上${t.name}山口撞翻货车与路牌，干道顿时堵成一团。`],
    ['infra','market','粮仓屋檐漏水打湿三袋样品',`${t.name}粮仓夜里漏水打湿门口几袋陈粮，路人误以为全仓霉变四处传话。`],
    ['wildlife',era>=4?'grid':'ecology',era>=4?'候鸟撞断路口通信塔线缆':'松鼠啃断山腰传信绳',era>=4?`南迁候鸟群掠过${t.name}撞断中继缆线，城郊信号与自动巡检短暂失灵。`:`几只松鼠啃断${t.name}山腰的报汛拉绳，误触发了半城警钟。`]
  ]
  const pick=pool[Math.floor((nx*17+ny*31+ti)%pool.length)]
  return {originKind:pick[0],step:{day:civ.day,town:ti,domain:pick[1],p:t.p,title:pick[2],effect:pick[3]}}
}

function freePrisoners(prison:GovernanceState['prison'],limit:number){
  const regular=Math.min(limit,prison.inmates),life=Math.min(limit-regular,prison.lifeInmates)
  prison.inmates-=regular;prison.lifeInmates-=life
  return regular+life
}
function applyChaosHop(
  map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,
  ti:number,domain:ChaosDomain,intensity:1|2|3,nx:number,ny:number,nowMs:number
):ButterflyStep{
  const t=map.towns[ti],tc=civ.towns[ti],era=townEra(abyss,ti),td=abyss?.towns[ti]
  const lucky=ny>0.74
  if(domain==='grid'){
    const link=civ.energyLinks.find(e=>!e.broken&&(e.from===ti||e.to===ti))
    if(link&&!lucky){
      link.hp=Math.max(0,link.hp-55)
      if(link.hp<=20){link.broken=true;link.flow=0}
      if(link.kind==='pipeline')return {day:civ.day,town:ti,domain,p:t.p,title:'跨城输油管受损',effect:t.name+'附近的输油管受损，工程队需要检修管道。'}
      tc.powerDeficit=Math.min(tc.powerDemand,tc.powerDeficit+14*intensity)
      syncPower(map,s,tc,era,civ)
      return {day:civ.day,town:ti,domain,p:t.p,title:'跨城电网连锁跳闸',effect:`扰动顺着线路波及${t.name}，跨城高压电网受损跳闸，局部断电停摆。`}
    }
    const backup=lucky&&s.civic?Math.min(18*intensity,tc.powerDeficit,Math.max(0,stock(s,ti,'电力')-1)):0
    if(backup&&adjust(s,ti,{电力:-backup}))tc.powerDeficit-=backup
    if(!lucky)tc.powerDeficit=Math.min(tc.powerDemand,tc.powerDeficit+10*intensity)
    syncPower(map,s,tc,era,civ)
    return {day:civ.day,town:ti,domain,p:t.p,title:lucky?'城区配电抢修':'城区配电波动停机',effect:lucky?
      (backup?t.name+'接入 '+backup+' 单位本地备用电力。':t.name+'检修了线路，未动用备用电力。'):t.name+'的配电线路出现故障。'}
  }
  if(domain==='supply'||domain==='market'){
    const market=domain==='market',peer=neighborTownOf(map,ti,map.seed,civ.day+(market?5:3))
    const inbound=market&&lucky,from=inbound?peer:ti,to=inbound?ti:peer
    const good=market?(lucky?'耐储食品':'粮食'):era>=3?'钢材':era>=2?'煤炭':'粮食'
    const available=civ.towns[from].stock[good]??0
    const qty=Math.min(market?10:24*intensity,Math.floor(available*.45))
    const sent=dispatchGoods(map,s,abyss,civ,{from,to,good,qty,now:nowMs})
    if(market&&!lucky){
      const food=s.civic&&provisions(s.civic.regions[ti])
      if(food)food.pressure=Math.min(rules.food.maxPressure,food.pressure+14*intensity)
      tc.gov.crimeRate=clamp(tc.gov.crimeRate+9*intensity,1,98)
    }
    return {day:civ.day,town:ti,domain,p:t.p,title:market?'集市行情波动':'商路物资调度',
      effect:sent?`${map.towns[from].name}的商队带着 ${sent} 份${good}启程前往${map.towns[to].name}。`:
        `${t.name}的调运计划因库存或运力不足暂缓。`}
  }
  if(domain==='tech'){
    if(td){
      const nextNeed=techEras[td.techEra+1]?.needPoints??0
      const step=nextNeed?Math.max(1,Math.min(12,Math.round(nextNeed*(0.02+intensity*0.01)))):0
      const delta=lucky||nx>0.38?step:-Math.max(1,Math.round(step*0.6))
      const change=td.fallen||!s.counts[ti].people||!step?0:changeResearch(td,delta)
      if(!change)return {day:civ.day,town:ti,domain,p:t.p,title:'试验线索留待复核',effect:`${t.name}本次未改变研发进度。`}
      return {day:civ.day,town:ti,domain,p:t.p,title:delta>0?'工坊偶得意外工艺突破':'试验失误拖慢科研步伐',effect:delta>0?`${t.name}从那次小意外里摸出新工艺，科研积累大幅跃进。`:`${t.name}盲目跟风改动产线导致返工，本轮研发进度小幅受挫。`}
    }
    addStock(tc.stock,'机械零件',8*intensity)
    return {day:civ.day,town:ti,domain,p:t.p,title:'手工作坊试出巧法',effect:`${t.name}匠人顺势改良了工具配比，产能小幅攀升。`}
  }
  if(domain==='order'){
    const gang=civ.gangs.find(g=>g.town===ti&&g.members>0)
    if(lucky&&gang){
      const caught=Math.min(gang.members,Math.max(2,Math.floor(gang.members*0.45)))
      gang.members-=caught
      tc.gov.prison.inmates+=caught;tc.gov.order=clamp(tc.gov.order+12,5,100)
      return {day:civ.day,town:ti,domain,p:gang.p,title:'堵路误抓一窝黑帮',effect:`「${gang.name}」趁乱撤离却堵在路障前，被赶来的${t.name}巡警撞个正着、押走 ${caught} 人！`}
    }
    tc.gov.order=clamp(tc.gov.order-14*intensity,5,100)
    tc.gov.approval=clamp(tc.gov.approval-10*intensity,5,100)
    tc.gov.crimeRate=clamp(tc.gov.crimeRate+12*intensity,1,98)
    if(tc.gov.prison.powerLost&&(tc.gov.prison.inmates+tc.gov.prison.lifeInmates)>0&&!civ.gangs.some(g=>g.town===ti&&g.members>0)){
      const freed=freePrisoners(tc.gov.prison,5)
      const id=civ.nextId++,gp=findOutskirtsTile(map,map.seed+id*41,ti,reservedSites(s,{civ}),'红砖监狱',12,28)
      const gName=naturalGangName(map.seed,id,'bandit')
      civ.gangs.push({id,name:gName,kind:'bandit',town:ti,p:gp,era,members:freed,weapons:0,vehicles:0,funds:0,hp:100,discovered:true,notoriety:26,raidedDay:0})
      return {day:civ.day,town:ti,domain,p:gp,title:'断电混乱诱发越狱建帮',effect:`${t.name}监狱借断电之乱走脱 ${freed} 名囚犯，逃至郊外拉起「${gName}」匪帮！`}
    }
    return {day:civ.day,town:ti,domain,p:t.p,title:'连锁风波冲击市政治安',effect:`${t.name}街面纠纷与怨气骤升，治安滑坡，黑市趁机抬头。`}
  }
  if(domain==='route'){
    const group=dispatchSettlers(map,s,abyss,civ,{i:ti,now:nowMs})
    return {day:civ.day,town:ti,domain,p:group?.toP??t.p,title:'风波引发迁居讨论',
      effect:group?`${t.name}的 ${group.settlers} 名居民结队前往新址。`:`${t.name}居民暂缓外出拓荒。`}
  }
  if(domain==='geo'){
    addStock(tc.stock,'铁矿',14*intensity);addStock(tc.stock,'煤炭',10*intensity)
    if(abyss){
      abyss.seismic=clamp(abyss.seismic+8*intensity,0,100)
      const hidden=abyss.sites.find(st=>!st.discovered&&!st.surface&&distance(st.p,t.p)<120)
      if(hidden&&!lucky&&intensity>=2){
        hidden.discovered=true;tc.deepBreaches++
        for(const g of abyss.groups)if(g.siteId===hidden.id&&g.dormantUntil>abyss.day)g.dormantUntil=abyss.day
        return {day:civ.day,town:ti,domain,p:hidden.p,title:'掘进错位引发地鸣裂隙',effect:`${t.name}地下岩层发生连锁错动，新矿脉露头的同时深处传出持续闷响。`}
      }
    }
    return {day:civ.day,town:ti,domain,p:t.p,title:'岩层微震震出新矿脉',effect:`${t.name}周边矿洞轻微塌方后意外露出富矿带，矿石产量短暂暴涨。`}
  }
  const zone=civ.zones.find(z=>z.town===ti&&z.kind==='pasture')
  if(zone)zone.livestock=clamp((zone.livestock??16)+(lucky?8:-4),4,400)
  addStock(tc.stock,lucky?'粮食':'饲料',lucky?16*intensity:10*intensity)
  return {day:civ.day,town:ti,domain:'ecology',p:zone?.p??t.p,title:lucky?'兽群改道丰收季':'林野兽群受惊改道',effect:lucky?`受惊迁徙的野群绕开农田还踏松了荒坡，${t.name}农牧收成意外走高。`:`${t.name}郊外兽群受惊四散穿行牧场与林道，周边农牧临时改线看护。`}
}

function chooseNextChaosTarget(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,chain:ButterflyChain,nx:number,ny:number):{town:number;domain:ChaosDomain}{
  const last=chain.steps[chain.steps.length-1]
  const hopTown=nx>0.46?neighborTownOf(map,last.town,map.seed,civ.day+chain.id*11):last.town
  const tc=civ.towns[hopTown],era=townEra(abyss,hopTown)
  const scores:[ChaosDomain,number][]=[
    ['grid',(era>=3?22:4)+tc.powerDeficit*1.4+(civ.energyLinks.some(e=>e.from===hopTown||e.to===hopTown)?16:0)],
    ['supply',16+((tc.stock.粮食??0)<25?18:0)+(last.domain==='route'||last.domain==='grid'?14:0)],
    ['market',16+(s.civic?.regions[hopTown]?.food?.pressure??0)*0.8+(last.domain==='supply'?14:0)],
    ['tech',12+era*5+(last.domain==='supply'||last.domain==='geo'?12:0)],
    ['order',10+tc.gov.crimeRate*0.6+(tc.gov.prison.powerLost?28:0)+(last.domain==='market'||last.domain==='grid'?14:0)],
    ['route',12+(tc.demo.total>tc.demo.capacity*0.8?20:0)+(last.domain==='market'||last.domain==='order'?12:0)],
    ['geo',10+(era>=2?10:0)+(civ.facilities.some(f=>f.town===hopTown&&energySpecMap.get(f.kind)?.deepRisk)?18:0)],
    ['ecology',10+(last.domain==='geo'||last.domain==='route'?10:0)+((tc.env?.aqi??0)>=55?18:0)]
  ]
  const filtered=scores.filter(([d])=>d!==last.domain)
  const jittered=filtered.map(([d,sc],idx)=>[d,sc*(0.6+rng(map.seed+chain.id*29,civ.day+idx,Math.round(ny*1000))*0.9)] as [ChaosDomain,number])
  jittered.sort((a,b)=>b[1]-a[1])
  return {town:hopTown,domain:jittered[0][0]}
}

export function stepChaosDay(
  map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,
  w?:Pick<World,'seed'|'home'>&Partial<Pick<World,'job'|'harvest'|'depth'|'time'>>,nowMs=civ.day*86400000
){
  const ch=civ.chaos??=makeChaos(map.seed,civ.day)
  if(ch.lastDay===civ.day&&ch.chains.length>0&&civ.day>0)return ch
  ch.lastDay=civ.day

  const petNudge=w?(((w.job?.act?.charCodeAt(0)??0)*13+((w.harvest??0)%31)+((w.depth??0)%29)+((petOnLand(w)??0)%97))%199)/199-0.5:0
  const worldNudge=((civ.totalMacroPop%997)+civ.battles.length*37+civ.energyLinks.filter(e=>e.broken).length*53)%251/251-0.5
  const r1=3.78+0.2*ch.y,r2=3.76+0.22*ch.x
  ch.x=wrapChaos(r1*ch.x*(1-ch.x)+0.045*(ch.y-0.5)+petNudge*0.035)
  ch.y=wrapChaos(r2*ch.y*(1-ch.y)+0.045*(ch.x-0.5)+worldNudge*0.035)

  const fragility=Math.min(24,civ.battles.filter(b=>b.status==='active').length*3+
    civ.energyLinks.filter(e=>e.broken).length*4+
    Math.floor(civ.towns.reduce((n,t)=>n+t.powerDeficit+t.gov.crimeRate*0.15,0)/Math.max(1,civ.towns.length*10)))
  const surge=ch.x>0.87&&ch.y>0.64?16:0
  ch.tension=clamp(Math.round(ch.tension+(ch.x-0.44)*14+fragility*0.35+surge),4,100)

  for(let idx=ch.chains.length-1;idx>=0;idx--){
    const chain=ch.chains[idx]
    if(chain.status!=='active'||civ.day<chain.nextDay)continue
    const maxSteps=2+chain.intensity
    const last=chain.steps[chain.steps.length-1]
    const tc=civ.towns[last.town],td=abyss?.towns[last.town]
    const localFrag=clamp(
      Math.round(tc.powerDeficit*1.6+(s.civic?.regions[last.town]?.food?.pressure??0)*0.7+tc.gov.crimeRate*0.55+
        (td?.underSiege?28:0)+(tc.gov.prison.powerLost?20:0)+
        (civ.energyLinks.some(e=>e.broken&&(e.from===last.town||e.to===last.town))?16:0)),
      0,100
    )
    const fizzleProb=chain.steps.length===1
      ?clamp(0.86-ch.tension*0.0022-localFrag*0.0032,0.34,0.86)
      :clamp(0.46-ch.tension*0.001+(chain.steps.length-2)*0.06,0.34,0.62)
    const {town:nextTown,domain:nextDomain}=chooseNextChaosTarget(map,s,abyss,civ,chain,ch.x,ch.y)
    if(chain.steps.length>=maxSteps||!s.counts[nextTown].people||rng(map.seed+chain.id*67,civ.day,9)<fizzleProb){
      chain.status=chain.steps.length===1?'fizzled':'settled'
      ch.history.push(chain)
      if(ch.history.length>16)ch.history.shift()
      ch.chains.splice(idx,1)
      continue
    }
    const step=applyChaosHop(map,s,abyss,civ,nextTown,nextDomain,chain.intensity,ch.x,ch.y,nowMs)
    chain.steps.push(step)
    chain.nextDay=civ.day+1+Math.floor(ch.y*3)
    const logText=chain.steps.length===2
      ?`【蝴蝶连锁】${chain.steps[0].title} → ${step.title}：${step.effect}`
      :`【蝴蝶连锁 #${chain.steps.length}】${step.title}：${step.effect}`
    addCivLog(civ,civ.day,logText,'chaos',step.p)
    if(chain.steps.length>=maxSteps){
      chain.status='settled'
      ch.history.push(chain)
      if(ch.history.length>16)ch.history.shift()
      ch.chains.splice(idx,1)
    }
  }

  const triggerProb=ch.tension>=76?0.26:ch.tension>=48?0.1:ch.x>0.91?0.12:0.04
  if(ch.chains.length<3&&rng(map.seed+997,civ.day,Math.round(ch.x*1000))<triggerProb){
    const ti=Math.floor(ch.y*civ.towns.length)%civ.towns.length
    if(!s.counts[ti].people)return ch
    const {originKind,step}=makeButterflySpark(map,abyss,civ,w,ti,ch.x,ch.y)
    const intensity=(ch.tension>=78?3:ch.tension>=48?2:1) as 1|2|3
    const chain:ButterflyChain={
      id:civ.nextId++,originTown:ti,originKind,status:'active',intensity,
      nextDay:civ.day+1+Math.floor(ch.x*3),steps:[step]
    }
    if(originKind==='pet'&&(step.domain==='order'||step.domain==='route')){
      civ.pet.wanted=clamp(civ.pet.wanted+8,0,100)
    }
    ch.chains.push(chain)
    ch.tension=Math.max(8,ch.tension-18*intensity)
  }
  return ch
}

function returnDisplaced(s:Society,tc:TownCivState,td?:AbyssState['towns'][number]){
  const i=tc.town,d=tc.demo,r=s.civic?.regions[i]
  if(!d.displaced||!r||!r.water||r.food?.pressure||td?.fallen||td?.underSiege||s.counts[i].event==='洪水')return
  const back=Math.min(4,d.displaced,d.capacity-d.total,(tc.stock.粮食??0)-20)
  if(back<=0)return
  tc.stock.粮食!-=back
  d.displaced-=back;d.total+=back;d.adult+=back
  record(s.civic!,i,back+' 名城外避难居民领到口粮，返回重建中的聚落')
}
export function stepCivDay(map:Network,s:Society,abyss?:AbyssState,w?:Pick<World,'seed'|'society'|'abyss'|'civ'|'time'|'bag'|'home'>&Partial<Pick<World,'job'|'harvest'|'depth'|'tectonics'>>,census?:{people:number;births:number;deaths?:number}[]){
  const civ=w?.civ??createCiv(map,s,abyss)
  if(w&&!w.civ)w.civ=civ
  civ.day=s.day
  const date=new Date(s.day*86400000),monthly=date.getUTCDate()===1
  const season=Math.floor(((date.getUTCMonth()+10)%12)/3)
  const nowMs=w?.time??s.day*86400000

  for(let i=0;i<civ.towns.length;i++){
    const tc=civ.towns[i]
    settlePendingRefunds(s,civ,tc,i)
    const people=s.counts[i].people,d=tc.demo
    if(census){
      const change=people-census[i].people
      d.total=Math.max(people,d.total+change)
      d.deaths+=census[i].deaths??0
      d.births+=census[i].births
    }
    if(!people){
      abandon(s,i,abyss?.towns[i],civ)
      continue
    }
    // An empty trading post can only be settled from the source's surplus.
    if(monthly&&s.civic&&!abyss?.towns[i].underSiege&&!abyss?.towns[i].fallen){
      const post=s.civic.settlements.find(v=>v.town===i&&v.people===0&&!v.empty&&!v.fallen&&!v.underSiege)
      if(post){
        const macroMove=Math.min(6,d.adult,Math.max(0,d.total-people))
        if(macroMove>=2&&takeStock(tc.stock,{粮食:macroMove,水:macroMove})){
          d.total-=macroMove;d.adult-=macroMove;post.people=macroMove
        }else if(people>=32&&takeStock(tc.stock,{粮食:4,水:4})){
          const moved=relocateAdults(s,i,4)
          if(moved>0){
            d.total=Math.max(s.counts[i].people,d.total-moved)
            d.adult=Math.max(0,d.adult-moved)
            post.people=moved
          }else{addStock(tc.stock,'粮食',4);addStock(tc.stock,'水',4)}
        }
      }
    }
    // Peaceful coexistence treaty enables monthly material exchange with awake sapient factions.
    if(monthly&&abyss){
      const td=abyss.towns[i]
      if(td?.truceWith&&!td.fallen&&!td.underSiege){
        const ally=abyss.groups.find(g=>g.faction===td.truceWith&&g.pop>=10&&g.dormantUntil<=abyss.day&&
          abyss.sites.find(st=>st.id===g.siteId)?.discovered)
        const allySite=ally?abyss.sites.find(st=>st.id===ally.siteId):undefined
        // Conserved underground trade: monster cave must possess real site resources to export materials!
        if(ally&&allySite&&allySite.resources>=6&&takeStock(tc.stock,{粮食:6,基础工具:1})){
          allySite.resources-=6
          const drop=clades[ally.clade].drop as MonsterMaterial
          td.materials[drop]+=2
          tc.stock[materialNames[drop]]=td.materials[drop]
          ally.diplomacy=clamp(ally.diplomacy+2,0,100)
          ally.hunger=Math.max(0,ally.hunger-12)
          addCivLog(civ,civ.day,`${map.towns[i].name}与停火族群${ally.name}开展和平互市，换回${materialNames[drop]}。`,'economy',map.towns[i].p)
        }
      }
    }
    if(d.displaced)returnDisplaced(s,tc,abyss?.towns[i])
    stepDemographics(map,s,abyss,civ,tc,i,monthly)
    stepEnergyAndMaterials(map,s,abyss,civ,tc,i,season,monthly,w?.tectonics?.ashDays??0,w?.tectonics,w)
    if(monthly||civ.day%7===i%7)renovateTownBuildings(map,s,abyss,civ,tc,i,monthly)
  }
  stepEnergyLinks(map,s,abyss,civ,monthly)
  for(const [i,tc] of civ.towns.entries()){
    if(!s.counts[i].people)continue
    const supplied=Math.min(tc.powerDemand,tc.stock.电力??0)
    addStock(tc.stock,'电力',-supplied)
    tc.powerDeficit=tc.powerDemand-supplied
    stepForcesAndGovernance(map,s,abyss,civ,tc,i,monthly)
    tc.domains=computeTownDomains(map,s,i,abyss?.towns[i],tc,civ)
    if(monthly&&s.civic){
      const td=abyss?.towns[i],state=td&&researchStatus(map,s,td),city=s.counts[i].city,plan=map.layout.districts[i]
      const era=td?.techEra??0
      const smogProject=(tc.env?.aqi??0)>=55&&!service(plan,s.counts[i],'回收站')?'回收站'
        :(tc.env?.aqi??0)>=62&&!service(plan,s.counts[i],'排水站')?'排水站':undefined
      // Smart dependency-solving Town AI: switches on structured eraReadiness().code + trial/infra/smog bottlenecks!
      const readiness=td?eraReadiness(map,s,td,civ):{ok:true,missing:''}
      const readinessBuild=!readiness.ok?(
        readiness.code==='electronics'&&!service(plan,s.counts[i],'电子')?'电子晶圆厂'
        :readiness.code==='aerospace'&&!service(plan,s.counts[i],'航天设施')?'轨道发射港'
        :(readiness.code==='power'||readiness.code==='grid')&&!service(plan,s.counts[i],'电力站')?'发电站'
        :undefined
      ):undefined
      const trialBuild=state&&!state.hold?state.projects.find(p=>p.build)?.build:undefined
      // Proactively construct missing specialized industrial plants & rescue stalled workshop-less towns!
      const extraActiveNow=(city?.extra??[]).filter(e=>(e.hp??100)>0)
      const stalledNoInd=(tc.queue?.some(q=>q.progress===0)??false)&&!service(plan,s.counts[i],plan.parcels[7]?.kind)&&!extraActiveNow.some(e=>/作坊|工坊|磨坊|厂/.test(e.kind))
      const workshopNeed=stalledNoInd?'木工坊':undefined
      const mechNeed=era>=3&&!service(plan,s.counts[i],'机械厂')&&!extraActiveNow.some(e=>/机械厂|装配厂|自动化工厂/.test(e.kind))?'机械厂':undefined
      const chemNeed=era>=3&&!service(plan,s.counts[i],'化工')&&!extraActiveNow.some(e=>/化肥厂|炼油厂|火药工坊/.test(e.kind))?'化肥厂':undefined
      const elecNeed=era>=4&&!service(plan,s.counts[i],'电子')&&!extraActiveNow.some(e=>/电子晶圆厂|芯片厂/.test(e.kind))?'电子晶圆厂':undefined
      const autoNeed=era>=5&&!extraActiveNow.some(e=>/自动化工厂|自主机械工厂|机甲工坊/.test(e.kind))?'自动化工厂':undefined
      const eduNeed=era>=1&&!service(plan,s.counts[i],'学校')?(era>=3?'学校':'书院'):undefined
      const labNeed=era>=3&&!service(plan,s.counts[i],'科研站')?'科研站':undefined
      const stationNeed=era>=2&&!service(plan,s.counts[i],'车站')?'车站':undefined
      const aeroNeed=era>=5&&!service(plan,s.counts[i],'航天设施')?'轨道发射港':undefined
      const project=workshopNeed??readinessBuild??trialBuild??smogProject??mechNeed??elecNeed??chemNeed??autoNeed??labNeed??stationNeed??eduNeed??aeroNeed
      const extraLen=city?.extra?.length??0
      const needCemetery=(s.registry?.memorials.filter(m=>m[3]===i).length??0)>=4&&!city?.extra?.some(e=>e.kind==='城镇陵园')
      // When blocked by building renovations (readiness.code==='build') and treasury is tight, pause non-essential sprawl
      // so municipal funds concentrate on upgrading existing buildings to unlock the next era!
      const savingForRenovation=readiness.code==='build'&&(s.civic.cash[office(i)]??0)<48
      const wantSprawl=!!city&&!savingForRenovation&&(tc.demo.total>tc.demo.capacity*0.72||s.counts[i].people>=(city.levels.length+extraLen)*3.8||needCemetery||(s.counts[i].stores>=75&&extraLen<2+era*2))
      if(project&&(!savingForRenovation||project===workshopNeed||project===readinessBuild||project===trialBuild)){
        if(!expandSuburb(map,s,i,td?.techEra,project,w?.tectonics,w)&&wantSprawl){
          expandSuburb(map,s,i,td?.techEra,undefined,w?.tectonics,w)
        }
      }else if(wantSprawl){
        expandSuburb(map,s,i,td?.techEra,undefined,w?.tectonics,w)
      }
      // Autonomous Railway Construction & Electrification/Maglev Upgrade AI (global link lock + joint endpoint funding!).
      const healthyLocos=Math.max(0,(tc.assets?.locomotives??0)-(tc.assetOps?.brokenLocomotives??0))
      if(era>=3&&(tc.queue?.length??0)<3&&healthyLocos>=1){
        const wantGauge:RailGauge=era>=5?'maglev':era>=4?'electric':'steam'
        const railCands=map.links.map((l,idx)=>({l,idx})).filter(({l,idx})=>{
          if(l.sea||(l.a!==i&&l.b!==i)||!s.counts[l.a]?.people||!s.counts[l.b]?.people)return false
          // Global lock across ALL towns so endpoints A and B never duplicate-queue the same railway link!
          if(civ.towns.some(ot=>ot.queue?.some(q=>q.category==='rail'&&q.targetId===idx)))return false
          const cur=civ.railways?.find(rl=>rl.link===idx)
          if(!cur)return true
          return (cur.gauge==='steam'&&wantGauge!=='steam')||(cur.gauge==='electric'&&wantGauge==='maglev')
        }).sort((x,y)=>{
          const ox=x.l.a===i?x.l.b:x.l.a,oy=y.l.a===i?y.l.b:y.l.a
          const sx=s.counts[ox].people+map.towns[ox].ore*80+((civ.towns[ox]?.stock.煤炭??0)>20?40:0)
          const sy=s.counts[oy].people+map.towns[oy].ore*80+((civ.towns[oy]?.stock.煤炭??0)>20?40:0)
          return sy-sx
        })
        // Try candidates in priority order (skipping rivalry links) so an unaffordable top-1 link never blocks shorter affordable links!
        for(const cand of railCands){
          const targetLink=cand.idx,edge=cand.l,otherTown=edge.a===i?edge.b:edge.a
          if(townRelation(civ,i,otherTown).pact==='rivalry')continue
          const lenScale=Math.max(1,Math.min(4,Math.ceil(edge.route.length/45)))
          const railCost:Partial<Record<string,number>>=wantGauge==='maglev'
            ?{特种合金:4*lenScale,电子芯片:2*lenScale}
            :wantGauge==='electric'
            ?{钢材:4*lenScale,铜材线缆:3*lenScale}
            :{钢材:4*lenScale,原木:4*lenScale}
          const railCash=16+lenScale*6
          const rPaid:{payer?:string;shares?:Record<string,number>;paidCash?:number;paidYuan?:number}={}
          if(payJointRailCost(s,i,otherTown,civ,railCost,railCash,rPaid)){
            tc.queue??=[]
            tc.queue.push({id:civ.nextId++,category:'rail',kind:wantGauge,p:map.towns[i].p,era,progress:0,totalWork:12+lenScale*6,targetId:targetLink,paidCost:{...railCost},paidCash:rPaid.paidCash??railCash,paidYuan:rPaid.paidYuan||undefined,paidPayer:rPaid.payer,paidShares:rPaid.shares})
            addCivLog(civ,civ.day,`${map.towns[i].name}立项修建${wantGauge==='maglev'?'磁悬浮干线':wantGauge==='electric'?'电气化铁路':'蒸汽铁路'}。`,'economy',map.towns[i].p)
            break
          }
        }
      }
    }
  }
  // Real river-watershed water pollution propagation: only between towns sharing a hydrological river/basin corridor
  // with continuous downhill flow (never blindly copying pollution across dry mountain road links!).
  if(monthly){
    const basinOf=(ti:number)=>basinAt(s,map.towns[ti].p)
    for(let a=0;a<map.towns.length;a++){
      const upEnv=civ.towns[a]?.env
      if(!s.counts[a]?.people||!upEnv||upEnv.water<45)continue
      const ba=basinOf(a),ea=elevation(map.towns[a].p),ta=map.towns[a]
      if(ta.water<0.25)continue
      for(let b=0;b<map.towns.length;b++){
        if(a===b||!s.counts[b]?.people)continue
        const downEnv=civ.towns[b]?.env,tb=map.towns[b]
        if(!downEnv||tb.water<0.25)continue
        const eb=elevation(tb.p),bb=basinOf(b)
        const sameWatershed=ba&&bb&&(ba===bb||distance(ta.p,tb.p)<=95)
        if(!sameWatershed||ea<=eb)continue
        const drift=Math.min(5,Math.floor((upEnv.water-40)/12))
        if(drift>0){
          downEnv.water=clamp(downEnv.water+drift,0,100)
          downEnv.aqi=clamp(Math.round(downEnv.air*0.45+downEnv.water*0.3+downEnv.soil*0.25),0,100)
        }
      }
    }
  }
  if(civ.pet.wanted>0)civ.pet.wanted=Math.max(0,civ.pet.wanted-1)
  // Thriving satellite settlements contribute surplus wood/grain to parent town's macro stock monthly.
  if(monthly&&s.civic){
    for(const st of s.civic.settlements){
      if(st.empty||st.fallen||st.underSiege||(st.people??0)<12)continue
      const parentTc=civ.towns[st.town]
      if(parentTc){
        const bonus=Math.min(10,Math.floor((st.people??0)/6))
        addStock(parentTc.stock,'粮食',bonus)
        addStock(parentTc.stock,'原木',Math.max(1,Math.floor(bonus/2)))
      }
    }
  }
  if(monthly){
    for(const link of map.links){
      const a=link.a,b=link.b
      if(!s.counts[a]?.people||!s.counts[b]?.people)continue
      if(abyss?.towns[a]?.fallen||abyss?.towns[b]?.fallen)continue
      const ta=civ.towns[a],tb=civ.towns[b]
      const rel=townRelation(civ,a,b)
      const alliedDefense=(abyss?.towns[a]?.underSiege&&tb.forces.army>=3)||(abyss?.towns[b]?.underSiege&&ta.forces.army>=3)
      const regimeClash=ta.gov.regime!==tb.gov.regime&&(ta.gov.regime==='gang_rule'||tb.gov.regime==='gang_rule'||((ta.gov.regime==='martial_law'||tb.gov.regime==='martial_law')&&(s.counts[a].stores<55||s.counts[b].stores<55)))
      const delta=alliedDefense?4:regimeClash?-3:rel.trust<74?1:0
      if(delta)adjustTownRelation(civ,map,a,b,delta)
    }
  }
  spawnDailyFieldUnits(map,s,abyss,civ,nowMs)
  stepChaosDay(map,s,abyss,civ,w,nowMs)

  if(monthly&&abyss){
    const liveIds=new Set(abyss.groups.map(g=>String(g.id)))
    for(const gid of Object.keys(civ.groupAdapt))if(!liveIds.has(gid))delete civ.groupAdapt[gid]
  }
  ensureWorldEconomy(map,s,abyss,civ)
  if(monthly){
    for(let i=0;i<civ.towns.length;i++)stepTownEconomyMonth(map,s,abyss,civ,civ.towns[i],i)
  }
  civ.gangs=civ.gangs.filter(g=>g.members>0||civ.day-g.raidedDay<45)
  civ.totalMacroPop=civ.towns.reduce((n,t)=>n+t.demo.total,0)
  return civ
}

function hostileGroups(abyss:AbyssState,site:number|undefined,town:number){
  const truce=abyss.towns[town]?.truceWith
  return abyss.groups.filter(g=>g.siteId===site&&g.pop>0&&g.dormantUntil<=abyss.day&&(!truce||truce!==g.faction))
}

function startBattle(
  civ:CivState,kind:BattleKind,p:number,town:number,era:TechEra,
  attackerName:string,defenderName:string,
  attackerKind:LiveBattle['attackerKind'],defenderKind:LiveBattle['defenderKind'],
  attHp:number,defHp:number,nowMs:number,targetId?:number
){
  const existing=civ.battles.find(b=>b.status==='active'&&b.kind===kind&&distance(b.p,p)<8&&
    b.defenderKind===defenderKind&&b.targetId===targetId&&b.town===town)
  if(existing)return existing
  const b:LiveBattle={
    id:civ.nextId++,kind,p,town,era,damageType:damageTypeForEra(era),
    attackerName,defenderName,attackerKind,defenderKind,
    attHp:Math.max(10,Math.round(attHp)),attMax:Math.max(10,Math.round(attHp)),
    defHp:Math.max(10,Math.round(defHp)),defMax:Math.max(10,Math.round(defHp)),
    rounds:0,startedAt:nowMs,lastAt:nowMs,targetId,status:'active'
  }
  civ.battles.push(b)
  if(civ.battles.length>24){
    const doneIdx=civ.battles.findIndex(x=>x.status!=='active')
    if(doneIdx>=0)civ.battles.splice(doneIdx,1)
  }
  return b
}

export interface PetShopOption {
  kind:'gear'|'vehicle'|'refill'
  refill?:string
  era:TechEra
  label:string
  cost:number
  town:number
  townName:string
}

export function petCivShopOptions(w:Pick<World,'seed'|'society'|'abyss'|'civ'|'home'|'job'|'time'>,map=civilization(w.seed)):PetShopOption[]{
  const civ=w.civ
  if(!civ)return []
  const petP=petOnLand(w)
  if(petP===undefined||w.time<arrivalTime(w.job)||petP!==w.job.route[w.job.route.length-1])return []
  const resolvedTown=nearTown(map,petP),shop=w.society.civic?.regions[resolvedTown]?.companies[1]
  if(civ.pet.wanted>=30)return []
  if(!shop?.staff||shop.closed||!w.society.counts[resolvedTown].people||w.abyss?.towns[resolvedTown]?.fallen)return []
  const targetEra=townEra(w.abyss,resolvedTown),townName=map.towns[resolvedTown].name
  const out:PetShopOption[]=[]
  if(civ.pet.gearEra<targetEra){
    const spec=personalGearSpecs[targetEra]
    out.push({kind:'gear',era:targetEra,label:`${spec.weapon}+${spec.armor}`,cost:spec.cost,town:resolvedTown,townName})
  }
  const nextVeh=personalVehicleSpecs[targetEra]
  const curVeh=personalVehicleSpecs.find(v=>v.id===civ.pet.vehicleId)
  if(nextVeh&&(!curVeh||curVeh.era<nextVeh.era)){
    out.push({kind:'vehicle',era:targetEra,label:nextVeh.name,cost:nextVeh.cost,town:resolvedTown,townName})
  }
  if(curVeh?.fuelGood&&civ.pet.vehicleFuel<80){
    const cost=Math.ceil((100-civ.pet.vehicleFuel)/20)
    if((civ.towns[resolvedTown].stock[curVeh.fuelGood]??0)>=cost)
      out.push({kind:'refill',refill:curVeh.fuelGood,era:curVeh.era,label:'补充'+curVeh.fuelGood,cost,town:resolvedTown,townName})
  }
  return out
}

export function buyPetCivUpgrade(
  w:Pick<World,'seed'|'society'|'abyss'|'civ'|'bag'|'home'|'job'|'time'>,
  kind:PetShopOption['kind'],
  map=civilization(w.seed)
):{ok:boolean;msg?:string;cost?:number}{
  const civ=ensureCiv(w)
  const opt=petCivShopOptions(w,map).find(o=>o.kind===kind&&w.bag.coin>=o.cost)
  if(!opt)return {ok:false}
  if(w.society.civic){
    if(!petPay(w as World,firm(opt.town,1),opt.cost,'采购'))return {ok:false}
  }else{
    w.bag.coin-=opt.cost
  }
  if(kind==='gear'){
    const spec=personalGearSpecs[opt.era]
    civ.pet.gearEra=opt.era;civ.pet.weapon=spec.weapon;civ.pet.armor=spec.armor
    const msg=`在${opt.townName}花费 ${opt.cost} 贝币购置个人武装：${spec.weapon} + ${spec.armor}。`
    addCivLog(civ,civ.day,`桌宠${msg}`,'military',map.towns[opt.town].p)
    return {ok:true,msg,cost:opt.cost}
  }
  if(opt.refill){
    addStock(civ.towns[opt.town].stock,opt.refill,-opt.cost)
    civ.pet.vehicleFuel=100
    const msg=`在${opt.townName}花费 ${opt.cost} 贝币补充${opt.refill}。`
    addCivLog(civ,civ.day,'桌宠'+msg,'economy',map.towns[opt.town].p)
    return {ok:true,msg,cost:opt.cost}
  }
  const veh=personalVehicleSpecs[opt.era]
  civ.pet.vehicleId=veh.id;civ.pet.vehicleFuel=100
  const msg=`在${opt.townName}花费 ${opt.cost} 贝币购置个人载具「${veh.name}」。`
  addCivLog(civ,civ.day,`桌宠${msg}`,'economy',map.towns[opt.town].p)
  return {ok:true,msg,cost:opt.cost}
}

function visitLocalShop(w:FieldWorld,map:Network,civ:CivState,era:TechEra){
  if(civ.pet.gearEra<era&&w.bag.coin>=personalGearSpecs[era].cost*2)buyPetCivUpgrade(w,'gear',map)
  const next=personalVehicleSpecs[era],current=personalVehicleSpecs.find(v=>v.id===civ.pet.vehicleId)
  if((!current||current.era<era)&&w.bag.coin>=next.cost*2)buyPetCivUpgrade(w,'vehicle',map)
  else if(current?.fuelGood&&civ.pet.vehicleFuel<30&&w.bag.coin>=10)buyPetCivUpgrade(w,'refill',map)
}

export function stepCivRealtime(w:FieldWorld,map:Network,dtMs:number,tickAt=w.time,controlled=false){
  const civ=ensureCiv(w)
  const clampedMs=Math.min(Math.max(0,dtMs),3600000)
  if(clampedMs<=0)return
  const sky=calendar(w).sky
  const nowMs=tickAt

  const petP=petOnLand(w,tickAt)
  const aiControlled=controlled||!!(w.aiOrder||w.aiPlan)
  for(let ti=0;ti<map.towns.length;ti++){
    if(petP!==undefined&&distance(petP,map.towns[ti].p)<=20){
      const era=townEra(w.abyss,ti)
      if(era>civ.pet.knownEra)civ.pet.knownEra=era
      if(!aiControlled&&tickAt>=arrivalTime(w.job)&&nearTown(map,petP)===ti)visitLocalShop(w,map,civ,era)
    }
  }

  for(let idx=civ.units.length-1;idx>=0;idx--){
    const u=civ.units[idx]
    if(u.strength<=0){civ.units.splice(idx,1);continue}
    if(u.state==='fighting'){
      const battle=civ.battles.find(b=>b.id===u.battleId&&b.status==='active')
      if(!battle)reverseUnit(u)
      continue
    }

    if(nowMs<u.bornAt)continue
    if(u.mission==='siege'&&u.state==='moving'&&w.abyss){
      const group=w.abyss.groups.find(g=>g.id===u.targetId)
      const target=w.abyss.towns[u.targetTown??u.town]
      if(!group||group.pop<=0||group.dormantUntil>w.abyss.day||!target||target.fallen||target.truceWith===group.faction)reverseUnit(u)
    }
    advanceField(map,w,u,nowMs,clampedMs,sky)
    if(u.kind==='patrol'&&u.state==='moving'){
      const tc=civ.towns[u.town]
      if(nowMs-u.bornAt>=shiftMs||u.supplies<=15||tc.gov.police<2||!w.society.counts[u.town].people){
        reverseUnit(u)
      }else if(u.progress===1){
        const threat=civ.units.find(o=>o.faction!=='civil'&&o.state==='moving'&&distance(u.p,o.p)<=18)
        const rescue=w.events?.active.find(e=>e.town===u.town&&e.kind==='rescue'&&e.phase>=1&&e.phase<=3)
        if(patrolLeg(map,w,u,threat?.p??rescue?.p))u.pace=0
        else reverseUnit(u)
      }
      continue
    }

    if(u.faction==='gang'&&u.state==='moving'){
      const prey=civ.units.find(o=>o.faction==='civil'&&(o.kind==='caravan'||o.kind==='patrol'||o.kind==='refugee')&&o.state==='moving'&&distance(o.p,u.p)<=10)
      if(prey){
        const b=startBattle(civ,'ambush',u.p,u.town,Math.max(u.era,prey.era) as TechEra,u.name,prey.name,u.kind,prey.kind,u.strength,prey.strength,nowMs,u.targetId)
        u.state='fighting';u.battleId=b.id;prey.state='fighting';prey.battleId=b.id
        addCivLog(civ,civ.day,`${u.name}在商路伏击了${prey.name}，双方展开实时交火！`,'battle',u.p)
        continue
      }
    }
    if(u.faction==='monster'&&u.state==='moving'){
      const blocker=civ.units.find(o=>o.faction==='civil'&&(o.kind==='army'||o.kind==='patrol'||o.kind==='adventurer')&&o.state==='moving'&&distance(o.p,u.p)<=12)
      if(blocker){
        const b=startBattle(civ,'siege',u.p,u.town,blocker.era,u.name,blocker.name,'monster_raid',blocker.kind,u.strength,blocker.strength,nowMs,u.targetId)
        u.state='fighting';u.battleId=b.id;blocker.state='fighting';blocker.battleId=b.id
        addCivLog(civ,civ.day,`${blocker.name}半路拦截${u.name}，展开实景迎战！`,'battle',u.p)
        continue
      }
    }

    if(u.progress<1)continue

    if(u.state==='returning'){
      const homeTown=civ.towns[u.town]
      if(homeTown){
        if(u.settlers){
          const d=homeTown.demo
          if(!w.society.counts[u.town].people)d.displaced=(d.displaced??0)+u.settlers
          else{d.total+=u.settlers;d.adult+=u.settlers;civ.totalMacroPop+=u.settlers}
        }
        if(u.prisoners&&u.prisoners>0){
          homeTown.gov.prison.inmates+=u.prisoners
          addCivLog(civ,civ.day,`${u.name}押解 ${u.prisoners} 名罪犯返回${map.towns[u.town].name}监狱。`,'law',homeTown.gov.prison.p)
        }
        const home=w.abyss?.towns[u.town]
        if(u.specimens&&home){
          for(const key of Object.keys(u.specimens) as MonsterMaterial[]){
            home.materials[key]+=u.specimens[key]!
            homeTown.stock[materialNames[key]]=home.materials[key]
          }
          addCivLog(civ,civ.day,`${u.name}返回${map.towns[u.town].name}，远征材料入库。`,'battle',u.p)
        }
        if(u.cargo&&u.mission!=='purge_nest'&&u.mission!=='explore_nest'){
          for(const [g,qty] of Object.entries(u.cargo))if(qty)addStock(homeTown.stock,g,qty)
        }
      }
      civ.units.splice(idx,1)
      continue
    }

    if(u.mission==='trade'&&u.targetTown!==undefined){
      const dest=civ.towns[u.targetTown]
      if(dest&&u.cargo&&w.society.counts[u.targetTown]?.people&&!w.abyss?.towns[u.targetTown]?.fallen){
        for(const [g,qty] of Object.entries(u.cargo))if(qty)addStock(dest.stock,g,qty)
        adjustTownRelation(civ,map,u.town,u.targetTown,2)
        addCivLog(civ,civ.day,u.name+'抵达'+map.towns[u.targetTown].name+'，货物入库。','economy',u.p)
        u.cargo=undefined
      }
      reverseUnit(u)
    }else if(u.mission==='smuggle'){
      const gang=civ.gangs.find(g=>g.id===u.targetId)
      if(gang)gang.funds+=35
      reverseUnit(u)
    }else if(u.mission==='migrate'){
      const year=new Date(w.society.day*86400000).getUTCFullYear()
      const hazards=w.abyss?.sites.filter(st=>st.surface).map(st=>st.p)??[]
      const safe=!hazards.some(hp=>distance(hp,u.p)<44)
      // Owner-aware reservation: ignore THIS unit's own toP reservation so it lands cleanly on its reserved tile!
      const arrivalCtx={...w,ignoreUnitId:u.id}
      const created=u.settlers&&safe?foundRefugeeSettlement(map,w.society,u.town,year,u.settlers,u.p,arrivalCtx):undefined
      if(created){
        const td=w.abyss?.towns[u.town]
        if(td)td.refugees=Math.max(0,td.refugees-(u.settlers??0))
        civ.units.splice(idx,1)
      }else{
        // If target tile became genuinely blocked mid-journey, pick a new clean destination and ACTUALLY move there (no teleport!).
        const alt=campSite(map,w.society,u.town,year+u.id,hazards,arrivalCtx)
        if(alt!==undefined&&alt!==u.p){
          u.fromP=u.p;u.toP=alt;u.progress=0
        }else reverseUnit(u)
      }
    }else if(u.mission==='raid_gang'){
      const gang=civ.gangs.find(g=>g.id===u.targetId&&g.members>0)
      if(gang){
        const b=startBattle(civ,'gang_raid',gang.p,u.town,u.era,u.name,gang.name,'army','gang_base',u.strength,gang.members*5+gang.weapons*3,nowMs,gang.id)
        u.state='fighting';u.battleId=b.id
        addCivLog(civ,civ.day,`${u.name}抵达「${gang.name}」据点外围，打响扫黑清剿战！`,'battle',gang.p)
      }else{
        reverseUnit(u)
      }
    }else if(u.mission==='purge_nest'||u.mission==='explore_nest'){
      const site=w.abyss?.sites.find(st=>st.id===u.targetId)
      const groups=w.abyss?hostileGroups(w.abyss,u.targetId,u.town):[]
      if(site&&groups.length){
        const defPow=groups.reduce((n,g)=>n+g.pop*2.5+g.tier*14,0)
        const b=startBattle(civ,'nest_purge',site.p,u.town,u.era,u.name,site.name,u.kind,'monster_nest',u.strength,defPow,nowMs,site.id)
        u.state='fighting';u.battleId=b.id
        addCivLog(civ,civ.day,`${u.name}推进至「${site.name}」外围，与守巢怪物展开激战！`,'battle',site.p)
      }else{
        reverseUnit(u)
      }
    }else if(u.mission==='reinforce'&&u.targetTown!==undefined){
      const activeSiege=civ.battles.find(b=>b.status==='active'&&b.kind==='siege'&&b.defenderKind==='town_wall'&&b.town===u.targetTown)
      if(activeSiege){
        activeSiege.defHp+=Math.round(u.strength*0.8)
        activeSiege.defMax=Math.max(activeSiege.defMax,activeSiege.defHp)
        adjustTownRelation(civ,map,u.town,u.targetTown,6)
        u.state='fighting';u.battleId=activeSiege.id
        addCivLog(civ,civ.day,`${u.name}火速驰援${map.towns[u.targetTown].name}，从侧翼投入解围战！`,'battle',activeSiege.p)
      }else{
        reverseUnit(u)
      }
    }else if(u.mission==='siege'){
      const ti=u.targetTown??u.town
      const tc=civ.towns[ti],td=w.abyss?.towns[ti]
      const defPow=40+(td?.wall??10)*1.5+tc.forces.army*5+tc.forces.militia*3
      const b=startBattle(civ,'siege',map.towns[ti].p,ti,townEra(w.abyss,ti),u.name,`${map.towns[ti].name}城防`,'monster_raid','town_wall',u.strength,defPow,nowMs,u.targetId)
      u.state='fighting';u.battleId=b.id
      if(td)td.underSiege=true
      addCivLog(civ,civ.day,`${u.name}逼近${map.towns[ti].name}城郊，攻城交火打响！`,'battle',b.p)
    }else if(u.mission==='jailbreak'){
      const tc=civ.towns[u.town]
      const b=startBattle(civ,'prison_break',tc.gov.prison.p,u.town,tc.gov.prison.era,u.name,`${map.towns[u.town].name}监狱守卫`,'bandit','prison',u.strength,tc.gov.prison.security*tc.gov.prison.hp/100+tc.gov.police*6,nowMs,u.targetId)
      u.state='fighting';u.battleId=b.id
      addCivLog(civ,civ.day,`${u.name}突袭${map.towns[u.town].name}监狱企图劫狱，守卫展开反击！`,'battle',b.p)
    }else{
      civ.units.splice(idx,1)
    }
  }

  for(let i=0;i<civ.towns.length;i++)dispatchPatrol(w,map,civ,i,nowMs)

  for(const b of civ.battles){
    if(b.status!=='active')continue
    // Let a brand-new battle initiated at the end of movement show as active for at least one tick before firing.
    if(b.startedAt===nowMs&&b.rounds===0)continue
    const roundsToRun=Math.max(1,Math.min(4,Math.floor((nowMs-b.lastAt)/240000)+Number(clampedMs>=120000)))
    if(nowMs-b.lastAt<90000&&b.rounds>0)continue
    b.lastAt=nowMs
    const participants=civ.units.filter(u=>u.battleId===b.id)
    for(let r=0;r<roundsToRun&&b.status==='active';r++){
      b.rounds++
      const attacking=b.kind==='nest_purge'||b.kind==='gang_raid'
      const forces=civ.towns[b.town]?.forces
      const supply=forces?0.4+0.004*forces.ammoSupply+0.002*forces.rationSupply:1
      const eraBoost=techEras[b.era].powerBonus*supply
      if(forces)forces.ammoSupply=Math.max(0,forces.ammoSupply-1)
      let adaptMit=1
      if(b.targetId!==undefined&&(b.kind==='nest_purge'||b.kind==='siege')){
        const adaptIds=b.kind==='nest_purge'
          ?(w.abyss?hostileGroups(w.abyss,b.targetId,b.town).map(g=>g.id):[])
          :[b.targetId]
        if(adaptIds.length){
          let sumMit=0
          for(const gid of adaptIds){
            const ad=civ.groupAdapt[String(gid)]??={melee:0,ballistic:0,explosive:0,energy:0}
            sumMit+=Math.max(0.42,1-ad[b.damageType]/180)
            ad[b.damageType]=Math.min(95,ad[b.damageType]+2)
          }
          adaptMit=sumMit/adaptIds.length
        }
      }
      const attRoll=Math.max(4,Math.round((8+b.attMax*0.14)*(attacking?eraBoost*adaptMit:1)*(0.8+rng(w.seed+b.id,b.rounds,1)*0.4)))
      const defRoll=Math.max(4,Math.round((8+b.defMax*0.14)*(attacking?1:eraBoost*adaptMit)*(0.8+rng(w.seed+b.id,b.rounds,2)*0.4)))
      b.defHp=Math.max(0,b.defHp-attRoll)
      b.attHp=Math.max(0,b.attHp-defRoll)

      if(b.kind==='siege'&&b.defenderKind==='town_wall'&&b.rounds%2===0){
        const link=civ.energyLinks.find(e=>!e.broken&&(e.from===b.town||e.to===b.town))
        if(link&&rng(w.seed+b.id,b.rounds,7)<0.22){
          link.hp=Math.max(0,link.hp-45)
          if(link.hp<=0){link.broken=true;addCivLog(civ,civ.day,`战火炸断了${map.towns[b.town].name}的跨城${link.kind==='power'?'高压电网':'输油管'}！`,'energy',b.p)}
        }
        const fac=civ.facilities.find(f=>f.town===b.town&&f.hp>0)
        if(fac&&rng(w.seed+b.id,b.rounds,9)<0.2)fac.hp=Math.max(0,fac.hp-25)
      }

      if(b.attHp<=0||b.defHp<=0||b.rounds>=10){
        b.status=b.defHp<=0?'att_win':b.attHp<=0?'def_win':'retreat'
        b.resolvedAt=nowMs
      }
    }

    const petNearby=petP!==undefined&&distance(petP,b.p)<=26
    if(petNearby&&b.rounds===1)civ.pet.battlesSeen++
    const petEnergy='energy' in w&&typeof (w as Partial<World>).energy==='number'?(w as Partial<World>).energy!:100
    const petActivelyFighting=petNearby&&civ.pet.gearEra>=1&&petEnergy>=20&&!(w.abyss?.pet.injuryDays)&&
      (w.job.response==='帮忙'||((w.abyss?.pet.path==='defender'||w.abyss?.pet.path==='adventurer')&&w.job.act==='explore'&&!w.job.survey))
    if(petActivelyFighting&&b.status==='active'){
      const civilAttacking=b.kind==='nest_purge'||b.kind==='gang_raid'
      const bonus=civ.pet.gearEra*4
      if(civilAttacking)b.defHp=Math.max(0,b.defHp-bonus)
      else b.attHp=Math.max(0,b.attHp-bonus)
      if('energy' in w&&typeof (w as Partial<World>).energy==='number')(w as World).energy=Math.max(0,(w as World).energy-3)
      if(b.attHp<=0||b.defHp<=0){
        b.status=b.defHp<=0?'att_win':'def_win'
        b.resolvedAt=nowMs
      }
    }

    if(b.status!=='active'){
      resolveBattleOutcome(w,map,civ,b,participants)
      const civilWon=(b.kind==='nest_purge'||b.kind==='gang_raid')?b.status==='att_win':b.status==='def_win'
      if(petActivelyFighting&&civilWon){
        civ.pet.bounties++
        const reward=5+civ.pet.gearEra*2
        const paid=w.society.civic?petPay(w as World,office(b.town),-reward,'赏金'):('bag' in w&&w.bag?(w.bag.coin+=reward,true):false)
        const tc=civ.towns[b.town]
        if(tc)tc.gov.approval=Math.min(100,tc.gov.approval+2)
        addCivLog(civ,civ.day,`桌宠佩戴${civ.pet.weapon}协助${map.towns[b.town].name}打赢战斗${paid?`，获赏 ${reward} 贝币`:''}！`,'battle',b.p)
      }
    }
  }

  for(const u of civ.units){
    if(u.state==='returning'&&u.stepAt===undefined)advanceField(map,w,u,nowMs,0,sky)
  }
  civ.battles=civ.battles.filter(b=>b.status==='active'||(b.resolvedAt!==undefined&&nowMs-b.resolvedAt<12*3600000))
}

function resolveBattleOutcome(w:Pick<World,'society'|'abyss'>,map:Network,civ:CivState,b:LiveBattle,participants:FieldUnit[]){
  const tc=civ.towns[b.town]
  if(b.kind==='gang_raid'){
    const gang=civ.gangs.find(g=>g.id===b.targetId)
    if(gang&&b.status==='att_win'){
      const captured=Math.min(gang.members,Math.max(2,Math.floor(gang.members*0.6)))
      gang.members=Math.max(0,gang.members-captured-2)
      gang.hp=Math.max(0,gang.hp-65)
      gang.raidedDay=civ.day
      if(tc)tc.gov.order=Math.min(100,tc.gov.order+14)
      for(const u of participants){
        reverseUnit(u)
        u.mission='escort_prisoner';u.prisoners=u===participants[0]?captured:0
      }
      addCivLog(civ,civ.day,`${b.attackerName}攻克「${gang.name}」据点，押解 ${captured} 名黑帮分子回狱！`,'battle',b.p)
      return
    }else if(tc){
      tc.forces.morale=Math.max(15,tc.forces.morale-8)
      tc.forces.training=Math.max(10,tc.forces.training-4)
    }
  }else if(b.kind==='nest_purge'&&w.abyss){
    const groups=hostileGroups(w.abyss,b.targetId,b.town)
    if(b.status==='att_win'){
      let killed=0
      const loot:Partial<Record<MonsterMaterial,number>>={}
      for(const g of groups){
        const k=Math.min(g.pop,Math.max(2,Math.ceil(g.pop*0.65)))
        g.pop=Math.max(0,g.pop-k);g.losses+=k;killed+=k;w.abyss.totalMonsterLosses+=k
        const dropKey=clades[g.clade].drop as MonsterMaterial
        loot[dropKey]=(loot[dropKey]??0)+Math.max(1,Math.floor(k/3))
      }
      for(const u of participants)reverseUnit(u)
      if(killed&&participants.length){
        participants[0].specimens=loot
        const site=w.abyss.sites.find(st=>st.id===b.targetId)
        if(site&&!w.abyss.groups.some(g=>g.siteId===site.id&&g.pop>0))site.clearedDay=w.abyss.day
      }
      addCivLog(civ,civ.day,`${b.attackerName}激战 ${b.rounds} 轮，歼敌 ${killed} 只，队伍开始返程。`,'battle',b.p)
      return
    }else if(tc){
      tc.forces.morale=Math.max(15,tc.forces.morale-10)
      tc.forces.training=Math.max(10,tc.forces.training-4)
      tc.forces.army=Math.max(1,tc.forces.army-2)
      const d=tc.demo,losses=Math.min(2,Math.max(0,d.total-w.society.counts[b.town].people),d.adult)
      if(losses){d.deaths+=losses;d.total-=losses;d.adult-=losses;civ.totalMacroPop-=losses}
    }
  }else if(b.kind==='siege'&&b.defenderKind!=='town_wall'&&w.abyss){
    const grp=w.abyss.groups.find(g=>g.id===b.targetId&&g.pop>0)
    if(grp&&(b.status==='def_win'||b.status==='retreat')){
      const ratio=b.status==='def_win'?0.55:0.25
      const killed=Math.min(grp.pop,Math.max(1,Math.ceil(grp.pop*ratio)))
      grp.pop=Math.max(0,grp.pop-killed);grp.losses+=killed;w.abyss.totalMonsterLosses+=killed
      const civilUnit=participants.find(u=>u.faction==='civil')
      if(civilUnit&&b.status==='def_win'&&(civilUnit.mission==='purge_nest'||civilUnit.mission==='explore_nest'||civilUnit.mission==='reinforce'||civilUnit.mission==='patrol')){
        const dropKey=clades[grp.clade].drop as MonsterMaterial
        civilUnit.specimens={[dropKey]:Math.max(1,Math.floor(killed/3))}
      }
      addCivLog(civ,civ.day,`${b.defenderName}中途截击${b.attackerName}，歼敌 ${killed} 只！`,'battle',b.p)
    }else if(b.status==='att_win'&&tc){
      tc.forces.morale=Math.max(15,tc.forces.morale-10)
      tc.forces.training=Math.max(10,tc.forces.training-4)
    }
  }else if(b.kind==='siege'&&b.defenderKind==='town_wall'&&w.abyss){
    const td=w.abyss.towns[b.town]
    if(td){
      td.underSiege=false
      if(b.status==='def_win'||b.status==='retreat'){
        td.raidsRepelled++
        addCivLog(civ,civ.day,`${map.towns[b.town].name}历经 ${b.rounds} 轮城防激战，成功击退${b.attackerName}！`,'battle',b.p)
      }else{
        td.wall=Math.max(0,td.wall-12)
        if(tc){
          const d=tc.demo,losses=Math.max(0,Math.min(d.adult,d.total-w.society.counts[b.town].people,Math.max(2,Math.floor(d.total*.02))))
          d.deaths+=losses;d.total-=losses;d.adult-=losses;civ.totalMacroPop-=losses
          td.casualties+=losses;w.abyss.totalCasualties+=losses
        }
        addCivLog(civ,civ.day,`${map.towns[b.town].name}城防在${b.attackerName}冲击下受损，正紧急抢修！`,'battle',b.p)
      }
    }
  }else if(b.kind==='prison_break'&&tc){
    if(b.status==='att_win'){
      const gang=civ.gangs.find(g=>g.id===b.targetId)
      const freed=gang?freePrisoners(tc.gov.prison,6):0
      tc.gov.prison.hp=Math.max(20,tc.gov.prison.hp-30)
      if(gang)gang.members+=freed
      addCivLog(civ,civ.day,`${b.attackerName}趁乱劫狱成功，救走 ${freed} 名囚犯！`,'crime',b.p)
    }else{
      addCivLog(civ,civ.day,`${map.towns[b.town].name}监狱守卫击溃了${b.attackerName}的劫狱企图！`,'law',b.p)
    }
  }

  for(const u of participants){
    u.battleId=undefined
    if((u.faction==='monster'&&b.status==='def_win')||(u.faction==='gang'&&b.status==='def_win')){
      u.strength=0
    }else{
      u.strength=Math.max(6,Math.round(u.strength*0.65))
      reverseUnit(u)
    }
  }
}

export interface TownDiagnostics {
  town:number
  era:TechEra
  civEra:TechEra
  treasury:number
  availableTreasuryYuan:number
  committedYuan:number
  budgetBlocker:string
  coFundingAvail:number
  bankOpen:boolean
  hasBondDefault:boolean
  powerGen:number
  powerDemand:number
  powerDeficit:number
  scarcestGoods:string[]
  inboundGoods:Record<string,number>
  idleFactoryReason:string
  eraBlocker:string
  researchHold:string
  queueCount:number
}

export function diagnoseTownBottlenecks(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,i:number):TownDiagnostics{
  const tc=civ.towns[i],td=abyss?.towns[i],b=s.civic,r=b?.regions[i],era=townEra(abyss,i)
  const treasury=b?(b.cash[office(i)]??0):0
  const availableTreasuryYuan=tc.econ?.treasury??0
  const committedYuan=(tc.queue??[]).reduce((n,q)=>n+(q.paidYuan??0),0)
  const coFundingAvail=b?[2,0,5].reduce((m,j)=>!r?.companies[j]?.closed?Math.max(m,Math.max(0,(b.cash[firm(i,j)]??0)-100)):m,0):0
  const bankOpen=!!(r&&!r.companies[4]?.closed)
  const hasBondDefault=!!b?.contracts.some(c=>c.b===office(i)&&c.kind==='债券'&&c.state==='违约')
  const minProjCash=era>=3?22:8
  const minProjYuan=tc.econ?minProjCash*yuanPerMicroCoin(tc.econ.currencyEra):0
  const budgetBlocker=tc.econ&&availableTreasuryYuan<minProjYuan&&coFundingAvail<minProjCash
    ?(!bankOpen?'国库余额不足且银行停业无法发债':hasBondDefault?'国库余额不足且存在违约债券禁贷':'国库可动用余额低于基建门槛')
    :''
  const keyGoods=['粮食','水','原木','石材','煤炭','铁矿','钢材','砖瓦水泥','机械零件','电子芯片']
  const scarcestGoods=keyGoods.filter(g=>(tc.stock[g]??0)<6).slice(0,4)
  const inboundGoods:Record<string,number>={}
  for(const l of b?.lines??[]){
    if(l.to!==i||l.withdrawing)continue
    for(const [g,q] of Object.entries(l.bulk??{}))if(q)inboundGoods[g]=(inboundGoods[g]??0)+q
  }
  for(const u of civ.units){
    if(u.mission!=='trade'||u.state!=='moving'||u.targetTown!==i)continue
    for(const [g,q] of Object.entries(u.cargo??{}))if(q)inboundGoods[g]=(inboundGoods[g]??0)+q
  }
  const idleFactoryReason=r?.companies[1]?.closed?'工厂停业'
    :r&&r.companies[1].staff<=0?'缺少在岗工人'
    :era>=3&&tc.powerDeficit>tc.powerDemand*0.5?'缺电停工'
    :s.counts[i].event==='洪水'?'洪水停工':''
  const rd=td?eraReadiness(map,s,td,civ):{ok:true,missing:''}
  const rs=td?researchStatus(map,s,td):undefined
  return {
    town:i,era,civEra:tc.domains?.civEra??0,treasury,availableTreasuryYuan,committedYuan,budgetBlocker,coFundingAvail,bankOpen,hasBondDefault,
    powerGen:tc.powerGen,powerDemand:tc.powerDemand,powerDeficit:tc.powerDeficit,
    scarcestGoods,inboundGoods,idleFactoryReason,
    eraBlocker:rd.ok?'':rd.missing,researchHold:rs?.hold??'',
    queueCount:tc.queue?.length??0
  }
}
