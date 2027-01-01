import {footPosition,journeyVehicle} from './worldJourney'
import {drawAbyssLayer,drawTamedMonsters} from './worldAbyssArt'
import {drawCivLayer,drawPetPersonalGear,drawPetPersonalVehicle} from './worldCivArt'
import {customPlotMature,isLandmarkDemolished,landmarkMod,projectLocation} from './worldExpansion'
import {cropArt,produceStand} from './worldFarmArt'
import {daylight,oceanClock} from './worldCalendar'
import {culture,localFestival} from './worldCommunity'
import type {Basin} from './worldBiosphere'
import {outpostLots} from './worldLedger'
import {farmDuration} from './worldExchange'
import {varieties} from './worldProduction'
import {fleet,infrastructure} from './worldVehicleArt'
import {eventPoint,eventRegion,marin,type Kind} from './worldEventData'
import {inMarin} from './worldEarth'
import {civilization,locality} from './worldCivilization'
import {fieldDay,localTravelers,resident} from './worldSociety'
import {cityTile,type District} from './worldTown'
import {rules} from './worldClimate'
import {buildings,overgrown,projectModel} from './worldBuildings'
import {balloon,streams,tint,vegetation,wildFloor,wildTree} from './worldWilderness'
import {blockSize,color,coordinate,inside,margin,natureCache,type Cell,type Sample} from './worldNature'
import {flight} from './worldSurvey'
import type {Climate} from './worldEarth'
import type {Encounter} from './worldEcology'
import {companionArtwork} from './companionArtwork'
import {calendar,dayLength,location,mature,neighbors,playbackTime,type World} from './companionWorld'
import {belt,biome,blendColor,cols,distance,dune,fields,fromVillage,glacier,lift,sea,seaDepth,noise,north,plots,maxLevel,regions,rows,sites,terrain,tile,waterfalls,west,wet,xOf,yOf} from './worldMap'
import {crops,works} from './worldRegions'
import {X,Y,cascade,ledge,stall,undergrowth,uniform,type Brush} from './worldScenery'
import {wildlife} from './worldFauna'
import {caveLayer,hillside} from './worldMountains'
import {paintRoom,roomView,type RoomCamera} from './worldRooms'
import {atlasHeight,atlasNorth,atlasPainter,atlasWest,atlasWidth} from './worldAtlas'
import {activeMount,companionPets,isAdultLivestock,type TamedAnimal} from './worldAnimals'
import {dayLength as worldDayMs} from './worldCalendar'
import {saplingStage,scarKinds,scarMap,type TerrainScar} from './worldTerrain'
import {tectonicModMap,type TectonicMod} from './worldTectonics'
import {buildRoadOverlay,detailZoom,projection,scaleFor,townEraOf,unit,worldWidth as width,worldHeight as height} from './worldCamera'
export {buildRoadOverlay,scaleFor} from './worldCamera'

