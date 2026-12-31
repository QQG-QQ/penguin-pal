import type {Network} from './worldCivilization'
import type {TectonicState} from './worldTectonics'
import {cols,distance,elevation,passable,regionOf,rows,sea,terrain,tile,wet,xOf,yOf} from './worldMap'
import {environment} from './worldNature'

export type ZoneRole=
  | 'residential' | 'civic' | 'commercial' | 'waterfront'
  | 'industrial' | 'hazard' | 'cemetery' | 'farm'
  | 'forest' | 'mining' | 'highland' | 'geothermal'

export type SizeTier='micro'|'small'|'medium'|'large'|'mega'

const roleByKind:Record<string,ZoneRole>={
  // Cemetery / quiet outskirts
  城镇陵园:'cemetery',
  // High-hazard / heavy pollution / detention (strictly isolated from residential & farmland)
  木笼拘留营:'hazard',石砌监牢:'hazard',砖石监牢:'hazard',红砖监狱:'hazard',
  现代矫正中心:'hazard',隔离矫正塔:'hazard',力场拘留塔:'hazard',
  火药工坊:'hazard',化肥厂:'hazard',炼油厂:'hazard',兵工厂:'hazard',
  重工冶炼厂:'hazard',发电站:'hazard',
  refinery:'hazard',thermal_plant:'hazard',nuclear_plant:'hazard',
  antimatter_core:'hazard',反物质能源核:'hazard',
  // General industrial
  冶炼厂:'industrial',冶炼坊:'industrial',机械厂:'industrial',自动化工厂:'industrial',
  精密合金厂:'industrial',电子晶圆厂:'industrial',机甲工坊:'industrial',
  纳米制造厂:'industrial',自主机械工厂:'industrial',装配厂:'industrial',
  回收站:'industrial',砖窑:'industrial',食品加工厂:'industrial',
  冷链物流:'industrial',物流中心:'industrial',货栈:'industrial',
  电力站:'industrial',聚变电站:'industrial',晶核反应堆:'industrial',
  battery_station:'industrial',fusion_plant:'industrial',crystal_reactor:'industrial',
  processing_park:'industrial',protein_lab:'industrial',细胞蛋白工厂:'industrial',
  轨道发射港:'industrial',轨道船坞:'industrial',orbital_receiver:'industrial',
  // Waterfront / coastal
  船坞:'waterfront',帆船码头:'waterfront',鱼市:'waterfront',渔网坊:'waterfront',
  河畔水车:'waterfront',河畔凉亭:'waterfront',莲池:'waterfront',排水站:'waterfront',
  珊瑚保育站:'waterfront',海岛别院:'waterfront',熏鱼屋:'waterfront',
  waterwheel:'waterfront',hydro_dam:'waterfront',tidal_plant:'waterfront',
  // Forestry
  woodyard:'forest',charcoal_kiln:'forest',林间木工坊:'forest',木工坊:'forest',
  树顶小屋:'forest',蘑菇棚:'forest',芦苇工坊:'forest',木棚:'forest',
  // Mining / stone
  coal_shallow:'mining',coal_deep:'mining',uranium_mine:'mining',
  oil_rig:'mining',矿车站:'mining',碎石机:'mining',石器棚:'mining',陶窑:'mining',
  // Highland / wind / lookout
  windmill:'highland',wind_farm:'highland',谷物风车:'highland',山顶灯塔:'highland',
  观星仪:'highland',极光台:'highland',观鸟栈台:'highland',木栅哨岗:'highland',
  雪山营地:'highland',钟楼:'highland',榆灯钟塔:'highland',无人机港:'highland',
  行星防卫中枢:'highland',
  // Geothermal
  geothermal:'geothermal',
  // Agriculture / ranch / solar
  farm_belt:'farm',pasture:'farm',greenhouse:'farm',vertical_farm:'farm',
  solar_farm:'farm',农场:'farm',粮仓:'farm',土窖:'farm',四季温室:'farm',
  智能温室群:'farm',垂直农塔:'farm',生态补给库:'farm',光伏电站阵:'farm',
  椰林果园:'farm',蜂房:'farm',鸡舍:'farm',牛棚:'farm',绿洲水井:'farm',
  // Civic / public
  医院:'civic',诊所:'civic',药草屋:'civic',巫医草棚:'civic',医疗舱中心:'civic',
  行星医疗中枢:'civic',学校:'civic',私塾:'civic',书院:'civic',图书馆:'civic',
  河畔书屋:'civic',科研站:'civic',科研中心:'civic',量子实验室:'civic',
  公所:'civic',法院:'civic',律师事务所:'civic',巡防所:'civic',警察局:'civic',
  应急中心:'civic',消防站:'civic',通信站:'civic',环境监管局:'civic',
  兵营:'civic',剧院:'civic',公园:'civic',化石馆:'civic',遗迹档案馆:'civic',
  水井:'civic',水塔:'civic',
  // Commercial
  杂货铺:'commercial',集市:'commercial',菜市场:'commercial',商行:'commercial',
  面包店:'commercial',街角面包坊:'commercial',餐厅:'commercial',客栈:'commercial',
  驿路客栈:'commercial',商队驿站:'commercial',浴场:'commercial',邮局:'commercial',
  银行:'commercial',金融监管局:'commercial',证券交易所:'commercial',车站:'commercial',
  航运公司:'commercial',商贸公司:'commercial',
  // Residential
  茅草屋:'residential',民居:'residential',木屋:'residential',砖木民居:'residential',
  砖瓦联排楼:'residential',红砖公寓:'residential',现代高层:'residential',
  生态塔楼:'residential',穹顶社区:'residential',冰屋:'residential'
}

