import type {World} from './companionWorld'
import {atlasHeight,atlasNorth,atlasWest,atlasWidth} from './worldAtlas'
import {hitsBuilding} from './worldBuildings'
import {energySpecMap} from './worldCivData'
import {civilization} from './worldCivilization'
import {habitats,type Place} from './worldInteriors'
import {cols,connected,distance,fields,rows,sea,terrain,xOf,yOf} from './worldMap'
import {spaces} from './worldPlaces'
import {outpostLots} from './worldLedger'
import {cityTile,offsets} from './worldTown'
import {X,Y} from './worldScenery'
import {describeTectonicMod,tectonicModMap,type TectonicMod} from './worldTectonics'
import {describeScar} from './worldTerrain'

type Viewport=Pick<HTMLCanvasElement,'clientWidth'|'clientHeight'>
type Point={x:number;y:number}
type Frame=Point&{zoom:number}
export const unit=24,worldWidth=cols*unit,worldHeight=rows*unit
export const panorama={x:(atlasWest+atlasWidth/2)/cols,y:(atlasNorth+atlasHeight/2)/rows,zoom:0}
export const detailZoom=.65,maxZoom=2.5

// Zero keeps the atlas fitted when the window, sidebar or fullscreen state changes.
export function scaleFor(canvas:Viewport,zoom:number){
  const {clientWidth:w,clientHeight:h}=canvas
  if(!zoom)return Math.max(1/atlasWidth,Math.min((w-28)/atlasWidth,(h-202)/atlasHeight))/unit
  return Math.max(.8,Math.min(w/600,h/456))*zoom
}
export function projection(canvas:Viewport,cam:Frame){
  const scale=scaleFor(canvas,cam.zoom)
  return {scale,dx:Math.round(canvas.clientWidth/2-cam.x*worldWidth*scale),
    dy:Math.round(canvas.clientHeight/2-cam.y*worldHeight*scale)}
}
export function worldPoint(canvas:Viewport,cam:Frame,at:Point){
  const {scale,dx,dy}=projection(canvas,cam)
  return {x:(at.x-dx)/scale,y:(at.y-dy)/scale}
}
export function zoomAt(canvas:Viewport,cam:Frame,factor:number,at?:Point):Frame{
  const normal=scaleFor(canvas,1),minimum=scaleFor(canvas,0)/normal
  const zoom=Math.min(maxZoom,(cam.zoom||minimum)*factor)
  if(zoom<=minimum*1.001)return {...panorama}
  if(!at||zoom===cam.zoom)return {x:cam.x,y:cam.y,zoom}
  const point=worldPoint(canvas,cam,at)
  return {zoom,x:(point.x-(at.x-canvas.clientWidth/2)/(normal*zoom))/worldWidth,
    y:(point.y-(at.y-canvas.clientHeight/2)/(normal*zoom))/worldHeight}
}

