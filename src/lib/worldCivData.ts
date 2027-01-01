import type {MonsterMaterial,TechEra} from './worldAbyssData'
import type {TownEconomyState} from './worldEconomy'

export type CivGoodGroup='energy'|'mineral'|'agro'|'processed'|'industrial'|'abyss'

export const civGoodGroups:readonly {id:CivGoodGroup;name:string;goods:readonly string[]}[]=[
  {id:'energy',name:'能源与动力',goods:['薪柴','木炭','煤炭','原油','天然气','燃油','核燃料','电力','高能晶胞']},
  {id:'mineral',name:'矿产与冶金建材',goods:['石材','黏土砂石','铁矿','铜矿','稀土矿','砖瓦水泥','钢材','铜材线缆','特种合金','工业废料']},
  {id:'agro',name:'农林渔牧原材',goods:['粮食','果蔬','饲料','纤维','草药','原木','种子','水','鲜鱼','肉类','蛋奶','原皮羊毛']},
  {id:'processed',name:'农牧与轻工深加工',goods:['有机肥','化肥','耐储食品','布匹成衣','皮革制品','现代医药','日用成品']},
  {id:'industrial',name:'化工、机电与军工',goods:['化工火药','基础工具','机械零件','工业机械','农业机械','运输载具','电子芯片','航天器','冷兵器甲胄','热兵器弹药','高能军备']},
  {id:'abyss',name:'深渊特种原材',goods:['甲壳','晶核','孢子','灵质']}
] as const

export const civGoods=civGoodGroups.flatMap(g=>g.goods) as readonly string[]
export type CivGood=string
export type CivStock=Record<string,number>

export type DamageType='melee'|'ballistic'|'explosive'|'energy'
export const damageTypes:readonly DamageType[]=['melee','ballistic','explosive','energy'] as const
export const damageNames:Record<DamageType,string>={melee:'冷兵',ballistic:'实弹',explosive:'爆破',energy:'能量'}

export type DemoStage=1|2|3|4
export const demoStageNames:Record<DemoStage,string>={
  1:'原始马尔萨斯震荡',
  2:'工业人口爆发期',
  3:'教育少子长寿期',
  4:'未来自动化稳态'
}

export interface DemographicState {
  total:number
  displaced?:number
  young:number
  adult:number
  elder:number
  births:number
  deaths:number
  stage:DemoStage
  capacity:number
  birthRate:number
  deathRate:number
  lifeExp:number
  babyBoom:number
}

export type EnergyKind=
  | 'woodyard' | 'charcoal_kiln' | 'waterwheel' | 'windmill'
  | 'coal_shallow' | 'coal_deep' | 'oil_rig' | 'refinery'
  | 'hydro_dam' | 'thermal_plant' | 'solar_farm' | 'wind_farm'
  | 'tidal_plant' | 'geothermal' | 'uranium_mine' | 'nuclear_plant'
  | 'battery_station' | 'fusion_plant' | 'crystal_reactor'
  | 'orbital_receiver' | 'antimatter_core'

export interface EnergySpec {
  kind:EnergyKind
  name:string
  era:TechEra
  terrain:'forest'|'river'|'wind'|'ore'|'desert'|'coast'|'volcanic'|'any'
  inputs:Partial<Record<string,number>>
  outputs:Partial<Record<string,number>>
  pollution:number
  deepRisk:number
  weather?:'sun'|'water'|'wind'
  buildCost:Partial<Record<string,number>>
  buildCash:number
  buildDays:number
  storageCap?:number
}