const sizeByKind:Record<string,SizeTier>={
  水井:'micro',鸡舍:'micro',蜂房:'micro',木棚:'micro',土窖:'micro',石器棚:'micro',
  茅草屋:'micro',木笼拘留营:'micro',河畔凉亭:'micro',绿洲水井:'micro',萤火亭:'micro',
  篝火作坊:'small',巫医草棚:'small',木栅哨岗:'small',冰屋:'small',雪山营地:'small',
  蘑菇棚:'small',民居:'small',木屋:'small',砖木民居:'small',牛棚:'small',
  药草屋:'small',诊所:'small',面包店:'small',街角面包坊:'small',杂货铺:'small',
  铁匠铺:'small',陶窑:'small',砖窑:'small',石砌监牢:'small',河畔水车:'small',
  woodyard:'small',charcoal_kiln:'small',waterwheel:'small',windmill:'small',
  砖瓦联排楼:'medium',火药工坊:'medium',兵营:'medium',砖石监牢:'medium',
  商行:'medium',书院:'medium',私塾:'medium',集市:'medium',菜市场:'medium',鱼市:'medium',
  餐厅:'medium',客栈:'medium',驿路客栈:'medium',商队驿站:'medium',浴场:'medium',
  粮仓:'medium',货栈:'medium',邮局:'medium',银行:'medium',巡防所:'medium',
  警察局:'medium',消防站:'medium',应急中心:'medium',通信站:'medium',图书馆:'medium',
  科研站:'medium',木工坊:'medium',磨坊:'medium',冶炼坊:'medium',冶炼厂:'medium',
  船坞:'medium',排水站:'medium',回收站:'medium',水塔:'medium',公园:'medium',
  城镇陵园:'large',医院:'large',剧院:'large',车站:'large',法院:'large',公所:'large',
  红砖公寓:'large',机械厂:'large',重工冶炼厂:'large',化肥厂:'large',食品加工厂:'large',
  炼油厂:'large',发电站:'large',兵工厂:'large',红砖监狱:'large',
  现代高层:'large',自动化工厂:'large',精密合金厂:'large',电子晶圆厂:'large',
  冷链物流:'large',科研中心:'large',无人机港:'large',智能温室群:'large',
  光伏电站阵:'large',现代矫正中心:'large',
  coal_shallow:'medium',coal_deep:'large',oil_rig:'large',refinery:'large',
  thermal_plant:'large',hydro_dam:'large',solar_farm:'large',wind_farm:'large',
  tidal_plant:'large',geothermal:'large',uranium_mine:'large',battery_station:'medium',
  farm_belt:'large',pasture:'large',greenhouse:'large',processing_park:'large',
  学校:'mega',航运公司:'mega',商贸公司:'mega',
  生态塔楼:'mega',机甲工坊:'mega',纳米制造厂:'mega',垂直农塔:'mega',
  医疗舱中心:'mega',量子实验室:'mega',聚变电站:'mega',晶核反应堆:'mega',
  细胞蛋白工厂:'mega',隔离矫正塔:'large',
  穹顶社区:'mega',自主机械工厂:'mega',轨道船坞:'mega',轨道发射港:'mega',
  生态补给库:'mega',行星医疗中枢:'mega',行星防卫中枢:'mega',
  反物质能源核:'mega',力场拘留塔:'large',
  nuclear_plant:'mega',fusion_plant:'mega',crystal_reactor:'mega',
  orbital_receiver:'mega',antimatter_core:'mega',vertical_farm:'mega',protein_lab:'large'
}

