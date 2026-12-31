import type {World} from './companionWorld'
import {changeResearch,researchStatus} from './worldTechnology'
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
import {cols,distance,noise,passable,regionOf,rows,terrain,wet,xOf,yOf} from './worldMap'
import {abandon,adjust,firm,person,office,petPay,provisions,record,stock,transfer,updateOutages} from './worldLedger'
import {censusByAge,relocateAdults} from './worldPopulation'
import {service} from './worldTown'
import {campSite,expandSuburb,foundRefugeeSettlement} from './worldDevelopment'
import type {TectonicState} from './worldTectonics'
import {isCleanMitigationBuilding,isDirtyBuilding,minSpacingFor,nearTectonicGeothermal,scoreBuildingSite} from './worldZoning'
import {
  civGoods,energySpecMap,energySpecs,eraHousingDensity,eraTargetKind,
  gangKindNames,personalGearSpecs,personalVehicleSpecs,regimeNames,
  type AgroZone,type BattleKind,type ButterflyChain,type ButterflyStep,type ChaosDomain,type ChaosState,
  type CivLog,type CivState,type CivStock,type DamageType,type DemoStage,
  type EnergyFacility,type EnergyKind,type FieldUnit,
  type GangKind,type GovernanceState,type LiveBattle,type OrgForces,type PenaltyKind,
  type PetCivState,type TownCivState,type ZoneKind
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
  const search=(strict:boolean)=>{
    let bestP:number|undefined,bestScore=-Infinity
    for(let r=minR;r<=maxR;r+=3){
      for(let k=0;k<18;k++){
        const ang=(k*Math.PI*2)/18+(salt%11)*0.17
        const x=clamp(Math.round(cx+Math.cos(ang)*r),4,cols-5)
        const y=clamp(Math.round(cy+Math.sin(ang)*r),5,rows-5)
        const p=y*cols+x
        if(used.has(p)||map.layout.land.has(p))continue
        const tr=terrain(seed,p)
        if(wet(tr)||!passable(tr,[]))continue
        let clash=false
        for(const u of used)if(distance(u,p)<spacing){clash=true;break}
        if(clash)continue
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
      if(used.has(p)||map.layout.land.has(p))continue
      const tr=terrain(seed,p)
      if(!wet(tr)&&passable(tr,[])){used.add(p);return p}
    }
  }
  used.add(center)
  return center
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
  const used=new Set<number>()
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
    facilities.push({id:nextId++,town:i,kind:initEnergy,p:ep,era:0,hp:100,active:true})
    const fp=findOutskirtsTile(map,map.seed+i*41+5,i,used,'farm_belt',9,24)
    zones.push({id:nextId++,town:i,kind:'farm_belt',p:fp,era,scale:2,hp:100})
    const pp=findOutskirtsTile(map,map.seed+i*53+7,i,used,'pasture',10,26)
    zones.push({id:nextId++,town:i,kind:'pasture',p:pp,era,scale:1,hp:100,livestock:16})
  }

  const totalMacroPop=towns.reduce((n,t)=>n+t.demo.total,0)
  return {
    version:1,day:s.day,nextId,towns,facilities,energyLinks:[],zones,
    gangs:[],units:[],battles:[],groupAdapt:{},pet:defaultPetCiv(),logs:[],exiles:0,totalMacroPop,
    chaos:makeChaos(map.seed,s.day)
  }
}