export const energySpecs:readonly EnergySpec[]=[
  {kind:'woodyard',name:'伐木场',era:0,terrain:'forest',inputs:{},outputs:{原木:6,薪柴:8},pollution:0,deepRisk:0,buildCost:{原木:6},buildCash:4,buildDays:4},
  {kind:'charcoal_kiln',name:'烧炭窑',era:1,terrain:'forest',inputs:{原木:4},outputs:{木炭:6,工业废料:1},pollution:1,deepRisk:0,buildCost:{石材:6,黏土砂石:4},buildCash:6,buildDays:6},
  {kind:'waterwheel',name:'河畔水车',era:1,terrain:'river',inputs:{},outputs:{基础工具:1,粮食:2},pollution:0,deepRisk:0,weather:'water',buildCost:{原木:8,石材:4},buildCash:8,buildDays:7},
  {kind:'windmill',name:'风车磨坊',era:1,terrain:'wind',inputs:{粮食:2},outputs:{耐储食品:3},pollution:0,deepRisk:0,weather:'wind',buildCost:{原木:8,石材:4},buildCash:8,buildDays:7},
  {kind:'coal_shallow',name:'浅层煤矿井',era:2,terrain:'ore',inputs:{原木:1},outputs:{煤炭:10,石材:4},pollution:2,deepRisk:0.04,buildCost:{原木:8,石材:6,基础工具:2},buildCash:12,buildDays:10},
  {kind:'coal_deep',name:'深层煤矿井',era:3,terrain:'ore',inputs:{钢材:1,电力:2},outputs:{煤炭:26,铁矿:8,铜矿:5},pollution:4,deepRisk:0.16,buildCost:{砖瓦水泥:10,钢材:6,机械零件:2},buildCash:20,buildDays:16},
  {kind:'oil_rig',name:'油田钻塔',era:3,terrain:'desert',inputs:{钢材:1,电力:2},outputs:{原油:20,天然气:14},pollution:4,deepRisk:0.14,buildCost:{钢材:10,机械零件:3},buildCash:24,buildDays:18},
  {kind:'refinery',name:'炼油厂',era:3,terrain:'any',inputs:{原油:10,电力:2},outputs:{燃油:12,化工火药:6,工业废料:3},pollution:5,deepRisk:0,buildCost:{砖瓦水泥:10,钢材:8,机械零件:3},buildCash:26,buildDays:20},
  {kind:'hydro_dam',name:'水电站大坝',era:3,terrain:'river',inputs:{},outputs:{电力:24,水:12},pollution:0,deepRisk:0,weather:'water',buildCost:{砖瓦水泥:12,钢材:8},buildCash:28,buildDays:16},
  {kind:'thermal_plant',name:'火力发电厂',era:3,terrain:'any',inputs:{煤炭:8},outputs:{电力:30,工业废料:3},pollution:6,deepRisk:0,buildCost:{砖瓦水泥:10,钢材:8},buildCash:22,buildDays:12},
  {kind:'solar_farm',name:'光伏电站阵',era:4,terrain:'desert',inputs:{},outputs:{电力:26},pollution:0,deepRisk:0,weather:'sun',buildCost:{钢材:6,铜材线缆:6,电子芯片:2},buildCash:28,buildDays:16},
  {kind:'wind_farm',name:'风力发电场',era:4,terrain:'wind',inputs:{},outputs:{电力:24},pollution:0,deepRisk:0,weather:'wind',buildCost:{钢材:8,铜材线缆:4,机械零件:3},buildCash:26,buildDays:16},
  {kind:'tidal_plant',name:'潮汐电站',era:4,terrain:'coast',inputs:{},outputs:{电力:22},pollution:0,deepRisk:0,buildCost:{砖瓦水泥:10,钢材:8,铜材线缆:4},buildCash:28,buildDays:18},
  {kind:'geothermal',name:'地热电站',era:4,terrain:'volcanic',inputs:{},outputs:{电力:28},pollution:0,deepRisk:0.1,buildCost:{钢材:10,机械零件:4,铜材线缆:4},buildCash:30,buildDays:20},
  {kind:'uranium_mine',name:'铀稀土矿井',era:4,terrain:'ore',inputs:{电力:3,机械零件:1},outputs:{核燃料:6,稀土矿:10},pollution:2,deepRisk:0.2,buildCost:{钢材:10,机械零件:4,电子芯片:1},buildCash:32,buildDays:22},
  {kind:'nuclear_plant',name:'核裂变电站',era:4,terrain:'any',inputs:{核燃料:2,水:6},outputs:{电力:78},pollution:1,deepRisk:0,buildCost:{砖瓦水泥:16,钢材:14,电子芯片:4},buildCash:48,buildDays:32},
  {kind:'battery_station',name:'储能电站',era:4,terrain:'any',inputs:{},outputs:{},pollution:0,deepRisk:0,buildCost:{钢材:6,铜材线缆:6,电子芯片:2},buildCash:22,buildDays:14,storageCap:180},
  {kind:'fusion_plant',name:'核聚变电站',era:5,terrain:'any',inputs:{水:4,稀土矿:1},outputs:{电力:160,高能晶胞:8},pollution:0,deepRisk:0,buildCost:{特种合金:14,电子芯片:8,机械零件:6},buildCash:68,buildDays:36},
  {kind:'crystal_reactor',name:'晶核反应堆',era:5,terrain:'any',inputs:{晶核:1},outputs:{电力:140,高能晶胞:14},pollution:0,deepRisk:0,buildCost:{特种合金:10,电子芯片:6},buildCash:58,buildDays:30},
  {kind:'orbital_receiver',name:'轨道太阳能接收站',era:6,terrain:'any',inputs:{电子芯片:1},outputs:{电力:260,高能晶胞:12},pollution:0,deepRisk:0,buildCost:{特种合金:16,电子芯片:10,高能晶胞:4},buildCash:90,buildDays:40},
  {kind:'antimatter_core',name:'反物质能源核',era:6,terrain:'any',inputs:{晶核:1,灵质:1},outputs:{电力:420,高能晶胞:32},pollution:0,deepRisk:0,buildCost:{特种合金:20,电子芯片:12,高能晶胞:6},buildCash:110,buildDays:44}
] as const