function hit(w:World,place:Place,x:number,y:number){
  const {id,kind,town,p}=place
  if(id.startsWith('q')){
    const large=w.society.counts[town]?.people>=70
    return (Math.abs(x)<20&&y>=0&&y<=(large?124:68))||
      large&&(Math.abs(x)<=62&&y>=100&&y<=124||x>=-16&&x<=42&&y>=-32&&y<=22)
  }
  if(kind==='集市'&&id!=='m0'){
    if(Math.abs(x)<=12&&y<=2&&y>=-24)return true
    const {square,radius}=civilization(w.seed).layout.districts[town]
    return radius<2?Math.abs(x+18)<=36&&y>=-56&&y<=2:
      Math.abs(x+X(p)-X(square))<=60&&Math.abs(y+Y(p)-Y(square)+12)<=20
  }
  if(Math.abs(x)>86||y>7||y< -170)return false
  if(id==='beacon')return Math.abs(x-12)<=18&&y>=-83
  if(id==='pier')return x>=-14&&x<=41&&y>=-45
  if(id==='fire'||id==='forge')return Math.abs(x)<=18&&y>=-23
  if(id==='ruin'||habitats[kind])return Math.abs(x)<=25&&y>=-44
  if(id==='home'||id==='friend')return kind==='帐篷'?Math.abs(x)<=24&&y>=-51:Math.abs(x)<=36&&y>=(place.level>1?-80:-64)
  if(id==='pet_stall'||id==='m0')return Math.abs(x)<=28&&y>=-42
  if(Math.abs(x)<=12&&y>=-17)return true
  const wide=(kind==='学校'||kind.endsWith('公司'))&&civilization(w.seed).layout.districts[town]?.parcels.some(a=>a.p===p&&a.wide)
  return hitsBuilding(place,!!wide,x,y+11,townEraOf(w,town))
}
export function placeAt(w:World,point:Point){
  let result:Place|undefined
  for(const place of spaces(w)){
    const x=point.x-X(place.p)
    if(Math.abs(x)>120)continue
    const y=point.y-Y(place.p)
    if(!hit(w,place,x,y))continue
    if(place.id==='pet_stall')return place
    if(result&&!habitats[result.kind]&&habitats[place.kind])continue
    if(!result||habitats[result.kind]||Y(place.p)>=Y(result.p))result=place
  }
  return result
}
const agroLabels:Record<string,string>={
  farm_belt:'大型农田带',pasture:'大型牧场',greenhouse:'智能温室群',
  vertical_farm:'垂直农塔',processing_park:'食品加工园',protein_lab:'细胞蛋白工厂'
}
const prisonLabels=['木笼拘留营','石砌监牢','砖石监牢','红砖监狱','现代矫正中心','隔离矫正塔','力场拘留塔']
export type MapFeature={label:string;detail:string;p:number}
export function featureAt(w:World,point:Point):MapFeature|undefined{
  const civ=w.civ,map=civilization(w.seed)
  if(civ){
    for(const fac of civ.facilities){
      const x=point.x-X(fac.p),y=point.y-Y(fac.p)
      if(Math.abs(x)>34||y>12||y<-52)continue
      const sp=energySpecMap.get(fac.kind)
      const town=map.towns[fac.town]?.name??''
      const outs=sp?Object.keys(sp.outputs).join('、'):''
      const status=fac.hp<=0?'已毁':!fac.active?'待机/缺料':fac.hp<100?'运转中（耐久 '+fac.hp+'%）':'运转中'
      const poll=sp&&sp.pollution>0?' · 污染 '+sp.pollution:''
      return {label:(sp?.name??fac.kind)+(town?' · '+town:''),detail:status+(outs?' · 产出 '+outs:'')+poll,p:fac.p}
    }
    for(const z of civ.zones){
      const x=point.x-X(z.p),y=point.y-Y(z.p)
      if(Math.abs(x)>42||y>24||y<-58)continue
      const town=map.towns[z.town]?.name??''
      const name=agroLabels[z.kind]??z.kind
      const extra=z.kind==='pasture'&&z.livestock!==undefined?' · 存栏 '+z.livestock+' 头':''
      const status=z.hp<=0?'已毁':z.hp<100?'运行中（耐久 '+z.hp+'%）':'运行中（规模 '+z.scale+'）'
      return {label:name+(town?' · '+town:''),detail:status+extra,p:z.p}
    }
    for(const td of civ.towns){
      const pr=td.gov.prison
      const x=point.x-X(pr.p),y=point.y-Y(pr.p)
      if(Math.abs(x)>34||y>12||y<-50)continue
      const town=map.towns[td.town]?.name??''
      const name=prisonLabels[Math.min(prisonLabels.length-1,pr.era)]??'监狱'
      const count=pr.inmates+pr.lifeInmates
      return {label:name+(town?' · '+town:''),detail:(pr.powerLost?'断电警戒':'在押 '+count+' 人'),p:pr.p}
    }
    for(const g of civ.gangs){
      if(!g.discovered||g.members<=0)continue
      const x=point.x-X(g.p),y=point.y-Y(g.p)
      if(Math.abs(x)>28||y>10||y<-34)continue
      return {label:g.name+'据点',detail:'成员 '+g.members+' 人 · 耐久 '+g.hp+'%',p:g.p}
    }
  }
  if(w.society.civic?.settlements.length){
    for(const st of w.society.civic.settlements){
      const x=point.x-X(st.p),y=point.y-Y(st.p)
      if(Math.abs(x)>42||y>18||y<-48)continue
      const label=st.name??'驿路新村'
      const state=st.fallen?'已沦陷':st.empty?'已荒废':st.underSiege?'遭围城警戒':'发展中'
      const pop=st.people??st.homes*4
      return {label,detail:`${state} · ${pop} 人 · ${st.homes} 栋建筑 · 时代 ${st.techEra??0}`,p:st.p}
    }
  }
  if(w.tectonics?.mods.length){
    const hitGeo=w.tectonics.mods.find(m=>Math.abs(X(m[0])-point.x)<=16&&Math.abs(Y(m[0])-point.y)<=18)
    if(hitGeo){
      const desc=describeTectonicMod(hitGeo,w.society.day)
      const [label,...rest]=desc.split(' · ')
      return {label,detail:rest.join(' · ')||'板块构造地貌',p:hitGeo[0]}
    }
  }
  if(w.scars?.length){
    const hit=w.scars.find(s=>Math.abs(X(s[0])-point.x)<=14&&Math.abs(Y(s[0])-point.y)<=16)
    if(hit){
      const desc=describeScar(hit,w.time)
      const [label,...rest]=desc.split(' · ')
      return {label,detail:rest.join(' · ')||'地表痕迹',p:hit[0]}
    }
  }
}
export function townEraOf(w:World,i:number){
  return w.abyss?.towns[i]?.techEra??Math.floor((w.society.civic?.regions[i]?.tech??0)/2)
}
function connectBranchRoad(
  w:World,map:ReturnType<typeof civilization>,start:number,goal:number,
  detours:Set<number>,yards:Set<number>,modMap:Map<number,TectonicMod>,maxSteps=26
){
  const isAnchor=(q:number)=>q!==start&&(detours.has(q)||map.roads.has(q)||
    !!cityTile(map.layout,w.society.counts,q,w.built)?.street||terrain(w.seed,q)==='trail')
  const gx=xOf(goal),gy=yOf(goal)
  // Lightweight Manhattan-guided search (fast O(1) modMap, capped at 180 visited tiles)
  const open:[p:number,d:number,f:number][]=[[start,0,Math.abs(xOf(start)-gx)+Math.abs(yOf(start)-gy)]]
  const prev=new Map<number,number>([[start,start]])
  let hit:number|undefined
  while(open.length&&prev.size<180){
    let bi=0
    for(let i=1;i<open.length;i++)if(open[i][2]<open[bi][2])bi=i
    const [p,d]=open[bi]
    open[bi]=open[open.length-1];open.pop()
    if(d>0&&isAnchor(p)){hit=p;break}
    if(d>=maxSteps)continue
    for(const delta of [1,-1,cols,-cols]){
      const q=p+delta
      if(prev.has(q)||q<cols||q>=cols*(rows-1))continue
      const qx=xOf(q),qy=yOf(q)
      if(qx<1||qx>=cols-1||qy<1||qy>=rows-1||!connected(p,q))continue
      if(sea(qx,qy))continue
      const mod=modMap.get(q)
      if(mod&&(mod[1]==='lava'||mod[1]==='volcano'||mod[1]==='lake'||mod[1]==='ridge'))continue
      const anchored=isAnchor(q)
      if(!anchored){
        const lot=map.layout.land.get(q)
        if(lot&&!lot.street||yards.has(q))continue
        const tk=terrain(w.seed,q)
        if(tk==='mountain'||tk==='wall'||tk==='water'&&distance(start,q)>maxSteps-2)continue
      }
      prev.set(q,p)
      open.push([q,d+1,d+1+Math.abs(qx-gx)+Math.abs(qy-gy)])
    }
  }
  if(hit===undefined)return []
  const branch:number[]=[]
  for(let cur=hit;cur!==start;cur=prev.get(cur)!)branch.push(cur)
  branch.push(start)
  return branch
}
export function buildRoadOverlay(w:World){
  const map=civilization(w.seed),modMap=tectonicModMap(w)
  const detours=new Set<number>(Object.values(w.events?.routes??{}).flat())
  const pavedRoads=new Set<number>()
  const modernRoads=new Set<number>()
  const yards=new Set<number>()
  for(let i=0;i<w.beds.length;i++)yards.add(fields[i])
  for(const b of w.customPlots??[])yards.add(b.p)
  for(const b of w.customBuilds??[])for(const d of offsets)yards.add(b.p+d)
  for(const c of w.society.counts){
    for(const ex of c.city?.extra??[]){
      detours.add(ex.p)
      for(const d of offsets)yards.add(ex.p+d)
    }
  }
  for(const site of w.society.civic?.settlements??[]){
    for(const p of site.spur)detours.add(p)
    for(const lot of outpostLots(site)){
      detours.add(lot.p)
      for(const d of offsets)yards.add(lot.p+d)
    }
  }
  for(const linkIdx of w.society.civic?.roads??[]){
    const link=map.links[linkIdx]
    if(!link)continue
    const eraA=townEraOf(w,link.a),eraB=townEraOf(w,link.b)
    const modern=Math.max(eraA,eraB)>=4
    for(const p of link.route){
      detours.add(p)
      pavedRoads.add(p)
      if(modern)modernRoads.add(p)
    }
  }
  const addBranch=(start:number,goal:number,era:number)=>{
    const branch=connectBranchRoad(w,map,start,goal,detours,yards,modMap,26)
    for(const p of branch){
      detours.add(p)
      if(era>=2)pavedRoads.add(p)
      if(era>=4)modernRoads.add(p)
    }
  }
  for(const [i,c] of w.society.counts.entries()){
    const era=townEraOf(w,i),goal=map.layout.districts[i].square
    for(const ex of c.city?.extra??[])addBranch(ex.p,goal,era)
  }
  if(w.civ){
    for(const fac of w.civ.facilities)addBranch(fac.p,map.layout.districts[fac.town]?.square??map.towns[fac.town].p,Math.max(townEraOf(w,fac.town),fac.era))
    for(const z of w.civ.zones)addBranch(z.p,map.layout.districts[z.town]?.square??map.towns[z.town].p,Math.max(townEraOf(w,z.town),z.era))
    for(const td of w.civ.towns)addBranch(td.gov.prison.p,map.layout.districts[td.town]?.square??map.towns[td.town].p,townEraOf(w,td.town))
  }
  for(const site of w.society.civic?.settlements??[]){
    const era=site.techEra??0
    for(const lot of outpostLots(site))if(lot.p!==site.p)addBranch(lot.p,site.p,era)
  }
  for(const b of w.customBuilds??[])if(b.hp>0)addBranch(b.p,w.home,townEraOf(w,0))
  return {detours,pavedRoads,modernRoads,yards}
}
