export type AbyssStage =
  | 'dormant'
  | 'gestation'
  | 'emergence'
  | 'erosion'
  | 'warfare'
  | 'civilization'
  | 'endgame'

export type MonsterClade = 'swarm' | 'mineral' | 'fungal' | 'behemoth' | 'spectral' | 'sapient'
export type SiteHabitat = 'burrow' | 'mine' | 'dungeon' | 'subriver' | 'volcanic' | 'ruin'
export type ActivityCycle = 'nocturnal' | 'diurnal' | 'crepuscular' | 'any'
export type EvolutionTrait = 'carapace' | 'spore_cloud' | 'flight' | 'aquatic' | 'energy_flux' | 'tool_use' | 'hive_mind' | 'diplomatic'
export type SpeciesRelation = 'predation' | 'competition' | 'war' | 'parasitism' | 'symbiosis' | 'alliance'
export type TechEra = 0 | 1 | 2 | 3 | 4 | 5 | 6
export type WarRole = 'soldier' | 'adventurer' | 'artisan' | 'researcher' | 'medic' | 'engineer' | 'hauler' | 'scout' | 'merchant'
export type PetPath = 'ranch' | 'adventurer' | 'crafter' | 'defender' | 'tamer' | 'refugee' | 'diplomat'
export type WorldOutcome =
  | 'evolving'
  | 'surface_suppressed'
  | 'protracted_war'
  | 'dead_zones'
  | 'underground_refuge'
  | 'continental_grid'
  | 'collapsed_rebirth'
  | 'monster_kingdom'
  | 'coexistence'

export interface StageMeta {
  id: AbyssStage
  name: string
  underground: string
  surface: string
}

export const abyssStages: readonly StageMeta[] = [
  {id:'dormant',name:'潜伏期',underground:'地底开始孕育未知生物',surface:'偶尔发生地震、动物失踪'},
  {id:'gestation',name:'孕育期',underground:'洞穴逐渐形成怪物巢穴',surface:'探险者发现异常生物'},
  {id:'emergence',name:'涌现期',underground:'怪物数量突破地下承载能力',surface:'野外出现怪物袭击'},
  {id:'erosion',name:'侵蚀期',underground:'怪物建立新的地表巢穴',surface:'村庄遇袭，居民迁移'},
  {id:'warfare',name:'战争期',underground:'出现高级怪物和怪物族群',surface:'城市建立防线，组建军队'},
  {id:'civilization',name:'文明对抗期',underground:'怪物持续进化、适应环境',surface:'各地文明发展军事科技'},
  {id:'endgame',name:'最终演化期',underground:'形成独立的地下怪物生态',surface:'世界自然走向恢复、共存或衰亡'}
] as const

export const stageIndex = (id: AbyssStage) => abyssStages.findIndex(s => s.id === id)

export interface CladeSpec {
  id: MonsterClade
  name: string
  summary: string
  habitats: SiteHabitat[]
  lifespan: number
  breedRate: number
  foodNeed: number
  territory: number
  tempMin: number
  tempMax: number
  cycle: ActivityCycle
  intel: number
  aggression: number
  social: number
  power: number
  armor: number
  drop: 'chitin' | 'core' | 'spore' | 'ectoplasm'
  tameable: boolean
}

export const clades: Record<MonsterClade, CladeSpec> = {
  swarm:{
    id:'swarm',name:'虫群类',summary:'繁殖迅速，依靠数量扩张',
    habitats:['burrow','mine','dungeon'],lifespan:180,breedRate:0.14,foodNeed:0.6,territory:18,
    tempMin:5,tempMax:38,cycle:'nocturnal',intel:18,aggression:72,social:92,power:14,armor:18,drop:'chitin',tameable:true
  },
  mineral:{
    id:'mineral',name:'矿物类',summary:'吸收地底矿物，防御能力强',
    habitats:['mine','volcanic','ruin'],lifespan:1800,breedRate:0.035,foodNeed:0.4,territory:24,
    tempMin:-15,tempMax:65,cycle:'any',intel:26,aggression:44,social:35,power:34,armor:62,drop:'core',tameable:true
  },
  fungal:{
    id:'fungal',name:'菌群类',summary:'传播孢子，改变周边生态',
    habitats:['burrow','subriver','dungeon'],lifespan:620,breedRate:0.085,foodNeed:0.5,territory:26,
    tempMin:0,tempMax:32,cycle:'crepuscular',intel:22,aggression:50,social:78,power:20,armor:24,drop:'spore',tameable:true
  },
  behemoth:{
    id:'behemoth',name:'巨兽类',summary:'数量稀少，破坏力巨大',
    habitats:['volcanic','dungeon','subriver'],lifespan:3200,breedRate:0.012,foodNeed:3.2,territory:54,
    tempMin:-10,tempMax:70,cycle:'diurnal',intel:32,aggression:78,social:12,power:86,armor:58,drop:'core',tameable:false
  },
  spectral:{
    id:'spectral',name:'幽灵类',summary:'具有特殊能量和行动能力',
    habitats:['ruin','dungeon','subriver'],lifespan:2400,breedRate:0.03,foodNeed:0.35,territory:34,
    tempMin:-30,tempMax:45,cycle:'nocturnal',intel:52,aggression:58,social:42,power:42,armor:36,drop:'ectoplasm',tameable:true
  },
  sapient:{
    id:'sapient',name:'智慧类',summary:'能组织族群、制造工具、发展文明',
    habitats:['ruin','dungeon','mine'],lifespan:1400,breedRate:0.04,foodNeed:1.1,territory:42,
    tempMin:-5,tempMax:40,cycle:'any',intel:78,aggression:46,social:86,power:46,armor:40,drop:'core',tameable:false
  }
}

