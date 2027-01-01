import type {World} from './companionWorld'
import {normalizeTechnology,researchShift,stepTechnology} from './worldTechnology'
import {civilization,type Network} from './worldCivilization'
import {customDefenseBonus,damageNearbyStructures,recordChronicle} from './worldExpansion'
import {damageTownLot,demolishTownLot,lotHp,lotKind,lotRemoved,repairTownLot,repurposeTownLot} from './worldTown'
import {defenseBonds} from './worldFinance'
import {abandon,adjust,capacity,firm,office,record,resettleTown,stock,transfer} from './worldLedger'
import {cols,distance,noise,passable,regionOf,regions,rows,sites,terrain,wet,xOf,yOf} from './worldMap'
import {applyWarCasualties,migrate,passengersAway,personName,resettleTownFrom} from './worldPopulation'
import type {Society} from './worldSociety'
import {
  abyssStages,cladeOrder,clades,outcomeMeta,petPathNames,
  stageIndex,techEras,traitNames,warRoleOrder,
  type AbyssStage,type AbyssState,type EvolutionTrait,type MonsterClade,
  type MonsterGroup,type MonsterMaterial,type PetAbyssState,type PetPath,type SiteHabitat,
  type SpeciesInteraction,type TechEra,type TownDefense,type UndergroundSite,type WarRole,
  type WorldOutcome
} from './worldAbyssData'

const zeroMaterials=():Record<MonsterMaterial,number>=>({chitin:0,core:0,spore:0,ectoplasm:0})
const zeroRoles=():Record<WarRole,number>=>({
  soldier:0,adventurer:0,artisan:0,researcher:0,medic:0,engineer:0,hauler:0,scout:0,merchant:0
})
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v))
const rng=(seed:number,a:number,b:number)=>noise(seed+a*97,b*131+17)

const cladePrefixes:Record<MonsterClade,string[]>={
  swarm:['裂颚虫群','暗隧蝗巢','蚀骨甲群','夜行蛛潮'],
  mineral:['玄晶岩兽','赤铁矿傀','深脉晶簇','黑曜石甲'],
  fungal:['幽光菌母','腐雾孢潮','紫伞菌群','根须菌网'],
  behemoth:['地脉巨蟒','熔渊巨兽','古渊泰坦','裂谷巨鳄'],
  spectral:['渊影游灵','寒脉幽蛛','回声噬灵','星骸幻影'],
  sapient:['深渊掘民','暗脉智族','晶语氏族','古遗地裔']
}

const siteSuffix:Record<SiteHabitat,string[]>={
  burrow:['地洞','暗穴','裂隙'],
  mine:['废矿','旧坑','深井'],
  dungeon:['地下城','深窟','石廊'],
  subriver:['暗河','伏流','幽潭'],
  volcanic:['火窟','熔洞','热隙'],
  ruin:['古遗迹','沉殿','秘库']
}

const maxAbyssHistory=200
const maxAbyssSites=48
const maxSurfaceNests=12
const maxAbyssGroups=64

function trimHistory(a:AbyssState){
  while(a.history.length>maxAbyssHistory){
    const minorIdx=a.history.findIndex(h=>!h.major)
    a.history.splice(minorIdx>=0?minorIdx:0,1)
  }
}

function addLog(a:AbyssState,day:number,text:string,major=false,p?:number){
  a.history.push(p===undefined?{day,text,major}:{day,text,major,p})
  if(a.history.length>maxAbyssHistory)trimHistory(a)
}

function pickCladeForHabitat(seed:number,salt:number,habitat:SiteHabitat,depth:number):MonsterClade{
  const pool=cladeOrder.filter(c=>clades[c].habitats.includes(habitat))
  if(depth>=4&&rng(seed,salt,19)<0.34)return rng(seed,salt,23)<0.55?'sapient':'behemoth'
  if(depth>=3&&rng(seed,salt,29)<0.25)return 'spectral'
  return pool[Math.floor(rng(seed,salt,31)*pool.length)]??'swarm'
}

const groupAdjectives=['幽冥','深脉','暗岩','寒雾','赤渊','古窟','星沉','伏流','裂谷','霜脉','玄幽','荒寂']
const caveAdjectives=['深脉','幽暗','古裂','玄岩','潜流','沉渊','赤脉','寒渊','断层','暗窟']
const tamedCubNames:Record<MonsterClade,string[]>={
  swarm:['小甲壳','绒蛛仔','萤虫仔'],
  mineral:['小晶岩','圆石仔','星矿仔'],
  fungal:['小菌灵','软孢仔','荧光菇仔'],
  behemoth:['小岩兽','幼鳞仔','地脉幼兽'],
  spectral:['小幽灵','微光灵','霜影仔'],
  sapient:['小掘民','晶语童','地裔伙伴']
}
function naturalGroupName(clade:MonsterClade,site:UndergroundSite,id:number,seed:number){
  const names=cladePrefixes[clade]
  const base=names[id%names.length]
  const adj=groupAdjectives[Math.abs(seed+id*7+site.region*3)%groupAdjectives.length]
  return adj.slice(0,1)+base
}
function naturalSiteName(region:number,habitat:SiteHabitat,surface:boolean,id:number,seed:number){
  if(surface)return `${regions[region].name}地表巢穴`
  const adj=caveAdjectives[Math.abs(seed+id*5+region*11)%caveAdjectives.length]
  const suf=siteSuffix[habitat][id%siteSuffix[habitat].length]
  return `${regions[region].name}${adj}${suf}`
}
function naturalTamedName(clade:MonsterClade,id:number){
  const pool=tamedCubNames[clade]
  return pool[id%pool.length]
}

function makeGroup(a:AbyssState,seed:number,site:UndergroundSite,clade:MonsterClade,pop:number,day:number,faction?:number):MonsterGroup{
  const id=a.nextId++
  const spec=clades[clade]
  const name=naturalGroupName(clade,site,id,seed)
  const deepBonus=Math.max(0,site.depth-2)
  return {
    id,clade,name,siteId:site.id,pop:Math.max(1,Math.round(pop)),biomass:Math.round(pop*10),
    hunger:12,age:0,dormantUntil:site.depth>=4&&rng(seed,id,7)<0.4?day+18+Math.floor(rng(seed,id,11)*45):0,
    intel:clamp(spec.intel+deepBonus*4+Math.floor((rng(seed,id,13)-0.5)*10),5,100),
    aggression:clamp(spec.aggression+Math.floor((rng(seed,id,17)-0.5)*18),8,100),
    social:clamp(spec.social+Math.floor((rng(seed,id,21)-0.5)*14),5,100),
    tier:clamp(1+Math.floor(deepBonus/2),1,5),
    weaponAdapt:0,diseaseAdapt:0,envAdapt:clamp(12+site.depth*4,0,100),
    traits:clade==='sapient'&&site.depth>=4?['tool_use']:[],
    faction:faction??id,diplomacy:clade==='sapient'?15:0,kills:0,losses:0
  }
}

function initialTownDefense(town:number,people:number,civicTech:number):TownDefense{
  // All new worlds start every town at Era 0 (Primitive Age); only legacy pre-abyss saves with earned civicTech inherit Era 1/2.
  const era:TechEra=civicTech>=5?2:civicTech>=2?1:0
  return {
    town,wall:era>=1?18:6,tower:era>=1?1:0,fort:0,shelter:Math.max(8,Math.floor(people*0.35)),
    alert:0,evacuated:0,patrol:0,scoutNet:12,techEra:era,techProgress:0,techPeak:era,
    roles:zeroRoles(),arsenal:Math.max(4,Math.floor(people*0.2)),supplies:Math.max(20,people),
    materials:zeroMaterials(),warTax:0,warBonds:0,curfew:false,conscription:false,
    hoarding:0,relief:0,refugees:0,fallen:false,occupiedBy:0,underSiege:false,siegeDays:0,
    raidsRepelled:0,casualties:0,truceWith:0,lastExpedition:-30,intelShared:0
  }
}

