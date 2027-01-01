import type {World} from './companionWorld'
import {civilization} from './worldCivilization'
import {materialNames} from './worldAbyssData'
import {cols,distance,rows} from './worldMap'
import {
  battleKindNames,chaosDomainNames,civGoods,damageTypes,energySpecMap,fieldUnitNames,gangKindNames,
  penaltyOrder,regimeNames,zoneBuildSpecs,zoneNames,type ButterflyChain,type CivState
} from './worldCivData'
import {MAX_ECON_MONEY,validTownEconomy} from './worldEconomy'

const emergencyCleanKinds=new Set(['hydro_dam','wind_farm','tidal_plant','solar_farm'])
const emergencyCleanCost:Record<string,number>={原木:8,石材:6}
const railCostLimits:Record<string,Record<string,number>>={
  steam:{钢材:24,原木:24,石材:16},
  electric:{钢材:16,铜材线缆:12},
  maglev:{特种合金:16,电子芯片:8}
}
function validPaidCostFor(cat:string,kind:string,pc:Record<string,number|undefined>):boolean{
  const entries=Object.entries(pc)
  if(entries.length>8)return false
  const fits=(allowed:Partial<Record<string,number>>)=>entries.every(([k,v])=>{
    const cap=allowed[k]
    return cap!==undefined&&v!==undefined&&int(v,1,cap)
  })
  if(cat==='facility'){
    const sp=energySpecMap.get(kind as never)
    if(!sp)return false
    return fits(sp.buildCost)||(emergencyCleanKinds.has(kind)&&fits(emergencyCleanCost))
  }
  if(cat==='zone'||cat==='zone_upgrade'){
    const zs=zoneBuildSpecs[kind as keyof typeof zoneBuildSpecs]
    return !!zs&&fits(zs.cost)
  }
  if(cat==='rail'){
    const lim=railCostLimits[kind]
    return !!lim&&fits(lim)
  }
  return false
}
function maxPaidCashFor(cat:string,kind:string):number{
  if(cat==='facility'){
    const sp=energySpecMap.get(kind as never)
    return sp?Math.max(sp.buildCash,emergencyCleanKinds.has(kind)?12:0):0
  }
  if(cat==='zone'||cat==='zone_upgrade'){
    return zoneBuildSpecs[kind as keyof typeof zoneBuildSpecs]?.cash??0
  }
  if(cat==='rail')return 120
  return 0
}

const MAX=Number.MAX_SAFE_INTEGER
const int=(v:unknown,lo=0,hi=MAX)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=lo&&v<=hi
const num=(v:unknown,lo=0,hi=MAX)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi
const short=(v:unknown,max=256)=>typeof v==='string'&&v.length>0&&v.length<=max