export const cladeOrder: MonsterClade[] = ['swarm','mineral','fungal','behemoth','spectral','sapient']

export const habitatNames: Record<SiteHabitat, string> = {
  burrow:'地洞',mine:'废弃矿井',dungeon:'地下城',subriver:'地下河',volcanic:'火山洞穴',ruin:'古代遗迹'
}

export const traitNames: Record<EvolutionTrait, string> = {
  carapace:'厚甲耐受',spore_cloud:'孢子异变',flight:'翼化飞行',aquatic:'潜渊泅渡',
  energy_flux:'灵能脉冲',tool_use:'工具制造',hive_mind:'虫群意识',diplomatic:'跨族交涉'
}

export const relationNames: Record<SpeciesRelation, string> = {
  predation:'捕食',competition:'领地争夺',war:'族群战争',parasitism:'孢子寄生',symbiosis:'共生',alliance:'族群同盟'
}

export interface EraSpec {
  era: TechEra
  name: string
  arsenal: string
  minResearchers: number
  minEducation: number
  minPopulation: number
  minOre: number
  minEnergy: number
  minBudget: number
  needPoints: number
  powerBonus: number
  minCivil: number
}

export const techEras: readonly EraSpec[] = [
  {era:0,name:'原始时代',arsenal:'石斧、木矛、陷阱',minResearchers:0,minEducation:0,minPopulation:0,minOre:0,minEnergy:0,minBudget:0,needPoints:0,powerBonus:1.0,minCivil:0},
  {era:1,name:'冷兵器时代',arsenal:'刀剑、长枪、弓弩、铠甲',minResearchers:1,minEducation:15,minPopulation:22,minOre:6,minEnergy:0,minBudget:40,needPoints:40,powerBonus:1.35,minCivil:0},
  {era:2,name:'火器时代',arsenal:'火枪、火炮、防御堡垒',minResearchers:2,minEducation:28,minPopulation:36,minOre:14,minEnergy:8,minBudget:90,needPoints:95,powerBonus:1.85,minCivil:1},
  {era:3,name:'工业时代',arsenal:'现代枪械、装甲车辆、机械化生产',minResearchers:3,minEducation:42,minPopulation:54,minOre:26,minEnergy:18,minBudget:180,needPoints:170,powerBonus:2.55,minCivil:3},
  {era:4,name:'信息时代',arsenal:'无人机、雷达、智能防御系统',minResearchers:5,minEducation:58,minPopulation:72,minOre:38,minEnergy:34,minBudget:320,needPoints:280,powerBonus:3.45,minCivil:5},
  {era:5,name:'未来时代',arsenal:'能量武器、战斗机器人、动力装甲',minResearchers:7,minEducation:72,minPopulation:92,minOre:54,minEnergy:54,minBudget:520,needPoints:420,powerBonus:4.6,minCivil:7},
  {era:6,name:'星际科技时代',arsenal:'能量护盾、轨道设施、自主机械军团',minResearchers:9,minEducation:85,minPopulation:112,minOre:74,minEnergy:78,minBudget:800,needPoints:620,powerBonus:6.2,minCivil:9}
] as const

export const warRoleNames: Record<WarRole, string> = {
  soldier:'士兵',adventurer:'冒险者',artisan:'工匠',researcher:'科研人员',
  medic:'医生',engineer:'工程师',hauler:'运输人员',scout:'侦察员',merchant:'商人'
}