export function createAbyss(seed:number,day:number,society:Society,home:number):AbyssState{
  const map=civilization(seed)
  const seeds:UndergroundSite[]=[]
  let nextId=1
  const layers:{p:number;habitat:SiteHabitat;depth:number}[]=[
    {p:sites.mine,habitat:'mine',depth:1},
    {p:regions[1].center,habitat:'burrow',depth:1},
    {p:regions[2].center,habitat:'subriver',depth:2},
    {p:regions[3].center,habitat:'dungeon',depth:2},
    {p:regions[4].center,habitat:'subriver',depth:3},
    {p:regions[5].center,habitat:'mine',depth:3},
    {p:regions[6].center,habitat:'dungeon',depth:3},
    {p:regions[7].center,habitat:'burrow',depth:3},
    {p:regions[8].center,habitat:'ruin',depth:4},
    {p:regions[9].center,habitat:'dungeon',depth:4},
    {p:regions[10].center,habitat:'subriver',depth:5},
    {p:regions[11].center,habitat:'volcanic',depth:5},
    {p:regions[5].center,habitat:'volcanic',depth:5},
    {p:regions[8].center,habitat:'ruin',depth:5}
  ]
  for(const [idx,entry] of layers.entries()){
    const id=nextId++
    const area=regionOf(entry.p)
    const suffixList=siteSuffix[entry.habitat]
    const prefix=entry.depth>=4?'深脉':'';
    const name=idx>=12?naturalSiteName(area,entry.habitat,false,id,seed):regions[area].name+prefix+suffixList[idx%suffixList.length]
    const temp=entry.habitat==='volcanic'?42+entry.depth*4:entry.habitat==='subriver'?10-entry.depth:16-entry.depth*2+Math.round((rng(seed,idx,9)-0.5)*14)
    seeds.push({
      id,name,habitat:entry.habitat,p:entry.p,region:area,depth:entry.depth,surface:false,
      capacity:42+entry.depth*22+Math.floor(rng(seed,idx,11)*24),
      resources:68+entry.depth*20,spore:entry.habitat==='subriver'||entry.habitat==='burrow'?14:4,
      temp,clearedDay:0,discovered:false,links:[],shelterPop:0
    })
  }
  for(let i=0;i<seeds.length;i++){
    const adjacent=seeds
      .filter(s=>s.id!==seeds[i].id&&Math.abs(s.depth-seeds[i].depth)<=1)
      .sort((a,b)=>distance(seeds[i].p,a.p)-distance(seeds[i].p,b.p))
      .slice(0,2)
    for(const other of adjacent){
      if(!seeds[i].links.includes(other.id))seeds[i].links.push(other.id)
      if(!other.links.includes(seeds[i].id))other.links.push(seeds[i].id)
    }
  }
  const towns=map.towns.map((_,i)=>initialTownDefense(i,society.counts[i]?.people??0,society.civic?.regions[i]?.tech??0))
  const pet:PetAbyssState={
    path:'ranch',ranchDefense:12,ranchIntegrity:100,ranchDestroyed:false,
    injuryDays:0,exiled:false,campTile:home,missions:0,rescued:0,
    materials:zeroMaterials(),tamed:[],grief:0,fallenFriends:[],lastPathDay:day
  }
  const state:AbyssState={
    version:1,day,nextId,stage:'dormant',outcome:'evolving',seismic:4,surfaceNests:0,
    totalMonsters:0,totalCasualties:0,totalMonsterLosses:0,activeWars:0,peaceTreaties:0,monsterKingdoms:0,
    sites:seeds,groups:[],relations:[],towns,pet,history:[]
  }
  const deepSites=seeds.filter(s=>s.depth>=4)
  for(const [idx,site] of deepSites.entries()){
    const clade=idx<cladeOrder.length?cladeOrder[idx]:pickCladeForHabitat(seed,idx+40,site.habitat,site.depth)
    const initPop=clade==='behemoth'?2:clade==='swarm'?16:clade==='fungal'?11:6
    state.groups.push(makeGroup(state,seed,site,clade,initPop,day))
  }
  state.totalMonsters=state.groups.reduce((n,g)=>n+g.pop,0)
  addLog(state,day,'地底深层暗脉（4~5层）传来微弱震颤，未知生态开始在深渊中潜伏孕育。',true,deepSites[0]?.p)
  return state
}

function abyssKnownToSurface(a:AbyssState){
  return a.stage!=='dormant'
    ||a.surfaceNests>0
    ||a.sites.some(st=>st.discovered)
    ||a.towns.some(t=>t.underSiege||t.fallen)
    ||a.pet.ranchDestroyed||a.pet.exiled||a.pet.injuryDays>0
    ||a.pet.fallenFriends.length>0||a.pet.tamed.length>0
}