export function validCiv(w:Pick<World,'civ'|'society'>&Partial<Pick<World,'seed'>>):boolean{
  const c=w.civ
  if(c===undefined)return true
  if(!c||typeof c!=='object'||Array.isArray(c))return false
  const s=c as CivState
  const maxTile=cols*rows-1
  const maxLinks=w.seed!==undefined?civilization(w.seed).links.length:32
  if(s.version!==1||!int(s.day)||!int(s.nextId,1)||!int(s.exiles)||!int(s.totalMacroPop))return false
  if(!Array.isArray(s.towns)||s.towns.length!==w.society.counts.length)return false

  for(const [idx,t] of s.towns.entries()){
    if(!t||t.town!==idx)return false
    const d=t.demo
    if(d?.displaced!==undefined&&!int(d.displaced))return false
    if(!d||!int(d.total)||!int(d.young)||!int(d.adult)||!int(d.elder)||!int(d.births)||!int(d.deaths)||
      !int(d.stage,1,4)||!int(d.capacity)||!int(d.birthRate,0,200)||!int(d.deathRate,0,300)||!int(d.lifeExp,1,300)||!int(d.babyBoom,0,120))return false
    if(!t.stock||typeof t.stock!=='object'||Array.isArray(t.stock))return false
    for(const v of Object.values(t.stock))if(!int(v))return false
    const f=t.forces
    if(!f||![f.militia,f.army,f.adventurer,f.coalition,f.vigilante,f.vehicles].every(v=>int(v))||
      ![f.morale,f.training,f.ammoSupply,f.rationSupply,f.fuelSupply].every(v=>int(v,0,100)))return false
    const g=t.gov
    if(!g||!(g.regime in regimeNames)||!int(g.order,0,100)||!int(g.approval,0,100)||!int(g.corruption,0,100)||
      !int(g.taxRate,0,100)||typeof g.gunControl!=='boolean'||typeof g.deathPenalty!=='boolean'||typeof g.rationing!=='boolean'||
      !int(g.police)||!int(g.drones)||!int(g.crimeRate,0,100)||!g.penalties||!penaltyOrder.every(k=>int(g.penalties[k])))return false
    const pr=g.prison
    if(!pr||!int(pr.p,0,maxTile)||!int(pr.era,0,6)||!int(pr.hp,0,100)||!int(pr.inmates)||!int(pr.lifeInmates)||
      !int(pr.laborInmates)||!int(pr.security,0,100)||typeof pr.powerLost!=='boolean')return false
    if(t.env!==undefined&&(!t.env||typeof t.env!=='object'||Array.isArray(t.env)||
      ![t.env.air,t.env.water,t.env.soil,t.env.aqi].every(v=>int(v,0,100))))return false
    if(t.domains!==undefined){
      const dm=t.domains
      if(!dm||typeof dm!=='object'||Array.isArray(dm)||!int(dm.civEra,0,6)||
        ![dm.science,dm.industry,dm.agro,dm.urban,dm.energy,dm.transit,dm.military,dm.medical,dm.education,dm.info,dm.automation,dm.living]
          .every(v=>int(v,0,100)))return false
    }
    if(t.assets!==undefined){
      const a=t.assets
      if(!a||typeof a!=='object'||Array.isArray(a)||
        ![a.tractors,a.locomotives,a.trucks,a.machines,a.robots,a.spacecraft,a.orbitalCollectors].every(v=>int(v)))return false
    }
    if(t.assetOps!==undefined){
      const o=t.assetOps
      if(!o||typeof o!=='object'||Array.isArray(o)||
        ![o.brokenTractors,o.brokenLocomotives,o.brokenTrucks,o.brokenMachines,o.brokenRobots,o.brokenSpacecraft,
          o.activeTractors,o.activeLocomotives,o.activeTrucks,o.activeMachines,o.activeRobots,o.activeSpacecraft,
          o.drivers,o.agroCrew,o.techCrew].every(v=>int(v)))return false
    }
    if(t.queue!==undefined){
      const qIds=new Set<number>()
      if(!Array.isArray(t.queue)||t.queue.length>16||!t.queue.every(q=>{
        if(!q||!int(q.id,1)||qIds.has(q.id)||!['facility','zone','zone_upgrade','rail'].includes(q.category)||!short(q.kind,32)||
          !int(q.p,0,maxTile)||!int(q.era,0,6)||!int(q.progress)||!int(q.totalWork,1)||q.progress>q.totalWork||
          (q.targetId!==undefined&&!int(q.targetId)))return false
        qIds.add(q.id)
        if(q.paidPayer!==undefined){
          const okLocal=typeof q.paidPayer==='string'&&(q.category==='rail'?/^f\d+_[0-5]$/.test(q.paidPayer):new RegExp(`^f${idx}_[0-5]$`).test(q.paidPayer))
          if(!okLocal)return false
        }
        if(q.paidShares!==undefined){
          if(!q.paidShares||typeof q.paidShares!=='object'||Array.isArray(q.paidShares))return false
          const entries=Object.entries(q.paidShares)
          if(entries.length>4)return false
          let sum=0
          for(const [acc,amt] of entries){
            const okAcc=q.category==='rail'?/^f\d+_[0-5]$/.test(acc):new RegExp(`^f${idx}_[0-5]$`).test(acc)
            if(!okAcc||!int(amt,1,maxPaidCashFor(q.category,q.kind)))return false
            sum+=amt
          }
          if(sum>maxPaidCashFor(q.category,q.kind))return false
        }
        const kindValid=q.category==='facility'?energySpecMap.has(q.kind as never)
          :q.category==='zone'?(q.kind in zoneNames)
          :q.category==='zone_upgrade'?((q.kind in zoneNames)&&q.targetId!==undefined&&int(q.targetId,1)&&
            Array.isArray(s.zones)&&s.zones.some(z=>!!z&&z.id===q.targetId&&z.town===idx))
          :(q.targetId!==undefined&&int(q.targetId,0,maxLinks-1)&&['steam','electric','maglev'].includes(q.kind))
        if(!kindValid)return false
        if(q.paidCash!==undefined&&!int(q.paidCash,0,maxPaidCashFor(q.category,q.kind)))return false
        if(q.paidYuan!==undefined&&!int(q.paidYuan,0,MAX_ECON_MONEY))return false
        if(q.paidCost!==undefined){
          if(!q.paidCost||typeof q.paidCost!=='object'||Array.isArray(q.paidCost)||!validPaidCostFor(q.category,q.kind,q.paidCost))return false
        }
        return true
      }))return false
    }
    if(t.pendingRefunds!==undefined){
      if(!Array.isArray(t.pendingRefunds)||t.pendingRefunds.length>16||!t.pendingRefunds.every(pr=>
        !!pr&&typeof pr.payer==='string'&&/^f\d+_[0-5]$/.test(pr.payer)&&
        typeof pr.from==='string'&&new RegExp(`^f${idx}_[0-5]$`).test(pr.from)&&int(pr.amount,1,10000)
      ))return false
    }
    if(t.grid!==undefined){
      const gr=t.grid
      if(!gr||typeof gr!=='object'||Array.isArray(gr)||!int(gr.storage)||!int(gr.storageCap)||gr.storage>gr.storageCap||
        typeof gr.hospitalPowered!=='boolean'||!int(gr.priorityCut)||!int(gr.lossPct,0,100))return false
    }
    if(t.econ!==undefined&&!validTownEconomy(t.econ))return false
    if(![t.renovationDue,t.powerGen,t.powerDemand,t.powerDeficit,t.foodOutput,t.livestockOutput,t.deepBreaches].every(v=>int(v))||
      !int(t.citizenArmedPct,0,100))return false
  }

  if(!Array.isArray(s.facilities)||!s.facilities.every(f=>f&&int(f.id,1)&&int(f.town,0,s.towns.length-1)&&
    energySpecMap.has(f.kind)&&int(f.p,0,maxTile)&&int(f.era,0,6)&&int(f.hp,0,100)&&typeof f.active==='boolean'))return false

  if(!Array.isArray(s.energyLinks)||!s.energyLinks.every(e=>e&&int(e.id,1)&&(e.kind==='power'||e.kind==='pipeline')&&
    int(e.from,0,s.towns.length-1)&&int(e.to,0,s.towns.length-1)&&int(e.link,0,maxLinks-1)&&int(e.capacity)&&int(e.flow)&&
    int(e.hp,0,100)&&typeof e.broken==='boolean'))return false

  if(!Array.isArray(s.zones)||!s.zones.every(z=>z&&int(z.id,1)&&int(z.town,0,s.towns.length-1)&&(z.kind in zoneNames)&&
    int(z.p,0,maxTile)&&int(z.era,0,6)&&int(z.scale,1)&&int(z.hp,0,100)&&(z.livestock===undefined||int(z.livestock))))return false

  if(!Array.isArray(s.gangs)||!s.gangs.every(g=>g&&int(g.id,1)&&short(g.name,64)&&(g.kind in gangKindNames)&&
    int(g.town,0,s.towns.length-1)&&int(g.p,0,maxTile)&&int(g.era,0,6)&&int(g.members)&&int(g.weapons)&&int(g.vehicles)&&
    int(g.funds)&&int(g.hp,0,100)&&typeof g.discovered==='boolean'&&int(g.notoriety,0,100)&&int(g.raidedDay)))return false

  if(!Array.isArray(s.units)||!s.units.every(u=>u&&int(u.id,1)&&(u.kind in fieldUnitNames)&&short(u.name,64)&&
    ['civil','gang','monster'].includes(u.faction)&&int(u.town,0,s.towns.length-1)&&int(u.era,0,6)&&
    int(u.fromP,0,maxTile)&&int(u.toP,0,maxTile)&&int(u.p,0,maxTile)&&num(u.progress,0,1)&&num(u.speed,0,10)&&
    num(u.strength,0)&&num(u.maxStrength,1)&&num(u.morale,0,100)&&int(u.armed)&&int(u.vehicles)&&
    num(u.supplies,0,100)&&num(u.fuel,0,100)&&['moving','fighting','returning'].includes(u.state)&&int(u.bornAt)&&
    (u.stepAt===undefined||int(u.stepAt))&&(u.pace===undefined||num(u.pace,0,80))&&
    (u.stop===undefined||int(u.stop))&&(u.drone===undefined||typeof u.drone==='boolean')&&
    (u.settlers===undefined||u.kind==='refugee'&&u.mission==='migrate'&&int(u.settlers,4,10))&&
    (u.prisoners===undefined||u.mission==='escort_prisoner'&&int(u.prisoners))&&
    (u.cargo===undefined||u.cargo&&typeof u.cargo==='object'&&!Array.isArray(u.cargo)&&
      (u.mission==='trade'||u.mission==='purge_nest'||u.mission==='explore_nest')&&
      Object.entries(u.cargo).every(([k,v])=>civGoods.includes(k)&&int(v,1,999999)))&&
    (u.specimens===undefined||u.state==='returning'&&(u.mission==='purge_nest'||u.mission==='explore_nest'||u.mission==='reinforce'||u.mission==='patrol')&&
      u.specimens&&typeof u.specimens==='object'&&!Array.isArray(u.specimens)&&
      Object.entries(u.specimens).every(([k,v])=>Object.prototype.hasOwnProperty.call(materialNames,k)&&int(v,1)))&&
    (u.route===undefined||Array.isArray(u.route)&&u.route.length>0&&u.route.length<=2048&&u.route[u.route.length-1]===u.toP&&
      u.route.includes(u.p)&&u.route.every((p,i)=>int(p,0,maxTile)&&(!i||distance(p,u.route![i-1])===1)))))return false

  if(!Array.isArray(s.battles)||!s.battles.every(b=>b&&int(b.id,1)&&(b.kind in battleKindNames)&&int(b.p,0,maxTile)&&
    int(b.town,0,s.towns.length-1)&&int(b.era,0,6)&&damageTypes.includes(b.damageType)&&short(b.attackerName,64)&&
    short(b.defenderName,64)&&int(b.attHp)&&int(b.attMax,1)&&int(b.defHp)&&int(b.defMax,1)&&int(b.rounds)&&
    int(b.startedAt)&&int(b.lastAt)&&['active','att_win','def_win','retreat'].includes(b.status)))return false

  if(!s.groupAdapt||typeof s.groupAdapt!=='object'||Array.isArray(s.groupAdapt))return false
  for(const row of Object.values(s.groupAdapt)){
    if(!row||typeof row!=='object'||!damageTypes.every(dt=>int(row[dt],0,100)))return false
  }

  const p=s.pet
  if(!p||!int(p.knownEra,0,6)||!int(p.gearEra,0,6)||!short(p.weapon,48)||!short(p.armor,48)||
    (p.vehicleId!==undefined&&!short(p.vehicleId,32))||!int(p.vehicleFuel,0,100)||
    !int(p.battlesSeen)||!int(p.bounties)||!int(p.wanted,0,100))return false

  if(!Array.isArray(s.logs)||!s.logs.every(l=>l&&int(l.day)&&short(l.text,256)&&
    (l.p===undefined||int(l.p,0,maxTile))))return false

  if(s.chaos!==undefined){
    const ch=s.chaos
    const validChain=(bc:ButterflyChain)=>!!bc&&int(bc.id,1)&&int(bc.originTown,0,s.towns.length-1)&&
      ['pet','npc','wildlife','infra'].includes(bc.originKind)&&
      ['active','settled','fizzled'].includes(bc.status)&&int(bc.intensity,1,3)&&int(bc.nextDay)&&
      Array.isArray(bc.steps)&&bc.steps.length>=1&&bc.steps.length<=6&&
      bc.steps.every(st=>!!st&&int(st.day)&&int(st.town,0,s.towns.length-1)&&(st.domain in chaosDomainNames)&&
        int(st.p,0,maxTile)&&short(st.title,64)&&short(st.effect,256))
    if(!ch||typeof ch!=='object'||Array.isArray(ch))return false
    if(!num(ch.x,0,1)||!num(ch.y,0,1)||!int(ch.tension,0,100)||!int(ch.lastDay))return false
    if(!Array.isArray(ch.chains)||ch.chains.length>8||!ch.chains.every(validChain))return false
    if(!Array.isArray(ch.history)||ch.history.length>24||!ch.history.every(validChain))return false
  }

  if(s.relations!==undefined){
    if(!s.relations||typeof s.relations!=='object'||Array.isArray(s.relations)||Object.keys(s.relations).length>64)return false
    for(const [k,v] of Object.entries(s.relations)){
      const m=/^(\d+)-(\d+)$/.exec(k)
      if(!m||+m[1]>=+m[2]||+m[2]>=s.towns.length)return false
      if(!v||typeof v!=='object'||!int(v.trust,0,100)||!['none','trade','alliance','rivalry'].includes(v.pact))return false
    }
  }

  if(s.railways!==undefined){
    if(!Array.isArray(s.railways)||s.railways.length>32||!s.railways.every(rl=>!!rl&&int(rl.link,0,maxLinks-1)&&
      ['steam','electric','maglev'].includes(rl.gauge)&&int(rl.hp,0,100)&&int(rl.builtPct,0,100)&&int(rl.freightTotal)))return false
  }
  if(s.econVersion!==undefined&&s.econVersion!==1)return false

  return true
}