export function buildingZoneRole(kind:string):ZoneRole{
  return roleByKind[kind]??'residential'
}

export function buildingSizeTier(kind:string):SizeTier{
  return sizeByKind[kind]??'small'
}

export function minSpacingFor(kind:string):number{
  const tier=buildingSizeTier(kind)
  return tier==='mega'?6:tier==='large'?5:tier==='medium'?4:3
}

export function isTectonicHazard(tectonics:TectonicState|undefined,p:number,radius=4):boolean{
  if(!tectonics?.mods.length)return false
  for(const [mp,kind] of tectonics.mods){
    if((kind==='volcano'||kind==='lava'||kind==='rift'||kind==='fault')&&distance(mp,p)<=radius)return true
  }
  return false
}

export function nearTectonicGeothermal(tectonics:TectonicState|undefined,p:number):boolean{
  if(!tectonics?.mods.length)return false
  for(const [mp,kind] of tectonics.mods){
    if(kind==='volcano'||kind==='lava'||kind==='rift'){
      const d=distance(mp,p)
      if(d>=3&&d<=18)return true
    }
  }
  return false
}

function hasTerrainWithin(seed:number,p:number,pred:(t:ReturnType<typeof terrain>,x:number,y:number)=>boolean,radius:number){
  const px=xOf(p),py=yOf(p)
  for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
    if(!dx&&!dy)continue
    const x=px+dx,y=py+dy
    if(x<1||x>=cols-1||y<1||y>=rows-1)continue
    if(pred(terrain(seed,tile(x,y)),x,y))return true
  }
  return false
}