export const energySpecMap=new Map<EnergyKind,EnergySpec>(energySpecs.map(s=>[s.kind,s]))

export interface EnergyFacility {
  id:number
  town:number
  kind:EnergyKind
  p:number
  era:TechEra
  hp:number
  active:boolean
}

export interface EnergyLink {
  id:number
  kind:'power'|'pipeline'
  from:number
  to:number
  link:number
  capacity:number
  flow:number
  hp:number
  broken:boolean
}

export type ZoneKind='farm_belt'|'pasture'|'greenhouse'|'vertical_farm'|'processing_park'|'protein_lab'
export const zoneNames:Record<ZoneKind,string>={
  farm_belt:'连片大农场',
  pasture:'规模牧场',
  greenhouse:'智能温室群',
  vertical_farm:'垂直生态农塔',
  processing_park:'食品化工园区',
  protein_lab:'细胞蛋白工厂'
}

export interface AgroZone {
  id:number
  town:number
  kind:ZoneKind
  p:number
  era:TechEra
  scale:number
  hp:number
  livestock?:number
}

export const zoneBuildSpecs:Record<ZoneKind,{era:TechEra;cost:Partial<Record<string,number>>;cash:number;days:number}>={
  farm_belt:{era:0,cost:{原木:6,基础工具:1},cash:6,days:6},
  pasture:{era:0,cost:{原木:6,基础工具:1},cash:6,days:6},
  processing_park:{era:1,cost:{原木:8,石材:6,基础工具:2},cash:14,days:12},
  greenhouse:{era:4,cost:{钢材:8,砖瓦水泥:6,电子芯片:2},cash:24,days:16},
  vertical_farm:{era:5,cost:{特种合金:10,电子芯片:4,机械零件:4},cash:40,days:24},
  protein_lab:{era:5,cost:{特种合金:8,电子芯片:4,机械零件:4},cash:36,days:22}
}

export const eraHousingDensity:readonly number[]=[8,22,80,600,2400,8000,22000] as const

// Function-preserving upgrade ladders: hospitals stay medical, labs stay research,
// patrol stations stay policing, granaries stay storage/logistics, and workshops never mutate into explosives plants.
export const renovationLadders:readonly (readonly string[])[]=[
  ['茅草屋','民居','砖木民居','砖瓦联排楼','红砖公寓','现代高层','生态塔楼','穹顶社区'],
  ['篝火作坊','木工坊','机械厂','自动化工厂','机甲工坊','自主机械工厂'],
  ['石器棚','铁匠铺','冶炼厂','重工冶炼厂','精密合金厂','纳米制造厂'],
  ['土窖','粮仓','货栈','冷链物流','生态补给库'],
  ['巫医草棚','药草屋','诊所','医院','医疗舱中心','行星医疗中枢'],
  ['科研站','科研中心','量子实验室'],
  ['木栅哨岗','巡防所','警察局'],
  ['兵营','兵工厂','无人机港','行星防卫中枢'],
  ['私塾','书院','学校'],
  ['木笼拘留营','石砌监牢','砖石监牢','红砖监狱','现代矫正中心','隔离矫正塔','力场拘留塔']
] as const

