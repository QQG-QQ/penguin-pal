import {cols,connected,distance,elevation,fields,noise,north,path,rows,sea,sightAt,sites,terrain,tile,west,xOf,yOf} from './worldMap'
import {rules} from './worldClimate'
import {works} from './worldRegions'
import {buildingCapabilities,renovationLadders} from './worldCivData'
import type {Census,Town} from './worldCivilization'

export type ExtraLot={p:number;kind:string;level:number;hp?:number}
export type City={
  levels:number[];site:number;progress:number
  kinds?:Record<string,string>;ruins?:Record<string,number>;removed?:number[]
  extra?:ExtraLot[]
}
export const townBlueprints=[
  '民居','粮仓','农场','面包店','餐厅','杂货铺','菜市场','鱼市','客栈','浴场',
  '诊所','医院','药草屋','巡防所','警察局','应急中心','消防站','通信站',
  '木工坊','冶炼厂','船坞','磨坊','装配厂','电力站','排水站','水塔','回收站',
  '货栈','物流中心','邮局','银行','车站','学校','图书馆','剧院','公园','科研站','钟楼','公所','城镇陵园',
  '茅草屋','木棚','石器棚','篝火作坊','土窖','巫医草棚','木栅哨岗','木笼拘留营',
  '砖木民居','铁匠铺','集市','私塾','石砌监牢','砖瓦联排楼','砖窑','火药工坊','商行','书院','兵营','砖石监牢',
  '红砖公寓','机械厂','重工冶炼厂','化肥厂','食品加工厂','炼油厂','发电站','兵工厂','红砖监狱',
  '现代高层','自动化工厂','精密合金厂','电子晶圆厂','冷链物流','科研中心','无人机港','现代矫正中心',
  '生态塔楼','机甲工坊','纳米制造厂','垂直农塔','医疗舱中心','量子实验室','聚变电站','隔离矫正塔',
  '穹顶社区','自主机械工厂','轨道船坞','生态补给库','行星医疗中枢','行星防卫中枢','轨道发射港','反物质能源核','力场拘留塔'
] as const
export type Parcel={p:number;kind:string;wide?:boolean}
export type Annex=Parcel&{parent:number;id:string}
const branches=[
  ['court','法院','公所'],['law','律师事务所','公所'],['police','警察局','巡防所'],
  ['green','环境监管局','巡防所'],['audit','金融监管局','银行'],['sos','应急中心','消防站'],
  ['trade','证券交易所','银行'],['freight','物流中心','货栈'],['radio','通信站','邮局'],
  ['waste','回收站','排水站'],['plant','装配厂','电力站'],['farm','农场','粮仓']
] as const
type Lot={town:number;index:number;street:boolean;projects?:string[];paving?:'main'|'plaza'}
export type District={square:number;radius:number;quay:number|undefined;arable:Map<number,number>;parcels:Parcel[];annexes:Annex[];homes:number[];projects:number[];paths:Map<number,number[]>}
export type Layout={districts:District[];land:Map<number,Lot>}
const {planning}=rules
const protectedSites=new Set([...fields,...Object.values(sites),...sightAt.keys()])
const footprint=(radius:number,depth:number)=>Array.from({length:radius*2+1},(_,i)=>i-radius)
  .flatMap(x=>Array.from({length:depth},(_,j)=>tile(x,-j-1)))