type Ctx=CanvasRenderingContext2D
const ink='#50383b',wood='#a35d3c',light='#ffd582'
const seasons=[
  ['#99cd60','#8bbf55','#b4db73','#386e45','#468e48','#6bb14a','#a3d84f'],
  ['#83c565','#70b756','#abd869','#266548','#37875b','#58ab4c','#9bd649'],
  ['#d9b956','#c9a44f','#ecc96b','#873f3b','#bb5032','#e87c32','#ffc451'],
  ['#d8ebed','#c6dfe9','#f3faf4','#3d6376','#5994a0','#a4cfdb','#f1fbfa']
]
function brush(ctx:Ctx):Brush{
  return (x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),w,h)}
}
function oval(r:Brush,x:number,y:number,a:number,b:number,c:string){
  for(let n=-b;n<b;n+=2){
    const len=Math.round(a*Math.sqrt(1-((n+1)/b)**2)/2)*2
    r(x-len,y+n,len*2,2,c)
  }
}
function tree(r:Brush,x:number,y:number,tone:string[],n:number){
  const h=n>.5?6:0
  oval(r,x+3,y+7,18,6,'#28533c55')
  r(x-5,y-11,11,19,ink);r(x-3,y-9,6,16,wood);r(x-2,y-3,2,8,'#cc8751')
  for(const [dx,dy,size] of [[-9,-12,11],[8,-11,12],[0,-22-h,14]]){
    oval(r,x+dx,y+dy,size+2,12,tone[3])
    oval(r,x+dx,y+dy-2,size,10,tone[4])
    oval(r,x+dx-2,y+dy-5,size-2,8,tone[5])
    oval(r,x+dx-4,y+dy-8,size-5,4,tone[6])
    r(x+dx+3,y+dy-8,4,2,tone[6])
  }
  if(n<.28)for(const [a,b] of [[3,-21],[-10,-10],[10,-7]]){
    r(x+a,y+b,4,5,'#c13f36');r(x+a,y+b,2,2,'#ffb450')
  }
}
function stone(r:Brush,x:number,y:number,s=1){
  r(x-7*s,y-3*s,14*s,7*s,'#565762');r(x-5*s,y-6*s,10*s,9*s,'#767682')
  r(x-6*s,y-3*s,8*s,5*s,'#9b9691');r(x-4*s,y-6*s,7*s,4*s,'#ccc3ad')
}
const palettes=[
  [],['#becc79','#aebb61','#deeb92','#3b593d','#507e40','#75a14d','#a2cb67'],
  ['#72aa69','#63985f','#9fca75','#1d4b45','#20674e','#389160','#6cb968'],
  ['#809682','#74867b','#a7b898','#3d375e','#544c86','#8568ac','#b09bcd'],
  ['#75b28b','#66a47c','#93cb93','#285651','#327357','#509261','#8fbd5f'],
  ['#bc946d','#ae866a','#d4b385','#674543','#7b634c','#a96d4e','#d39d65'],
  ['#d5edf5','#c0dce9','#f1ffff','#27465e','#3a6678','#77a9ba','#e1f6fc'],
  ['#ecc37e','#e4b371','#ffe2a6','#825939','#658450','#82a352','#c4c870'],
  ['#bcb083','#ada177','#d8cf99','#42454c','#496953','#708561','#aab072'],
  ['#c6d470','#bbca65','#e0dd83','#485c34','#577d37','#88a946','#aacf68'],
  ['#f6da9a','#e7c886','#ffefbb','#325648','#3a8152','#63b15c','#9cd363'],
  ['#8dcc73','#7bb967','#bce989','#17514f','#238568','#4bbd78','#98d959']
]
function palette(area:number,season:number){
  if(!area||season===3&&[1,2,4,9].includes(area)||season===2&&[1,2,9].includes(area))return seasons[season]
  return palettes[area]
}
const riverTints=['#53b6ba','#5badb7','#4aabb6','#5689aa','#5eaaa3','#4188a2','#8cd4de','#4ec4c0','#588a93','#59b7ba','#51bdc7','#32c6ba']
function mixedPalette(season:number){
  const swatches=seasons[0].map((_,k)=>regions.map((_,i)=>palette(i,season)[k]))
  const cache=new Map<number,string[]>()
  return (p:number)=>{
    const id=belt(p)
    if(!cache.has(id))cache.set(id,[...swatches.map(s=>blendColor(p,s)),blendColor(p,riverTints)])
    return cache.get(id)!
  }
}
const terrainColors=seasons.map((_,i)=>mixedPalette(i))
function palm(r:Brush,x:number,y:number){
  for(let i=0;i<7;i++){
    r(x-3+Math.floor(i/2),y-i*5,8,6,ink);r(x-2+Math.floor(i/2),y-i*5,5,4,'#d78f4f')
  }
  for(const d of [-1,1])for(let i=0;i<7;i++){
    const v=Math.round((i-3)**2*.9)
    r(x+i*3*d,y-35+v,7,6,'#1b6652');r(x+i*3*d,y-36+v,6,3,'#70bf59')
    r(x+i*2*d,y-43+v,6,5,'#278e58')
  }
  r(x-2,y-29,6,6,wood);r(x+6,y-30,6,7,wood)
}
function wild(r:Brush,c:Cell,p:number,tone:string[],n:number){
  const area=biome(p),kind=c.kind,x=c.x*unit+12,y=c.y*unit+12-(inside(c.x,c.y)?lift(p):c.height*10)
  if(kind==='rock'){
    if(area===7&&n<.5){
      for(const [dx,dy,a,b] of [[-4,-20,8,28],[-10,-12,20,6],[-11,-19,5,9],[6,-17,5,9]]){
        r(x+dx,y+dy,a,b,'#3d7154');r(x+dx+1,y+dy,a/2,b,'#80ae58')
      }
      r(x-3,y-23,6,5,'#dc5d4b')
    }else{
      stone(r,x,y,n<.45?1:2)
      if(area===5||area===6){r(x-5,y-8,9,5,area===6?'#edfaff':'#e09356');r(x,y-5,7,4,area===6?'#b5dfef':'#f3b474')}
    }
  }
  if(kind!=='tree')return
  if(area===11||area===10){palm(r,x,y);return}
  if(area===3&&n<.55){
    r(x-3,y-9,6,16,'#fee8c5');oval(r,x,y-10,13,8,'#694566');oval(r,x,y-12,11,7,'#cc7597')
    r(x-5,y-16,5,4,'#ffdccb');r(x+3,y-11,3,3,'#fff4b0')
  }else if(area===2||area===6){
    r(x-3,y-11,7,18,wood)
    for(let i=0;i<3;i++)for(let j=0;j<7;j++){
      const b=16-i*3-j*2
      r(x-b,y-3-i*11-j*3,b*2,4,tone[j<2?3:j<5?4:5])
      r(x-b+2,y-3-i*11-j*3,b,3,tone[6])
    }
  }else tree(r,x,y,tone,n)
}
type TerrainView={w:World;season:number;read:Sample;detours:Set<number>;pavedRoads:Set<number>;modernRoads:Set<number>;yards:Set<number>;scars:Map<number,TerrainScar>;tectonics:Map<number,TectonicMod>}
function drawTectonicFloor(r:Brush,p:number,mod:TectonicMod){
  const [,kind,elevDelta,,intensity]=mod,u=xOf(p)*unit,v=Y(p)-12,cx=u+12,cy=v+12
  if(kind==='lake'){
    r(u,v,24,24,'#3c97b3')
    oval(r,cx,cy+1,11,8,'#276f96')
    oval(r,cx-1,cy,8,5,'#4fb6cf')
    r(u+5,v+8,8,2,'#c8f7ff88')
  }else if(kind==='rift'){
    r(u,v,24,24,'#4d423c')
    oval(r,cx,cy+1,10,6,'#241c1a')
    r(u+4,v+10,16,3,'#140f0f')
    r(u+3,v+7,18,2,'#7c6a5c')
  }else if(kind==='fault'){
    r(u+2,v+9,20,3,'#382e2a')
    r(u+5,v+12,14,2,'#6b5a4d')
    r(u+8,v+7,6,2,'#9b8572')
  }else if(kind==='ash'){
    r(u,v,24,24,'#5e5a5c78')
    oval(r,cx,cy,9,6,'#7a757766')
  }else if(kind==='lava'){
    r(u,v,24,24,'#362120')
    oval(r,cx,cy,10,7,'#a8321b')
    oval(r,cx,cy,6,4,'#f06f24')
    r(cx-3,cy-1,6,2,'#ffd15c')
  }else if(kind==='ridge'||kind==='volcano'){
    const h=Math.min(18,6+Math.max(0,elevDelta)*2+intensity*2)
    oval(r,cx,cy+3,12,6,'#4b4a52aa')
    r(u+2,v+14-h,20,h+6,'#676570')
    r(u+5,v+10-h,14,h+6,'#86828b')
    r(u+8,v+8-h,8,6,kind==='volcano'?'#423438':'#b8b4b8')
    if(kind==='volcano'){
      oval(r,cx,v+10-h,6,3,'#24171a')
      oval(r,cx,v+10-h,4,2,'#e85a20')
      r(cx-2,v+9-h,4,1,'#ffd56b')
    }
  }
}
function drawScarFloor(r:Brush,p:number,scar:TerrainScar,now:number){
  const [,kind,at,level]=scar,u=xOf(p)*unit,v=Y(p)-12,cx=u+12,cy=v+12
  if(kind===scarKinds.pit){
    const rx=7+level*2,ry=5+level
    oval(r,cx,cy+1,rx+2,ry+2,'#8d7c68')
    oval(r,cx,cy,rx,ry,'#4c4648')
    oval(r,cx,cy+1,Math.max(4,rx-3),Math.max(3,ry-2),'#242229')
    if(level>=2)oval(r,cx+1,cy+2,Math.max(2,rx-5),Math.max(2,ry-3),'#131218')
    r(cx-rx-1,cy+ry-2,5,3,'#9f958a');r(cx-rx,cy+ry-3,3,2,'#c7beb0')
    r(cx+rx-3,cy-ry+1,4,3,'#887c73')
    if(level>=2){r(cx+rx-2,cy-ry-2,2,7,wood);r(cx+rx-5,cy-ry-1,6,2,'#c6935a')}
  }else if(kind===scarKinds.scorch){
    const days=(now-at)/worldDayMs
    oval(r,cx,cy,11,8,'#3a302d99')
    oval(r,cx-2,cy+1,7,5,'#251f1fc4')
    r(cx+3,cy-3,4,2,'#6c625c');r(cx-6,cy+2,4,2,'#58504b')
    if(days>10){r(cx-4,cy-2,2,4,'#6da847');r(cx+4,cy+1,2,3,'#84be55')}
  }else if(kind===scarKinds.slide){
    oval(r,cx,cy,11,7,'#9c7952cc')
    r(cx-8,cy-3,15,4,'#7a593c99');r(cx-5,cy+1,13,3,'#b69267')
    stone(r,cx-5,cy-1);stone(r,cx+4,cy+2)
    if(level>=2)stone(r,cx,cy-4)
  }else if(kind===scarKinds.flood){
    oval(r,cx,cy,11,7,'#685a47aa')
    oval(r,cx+1,cy+1,7,4,'#539ab5cc')
    r(cx-2,cy,5,1,'#c6f5ffaa')
    r(cx-6,cy-2,7,2,'#7c5b3f')
  }else if(kind===scarKinds.crater){
    oval(r,cx,cy,9,6,'#67503dcc')
    oval(r,cx,cy+1,6,4,'#342824dd')
    r(cx-7,cy-2,3,2,'#9c8875');r(cx+5,cy+2,4,2,'#8d7c6a')
  }else if(kind===scarKinds.sapling){
    oval(r,cx,cy+2,5,3,'#7c5438aa')
  }
}
function drawScarObject(r:Brush,p:number,scar:TerrainScar,now:number,tone:string[]){
  const [,kind,at]=scar,x=X(p),y=Y(p),days=(now-at)/worldDayMs
  if(kind===scarKinds.stump){
    oval(r,x,y+2,7,3,'#50392d66')
    r(x-3,y-5,7,7,wood);r(x-2,y-6,5,2,'#e8c68e');r(x-1,y-5,3,1,'#b78652')
    if(days<2){
      r(x+5,y-2,13,5,ink);r(x+6,y-1,11,3,wood);r(x+7,y-1,9,1,'#b4784b')
      r(x+17,y-2,3,5,'#e8c68e')
      oval(r,x+16,y-4,5,3,tone[4]??'#529b58');oval(r,x+13,y-3,4,2,tone[5]??'#73b65e')
    }
  }else if(kind===scarKinds.sapling){
    const stage=saplingStage(at,now)
    if(stage===0){
      r(x-1,y-5,2,6,'#6c8d3f');r(x-3,y-6,3,2,'#8fd14f');r(x+1,y-7,3,2,'#a7e062')
      r(x+3,y-4,1,5,wood)
    }else if(stage===1){
      r(x-1,y-10,3,11,wood)
      oval(r,x,y-11,6,5,tone[4]??'#4e9752');oval(r,x-1,y-13,4,3,tone[5]??'#7bc45d')
    }else if(stage===2){
      r(x-2,y-15,4,16,wood)
      oval(r,x,y-15,9,7,tone[3]??'#3b7c4a');oval(r,x,y-19,7,5,tone[4]??'#54a357');oval(r,x-1,y-21,5,3,tone[5]??'#80c862')
    }else{
      r(x-2,y-18,5,19,wood)
      oval(r,x,y-19,12,8,tone[3]??'#357245');oval(r,x,y-24,9,6,tone[4]??'#4d9852');oval(r,x-1,y-26,6,4,tone[5]??'#7ec361')
    }
  }else if(kind===scarKinds.scorch){
    r(x-2,y-8,5,9,'#2f292b');r(x-1,y-9,3,2,'#4d4446')
  }
}
function ground(r:Brush,p:number,view:TerrainView){
  const {w,season,read,detours}=view
  const tone=terrainColors[season](p)
  const x=xOf(p),y=yOf(p),u=x*unit,v=Y(p)-12,kind=terrain(w.seed,p),n=noise(w.seed,p)
  const area=biome(p)
  const c=read(x,y),map=civilization(w.seed)
  const land=locality(map,w.society.counts,c,w.built)
  const road=detours.has(p)||land.lot?.street
  const strength=c.temperature<0?.45:tone[0]==='#d8ebed'?0:.18
  const base=hillside(tint(n<.25?tone[1]:tone[0],color[c.habitat],strength),p,c,season)
  r(u,v,24,24,base)
  ledge(r,p,wet(kind)?tone[7]:base)
  if(area===7&&kind==='grass'){
    const slope=Math.cos(dune(x,y))
    r(u,v,24,24,slope<-.6?'#ae573f38':slope>.6?'#fff2b338':'#ffe39418')
  }
  if(area===6&&glacier(x,y)<5)r(u,v,24,24,'#87c6e956')
  for(let j=0;j<7;j++){
    const a=u+Math.floor(noise(w.seed,p*23+j)*21),b=v+Math.floor(noise(w.seed,p*17+j)*22)
    r(a,b,3,2,j%2?tone[1]:tone[2])
    if(j===2&&n<.24){r(a,b,2,4,tone[4]);r(a-1,b-2,4,3,n<.1?'#ff7966':'#fff6b5')}
  }
  if(land.farm&&!road){
    const i=land.farmTown,district=w.society.civic?.regions[i]
    const crop=district&&varieties[district.crop]
    const dry=w.society.counts[i].event==='干旱'
    r(u,v,24,24,dry?'#c3964f':'#ad7145')
    for(let j=2;j<24;j+=6)r(u+j,v,4,24,dry?'#99623d':'#865634')
    if(district&&crop&&(map.layout.districts[i].arable.get(p)??Infinity)<district.area)
      cropArt(r,u+12,v+15,crop.name,district.growth/(100*crop.days))
  }
  if(kind==='trail'||road&&!wet(kind)){
    const townIdx=land.lot&&land.lot.town>=0?land.lot.town:-1
    const townEra=townIdx>=0?townEraOf(w,townIdx):0
    const modern=view.modernRoads.has(p)||townEra>=4
    const paved=modern||view.pavedRoads.has(p)||(townIdx>=0&&(w.society.counts[townIdx].people>=60||townEra>=2))
    const plaza=land.lot?.paving==='plaza',main=land.lot?.paving==='main'
    const isRoadAt=(q:number)=>detours.has(q)||!!cityTile(map.layout,w.society.counts,q,w.built)?.street||terrain(w.seed,q)==='trail'
    if(modern&&!plaza){
      const futuristic=townEra>=5
      r(u,v,24,24,futuristic?(main?'#344252':'#3d4e61'):(main?'#49505a':'#565e69'))
      const hConn=isRoadAt(tile(x-1,y))||isRoadAt(tile(x+1,y))
      const vConn=isRoadAt(tile(x,y-1))||isRoadAt(tile(x,y+1))
      const stripe=futuristic?(townEra===6?'#ff80ec':'#68ebff'):'#f2e39b'
      if(hConn&&!vConn)r(u+4,v+11,14,2,stripe)
      else if(vConn&&!hConn)r(u+11,v+4,2,14,stripe)
      else r(u+10,v+10,4,4,futuristic?'#68ebff99':'#d8e2eb88')
      for(const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0]]){
        if(isRoadAt(tile(x+dx,y+dy)))continue
        r(u+(dx>0?21:0),v+(dy>0?21:0),dx?3:24,dy?3:24,futuristic?'#85a6bd':'#a8b1bc')
      }
    }else if(townEra===3&&!plaza){
      // Setts in staggered courses, with stone gutters along the street edge.
      r(u,v,24,24,'#514c50')
      for(let row=0;row<4;row++)for(let col=-1;col<3;col++){
        const left=col*8+(row%2)*4
        const x0=Math.max(0,left),x1=Math.min(24,left+7)
        if(x1>x0)r(u+x0,v+row*6,x1-x0,5,main?'#887b73':(row+col)%2?'#a08d7d':'#988373')
      }
      for(const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0]]){
        if(isRoadAt(tile(x+dx,y+dy)))continue
        r(u+(dx>0?21:0),v+(dy>0?21:0),dx?3:24,dy?3:24,'#c4b6a0')
      }
    }else{
      r(u,v,24,24,paved?plaza?'#e2cfab':main?'#cbbda6':'#dbc4a2':'#ebc883')
      if(paved)for(let j=0;j<3;j++){
        r(u,v+j*8,24,1,'#7a645437')
        r(u+(j%2?6:16),v+j*8,1,8,'#80675244')
        r(u+(j%2?7:1),v+j*8+1,13,1,'#fff8ca69')
      }
      for(const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0]]){
        if(isRoadAt(tile(x+dx,y+dy)))continue
        r(u+(dx>0?21:0),v+(dy>0?21:0),dx?3:24,dy?3:24,paved?'#988673':'#d0b465')
      }
      if(!paved){r(u+5+n*9,v+6,5,3,'#d6ad65');r(u+6,v+16*n,6,2,'#ffe0a0')}
    }
  }
  const scar=view.scars.get(p)
  if(scar)drawScarFloor(r,p,scar,w.time)
  const tect=view.tectonics.get(p)
  if(tect)drawTectonicFloor(r,p,tect)
  if(!wet(kind))return
  r(u,v,24,24,tone[7])
  if(sea(x,y)){
    const depth=seaDepth(x,y)
    r(u,v,24,24,'rgba(15,54,116,'+(depth*.79)+')')
    if(depth<.15)r(u,v,24,24,'#acebe835')
  }
  r(u+2,v+4+n*12,9,2,'#c5fff859')
  for(const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0]]){
    if(wet(terrain(w.seed,tile(x+dx,y+dy))))continue
    for(const [size,c] of [[7,'#70d7ca'],[4,'#b8ead5'],[2,'#a58650']] as const)
      r(u+(dx>0?24-size:0),v+(dy>0?24-size:0),dx?size:24,dy?size:24,c)
  }
  if(!road&&!(kind==='crossing'&&w.built.includes('bridge'))&&p!==sites.bridge&&kind!=='ford')return
  if(!road&&kind==='ford'&&!(x>west&&x<west+34&&y===north+12))return
  if(!road&&!w.built.includes('bridge')){stone(r,u+6,v+12);stone(r,u+19,v+15);return}
  if(view.modernRoads.has(p)){
    r(u,v-1,24,26,'#3a414a');r(u+1,v+1,22,22,'#5b6470');r(u+5,v+11,14,2,'#f2e39b')
    for(const k of [-3,21]){r(u,v+k,24,4,'#9aa5b1');r(u+2,v+k-3,4,7,'#3a414a')}
    return
  }
  for(let j=0;j<3;j++){r(u+j*8,v-2,8,29,ink);r(u+j*8+1,v,7,25,'#cf8551');r(u+j*8+1,v,2,24,'#f4b36a')}
  for(const k of [-4,20]){r(u,v+k,24,5,wood);r(u,v+k,24,2,light);r(u+2,v+k-4,5,9,ink)}
}
function house(r:Brush,x:number,y:number,roof:string,loft=false){
  const h=loft?46:30
  oval(r,x+3,y+2,37,8,'#56382f45')
  r(x-29,y-h,58,h+4,ink);r(x-26,y-h,52,h,'#ffc986')
  for(let j=0;j<h;j+=6)r(x-26,y-j,52,2,'#da9054')
  for(const d of [-24,-8,8,24])r(x+d-2,y-h,4,h,wood)
  for(const d of [-17,17]){
    r(x+d-6,y-20,13,14,ink);r(x+d-4,y-18,9,10,'#fff09d')
    r(x+d,y-18,2,10,wood);r(x+d-4,y-14,9,2,wood);r(x+d-7,y-6,15,3,wood)
    if(loft){r(x+d-6,y-36,13,12,ink);r(x+d-4,y-34,9,8,'#95d8d4')}
  }
  r(x-7,y-20,15,22,ink);r(x-5,y-18,11,19,'#865039');r(x+2,y-10,2,3,light)
  r(x-10,y+1,20,5,wood);r(x-9,y+1,18,2,'#ffbd74')
  if(loft){r(x-30,y-23,60,4,ink);for(let i=-27;i<=27;i+=6)r(x+i,y-29,3,8,wood)}
  r(x+13,y-h-23,10,19,ink);r(x+15,y-h-21,6,16,'#cf774a')
  r(x+11,y-h-24,14,5,ink)
  for(let j=0;j<5;j++){
    const b=34-j*4
    r(x-b-2,y-h+3-5*j,2*b+4,8,ink);r(x-b,y-h+3-5*j,2*b,5,roof)
    r(x-b,y-h+3-5*j,2*b,2,'#ffffff45')
    for(let a=-b+4;a<b;a+=8)r(x+a,y-h+5-5*j,2,3,'#59223755')
  }
  r(x-19,y-h-18,38,4,ink);r(x-17,y-h-18,34,2,light)
}
function farmyard(r:Brush,w:World){
  const x=X(w.home),y=Y(w.home)-10,hm=landmarkMod(w,'house')
  if(w.built.includes('house')&&!hm?.demolished&&hm?.hp!==0){
    if(hm?.kind)projectModel(r,w.home,hm.kind,0,calendar(w).night)
    else house(r,x,y,['#c74f38','#498b94','#8b6093'][w.renovations%3],w.built.includes('loft')&&!isLandmarkDemolished(w,'loft'))
  }else if(!w.built.includes('house')||hm?.demolished){
    r(x-23,y,46,4,ink)
    for(let i=0;i<15;i++){
      r(x-23+i,y-2*i,46-i*2,2,ink);r(x-21+i,y-2*i,42-i*2,2,'#f9b94c')
      if(i<11)r(x-8+i*.7,y-2*i,17-i*1.4,2,'#854330')
    }
    r(x-1,y-41,2,13,ink);r(x+1,y-41,10,7,'#e85b48')
  }
  if(w.decor.includes('蓝色信箱')){r(x+35,y,3,12,wood);r(x+30,y-6,14,10,'#3a7e9d');r(x+33,y-3,8,2,ink)}
  if(w.decor.includes('长椅')){r(x-43,y+9,21,4,ink);r(x-42,y+4,19,7,wood)}
  if(w.decor.includes('花窗'))for(const a of [-18,17])r(x+a-6,y-8,12,4,'#ef6281')
  if(w.decor.includes('盆栽')){r(x+23,y,8,8,wood);oval(r,x+27,y-2,7,6,'#409357')}
  if(w.decor.includes('彩旗'))for(let i=0;i<6;i++)r(x-24+i*9,y-33,6,7,i%2?light:'#69d7ca')
  if(w.decor.includes('矮篱笆'))fence(r,x-36,y+20,6)
  for(let i=0;i<w.beds.length;i++){
    const p=fields[i]
    const b=w.beds[i],a=X(p),v=Y(p)
    if(b.untilled){
      if(!w.beds[i-1]?.untilled){r(a-10,v-6,3,12,wood);r(a-10,v-6,8,4,light)}
      for(const dx of [-4,2,6])r(a+dx,v+2-(i+dx)%4,2,5,dx===2?'#b8cd61':'#548648')
      continue
    }
    r(a-12,v-12,24,24,'#a46842');r(a-10,v-10,20,20,b.planted&&b.watered>=2?'#744735':'#bf7a48')
    for(const d of [-7,0,7])r(a-8,v+d,16,2,'#6d423750')
    if(!b.planted)continue
    const growth=mature(w,i)?1:Math.min(.86,(w.time-b.planted)/farmDuration(w,i))
    cropArt(r,a,v,crops[b.kind],growth)
  }
}
function fence(r:Brush,x:number,y:number,n:number){
  r(x,y,n*12,6,'#834930');r(x,y,n*12,2,'#f8c078')
  for(let i=0;i<=n;i++){r(x+i*12,y-4,4,14,wood);r(x+i*12,y-5,4,3,light)}
}
function landmarks(r:Brush,w:World){
  const at=(p:number)=>[X(p),Y(p)]
  house(r,X(sites.visit),Y(sites.visit)-10,'#498797')
  const [fx,fy]=at(sites.fish)
  for(let j=0;j<5;j++){r(fx-6,fy-11+5*j,42,5,wood);r(fx-5,fy-11+5*j,41,3,'#e2a565')}
  const pm=landmarkMod(w,'pier')
  if(w.built.includes('pier')&&!pm?.demolished&&pm?.hp!==0&&pm?.p===undefined){
    if(pm?.kind)projectModel(r,sites.fish,pm.kind,0,calendar(w).night)
    else{
      for(const d of [-6,28])r(fx+d,fy-29,4,35,ink)
      for(let i=0;i<6;i++)r(fx-13+3*i,fy-28-3*i,54-6*i,4,i%2?'#ac4941':'#d45d42')
    }
  }
  if(w.society.civic?.stall?.town!==0){
    const [tx,ty]=at(sites.trade)
    r(tx-22,ty-32,44,21,ink);r(tx-22,ty-18,44,9,wood)
    for(let i=0;i<8;i++){r(tx-28+i*7,ty-39,7,14,i%2?'#f2674d':'#fff1ba');r(tx-21+i*5,ty-22,4,5,i%2?'#a1dc40':'#ffb649')}
  }
  const [ax,ay]=at(sites.feed)
  fence(r,ax-20,ay+17,6)
  const cm=landmarkMod(w,'coop'),bm=landmarkMod(w,'barn'),bem=landmarkMod(w,'beacon')
  if(w.built.includes('coop')&&!cm?.demolished&&cm?.hp!==0&&cm?.p===undefined)projectModel(r,sites.feed,cm?.kind??'鸡舍',0,calendar(w).night)
  if(w.built.includes('barn')&&!bm?.demolished&&bm?.hp!==0&&bm?.p===undefined)projectModel(r,sites.feed+3,bm?.kind??'牛棚',0,calendar(w).night)
  if(w.built.includes('beacon')&&!bem?.demolished&&bem?.hp!==0&&bem?.p===undefined){
    if(bem?.kind)projectModel(r,sites.beacon,bem.kind,0,calendar(w).night)
    else{
      const x=X(sites.beacon)+12,y=Y(sites.beacon)-8
      for(let i=0;i<4;i++){
        r(x-16+i*2,y-i*11-11,32-4*i,12,ink)
        r(x-14+i*2,y-i*11-11,28-4*i,11,i%2?'#e46344':'#ffedb3')
      }
      r(x-14,y-62,28,19,ink);r(x-10,y-59,20,12,'#fff97e')
      r(x-17,y-65,34,5,wood);r(x-11,y-70,22,5,'#d75a38');r(x-6,y-74,12,4,ink)
      r(x-4,y-11,8,12,ink)
    }
  }
  const [cx,cy]=at(sites.cook)
  for(let j=0;j<6;j++)stone(r,cx+Math.sin(j)*11,cy+Math.cos(j)*6)
  r(cx-5,cy-9,11,12,'#eb642f');r(cx-2,cy-14,5,16,'#ffd041')
  const [rx,ry]=at(sites.explore)
  for(const d of [-15,14]){r(rx+d,ry-29,9,28,'#828979');stone(r,rx+d+4,ry-27);stone(r,rx+d+4,ry)}
  r(rx-20,ry-36,46,6,'#a5ac94')
  r(X(sites.craft)-12,Y(sites.craft)-12,24,12,wood);stone(r,X(sites.craft),Y(sites.craft)-13)
}