// Explicit capability mapping so renamed/suburban buildings always expose real civic functions.
export const buildingCapabilities:Record<string,readonly string[]>={
  茅草屋:['民居'],砖木民居:['民居'],砖瓦联排楼:['民居'],红砖公寓:['民居'],现代高层:['民居'],生态塔楼:['民居'],穹顶社区:['民居'],
  科研站:['科研站'],科研中心:['科研站'],量子实验室:['科研站'],
  巫医草棚:['诊所'],药草屋:['诊所'],诊所:['诊所'],医院:['医院','诊所'],医疗舱中心:['医院','诊所'],行星医疗中枢:['医院','诊所'],
  私塾:['学校'],书院:['学校'],学校:['学校'],
  发电站:['电力站'],电力站:['电力站'],光伏电站阵:['电力站'],聚变电站:['电力站'],反物质能源核:['电力站'],
  集市:['杂货铺'],商行:['杂货铺'],
  篝火作坊:['木工坊'],机械厂:['木工坊','装配厂'],自动化工厂:['木工坊','装配厂'],机甲工坊:['木工坊','装配厂'],自主机械工厂:['木工坊','装配厂'],
  石器棚:['冶炼厂'],铁匠铺:['冶炼厂'],重工冶炼厂:['冶炼厂'],精密合金厂:['冶炼厂'],纳米制造厂:['冶炼厂'],
  土窖:['粮仓'],货栈:['粮仓','货栈'],冷链物流:['粮仓','货栈'],生态补给库:['粮仓','货栈'],
  木栅哨岗:['巡防所'],警察局:['巡防所'],
  火药工坊:['化工'],化肥厂:['化工'],炼油厂:['化工'],
  食品加工厂:['食品加工'],电子晶圆厂:['电子'],
  智能温室群:['农场'],垂直农塔:['农场'],
  轨道发射港:['航天设施'],轨道船坞:['航天设施']
}

export const eraSuburbPools:readonly (readonly string[])[]=[
  ['茅草屋','木棚','篝火作坊','土窖','巫医草棚','木栅哨岗'],
  ['砖木民居','砖木民居','铁匠铺','磨坊','粮仓','药草屋','集市','私塾','巡防所','石砌监牢'],
  ['砖瓦联排楼','砖瓦联排楼','火药工坊','砖窑','商行','诊所','书院','兵营','货栈'],
  ['红砖公寓','红砖公寓','机械厂','化肥厂','食品加工厂','医院','兵工厂','发电站','车站','红砖监狱','学校'],
  ['现代高层','现代高层','自动化工厂','电子晶圆厂','冷链物流','科研站','科研中心','通信站','无人机港','现代矫正中心','医院'],
  ['生态塔楼','生态塔楼','机甲工坊','垂直农塔','医疗舱中心','量子实验室','聚变电站','隔离矫正塔'],
  ['穹顶社区','穹顶社区','自主机械工厂','轨道发射港','轨道船坞','行星防卫中枢','反物质能源核','力场拘留塔']
] as const

// Step-by-step renovation: advance at most 1 tier at a time, never skipping across eras for a flat fee.
export function eraTargetKind(kind:string,era:TechEra):string|undefined{
  for(const ladder of renovationLadders){
    const idx=ladder.indexOf(kind)
    if(idx<0)continue
    if(idx+1>=ladder.length)return undefined
    const nextKind=ladder[idx+1]
    if(buildingEraOf(nextKind)<=era)return nextKind
    return undefined
  }
  return undefined
}

export function isUpgradeableBuilding(kind:string):boolean{
  return renovationLadders.some(ladder=>ladder.includes(kind))
}