export function ensureCiv(w:Pick<World,'seed'|'society'|'abyss'|'civ'>):CivState{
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

function townHousingCapacity(map:Network,s:Society,i:number,era:TechEra):number{
  const plan=map.layout.districts[i],city=s.counts[i].city
  let residential=4
  if(city){
    for(let k=0;k<city.levels.length;k++){
      const kind=city.kinds?.[String(k)]??plan.parcels[k]?.kind??''
      if(/民居|茅草屋|联排楼|公寓|高层|塔楼|穹顶社区/.test(kind))residential+=city.levels[k]
    }
    for(const ex of city.extra??[]){
      if((ex.hp??100)>0&&/民居|茅草屋|联排楼|公寓|高层|塔楼|穹顶社区/.test(ex.kind))residential+=ex.level
    }
  }
  const eraDensity=eraHousingDensity[era]
  const urbanBoost=[0,0,400,2400,12000,45000,120000][era]??0
  return Math.max(map.towns[i].capacity,residential*eraDensity+urbanBoost)
}

function stepDemographics(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,tc:TownCivState,i:number,monthly:boolean){
  const era=townEra(abyss,i),td=abyss?.towns[i],c=s.counts[i],r=s.civic?.regions[i],plan=map.layout.districts[i]
  const d=tc.demo
  d.capacity=townHousingCapacity(map,s,i,era)
  const care=service(plan,c,'诊所')+2*service(plan,c,'医院')+(era>=5?4:era>=4?2:0)
  const edu=(service(plan,c,'学校')+service(plan,c,'图书馆')+service(plan,c,'科研站'))*12+era*12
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
  d.lifeExp=clamp(Math.round(44+era*11+care*2.5-(famineDeath>10?10:0)-(tc.env&&tc.env.aqi>=60?Math.round((tc.env.aqi-55)/6):0)),32,124)

  if(d.babyBoom>0&&monthly)d.babyBoom--
  if(td?.raidsRepelled&&td.raidsRepelled>0&&!td.underSiege&&d.babyBoom===0&&monthly&&rng(map.seed,i,civ.day)<0.08){
    d.babyBoom=6
  }

  // Annual rates, sampled once per day. Individual births are counted separately.
  const represented=s.registry?Math.max(0,d.total-c.people):d.total
  const births=Math.min(Math.max(0,d.capacity-d.total),Math.floor(represented*birthPermille/365000+rng(map.seed+7,i,civ.day)))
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
  season:number,monthly:boolean,ashDays:number,pollutionAdd:number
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
  for(const ex of c.city?.extra??[]){
    if((ex.hp??100)<=0)continue
    if(isDirtyBuilding(ex.kind)){
      const nearCore=distance(ex.p,plan.square)<11?1.5:1
      airIn+=1.2*nearCore;soilIn+=1*nearCore;waterIn+=0.6*nearCore
    }
  }
  for(const z of civ.zones){
    if(z.town===i&&z.kind==='processing_park'&&z.hp>0){airIn+=1.2;waterIn+=1.4;soilIn+=1}
  }
  for(const b of civ.battles){
    if(b.status==='active'&&b.town===i&&(b.damageType==='explosive'||b.damageType==='energy')){airIn+=2.5;soilIn+=2}
  }

  // Natural & built sinks: forests, parks, drainage, recycling, environmental bureau, clean era architecture, rain washout.
  const trees=basin?basin.plants[0]+basin.plants[1]*0.5:30
  const envBureau=service(plan,c,'环境监管局')
  const recycle=service(plan,c,'回收站')
  const drain=service(plan,c,'排水站')
  const parks=service(plan,c,'公园')
  const cleanSuburbs=(c.city?.extra??[]).filter(e=>(e.hp??100)>0&&isCleanMitigationBuilding(e.kind)).length
  const rainWash=c.event==='洪水'||season===1?2:0

  const airSink=2.4+trees*0.045+(r?.green??20)*0.025+parks*0.9+envBureau*2.2+recycle*0.9+cleanSuburbs*0.7+rainWash
  const waterSink=2.1+t.water*3.5+drain*2.4+envBureau*2.0+cleanSuburbs*0.6-(rainWash&&!drain?1:0)
  const soilSink=1.8+trees*0.03+recycle*2.2+envBureau*2.0+cleanSuburbs*0.8

  env.air=clamp(Math.round(env.air*0.92+airIn-airSink),0,100)
  env.water=clamp(Math.round(env.water*0.92+waterIn-waterSink),0,100)
  env.soil=clamp(Math.round(env.soil*0.94+soilIn-soilSink),0,100)

  // Municipal environmental remediation when pollution rises.
  if(monthly&&s.civic&&r&&(env.air>=55||env.water>=55||env.soil>=55)&&!r.companies[1].closed&&r.companies[1].staff>0){
    const cost=12
    if(s.civic.cash[office(i)]>=cost+20&&transfer(s.civic,office(i),firm(i,1),cost,'治污')){
      env.air=Math.max(0,env.air-10);env.water=Math.max(0,env.water-10);env.soil=Math.max(0,env.soil-8)
      addCivLog(civ,civ.day,`${t.name}启动市政治污行动，削减了空气与水土污染。`,'economy',t.p)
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

function stepEnergyAndMaterials(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,tc:TownCivState,i:number,season:number,monthly:boolean,ashDays=0,tectonics?:TectonicState){
  const era=townEra(abyss,i),c=s.counts[i],r=s.civic?.regions[i],st=tc.stock,t=map.towns[i]
  const {cover,vein}=townEnvGeo(map,i)
  const scale=1+Math.log10(Math.max(10,tc.demo.total))*0.85
  const basin=basinAt(s,t.p)
  const capacity=Math.max(100,Math.ceil(tc.demo.total*0.8))
  const batteries=civ.facilities.filter(f=>f.town===i&&f.kind==='battery_station'&&f.hp>0).length
  const expectedDemand=era<=2?0:Math.round((6+era*9)*scale+tc.gov.drones*2)
  const powerCap=Math.max(60,expectedDemand*2)+batteries*150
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
  if(monthly&&!abyss?.towns[i]?.underSiege&&tc.demo.adult>0){
    const damaged=[tc.gov.prison,...civ.facilities.filter(f=>f.town===i),...civ.zones.filter(z=>z.town===i)]
    for(const asset of damaged){
      if(asset.hp>=100)continue
      const full=takeStock(st,{原木:2,石材:2,基础工具:1})
      const manual=!full&&takeStock(st,{原木:4,石材:4})
      if(!full&&!manual)continue
      asset.hp=Math.min(100,asset.hp+(full?25:15))
      if(asset.hp===100)addCivLog(civ,civ.day,t.name+'完成设施维修。','economy',asset.p)
    }
  }
  for(const good of ['鲜鱼','果蔬','蛋奶','肉类']){
    const qty=st[good]??0
    if(qty>0)addStock(st,good,-Math.floor(qty/((st.电力??0)>0?30:10)))
  }
  if(monthly){
    if((st.耐储食品??0)>0)addStock(st,'耐储食品',-Math.floor((st.耐储食品??0)/24))
    if((st.现代医药??0)>0)addStock(st,'现代医药',-Math.floor((st.现代医药??0)/36))
  }

  const td=abyss?.towns[i]
  if(td){
    st.甲壳=Math.min(capacity,td.materials.chitin)
    st.晶核=Math.min(capacity,td.materials.core)
    st.孢子=Math.min(capacity,td.materials.spore)
    st.灵质=Math.min(capacity,td.materials.ectoplasm)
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
    gather(1,{石材:Math.round((2+vein*8)*scale),黏土砂石:Math.round((3+(1-vein)*6)*scale),
      铁矿:Math.round((1+vein*10)*(1+era*0.35)*scale),铜矿:Math.round((0.8+vein*7)*(1+era*0.3)*scale),
      ...(era>=3?{稀土矿:Math.round((0.5+vein*5)*scale)}:{})})
    if(t.harbor)gather(0,{鲜鱼:Math.round(8*scale)})
  }

  if(monthly&&civ.facilities.filter(f=>f.town===i).length<3+era*2){
    const owned=new Set(civ.facilities.filter(f=>f.town===i).map(f=>f.kind))
    const candidate=energySpecs.find(sp=>sp.era<=era&&!owned.has(sp.kind)&&terrainSupports(map,map.seed,i,sp.terrain))
    if(candidate){
      const used=new Set<number>([...civ.facilities.map(f=>f.p),...civ.zones.map(z=>z.p),...civ.towns.map(v=>v.gov.prison.p)])
      const minR=isDirtyBuilding(candidate.kind)||candidate.kind==='nuclear_plant'||candidate.kind==='antimatter_core'?13:9
      const p=findOutskirtsTile(map,map.seed+civ.nextId*17,i,used,candidate.kind,minR,30,tectonics)
      civ.facilities.push({id:civ.nextId++,town:i,kind:candidate.kind,p,era:candidate.era,hp:100,active:true})
      addCivLog(civ,civ.day,`${t.name}建成能源设施「${candidate.name}」。`,'energy',p)
    }
  }

  let powerGen=0,pollutionAdd=0
  for(const fac of civ.facilities){
    if(fac.town!==i)continue
    if(fac.hp<=0){fac.active=false;continue}
    const sp=energySpecMap.get(fac.kind)
    if(!sp)continue
    let mult=fac.hp/100
    if(sp.weather==='water'&&c.event==='干旱')mult*=0.35
    if(sp.weather==='sun'&&(season===3||c.event==='洪水'||ashDays>0))mult*=0.55
    if(sp.weather==='wind'&&c.event==='洪水')mult*=1.2
    if(fac.kind==='geothermal'&&nearTectonicGeothermal(tectonics,fac.p))mult*=1.35
    const source=fac.kind==='woodyard'?2:sp.terrain==='ore'||fac.kind==='oil_rig'?1:-1
    const demand=Object.keys(sp.outputs).some(g=>(st[g]??0)<capFor(g))
    const ok=demand&&tc.demo.adult>0&&(source<0||(basin?.reserves[source]??0)>(source===2?6:0))&&takeStock(st,sp.inputs)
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

  if(monthly&&civ.zones.filter(z=>z.town===i).length<2+Math.floor(Math.log10(Math.max(10,tc.demo.total)))+era){
    const used=new Set<number>([...civ.facilities.map(f=>f.p),...civ.zones.map(z=>z.p),...civ.towns.map(v=>v.gov.prison.p)])
    const existingKinds=civ.zones.filter(z=>z.town===i).map(z=>z.kind)
    const wantKind:ZoneKind=!existingKinds.includes('pasture')?'pasture'
      :!existingKinds.includes('processing_park')&&era>=1?'processing_park'
      :era>=5&&!existingKinds.includes('protein_lab')?'protein_lab'
      :era>=5?'vertical_farm':era>=4?'greenhouse':existingKinds.length%2?'pasture':'farm_belt'
    const zp=findOutskirtsTile(map,map.seed+civ.nextId*23,i,used,wantKind,wantKind==='processing_park'?12:9,28,tectonics)
    civ.zones.push({id:civ.nextId++,town:i,kind:wantKind,p:zp,era,scale:1+Math.floor(era/2),hp:100,...(wantKind==='pasture'?{livestock:24+era*12}:{})})
    addCivLog(civ,civ.day,`${t.name}城郊开辟新农牧加工区。`,'economy',zp)
  }

  let foodOut=0,liveOut=0
  for(const z of civ.zones){
    if(z.town!==i||z.hp<=0||!tc.demo.adult||c.event==='洪水'&&z.kind==='processing_park')continue
    const eff=(z.hp/100)*z.scale*(1+era*0.45)*scale
    if(z.kind==='farm_belt'||z.kind==='greenhouse'||z.kind==='vertical_farm'){
      const cycle=z.kind==='vertical_farm'?3:z.kind==='greenhouse'?5:7
      if((civ.day+z.id)%cycle!==0||(st.粮食??0)>=capacity*2)continue
      if((st.种子??0)<1&&takeStock(st,{粮食:2}))addCapped('种子',2)
      if(!takeStock(st,{种子:1,水:3,...(z.kind==='vertical_farm'?{电力:4}:{})}))continue
      const fert=takeStock(st,{化肥:2})?1.75:takeStock(st,{有机肥:2})?1.4:1
      const ashMult=z.kind==='farm_belt'&&ashDays>0?0.65:1
      const soilPollMult=z.kind==='farm_belt'&&tc.env&&(tc.env.soil>=45||tc.env.water>=55)?Math.max(0.65,1-(Math.max(tc.env.soil,tc.env.water)-40)/140):1
      const weatherMult=(z.kind==='farm_belt'?(c.event==='干旱'?0.5:c.event==='洪水'?0.55:1):1.15)*ashMult*soilPollMult
      const grain=Math.max(2,Math.round(9*eff*fert*weatherMult))
      const veg=Math.max(1,Math.round(4*eff*fert*weatherMult))
      const feed=Math.max(2,Math.round(5*eff*fert))
      addCapped('粮食',grain);addCapped('果蔬',veg);addCapped('饲料',feed)
      addCapped('纤维',Math.max(1,Math.round(2.5*eff)));addCapped('草药',Math.max(1,Math.round(1.5*eff)))
      if(grain>2)addCapped('种子',1)
      foodOut+=grain+veg
    }else if(z.kind==='pasture'||z.kind==='protein_lab'){
      if(z.kind==='protein_lab'){
        if(!takeStock(st,{电力:4,水:4}))continue
        const meat=Math.round(6*eff),dairy=Math.round(4*eff)
        addCapped('肉类',meat);addCapped('蛋奶',dairy)
        liveOut+=meat+dairy
        continue
      }
      let herd=z.livestock??16
      const need=Math.ceil(herd/6)
      if(!herd){
        if(monthly&&takeStock(st,{饲料:6,水:2}))z.livestock=2
        continue
      }
      if(!takeStock(st,{饲料:need,水:need})&&!takeStock(st,{粮食:need,水:need})){
        if((civ.day+z.id)%5===0)z.livestock=herd-1
        continue
      }
      const dairy=Math.floor(herd/4)
      if((civ.day+z.id)%7===0&&herd>=2)herd=Math.min(400,herd+Math.ceil(herd/6))
      const crowded=herd>160*z.scale||(r?.upkeep?.sewage??0)>65||(tc.env?.water??0)>=55||(tc.env?.air??0)>=65
      if(crowded&&herd>=10&&rng(map.seed+z.id*29,i,civ.day)<0.04){
        const treated=takeStock(st,{现代医药:1})||takeStock(st,{草药:2})
        const sickLoss=treated?Math.max(1,Math.floor(herd*0.03)):Math.max(2,Math.ceil(herd*0.12))
        herd=Math.max(2,herd-sickLoss)
        if(!treated)addCivLog(civ,civ.day,`${t.name}牧场爆发畜疫，损失 ${sickLoss} 只牲畜。`,'economy',z.p)
      }
      const slaughter=Math.min(Math.max(0,herd-8*z.scale),Math.max(0,Math.ceil((tc.demo.total/8-(st.肉类??0))/4)))
      z.livestock=herd-slaughter
      addStock(st,'肉类',slaughter*4);addCapped('蛋奶',dairy)
      addCapped('原皮羊毛',slaughter+Math.floor(herd/12))
      addCapped('有机肥',Math.ceil(herd/6))
      liveOut+=slaughter*4+dairy
    }else if(z.kind==='processing_park'){
      if(era>=3&&!takeStock(st,{电力:2}))continue
      if((st.耐储食品??0)<capacity&&takeStock(st,{粮食:4,肉类:2}))addCapped('耐储食品',Math.round(7*scale))
      if((st.布匹成衣??0)<capacity&&takeStock(st,{纤维:3}))addCapped('布匹成衣',Math.round(4*scale))
      if((st.皮革制品??0)<capacity&&takeStock(st,{原皮羊毛:3}))addCapped('皮革制品',Math.round(4*scale))
      if(era>=3&&(st.化肥??0)<capacity&&takeStock(st,{天然气:3,电力:2}))addCapped('化肥',Math.round(8*scale))
      if(era>=3&&(st.现代医药??0)<capacity&&takeStock(st,{草药:2,化工火药:1}))addCapped('现代医药',Math.round(5*scale))
    }
  }

  const indPower=tc.demo.adult>0&&c.event!=='洪水'&&(!r||(!r.companies[1].closed&&r.companies[1].staff>0))&&(era<=2||takeStock(st,{电力:2}))
  if(indPower){
    if((st.砖瓦水泥??0)<capacity&&takeStock(st,{石材:3,黏土砂石:3}))addCapped('砖瓦水泥',Math.round(6*scale))
    const smelt=era<=1?{铁矿:4,木炭:2}:era===2?{铁矿:4,煤炭:2}:{铁矿:4,煤炭:2,电力:2}
    if((st.钢材??0)<capacity&&takeStock(st,smelt)){addCapped('钢材',Math.round(5*scale));addCapped('工业废料',1)}
    if(era>=2&&(st.铜材线缆??0)<capacity&&takeStock(st,{铜矿:3}))addCapped('铜材线缆',Math.round(4*scale))
    if(era>=2&&(st.化工火药??0)<capacity&&takeStock(st,{煤炭:2,石材:1}))addCapped('化工火药',Math.round(4*scale))
    if((st.基础工具??0)<capacity&&takeStock(st,{原木:2,钢材:1}))addCapped('基础工具',Math.round(4*scale))
    if(era>=3&&(st.机械零件??0)<capacity&&takeStock(st,{钢材:3,铜材线缆:2,电力:2}))addCapped('机械零件',Math.round(5*scale))
    if(era>=4&&(st.电子芯片??0)<capacity&&takeStock(st,{稀土矿:2,铜材线缆:2,电力:4}))addCapped('电子芯片',Math.round(4*scale))
    if((st.冷兵器甲胄??0)<capacity&&takeStock(st,{钢材:2,原木:2,皮革制品:1}))addCapped('冷兵器甲胄',Math.round(4*scale))
    if(era>=2&&(st.热兵器弹药??0)<capacity&&takeStock(st,{钢材:2,铜材线缆:1,化工火药:2}))addCapped('热兵器弹药',Math.round(5*scale))
    if(era>=4&&(st.高能军备??0)<capacity&&takeStock(st,{特种合金:2,电子芯片:2,高能晶胞:1}))addCapped('高能军备',Math.round(3*scale))
    if((st.甲壳??0)>=1&&(st.特种合金??0)<capacity&&takeStock(st,{钢材:2})){
      addStock(st,'甲壳',-1);addCapped('特种合金',Math.round(4*scale))
    }
    if((st.孢子??0)>=1&&((st.现代医药??0)<capacity||(st.有机肥??0)<capacity)&&takeStock(st,{草药:1})){
      addStock(st,'孢子',-1);addCapped('现代医药',Math.round(6*scale));addCapped('有机肥',Math.round(6*scale))
    }
    if((st.晶核??0)>=1&&(st.高能晶胞??0)<capacity&&era>=4){
      addStock(st,'晶核',-1);addCapped('高能晶胞',Math.round(5*scale))
    }
    if((st.灵质??0)>=1&&(st.高能军备??0)<capacity&&era>=5&&takeStock(st,{电子芯片:1})){
      addStock(st,'灵质',-1);addCapped('高能军备',Math.round(4*scale))
    }
  }

  if(td)for(const k of Object.keys(materialNames) as MonsterMaterial[])td.materials[k]=st[materialNames[k]]??0
  tc.powerGen=Math.round(powerGen)
  tc.powerDemand=era<=2?0:Math.round((6+era*9)*scale+(tc.gov.drones*2))
  tc.foodOutput=foodOut
  tc.livestockOutput=liveOut
  stepTownPollution(map,s,civ,tc,i,season,monthly,ashDays,pollutionAdd)
  if(r&&c.stores<180){
    const grain=Math.min(st.粮食??0,12,Math.floor((foodOut+liveOut)/12))
    if(grain&&adjust(s,i,{粮食:grain}))addStock(st,'粮食',-grain)
  }
}

function stepEnergyLinks(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,monthly:boolean){
  if(monthly){
    for(let idx=0;idx<map.links.length;idx++){
      const l=map.links[idx]
      if(l.sea||!s.counts[l.a].people||!s.counts[l.b].people)continue
      const eraA=townEra(abyss,l.a),eraB=townEra(abyss,l.b)
      if(Math.max(eraA,eraB)<3)continue
      const hasPower=civ.energyLinks.some(e=>e.link===idx&&e.kind==='power')
      if(!hasPower){
        civ.energyLinks.push({id:civ.nextId++,kind:'power',from:l.a,to:l.b,link:idx,capacity:45+Math.max(eraA,eraB)*25,flow:0,hp:100,broken:false})
        addCivLog(civ,civ.day,`${map.towns[l.a].name}与${map.towns[l.b].name}架通跨城高压输电网。`,'energy',map.towns[l.a].p)
      }
      const hasPipe=civ.energyLinks.some(e=>e.link===idx&&e.kind==='pipeline')
      if(!hasPipe&&((civ.towns[l.a].stock.原油??0)>15||(civ.towns[l.b].stock.原油??0)>15)){
        civ.energyLinks.push({id:civ.nextId++,kind:'pipeline',from:l.a,to:l.b,link:idx,capacity:30,flow:0,hp:100,broken:false})
        addCivLog(civ,civ.day,`${map.towns[l.a].name}与${map.towns[l.b].name}铺设跨城输油管道。`,'energy',map.towns[l.a].p)
      }
    }
  }
  for(const e of civ.energyLinks){
    if(!s.counts[e.from].people||!s.counts[e.to].people){e.flow=0;continue}
    if(e.broken||e.hp<=0){
      e.flow=0;e.broken=true
      if(monthly&&e.hp<100){
        e.hp=Math.min(100,e.hp+35)
        if(e.hp>=80){e.broken=false;addCivLog(civ,civ.day,`工程队修复了跨城${e.kind==='power'?'高压输电网':'输油管道'}。`,'energy',map.towns[e.from].p)}
      }
      continue
    }
    const ta=civ.towns[e.from],tb=civ.towns[e.to]
    if(!ta||!tb)continue
    const good=e.kind==='power'?'电力':'原油'
    const sa=ta.stock[good]??0,sb=tb.stock[good]??0
    const a=sa-(e.kind==='power'?ta.powerDemand:0),b=sb-(e.kind==='power'?tb.powerDemand:0)
    const diff=Math.trunc((a-b)/3)
    const move=clamp(diff,-Math.min(e.capacity,Math.max(0,b)),Math.min(e.capacity,Math.max(0,a)))
    e.flow=Math.abs(move)
    if(!move)continue
    addStock(ta.stock,good,-move);addStock(tb.stock,good,move)
  }
}

function renovateTownBuildings(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,tc:TownCivState,i:number){
  const era=townEra(abyss,i),city=s.counts[i].city,plan=map.layout.districts[i]
  if(!city||era===0)return
  const matGood=era<=1?'原木':era<=3?'砖瓦水泥':'特种合金'
  const fallbackGood=era<=3?'石材':'钢材'
  let upgraded=0
  for(let k=0;k<city.levels.length&&upgraded<2;k++){
    const cur=city.kinds?.[String(k)]??plan.parcels[k]?.kind
    if(!cur)continue
    const next=eraTargetKind(cur,era)
    if(!next||next===cur)continue
    if(!takeStock(tc.stock,{[matGood]:4})&&!takeStock(tc.stock,{[fallbackGood]:4}))break
    city.kinds=city.kinds??{}
    city.kinds[String(k)]=next
    upgraded++
  }
  for(const ex of city.extra??[]){
    if(upgraded>=3)break
    const next=eraTargetKind(ex.kind,era)
    if(!next||next===ex.kind)continue
    if(!takeStock(tc.stock,{[matGood]:4})&&!takeStock(tc.stock,{[fallbackGood]:4}))break
    ex.kind=next
    ex.level=Math.min(5,ex.level+1)
    upgraded++
  }
  if(upgraded>0){
    addCivLog(civ,civ.day,`${map.towns[i].name}按「${techEras[era].name}」标准渐进翻新了 ${upgraded} 处城区建筑。`,'economy',map.towns[i].p)
  }
  if(tc.gov.prison.era<era&&takeStock(tc.stock,{[fallbackGood]:4})){
    tc.gov.prison.era=era
  }
  for(const z of civ.zones){
    if(z.town!==i||z.era>=era)continue
    z.era=era
    if(z.kind==='farm_belt'&&era>=4)z.kind='greenhouse'
    else if(z.kind==='greenhouse'&&era>=5)z.kind='vertical_farm'
    else if(z.kind==='pasture'&&era>=5)z.kind='protein_lab'
  }
}

const vehicleFuel=(era:TechEra)=>era<=2?'饲料':era===3?'燃油':era===4?'电力':'高能晶胞'

function syncPower(map:Network,s:Society,tc:TownCivState,era:TechEra){
  const i=tc.town,grid=s.civic?.regions[i].upkeep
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
  syncPower(map,s,tc,era)
  gov.police=Math.max(2,Math.floor(popScale*(gov.regime==='martial_law'?0.9:0.55)))

  const crimePush=Math.round(foodStress*0.45+(tc.powerDeficit>15?10:0)+(td?.refugees??0)*0.25+gangPower*0.7+gov.corruption*0.5-gov.police*1.2-gov.drones*2.2)
  gov.crimeRate=clamp(Math.round(gov.crimeRate*0.75+clamp(crimePush,2,95)*0.25),1,98)
  gov.order=clamp(100-gov.crimeRate+Math.min(18,gov.police+gov.drones)-Math.round(gov.corruption*0.4),5,100)
  const pollDislike=(tc.env?.aqi??0)>=60?1:0
  gov.approval=clamp(gov.approval+(gov.order>60&&foodStress<10&&!pollDislike?1:gov.order<35||foodStress>25||pollDislike?-2:0)-(gov.regime==='martial_law'?1:0),5,100)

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

  f.militia=Math.max(2,Math.round(popScale*(warActive?1.5:0.7)))
  const targetArmy=Math.max(2,Math.round(popScale*(warActive?1.3:0.65)*(gov.regime==='gang_rule'?0.3:1)))
  const recruitPace=f.rationSupply>50&&f.morale>50?2:1
  f.army=f.army<targetArmy?Math.min(targetArmy,f.army+recruitPace):Math.max(targetArmy,f.army-1)
  f.adventurer=Math.max(1,Math.round(popScale*0.45))
  f.coalition=warActive&&era>=2?Math.round(popScale*0.5):0
  f.vigilante=gov.order<45||warActive?Math.round(popScale*0.4):0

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
  f.morale=clamp(Math.round(50+gov.approval*0.3+(f.rationSupply>40?10:-15)),15,100)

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

    if(penalty==='fine'){
      const b=s.civic
      const candidates=s.registry?.rows.filter(([id,born,,home,,until])=>home===i&&until>=0&&s.day-born>=6575&&
        b&&(b.cash[person(id)]??0)>5)??[]
      const payer=candidates[Math.floor(rng(map.seed+303,i,civ.day)*candidates.length)]
      if(!b||!payer||!transfer(b,person(payer[0]),office(i),2,'罚金'))penalty='warn'
    }
    gov.penalties[penalty]++
    if(penalty==='labor'){gov.prison.laborInmates++;if(td)td.wall=Math.min(200,td.wall+1)}
    if(penalty==='prison')gov.prison.inmates++
    if(penalty==='life')gov.prison.lifeInmates++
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
    gov.prison.security=clamp(gov.prison.security+(fed?1:-4),20,95)
  }

  if(monthly&&(gov.prison.inmates>0||gov.prison.laborInmates>0)){
    const released=Math.max(1,Math.floor(gov.prison.inmates*0.22))
    gov.prison.inmates=Math.max(0,gov.prison.inmates-released)
    if(gov.prison.laborInmates>0)gov.prison.laborInmates=Math.max(0,gov.prison.laborInmates-1)
  }

  if(monthly&&gov.crimeRate>=22&&localGangs.length<2&&civ.gangs.length<16){
    const used=new Set<number>([...civ.facilities.map(fc=>fc.p),...civ.zones.map(z=>z.p),...civ.gangs.map(g=>g.p)])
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
  if(order.qty<=0||[from,to].some(i=>!s.counts[i].people||abyss?.towns[i]?.fallen)||civ.units.some(u=>u.kind==='caravan'&&u.town===from))return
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

function dispatchSettlers(map:Network,s:Society,abyss:AbyssState|undefined,civ:CivState,{i,now}:{i:number;now:number}){
  const tc=civ.towns[i],d=tc.demo,t=map.towns[i],era=townEra(abyss,i)
  const macroAvail=Math.min(10,d.adult,Math.max(0,d.total-s.counts[i].people))
  const canRelocate=macroAvail<4&&s.counts[i].people>=36
  if(!s.civic||!s.counts[i].people||(macroAvail<4&&!canRelocate)||civ.units.length>=36||civ.units.some(u=>u.town===i&&u.mission==='migrate'))return
  const hazards=abyss?.sites.filter(st=>st.surface).map(st=>st.p)??[]
  const dest=campSite(map,s,i,civ.day,hazards)
  if(dest===undefined)return
  const team=provisionTeam(civ,i,era)
  if(!team)return
  const settlers=macroAvail>=4?macroAvail:relocateAdults(s,i,4)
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
          if(rel.pact==='rivalry'&&rng(map.seed+i*37,to,civ.day)<0.6)continue
          for(let k=0;k<goods.length;k++){
            const candidate=goods[(offset+k)%goods.length]
            const diff=(tc.stock[candidate]??0)-(dest[candidate]??0)
            if(diff<=5)continue
            const priority=(essentials.has(candidate)&&(dest[candidate]??0)<15?20:0)+(rel.pact==='trade'||rel.pact==='alliance'?8:0)
            const score=diff+priority
            if(score>bestScore){bestTo=to;good=candidate;bestGap=diff;bestScore=score}
          }
        }
        if(bestTo>=0&&good)dispatchGoods(map,s,abyss,civ,{from:i,to:bestTo,good,qty:Math.min(18,Math.floor(bestGap/3)),now:nowMs})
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
      const besiegedIdx=abyss.towns.findIndex((o,idx)=>idx!==i&&o.underSiege&&!o.fallen)
      if(besiegedIdx>=0&&!td?.underSiege&&!civ.units.some(u=>u.town===i&&u.mission==='reinforce'&&u.targetTown===besiegedIdx)){
        spawnUnit(civ,{
          kind:'army',name:`${t.name}援城远征军`,faction:'civil',town:i,targetTown:besiegedIdx,mission:'reinforce',era,
          fromP:t.p,toP:map.towns[besiegedIdx].p,speed:0.1+era*0.03,
          strength:70+tc.forces.army*6+era*34,maxStrength:70+tc.forces.army*6+era*34,
          morale:tc.forces.morale,armed:tc.forces.army+tc.forces.coalition,vehicles:availableVehicles(civ,i),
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
      syncPower(map,s,tc,era)
      return {day:civ.day,town:ti,domain,p:t.p,title:'跨城电网连锁跳闸',effect:`扰动顺着线路波及${t.name}，跨城高压电网受损跳闸，局部断电停摆。`}
    }
    const backup=lucky&&s.civic?Math.min(18*intensity,tc.powerDeficit,Math.max(0,stock(s,ti,'电力')-1)):0
    if(backup&&adjust(s,ti,{电力:-backup}))tc.powerDeficit-=backup
    if(!lucky)tc.powerDeficit=Math.min(tc.powerDemand,tc.powerDeficit+10*intensity)
    syncPower(map,s,tc,era)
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
      const delta=lucky||nx>0.38?(22+intensity*12):-(10+intensity*5)
      const change=td.fallen||!s.counts[ti].people?0:changeResearch(td,delta)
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
      const id=civ.nextId++,gp=findOutskirtsTile(map,map.seed+id*41,ti,new Set(),'红砖监狱',12,28)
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
export function stepCivDay(map:Network,s:Society,abyss?:AbyssState,w?:Pick<World,'seed'|'society'|'abyss'|'civ'|'time'|'bag'|'home'>&Partial<Pick<World,'job'|'harvest'|'depth'|'tectonics'>>,census?:{people:number;births:number}[]){
  const civ=w?.civ??createCiv(map,s,abyss)
  if(w&&!w.civ)w.civ=civ
  civ.day=s.day
  const date=new Date(s.day*86400000),monthly=date.getUTCDate()===1
  const season=Math.floor(((date.getUTCMonth()+10)%12)/3)
  const nowMs=w?.time??s.day*86400000

  for(let i=0;i<civ.towns.length;i++){
    const tc=civ.towns[i]
    const people=s.counts[i].people,d=tc.demo
    if(census){
      const change=people-census[i].people
      d.total=Math.max(people,d.total+change)
      d.deaths+=Math.max(0,census[i].births-change)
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
        if(ally&&takeStock(tc.stock,{粮食:6,基础工具:1})){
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
    stepEnergyAndMaterials(map,s,abyss,civ,tc,i,season,monthly,w?.tectonics?.ashDays??0,w?.tectonics)
    if(monthly)renovateTownBuildings(map,s,abyss,civ,tc,i)
  }
  stepEnergyLinks(map,s,abyss,civ,monthly)
  for(const [i,tc] of civ.towns.entries()){
    if(!s.counts[i].people)continue
    const supplied=Math.min(tc.powerDemand,tc.stock.电力??0)
    addStock(tc.stock,'电力',-supplied)
    tc.powerDeficit=tc.powerDemand-supplied
    stepForcesAndGovernance(map,s,abyss,civ,tc,i,monthly)
    if(monthly&&s.civic){
      const td=abyss?.towns[i],state=td&&researchStatus(map,s,td),city=s.counts[i].city
      const project=state?.canInvest&&!state.hold?state.projects.find(p=>p.build)?.build:undefined
      const extraLen=city?.extra?.length??0
      const needCemetery=(s.registry?.memorials.filter(m=>m[3]===i).length??0)>=4&&!city?.extra?.some(e=>e.kind==='城镇陵园')
      const wantSprawl=!!city&&(tc.demo.total>tc.demo.capacity*0.72||s.counts[i].people>=(city.levels.length+extraLen)*3.8||needCemetery||(s.counts[i].stores>=75&&extraLen<2+(td?.techEra??0)*2))
      if(project||wantSprawl)expandSuburb(map,s,i,td?.techEra,project,w?.tectonics)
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
      const safe=!w.abyss?.sites.some(st=>st.surface&&distance(st.p,u.p)<44)
      if(u.settlers&&safe&&foundRefugeeSettlement(map,w.society,u.town,year,u.settlers,u.p)){
        const td=w.abyss?.towns[u.town]
        if(td)td.refugees=Math.max(0,td.refugees-u.settlers)
        civ.units.splice(idx,1)
      }else reverseUnit(u)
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
        const ad=civ.groupAdapt[String(b.targetId)]??={melee:0,ballistic:0,explosive:0,energy:0}
        adaptMit=Math.max(0.42,1-ad[b.damageType]/180)
        ad[b.damageType]=Math.min(95,ad[b.damageType]+2)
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

    if(petP!==undefined&&distance(petP,b.p)<=26&&b.rounds===1)civ.pet.battlesSeen++

    if(b.status!=='active'){
      resolveBattleOutcome(w,map,civ,b,participants)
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