export function ensureAbyss(w:Pick<World,'seed'|'society'|'home'|'abyss'|'chronicle'>):AbyssState{
  if(!w.abyss){
    w.abyss=createAbyss(w.seed,w.society.day,w.society,w.home)
  }else{
    const map=civilization(w.seed)
    while(w.abyss.towns.length<map.towns.length){
      const i=w.abyss.towns.length
      w.abyss.towns.push(initialTownDefense(i,w.society.counts[i]?.people??0,w.society.civic?.regions[i]?.tech??0))
    }
    for(const t of w.abyss.towns)normalizeTechnology(t)
    if(!abyssKnownToSurface(w.abyss)){
      w.abyss.pet.path='ranch'
      w.abyss.pet.missions=0
      w.abyss.pet.rescued=0
      if(w.chronicle?.length){
        w.chronicle=w.chronicle.filter(e=>e.kind!=='monster_fought'&&e.kind!=='monster_seen')
      }
    }
    const siteMap=new Map(w.abyss.sites.map(st=>[st.id,st]))
    for(const st of w.abyss.sites){
      if(/#\d+$/.test(st.name))st.name=naturalSiteName(st.region,st.habitat,st.surface,st.id,w.seed)
    }
    for(const g of w.abyss.groups){
      if(/#\d+$/.test(g.name)){
        const st=siteMap.get(g.siteId)
        g.name=st?naturalGroupName(g.clade,st,g.id,w.seed):g.name.replace(/#\d+$/,'')
      }
    }
    for(const t of w.abyss.pet.tamed){
      if(/#\d+$/.test(t.name))t.name=naturalTamedName(t.clade,t.id)
    }
    if(w.abyss.history.length>maxAbyssHistory)trimHistory(w.abyss)
  }
  return w.abyss
}

function groupPower(g:MonsterGroup){
  const spec=clades[g.clade]
  const traitBonus=1+g.traits.length*0.14+(g.traits.includes('hive_mind')?0.2:0)+(g.traits.includes('tool_use')?0.18:0)
  const effectivePop=Math.pow(Math.max(1,g.pop),0.72)
  return effectivePop*(spec.power*0.6+spec.armor*0.25)*(1+(g.tier-1)*0.32)*(1+g.weaponAdapt/160)*traitBonus
}

function townDefensePower(td:TownDefense,people:number){
  const eraBonus=techEras[td.techEra].powerBonus
  const fighters=td.roles.soldier*1.25+td.roles.adventurer*1.45+td.roles.scout*0.4
  const gear=0.75+Math.min(1.8,td.arsenal/Math.max(12,fighters*1.6))
  const fortBonus=1+td.wall/90+td.tower*0.09+td.fort*0.16
  const militia=Math.sqrt(Math.max(0,people))*0.35
  return (fighters*10+militia*6)*eraBonus*gear*fortBonus
}

function findNearestTown(map:Network,p:number){
  let best=0,bestDist=Infinity
  for(let i=0;i<map.towns.length;i++){
    const d=distance(p,map.towns[i].p)
    if(d<bestDist){bestDist=d;best=i}
  }
  return {town:best,dist:bestDist}
}

function stepUnderground(a:AbyssState,seed:number,map:Network){
  const day=a.day
  const siteMap=new Map(a.sites.map(s=>[s.id,s]))
  const sitePop=new Map<number,number>()
  for(const g of a.groups)sitePop.set(g.siteId,(sitePop.get(g.siteId)??0)+g.pop)

  for(const site of a.sites){
    const regen=site.habitat==='volcanic'?7:site.habitat==='subriver'?9:site.habitat==='ruin'?6:8
    site.resources=clamp(site.resources+regen-Math.floor((sitePop.get(site.id)??0)*0.07),0,260+site.depth*45)
    if(site.spore>25){
      for(const lid of site.links){
        const nb=siteMap.get(lid)
        if(nb&&nb.spore<site.spore-12)nb.spore=clamp(nb.spore+1,0,100)
      }
    }
    if(site.clearedDay>0&&day-site.clearedDay>40&&(sitePop.get(site.id)??0)===0&&rng(seed,site.id,day)<0.045){
      const neighborGroup=a.groups.find(g=>site.links.includes(g.siteId)&&g.pop>=10&&g.dormantUntil<=day)
      if(neighborGroup){
        const split=Math.max(3,Math.floor(neighborGroup.pop*0.3))
        neighborGroup.pop-=split
        const spawned=makeGroup(a,seed,site,neighborGroup.clade,split,day,neighborGroup.faction)
        spawned.traits=[...neighborGroup.traits]
        spawned.weaponAdapt=Math.floor(neighborGroup.weaponAdapt*0.8)
        a.groups.push(spawned)
        site.clearedDay=0
        addLog(a,day,`${neighborGroup.name}的分支重新占据了已清理的${site.name}。`,false,site.p)
      }
    }
  }

  for(const g of a.groups){
    const site=siteMap.get(g.siteId)
    if(!site||g.pop<=0)continue
    const spec=clades[g.clade]
    g.age++
    if(g.dormantUntil>day){
      if(site.resources>65&&site.temp>=spec.tempMin&&site.temp<=spec.tempMax&&rng(seed,g.id,day)<0.08){
        g.dormantUntil=day
        addLog(a,day,`休眠多年的${g.name}在${site.name}重新苏醒。`,true,site.p)
      }else continue
    }

    const tempFit=site.temp>=spec.tempMin-g.envAdapt*0.25&&site.temp<=spec.tempMax+g.envAdapt*0.25
    if(!tempFit)g.envAdapt=clamp(g.envAdapt+1,0,100)
    const need=Math.max(1,Math.ceil(g.pop*spec.foodNeed*0.25))
    if(site.resources>=need){
      site.resources-=need
      g.hunger=Math.max(0,g.hunger-8)
      g.biomass+=need*2
    }else{
      const ratio=site.resources/need
      site.resources=0
      g.hunger=clamp(g.hunger+Math.ceil((1-ratio)*18),0,100)
    }

    if(g.clade==='fungal'){
      site.spore=clamp(site.spore+Math.min(6,Math.ceil(g.pop/10)),0,100)
    }

    const totalHere=sitePop.get(site.id)??g.pop
    const crowding=totalHere/Math.max(1,site.capacity)
    const decay=1/Math.max(90,spec.lifespan)
    const starve=g.hunger>75?0.045:g.hunger>50?0.015:0
    const crowdDeath=crowding>1.05?Math.min(0.14,(crowding-1.0)*0.09):0
    const naturalGrowth=tempFit&&crowding<1.0&&g.hunger<48?spec.breedRate*0.42*(1-crowding*0.65)*(1+site.spore*0.004*(g.clade==='fungal'?2:0)):0
    const netRate=naturalGrowth-decay-starve-crowdDeath
    const exact=g.pop*netRate
    const delta=Math.trunc(exact)
    const capHere=Math.max(20,Math.round(site.capacity*1.25))
    if(delta>0)g.pop=Math.min(capHere,g.pop+delta)
    else if(delta<0)g.pop=Math.max(0,g.pop+delta)
    const frac=Math.abs(exact-delta)
    if(frac>0&&rng(seed,g.id,day)<frac){
      g.pop=netRate>=0?Math.min(capHere,g.pop+1):Math.max(0,g.pop-1)
    }
    sitePop.set(site.id,Math.max(0,(sitePop.get(site.id)??0)+(g.pop-totalHere)))

    if((g.hunger>68||!tempFit)&&g.pop<=18&&rng(seed,g.id,day+5)<0.04){
      g.dormantUntil=day+60+Math.floor(rng(seed,g.id,day+9)*240)
      continue
    }

    if((crowding>0.52||g.hunger>38)&&g.pop>=10&&rng(seed,g.id,day+13)<0.085){
      const linked=site.links.map(id=>siteMap.get(id)).filter((s):s is UndergroundSite=>!!s)
      const preferDigUp=site.depth>=1&&crowding>0.58&&rng(seed,g.id,day+15)<0.48
      const room=preferDigUp?undefined:linked.find(s=>(sitePop.get(s.id)??0)<s.capacity*0.75&&s.resources>25)
      if(room){
        const moved=Math.max(2,Math.floor(g.pop*0.35))
        g.pop-=moved
        const existing=a.groups.find(o=>o.siteId===room.id&&o.clade===g.clade&&o.faction===g.faction&&o.dormantUntil<=day)
        if(existing){
          existing.pop=Math.min(Math.round(room.capacity*1.25),existing.pop+moved)
          existing.biomass+=moved*8
          existing.weaponAdapt=Math.max(existing.weaponAdapt,g.weaponAdapt)
          existing.envAdapt=Math.max(existing.envAdapt,g.envAdapt)
          existing.tier=Math.max(existing.tier,g.tier)
        }else if(a.groups.length<maxAbyssGroups){
          const child=makeGroup(a,seed,room,g.clade,moved,day,g.faction)
          child.traits=[...g.traits]
          child.weaponAdapt=g.weaponAdapt
          child.envAdapt=g.envAdapt
          a.groups.push(child)
        }else{
          g.pop+=moved
        }
        sitePop.set(room.id,(sitePop.get(room.id)??0)+moved)
      }else{
        const near=findNearestTown(map,site.p)
        const toSurface=site.depth<=1
        const targetTile=toSurface
          ?clamp(site.p+Math.round((rng(seed,g.id,day+17)-0.5)*28)+Math.round((rng(seed,g.id,day+19)-0.5)*28)*cols,cols*4,cols*(rows-4))
          :clamp(site.p+Math.round((rng(seed,g.id,day+17)-0.5)*20)+Math.round((rng(seed,g.id,day+19)-0.5)*20)*cols,cols*4,cols*(rows-4))
        const tx=clamp(xOf(targetTile),6,cols-7),ty=clamp(yOf(targetTile),6,rows-7)
        const nextP=ty*cols+tx
        if(toSurface){
          const ground=terrain(seed,nextP)
          if(wet(ground)||!passable(ground,[])||map.layout.land.has(nextP))continue
        }
        const area=regionOf(nextP)
        const newDepth=toSurface?0:clamp(site.depth+(rng(seed,g.id,day+23)<0.82?-1:1),1,5)
        const existingNear=a.sites.find(s=>s.id!==site.id&&s.surface===toSurface&&Math.abs(s.depth-newDepth)<=1&&distance(s.p,nextP)<=24)
        const surfaceCount=a.sites.filter(s=>s.surface).length
        const canDigNew=a.sites.length<maxAbyssSites&&a.groups.length<maxAbyssGroups&&(!toSurface||surfaceCount<maxSurfaceNests)
        const targetExisting=existingNear??(!canDigNew?a.sites.find(s=>s.id!==site.id&&s.surface===toSurface&&(sitePop.get(s.id)??0)<s.capacity):undefined)
        if(targetExisting){
          if(!site.links.includes(targetExisting.id))site.links.push(targetExisting.id)
          if(!targetExisting.links.includes(site.id))targetExisting.links.push(site.id)
          const moved=Math.max(2,Math.floor(g.pop*0.3))
          g.pop-=moved
          const ally=a.groups.find(o=>o.siteId===targetExisting.id&&o.clade===g.clade&&o.faction===g.faction&&o.dormantUntil<=day)
          if(ally){
            ally.pop=Math.min(Math.round(targetExisting.capacity*1.25),ally.pop+moved)
            ally.biomass+=moved*8
          }else if(a.groups.length<maxAbyssGroups){
            const child=makeGroup(a,seed,targetExisting,g.clade,moved,day,g.faction)
            child.traits=[...g.traits]
            child.weaponAdapt=g.weaponAdapt
            child.tier=g.tier
            a.groups.push(child)
          }else{
            g.pop+=moved
          }
          sitePop.set(targetExisting.id,(sitePop.get(targetExisting.id)??0)+moved)
        }else if(canDigNew){
          const nearbyCount=a.sites.filter(s=>distance(s.p,nextP)<=48).length
          const veinResources=Math.max(12,(toSurface?70:65+newDepth*14)-nearbyCount*14)
          const newId=a.nextId++
          const nextSite:UndergroundSite={
            id:newId,
            name:naturalSiteName(area,toSurface?'burrow':site.habitat,toSurface,newId,seed),
            habitat:toSurface?'burrow':site.habitat,
            p:nextP,region:area,depth:newDepth,surface:toSurface,
            capacity:Math.max(25,(toSurface?60:50+newDepth*20)-nearbyCount*6),
            resources:veinResources,spore:g.clade==='fungal'?26:6,
            temp:toSurface?18:site.temp,clearedDay:0,discovered:toSurface,links:[site.id],shelterPop:0
          }
          site.links.push(newId)
          a.sites.push(nextSite)
          siteMap.set(newId,nextSite)
          const moved=Math.max(3,Math.floor(g.pop*0.42))
          g.pop-=moved
          const child=makeGroup(a,seed,nextSite,g.clade,moved,day,g.faction)
          child.traits=[...g.traits]
          child.weaponAdapt=g.weaponAdapt
          child.tier=g.tier
          a.groups.push(child)
          if(toSurface){
            a.seismic=clamp(a.seismic+12,0,100)
            addLog(a,day,`${g.name}突破地层，在${regions[area].name}建立地表巢穴（临近${map.towns[near.town].name}）。`,true,nextP)
          }else{
            addLog(a,day,`${g.name}挖掘新地下通道，扩张至${nextSite.name}。`,false,nextP)
          }
        }
      }
    }

    if(g.kills>=6&&g.tier<5&&rng(seed,g.id,day+29)<0.04){
      g.tier++
      addLog(a,day,`${g.name}在长期厮杀中演化出更高阶个体（${g.tier} 阶）。`,g.tier>=3,site.p)
    }
    evolveTraits(a,seed,g,site)
  }

  a.relations=[]
  const bySite=new Map<number,MonsterGroup[]>()
  for(const g of a.groups){
    if(g.pop<=0||g.dormantUntil>day)continue
    const arr=bySite.get(g.siteId)??[]
    arr.push(g)
    bySite.set(g.siteId,arr)
  }
  for(const [sid,list] of bySite.entries()){
    if(list.length<2)continue
    const site=siteMap.get(sid)!
    for(let i=0;i<list.length;i++){
      for(let j=i+1;j<list.length;j++){
        const x=list[i],y=list[j]
        if(x.pop<=0||y.pop<=0)continue
        resolveSpeciesRelation(a,seed,site,x,y)
      }
    }
  }

  mergeLocalGroups(a,day)
  a.groups=a.groups.filter(g=>g.pop>0)
  const collapsed=new Set<number>()
  for(const site of a.sites){
    const hasGroups=a.groups.some(g=>g.siteId===site.id)
    if(site.surface&&!hasGroups&&site.clearedDay===0){
      site.clearedDay=day
    }else if(site.surface&&!hasGroups&&site.shelterPop===0&&site.clearedDay>0&&day-site.clearedDay>90){
      collapsed.add(site.id)
    }
  }
  if(collapsed.size){
    a.sites=a.sites.filter(s=>!collapsed.has(s.id))
    for(const site of a.sites){
      site.links=site.links.filter(id=>!collapsed.has(id))
    }
  }
}

function mergeLocalGroups(a:AbyssState,day:number){
  const merged=new Map<string,MonsterGroup>()
  for(const g of a.groups){
    if(g.pop<=0||g.dormantUntil>day)continue
    const key=`${g.siteId}:${g.clade}:${g.faction}`
    const primary=merged.get(key)
    if(!primary){
      merged.set(key,g)
      continue
    }
    primary.pop+=g.pop
    primary.biomass+=g.biomass
    primary.kills+=g.kills
    primary.losses+=g.losses
    primary.tier=Math.max(primary.tier,g.tier)
    primary.intel=Math.max(primary.intel,g.intel)
    primary.weaponAdapt=Math.max(primary.weaponAdapt,g.weaponAdapt)
    primary.diseaseAdapt=Math.max(primary.diseaseAdapt,g.diseaseAdapt)
    primary.envAdapt=Math.max(primary.envAdapt,g.envAdapt)
    primary.diplomacy=Math.max(primary.diplomacy,g.diplomacy)
    for(const tr of g.traits){
      if(!primary.traits.includes(tr))primary.traits.push(tr)
    }
    g.pop=0
  }
}

function evolveTraits(a:AbyssState,seed:number,g:MonsterGroup,site:UndergroundSite){
  const addTrait=(t:EvolutionTrait,msg:string)=>{
    if(g.traits.includes(t)||g.traits.length>=4)return
    g.traits.push(t)
    addLog(a,a.day,`${g.name}演化出「${traitNames[t]}」：${msg}`,true,site.p)
  }
  if(g.weaponAdapt>=35&&rng(seed,g.id,a.day+41)<0.03)addTrait('carapace','长期受武器打击后外壳显著硬化')
  if(g.clade==='fungal'&&site.spore>=55&&rng(seed,g.id,a.day+43)<0.03)addTrait('spore_cloud','释放改造周边生态的变异孢子雾')
  if((g.clade==='swarm'||g.clade==='spectral')&&site.surface&&rng(seed,g.id,a.day+47)<0.02)addTrait('flight','分化出可越过城墙的飞行个体')
  if(site.habitat==='subriver'&&g.envAdapt>=30&&rng(seed,g.id,a.day+53)<0.025)addTrait('aquatic','适应地下暗河与水域渗透')
  if((g.clade==='spectral'||g.clade==='mineral')&&g.tier>=2&&rng(seed,g.id,a.day+59)<0.025)addTrait('energy_flux','凝聚地脉异常能量发动冲击')
  if(g.clade==='swarm'&&g.pop>=60&&rng(seed,g.id,a.day+61)<0.025)addTrait('hive_mind','群体协作升级为统一的虫群意识')
  if(g.intel>=68&&rng(seed,g.id,a.day+67)<0.03)addTrait('tool_use','开始打造地下工具并指挥低阶怪物')
  if(g.clade==='sapient'&&g.intel>=75&&g.aggression<=52&&g.diplomacy>=18&&rng(seed,g.id,a.day+71)<0.025){
    addTrait('diplomatic','部分个体克服敌意，尝试向地上文明传递和平信号')
  }
}

function resolveSpeciesRelation(a:AbyssState,seed:number,site:UndergroundSite,x:MonsterGroup,y:MonsterGroup){
  let kind:SpeciesInteraction['kind']='competition'
  if(x.faction===y.faction||(x.clade==='sapient'&&y.intel<40&&x.traits.includes('tool_use'))){
    kind='alliance'
    y.faction=x.faction
  }else if((x.clade==='behemoth'&&y.clade!=='behemoth')||(y.clade==='behemoth'&&x.clade!=='behemoth')){
    kind='predation'
  }else if((x.clade==='fungal'&&y.clade!=='fungal')||(y.clade==='fungal'&&x.clade!=='fungal')){
    kind=rng(seed,x.id+y.id,a.day)<0.55?'parasitism':'symbiosis'
  }else if((x.clade==='mineral'&&y.clade==='spectral')||(y.clade==='mineral'&&x.clade==='spectral')){
    kind='symbiosis'
  }else if(x.aggression+y.aggression>115){
    kind='war'
  }

  a.relations.push({a:x.id,b:y.id,kind,intensity:clamp(Math.round((x.aggression+y.aggression)/2),10,100)})

  if(kind==='predation'){
    const pred=x.clade==='behemoth'?x:y
    const prey=pred===x?y:x
    const eaten=Math.min(prey.pop,Math.max(1,Math.ceil(pred.pop*0.6)))
    prey.pop-=eaten;prey.losses+=eaten
    pred.kills+=eaten;pred.hunger=Math.max(0,pred.hunger-20)
  }else if(kind==='parasitism'){
    const host=x.clade==='fungal'?y:x
    const fungi=host===x?y:x
    const infected=Math.min(host.pop,Math.max(1,Math.floor(fungi.pop*0.18)))
    host.pop-=infected;host.losses+=infected
    fungi.pop=Math.min(Math.round(site.capacity*1.25),fungi.pop+Math.ceil(infected*0.6))
    site.spore=clamp(site.spore+4,0,100)
  }else if(kind==='symbiosis'){
    site.resources=clamp(site.resources+4,0,280)
    x.hunger=Math.max(0,x.hunger-4);y.hunger=Math.max(0,y.hunger-4)
  }else if(kind==='war'||kind==='competition'){
    const px=groupPower(x),py=groupPower(y)
    const scale=kind==='war'?0.16:0.06
    const lx=Math.min(x.pop,Math.max(0,Math.round(x.pop*scale*(py/Math.max(1,px)))))
    const ly=Math.min(y.pop,Math.max(0,Math.round(y.pop*scale*(px/Math.max(1,py)))))
    x.pop-=lx;y.pop-=ly;x.losses+=lx;y.losses+=ly;x.kills+=ly;y.kills+=lx
    a.totalMonsterLosses+=lx+ly
    if(kind==='war'&&lx+ly>=8&&rng(seed,x.id*3+y.id,a.day)<0.12){
      addLog(a,a.day,`${site.name}爆发地下族群战争：${x.name}与${y.name}激烈交锋（双方损失 ${lx+ly}）。`,false,site.p)
    }
  }
}

function assignTownRoles(td:TownDefense,people:number,alert:number,conscription:boolean,staff:number){
  if(people<=0){td.roles=zeroRoles();return}
  const workforce=Math.max(0,Math.floor(people*0.62)-staff)
  const warShare=conscription?0.48:alert>=45?0.34:alert>=20?0.22:0.12
  const totalWar=Math.min(workforce,Math.max(1,Math.round(workforce*warShare)))
  const weights:Record<WarRole,number>={
    soldier:alert>=30||conscription?30:14,
    adventurer:12,
    artisan:14,
    researcher:0,
    medic:alert>=40?10:7,
    engineer:11,
    hauler:8,
    scout:10,
    merchant:alert>=65?5:11
  }
  const sum=warRoleOrder.reduce((n,r)=>n+weights[r],0)
  let assigned=0
  for(const role of warRoleOrder){
    const count=Math.floor((totalWar*weights[role])/sum)
    td.roles[role]=count
    assigned+=count
  }
  if(assigned<totalWar)td.roles.soldier+=totalWar-assigned
  td.roles.researcher=staff
  td.patrol=Math.min(100,td.roles.soldier*5+td.roles.scout*7)
  td.scoutNet=Math.min(100,10+td.roles.scout*9+td.tower*12+td.intelShared*4)
}

function stepWarEconomyAndDefenses(a:AbyssState,s:Society,map:Network,td:TownDefense,i:number,nearbyThreat:number){
  const c=s.counts[i],r=s.civic?.regions[i],b=s.civic
  if(c.people<=0){
    abandon(s,i,td)
    if(!td.fallen&&nearbyThreat>0){td.fallen=true}
    return
  }

  td.alert=clamp(Math.round(td.alert*0.72+nearbyThreat*0.55),0,100)
  td.curfew=td.alert>=48||td.underSiege
  td.conscription=td.alert>=62||td.underSiege
  td.evacuated=td.underSiege?Math.min(c.people,td.shelter):Math.floor(td.evacuated*0.5)
  assignTownRoles(td,c.people,td.alert,td.conscription,researchShift(s,i)?.members.length??0)

  if(b&&r){
    if(td.alert>=38){
      td.warTax=clamp(Math.floor(td.alert/18),1,5)
      // Preserve merchant working-capital floor (>=24) so wartime taxes don't bankrupt the local food shop during a siege.
      const availTax=Math.max(0,(b.cash[firm(i,2)]??0)-24)
      const tax=Math.min(availTax,td.warTax*3)
      if(tax>0)transfer(b,firm(i,2),office(i),tax,'战时税')
      if(td.underSiege&&r.price<6&&a.day%3===0)r.price=clamp(r.price+1,2,6)
      td.hoarding=clamp(td.hoarding+(td.roles.merchant>0&&td.alert>=55?2:-1),0,30)
      td.relief=clamp(td.relief+(td.roles.medic+td.roles.hauler>0?2:0),0,40)
    }else{
      td.warTax=0
      td.hoarding=Math.max(0,td.hoarding-2)
    }

    td.warBonds=defenseBonds(b,i,td.alert>=38&&td.underSiege)
    const matCraft=Number(td.materials.chitin+td.materials.core>0)
    if(td.roles.artisan>0&&td.arsenal<Math.max(8,c.people)&&(stock(s,i,'钢材')>=5||stock(s,i,'木材')>=10||matCraft>0)){
      if(stock(s,i,'钢材')>=5)adjust(s,i,{钢材:-1})
      else if(stock(s,i,'木材')>=10)adjust(s,i,{木材:-2})
      if(matCraft>0){
        if(td.materials.chitin>0)td.materials.chitin--
        else if(td.materials.core>0)td.materials.core--
      }
      td.arsenal+=td.roles.artisan*(1+td.techEra)+matCraft*3
    }

    if(td.roles.engineer>0&&td.alert>=25){
      const canWood=stock(s,i,'木材')>=10,canSteel=stock(s,i,'钢材')>=5
      if(td.wall<120&&(canWood||canSteel)){
        if(canSteel)adjust(s,i,{钢材:-1})
        else adjust(s,i,{木材:-2})
        td.wall+=4+td.roles.engineer*2
      }else if(td.tower<12&&canWood){
        adjust(s,i,{木材:-2});td.tower++
      }else if(td.fort<10&&canSteel){
        adjust(s,i,{钢材:-1});td.fort++
      }else if(td.shelter<c.people+40&&canWood){
        adjust(s,i,{木材:-2});td.shelter+=10
      }
    }

    for(const link of map.links){
      if(link.a!==i&&link.b!==i)continue
      const other=link.a===i?link.b:link.a
      const otd=a.towns[other]
      if(!otd||otd.fallen||s.counts[other].people<=0)continue
      if(td.scoutNet>=35&&otd.intelShared<10)otd.intelShared++
    }
  }
}

function roadNeighbors(map:Network,i:number){
  return map.links.filter(l=>!l.sea&&(l.a===i||l.b===i)).map(l=>l.a===i?l.b:l.a)
}

function shelterResidents(a:AbyssState,s:Society,td:TownDefense,p:number,underground:boolean){
  const i=td.town,away=passengersAway(s)
  const present=s.registry?.rows.filter(r=>r[3]===i&&r[5]>=0&&!away.has(r[0])&&!s.civic?.visitors?.[r[0]]).length??s.counts[i].people
  td.evacuated=Math.min(present,td.shelter)
  if(!underground||present<=td.evacuated)return
  const site=a.sites.find(st=>!st.surface&&st.clearedDay>0&&st.shelterPop<st.capacity&&distance(st.p,p)<=100&&
    !a.groups.some(g=>g.siteId===st.id&&g.pop>0))
  if(site)site.shelterPop+=Math.min(site.capacity-site.shelterPop,present-td.evacuated,6*td.siegeDays)
}
function stepSurfaceAndWar(a:AbyssState,seed:number,s:Society,map:Network,friends?:number[],census?:{births:number;deaths?:number}[],civ?:import('./worldCivData').CivState){
  const day=a.day
  const siteMap=new Map(a.sites.map(st=>[st.id,st]))
  const fallenFriendKeys:number[]=[]
  a.activeWars=0
  for(const site of a.sites)site.shelterPop=0

  for(let i=0;i<map.towns.length;i++){
    const td=a.towns[i]
    const townPos=map.towns[i].p
    const nearbySites=td.fallen||!s.counts[i].people?[]:a.sites.filter(st=>st.depth<=3&&distance(st.p,townPos)<=95)
    for(const st of nearbySites){
      const occupied=a.groups.some(g=>g.siteId===st.id&&g.pop>0&&g.dormantUntil<=day)
      if(!st.discovered&&occupied&&td.scoutNet>=24&&distance(st.p,townPos)<=50+td.scoutNet){
        st.discovered=true
        addLog(a,day,`${map.towns[i].name}侦察员在${st.name}发现了异常怪物活动。`,false,st.p)
      }
    }

    if(td.truceWith&&!a.groups.some(g=>g.pop>0&&g.faction===td.truceWith))td.truceWith=0
    const hostiles=a.groups.filter(g=>{
      if(g.pop<=0||g.dormantUntil>day||td.truceWith===g.faction)return false
      const st=siteMap.get(g.siteId)
      return !!st&&(st.surface||st.depth<=1)&&distance(st.p,townPos)<=90
    })
    const threat=hostiles.reduce((n,g)=>n+groupPower(g)*0.18,0)

    const diplomatic=a.groups.find(g=>g.pop>=6&&g.dormantUntil<=day&&siteMap.get(g.siteId)?.discovered&&g.traits.includes('diplomatic')&&td.truceWith!==g.faction&&distance(siteMap.get(g.siteId)?.p??townPos,townPos)<=120)
    if(diplomatic&&!td.truceWith&&!td.fallen&&s.counts[i].people>0&&rng(seed,i*17+diplomatic.id,day)<0.06){
      td.truceWith=diplomatic.faction
      diplomatic.diplomacy=clamp(diplomatic.diplomacy+25,0,100)
      addLog(a,day,`${map.towns[i].name}与智慧族群${diplomatic.name}达成脆弱停火与有限共存协定。`,true,townPos)
    }

    const milestone=stepTechnology(map,s,td,civ)
    if(milestone){
      addLog(a,a.day,map.towns[i].name+milestone,true,townPos)
      if(s.civic)record(s.civic,i,milestone)
    }
    stepWarEconomyAndDefenses(a,s,map,td,i,threat)

    if(td.fallen){
      const occupier=a.groups.find(g=>g.id===td.occupiedBy)
      if(occupier&&occupier.pop>=10){
        td.recoveryDays=0
        if(s.civic&&s.counts[i].people){
          const safe=roadNeighbors(map,i).find(j=>!a.towns[j].fallen&&!a.towns[j].underSiege&&s.counts[j].people>0&&s.counts[j].people<map.towns[j].capacity)
          if(safe!==undefined)migrate(s,i,safe,s.counts[i].people)
        }
        continue
      }
      td.recoveryDays=s.counts[i].people>0&&!hostiles.length?(td.recoveryDays??0)+1:0
      if(td.recoveryDays>=30){
        td.fallen=false;td.occupiedBy=0;td.recoveryDays=0;td.wall=Math.max(10,td.wall)
        addLog(a,day,map.towns[i].name+'的留守居民在占领者撤离后恢复自治。',true,townPos)
        continue
      }
      const linked=roadNeighbors(map,i)
      const rescuer=linked.map(idx=>a.towns[idx]).find(o=>o&&!o.fallen&&s.counts[o.town].people>=35&&townDefensePower(o,s.counts[o.town].people)>180)
      if(rescuer&&!s.counts[i].people){
        const pending=s.civic?.regions[rescuer.town]?.relocation
        const hasLine=s.civic?.lines.some(l=>l.to===i&&l.relocation==='relief')
        if(s.civic&&pending?.to===i&&pending.relief&&pending.until<=s.day&&!hasLine){
          // Complete offline/daily liberation when realtime transportHour did not run during catch-up.
          delete s.civic.regions[rescuer.town].relocation
          const moved=resettleTownFrom(s,rescuer.town,i,Math.min(8,pending.left))
          if(moved>0){
            td.fallen=false;td.occupiedBy=0;td.recoveryDays=0;td.wall=20
            resettleTown(s,i)
            addLog(a,day,`${map.towns[rescuer.town].name}派队光复并重建了沦陷的${map.towns[i].name}（迁入 ${moved} 人）。`,true,townPos)
          }
        }else if(rng(seed,i+211,day)<0.025){
          const moved=migrate(s,rescuer.town,i,8)
          if(moved>0){
            td.fallen=false;td.occupiedBy=0;td.recoveryDays=0;td.wall=20
            addLog(a,day,`${map.towns[rescuer.town].name}派队光复并重建了沦陷的${map.towns[i].name}（迁入 ${moved} 人）。`,true,townPos)
          }
        }
      }
      continue
    }

    if(!s.counts[i].people)continue
    const activeRaidTarget=hostiles.find(g=>{
      const st=siteMap.get(g.siteId)
      return st&&(st.surface||g.pop>=20)&&distance(st.p,townPos)<=75
    })
    if(activeRaidTarget){
      a.activeWars++
      td.underSiege=true;td.siegeDays++
      const mPow=groupPower(activeRaidTarget)*(activeRaidTarget.traits.includes('flight')?1.15:1)
      const alliedAid=map.links
        .filter(l=>l.a===i||l.b===i)
        .map(l=>a.towns[l.a===i?l.b:l.a])
        .filter(o=>o&&!o.fallen&&!o.underSiege&&s.counts[o.town].people&&o.roles.soldier>=2)
        .reduce((n,o)=>n+o.roles.soldier*5*techEras[o.techEra].powerBonus,0)
      const dPow=townDefensePower(td,s.counts[i].people)+alliedAid
      const ratio=mPow/Math.max(1,dPow)

      if(s.civic&&s.counts[i].stores>20){
        const farmHit=Math.min(s.counts[i].stores-20,Math.max(1,Math.round(ratio*3)))
        if(farmHit>0)adjust(s,i,{粮食:-farmHit})
      }

      const mLoss=Math.min(activeRaidTarget.pop,Math.max(1,Math.round(activeRaidTarget.pop*clamp(0.32/Math.max(0.35,ratio),0.06,0.55))))
      activeRaidTarget.pop-=mLoss;activeRaidTarget.losses+=mLoss;a.totalMonsterLosses+=mLoss
      activeRaidTarget.weaponAdapt=clamp(activeRaidTarget.weaponAdapt+1+Math.floor(td.techEra/2),0,100)
      const drop=clades[activeRaidTarget.clade].drop
      td.materials[drop]=Math.min(400,td.materials[drop]+Math.max(1,Math.floor(mLoss/2)))
      td.arsenal=Math.max(0,td.arsenal-Math.max(1,Math.floor(mLoss/3)))

      const wallDmg=Math.round(ratio*8)
      td.wall=Math.max(0,td.wall-wallDmg)

      const city=s.counts[i].city
      if(city&&ratio>0.85&&rng(seed,i+79,day)<0.3){
        const standing=city.levels.map((_,idx)=>idx).filter(idx=>!lotRemoved(city,idx)&&lotHp(city,idx)>0)
        if(standing.length){
          const pickIdx=standing[Math.floor(rng(seed,i+83,day)*standing.length)]
          const kind=lotKind(map.layout.districts[i],city,pickIdx)
          const hp=damageTownLot(city,pickIdx,Math.max(18,Math.round(ratio*38)))
          const pos=map.layout.districts[i].parcels[pickIdx]?.p??townPos
          if(hp===0)addLog(a,day,`${map.towns[i].name}的${kind}在怪物围攻中被摧毁成废墟！`,true,pos)
          else addLog(a,day,`${map.towns[i].name}的${kind}在围攻中受损（耐久 ${hp}%）。`,false,pos)
        }
      }

      const medicMitigation=1/(1+td.roles.medic*0.18+td.shelter/Math.max(20,s.counts[i].people))
      const rawDead=ratio>0.65?Math.floor((ratio-0.45)*3.4*medicMitigation):0
      const deadCount=Math.min(Math.max(0,s.counts[i].people),rawDead)
      if(deadCount>0){
        const fallen=applyWarCasualties(s,i,deadCount,friends,census)
        td.casualties+=fallen.length
        a.totalCasualties+=fallen.length
        activeRaidTarget.kills+=fallen.length
        td.evacuated=Math.min(td.evacuated,s.counts[i].people)
        if(!s.counts[i].people)abandon(s,i,td)
        for(const f of fallen)if(f.wasFriend)fallenFriendKeys.push(f.key)
      }

      let isolated=false
      if(ratio>1.15&&s.counts[i].people>6){
        const linked=roadNeighbors(map,i)
        const safeTown=linked.map(idx=>a.towns[idx]).find(o=>o&&!o.fallen&&!o.underSiege&&s.counts[o.town].people>0)
        if(safeTown){
          const fled=migrate(s,i,safeTown.town,Math.max(2,Math.floor(s.counts[i].people*0.22)))
          if(fled>0){
            safeTown.refugees+=fled
            addLog(a,day,`${map.towns[i].name}遇袭，${fled} 名居民逃亡至${map.towns[safeTown.town].name}避难。`,false,townPos)
          }
        }else isolated=true
      }
      if(activeRaidTarget.pop>0)shelterResidents(a,s,td,townPos,isolated)

      if(activeRaidTarget.pop<=0){
        td.raidsRepelled++;td.underSiege=false;td.siegeDays=0
        addLog(a,day,`${map.towns[i].name}防线击溃了来犯的${activeRaidTarget.name}！`,true,townPos)
      }else if((td.wall===0&&ratio>1.6&&td.siegeDays>=5)||s.counts[i].people===0){
        td.fallen=true;td.occupiedBy=activeRaidTarget.id;td.underSiege=false
        const linked=roadNeighbors(map,i)
        const evac=linked.map(idx=>a.towns[idx]).find(o=>o&&!o.fallen&&s.counts[o.town].people>0)
        if(evac&&s.counts[i].people>0){
          const fled=migrate(s,i,evac.town,s.counts[i].people)
          evac.refugees+=fled
        }
        addLog(a,day,`${map.towns[i].name}防线崩毁，被${activeRaidTarget.name}攻陷！`,true,townPos)
        if(s.civic){
          record(s.civic,i,'防线失守，城镇陷落')
        }
      }
    }else{
      td.underSiege=false;td.siegeDays=0
      const city=s.counts[i].city
      if(!td.fallen&&city&&td.alert>=48&&rng(seed,i+193,day)<0.09){
        const candidate=city.levels.map((_,idx)=>idx).find(idx=>!lotRemoved(city,idx)&&lotHp(city,idx)===100&&['公园','剧院','餐厅','浴场','面包店','客栈'].includes(lotKind(map.layout.districts[i],city,idx)))
        if(candidate!==undefined){
          const oldKind=lotKind(map.layout.districts[i],city,candidate)
          const warPool=td.techEra>=4?['应急中心','医院','通信站','科研站','巡防所','电力站','装配厂']:td.techEra>=2?['应急中心','医院','巡防所','警察局','消防站','冶炼厂','粮仓']:['巡防所','诊所','粮仓','消防站','药草屋']
          const nextKind=warPool[Math.floor(rng(seed,i+199+candidate,day)*warPool.length)]
          if(repurposeTownLot(city,candidate,nextKind)){
            addLog(a,day,`${map.towns[i].name}因战备需要自主将「${oldKind}」改建为「${nextKind}」。`,false,map.layout.districts[i].parcels[candidate]?.p??townPos)
          }
        }
      }else if(!td.fallen&&city&&td.alert<20){
        if(city.ruins&&td.roles.engineer>0&&rng(seed,i+197,day)<0.25){
          const k=Object.keys(city.ruins)[0]
          if(k!==undefined){
            const idx=Number(k),wasRuined=city.ruins[k]===0
            const kind=lotKind(map.layout.districts[i],city,idx)
            const activeLots=city.levels.length-(city.removed?.length??0)
            if(wasRuined&&s.counts[i].people<activeLots*3&&demolishTownLot(city,idx)){
              // Salvaging a demolished ruin recovers timber ONLY up to actual warehouse room (truthful log & stock!).
              let salvaged=0
              if(s.civic){
                const room=Math.max(0,capacity('木材')-stock(s,i,'木材'))
                salvaged=Math.min(2,room)
                if(salvaged>0&&!adjust(s,i,{木材:salvaged}))salvaged=0
              }
              addLog(a,day,`${map.towns[i].name}自主拆除了废弃的${kind}废墟以腾出空地${salvaged>0?`并回收 ${salvaged} 份木材`:''}。`,false,map.layout.districts[i].parcels[idx]?.p??townPos)
            }else if(lotHp(city,idx)<100){
              // Rebuilding/repairing a war-damaged building requires real timber/steel & reconstruction funding!
              let spent:Partial<Record<'木材'|'钢材',number>>|undefined
              if(s.civic&&(s.civic.cash[office(i)]??0)>=4){
                if(adjust(s,i,{木材:-2,钢材:-1}))spent={木材:2,钢材:1}
                else if(adjust(s,i,{木材:-3}))spent={木材:3}
              }
              const canPay=!s.civic||!!spent
              if(canPay&&repairTownLot(city,idx)){
                if(s.civic)transfer(s.civic,office(i),firm(i,1),4,'战后重建')
                addLog(a,day,`${map.towns[i].name}工程师${wasRuined?'从废墟重建了':'修复了'}${kind}。`,false,map.layout.districts[i].parcels[idx]?.p??townPos)
              }else if(spent&&s.civic){
                adjust(s,i,spent)
              }
            }
          }
        }else if(rng(seed,i+203,day)<0.04){
          const warLot=city.levels.map((_,idx)=>idx).find(idx=>!lotRemoved(city,idx)&&lotHp(city,idx)===100&&['巡防所','应急中心','警察局'].includes(lotKind(map.layout.districts[i],city,idx)))
          if(warLot!==undefined){
            const oldKind=lotKind(map.layout.districts[i],city,warLot)
            const peacePool=td.techEra>=3?['科研站','物流中心','装配厂','学校','图书馆','医院','剧院','浴场','民居','公园']:['学校','图书馆','面包店','餐厅','公园','民居','木工坊','货栈','诊所']
            const nextKind=peacePool[Math.floor(rng(seed,i+207+warLot,day)*peacePool.length)]
            if(repurposeTownLot(city,warLot,nextKind)){
              addLog(a,day,`${map.towns[i].name}在和平复苏期自主将「${oldKind}」改建为「${nextKind}」。`,false,map.layout.districts[i].parcels[warLot]?.p??townPos)
            }
          }
        }
      }
    }
  }

  const surfaceSiteMap=new Map(a.sites.filter(st=>st.surface).map(st=>[st.id,st]))
  if(s.civic?.settlements.length){
    for(const st of s.civic.settlements){
      if(st.empty)continue
      const threat=a.groups.find(g=>{
        if(g.pop<=0||g.dormantUntil>day)return false
        const gs=surfaceSiteMap.get(g.siteId)
        return !!gs&&distance(gs.p,st.p)<=40
      })
      if(threat){
        st.alert=Math.min(100,(st.alert??0)+12)
        st.underSiege=true
        const def=(st.wall??6)*1.4+(st.people??st.homes*4)*0.8*(1+(st.techEra??0)*0.35)
        const foe=groupPower(threat)
        const dmg=Math.max(1,Math.round(threat.pop*clamp(def/Math.max(1,foe)*0.35,0.08,0.65)))
        threat.pop=Math.max(0,threat.pop-dmg);threat.losses+=dmg;a.totalMonsterLosses+=dmg
        if(threat.pop<=0){
          st.underSiege=false;st.raidsRepelled=(st.raidsRepelled??0)+1
          addLog(a,day,`新兴城镇「${st.name??'驿路新村'}」击退了来袭的${threat.name}！`,false,st.p)
        }else if(foe>def*1.5){
          st.wall=Math.max(0,(st.wall??6)-4)
          st.people=Math.max(0,(st.people??st.homes*4)-2)
          if((st.people??0)===0){
            st.fallen=true;st.underSiege=false;st.empty++
            addLog(a,day,`新兴城镇「${st.name??'驿路新村'}」被${threat.name}攻陷荒废。`,true,st.p)
          }
        }
      }else{
        st.underSiege=false
        st.alert=Math.max(0,(st.alert??0)-4)
        if(!st.fallen&&(st.wall??0)<60&&a.surfaceNests>0&&rng(seed,st.p,day+619)<0.12)st.wall=(st.wall??4)+2
      }
    }
  }

  a.groups=a.groups.filter(g=>g.pop>0)
  return fallenFriendKeys
}

function choosePetPath(a:AbyssState,seed:number,homeThreat:number,siteMap:Map<number,UndergroundSite>,preferred?:PetPath):PetPath{
  const pet=a.pet
  if(pet.ranchDestroyed||pet.exiled)return 'refugee'
  if(preferred&&preferred!=='refugee')return preferred
  if(homeThreat>=45&&pet.ranchDefense<40)return 'ranch'
  const visible=(g:MonsterGroup)=>g.pop>0&&(siteMap.get(g.siteId)?.discovered??false)
  const hasDiplomatic=a.groups.some(g=>g.clade==='sapient'&&g.dormantUntil<=a.day&&visible(g))
  if(hasDiplomatic&&rng(seed,a.day,401)<0.22)return 'diplomat'
  const hasTameable=a.groups.some(g=>clades[g.clade].tameable&&visible(g))
  if(hasTameable&&rng(seed,a.day,409)<0.2)return 'tamer'
  const siegeTown=a.towns.some(t=>t.underSiege&&!t.fallen)
  if(siegeTown&&rng(seed,a.day,419)<0.35)return 'defender'
  const hasDiscovered=a.sites.some(st=>st.discovered)
  const pool:PetPath[]=['ranch']
  if(hasDiscovered)pool.push('adventurer','crafter')
  if(siegeTown)pool.push('defender')
  if(hasTameable)pool.push('tamer')
  return pool[Math.floor(rng(seed,a.day,421)*pool.length)]
}

type ExpansionHost=Pick<World,'seed'|'home'|'built'|'customBuilds'|'customPlots'|'landmarkMods'|'aiPlan'|'chronicle'>&Partial<Pick<World,'civ'>>

function stepPetAbyss(a:AbyssState,seed:number,s:Society,map:Network,home:number,fallenFriends:number[],host?:ExpansionHost){
  const pet=a.pet,day=a.day
  if(fallenFriends.length){
    for(const key of fallenFriends){
      if(!pet.fallenFriends.includes(key)){
        pet.fallenFriends.push(key)
        pet.grief=clamp(pet.grief+18,0,100)
        addLog(a,day,`熟识的伙伴 ${personName(key)} 在灾变中离世，桌宠深受触动。`,true)
        if(host)recordChronicle(host,day,'friend_lost',regionOf(home),5)
      }
    }
  }else if(pet.grief>0){
    pet.grief=Math.max(0,pet.grief-1)
  }

  if(pet.injuryDays>0){
    pet.injuryDays--
    if(pet.injuryDays===0)addLog(a,day,'桌宠经过休养逐渐康复，重新振作起来。',false,pet.campTile)
    return
  }

  if(!abyssKnownToSurface(a)){
    pet.path='ranch'
    return
  }

  const anchor=pet.exiled?pet.campTile:home
  const siteMap=new Map(a.sites.map(st=>[st.id,st]))
  const homeHostiles=a.groups.filter(g=>{
    if(g.pop<=0||g.dormantUntil>day)return false
    const st=siteMap.get(g.siteId)
    return !!st&&st.surface&&distance(st.p,anchor)<=75
  })
  const homeThreat=homeHostiles.reduce((n,g)=>n+groupPower(g)*0.22,0)

  const preferredPath=host?.aiPlan?.abyssPath
  if(day-pet.lastPathDay>=5||pet.ranchDestroyed||(preferredPath&&preferredPath!=='refugee'&&preferredPath!==pet.path&&!pet.exiled)){
    const nextPath=choosePetPath(a,seed,homeThreat,siteMap,preferredPath)
    if(nextPath!==pet.path){
      pet.path=nextPath;pet.lastPathDay=day
      addLog(a,day,`桌宠选择了新的生活方式：「${petPathNames[nextPath]}」。`,false,anchor)
    }
  }

  if(host&&a.groups.length){
    for(const g of a.groups){
      if(g.pop<=0||g.dormantUntil>day)continue
      const st=siteMap.get(g.siteId)
      if(!st||!st.surface||rng(seed,g.id+601,day)>=0.18)continue
      const hits=damageNearbyStructures(host as World,st.p,34,groupPower(g)*0.32)
      for(const msg of hits.slice(0,2))addLog(a,day,`${g.name}袭击地表设施：${msg}。`,true,st.p)
    }
  }

  const gearEra=host?.civ?.pet.gearEra??0
  const effDefense=pet.ranchDefense+(host?customDefenseBonus(host):0)+gearEra*5
  if(homeThreat>32&&!pet.ranchDestroyed){
    const dmg=Math.max(0,Math.round(homeThreat*0.42-effDefense*0.75))
    if(dmg>0){
      pet.ranchIntegrity=Math.max(0,pet.ranchIntegrity-dmg)
      if(host){
        const hits=damageNearbyStructures(host as World,anchor,48,dmg*2.2)
        for(const msg of hits.slice(0,2))addLog(a,day,`怪物袭击波及家园：${msg}。`,true,anchor)
        if(hits.length)recordChronicle(host,day,'home_damaged',regionOf(anchor),4)
      }
      if(pet.ranchIntegrity===0){
        pet.ranchDestroyed=true
        pet.exiled=true
        pet.injuryDays=Math.max(1,5-Math.floor(gearEra/2))
        const safeTown=a.towns.find((t,idx)=>!t.fallen&&!t.underSiege&&s.counts[idx].people>0)
        pet.campTile=safeTown?map.towns[safeTown.town].p:map.towns[0].p
        pet.path='refugee'
        addLog(a,day,'牧场防线在怪物袭击中被摧毁！桌宠负伤陷入休养，被迫流亡寻找安全避难处。',true,anchor)
        if(host){
          recordChronicle(host,day,'home_destroyed',regionOf(anchor),5)
          recordChronicle(host,day,'exiled',regionOf(pet.campTile),5)
          recordChronicle(host,day,'injured',regionOf(anchor),4)
        }
        return
      }
    }
  }

  switch(pet.path){
    case 'ranch':
      pet.ranchDefense=clamp(pet.ranchDefense+2,0,100)
      pet.ranchIntegrity=clamp(pet.ranchIntegrity+4,0,100)
      break
    case 'refugee':
      if(homeThreat<18){
        pet.ranchIntegrity=clamp(pet.ranchIntegrity+15,0,100)
        if(pet.ranchIntegrity>=60){
          pet.ranchDestroyed=false;pet.exiled=false;pet.campTile=home;pet.path='ranch'
          addLog(a,day,'周边威胁缓和，桌宠重返故土并初步重建起牧场防线。',true,home)
          if(host)recordChronicle(host,day,'home_rebuilt',regionOf(home),5)
        }
      }
      break
    case 'adventurer':{
      const target=a.groups.find(g=>g.pop>0&&g.dormantUntil<=day&&(siteMap.get(g.siteId)?.discovered??false))
      if(target&&rng(seed,day,503)<0.35){
        pet.missions++
        const slay=Math.min(target.pop,2+Math.floor(pet.ranchDefense/25)+gearEra)
        target.pop-=slay;target.losses+=slay;a.totalMonsterLosses+=slay
        const drop=clades[target.clade].drop
        pet.materials[drop]++
        if(target.tier>=3&&rng(seed,day,509)<0.18){
          pet.injuryDays=3
          addLog(a,day,`桌宠在探索地下城时遭遇高阶${target.name}，负伤撤回休养。`,true,siteMap.get(target.siteId)?.p)
          if(host)recordChronicle(host,day,'injured',regionOf(siteMap.get(target.siteId)?.p??home),4)
        }else if(host&&pet.missions%3===1){
          recordChronicle(host,day,'monster_fought',regionOf(siteMap.get(target.siteId)?.p??home),4)
        }
      }
      break
    }
    case 'crafter':{
      const threatActive=a.surfaceNests>0||a.towns.some(t=>t.underSiege&&!t.fallen)||a.sites.some(st=>st.discovered)
      const town=threatActive?a.towns.find((t,idx)=>!t.fallen&&s.counts[idx].people>0):undefined
      if(town){
        town.arsenal=clamp(town.arsenal+3,0,500)
        if(town.supplies<300)town.supplies=Math.min(300,town.supplies+4)
        pet.missions++
      }
      break
    }
    case 'defender':{
      const town=a.towns.find((t,idx)=>t.underSiege&&!t.fallen&&s.counts[idx].people>0)
      if(town){
        town.wall=clamp(town.wall+3,0,120)
        town.relief=clamp(town.relief+3,0,40)
        pet.rescued++
        if(host&&pet.rescued%3===1)recordChronicle(host,day,'monster_fought',regionOf(map.towns[town.town].p),4)
      }
      break
    }
    case 'tamer':{
      if(rng(seed,day,521)<0.04/(1+pet.tamed.length*0.6)){
        const candidate=a.groups.find(g=>clades[g.clade].tameable&&g.pop>0&&(siteMap.get(g.siteId)?.discovered??false))
        if(candidate){
          const id=a.nextId++
          const nick=naturalTamedName(candidate.clade,id)
          pet.tamed.push({id,clade:candidate.clade,name:nick,bond:20,tamedDay:day,...(candidate.traits[0]?{trait:candidate.traits[0]}:{})})
          addLog(a,day,`桌宠在野外安抚并收养了一只温顺的${nick}。`,true,siteMap.get(candidate.siteId)?.p)
          if(host)recordChronicle(host,day,'monster_tamed',regionOf(siteMap.get(candidate.siteId)?.p??home),4)
        }
      }
      for(const t of pet.tamed)t.bond=clamp(t.bond+1,0,100)
      break
    }
    case 'diplomat':{
      const sap=a.groups.find(g=>g.clade==='sapient'&&g.pop>0&&g.dormantUntil<=day&&(siteMap.get(g.siteId)?.discovered??false))
      if(sap){
        sap.diplomacy=clamp(sap.diplomacy+3,0,100)
        sap.aggression=clamp(sap.aggression-1,10,100)
      }
      break
    }
  }
}

function evaluateStage(a:AbyssState):AbyssStage{
  const activeGroups=a.groups.filter(g=>g.pop>0)
  const siteMap=new Map(a.sites.map(s=>[s.id,s]))
  const activeSites=activeGroups.map(g=>siteMap.get(g.siteId)).filter((s):s is UndergroundSite=>!!s)
  const midOccupied=activeSites.some(s=>s.depth<=3)
  const shallowOccupied=activeSites.some(s=>s.depth<=1)
  const surfaceNests=a.sites.filter(s=>s.surface&&activeGroups.some(g=>g.siteId===s.id)).length
  const discoveredActive=a.sites.filter(s=>s.discovered&&activeGroups.some(g=>g.siteId===s.id)).length
  const highTier=activeGroups.filter(g=>g.tier>=2).length
  const evolved=activeGroups.filter(g=>g.traits.length>0).length
  const maxEra=a.towns.reduce((m,t)=>Math.max(m,t.techEra),0)
  const repelled=a.towns.reduce((n,t)=>n+t.raidsRepelled,0)

  let next:AbyssStage='dormant'
  if(a.outcome!=='evolving')next='endgame'
  else if(evolved>=3&&maxEra>=2&&(a.totalMonsterLosses>=240||a.totalCasualties>=35))next='civilization'
  else if(surfaceNests>=1&&(a.activeWars>=1||a.totalCasualties>=8||repelled>=3)&&(highTier>=2||a.totalMonsterLosses>=60))next='warfare'
  else if(surfaceNests>=1||a.towns.some(t=>t.refugees>0))next='erosion'
  else if(shallowOccupied)next='emergence'
  else if(midOccupied||discoveredActive>=1)next='gestation'

  const cur=stageIndex(a.stage)
  return stageIndex(next)>cur?abyssStages[Math.min(abyssStages.length-1,cur+1)].id:a.stage
}

function evaluateOutcome(a:AbyssState,s:Society):WorldOutcome{
  const activeGroups=a.groups.filter(g=>g.pop>0)
  const livingTowns=s.counts.filter(c=>c.people>0).length
  const totalPeople=s.counts.reduce((n,c)=>n+c.people,0)
  const fallenTowns=a.towns.filter(t=>t.fallen).length
  const activeTowns=a.towns.filter(t=>!t.fallen&&s.counts[t.town].people>0)
  const truces=activeTowns.filter(t=>t.truceWith>0&&activeGroups.some(g=>g.faction===t.truceWith)).length
  const kingdoms=activeGroups.filter(g=>g.clade==='sapient'&&g.traits.includes('tool_use')&&g.pop>=40).length
  const highTechTowns=activeTowns.filter(t=>t.techEra>=4).length
  const shelterPeople=a.sites.reduce((n,st)=>n+st.shelterPop,0)

  a.peaceTreaties=truces
  a.monsterKingdoms=kingdoms

  if(stageIndex(a.stage)<stageIndex('warfare'))return 'evolving'
  if(truces>=2&&kingdoms>=1)return 'coexistence'
  if(highTechTowns>=Math.max(2,Math.ceil(a.towns.length*0.5))&&a.surfaceNests<=1)return 'continental_grid'
  if(activeGroups.length===0||(a.totalMonsters<20&&a.totalMonsterLosses>=300))return 'surface_suppressed'
  if(livingTowns<=1||totalPeople<30)return 'collapsed_rebirth'
  if(shelterPeople>=24&&fallenTowns>=2)return 'underground_refuge'
  if(kingdoms>=2&&fallenTowns>=1)return 'monster_kingdom'
  if(fallenTowns>=3&&a.surfaceNests>=4)return 'dead_zones'
  if(stageIndex(a.stage)>=stageIndex('civilization')&&a.totalMonsterLosses>=1200&&a.activeWars>=2)return 'protracted_war'
  return 'evolving'
}

export function abyssDay(map:Network,s:Society,home:number,abyss:AbyssState,friends?:number[],host?:ExpansionHost,census?:{births:number;deaths?:number}[]){
  if(abyss.day>=s.day)return [] as number[]
  abyss.day=s.day
  abyss.seismic=Math.max(0,abyss.seismic-1)

  if(abyss.stage==='dormant'&&rng(map.seed,abyss.day,701)<0.045){
    abyss.seismic=clamp(abyss.seismic+14,0,100)
    const site=abyss.sites[abyss.day%abyss.sites.length]
    addLog(abyss,abyss.day,`地表传来轻微地震，${regions[site.region].name}附近有野生动物失踪。`,false,site.p)
  }

  stepUnderground(abyss,map.seed,map)
  const civState=host&&'civ' in host?(host as {civ?:import('./worldCivData').CivState}).civ:undefined
  const fallenFriends=stepSurfaceAndWar(abyss,map.seed,s,map,friends,census,civState)
  stepPetAbyss(abyss,map.seed,s,map,home,fallenFriends,host)

  const activeGroups=abyss.groups.filter(g=>g.pop>0)
  abyss.totalMonsters=activeGroups.reduce((n,g)=>n+g.pop,0)
  abyss.surfaceNests=abyss.sites.filter(st=>st.surface&&activeGroups.some(g=>g.siteId===st.id)).length

  const prevOutcome=abyss.outcome
  abyss.outcome=evaluateOutcome(abyss,s)
  if(abyss.outcome!==prevOutcome&&abyss.outcome!=='evolving'){
    addLog(abyss,abyss.day,`世界演化出新格局「${outcomeMeta[abyss.outcome].name}」：${outcomeMeta[abyss.outcome].summary}。`,true)
  }

  const prevStage=abyss.stage
  abyss.stage=evaluateStage(abyss)
  if(abyss.stage!==prevStage){
    const label=abyss.stage==='gestation'?'孕育期':abyss.stage==='emergence'?'涌现期':abyss.stage==='erosion'?'侵蚀期':abyss.stage==='warfare'?'战争期':abyss.stage==='civilization'?'文明对抗期':'最终演化期'
    addLog(abyss,abyss.day,`深渊演化自然推进至「${label}」。`,true)
  }

  return fallenFriends
}