export function renovationCostForEra(targetEra:TechEra):{primary:Partial<Record<string,number>>;fallback:Partial<Record<string,number>>;cash:number}{
  if(targetEra<=1)return {primary:{原木:4},fallback:{石材:4},cash:4}
  if(targetEra===2)return {primary:{砖瓦水泥:5},fallback:{石材:5},cash:6}
  if(targetEra===3)return {primary:{砖瓦水泥:5,钢材:2},fallback:{石材:6},cash:10}
  if(targetEra===4)return {primary:{钢材:5,机械零件:2},fallback:{砖瓦水泥:6,钢材:2},cash:14}
  if(targetEra===5)return {primary:{特种合金:5,电子芯片:2},fallback:{钢材:6,机械零件:2},cash:20}
  return {primary:{特种合金:6,电子芯片:3},fallback:{钢材:8,电子芯片:2},cash:28}
}

export function buildingEraOf(kind:string):TechEra{
  if(['茅草屋','木棚','石器棚','篝火作坊','土窖','巫医草棚','木栅哨岗','木笼拘留营'].includes(kind))return 0
  if(['民居','砖木民居','石砌监牢','铁匠铺','药草屋','私塾','河畔水车','风车磨坊','烧炭窑','城镇陵园','粮仓','木工坊','巡防所','集市'].includes(kind))return 1
  if(['砖瓦联排楼','砖窑','火药工坊','兵营','书院','浅层煤矿井','砖石监牢','诊所','冶炼厂','货栈','商行'].includes(kind))return 2
  if(['红砖公寓','机械厂','化肥厂','食品加工厂','炼油厂','兵工厂','红砖监狱','发电站','电力站','火力发电厂','水电站大坝','深层煤矿井','油田钻塔','重工冶炼厂','医院','学校','车站','警察局'].includes(kind))return 3
  if(['现代高层','自动化工厂','电子晶圆厂','冷链物流','科研站','科研中心','通信站','无人机港','现代矫正中心','光伏电站阵','风力发电场','潮汐电站','地热电站','核裂变电站','储能电站','智能温室群','生态养殖园','精密合金厂'].includes(kind))return 4
  if(['生态塔楼','机甲工坊','垂直农塔','医疗舱中心','量子实验室','聚变电站','晶核反应堆','隔离矫正塔','纳米制造厂','细胞蛋白工厂'].includes(kind))return 5
  if(['穹顶社区','自主机械工厂','轨道发射港','行星防卫中枢','反物质能源核','轨道太阳能接收站','力场拘留塔','轨道船坞','行星医疗中枢','生态补给库'].includes(kind))return 6
  return 1
}

export interface GearSpec {
  era:TechEra
  weapon:string
  armor:string
  utility:string
  damageType:DamageType
  power:number
  cost:number
}

export const personalGearSpecs:readonly GearSpec[]=[
  {era:0,weapon:'石矛骨刃',armor:'兽皮护甲',utility:'火把陷阱',damageType:'melee',power:12,cost:10},
  {era:1,weapon:'精钢长剑与硬弓',armor:'锁子皮甲',utility:'草药急救包',damageType:'melee',power:24,cost:24},
  {era:2,weapon:'燧发火枪',armor:'钢制胸甲',utility:'信号弹',damageType:'ballistic',power:42,cost:48},
  {era:3,weapon:'栓动步枪',armor:'钢盔防弹衣',utility:'军用急救箱',damageType:'ballistic',power:70,cost:85},
  {era:4,weapon:'智能突击步枪',armor:'复合战术甲',utility:'微型侦察无人机',damageType:'ballistic',power:115,cost:150},
  {era:5,weapon:'等离子脉冲枪',armor:'外骨骼动力甲',utility:'生物医疗针',damageType:'energy',power:185,cost:260},
  {era:6,weapon:'便携高能射线枪',armor:'纳米作战服',utility:'微型能量护盾',damageType:'energy',power:290,cost:420}
] as const

export interface VehicleSpec {
  id:string
  name:string
  era:TechEra
  category:'personal'|'public'|'military'
  speed:number
  cargo:number
  power:number
  fuelGood?:string
  cost:number
  allTerrain?:boolean
}