export const offsets=footprint(1,3)
// p is the entrance. The three rows north of it are occupied, even on diagonals.
export function plotsConflict(a:number,b:number){
  const dx=Math.abs(xOf(a)-xOf(b)),dy=Math.abs(yOf(a)-yOf(b))
  return dx<=2&&dy<=2||dx<=1&&dy===3
}
export type SiteContext=Partial<Pick<import('./companionWorld').World,'civ'|'customBuilds'|'customPlots'|'home'|'tectonics'|'abyss'>>&{ignoreUnitId?:number;ignoreFacilityId?:number;ignoreZoneId?:number}
const siteContexts=new WeakMap<import('./worldSociety').Society,SiteContext>()
export function bindSiteContext(s:import('./worldSociety').Society,host:SiteContext){
  const prev=siteContexts.get(s)
  siteContexts.set(s,prev?{...prev,...host}:host)
}
export function boundSiteContext(s:import('./worldSociety').Society){return siteContexts.get(s)}
export function reservedSites(s:import('./worldSociety').Society,host?:SiteContext,includeExtra=true){
  const ctx=host?{...siteContexts.get(s),...host}:siteContexts.get(s)
  const positions=new Set<number>()
  if(includeExtra)for(const c of s.counts)for(const e of c.city?.extra??[])positions.add(e.p)
  for(const st of s.civic?.settlements??[])for(const p of st.yards??[st.p])positions.add(p)
  for(const b of ctx?.customBuilds??[])positions.add(b.p)
  for(const b of ctx?.customPlots??[])positions.add(b.p)
  if(ctx?.home!==undefined)positions.add(ctx.home)
  // Reserve ALL facilities & zones (including hp===0 ruins until formally demolished) so nothing can be built on top of a ruin!
  for(const b of ctx?.civ?.facilities??[])if(b.id!==ctx?.ignoreFacilityId)positions.add(b.p)
  for(const g of ctx?.civ?.gangs??[])if(g.members>0)positions.add(g.p)
  for(const b of ctx?.civ?.zones??[])if(b.id!==ctx?.ignoreZoneId)positions.add(b.p)
  // Reserve moving settler destinations while ignoring the arriving unit's own reservation (owner-aware!).
  for(const u of ctx?.civ?.units??[])if(u.mission==='migrate'&&u.state==='moving'&&u.id!==ctx?.ignoreUnitId)positions.add(u.toP)
  for(const b of ctx?.civ?.towns??[]){
    positions.add(b.gov.prison.p)
    for(const q of b.queue??[])positions.add(q.p)
  }
  return positions
}
export function conflictsWithSites(p:number,sites:Set<number>,spacing=0){
  for(const q of sites)if(plotsConflict(p,q)||distance(p,q)<spacing)return true
  return false
}
const campus=footprint(3,5),office=footprint(2,4)
export const companyKind=(t:Town)=>t.harbor?'航运公司':'商贸公司'
const workshop=(t:Town)=>t.harbor?'船坞':t.ore>.48?'冶炼厂':t.soils>.55?'磨坊':'木工坊'

