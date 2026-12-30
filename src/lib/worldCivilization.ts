import {eventPoint,eventRegion} from './worldEventData'
import {basin,cols,connected,distance,elevation,noise,passable,path,regionOf,rows,sea,sites,terrain,tile,wet,xOf,yOf} from './worldMap'
import {coordinate,field,rules,unitInterval} from './worldClimate'
import {environment,inside,type Cell,type Sample} from './worldNature'
import {inMarin} from './worldEarth'
import {ecology,population,suitable} from './worldEcology'
import {inhabitants} from './worldSpecies'
import type {World} from './companionWorld'
import {calendar} from './worldCalendar'
import {cityTile,townLayout,type Layout,type City} from './worldTown'

export const zones=['绝对无人区','自然保护区','人迹罕至区','低密度居住区','普通聚居区','高密度文明区']
const titles=['溪谷家园','河畔集市','林溪镇','青石村','谷风庄','桦木里','云桥集','稻香村','松溪里','芦苇村']
const delta=[1,-1,cols,-cols]
const {settlement:config}=rules
const nowClimate=calendar({time:new Date(2020,5,15,12).getTime()})
export function wilderness(c:Cell){
  if(c.x>=215&&c.x<=273&&c.y>=179&&c.y<=208)return 2
  if(c.habitat==='海洋'&&c.depth>.24||c.habitat==='极地'||c.habitat==='雪山'||
    c.height>12||c.temperature<0||c.temperature>38||c.moisture<.12&&c.groundwater<.19||
    c.habitat==='热带雨林'&&c.cover>.9)return 0
  if(c.habitat==='珊瑚礁'||c.habitat==='湿地'&&c.moisture>.57||c.cover>.82)return 1
  return 2
}
function waterAccess(seed:number,p:number){
  let fresh=0,coast=0
  for(const d of delta)for(let n=1;n<=10;n++){
    const q=p+d*n,x=xOf(q),y=yOf(q)
    if(distance(p,q)!==n||q<0||q>=cols*rows)break
    if(sea(x,y))coast=Math.max(coast,1-n/12)
    else if(wet(terrain(seed,q)))fresh=Math.max(fresh,1-n/13)
  }
  return {fresh,coast}
}
function potential(c:Cell,seed:number){
  const p=tile(c.x,c.y),{fresh,coast}=waterAccess(seed,p)
  if(!fresh&&c.groundwater<config.well)return
  const {runoff}=basin(seed,p)
  const grade=delta.reduce((n,d)=>n+Math.abs(elevation(p+d*3)-c.height),0)/12
  const access=unitInterval(1-grade)
  const climate=unitInterval(1-Math.abs(c.temperature-16)/19)
  const soils=unitInterval(1-Math.abs(c.moisture-.6)*1.7)*access
  const water=Math.max(fresh,.74*c.groundwater)
  const ore=unitInterval(c.height*.13+grade*.4)
  const {grazers}=population(c,nowClimate,coordinate(c.x,c.y)^seed)
  const wildlife=(inhabitants.get(c.habitat)??[]).some(a=>suitable(a,c,1))?grazers:0
  const resource=unitInterval(.55*soils+.22*c.cover+.18*ore+.16*wildlife)
  const score=.25*water+.21*access+.18*climate+.23*resource+.13*coast-.004*runoff
  return {p,score,harbor:coast>.15,water,fresh,resource,soils,ore}
}
type Site=NonNullable<ReturnType<typeof potential>>
export type Town=Site&{name:string;lots:number[];capacity:number;market:number}
export type Link={a:number;b:number;route:number[];sea:boolean}
export type Network={towns:Town[];links:Link[];roads:Set<number>;lanes:Set<number>;seed:number;layout:Layout}
function candidates(seed:number){
  const list:Site[]=[]
  for(let n=0;n<4600;n++){
    const x=10+Math.floor(noise(seed+31,n)*(cols-20)),y=10+Math.floor(noise(seed+47,n)*(rows-20))
    const p=tile(x,y)
    if(terrain(seed,p)!=='grass'||elevation(p)>8||y>318)continue
    const c=environment(seed,x,y)
    if(wilderness(c)!==2||c.temperature<4||c.temperature>32)continue
    const site=potential(c,seed)
    if(site&&site.score>=config.minimumScore)list.push(site)
  }
  return list.sort((a,b)=>b.score-a.score)
}
export function openLand(seed:number,p:number){
  return wilderness(environment(seed,xOf(p),yOf(p)))===2
}
function lots(seed:number,p:number){
  const queue=[p],seen=new Set(queue),out:number[]=[]
  for(let i=0;i<queue.length&&out.length<16;i++){
    const q=queue[i]
    if(distance(q,p)>10)continue
    if(distance(q,p)>=3&&out.every(r=>distance(q,r)>=4)&&terrain(seed,q)==='grass'&&
      Math.abs(elevation(q)-elevation(p))<=1)out.push(q)
    for(const d of delta){
      const r=q+d
      if(seen.has(r)||!connected(q,r)||!['grass','trail','grove'].includes(terrain(seed,r))||!openLand(seed,r))continue
      seen.add(r);queue.push(r)
    }
  }
  return out
}
function reachableLand(seed:number,allowed:(p:number)=>boolean){
  const seen=new Uint8Array(cols*rows),queue=[sites.visit]
  seen[sites.visit]=1
  for(let i=0;i<queue.length;i++){
    const p=queue[i]
    for(const step of delta){
      const q=p+step
      if(seen[q]||!passable(terrain(seed,q),[])||!connected(p,q)||!allowed(q))continue
      seen[q]=1
      queue.push(q)
    }
  }
  return seen
}
function harborScore(site:Site,reachable:Uint8Array){
  let land=0
  for(let dy=0;dy<=30;dy+=5)for(let dx=-20;dx<=20;dx+=5){
    const q=site.p+tile(dx,-dy)
    if(reachable[q]&&distance(site.p,q)===Math.abs(dx)+dy&&elevation(q)<=5)land++
  }
  return site.score+land*.004
}
function locate(seed:number,allowed:(p:number)=>boolean){
  const reachable=reachableLand(seed,allowed)
  const available=candidates(seed).filter(t=>reachable[t.p])
  const home=potential(environment(seed,xOf(sites.visit),yOf(sites.visit)),seed)!
  const towns:Town[]=[{...home,name:titles[0],lots:[sites.visit,sites.craft,sites.feed,sites.forage],capacity:63,market:sites.trade}]
  const ports=available.filter(a=>a.harbor&&lots(seed,a.p).length>=7)
    .map(site=>({site,score:harborScore(site,reachable)})).sort((a,b)=>b.score-a.score)
  for(const {site} of ports){
    const next=ports.find(({site:t})=>distance(t.p,site.p)>=config.separation&&distance(t.p,site.p)<106)
    if(next){available.unshift(site,next.site);break}
  }
  for(const site of available){
    if(towns.some(t=>distance(t.p,site.p)<config.separation))continue
    const land=lots(seed,site.p)
    if(land.length<7)continue
    const name=site.harbor?['潮汐港','南帆港','青湾港','白沙港'][towns.filter(t=>t.harbor).length]??'海角港':titles[towns.length]
    const value=site.score**3*(site.harbor?560:towns.length%3===0?95:244)
    towns.push({...site,name,lots:land,capacity:Math.round(value),market:land[0]})
    if(towns.length>=config.limit)break
  }
  return towns
}
function seaRoute(a:number,b:number,seed:number){
  const route:number[]=[]
  const beach=(p:number)=>{
    let q=p
    while(q<cols*rows&&!sea(xOf(q),yOf(q)))q+=cols
    return q
  }
  const x1=xOf(a),x2=xOf(b),first=beach(a),last=beach(b)
  if(x1===x2||yOf(first)>314||yOf(last)>314)return route
  const safe=(p:number)=>openLand(seed,p)
  const approach=path(seed,a,first-cols,[],safe),arrival=path(seed,last-cols,b,[],safe)
  if(!approach.length||!arrival.length)return route
  let y=yOf(first)
  for(let x=x1;x!==x2;x+=Math.sign(x2-x1)){
    const next=yOf(beach(tile(x+Math.sign(x2-x1),284)))
    const depth=Math.max(next,yOf(beach(tile(x,284))))+1
    while(y<depth)route.push(tile(x,y++))
    while(y>depth)route.push(tile(x,y--))
    route.push(tile(x,y))
  }
  while(y>=yOf(last))route.push(tile(x2,y--))
  return [...approach,...route,...arrival]
}
function connect(seed:number){
  const links:Link[]=[],roads=new Set<number>(),lanes=new Set<number>()
  const access=new Uint8Array(cols*rows)
  function allowed(p:number){
    if(!access[p])access[p]=wilderness(environment(seed,xOf(p),yOf(p)))+1
    return access[p]===3
  }
  function roadCost(p:number){
    if(!allowed(p))return false
    if(roads.has(p))return true
    const valley=field(seed+271,xOf(p),yOf(p),18)
    return 1+Math.floor(valley*5+elevation(p)*.45)+(terrain(seed,p)==='ford'?4:0)
  }
  const towns=locate(seed,allowed)
  const connectedTowns=[towns[0]]
  for(const t of towns.slice(1)){
    const previous=connectedTowns.map((other,a)=>({other,a})).sort((i,j)=>distance(i.other.p,t.p)-distance(j.other.p,t.p))
    for(const {other,a} of previous){
      const route=path(seed,other.p,t.p,[],roadCost)
      if(!route.length)continue
      links.push({a,b:connectedTowns.length,route,sea:false})
      connectedTowns.push(t)
      for(const p of route)roads.add(p)
      break
    }
  }
  for(const [a,t] of connectedTowns.entries()){
    if(!t.harbor)continue
    const b=connectedTowns.findIndex((v,i)=>i>a&&v.harbor)
    if(b<0)continue
    const route=seaRoute(t.p,connectedTowns[b].p,seed)
    if(!route.length)continue
    links.push({a,b,route,sea:true})
    for(const p of route){
      if(sea(xOf(p),yOf(p)))lanes.add(p)
      else roads.add(p)
    }
  }
  const layout=townLayout(seed,connectedTowns,roads,allowed)
  return {seed,towns:connectedTowns,links,roads,lanes,layout}
}
let cache:Network|undefined
export function civilization(seed:number){
  if(cache?.seed!==seed)cache=connect(seed)
  return cache
}
export type Census={people:number;stores:number;event:'平年'|'洪水'|'干旱'|'丰收';farms:number;vacant?:number;city?:City}
export function densityAt(t:Town,c:Census,x:number,y:number){
  const radius=4+Math.sqrt(c.people)*1.45
  const d=((x-xOf(t.p))**2+(y-yOf(t.p))**2)/(radius*radius)
  return Math.min(1,c.people/135)*Math.exp(-d*1.5)
}
export function locality(map:Network,counts:Census[],c:Cell,built?:readonly string[]){
  let density=0,index=0,farmTown=-1
  const p=tile(c.x,c.y),local=inside(c.x,c.y)
  for(const [i,t] of map.towns.entries()){
    const value=densityAt(t,counts[i],c.x,c.y)
    if(value>density){density=value;index=i}
    if(local&&c.kind==='grass'&&(map.layout.districts[i].arable.get(p)??Infinity)<counts[i].farms)farmTown=i
  }
  const lot=local?cityTile(map.layout,counts,p,built):undefined
  if(lot&&!lot.street){
    const c=counts[lot.town]
    if(c?.people&&lot.index<(c.city?.levels.length??0)-(c.vacant??0))density=Math.max(density,.75)
  }
  const nature=inside(c.x,c.y)&&map.lanes.has(p)?2:wilderness(c)
  const zone=density>=config.urban?5:density>=config.town?4:density>=config.rural?3:nature
  return {density,index,lot,farmTown,farm:!lot&&farmTown>=0&&nature===2,zone:nature<2?nature:zone}
}
export function projectSite(seed:number,n:number){
  const {towns,layout}=civilization(seed)
  const sites=layout.districts.flatMap(d=>d.projects)
  const fallback=towns.flatMap(t=>t.lots.slice(1))
  return sites[n]??fallback[(n-sites.length)%fallback.length]
}
export function nearTown(map:Network,p:number){
  const id=map.layout.land.get(p)?.town
  if(id!==undefined&&id>=0)return id
  return map.towns.findIndex(t=>t.market===p||distance(t.p,p)<13)
}
export function districtTown(map:Network,region:number){
  return map.towns.find(t=>regionOf(t.p)===region)
}
export function livingHabitat(seed:number,read:Sample){
  const net=civilization(seed)
  let day=-1,revision=-1,scarSig='',animals:ReturnType<typeof ecology>
  return (w:World,bounds:number[])=>{
    const scars=w.scars??[]
    const nextScarSig=scars.length?scars.length+':'+scars[0][0]+':'+scars[scars.length-1][0]+':'+scars[scars.length-1][1]:''
    if(w.society.day!==day||revision!==(w.events?.revision??0)||scarSig!==nextScarSig){
      revision=w.events?.revision??0
      day=w.society.day
      scarSig=nextScarSig
      const {counts,protectedDays}=w.society
      const recovery=unitInterval(protectedDays/45)*rules.economy.conservation
      const feeding=w.events?.active.filter(e=>e.phase>0&&(e.kind==='birds'||e.kind==='bloom'||e.kind==='migration'||e.kind==='rare_sighting'))
        .map(e=>({...eventPoint(e.p),kind:e.kind}))??[]
      const scarBuckets=new Map<number,[number,number,number][]>()
      for(const [p,kind] of scars){
        const sx=xOf(p),sy=yOf(p),bx=sx>>3,by=sy>>3
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
          const k=(by+dy)*128+(bx+dx)
          const list=scarBuckets.get(k)
          if(list)list.push([sx,sy,kind])
          else scarBuckets.set(k,[[sx,sy,kind]])
        }
      }
      const scarEffect=(x:number,y:number)=>{
        const list=scarBuckets.get((y>>3)*128+(x>>3))
        if(!list)return {disturbed:false,browse:false}
        let disturbed=false,browse=false
        for(const [sx,sy,kind] of list){
          const d2=(x-sx)**2+(y-sy)**2
          if(kind===1){if(d2<=25)browse=true}
          else if((kind===0||kind===2||kind===3||kind===4||kind===6)&&d2<=16)disturbed=true
        }
        return {disturbed,browse}
      }
      animals=ecology(seed,(x,y)=>{
        const c=read(x,y)
        const local=inside(x,y)
        const damage=w.events?.habitat[local?eventRegion(tile(x,y)):inMarin(x,y)?eventRegion(-1):-1]??0
        const site=feeding.find(p=>(x-p.x)**2+(y-p.y)**2<24**2)
        const food=site?{flowers:site.kind==='bloom',stopover:site.kind==='birds'||site.kind==='migration'}:undefined
        const eventBoost=site&&(site.kind==='migration'||site.kind==='rare_sighting')?.32:0
        const root=1-damage/100
        if(!local)return damage||food?{...c,...food,cover:c.cover*root,recovery:-damage/150+eventBoost}:c
        const {disturbed,browse}=scarEffect(x,y)
        const {density,farm,zone,index}=locality(net,counts,c,w.built)
        const r=w.society.civic?.regions[index],green=(r?.green??0)/100
        const pollution=(r?.pollution??0)/300
        const gain=(zone===1?recovery:0)+green*.35-damage/150-pollution+eventBoost+(browse?.22:0)-(disturbed?.55:0)
        const patch=w.society.civic?.basins?.[regionOf(tile(x,y))]
        const canopy=farm?.74:c.cover*(1-.75*density)+green*.25+(patch?(patch.plants[0]-35)/240:0)
        const depleted=patch?.game===undefined?0:Math.max(0,1-patch.game/12)*.45
        return {...c,flowers:!!patch&&patch.plants[4]>=25&&c.cover>.25,...food,disturbed,browse,human:density*(1-green),farm,
          recovery:Math.max(-.9,gain-depleted),cover:unitInterval(canopy*root*(disturbed?.45:1))}
      })
    }
    return animals(w,bounds)
  }
}