export function petPersonalVehicle(w:{civ?:CivState}){
  const id=w.civ?.pet.vehicleId
  return id?personalVehicleSpecs.find(v=>v.id===id):undefined
}
export const personalVehicleSpecs:readonly VehicleSpec[]=[
  {id:'canoe',name:'独木舟与木推车',era:0,category:'personal',speed:1.18,cargo:4,power:0,cost:12},
  {id:'wagon',name:'双轮篷马车',era:1,category:'personal',speed:1.36,cargo:12,power:2,fuelGood:'饲料',cost:28},
  {id:'bicycle',name:'轻便自行车',era:2,category:'personal',speed:1.48,cargo:8,power:0,cost:42},
  {id:'motorbike',name:'燃油摩托与拖拉机',era:3,category:'personal',speed:1.85,cargo:18,power:4,fuelGood:'燃油',cost:95},
  {id:'ev_pickup',name:'电动越野皮卡',era:4,category:'personal',speed:2.25,cargo:28,power:8,fuelGood:'电力',cost:165},
  {id:'hoverbike',name:'反重力悬浮摩托',era:5,category:'personal',speed:2.9,cargo:32,power:16,fuelGood:'高能晶胞',cost:280,allTerrain:true},
  {id:'shuttle',name:'个人短途穿梭艇',era:6,category:'personal',speed:3.8,cargo:45,power:32,fuelGood:'高能晶胞',cost:460,allTerrain:true}
] as const

export const publicVehicleNames:readonly {road:string;rail:string;sea:string;air:string}[]=[
  {road:'人力背运队',rail:'木轨矿车',sea:'木筏独木舟',air:'信鸽传讯'},
  {road:'牛马驿车队',rail:'畜力轨道车',sea:'木质帆船',air:'风筝哨探'},
  {road:'武装篷车商旅',rail:'早期铁轨车',sea:'武装帆船',air:'邮政热气球'},
  {road:'燃油重卡公交',rail:'蒸汽机车铁路',sea:'铁壳燃煤轮船',air:'硬式飞艇'},
  {road:'电动冷链重卡',rail:'电气化高铁',sea:'集装箱货轮',air:'无人货运机群'},
  {road:'智能浮空货车',rail:'磁悬浮列车',sea:'聚变远洋货轮',air:'大型浮空货舰'},
  {road:'自动物流舱',rail:'真空磁浮干线',sea:'星港浮空母船',air:'亚轨道穿梭班机'}
] as const

export const militaryVehicleNames:readonly string[]=[
  '木制投矛战车','攻城投石与战车','马拉野战炮车','装甲车与主战坦克','步战车与察打无人机群','双足战斗机甲与悬浮坦克','能量护盾浮空母舰与机械军团'
] as const

export type OrgKind='militia'|'army'|'adventurer'|'coalition'|'vigilante'
export const orgNames:Record<OrgKind,string>={
  militia:'民兵团',army:'常备正规军',adventurer:'冒险者佣兵团',coalition:'跨城防卫联军',vigilante:'自卫民团'
}

export interface OrgForces {
  militia:number
  army:number
  adventurer:number
  coalition:number
  vigilante:number
  vehicles:number
  morale:number
  training:number
  ammoSupply:number
  rationSupply:number
  fuelSupply:number
}

export type RegimeKind='rule_of_law'|'merchant_guild'|'martial_law'|'gang_rule'
export const regimeNames:Record<RegimeKind,string>={
  rule_of_law:'法治市政',
  merchant_guild:'商帮自治',
  martial_law:'战时军管',
  gang_rule:'黑市割据'
}

export type PenaltyKind='warn'|'fine'|'disbar'|'labor'|'prison'|'life'|'exile'|'death'
export const penaltyNames:Record<PenaltyKind,string>={
  warn:'训诫赔偿',
  fine:'罚金没收',
  disbar:'撤职禁入',
  labor:'社区劳役',
  prison:'有期监禁',
  life:'无期隔离',
  exile:'流放驱逐',
  death:'死刑极刑'
}
export const penaltyOrder:readonly PenaltyKind[]=['warn','fine','disbar','labor','prison','life','exile','death'] as const

export type CrimeKind='survival'|'violent'|'black_market'|'corruption'
export const crimeNames:Record<CrimeKind,string>={
  survival:'生存偷盗',violent:'暴力劫掠',black_market:'走私囤积',corruption:'公职腐败'
}

export interface PrisonState {
  p:number
  era:TechEra
  hp:number
  inmates:number
  lifeInmates:number
  laborInmates:number
  security:number
  powerLost:boolean
}