function services(t:Town){
  return ['民居','水井','民居','粮仓','杂货铺','诊所','民居',workshop(t),'学校','公园','客栈','公所',
    '民居',t.harbor?'鱼市':'菜市场','消防站','邮局',companyKind(t),'货栈','图书馆','浴场','水塔','民居','车站',
    '医院','面包店','巡防所','剧院','民居','银行','电力站','排水站','钟楼','餐厅','科研站','民居']
}
function available(p:number,seed:number,access:(q:number)=>boolean){
  if(xOf(p)<2||xOf(p)>=cols-2||yOf(p)<3||yOf(p)>=rows-2)return false
  const kind=terrain(seed,p)
  return (kind==='grass'||kind==='grove'||kind==='trail'||kind==='scree'||kind==='ford')&&access(p)
}
function neighborhood(t:Town,towns:Town[],seed:number,access:(p:number)=>boolean){
  const seen=new Set<number>(),queue=[t.p],land=new Set<number>()
  const radius=Math.min(planning.maxRadius,planning.radius+Math.floor(t.capacity/16)+(t.harbor?5:0))
  for(let i=0;i<queue.length;i++){
    const p=queue[i]
    if(seen.has(p))continue
    seen.add(p)
    const d=distance(t.p,p)
    if((xOf(p)-xOf(t.p))**2+(yOf(p)-yOf(t.p))**2>radius**2||towns.some(other=>other!==t&&distance(other.p,p)<=d+1))continue
    if(!available(p,seed,access))continue
    land.add(p)
    for(const d of [1,-1,cols,-cols])if(connected(p,p+d))queue.push(p+d)
  }
  return land
}
export function buildable(p:number){
  const x=xOf(p),y=yOf(p)
  return !protectedSites.has(p)&&(x<west-1||x>west+34||y<north-1||y>north+23)
}
type StreetPlan={grid:Layout['land'];id:number;routes:District['paths'];land:Set<number>}
const steps=[1,-1,cols,-cols]
function connectStreet(net:StreetPlan,door:number,base:number[],index:number){
  const {grid,id,routes,land}=net,queue=[door],prev=new Map([[door,door]])
  for(let i=0;i<queue.length;i++){
    const p=queue[i],trunk=routes.get(p)
    if(trunk){
      let route=trunk
      for(let q=p;q!==door;){
        q=prev.get(q)!
        if(!grid.has(q))grid.set(q,{town:id,index,street:true})
        route=[...route,q]
        routes.set(q,route)
      }
      return true
    }
    for(const q of steps){
      const n=p+q
      if(prev.has(n)||!land.has(n)||base.includes(n)||grid.get(n)?.street===false||!connected(p,n))continue
      prev.set(n,p);queue.push(n)
    }
  }
  return false
}
function townCenter(t:Town,dry:Set<number>,grid:Layout['land']){
  const target=t.harbor?t.p-Math.min(7,Math.ceil(Math.sqrt(t.capacity)/2))*cols:t.p
  let square=t.p,radius=0,score=Infinity
  for(const size of t.capacity>70?[2,1]:[1]){
    for(const p of dry){
      if(distance(p,target)>9)continue
      let rank=distance(p,target)
      const court=p-size*cols
      if(offsets.some(d=>!dry.has(court+d)||grid.has(court+d)))rank+=5
      for(let x=-size;x<=size;x++)for(let y=-size;y<=size;y++){
        const q=p+tile(x,y)
        if(!dry.has(q)||!connected(p,q)){rank=Infinity;break}
        if(grid.has(q))rank-=.18
      }
      if(rank<score){square=p;radius=size;score=rank}
    }
    if(radius)break
  }
  return {square,radius}
}
function mainStreets(t:Town,net:StreetPlan,dry:Set<number>,seed:number){
  const {grid,id,land,routes}=net
  const {square,radius}=id?townCenter(t,dry,grid):{square:t.p,radius:0}
  const coast=t.harbor?[...dry].filter(q=>sea(xOf(q),yOf(q)+1)):[]
  const depth=(q:number)=>[1,2,3,4,5].every(d=>sea(xOf(q),yOf(q)+d))
  const mooring=(q:number)=>distance(t.p,q)+[q-1,q+1].filter(n=>!depth(n)).length*4
  const quay=coast.filter(q=>depth(q)&&distance(q,t.p)<=12).sort((a,b)=>mooring(a)-mooring(b))[0] as number|undefined
  if(id)t.market=square+radius+(radius===2?cols:0)
  const mark=(p:number,paving:Lot['paving'])=>grid.set(p,{town:id,index:-1,street:true,paving})
  routes.set(t.p,[t.p])
  for(const p of land)if(grid.get(p)?.town===-1&&distance(p,square)<Math.min(23,5+Math.sqrt(t.capacity)*1.25))mark(p,'main')
  for(const end of [square,quay??t.p]){
    const route=path(seed,t.p,end,[],p=>land.has(p))
    for(const [i,p] of route.entries()){
      mark(p,'main')
      routes.set(p,route.slice(0,i+1))
      if(t.capacity>135&&dry.has(p+1)&&connected(p,p+1)&&yOf(p)>yOf(square))mark(p+1,'main')
    }
  }
  if(id)for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++){
    const q=square+tile(x,y)
    mark(q,'plaza')
    connectStreet(net,q,[],-1)
  }
  if(!id)connectStreet(net,t.market,[],-1)
  if(quay!==undefined)for(const side of [-1,1]){
    const shore=coast.filter(q=>distance(q,quay)<=10&&(xOf(q)-xOf(quay))*side>=4)
    const end=shore.sort((a,b)=>distance(b,quay)-distance(a,quay))[0]
    if(end===undefined)continue
    const route=path(seed,quay,end,[],p=>dry.has(p))
    if(route.length>14)continue
    for(const p of route){mark(p,'main');connectStreet(net,p,[],-1)}
  }
  return {square,radius,quay}
}