export function scoreBuildingSite(
  map:Network,seed:number,townIdx:number,p:number,kind:string,
  tectonics?:TectonicState,strict=true
):number{
  const x=xOf(p),y=yOf(p)
  if(x<4||x>=cols-4||y<5||y>=rows-4)return -Infinity
  const tr=terrain(seed,p)
  if(wet(tr)||!passable(tr,[]))return -Infinity
  const role=buildingZoneRole(kind)
  if(role!=='geothermal'&&isTectonicHazard(tectonics,p,role==='cemetery'||role==='residential'||role==='civic'?6:3))return -Infinity

  const town=map.towns[townIdx],plan=map.layout.districts[townIdx]
  const dCenter=town?distance(p,town.p):0
  const dSquare=plan?distance(p,plan.square):dCenter
  const nearHome=plan?plan.homes.some(h=>distance(p,h)<(role==='cemetery'?13:role==='hazard'?11:role==='industrial'?7:0)):false
  const onArable=plan?plan.arable.has(p):false
  const nearArable=plan&&onArable?true:plan?[...plan.arable.keys()].some(a=>distance(p,a)<=3):false

  const elev=elevation(p)
  const slope=Math.abs(elev-elevation(tile(Math.min(cols-2,x+1),y)))+Math.abs(elev-elevation(tile(x,Math.min(rows-2,y+1))))
  const nearWater=hasTerrainWithin(seed,p,t=>wet(t),2)
  const nearSea=hasTerrainWithin(seed,p,(_,nx,ny)=>sea(nx,ny),3)
  const nearGrove=tr==='grove'||hasTerrainWithin(seed,p,t=>t==='grove',2)
  const nearRoad=hasTerrainWithin(seed,p,(t,nx,ny)=>t==='trail'||map.roads.has(tile(nx,ny)),3)
  const cell=environment(seed,x,y)

  if(role==='cemetery'){
    // Cemeteries must NEVER be inside or adjacent to residential neighborhoods, plazas, water intakes, or farmland.
    if(town&&(dCenter<14||dSquare<14||nearHome))return -Infinity
    if(nearArable||nearWater)return -Infinity
    let score=50-Math.abs(dCenter-22)-slope*4
    if(nearGrove)score+=14
    if(elev>=2&&elev<=7)score+=10
    if(nearRoad)score-=4
    return score
  }

  if(role==='hazard'){
    if(town&&(dCenter<12||dSquare<12||nearHome))return -Infinity
    if(onArable)return -Infinity
    let score=45-Math.abs(dCenter-20)*0.8-slope*3
    if(nearArable)score-=18
    if(tr==='scree')score+=8
    if(nearRoad)score+=4
    return score
  }

  if(role==='industrial'){
    if(town&&strict&&(dSquare<9||nearHome))return -Infinity
    if(onArable)return -Infinity
    let score=45-Math.abs(dCenter-17)*0.9-slope*3
    if(nearRoad)score+=10
    if(tr==='scree')score+=6
    return score
  }

  if(role==='waterfront'){
    const wantsSea=kind==='tidal_plant'||kind==='船坞'||kind==='帆船码头'||kind==='珊瑚保育站'
    if(strict&&wantsSea&&!nearSea&&!nearWater)return -Infinity
    if(strict&&!nearWater)return -Infinity
    let score=40-dCenter*0.4-slope*4
    if(nearSea&&wantsSea)score+=35
    else if(nearWater)score+=24
    return score
  }

  if(role==='geothermal'){
    let score=35-Math.abs(dCenter-18)*0.5
    if(nearTectonicGeothermal(tectonics,p))score+=42
    if(regionOf(p)===5)score+=18
    if(tr==='scree'||elev>=4)score+=10
    return score
  }

  if(role==='mining'){
    if(onArable)return -Infinity
    let score=35-Math.abs(dCenter-18)*0.5+elev*3
    if(tr==='scree')score+=18
    if(nearHome)score-=10
    return score
  }

  if(role==='forest'){
    let score=35-Math.abs(dCenter-16)*0.6
    if(nearGrove)score+=26
    score+=cell.cover*20
    return score
  }

  if(role==='highland'){
    let score=30+elev*6-Math.abs(dCenter-16)*0.4
    if(!nearGrove)score+=8
    if(nearSea)score+=6
    return score
  }

  if(role==='farm'){
    if(strict&&tr!=='grass')return -Infinity
    let score=45-slope*8-Math.abs(dCenter-15)*0.6
    if(tr==='grass')score+=16
    score+=cell.moisture*16
    if(nearWater)score+=10
    if(kind==='solar_farm'&&nearGrove)score-=20
    return score
  }

  // Residential / civic / commercial prefer inner-mid ring, flat land, near roads, away from steep cliffs.
  if(onArable)return -Infinity
  let score=55-Math.abs(dCenter-13)*1.1-slope*6
  if(tr==='grass'||tr==='trail')score+=10
  if(nearRoad)score+=12
  if(role==='residential'&&nearGrove)score+=4
  return score
}

export function isDirtyBuilding(kind:string):boolean{
  return ['火药工坊','化肥厂','炼油厂','兵工厂','重工冶炼厂','发电站','机械厂','砖窑','冶炼厂','冶炼坊','refinery','thermal_plant','coal_shallow','coal_deep','oil_rig','charcoal_kiln','uranium_mine'].includes(kind)
}

export function isCleanMitigationBuilding(kind:string):boolean{
  return ['环境监管局','回收站','排水站','公园','生态塔楼','垂直农塔','穹顶社区','生态补给库','四季温室','智能温室群'].includes(kind)
}

export function isResidentialBuilding(kind:string):boolean{
  return buildingZoneRole(kind)==='residential'
}