export interface GovernanceState {
  regime:RegimeKind
  order:number
  approval:number
  corruption:number
  taxRate:number
  gunControl:boolean
  deathPenalty:boolean
  rationing:boolean
  police:number
  drones:number
  crimeRate:number
  penalties:Record<PenaltyKind,number>
  prison:PrisonState
}

export type GangKind='bandit'|'street'|'smuggler'
export const gangKindNames:Record<GangKind,string>={
  bandit:'盗匪帮',street:'街区黑帮',smuggler:'走私辛迪加'
}

export interface GangHideout {
  id:number
  name:string
  kind:GangKind
  town:number
  p:number
  era:TechEra
  members:number
  weapons:number
  vehicles:number
  funds:number
  hp:number
  discovered:boolean
  notoriety:number
  raidedDay:number
}

export type FieldUnitKind='caravan'|'army'|'patrol'|'adventurer'|'refugee'|'bandit'|'monster_raid'
export const fieldUnitNames:Record<FieldUnitKind,string>={
  caravan:'武装商队',
  army:'行军军队',
  patrol:'巡逻警队',
  adventurer:'冒险者小队',
  refugee:'难民拓荒队',
  bandit:'黑市盗匪队',
  monster_raid:'深渊袭击群'
}

export type FieldMission=
  | 'trade' | 'reinforce' | 'purge_nest' | 'raid_gang'
  | 'patrol' | 'escort_prisoner' | 'migrate' | 'smuggle'
  | 'ambush' | 'siege' | 'jailbreak' | 'explore_nest'

export interface FieldUnit {
  id:number
  kind:FieldUnitKind
  name:string
  faction:'civil'|'gang'|'monster'
  town:number
  targetTown?:number
  targetId?:number
  mission:FieldMission
  era:TechEra
  fromP:number
  toP:number
  route?:number[]
  stepAt?:number
  pace?:number
  stop?:number
  drone?:boolean
  p:number
  progress:number
  speed:number
  strength:number
  maxStrength:number
  morale:number
  armed:number
  vehicles:number
  supplies:number
  fuel:number
  cargo?:Partial<Record<string,number>>
  specimens?:Partial<Record<MonsterMaterial,number>>
  prisoners?:number
  settlers?:number
  clade?:string
  state:'moving'|'fighting'|'returning'
  battleId?:number
  bornAt:number
}

export type BattleKind='siege'|'nest_purge'|'gang_raid'|'ambush'|'prison_break'
export const battleKindNames:Record<BattleKind,string>={
  siege:'攻城援城战',
  nest_purge:'巢穴清剿战',
  gang_raid:'扫黑清剿战',
  ambush:'商路遭遇战',
  prison_break:'反劫狱冲突'
}

export interface LiveBattle {
  id:number
  kind:BattleKind
  p:number
  town:number
  era:TechEra
  damageType:DamageType
  attackerName:string
  defenderName:string
  attackerKind:FieldUnitKind|'monster_nest'|'gang_base'
  defenderKind:FieldUnitKind|'town_wall'|'monster_nest'|'gang_base'|'prison'
  attHp:number
  attMax:number
  defHp:number
  defMax:number
  rounds:number
  startedAt:number
  lastAt:number
  targetId?:number
  status:'active'|'att_win'|'def_win'|'retreat'
  resolvedAt?:number
}

export interface EnvPollution {
  air:number
  water:number
  soil:number
  aqi:number
}

export function pollutionLevelName(aqi:number){
  return aqi>=75?'重度污染':aqi>=55?'中度污染':aqi>=35?'轻度污染':aqi>=18?'良':'优'
}

export interface TownDomains {
  science:number
  industry:number
  agro:number
  urban:number
  energy:number
  transit:number
  military:number
  medical:number
  education:number
  info:number
  automation:number
  living:number
  civEra:TechEra
}

export const domainNames:Record<Exclude<keyof TownDomains,'civEra'>,string>={
  science:'科研',industry:'工业',agro:'农业',urban:'城建',energy:'能源',transit:'交通',
  military:'军事',medical:'医疗',education:'教育',info:'信息',automation:'自动',living:'民生'
}

export interface TownAssets {
  tractors:number
  locomotives:number
  trucks:number
  machines:number
  robots:number
  spacecraft:number
  orbitalCollectors:number
}