type Center=ReturnType<typeof mainStreets>
type Plot={p:number;base:number[];grade:number}
function plotsFor(dry:Set<number>,grid:Layout['land'],shape=offsets){
  const plots:Plot[]=[]
  for(const p of dry){
    if(grid.get(p)?.paving==='plaza'&&grid.get(p-cols)?.paving==='plaza')continue
    const base=shape.map(d=>p+d)
    if(!base.every(q=>dry.has(q)&&!grid.has(q)&&connected(p,q)))continue
    const grade=base.reduce((s,q)=>s+Math.abs(elevation(p)-elevation(q)),0)
    plots.push({p,base,grade:grade*offsets.length/base.length})
  }
  return plots
}
function districtCenters(core:Center,plots:Plot[],grid:Layout['land'],capacity:number){
  const {square,quay,radius}=core
  function nearest(target:number){
    const cost=({p,grade}:Plot)=>distance(p,target)+grade*.45-(grid.has(p)?2:0)
    return plots.reduce<Plot|undefined>((a,b)=>!a||cost(b)<cost(a)?b:a,undefined)?.p??target
  }
  const reach=Math.max(4,Math.min(13,Math.round(Math.sqrt(capacity)*.9)))
  const trade=nearest(quay!==undefined?quay+3:square-8+4*cols)
  const side=xOf(trade)<xOf(square)?1:-1
  const village=nearest(square+side*reach-2*cols)
  const across=nearest(square-side*Math.max(4,reach-3)-2*cols)
  const outskirts=nearest(square+side*Math.min(9,reach)-Math.min(8,reach)*cols)
  return {square,quay,radius,trade,village,across,outskirts,side}
}
function destination(z:ReturnType<typeof districtCenters>,kind:string,index:number){
  const {square,quay,trade,village,across,outskirts,side}=z
  switch(kind){
    case '民居':return [village,across,village,outskirts,across][index%5]
    case '公所':return square-z.radius*cols
    case '诊所':case '学校':case '公园':return village
    case '医院':case '图书馆':case '浴场':case '巡防所':return across
    case '水塔':case '车站':case '粮仓':case '磨坊':return outskirts
    case '船坞':case '货栈':case '电力站':case '排水站':case '冶炼厂':case '木工坊':return trade
    case '鱼市':return quay??trade
    case '航运公司':case '商贸公司':return square-side*6+4*cols
    case '客栈':case '邮局':case '面包店':return square-side*4+3*cols
    case '钟楼':case '剧院':case '银行':return square+side*6-3*cols
    case '预留':return outskirts+side*5
    default:return square
  }
}
function choosePlot(net:StreetPlan,plots:Plot[],target:number,index:number,seed:number){
  const {grid}=net
  const ranked: {plot:Plot;cost:number}[]=[]
  for(const plot of plots){
    const {p,base,grade}=plot
    if(grid.get(p)?.street===false||base.some(q=>grid.has(q)))continue
    const front=grid.get(p)?.street?0:steps.some(d=>grid.get(p+d)?.street)?1:2
    const adjacent=[-2,2].filter(d=>grid.get(p+d-cols)?.street===false).length
    const dx=xOf(p)-xOf(target),dy=yOf(p)-yOf(target)
    const cost=Math.sqrt(dx*dx+dy*dy)+front*.84+grade*.45+adjacent*.8+noise(seed+index,p)*1.45
    ranked.push({plot,cost})
  }
  ranked.sort((a,b)=>a.cost-b.cost)
  for(const {plot:{p,base}} of ranked){
    if(!connectStreet(net,p,base,index))continue
    for(const q of base)grid.set(q,{town:net.id,index,street:false})
    return p
  }
}
function crossStreets(net:StreetPlan,parcels:Parcel[],dry:Set<number>){
  const {grid,id}=net
  for(const [index,{p}] of parcels.entries()){
    for(const d of [1,-1,cols]){
      if(grid.has(p+d))continue
      let q=p+d
      while(dry.has(q)&&!grid.has(q)&&connected(q-d,q)&&distance(p,q)<5)q+=d
      const other=grid.get(q)
      if(!other?.street||!connected(q-d,q)||distance(p,q)<2)continue
      const phase=Math.max(index,other.index)
      for(let n=p+d;n!==q;n+=d)grid.set(n,{town:id,index:phase,street:true})
    }
  }
}
function farmland(t:Town,plots:Plot[],net:StreetPlan,seed:number){
  const arable=new Map<number,number>()
  const fertile=(q:number)=>net.land.has(q)&&buildable(q)&&!net.grid.has(q)&&terrain(seed,q)==='grass'
  const candidates=plots.filter(({p})=>distance(p,t.p)>=10&&(!t.harbor||yOf(p)<yOf(t.p)-7))
  candidates.sort((a,b)=>a.grade-b.grade||distance(a.p,t.p)-distance(b.p,t.p))
  for(const {p} of candidates){
    if(arable.size>=56)break
    const field=[0,1,2,3].flatMap(x=>[0,1,2,3].map(y=>p+tile(x,y)))
    if(!field.every(q=>!arable.has(q)&&fertile(q)&&connected(p,q)))continue
    for(const q of field)if(arable.size<56)arable.set(q,Math.floor(arable.size/4))
  }
  return arable
}
// Keep the existing parcel, project, and furniture indices stable across upgrades.
function extensions(net:StreetPlan,plan:Omit<District,'annexes'>,plots:Plot[],town:Town,seed:number){
  const {parcels,arable}=plan,annexes:Annex[]=[]
  const doors=new Set([town.p,town.market,plan.quay,...plan.projects,...parcels.map(a=>a.p)])
  const available=plots.filter(a=>!arable.has(a.p)&&a.base.every(p=>!arable.has(p)&&!doors.has(p)&&!net.grid.has(p)))
  const streets={...net,land:new Set([...net.land].filter(p=>!arable.has(p)))}
  const sites:{key:string;kind:string;parent:number}[]=branches.map(([key,kind,host])=>({key,kind,parent:parcels.findIndex(a=>a.kind===host)}))
  sites.sort((a,b)=>a.parent-b.parent)
  const occupied=parcels.flatMap((a,i)=>a.kind==='民居'&&i<demand(town.capacity)?[i]:[])
  const needed=Math.ceil(town.capacity/planning.peoplePerBlock)-occupied.length
  for(let i=0;i<needed&&occupied.length;i++){
    sites.push({key:'home'+i,kind:'民居',parent:occupied[i%occupied.length]})
  }
  for(const {key,kind,parent} of sites){
    if(parent<0)continue
    const origin=parcels[parent].p
    const target=kind==='农场'?arable.keys().next().value??origin:origin
    const free=available.filter(a=>!doors.has(a.p)&&net.grid.get(a.p)?.paving!=='plaza')
    const p=choosePlot(streets,free,target,parent,seed)
    if(p===undefined)continue
    doors.add(p)
    annexes.push({p,parent,kind,id:'a'+net.id+'_'+key})
    for(const q of net.routes.get(p)??[]){
      const road=net.grid.get(q)
      if(road?.street&&road.town===net.id&&road.index>parent)road.index=parent
    }
  }
  return annexes
}
function planDistrict(t:Town,id:number,layout:Layout,land:Set<number>,seed:number){
  const parcels:Parcel[]=[],homes:number[]=[],projects:number[]=[]
  const net:StreetPlan={grid:layout.land,id,routes:new Map(),land}
  const dry=new Set([...land].filter(q=>buildable(q)&&terrain(seed,q)!=='ford'))
  const core=mainStreets(t,net,dry,seed)
  // Keep established crossings. New streets may span a channel, not follow its bed.
  for(const p of land){
    if(dry.has(p)||net.grid.has(p)||terrain(seed,p)!=='ford')continue
    if(![1,cols].some(d=>dry.has(p-d)&&dry.has(p+d)))land.delete(p)
  }
  const plots=plotsFor(dry,net.grid),centers=districtCenters(core,plots,net.grid,t.capacity)
  const kinds=services(t)
  const hall=kinds.indexOf('公所')
  const court=destination(centers,'公所',hall)
  const outsideCourt=({p,base}:Plot)=>distance(p,court)>2&&!base.some(q=>offsets.includes(q-court))
  const options=plots.filter(outsideCourt)
  for(let index=0;index<planning.limit;index++){
    const kind=kinds[index]??(index%6===0?'公园':'民居')
    const target=destination(centers,kind,kind==='民居'?homes.length:index)
    const shape=kind==='学校'?campus:kind===companyKind(t)?office:undefined
    let p:number|undefined
    if(shape){
      const widePlots=plotsFor(dry,net.grid,shape)
      p=choosePlot(net,index<hall?widePlots.filter(outsideCourt):widePlots,target,index,seed)
    }
    const wide=p!==undefined
    if(index<hall)p??=choosePlot(net,options,target,index,seed)
    if(index===hall)p=choosePlot(net,plots.filter(a=>a.p===court),target,index,seed)
    p??=choosePlot(net,plots,target,index,seed)
    if(p===undefined)break
    if(kind==='民居')homes.push(p)
    parcels.push({p,kind,wide})
  }
  if(id)crossStreets(net,parcels,dry)
  if(id)for(let j=0;j<planning.reserve;j++){
    const p=choosePlot(net,plots,destination(centers,'预留',j),planning.limit+j,seed)
    if(p===undefined)break
    projects.push(p)
  }
  const plan={...core,parcels,homes,projects,paths:net.routes,arable:farmland(t,plots,net,seed)}
  const annexes=extensions(net,plan,plots,t,seed)
  // Fit smaller plots around existing streets without displacing saved buildings.
  for(const p of land){
    if(plan.arable.size>=56)break
    if(distance(t.p,p)<6)continue
    const field=[p,p+1,p+cols,p+cols+1]
    if(field.some(q=>!land.has(q)||net.grid.has(q)||plan.arable.has(q)||!buildable(q)||terrain(seed,q)!=='grass'||!connected(p,q)))continue
    for(const q of field)plan.arable.set(q,Math.floor(plan.arable.size/4))
  }
  const blocks=homes.length+annexes.filter(a=>a.kind==='民居').length
  if(id)t.capacity=Math.min(t.capacity,Math.max(12,blocks*planning.peoplePerBlock))
  return {...plan,annexes}
}
export function townLayout(seed:number,towns:Town[],roads:Set<number>,access:(p:number)=>boolean){
  const layout:Layout={districts:[],land:new Map()}
  for(const p of roads)layout.land.set(p,{town:-1,index:-1,street:true})
  for(const [i,t] of towns.entries()){
    const land=neighborhood(t,towns,seed,access)
    layout.districts.push(planDistrict(t,i,layout,land,seed))
  }
  let project=0
  for(const d of layout.districts){
    for(const p of d.projects){
      const key=works[project++]?.[0]
      if(!key)break
      for(const q of [...(d.paths.get(p)??[]),...offsets.map(k=>p+k)]){
        const lot=layout.land.get(q)
        if(lot&&lot.index>=planning.limit)(lot.projects??=[]).push(key)
      }
    }
  }
  return layout
}