const chunk=blockSize,side=chunk*unit
function verge(r:Brush,w:World,p:number,season:number,n:number){
  if(terrain(w.seed,p)!=='grass')return false
  const map=civilization(w.seed),counts=w.society.counts
  const streets=[1,-1,cols,-cols].filter(d=>{
    const lot=cityTile(map.layout,counts,p+d,w.built)
    return lot?.street&&lot.town>0&&counts[lot.town].people>=45
  })
  if(!streets.length)return false
  const x=X(p),y=Y(p)
  if(n<.24&&!streets.includes(-cols)){
    tree(r,x,y,seasons[season],n+.25)
  }else if(n<.62||streets.length>1){
    oval(r,x,y+3,11,5,'#537348')
    oval(r,x,y,10,5,'#75a74d')
    oval(r,x-2,y-3,7,3,'#aac55f')
    for(let j=0;j<4;j++)r(x-8+j*4,y-3+(j%2)*3,3,3,j%2?'#f7c365':'#fff2ca')
  }else if(n>.91){
    r(x-3,y+5,7,5,ink);r(x-1,y-20,3,26,ink)
    r(x-5,y-26,11,10,ink);r(x-3,y-24,7,6,'#ffda82');r(x-3,y-28,7,3,ink)
  }
  return true
}
function terrainBlock(view:TerrainView,bx:number,by:number){
  const {w,season,read,detours}=view
  const block=document.createElement('canvas')
  block.width=side;block.height=side
  const c=block.getContext('2d')!,r=brush(c)
  c.translate(-bx*side,-by*side)
  const x0=bx*chunk,y0=by*chunk
  const end=y0+chunk+Math.ceil(maxLevel*10/unit)+3
  for(let y=y0-1;y<end;y++)for(let x=x0;x<x0+chunk;x++){
    if(!inside(x,y)){
      wildFloor(r,read(x,y),read,terrainColors[season],season)
      continue
    }
    const p=tile(x,y)
    ground(r,p,view)
  }
  streams(c,read,x0,y0)
  for(let y=y0-1;y<end;y++)
    for(let x=x0-2;x<x0+chunk+2;x++){
      const cell=read(x,y),n=noise(w.seed+11,coordinate(x,y))
      const local=inside(x,y)
      const affected=local?eventRegion(tile(x,y)):inMarin(x,y)?eventRegion(marin):-1
      const damage=w.events?.habitat[affected]??0
      const tp=local?tile(x,y):-1
      const nearHome=local&&distance(tp,w.home)<=3
      if(damage&&cell.kind==='tree'&&n*100<damage&&cell.depth===0&&!nearHome&&!(local&&wet(terrain(w.seed,tp)))){
        if(local&&(civilization(w.seed).layout.land.has(tp)||detours.has(tp)||view.yards.has(tp)))continue
        const u=x*unit+12,v=local?Y(tp):y*unit+12
        oval(r,u,v,9,4,'#65453788')
        r(u-3,v-7,6,8,'#685649');r(u-2,v-7,4,2,'#b89a6b')
        if(damage<60)r(u+3,v-5,5,4,'#80aa48')
        continue
      }
      if(!local){
        if(margin(x,y)<32*noise(w.seed+22,coordinate(x,y))){
          const p=tile(Math.max(0,Math.min(cols-1,x)),Math.max(0,Math.min(rows-1,y)))
          wild(r,cell,p,terrainColors[season](p),n)
        }else wildTree(r,cell,n)
        continue
      }
      const land=locality(civilization(w.seed),w.society.counts,cell,w.built)
      if(land.lot||land.farm||detours.has(tile(x,y))||view.yards.has(tile(x,y)))continue
      const p=tile(x,y)
      const scar=view.scars.get(p)
      if(scar){
        drawScarObject(r,p,scar,w.time,terrainColors[season](p))
        continue
      }
      if(view.tectonics.has(p))continue
      const patch=w.society.civic?.basins?.[affected]
      if(patch&&!cell.depth&&n<.29)forestFloor(r,p,patch,n,season)
      if(land.density>.015&&verge(r,w,p,season,n))continue
      if(vegetation(r,cell,n))continue
      if((x===0||y===0||x===cols-1||y===rows-1)&&cell.kind==='rock'){
        const neighbor=read(x===0?1:x===cols-1?x-1:x,y===0?1:y===rows-1?y-1:y)
        if(neighbor.kind==='tree'||n<.08)wild(r,{...cell,kind:neighbor.kind},p,terrainColors[season](p),n)
        continue
      }
      const kind=cell.kind
      undergrowth(r,p,w.seed,kind,season)
      wild(r,cell,p,terrainColors[season](p),noise(w.seed+11,p))
    }
  return block
}
function forestFloor(r:Brush,p:number,b:Basin,n:number,season:number){
  const x=X(p),y=Y(p)
  if(b.snow>8&&b.temperature<3)oval(r,x,y,9,4,'#edf9fcaf')
  else if(b.soil>70&&n<.07)oval(r,x,y,8,3,'#71b6c795')
  else if(n<b.plants[3]/340)oval(r,x,y,8,4,'#618b3ca4')
  else if(season===2||n<b.litter/420){
    r(x-7,y+1,5,2,'#dc903d');r(x+3,y-5,2,4,'#ab603b')
  }
  if(n<b.plants[5]/620){
    r(x-3,y-5,3,6,'#f6deb0');r(x-6,y-6,9,3,'#a8472f');r(x-4,y-8,5,2,'#de7147')
  }else if(n<.04&&b.plants[1]>15){
    for(let i=1;i<9;i++){
      r(x-i,y-10+i,1,1,'#f8f8ffad')
      if(i%3===0){r(x-i,y-10,i,1,'#f8f8ff8a');r(x,y-10,1,i,'#f8f8ff8a')}
    }
  }else if(n>.2&&n-.2<b.plants[2]/550){
    for(let k=0;k<4;k++){r(x+k*2,y-k*2,2,4,'#3b6533');r(x+k*2-3,y-k*2,4,2,'#71a746')}
  }
}
function groundCache(ctx:Ctx,atlas:ReturnType<typeof atlasPainter>){
  const blocks=new Map<string,HTMLCanvasElement>()
  let detours=new Set<number>()
  let pavedRoads=new Set<number>()
  let modernRoads=new Set<number>()
  let yards=new Set<number>()
  const r=brush(ctx)
  let revision='',roadRevision='',read:Sample,animals:ReturnType<typeof wildlife>,climate:Climate|undefined,scars=new Map<number,TerrainScar>(),tectonics=new Map<number,TectonicMod>()
  return (w:World,cam:Camera,left:number,top:number,t:number)=>{
    const size=scaleFor(ctx.canvas,cam.zoom)
    if(cam.zoom<detailZoom){
      cam.sightings=[]
      ctx.save()
      ctx.resetTransform()
      ctx.fillStyle='#162f3a';ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height)
      ctx.restore()
      ctx.drawImage(atlas.terrain(w),atlasWest*unit,atlasNorth*unit,atlasWidth*unit,atlasHeight*unit)
      return
    }
    const scarKey=w.scars?.length?w.scars.reduce((acc,s)=>acc+s[1]+s[3]*10+(s[2]%997),w.scars.length*1000):0
    const tectKey=w.tectonics?.mods.length?w.tectonics.mods.reduce((acc,m)=>acc+(m[0]%997)+m[2]*7+m[4]*19,w.tectonics.mods.length*1000):0
    const extraKey=w.society.counts.reduce((acc,c)=>acc+(c.city?.extra?.length??0),0)
    const civKey=[w.civ?.facilities.length??0,w.civ?.zones.length??0,w.society.counts.map((_,i)=>townEraOf(w,i)).join(''),w.society.civic?.roads.length??0,w.society.civic?.settlements.reduce((n,s)=>n+s.homes,0)??0].join('-')
    const expKey=(w.customPlots?.length??0)*1000+(w.customBuilds?.length??0)+extraKey*17
    const roadKey=[w.seed,w.events?.revision,w.built.join(','),tectKey,expKey,civKey].join('/')
    const season=calendar(w).season,key=[w.seed,season,w.society.day,w.events?.revision,w.built.join(','),scarKey,tectKey,expKey,civKey].join('/')
    if(key!==revision||cam.climate!==climate){
      blocks.clear();revision=key;climate=cam.climate;scars=scarMap(w);tectonics=tectonicModMap(w)
      if(roadKey!==roadRevision){
        roadRevision=roadKey
        const overlay=buildRoadOverlay(w)
        detours=overlay.detours;pavedRoads=overlay.pavedRoads;modernRoads=overlay.modernRoads;yards=overlay.yards
      }
      read=natureCache(w.seed,climate).read
      animals=wildlife(w.seed,read)
    }
    const endX=Math.ceil((left+ctx.canvas.width/size)/side)
    const endY=Math.ceil((top+ctx.canvas.height/size)/side)
    for(let by=Math.floor(top/side);by<endY;by++)for(let bx=Math.floor(left/side);bx<endX;bx++){
      const id=bx+','+by
      const block=blocks.get(id)??terrainBlock({w,season,read,detours,pavedRoads,modernRoads,yards,scars,tectonics},bx,by)
      blocks.delete(id);blocks.set(id,block)
      if(blocks.size>28)blocks.delete(blocks.keys().next().value!)
      ctx.drawImage(block,bx*side,by*side)
    }
    const visible=(p:number,radius:number,height:number)=>X(p)+radius*unit>=left&&X(p)-radius*unit<=left+ctx.canvas.width/size&&
      Y(p)+48>=top&&Y(p)-height*unit-72<=top+ctx.canvas.height/size
    const herds=animals(r,w,[left,top,left+ctx.canvas.width/size,top+ctx.canvas.height/size+180],t)
    cam.sightings=herds.filter(g=>g.x*unit>=left&&g.x*unit<left+ctx.canvas.width/size&&
      g.y*unit-g.height*10>=top&&g.y*unit-g.height*10<top+ctx.canvas.height/size)
    caveLayer(r,visible,t)
  }
}
function stump(r:Brush,p:number,w:World,i:number){
  const age=w.time-w.lands[i].cut
  const x=X(p)+20,y=Y(p)-16
  if(age>=dayLength){tree(r,X(p-cols+1),Y(p-cols+1),palette(i,calendar(w).season),.5);return}
  r(x-6,y,13,8,wood);oval(r,x,y,7,4,'#ffd097')
  const h=5+age/dayLength*14
  r(x+9,y-h,3,h,'#3d753c');oval(r,x+9,y-h,6,3,'#8acf47')
}
function townSquare(r:Brush,plan:District,market:number,t:number,open:boolean,hasStand:boolean){
  const x=X(plan.square),y=Y(plan.square)-6
  if(plan.radius<2){
    if(plan.radius&&!hasStand)stall(r,X(market)-18,Y(market)-3,open?'#d66140':'#789598')
    return
  }
  for(const d of [-1,1]){
    const u=x+d*46
    r(u-9,y-39,18,7,ink);r(u-8,y-41,16,7,'#628943')
    for(let j=0;j<4;j++)r(u-7+j*4,y-43+j%2,3,4,j%2?'#ff8d63':'#fff3a6')
    r(u,y-61,3,22,wood);r(u-2,y-63,7,3,light)
    r(u-10,y+37,20,6,ink);r(u-10,y+35,20,5,'#b57045');r(u-10,y+34,20,2,light)
  }
  for(let j=0;j<23;j++){
    const a=x-46+j*4,b=y-60+Math.round(10*Math.sin(j/23*Math.PI))
    r(a,b,5,2,ink)
    if(j%2)r(a,b+2,4,6,['#b74341','#ffe693','#267b87'][j%3])
  }
  oval(r,x,y+6,22,13,'#796358');oval(r,x,y+2,22,13,'#fff0c9')
  oval(r,x,y+2,18,10,'#498d9e');oval(r,x,y+4,16,8,'#70cfd5')
  r(x-4,y-15,8,19,'#877c72');r(x-3,y-14,4,16,'#ece0bd')
  oval(r,x,y-13,11,6,'#a38c76');oval(r,x,y-16,12,5,'#fff2d5');oval(r,x,y-16,9,3,'#60b8c3')
  if(open)for(let d=-1;d<=1;d++){
    r(x+d*4-1,y-27+Math.abs(d)*4+Math.sin(t/350+d)*2,3,11,'#d7ffff')
    if(d)r(x+10*d,y-12,2,14,'#acecff')
  }
  for(const d of [-1,1]){
    if(d===1&&hasStand)continue
    const u=x+43*d,v=y+6
    const awning=open?d<0?'#29888b':'#db5740':'#799594'
    r(u-14,v-16,29,18,ink);r(u-12,v-14,25,16,wood)
    for(let j=0;j<5;j++){
      r(u-15+j*6,v-25,6,10,j%2?'#fff3c7':awning)
      r(u-14+j*6,v-15,4,3,j%2?'#ffe2ad':awning)
      if(open)r(u-12+j*5,v-8,4,6,j%2?light:d<0?'#89d0d6':'#94bf55')
    }
    r(u-15,v-3,31,3,'#e8a05d')
  }
}
function waterfront(r:Brush,p:number,people:number,t:number,era=0){
  const x=X(p),y=Y(p)+6,h=people>=70?118:62
  const modern=era>=3,future=era>=5
  const plank=(u:number,v:number,w:number)=>{
    r(u+2,v+5,w+2,8,'#173c4c66');r(u,v,w,7,ink)
    r(u+1,v,w-2,6,future?'#b9d4e6':modern?'#6e7b87':'#ab6241')
    r(u+1,v,w-2,2,future?'#68ebff':modern?'#a3b1bd':'#e6a667')
  }
  for(let j=0;j<h;j+=7)plank(x-18,y+j,36)
  if(people>=70)for(let j=h-22;j<h;j+=7)plank(x-62,y+j,124)
  for(const d of [-1,1])for(let j=1;j<h;j+=26){
    const u=x+16*d,v=y+j
    r(u-3,v-7,7,14,ink);r(u-2,v-5,5,8,modern?'#536270':wood);r(u-2,v-7,5,3,future?'#68ebff':'#ffdfa0')
  }
  if(people<70)return
  // Crane: wooden derrick (Era 0-2) -> red/yellow steel gantry crane (Era 3-4) -> cyan energy crane (Era 5-6)
  const craneCol=future?'#dbeeff':modern?'#d95836':'#a95e36'
  const boomCol=future?'#68ebff':modern?'#f0be4a':'#e29b49'
  r(x-12,y-35,9,61,ink);r(x-10,y-32,5,55,craneCol)
  for(let j=0;j<9;j++)r(x-8+j*3,y-9-j*3,4,5,ink)
  r(x-16,y-38,55,8,ink);r(x-14,y-36,51,3,boomCol)
  r(x+32,y-31,2,33,ink);r(x+24,y+1,18,15,ink);r(x+26,y+3,14,11,modern?'#2c749e':light)
  const boxes=[[-12,71],[0,75],[-7,62],[-43,h-10],[26,h-5]] as const
  for(const [bi,[a,b]] of boxes.entries()){
    r(x+a,y+b-10,13,13,ink)
    r(x+1+a,y+b-9,11,10,modern?['#2c749e','#c94a38','#3d8c66'][bi%3]:'#c78343')
    r(x+1+a,y+b-10,11,3,future?'#68ebff':light);r(x+4+a,y+b-10,2,11,'#835840')
  }
  for(const d of [-1,1]){
    const u=x+53*d,v=y+64+Math.sin(t/900+d)*2
    if(!sea(xOf(p)+2*d,yOf(p)+3))continue
    oval(r,u,v+8,29,8,'#12466966')
    r(u-28,v,56,9,ink);r(u-22,v+7,44,6,ink)
    if(modern){
      // Container freighter / futuristic ocean vessel
      r(u-25,v+2,50,6,future?'#dceefa':d>0?'#325d78':'#9c3d35');r(u-27,v,54,2,future?'#68ebff':'#e0e6eb')
      r(u-16,v-14,32,14,ink);r(u-14,v-12,28,12,future?'#eef8ff':'#e3ecf2')
      r(u-8,v-22,16,9,ink);r(u-6,v-20,12,6,future?'#68ebff':'#2f5d75')
      if(!future){r(u+8,v-26,6,14,ink);r(u+9,v-25,4,12,'#c94836')}
    }else{
      r(u-25,v+2,50,6,d>0?'#b64c38':'#3d7386');r(u-27,v,54,2,'#ffdd8f')
      r(u-4,v-55,3,56,ink);r(u-1,v-54,13,6,'#e56342')
      for(let j=0;j<10;j++){
        r(u,v-46+j*4,3+2*j,4,j<3?'#ffd598':'#fff4d9')
        r(u-8-j,v-32+j*3,3+j,3,'#e3c998')
      }
    }
  }
}
function settlement(r:Brush,w:World,i:number,t:number,ctx:Ctx){
  const map=civilization(w.seed),town=map.towns[i],count=w.society.counts[i]
  const plan=map.layout.districts[i]
  const d=daylight(calendar(w),yOf(town.p))
  if(count.city)buildings(r,plan,count.city,{ctx,era:townEraOf(w,i),night:d.night,t,region:w.society.civic?.regions[i],
    festival:!!(d.festival||localFestival(map,i,d.day)),hour:d.hour,dry:![1,3,5].includes(d.sky)})
  const stand=w.society.civic?.stall
  if(i)townSquare(r,plan,town.market,t,count.people>0&&count.event!=='洪水',stand?.town===i)
  if(stand?.town===i)produceStand(r,X(town.market),Y(town.market)-3,stand.units)
  if(!i)return
  if(plan.quay!==undefined)waterfront(r,plan.quay,count.people,t,townEraOf(w,i))
  if(count.event==='洪水')for(let j=0;j<6;j++)
    oval(r,X(plan.square)+j*15-54,Y(plan.square)+30+Math.sin(j+t/1300)*6,27,6,'#69bdccad')
  const aqi=w.civ?.towns[i]?.env?.aqi??0
  if(aqi>=55){
    const alpha=Math.min(0.26,(aqi-45)/200)
    ctx.save()
    ctx.fillStyle=`rgba(116,108,88,${alpha.toFixed(2)})`
    ctx.beginPath()
    ctx.arc(X(plan.square),Y(plan.square),190+plan.radius*42,0,Math.PI*2)
    ctx.fill()
    ctx.restore()
  }
}
function marketPosition(plan:District,index:number){
  const span=2*plan.radius+1
  const row=Math.floor(index/span)%span
  return plan.square+(plan.radius-row)*cols+plan.radius-index%span
}
function populationLayer(r:Brush,w:World,t:number,visible:(p:number)=>boolean,ctx:Ctx){
  const map=civilization(w.seed)
  const walkers:ReturnType<typeof localTravelers>=[]
  const colors=new Map<number,string>()
  const eras=new Map<number,number>()
  for(let i=0;i<map.towns.length;i++){
    const inView=visible(map.towns[i].p)||!!w.society.counts[i].city?.extra?.some(e=>visible(e.p))
    if(!inView&&!fieldDay(w.society,i)&&!w.society.civic?.lines.some(l=>l.foot&&l.from===i))continue
    if(inView)settlement(r,w,i,t,ctx)
    const locals=localTravelers(w,i).filter(a=>inView||visible(a.p))
    const e=townEraOf(w,i)
    for(const a of locals){colors.set(a.key,culture(map,i).tint);eras.set(a.key,e)}
    walkers.push(...locals)
  }
  for(const site of w.society.civic?.settlements??[]){
    if(!visible(site.p))continue
    for(const lot of outpostLots(site)){
      projectModel(r,lot.p,lot.kind,site.empty?0:t,!site.empty&&calendar(w).night)
      if(site.empty)overgrown(r,lot.p,Math.min(100,site.empty*20))
    }
    if(!site.empty&&!site.fallen&&!calendar(w).night&&(site.people??0)>0){
      const shown=Math.min(5,Math.max(1,Math.ceil((site.people??0)/5)))
      const tintCol=culture(map,site.town).tint
      for(let k=0;k<shown;k++){
        const phase=t/1600+k*1.7+site.p*0.03
        const vx=X(site.p)+Math.cos(phase)*28+(k%3-1)*10
        const vy=Y(site.p)+Math.sin(phase*0.8)*14+8
        r(vx-4,vy-12,8,7,tintCol);r(vx-4,vy-18,8,6,'#ffc594');r(vx-5,vy-19,10,3,'#583b3a')
      }
    }
  }
  for(const [id,kind] of [['pier','河畔凉亭'],['coop','鸡舍'],['barn','牛棚'],['beacon','山顶灯塔']] as const){
    if(!w.built.includes(id))continue
    const m=landmarkMod(w,id)
    if(!m||m.p===undefined||m.demolished||m.hp===0)continue
    if(!visible(m.p))continue
    projectModel(r,m.p,m.kind??kind,t,calendar(w).night)
  }
  for(const [, [id,kind]] of works.entries()){
    if(!w.built.includes(id))continue
    const m=landmarkMod(w,id)
    if(m?.demolished||m?.hp===0)continue
    const p=projectLocation(w,id)
    if(!visible(p))continue
    projectModel(r,p,m?.kind??kind,t,calendar(w).night)
  }
  for(let id=0;id<neighbors.length;id++){
    const a=resident(w,id)
    colors.set(a.key,culture(map,a.town).tint)
    eras.set(a.key,townEraOf(w,a.town))
    if(a.alive&&a.inside===undefined&&a.task!=='休息'&&a.task!=='在家'&&visible(a.p))walkers.push(a)
  }
  const aboard=new Set(w.society.civic?.lines.filter(l=>!l.foot&&l.depart<=w.time).flatMap(l=>l.riders.concat(l.guests??[])))
  const standing=new Map<number,number>()
  for(const {p,q,fraction,age,key,sick,role} of walkers){
    if(aboard.has(key))continue
    const index=p===q?standing.get(p)??0:0
    if(p===q)standing.set(p,index+1)
    const market=p===q?map.towns.findIndex(a=>a.market===p):-1
    const plot=market>0?marketPosition(map.layout.districts[market],index):p
    const x=X(plot)+(X(q)-X(p))*fraction,y=Y(plot)+(Y(q)-Y(p))*fraction
    if(sea(xOf(p),yOf(p)))boat(r,x,y)
    const u=x+(p===q?index:key)%3*6-6,v=y+Math.sin(t/630+key)*2
    const era=eras.get(key)??0
    if(age<18)villager((a,b,c,d,color)=>r(u+a*.78,v+b*.78,c*.78,d*.78,color),0,0,key,era)
    else{
      villager(r,u,v,key,era)
      if(!sick)uniform(r,u,v,role)
    }
    if(age>=65){r(u-9,v-24,18,6,'#d1cfc9');r(u+8,v-10,2,12,wood)}
    const sash=colors.get(key)
    if(sash)r(u-6,v-11,12,w.society.civic?.lives?.[key]?.winter?5:2,sash)
    if(sick){r(u-6,v-12,12,5,'#eef6f0');r(u-2,v-32,4,7,'#85bac6')}
  }
}
function boat(r:Brush,x:number,y:number){
  r(x-27,y+1,55,9,ink);r(x-25,y+2,51,6,wood);r(x-20,y+8,40,5,ink)
  r(x-21,y-36,3,40,wood);r(x-34,y-33,13,21,'#fff6df');r(x-27,y-35,6,5,'#d66e4d')
}
function villager(r:Brush,x:number,y:number,i:number,era=0){
  oval(r,x,y,9,4,'#36374255')
  // 7-era clothing evolution: primitive hide -> linen robes -> industrial coat -> modern jacket -> future/interstellar techwear.
  const body=era===0?['#9e734b','#856244','#a88356','#7a593d'][i%4]
    :era<=2?['#cc6650','#3c7791','#aa75a2','#47866a'][i%4]
    :era===3?['#566370','#7d5246','#3e5c6b','#695d4c'][i%4]
    :era===4?['#2f7db8','#d95b43','#389474','#7a5fa8'][i%4]
    :['#dceef8','#d2e4f0','#e4e8f7','#cbe8e8'][i%4]
  r(x-6,y-11,12,11,body)
  if(era>=5)r(x-6,y-7,12,2,era===6?'#ff80ec':'#68ebff')
  else if(era===3)r(x-6,y-3,12,2,'#363c42')
  r(x-7,y-22,14,12,'#ffbf86')
  r(x-9,y-24,18,6,era>=5?'#34495e':i%2?'#70413c':'#eea243')
  if(era>=5)r(x-5,y-17,10,2,'#68ebff') // subtle futuristic visor accent
  else{r(x-4,y-16,2,3,ink);r(x+3,y-16,2,3,ink)}
}
function landscape(r:Brush,w:World){
  fence(r,X(plots[0])-13,Y(plots[0])-17,8)
  fence(r,X(plots[8])-13,Y(plots[8])+14,8)
  farmyard(r,w)
  landmarks(r,w)
  const draw=r
  r=(x,y,a,b,c)=>draw(x+west*unit,y+north*unit,a,b,c)
  if(w.village>=4)for(const x of [6,13,18,25]){
    const a=x*24+14
    r(a,277,4,21,ink);r(a-3,271,10,12,ink);r(a-1,273,6,8,light)
  }
  if(w.village>=24)projectModel(draw,fromVillage(10*34+26),'钟楼',0,calendar(w).night)
  if(calendar(w).festival)for(let i=0;i<20;i++)r(323+i*10,121+Math.sin(i*.8)*4,7,8,i%2?light:'#ef6162')
}
function livestock(r:Brush,w:World,t:number){
  const draw=r
  r=(x,y,a,b,c)=>draw(x+west*unit,y+north*unit,a,b,c)
  if(w.built.includes('coop'))for(let i=0;i<3;i++){
    const x=400+i*13+Math.sin(t/1100+i)*5,y=280+Math.cos(t/900+i)*4
    r(x-5,y-2,10,7,'#fff8d4');r(x+2,y-6,5,7,'#fff8d4');r(x+2,y-8,3,3,'#d55440');r(x+6,y-3,3,2,light)
  }
  for(let j=0;j<Math.min(w.events?.ranch.chicks??0,5);j++){
    const x=395+j*9+Math.cos(t/600+j)*3,y=291+Math.sin(t/430+j)*2
    r(x,y,7,5,'#ffd758');r(x+3,y-3,4,4,'#ffe995');r(x+7,y-1,2,2,'#d66a32')
  }
  if(w.built.includes('barn')){
    const x=461+Math.sin(t/1400)*6
    r(x,270,21,14,'#fff8d4');r(x+3,270,9,8,ink);r(x-4,267,9,12,wood)
    r(x+1,282,4,5,ink);r(x+16,282,4,5,ink)
  }
  const herd=(w.animals?.livestock??[]).slice(0,30)
  for(const [i,a] of herd.entries()){
    const adult=isAdultLivestock(a,w.time),s=adult?1:.75
    const x=410+(i%5)*16+Math.cos(t/1150+i)*5,y=286+Math.floor(i/5)*13+Math.sin(t/920+i)*3
    if(a.kind==='sheep'){
      r(x,y,Math.round(14*s),Math.round(9*s),'#f8f4ea');r(x+2,y-2,Math.round(10*s),3,'#ffffff')
      r(x-3,y+1,5,5,'#57463e');r(x+1,y+Math.round(8*s),2,4,ink);r(x+Math.round(10*s),y+Math.round(8*s),2,4,ink)
    }else if(a.kind==='duck'||a.kind==='goose'){
      const g=a.kind==='goose'
      r(x,y,g?12:9,g?6:5,g?'#f8f8f5':'#d9f0e4');r(x+(g?9:6),y-(g?6:3),4,g?7:4,g?'#ffffff':'#2b7556')
      r(x+(g?12:10),y-(g?5:2),3,2,'#e89a38')
    }else if(a.kind==='pig'){
      r(x,y,Math.round(13*s),Math.round(8*s),'#f3b1b8');r(x+Math.round(11*s),y+2,4,4,'#e38b96')
      r(x+1,y+Math.round(7*s),2,3,'#9c636a');r(x+Math.round(9*s),y+Math.round(7*s),2,3,'#9c636a')
    }else if(a.kind==='goat'){
      r(x,y,Math.round(13*s),Math.round(8*s),'#e7dfd2');r(x+Math.round(10*s),y-4,5,6,'#e7dfd2')
      r(x+Math.round(11*s),y-7,3,3,'#6b5e55');r(x+1,y+Math.round(7*s),2,4,ink);r(x+Math.round(9*s),y+Math.round(7*s),2,4,ink)
    }else if(a.kind==='rabbit'){
      r(x,y+2,Math.round(8*s),Math.round(5*s),'#f7f3eb');r(x+5,y-3,2,5,'#f7f3eb');r(x+7,y-3,2,5,'#e9b7ba')
    }
  }
  if(w.village>=12)projectModel(draw,fromVillage(4*34+7),'谷物风车',t,calendar(w).night)
  for(let j=0;j<30;j++){
    const v=(j*97+Math.floor(t/100))%(23*unit),u=480+j*39%150
    if(terrain(w.seed,tile(west+Math.floor(u/unit),north+Math.floor(v/unit)))==='water')r(u,v,5+j%7,2,'#dbfff1a0')
  }
}
function tool(ctx:Ctx,w:World,x:number,y:number,t:number){
  const a=w.job.act,r=brush(ctx),s=Math.sin(t/210)
  if(a==='fish'){
    r(x+51,y+3*s,5,5,'#ef4c39')
    ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.beginPath()
    ctx.moveTo(x+9,y-16);ctx.lineTo(x+31,y-34+s*2);ctx.lineTo(x+53,y+3*s);ctx.stroke()
  }else if(['wood','build','mine','craft','farm'].includes(a)){
    ctx.save();ctx.translate(x+11,y-16);ctx.rotate(1+s*.85)
    r(-2,-20,4,24,wood);r(-7,-22,15,6,'#435661');r(-7,-22,15,2,'#f8eee0')
    ctx.restore()
    if(s>.6)r(x+26,y-7,5,4,'#fff2ad')
  }else if(a==='sleep'){
    ctx.fillStyle='#fff7dc';ctx.font='bold 13px monospace';ctx.fillText('z Z',x+12,y-32+s*3)
  }
}
function sky(ctx:Ctx,w:World,t:number){
  const m=ctx.getTransform(),l=-m.e/m.a,v=-m.f/m.d,sw=ctx.canvas.width/m.a,sh=ctx.canvas.height/m.d
  const {hour,sky,rise,set}=daylight(calendar(w),(v+sh/2)/unit),r=brush(ctx)
  const night=rise===set?1:set-rise>=24?0:Math.max(0,Math.min(1,Math.max(rise-hour,hour-set)+.5))
  if(Math.min(Math.abs(hour-rise),Math.abs(hour-set))<.75)r(l,v,sw,sh,'#ff902e23')
  if(night>0){
    const moon=oceanClock(w.time,0,0)
    r(l,v,sw,sh,'rgba(29,29,84,'+(night*(.55+.07*Math.cos(moon.phase*2*Math.PI)))+')')
    for(const p of [w.home,sites.visit,sites.cook,sites.trade]){
      const x=X(p),y=Y(p)-15,g=ctx.createRadialGradient(x,y,1,x,y,53)
      g.addColorStop(0,'rgba(255,196,80,'+night*.67+')');g.addColorStop(1,'#ffbf5a00')
      r(x-53,y-53,106,106,g)
    }
  }
  if(sky===4)r(l,v,sw,sh,'#d3e3ed77')
  if([1,2,5,6].includes(sky))r(l,v,sw,sh,sky>=5?'#34457844':'#3a588722')
  ctx.save();ctx.setTransform(1,0,0,1,0,0)
  if(sky===1||sky===3||sky===5)for(let i=0;i<125;i++){
    const snow=sky===3
    r((i*73+Math.sin(t/1200+i)*7)%ctx.canvas.width,(i*173+t/(snow?22:3))%ctx.canvas.height,2,snow?3:9,'#ffffffa6')
  }
  ctx.restore()
}
export interface Camera {inside?:RoomCamera;zoom:number;follow:boolean;x:number;y:number;climate?:Climate;sightings?:Encounter[]}
function incidentScene(r:Brush,kind:Kind,x:number,y:number,t:number){
  if(kind==='closure'||kind==='repair'){
    for(const dx of [-13,10]){r(x+dx,y-14,4,17,ink);r(x+dx-3,y,10,3,wood)}
    r(x-19,y-16,38,9,ink);r(x-18,y-15,36,7,'#fff3cf')
    for(let i=0;i<4;i++)for(let k=0;k<3;k++)r(x-18+i*9+k*2,y-15+k*2,5,3,'#d45231')
    r(x-4,y-24,8,8,ink);r(x-3,y-23,6,6,t%1200<600?'#ffa42f':'#ffea70')
  }else if(kind==='flood'||kind==='storm'||kind==='typhoon'){
    for(let j=0;j<15;j++){
      const u=x+Math.cos(j*41)*52,v=y+Math.sin(j*39)*29
      oval(r,u,v,24,8,'#508dbb8c')
      r(u+Math.sin(t/720+j)*7,v,14,2,'#c7eff6b8')
      if(kind!=='flood')r(u,v-70+(t/6+j*19)%64,2,9,'#b8e4f7c0')
    }
  }else if(kind==='fire'||kind==='slide'||kind==='drought'){
    for(let j=0;j<10;j++){
      const u=x+Math.sin(j*16)*40,v=y+Math.cos(j*2)*20
      if(kind==='slide'){stone(r,u,v,1+j%2);continue}
      oval(r,u,v,14,5,'#76513699')
      if(kind==='fire'){
        const size=8+Math.sin(t/120+j)*4
        r(u-4,v-size,9,size,'#d34c32');r(u-2,v-size+3,5,size-3,'#ffbe46')
        oval(r,u+Math.sin(t/500+j)*5,v-16-(t/45+j*4)%28,6,6,'#594f536b')
      }
    }
  }else if(kind==='birds'||kind==='sky'){
    const u=x+(t/28)%240-120,v=y-72
    if(kind==='sky')for(let j=0;j<14;j++)r(u-j*4,v-j*2,5,j?2:5,j?'#fbe9bb90':'#fffde1')
    else for(let j=-3;j<=3;j++){
      const h=v+j*9,k=u-Math.abs(j)*18,l=Math.sin(t/180+j)*3
      r(k-3,h,7,3,ink);r(k-6,h+l,4,2,ink);r(k+3,h+l,4,2,ink)
    }
  }else if(['feast','market','wedding','opening','reunion'].includes(kind)){
    for(const dx of [-37,36])r(x+dx,y-49,3,53,wood)
    for(let j=0;j<13;j++){
      const v=y-49+Math.sin(j*Math.PI/12)*7,u=x-36+j*6
      r(u,v,6,2,ink);r(u,v+2,5,5,j%2?'#dc5940':'#ffce57');r(u+1,v+7,3,3,light)
    }
  }else if(kind==='bloom'||kind==='regrowth'||kind==='pests'){
    for(let j=0;j<26;j++){
      const u=x+Math.sin(j*317)*43,v=y+Math.cos(j*13)*29
      r(u,v-3,2,5,'#477636');r(u-2,v-6,6,4,kind==='bloom'?j%2?'#f29ec4':'#ffe477':kind==='pests'?ink:'#94d46c')
    }
  }else if(kind==='migration'){
    const shift=(t/45)%140-70
    for(let j=-2;j<=2;j++){
      const u=x+shift+j*17,v=y+j*7+Math.sin(t/200+j)*2
      r(u-6,v-5,12,6,'#8d5b3a');r(u+4,v-9,4,5,'#8d5b3a');r(u-4,v+1,2,4,ink);r(u+3,v+1,2,4,ink)
    }
  }else if(kind==='rare_sighting'){
    for(let j=0;j<8;j++){
      const ang=t/900+j*Math.PI/4,u=x+Math.cos(ang)*22,v=y-10+Math.sin(ang)*11
      r(u,v,3,3,j%2?'#fff6b3':'#98f0d8')
    }
  }else if(kind==='boar_raid'){
    for(let j=-1;j<=1;j++){
      const u=x+j*18+Math.sin(t/240+j)*5,v=y+j*5
      r(u-6,v-4,12,7,'#5c3d32');r(u+5,v-2,4,4,'#d99b88');r(u-4,v+3,2,3,ink);r(u+3,v+3,2,3,ink)
    }
  }
}
function damageOverlay(r:Brush,x:number,y:number,hp:number,t:number){
  if(hp===0){
    oval(r,x,y,24,9,'#2e2420aa')
    for(const [dx,dy,w,h,c] of [[-14,-10,12,8,'#6a5f58'],[4,-8,11,7,'#554c47'],[-5,-14,9,6,'#7d7066'],[-10,-4,22,4,'#3e312b']] as const)
      r(x+dx,y+dy,w,h,c)
    const puff=(t/90)%18
    oval(r,x-2+Math.sin(t/300)*3,y-14-puff,5,4,'#5a525677')
    return
  }
  r(x-16,y-36,32,4,'#2b1f1c')
  r(x-15,y-35,Math.max(2,Math.round(30*hp/100)),2,hp>50?'#e6b34a':'#d9534f')
  r(x-8,y-14,3,8,'#2b1f1c99');r(x+5,y-18,2,7,'#2b1f1c99')
}
function expansionLayer(r:Brush,w:World,visible:(p:number)=>boolean,t:number){
  const duration=farmDuration(w,0),night=calendar(w).night
  for(const b of w.customPlots??[]){
    if(!visible(b.p))continue
    const a=X(b.p),v=Y(b.p)
    if(b.ruined){
      r(a-12,v-12,24,24,'#4d3a32');r(a-9,v-9,18,18,'#3a2c27')
      r(a-5,v-3,5,4,'#6d5a50');r(a+2,v+2,4,3,'#5a4a42')
      continue
    }
    r(a-12,v-12,24,24,'#a46842');r(a-10,v-10,20,20,b.planted&&b.watered>=2?'#744735':'#bf7a48')
    for(const d of [-7,0,7])r(a-8,v+d,16,2,'#6d423750')
    if(!b.planted)continue
    const growth=customPlotMature(w,b,duration)?1:Math.min(.86,(w.time-b.planted)/duration)
    cropArt(r,a,v,crops[b.kind],growth)
  }
  for(const b of w.customBuilds??[]){
    if(!visible(b.p))continue
    const x=X(b.p),y=Y(b.p)
    if(b.hp>0){
      projectModel(r,b.p,b.kind,t,night)
      if(b.level>1){
        const stars=Math.min(5,b.level-1)
        for(let i=0;i<stars;i++)r(x-stars*3+i*6,y-42,4,4,'#ffd866')
      }
      if(b.hp<100)damageOverlay(r,x,y,b.hp,t)
    }else damageOverlay(r,x,y,0,t)
  }
  if(w.landmarkMods){
    for(const [key,m] of Object.entries(w.landmarkMods)){
      if(m.demolished||!w.built.includes(key as World['built'][number]))continue
      const p=projectLocation(w,key)
      if(!visible(p))continue
      const x=X(p),y=Y(p)
      if(m.hp>0&&(m.level??1)>1){
        const stars=Math.min(5,(m.level??1)-1)
        for(let i=0;i<stars;i++)r(x-stars*3+i*6,y-42,4,4,'#ffd866')
      }
      if(m.hp<100)damageOverlay(r,x,y,m.hp,t)
    }
  }
}
function surface(ctx:Ctx,w:World,cam:Camera,t:number,ground:ReturnType<typeof groundCache>){
  const {from,to,fraction,walking}=location(w)
  const x=X(from)+(X(to)-X(from))*fraction,y=Y(from)+(Y(to)-Y(from))*fraction
  const {width:cw,height:ch}=ctx.canvas
  const air=flight(w)
  if(cam.follow){
    cam.x=air?(air.x+.5)/cols:x/width
    cam.y=air?(air.y+.5)/rows:y/height
  }
  const {scale,dx,dy}=projection(ctx.canvas,cam)
  const left=-dx/scale,top=-dy/scale
  ctx.setTransform(scale,0,0,scale,dx,dy)
  ground(w,cam,left,top,t)
  const r=brush(ctx)
  const reach=rules.planning.maxRadius*unit
  const visible=(p:number)=>Math.abs(X(p)-cam.x*width)<cw/scale/2+reach+80&&Math.abs(Y(p)-cam.y*height)<ch/scale/2+reach+200
  if(left<(west+36)*unit&&left+cw/scale>(west-24)*unit&&top<(north+30)*unit&&top+ch/scale>(north-5)*unit){
    landscape(r,w);livestock(r,w,t);stump(r,sites.wood,w,0)
  }
  for(const e of w.events?.active??[]){
    if(!e.phase||e.p!==marin&&!visible(e.p))continue
    const p=eventPoint(e.p)
    incidentScene(r,e.kind,(p.x+.5)*unit,e.p===marin?(p.y+.5)*unit:Y(e.p),t)
  }
  const network=civilization(w.seed)
  if(w.society.civic)infrastructure(r,w,network,visible)
  expansionLayer(r,w,visible,t)
  const cal=calendar(w)
  drawAbyssLayer(ctx,r,w,network,visible,t)
  drawCivLayer(ctx,r,w,network,visible,t,cal.night,cal.season)
  populationLayer(r,w,t,visible,ctx)
  if(w.society.civic)fleet(r,w,network,{t,night:cal.night,visible})
  for(const p of waterfalls(w.seed))if(visible(p)&&wet(terrain(w.seed,p)))cascade(r,X(p),Y(p)-10,t)
  const seat=w.society.civic?.lines.find(l=>l.id===w.job.ride&&w.time>=l.depart)
  if(seat)return {x,y:y-(seat.mode===3?39:7),walking:false,inTransit:true}
  if(walking&&!air&&!wet(terrain(w.seed,from))){
    const step=footPosition(w).i
    for(let j=Math.max(0,step-3);j<=step;j++){
      const p=w.job.route[j]
      if(p!==undefined)r(X(p)+(j%2?3:-3),Y(p)+6,4,3,'#49392f66')
    }
  }
  if(terrain(w.seed,from)==='ferry'||terrain(w.seed,to)==='ferry')boat(r,x,y)
  const mount=!air&&!seat&&terrain(w.seed,from)!=='ferry'&&terrain(w.seed,to)!=='ferry'?activeMount(w):undefined
  const personalVeh=!air&&!seat&&terrain(w.seed,from)!=='ferry'&&terrain(w.seed,to)!=='ferry'?journeyVehicle(w.job):undefined
  const buddies=!air&&!seat?companionPets(w):[]
  for(const [idx,petBuddy] of buddies.entries()){
    drawPetBuddy(r,petBuddy,x-18-idx*15+Math.sin(t/420+idx)*2,y+4+idx*3,t)
  }
  if(!air&&!seat)drawTamedMonsters(ctx,r,w,x,y,t)
  if(personalVeh&&walking){
    const bob=Math.sin(t/120)*1.4
    drawPetPersonalVehicle(r,personalVeh.id,x,y+bob,xOf(from)>xOf(to),t)
    return {x,y:y-7+bob,walking:false,inTransit:true}
  }
  if(mount&&walking){
    const bob=Math.sin(t/120)*1.5
    drawMount(r,mount,x,y+bob)
    return {x,y:y-8+bob,walking:false,inTransit:true}
  }
  if(!walking&&!air&&(w.job.act==='sleep'&&from!==w.home||w.job.thought.includes('扎营')||footPosition(w).rest==='扎营过夜')){
    for(let j=0;j<17;j++){
      r(x-45+j,y-2*j,49-2*j,3,'#654639')
      r(x-43+j,y-2*j,45-2*j,2,'#edb64d')
    }
    r(x-32,y-14,14,15,ink);r(x+18,y-4,7,7,'#ffe08a')
    return {x,y,walking:false,inTransit:false,camping:true}
  }
  if(air){
    const u=(air.x+.5)*unit,v=(air.y+.5)*unit-18
    balloon(r,u,v)
    return {x:u,y:v,walking:false,inTransit:true,camping:false}
  }
  return {x,y,walking,inTransit:false,camping:false}
}
export function painter(canvas:HTMLCanvasElement,atlas=atlasPainter()){
  const ctx=canvas.getContext('2d')!,ground=groundCache(ctx,atlas)
  const images=new Map<string,HTMLImageElement>()
  return (world:World,camera:Camera,still:boolean,frozen=false,confirmed=false)=>{
    const now=Date.now(),w={...world,time:frozen||confirmed?world.time:playbackTime(world,now)}
    const cw=canvas.clientWidth,ch=canvas.clientHeight
    if(!cw||!ch)return
    if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch}
    ctx.imageSmoothingEnabled=false
    const t=still||frozen||world.clock?.paused?0:now,inside=camera.follow||camera.inside?roomView(w,camera.follow?undefined:camera.inside):undefined
    const pos=inside?paintRoom(ctx,w,t,inside):surface(ctx,w,camera,t,ground)
    if(!inside&&pos&&camera.zoom<detailZoom){
      const scale=scaleFor(canvas,camera.zoom)
      ctx.beginPath();ctx.arc(pos.x,pos.y,5/scale,0,Math.PI*2)
      ctx.fillStyle='#f0523e';ctx.fill();ctx.strokeStyle='#fffce5';ctx.lineWidth=2/scale;ctx.stroke()
      return
    }
    if(!pos||!inside&&roomView(w))return
    const {x,y,walking}=pos
    const inTransit='inTransit' in pos&&pos.inTransit
    const camping='camping' in pos&&pos.camping
    const {from,to}=location(w)
    const r=brush(ctx)
    const left=xOf(from)>xOf(to)
    const frame=inside?.frame??(camping?'sleep':inTransit?(left?'look-left':'look-right'):sprite(w,walking,left,t))
    if(!images.has(frame)){
      const img=new Image()
      img.src=companionArtwork(frame).src;images.set(frame,img)
    }
    const img=images.get(frame)!
    if(w.job.ride&&w.society.civic?.lines.some(l=>l.id===w.job.ride&&w.time>=l.depart)){
      if(img.naturalWidth)ctx.drawImage(img,x-9,y-15,18,18)
      return
    }
    if(!inTransit)oval(r,x,y+3,15,5,'#30382f60')
    if(img.naturalWidth){
      ctx.imageSmoothingEnabled=true
      ctx.drawImage(img,x-24,y-41,48,48)
      ctx.imageSmoothingEnabled=false
    }
    if(!walking&&!inside&&!inTransit&&!camping)tool(ctx,w,x,y,t)
    if(!inside&&!camping&&w.civ&&w.civ.pet.gearEra>0&&w.job.act!=='farm'&&w.job.act!=='sleep')
      drawPetPersonalGear(r,w.civ.pet.gearEra,x,y,left)
    if(!inside)sky(ctx,w,t)
    const dy=Math.round(Math.sin(t/350)*2)
    for(let j=0;j<4;j++)r(x-6+j*2,y-51+j*2+dy,12-j*4,2,'#fff9d5')
  }
}
function drawPetBuddy(r:Brush,pet:TamedAnimal,bx:number,by:number,t:number){
  const palette:Partial<Record<TamedAnimal['kind'],string>>={
    fox:'#d96c38',arctic_fox:'#f4f6f8',fennec:'#e4bc82',cat:'#e8a852',dog:'#d28f44',
    hare:'#f6f4ef',squirrel:'#b0683a',red_panda:'#c94c2c',panda:'#f7f6ee',otter:'#6f4e37',
    hedgehog:'#785c49',duck:'#4a8b68',owl:'#f3f5f8',parrot:'#e0473a',seal:'#7c8f9c',turtle:'#4f8c4f'
  }
  const body=palette[pet.kind]??'#d96c38'
  const fly=pet.kind==='owl'||pet.kind==='parrot'?Math.sin(t/180)*3-8:0
  oval(r,bx,by+4,6,3,'#3c2b2244')
  r(bx-5,by-3+fly,10,6,body);r(bx+3,by-6+fly,5,5,body)
  if(pet.kind==='panda'){r(bx-5,by-3,3,6,ink);r(bx+2,by-3,3,6,ink);r(bx+4,by-8,2,2,ink)}
  else if(pet.kind==='parrot'){r(bx-6,by-2+fly,5,4,'#2d82d1');r(bx+8,by-5+fly,3,2,'#f6c445')}
  else if(pet.kind==='turtle'){r(bx-5,by-4,10,5,'#35693c');r(bx-3,by-3,6,3,'#78b352')}
  else if(pet.kind==='hedgehog'){for(let j=-4;j<=3;j+=2)r(bx+j,by-5,1,3,ink)}
  else if(pet.kind==='fox'||pet.kind==='red_panda'||pet.kind==='squirrel'){
    r(bx-9,by-4,5,4,pet.kind==='red_panda'?'#3b2824':'#fff3df');r(bx+5,by-8,2,3,body)
  }else if(pet.kind!=='seal'&&pet.kind!=='duck'&&pet.kind!=='owl'){
    r(bx+5,by-8-(pet.kind==='hare'||pet.kind==='fennec'?2:0),2,pet.kind==='hare'||pet.kind==='fennec'?5:3,body)
  }
}
function drawMount(r:Brush,mount:TamedAnimal,x:number,y:number){
  const coats:Partial<Record<TamedAnimal['kind'],string>>={
    horse:'#9c5634',deer:'#a86d42',reindeer:'#bfa993',camel:'#d6a76c',
    goat:'#d8d5cc',alpaca:'#f5eee0',yak:'#423532'
  }
  const coat=coats[mount.kind]??'#a86d42'
  oval(r,x,y+8,14,5,'#3c2b2244')
  r(x-11,y-4,22,10,coat);r(x+8,y-12,7,10,coat)
  if(mount.kind==='horse'){r(x+6,y-12,3,7,'#3d251d');r(x-15,y-3,4,8,'#3d251d')}
  else if(mount.kind==='camel'){r(x-8,y-8,6,5,coat);r(x-1,y-8,6,5,coat)}
  else if(mount.kind==='alpaca'){r(x+7,y-16,6,8,coat);r(x+8,y-19,2,3,coat);r(x+11,y-19,2,3,coat)}
  else if(mount.kind==='yak'){r(x-12,y-5,24,11,coat);r(x+7,y-15,3,3,'#efe6cf');r(x+13,y-15,3,3,'#efe6cf')}
  else if(mount.kind==='deer'||mount.kind==='reindeer'){
    const horn=mount.kind==='reindeer'?'#e7dcc8':'#6b452c'
    r(x+10,y-17,2,6,horn);r(x+13,y-16,4,2,horn)
  }else{r(x+9,y-14,5,2,'#5d554f');r(x+13,y-13,2,3,'#5d554f')}
  r(x-9,y+5,3,6,ink);r(x+7,y+5,3,6,ink)
}
function sprite(w:World,walking:boolean,left:boolean,t:number){
  const frame=Math.floor(t/150)
  if(walking)return 'walk-'+(left?'left':'right')+'-'+frame%4
  switch(w.job.act){
    case 'sleep':return 'sleep'
    case 'rest':return 'rest'
    case 'cook':return frame%5?'eat-hold':'eat-bite'
    case 'visit':case 'trade':return 'wave-'+frame%6
    case 'fish':return 'look-right'
    case 'explore':case 'forage':return frame%9<5?'look-right':'look-left'
    default:return frame%5<3?'working':'think'
  }
}
