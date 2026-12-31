import type {World} from './companionWorld'
import {validDevelopment} from './worldTechnology'
import {cols,regions,rows} from './worldMap'
import {
  abyssStages,cladeOrder,habitatNames,outcomeMeta,petPathNames,relationNames,traitNames,warRoleOrder,
  type AbyssState,type EvolutionTrait,type MonsterMaterial
} from './worldAbyssData'

const MAX=Number.MAX_SAFE_INTEGER
const int=(v:unknown,lo=0,hi=MAX)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=lo&&v<=hi
const short=(v:unknown,max=256)=>typeof v==='string'&&v.length>0&&v.length<=max
const stageSet=new Set(abyssStages.map(s=>s.id))
const cladeSet=new Set(cladeOrder)
const habitatSet=new Set(Object.keys(habitatNames))
const traitSet=new Set(Object.keys(traitNames))
const relationSet=new Set(Object.keys(relationNames))
const pathSet=new Set(Object.keys(petPathNames))
const outcomeSet=new Set(Object.keys(outcomeMeta))
const materialKeys:MonsterMaterial[]=['chitin','core','spore','ectoplasm']

function validMaterials(v:unknown):boolean{
  if(!v||typeof v!=='object')return false
  const m=v as Record<string,unknown>
  return materialKeys.every(k=>int(m[k]))
}

export function validAbyss(w:Pick<World,'abyss'|'society'>):boolean{
  const a=w.abyss
  if(a===undefined)return true
  if(!a||typeof a!=='object')return false
  const state=a as AbyssState
  const maxTile=cols*rows-1
  if(state.version!==1||!int(state.day)||!int(state.nextId,1))return false
  if(!stageSet.has(state.stage)||!outcomeSet.has(state.outcome))return false
  if(!int(state.seismic,0,100)||!int(state.surfaceNests)||!int(state.totalMonsters))return false
  if(!int(state.totalCasualties)||!int(state.totalMonsterLosses))return false
  if(!int(state.activeWars)||!int(state.peaceTreaties)||!int(state.monsterKingdoms))return false

  if(!Array.isArray(state.sites))return false
  const siteIds=new Set<number>()
  for(const s of state.sites){
    if(!s||!int(s.id,1,state.nextId-1)||siteIds.has(s.id)||!short(s.name,128)||!habitatSet.has(s.habitat))return false
    if(!int(s.p,0,maxTile)||!int(s.region,0,regions.length-1)||!int(s.depth,0,5)||typeof s.surface!=='boolean')return false
    if(!int(s.capacity,1)||!int(s.resources)||!int(s.spore,0,100)||!int(s.temp,-100,200))return false
    if(!int(s.clearedDay)||typeof s.discovered!=='boolean'||!int(s.shelterPop))return false
    if(!Array.isArray(s.links)||!s.links.every(id=>int(id,1,state.nextId-1)))return false
    siteIds.add(s.id)
  }

  if(!Array.isArray(state.groups))return false
  for(const g of state.groups){
    if(!g||!int(g.id,1,state.nextId-1)||!cladeSet.has(g.clade)||!short(g.name,128)||!siteIds.has(g.siteId))return false
    if(!int(g.pop)||!int(g.biomass)||!int(g.hunger,0,100)||!int(g.age))return false
    if(!int(g.dormantUntil)||!int(g.intel,0,100)||!int(g.aggression,0,100)||!int(g.social,0,100))return false
    if(!int(g.tier,1,10)||!int(g.weaponAdapt,0,100)||!int(g.diseaseAdapt,0,100)||!int(g.envAdapt,0,100))return false
    if(!Array.isArray(g.traits)||!g.traits.every(t=>traitSet.has(t as EvolutionTrait)))return false
    if(!int(g.faction,1,state.nextId-1)||!int(g.diplomacy,0,100)||!int(g.kills)||!int(g.losses))return false
  }

  if(!Array.isArray(state.relations))return false
  for(const rel of state.relations){
    if(!rel||!int(rel.a,1,state.nextId-1)||!int(rel.b,1,state.nextId-1)||!relationSet.has(rel.kind)||!int(rel.intensity,0,100))return false
  }

  if(!Array.isArray(state.towns)||state.towns.length!==w.society.counts.length)return false
  for(const [idx,t] of state.towns.entries()){
    if(!t||t.town!==idx||!int(t.wall)||!int(t.tower)||!int(t.fort)||!int(t.shelter))return false
    if(!int(t.alert,0,100)||!int(t.evacuated)||!int(t.patrol,0,100)||!int(t.scoutNet,0,100))return false
    if(!int(t.techEra,0,6)||!int(t.techProgress,-1000)||!int(t.techPeak,0,6)||!validDevelopment(t))return false
    if(!t.roles||typeof t.roles!=='object'||!warRoleOrder.every(r=>int(t.roles[r])))return false
    if(!int(t.arsenal)||!int(t.supplies)||!validMaterials(t.materials))return false
    if(!int(t.warTax)||!int(t.warBonds)||typeof t.curfew!=='boolean'||typeof t.conscription!=='boolean')return false
    if(!int(t.hoarding)||!int(t.relief)||!int(t.refugees))return false
    if(typeof t.fallen!=='boolean'||!int(t.occupiedBy,0,state.nextId)||typeof t.underSiege!=='boolean'||!int(t.siegeDays))return false
    if(t.recoveryDays!==undefined&&!int(t.recoveryDays,0,29))return false
    if(!int(t.raidsRepelled)||!int(t.casualties)||!int(t.truceWith,0,state.nextId))return false
    if(!int(t.lastExpedition,-1000)||!int(t.intelShared))return false
  }

  const p=state.pet
  if(!p||!pathSet.has(p.path)||!int(p.ranchDefense)||!int(p.ranchIntegrity,0,100))return false
  if(typeof p.ranchDestroyed!=='boolean'||!int(p.injuryDays)||typeof p.exiled!=='boolean'||!int(p.campTile,0,maxTile))return false
  if(!int(p.missions)||!int(p.rescued)||!validMaterials(p.materials))return false
  if(!Array.isArray(p.tamed))return false
  for(const tm of p.tamed){
    if(!tm||!int(tm.id,1,state.nextId-1)||!cladeSet.has(tm.clade)||!short(tm.name,128)||!int(tm.bond,0,100)||!int(tm.tamedDay))return false
    if(tm.trait!==undefined&&!traitSet.has(tm.trait))return false
  }
  if(!int(p.grief,0,100)||!Array.isArray(p.fallenFriends)||!p.fallenFriends.every(id=>int(id)))return false
  if(!int(p.lastPathDay))return false

  if(!Array.isArray(state.history))return false
  for(const h of state.history){
    if(!h||!int(h.day)||!short(h.text,256))return false
    if(h.major!==undefined&&typeof h.major!=='boolean')return false
    if(h.p!==undefined&&!int(h.p,0,maxTile))return false
  }
  return true
}