export function cityTile(layout:Layout,counts:Census[],p:number,built?:readonly string[]){
  const lot=layout.land.get(p)
  if(!lot||lot.town<0||lot.index<0)return lot
  if(lot.index>=planning.limit)return lot.projects?.some(id=>built?.includes(id))?lot:undefined
  const city=counts[lot.town].city
  if(city&&(lot.index<city.levels.length||lot.index===city.site))return lot
}
function demand(people:number){
  return Math.max(3,Math.ceil(people/(people>=140?4.5:5.5)))
}
export function initialCity(plan:District,people:number):City{
  const count=Math.min(plan.parcels.length,Math.max(3,Math.floor(demand(people)*.84)))
  const levels=plan.parcels.slice(0,count).map(({kind,p},i)=>{
    if(people<80||kind==='水井'||kind==='公园')return 1
    const busy=people>=140&&i<18
    const value=noise(713,p)
    return busy&&value>.72?3:value>(busy?.22:.74)?2:1
  })
  return {levels,site:-1,progress:0}
}
export function lotKind(plan:District,city:City|undefined,index:number){
  if(index>=plan.parcels.length)return city?.extra?.[index-plan.parcels.length]?.kind??'民居'
  return city?.kinds?.[String(index)]??plan.parcels[index]?.kind??'民居'
}
export function lotRemoved(city:City|undefined,index:number){
  return !!city?.removed?.includes(index)
}
export function lotHp(city:City|undefined,index:number){
  if(city?.removed?.includes(index))return 0
  return city?.ruins?.[String(index)]??100
}
export function damageTownLot(city:City,index:number,amount:number){
  if(index<0||index>=city.levels.length||lotRemoved(city,index))return 0
  const key=String(index),before=city.ruins?.[key]??100
  const next=Math.max(0,before-Math.max(6,Math.round(amount)))
  if(next<100){
    city.ruins??={}
    city.ruins[key]=next
  }
  if(next===0&&city.levels[index]>1)city.levels[index]=Math.max(1,city.levels[index]-1)
  return next
}
export function damageExtraLot(city:City,idx:number,amount:number){
  const lot=city.extra?.[idx]
  if(!lot)return 0
  const next=Math.max(0,((lot.hp??100)-Math.max(6,Math.round(amount))))
  if(next<100)lot.hp=next
  else delete lot.hp
  if(next===0&&lot.level>1)lot.level=Math.max(1,lot.level-1)
  return next
}
export function repairExtraLot(city:City,idx:number){
  const lot=city.extra?.[idx]
  if(!lot||lot.hp===undefined)return false
  delete lot.hp
  return true
}
export function repurposeExtraLot(city:City,idx:number,kind:string){
  const lot=city.extra?.[idx]
  if(!lot||!townBlueprints.includes(kind as typeof townBlueprints[number]))return false
  lot.kind=kind
  delete lot.hp
  return true
}
export function demolishExtraLot(city:City,idx:number){
  if(!city.extra||idx<0||idx>=city.extra.length)return false
  city.extra.splice(idx,1)
  if(!city.extra.length)delete city.extra
  return true
}
export function repairTownLot(city:City,index:number){
  if(index<0||index>=city.levels.length)return false
  let changed=false
  if(city.ruins&&String(index) in city.ruins){
    delete city.ruins[String(index)]
    if(!Object.keys(city.ruins).length)delete city.ruins
    changed=true
  }
  if(city.removed?.includes(index)){
    city.removed=city.removed.filter(n=>n!==index)
    if(!city.removed.length)delete city.removed
    changed=true
  }
  return changed
}
export function repurposeTownLot(city:City,index:number,kind:string){
  if(index<0||index>=city.levels.length||!townBlueprints.includes(kind as typeof townBlueprints[number]))return false
  city.kinds??={}
  city.kinds[String(index)]=kind
  repairTownLot(city,index)
  return true
}
export function demolishTownLot(city:City,index:number){
  if(index<0||index>=city.levels.length||lotRemoved(city,index))return false
  city.removed??=[]
  city.removed.push(index)
  if(city.ruins){
    delete city.ruins[String(index)]
    if(!Object.keys(city.ruins).length)delete city.ruins
  }
  if(city.kinds){
    delete city.kinds[String(index)]
    if(!Object.keys(city.kinds).length)delete city.kinds
  }
  if(city.site===index){city.site=-1;city.progress=0}
  return true
}
export function validCity(city:City,plan:District){
  if(!city||!Array.isArray(city.levels)||city.levels.length>plan.parcels.length||
    city.levels.length<Math.min(3,plan.parcels.length)||!city.levels.every(n=>Number.isSafeInteger(n)&&n>=1))return false
  if(!Number.isInteger(city.progress)||city.progress<0||city.progress>=100)return false
  if(city.kinds!==undefined){
    if(!city.kinds||typeof city.kinds!=='object'||Array.isArray(city.kinds))return false
    for(const [k,v] of Object.entries(city.kinds)){
      const i=Number(k)
      if(String(i)!==k||!Number.isInteger(i)||i<0||i>=city.levels.length||typeof v!=='string'||!v||v.length>24)return false
    }
  }
  if(city.ruins!==undefined){
    if(!city.ruins||typeof city.ruins!=='object'||Array.isArray(city.ruins))return false
    for(const [k,v] of Object.entries(city.ruins)){
      const i=Number(k)
      if(String(i)!==k||!Number.isInteger(i)||i<0||i>=city.levels.length||!Number.isSafeInteger(v)||v<0||v>=100)return false
    }
  }
  if(city.removed!==undefined){
    if(!Array.isArray(city.removed)||new Set(city.removed).size!==city.removed.length||
      !city.removed.every(i=>Number.isInteger(i)&&i>=0&&i<city.levels.length))return false
  }
  if(city.extra!==undefined){
    if(!Array.isArray(city.extra))return false
    const seen=new Set<number>()
    for(const e of city.extra){
      if(!e||typeof e!=='object'||!Number.isSafeInteger(e.p)||e.p<0||e.p>=cols*rows||seen.has(e.p))return false
      if(typeof e.kind!=='string'||!e.kind||e.kind.length>24)return false
      if(!Number.isSafeInteger(e.level)||e.level<1)return false
      if(e.hp!==undefined&&(!Number.isSafeInteger(e.hp)||e.hp<0||e.hp>=100))return false
      seen.add(e.p)
    }
  }
  return city.site===-1?city.progress===0:Number.isInteger(city.site)&&city.site>=0&&city.site<plan.parcels.length&&
    city.site<=city.levels.length
}
export function kindMatches(actual:string,target:string){
  if(actual===target)return true
  const caps=buildingCapabilities[actual]
  if(caps?.includes(target))return true
  for(const ladder of renovationLadders){
    const ti=ladder.indexOf(target)
    if(ti>=0){
      const ai=ladder.indexOf(actual)
      if(ai>=ti)return true
    }
  }
  return false
}
function operatingSite(plan:District,c:Census,kind:string){
  if(!c.people)return
  const city=c.city,n=(city?.levels.length??0)-(c.vacant??0)
  for(let i=0;i<n;i++){
    if(lotRemoved(city,i)||lotHp(city,i)===0)continue
    if(kindMatches(lotKind(plan,city,i),kind))return {p:plan.parcels[i].p,index:i}
  }
  if(city?.extra){
    for(const [j,e] of city.extra.entries()){
      if((e.hp??100)>0&&kindMatches(e.kind,kind))return {p:e.p,index:plan.parcels.length+j,level:e.level}
    }
  }
  const site=plan.annexes.find(a=>kindMatches(a.kind,kind)&&a.parent<n&&!lotRemoved(city,a.parent)&&lotHp(city,a.parent)>0)
  if(site)return {p:site.p,index:site.parent}
}
export function facility(plan:District,c:Census,kind:string){
  return operatingSite(plan,c,kind)?.p
}
export function facilities(plan:District,c:Census,kind:string){
  const out:number[]=[]
  if(!c.people)return out
  const city=c.city,n=(city?.levels.length??0)-(c.vacant??0)
  for(let i=0;i<n;i++){
    if(lotRemoved(city,i)||lotHp(city,i)===0)continue
    if(kindMatches(lotKind(plan,city,i),kind))out.push(plan.parcels[i].p)
  }
  if(city?.extra){
    for(const e of city.extra){
      if((e.hp??100)>0&&kindMatches(e.kind,kind))out.push(e.p)
    }
  }
  for(const a of plan.annexes){
    if(kindMatches(a.kind,kind)&&a.parent<n&&!lotRemoved(city,a.parent)&&lotHp(city,a.parent)>0)out.push(a.p)
  }
  return out
}
export function service(plan:District,c:Census,kind:string){
  const site=operatingSite(plan,c,kind)
  return site?('level' in site&&site.level!==undefined?site.level:c.city!.levels[site.index]):0
}
export function cityLots(plan:District,city:City){
  const lots=plan.parcels.slice(0,city.levels.length).map((a,index)=>({
    ...a,kind:lotKind(plan,city,index),index,level:city.levels[index],hp:lotHp(city,index),removed:lotRemoved(city,index),primary:true
  }))
  if(city.extra){
    for(const [j,e] of city.extra.entries()){
      lots.push({p:e.p,kind:e.kind,index:plan.parcels.length+j,level:e.level,hp:e.hp??100,removed:false,primary:true})
    }
  }
  for(const a of plan.annexes){
    if(city.levels[a.parent]&&!lotRemoved(city,a.parent)){
      lots.push({...a,index:a.parent,level:city.levels[a.parent],hp:lotHp(city,a.parent),removed:false,primary:false})
    }
  }
  return lots
}
function proposal(plan:District,c:Census,day:number){
  const city=c.city!,levels=city.levels,n=levels.length
  const production=c.people>=36?9:c.people>=22?8:0
  if(n<plan.parcels.length&&n<Math.max(production,demand(c.people)))return n
  if(c.stores<planning.upgradeStores||!n)return -1
  let best=-1,score=0
  for(let i=0;i<n;i++){
    if(lotRemoved(city,i)||lotHp(city,i)<100)continue
    const p=plan.parcels[i].p,kind=lotKind(plan,city,i)
    const pressure=(kindMatches(kind,'民居')||kind==='茅草屋')&&c.people>n*5?1.4:1
    const value=pressure*(1+noise(p,day))/levels[i]
    if(value>score){best=i;score=value}
  }
  return best
}
export function finishSite(plan:District,city:City){
  if(city.site<0||city.progress<100)return
  const i=city.site,level=city.levels[i]??0
  city.levels[i]=level+1
  city.site=-1;city.progress=0
  return (level?'翻修了':'建成了')+lotKind(plan,city,i)
}
export function develop(plan:District,c:Census,day:number){
  const city=c.city??=initialCity(plan,c.people)
  if(!c.people||c.event==='洪水'||c.stores<planning.minimumStores)return
  if(city.ruins){
    const k=Object.keys(city.ruins)[0]
    if(k!==undefined){
      const idx=Number(k),wasRuined=city.ruins[k]===0
      repairTownLot(city,idx)
      c.stores=Math.max(0,c.stores-planning.dailyCost)
      return (wasRuined?'从废墟重建了':'修复了')+lotKind(plan,city,idx)
    }
  }
  if(city.removed?.length&&c.people>(city.levels.length-city.removed.length)*5){
    const idx=city.removed[0]
    repairTownLot(city,idx)
    c.stores=Math.max(0,c.stores-planning.dailyCost)
    return '重新修建了'+lotKind(plan,city,idx)
  }
  if(city.site<0)city.site=proposal(plan,c,day)
  const i=city.site
  if(i<0)return
  const level=city.levels[i]??0
  const labor=planning.dailyWork+Math.min(12,Math.floor(c.people/14))+(c.event==='丰收'?5:0)
  city.progress+=Math.ceil(labor/(1+level*.55))
  c.stores-=planning.dailyCost
  return finishSite(plan,city)
}
export function citySummary(plan:District,c:Census){
  const city=c.city??initialCity(plan,c.people)
  const {site,levels,progress}=city
  const work=site<0?'':(levels[site]?'翻修':'新建')+lotKind(plan,city,site)+' '+progress+'%'
  const workNote=site<0?'暂无在建':c.event==='洪水'?'洪水暂缓':
    c.stores<planning.minimumStores?'库存不足暂缓（需≥'+planning.minimumStores+'）':'正常施工'
  const name=c.people>=140?'城市':c.people>=60?'镇':'村落'
  return {name,work,workProgress:site<0?-1:progress,workNote,square:plan.square,buildings:cityLots(plan,city)}
}