export const warRoleOrder: WarRole[] = [
  'soldier','adventurer','artisan','researcher','medic','engineer','hauler','scout','merchant'
]

export const petPathNames: Record<PetPath, string> = {
  ranch:'守卫牧场',adventurer:'冒险探渊',crafter:'军需工匠',defender:'协防救援',
  tamer:'驯养地底生物',refugee:'流亡寻址',diplomat:'异族交涉'
}

export const outcomeMeta: Record<WorldOutcome, {name:string;summary:string}> = {
  evolving:{name:'持续演化中',summary:'地上与地下力量仍在动态演变'},
  surface_suppressed:{name:'地上压制',summary:'地上文明清剿并压制了深渊巢穴'},
  protracted_war:{name:'长期战争格局',summary:'地上防线与地下族群陷入持久拉锯'},
  dead_zones:{name:'永久无人区形成',summary:'部分沦陷区域成为怪物盘踞的禁区'},
  underground_refuge:{name:'地下避难时代',summary:'部分地上居民迁入地下避难所求生'},
  continental_grid:{name:'大陆防御网络',summary:'高等科技文明建立覆盖全陆的防御网'},
  collapsed_rebirth:{name:'文明衰亡与新生',summary:'旧城镇崩毁，幸存者正重建新聚落'},
  monster_kingdom:{name:'地下智慧王国',summary:'智慧怪物在深渊建立起独立文明'},
  coexistence:{name:'有限共存',summary:'地上文明与智慧怪物达成脆弱的共存协议'}
}

export const materialNames = {
  chitin:'甲壳',core:'晶核',spore:'孢子',ectoplasm:'灵质'
} as const

export type MonsterMaterial = keyof typeof materialNames

export interface MonsterGroup {
  id: number
  clade: MonsterClade
  name: string
  siteId: number
  pop: number
  biomass: number
  hunger: number
  age: number
  dormantUntil: number
  intel: number
  aggression: number
  social: number
  tier: number
  weaponAdapt: number
  diseaseAdapt: number
  envAdapt: number
  traits: EvolutionTrait[]
  faction: number
  diplomacy: number
  kills: number
  losses: number
}

export interface UndergroundSite {
  id: number
  name: string
  habitat: SiteHabitat
  p: number
  region: number
  depth: number
  surface: boolean
  capacity: number
  resources: number
  spore: number
  temp: number
  clearedDay: number
  discovered: boolean
  links: number[]
  shelterPop: number
}

export interface SpeciesInteraction {
  a: number
  b: number
  kind: SpeciesRelation
  intensity: number
}

export interface TownDefense {
  town: number
  wall: number
  tower: number
  fort: number
  shelter: number
  alert: number
  evacuated: number
  patrol: number
  scoutNet: number
  techEra: TechEra
  techProgress: number
  techPeak: TechEra
  development?: {ore:number;energy:number;projects:string[];decline:number}
  roles: Record<WarRole, number>
  arsenal: number
  supplies: number
  materials: Record<MonsterMaterial, number>
  warTax: number
  warBonds: number
  curfew: boolean
  conscription: boolean
  hoarding: number
  relief: number
  refugees: number
  fallen: boolean
  recoveryDays?: number
  occupiedBy: number
  underSiege: boolean
  siegeDays: number
  raidsRepelled: number
  casualties: number
  truceWith: number
  lastExpedition: number
  intelShared: number
}

export interface TamedMonster {
  id: number
  clade: MonsterClade
  name: string
  bond: number
  tamedDay: number
  trait?: EvolutionTrait
}

export interface PetAbyssState {
  path: PetPath
  ranchDefense: number
  ranchIntegrity: number
  ranchDestroyed: boolean
  injuryDays: number
  exiled: boolean
  campTile: number
  missions: number
  rescued: number
  materials: Record<MonsterMaterial, number>
  tamed: TamedMonster[]
  grief: number
  fallenFriends: number[]
  lastPathDay: number
}

export interface AbyssLog {
  day: number
  text: string
  major?: boolean
  p?: number
}

export interface AbyssState {
  version: 1
  day: number
  nextId: number
  stage: AbyssStage
  outcome: WorldOutcome
  seismic: number
  surfaceNests: number
  totalMonsters: number
  totalCasualties: number
  totalMonsterLosses: number
  activeWars: number
  peaceTreaties: number
  monsterKingdoms: number
  sites: UndergroundSite[]
  groups: MonsterGroup[]
  relations: SpeciesInteraction[]
  towns: TownDefense[]
  pet: PetAbyssState
  history: AbyssLog[]
}