export interface TownAssetOps {
  brokenTractors:number
  brokenLocomotives:number
  brokenTrucks:number
  brokenMachines:number
  brokenRobots:number
  brokenSpacecraft:number
  activeTractors:number
  activeLocomotives:number
  activeTrucks:number
  activeMachines:number
  activeRobots:number
  activeSpacecraft:number
  drivers:number
  agroCrew:number
  techCrew:number
}

export type BuildProjectCategory='facility'|'zone'|'zone_upgrade'|'rail'
export interface BuildProject {
  id:number
  category:BuildProjectCategory
  kind:string
  p:number
  era:TechEra
  progress:number
  totalWork:number
  targetId?:number
  paidCost?:Partial<Record<string,number>>
  paidCash?:number
  paidYuan?:number
  paidPayer?:string
  paidShares?:Record<string,number>
}

export interface PendingRefund {
  payer:string
  from:string
  amount:number
}

export interface TownPowerGrid {
  storage:number
  storageCap:number
  hospitalPowered:boolean
  priorityCut:number
  lossPct:number
}

export type RailGauge='steam'|'electric'|'maglev'
export interface RailLine {
  link:number
  gauge:RailGauge
  hp:number
  builtPct:number
  freightTotal:number
}

export interface TownCivState {
  town:number
  demo:DemographicState
  stock:CivStock
  forces:OrgForces
  gov:GovernanceState
  env?:EnvPollution
  domains?:TownDomains
  assets?:TownAssets
  assetOps?:TownAssetOps
  queue?:BuildProject[]
  pendingRefunds?:PendingRefund[]
  grid?:TownPowerGrid
  econ?:TownEconomyState
  renovationDue:number
  powerGen:number
  powerDemand:number
  powerDeficit:number
  foodOutput:number
  livestockOutput:number
  deepBreaches:number
  citizenArmedPct:number
}

export interface PetCivState {
  knownEra:TechEra
  gearEra:TechEra
  weapon:string
  armor:string
  vehicleId?:string
  vehicleFuel:number
  battlesSeen:number
  bounties:number
  wanted:number
}

export type ChaosDomain='grid'|'supply'|'market'|'tech'|'order'|'route'|'geo'|'ecology'
export const chaosDomainNames:Record<ChaosDomain,string>={
  grid:'能源电网',
  supply:'工矿物流',
  market:'集市物价',
  tech:'工艺科研',
  order:'市政治安',
  route:'商路交通',
  geo:'矿脉地层',
  ecology:'野外生态'
}

export interface ButterflyStep {
  day:number
  town:number
  domain:ChaosDomain
  p:number
  title:string
  effect:string
}

export interface ButterflyChain {
  id:number
  originTown:number
  originKind:'pet'|'npc'|'wildlife'|'infra'
  status:'active'|'settled'|'fizzled'
  intensity:1|2|3
  nextDay:number
  steps:ButterflyStep[]
}

export interface ChaosState {
  x:number
  y:number
  tension:number
  lastDay:number
  chains:ButterflyChain[]
  history:ButterflyChain[]
}

export interface CivLog {
  day:number
  text:string
  kind:'demo'|'economy'|'energy'|'military'|'crime'|'law'|'battle'|'chaos'
  p?:number
}

export type TownPact='none'|'trade'|'alliance'|'rivalry'
export const townPactNames:Record<TownPact,string>={
  none:'正常往来',
  trade:'通商协定',
  alliance:'攻守同盟',
  rivalry:'边境摩擦'
}
export interface TownRelation {
  trust:number
  pact:TownPact
}

export interface CivState {
  version:1
  day:number
  nextId:number
  towns:TownCivState[]
  facilities:EnergyFacility[]
  energyLinks:EnergyLink[]
  zones:AgroZone[]
  gangs:GangHideout[]
  units:FieldUnit[]
  battles:LiveBattle[]
  groupAdapt:Record<string,Record<DamageType,number>>
  pet:PetCivState
  logs:CivLog[]
  exiles:number
  totalMacroPop:number
  chaos?:ChaosState
  relations?:Record<string,TownRelation>
  railways?:RailLine[]
  econVersion?:1
}
