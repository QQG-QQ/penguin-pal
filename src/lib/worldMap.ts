import {climate,field,noise,rules,smooth,unitInterval} from './worldClimate'
export {noise}
export const cols=512, rows=384, west=239, north=180
export const tile=(x:number,y:number)=>y*cols+x
export const xOf=(p:number)=>p%cols, yOf=(p:number)=>Math.floor(p/cols)
const local=(x:number,y:number)=>tile(west+x,north+y)
export const fromVillage=(p:number)=>local(p%34,Math.floor(p/34))
export const sites={
  farm:local(10,12),fish:local(19,16),mine:local(28,6),wood:local(5,8),
  forage:local(5,16),cook:local(13,16),feed:local(16,11),craft:local(8,8),
  explore:local(30,18),visit:local(17,6),trade:local(26,12),rest:local(12,7),
  decorate:local(13,8),bridge:local(20,12),beacon:local(29,10)
}
export const plots=Array.from({length:12},(_,i)=>local(8+i%4,11+Math.floor(i/4)))
export const fields=[...plots,...Array.from({length:192},(_,i)=>local(-21+i%16,15+Math.floor(i/16)))]
export const cottages=[local(11,7),local(7,18),local(27,17)]
const clearings=new Set([...Object.values(sites),...cottages,...plots])
function district(name:string,x:number,y:number,tint:string,special:string){
  return {name,x,y,center:tile(x,y),tint,special}
}
export const regions=[
  district('溪谷家园',252,192,'#99ca65','四季菜园'),
  district('榆灯镇',182,118,'#e6b673','钟楼市集'),
  district('远杉林',84,72,'#438861','红杉树脂'),
  district('雾菇谷',72,168,'#8571ac','月光菇'),
  district('芦花泽',120,254,'#60ad9a','青莲蓬'),
  district('赤铜岭',326,76,'#a27a68','铜辉石'),
  district('霜冠雪山',214,40,'#a6d9e9','冰川水晶'),
  district('流金沙丘',436,84,'#e5aa55','琥珀砂'),
  district('星门遗迹',414,170,'#ab9682','古星盘'),
  district('风车原',366,248,'#d6ca62','金麦穗'),
  district('潮汐湾',244,282,'#f2d297','珍珠贝'),
  district('珊瑚岛',244,348,'#65bd89','珊瑚枝')
]
export const island=11, port=10
// Preserve surveyed cave entrances as geographical landmarks across saved worlds.
const caves:[number,number,string][]=[
  [-44,-11,'苔石窟'],
  [-25,-24,'古钟矿井'],
  [7,-29,'鹿角岩洞'],
  [-17,29,'夜光石窟'],
  [-12,-32,'苇影石窟'],
  [-27,-25,'熔岩矿场'],
  [30,-10,'蓝晶冰窟'],
  [-18,-29,'琥珀沙窟'],
  [-4,29,'化石坑'],
  [34,-24,'斑岩洞'],
  [-13,12,'潮汐洞'],
  [-28,12,'碧礁洞窟']
]
export const sights=caves.map(([dx,dy,name],area)=>[{
  area,name,kind:'mine' as const,p:regions[area].center+tile(dx,dy)
}])
export type Sight=typeof sights[number][number]
export const sightAt=new Map(sights.flat().map(s=>[s.p,s]))

export const stops={visit:[-4,0],trade:[4,0],mine:[0,-7],wood:[-8,-4],forage:[-7,5],explore:[6,-5],fish:[7,6],rest:[0,0],cook:[-3,4],craft:[3,-3],feed:[-5,2]} as const
const localStops:Partial<Record<keyof typeof stops,readonly [number,number]>>[]=[
  {},{visit:[-6,2],trade:[2,1],fish:[8,-3]},
  {wood:[-6,3],visit:[-3,-1],explore:[4,-6]}, {forage:[0,-3],visit:[-5,1],fish:[6,-4]},
  {fish:[5,6],visit:[-3,1]}, {mine:[-1,-6],craft:[4,1],fish:[7,-4]},
  {mine:[-6,-5],explore:[4,-5],fish:[6,5]}, {trade:[3,-2],fish:[7,2]},
  {explore:[-4,-6],mine:[-7,2],fish:[8,-5]}, {feed:[-4,3],visit:[-6,0],trade:[3,-2]},
  {fish:[5,8],trade:[3,-2]}, {fish:[8,-2],explore:[-3,-6],forage:[-5,3]}
]
export function stopAt(region:number,key:keyof typeof stops){
  const {x,y}=regions[region],d=localStops[region][key]??stops[key]
  return tile(x+d[0]*2,y+d[1]*2)
}
export const districtLots=[[-9,-6],[1,9],[11,7]] as const
export function lotAt(region:number,slot:number){
  const [dx,dy]=districtLots[slot]
  return regions[region].center+tile(dx,dy)
}
const count=cols*rows
const areas=new Uint8Array(count).fill(255)
export function regionOf(p:number){
  if(areas[p]!==255)return areas[p]??0
  const x=xOf(p),y=yOf(p)
  if(x>=west-24&&x<=west+33&&y>=north&&y<=north+28)return areas[p]=0
  if(y>=316)return areas[p]=island
  const u=x+3*Math.sin(y*.17)+2*Math.cos(y*.053),v=y+3*Math.sin(x*.15)
  let best=Infinity,k=0
  for(let i=0;i<island;i++){
    const z=regions[i],d=(u-z.x)**2+(v-z.y)**2
    if(d<best){best=d;k=i}
  }
  return areas[p]=k
}

// Administrative borders stay exact. Soil, vegetation and slopes use the surrounding landscape.
const belts=new Uint16Array(count),biomes=new Uint8Array(count)
const samples:number[][]=[]
function transitionBands(){
  const stride=cols+1,integral=new Int32Array(stride*(rows+1))
  const weights=regions.map(()=>new Uint8Array(count))
  for(let i=0;i<regions.length;i++){
    for(let y=0;y<rows;y++){
      let sum=0
      for(let x=0;x<cols;x++){
        const k=y*stride+x+1
        if(regionOf(tile(x,y))===i)sum++
        integral[k+stride]=integral[k]+sum
      }
    }
    for(let p=0;p<count;p++){
      const x=xOf(p),y=yOf(p)
      let total=0
      for(const radius of [9,20]){
        const l=Math.max(0,x-radius),r=Math.min(cols,x+radius+1)
        const a=Math.max(0,y-radius)*stride,b=Math.min(rows,y+radius+1)*stride
        total+=(integral[b+r]-integral[b+l]-integral[a+r]+integral[a+l])*stride/((r-l)*(b-a))
      }
      weights[i][p]=Math.round(total*16)
    }
  }
  const lookup=new Map<string,number>()
  for(let p=0;p<count;p++){
    const mix:number[]=[]
    let sum=0
    for(let i=0;i<weights.length;i++){
      const w=weights[i][p]
      if(w){mix.push(i,w);sum+=w}
    }
    const key=mix.join(',')
    if(!lookup.has(key)){
      for(let j=1;j<mix.length;j+=2)mix[j]/=sum
      lookup.set(key,samples.length)
      samples.push(mix)
    }
    belts[p]=lookup.get(key)!
    const x=xOf(p),y=yOf(p)
    let draw=.5+.18*Math.sin(x*.57+y*.29)+.11*Math.cos(y*.71-x*.19)+.42*(noise(956,p)-.5)
    const values=samples[belts[p]]
    for(let j=0;j<values.length;j+=2)if((draw-=values[j+1])<=0){
      biomes[p]=values[j];break
    }
  }
}
export function belt(p:number){
  if(!samples.length)transitionBands()
  return belts[p]
}
export function mixture(p:number){return samples[belt(p)]}
export function blendColor(p:number,colors:readonly string[]){
  const mix=mixture(p)
  if(mix.length===2)return colors[mix[0]]
  let r=0,g=0,b=0
  for(let i=0;i<mix.length;i+=2){
    const c=parseInt(colors[mix[i]].slice(1),16),w=mix[i+1]
    r+=w*(c>>16);g+=w*((c>>8)&255);b+=w*(c&255)
  }
  return '#'+((Math.round(r)<<16)|(Math.round(g)<<8)|Math.round(b)).toString(16).padStart(6,'0')
}
function reefDistance(x:number,y:number){
  const radius=Math.hypot((x-244)/57,(y-348)/27)
  if(radius>1.8)return 25
  return (radius-1)*25+6*(field(618,x,y,16)-.5)+2*Math.sin(x*.21+y*.17)
}
export function seaDepth(x:number,y:number){
  const reef=reefDistance(x,y)
  return Math.max(0,Math.min(1,Math.min(y-tidal(x),reef)/15))
}
export function biome(p:number){
  if(!samples.length)transitionBands()
  return biomes[p]
}

// Keep the entrances of the original 34 × 23 save. Outside it only natural features are reserved.
const gates=new Set([local(0,12),local(33,12),local(13,0),local(11,22)])
const landmarks=new Set([...sightAt.keys(),...regions.map(r=>r.center)])
for(const [i] of regions.entries())if(i){
  for(const k of Object.keys(stops) as (keyof typeof stops)[])landmarks.add(stopAt(i,k))
  for(let j=0;j<3;j++)landmarks.add(lotAt(i,j))
}
function village(x:number,y:number,p:number,seed:number){
  const bank=y<5?23:y<10?22:y<15?21:y<19?20:19
  if(x>=bank&&x<=bank+(y>=15&&y<=18?4:2))return y===12?'ford':'water'
  if(y===0||x===0||x===33||y===22)return gates.has(p)?'trail':'tree'
  if(y<=4&&x>24)return 'rock'
  if(cottages.some(c=>y===yOf(c)-north-1&&Math.abs(x+west-xOf(c))<2)||
    y===5&&(Math.abs(x-17)<2||Math.abs(x-28)<2)||y===11&&x===26)return 'wall'
  if(y===12||x===13&&y>=7&&y<=16||y===8&&x>=5&&x<=17||x===27&&y>5&&y<=17||
    y===16&&x>=5&&x<20||x===17&&y>=6&&y<=12)return 'trail'
  if(clearings.has(p))return 'grass'
  if(x<4||y<3||y>19||x>30||x<7&&y>=4&&y<8){
    if(noise(seed,y*34+x)<.67&&!gates.has(p))return 'tree'
  }
  return 'grass'
}
export const sea=(x:number,y:number)=>y>=tidal(x)&&reefDistance(x,y)>0
const riverAt=(x:number,y:number)=>Math.abs(x-266-Math.round(Math.sin((y-192)*.055)*9+Math.max(0,y-264)*1.2))<=2
const villageFloor=(x:number,y:number)=>x>=west-23&&x<=west+34&&y>=north-1&&y<=north+28
export const maxLevel=18
const heights=new Uint8Array(count),surface=new Float32Array(count)
let mapped=false
// Larger landforms cut across the noise field. Slopes are measured in tiles.
export function dune(x:number,y:number){
  return y*.34+x*.116+2*Math.sin(x*.081+y*.032)+.48*Math.cos(x*.21+y*.065)
}
export function glacier(x:number,y:number){
  return Math.abs(x-221-7*Math.sin(y*.074)-.21*y)
}
function marsh(x:number,y:number){
  const creek=x+5*Math.sin(y*.18)+8*Math.sin(.085*y+x*.06)
  return Math.sin(.12*creek)+.65*Math.sin(y*.20-.08*x)+.38*Math.sin(.32*creek)
}
// Keep the landing above the tide. Eroded inlets alternate with narrow headlands.
function shoreline(x:number){
  const warp=x+16*field(107,x,0,33)
  const headland=26*(field(924,warp,0,51)-.5)+9*(field(72,x,0,15)-.5)
  const mouth=16*Math.exp(-(((x-307)/13)**2))+12*Math.exp(-(((x-131)/15)**2))
  const tide=301+headland-mouth+2*Math.sin(warp*.45)+Math.sin(x*.79)
  const dock=303-Math.max(0,Math.abs(x-244)-15)*.85
  return Math.round(Math.min(313,Math.max(tide,dock)))
}
const coastline=Int16Array.from({length:cols},(_,x)=>shoreline(x))
export const tidal=(x:number)=>coastline[x]??shoreline(x)
// Broad divides, branching spurs and valleys share a continuous surface across districts.
function folds(x:number,y:number){
  const u=x+29*field(104,x,y,42),v=y+22*field(231,x,y,49)
  const ridge=1-Math.abs(2*field(79,u,v*1.65,50)-1)
  const spur=1-Math.abs(2*field(131,u,v*1.3,19)-1)
  return ridge*ridge*(.55+.45*spur)+.14*field(31,u,v,8)
}
function relief(i:number,x:number,y:number,spine:number){
  const a=1.3*Math.sin(.051*x+.027*y)+Math.sin(.115*y)+.8*Math.cos(.093*x-.061*y)
  const b=1.4*Math.sin(.026*x-.071*y)+Math.cos(.075*x+.1*y)
  switch(i){
    case 0:return 1.4+a*.6+spine*2
    case 1:return 2+a*.75+spine*3+Math.max(0,(115-y)/13)
    case 2:return 2+(a+b)*.55+spine*6+Math.max(0,(90-y)/16)
    case 3:return 1.2+Math.abs(a)*.8+spine*4
    case 4:return Math.max(0,marsh(x,y)*.48)
    case 5:{
      const gorge=Math.abs(x-341+9*Math.sin(y*.098)+Math.sin(y*.24)*2)
      return (3+spine*8+a)*Math.min(1,gorge/11)
    }
    case 6:return Math.max(0,(108-y)/13)+Math.min(1,glacier(x,y)/15)*(2+spine*10+a)
    case 7:return 1+2.6*Math.pow(.5+.5*Math.sin(dune(x,y)),2)+Math.max(0,b*.65)
    case 8:return 2+spine*7+.7*(a+b)
    case 9:return 2.2+1.3*Math.sin(.074*x+.014*y)+Math.sin(.113*y-.025*x)+spine
    case 10:return Math.min(6,Math.max(0,(tidal(x)-y-5)*.28))*(.4+.55*spine)
    default:return Math.max(0,5+spine*3-Math.hypot((x-252)*.62,y-345)*.52)
  }
}
function plateau(x:number,y:number){
  const i=regionOf(tile(x,y))
  if(villageFloor(x,y)||sea(x,y)||riverAt(x,y))return 0
  const blend=mixture(tile(x,y)),spine=folds(x,y)
  let h=0
  for(let j=0;j<blend.length;j+=2)h+=blend[j+1]*relief(blend[j],x,y,spine)
  const shore=i===island?Math.max(0,-reefDistance(x,y)*.7):(tidal(x)-y)*.5
  const edge=Math.min(x,y,cols-1-x,rows-1-y)
  const taper=edge<30?smooth(unitInterval(edge/(14+16*field(51,x,y,29)))):1
  return Math.max(0,Math.min(maxLevel,h*taper,shore))
}
function watercourse(x:number,y:number,i:number){
  if(i===4)return marsh(x,y)<-.1
  if(i===6)return y>31&&glacier(x,y)<1.6
  if(i===2)return Math.abs(x-55-10*Math.sin(.083*y)-.12*y)<1.8
  if(i===5)return Math.abs(x-341+9*Math.sin(y*.098)+Math.sin(y*.24)*2)<1.18
  if(i===10)return y>=tidal(x)-3&&Math.sin(x*.41)+Math.sin(y*.28)>1.25
  return i===11&&((x-263)/12)**2+((y-357)/6)**2<.95+.22*Math.sin(x*.5)
}
function channelAt(p:number,x:number,y:number){
  if(clearings.has(p)||villageFloor(x,y))return false
  const mix=mixture(p)
  for(let j=0;j<mix.length;j+=2){
    if(mix[j+1]<.17)continue
    const area=mix[j]
    if(!watercourse(x,y,area))continue
    if(area!==4||marsh(x,y)<-1.6*(1-mix[j+1]))return true
  }
  return false
}
function buildRelief(){
  for(let p=0;p<count;p++){
    const x=xOf(p),y=yOf(p),area=regionOf(p)
    const channel=channelAt(p,x,y)
    surface[p]=channel?(area===6?Math.max(0,(88-y)/12):0):plateau(x,y)
  }
  // Keep the fractional slope for painting and quantize only the drainage and walk grid.
  for(let p=cols+1;p<count;p++)
    surface[p]=Math.min(surface[p],surface[p-cols]+1,surface[p-1]+1)
  for(let p=count-cols-2;p>=0;p--)
    surface[p]=Math.min(surface[p],surface[p+cols]+1,surface[p+1]+1)
  for(let p=0;p<count;p++)heights[p]=Math.round(surface[p])
  mapped=true
}
export function elevation(p:number){
  if(!mapped)buildRelief()
  return heights[p]??0
}
export function lift(p:number){
  if(!mapped)buildRelief()
  return Math.round((surface[p]??0)*10)
}
// Water collects in lower neighbours, traversing flat valleys towards the coast.
// Runoff is accumulated from the highest level down before any land use is evaluated.
function catchment(seed:number){
  const head=new Float32Array(count)
  const flow=new Float32Array(count),levels:number[][]=Array.from({length:maxLevel+1},()=>[])
  const climateCells=new Float32Array(count*4)
  const {windX,windY}=rules.climate
  for(let p=0;p<count;p++){
    const x=xOf(p),y=yOf(p),h=elevation(p)
    const wx=Math.max(0,Math.min(cols-1,x-Math.round(windX*11)))
    const wy=Math.max(0,Math.min(rows-1,y-Math.round(windY*11)))
    const c=climate(seed,x,y,h,elevation(tile(wx,wy)))
    const j=p*4
    climateCells[j]=c.temperature;climateCells[j+1]=c.precipitation
    climateCells[j+2]=c.groundwater;climateCells[j+3]=c.moisture
    if(!x||x===cols-1||!y||y===rows-1||sea(x,y))continue
    head[p]=field(seed+85,x,y,18)+.26*field(seed+58,x,y,7)
    flow[p]=c.precipitation*(.38+.62*c.groundwater)
    levels[h].push(p)
  }
  const lakes=new Uint8Array(count)
  for(let h=maxLevel;h>=0;h--)for(const p of levels[h]){
    let drain=p,best=h+1.05
    for(const q of [p+cols,p+cols-1,p+cols+1,p+1,p-1,p-cols,p-cols-1,p-cols+1]){
      if(heights[q]>h||heights[q]===h&&q<=p)continue
      const value=heights[q]+head[q]*.6+(q===p+1?.22:0)
      if(value<best){best=value;drain=q}
    }
    if(drain!==p)flow[drain]+=flow[p]
    else if(flow[p]>rules.climate.lake&&h<6){
      let r=Math.min(6,Math.floor(Math.sqrt(flow[p]/18)))
      for(const site of landmarks){
        if(distance(site,p)<=r*2)r=Math.min(r,Math.floor(Math.hypot(xOf(p)-xOf(site),yOf(p)-yOf(site)))-1)
      }
      for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){
        const q=p+tile(x,y)
        if(x*x+y*y<=r*r&&heights[q]===h&&distance(p,q)<=r*2)lakes[q]=1
      }
    }
  }
  const falls=new Set<number>()
  for(let p=cols*3;p<count-cols;p++){
    if(flow[p]<=rules.climate.stream||heights[p-cols*3]-heights[p]<2||flow[p-cols]<=rules.climate.stream)continue
    if([p-cols,p-2*cols,p-1,p-2].every(q=>!falls.has(q))&&!landmarks.has(p)&&!villageFloor(xOf(p),yOf(p)))
      falls.add(p)
  }
  return {seed,climateCells,lakes,flow,falls}
}
let watershed:ReturnType<typeof catchment>|undefined
function drainage(seed:number){
  if(watershed?.seed!==seed)watershed=catchment(seed)
  return watershed
}
export const waterfalls=(seed:number)=>drainage(seed).falls
export function basin(seed:number,p:number){
  const {climateCells:a,lakes,flow}=drainage(seed),j=p*4
  const runoff=flow[p],lake=!!lakes[p],stream=runoff>rules.climate.stream
  const groundwater=Math.min(1,a[j+2]+Math.min(.28,runoff*.018))
  const moisture=Math.min(1,a[j+3]+(lake||stream?.29:groundwater*.08))
  return {temperature:a[j],precipitation:a[j+1],groundwater,moisture,lake,stream,runoff}
}
function classify(seed:number,p:number){
  const x=xOf(p),y=yOf(p)
  if(x>=west&&x<west+34&&y>=north&&y<north+23)return village(x-west,y-north,p,seed)
  if(!x||!y||x===cols-1||y===rows-1)return sea(x,y)?'water':'rock'
  if(sea(x,y))return x===regions[port].x&&y<regions[island].y?'ferry':'water'
  if(villageFloor(x,y))return 'grass'
  const river=riverAt(x,y)
  const {moisture,temperature,lake,stream}=basin(seed,p)
  if(landmarks.has(p)||clearings.has(p))return 'grass'
  if(river&&y===264)return 'crossing'
  if(river)return y===211||y===102||y===164?'ford':'water'
  if(channelAt(p,x,y)||lake||stream)return lake?'water':'ford'
  if(elevation(p)>=16&&![1,-1,cols,-cols].some(d=>landmarks.has(p+d)))return 'mountain'
  const ground=vegetationAt(seed,p,moisture,temperature)
  return ground==='tree'?'grove':ground==='rock'?'scree':ground
}
function vegetationAt(seed:number,p:number,moisture:number,temperature:number){
  const x=xOf(p),y=yOf(p),i=biome(p),n=noise(seed,p)
  const patch=Math.sin(x*.24+seed%17)+Math.sin(y*.29)+Math.cos((x-y)*.13)
  if(i===4)return n<.024?'tree':'grass'
  if(i===7)return n<.03&&patch>.1?'rock':'grass'
  if(i===9)return n<.15&&patch>1.2?'tree':'grass'
  if(i===6&&n<.13+patch*.04-elevation(p)*.007)return 'tree'
  if(i===6&&glacier(x,y)<5)return 'grass'
  if([5,6,8].includes(i))return n<.13+patch*.077?'rock':'grass'
  if(i===10&&y>282||i===11&&Math.abs(x-244)>34)return 'grass'
  const trees=(i===2||i===3?.25:.04)+patch*.11+moisture*.12
  return temperature>0&&n<trees?'tree':'grass'
}
export type Terrain=ReturnType<typeof classify>
let atlasSeed=-1
const atlas: (Terrain|undefined)[]=new Array(count)
export function terrain(seed:number,p:number):Terrain{
  if(p<0||p>=count)return 'rock'
  if(seed!==atlasSeed){atlasSeed=seed;atlas.fill(undefined)}
  return atlas[p]??=classify(seed,p)
}
export function wet(t:Terrain){return t==='water'||t==='ford'||t==='ferry'||t==='crossing'}
export function passable(t:Terrain,built:readonly string[]){
  return t==='grass'||t==='grove'||t==='scree'||t==='trail'||t==='ford'||t==='ferry'&&built.includes('pier')||t==='crossing'&&built.includes('bridge')
}
export function connected(a:number,b:number){
  return Math.abs(elevation(a)-elevation(b))<=1
}
type Visit=[score:number,p:number,cost:number]
function enqueue(queue:Visit[],entry:Visit){
  let i=queue.length
  while(i>0){
    const parent=(i-1)>>1
    if(queue[parent][0]<=entry[0])break
    queue[i]=queue[parent];i=parent
  }
  queue[i]=entry
}
function dequeue(queue:Visit[]){
  const result=queue[0],last=queue.pop()!
  if(!queue.length)return result
  let i=0
  while(i*2+1<queue.length){
    let child=i*2+1
    if(child+1<queue.length&&queue[child+1][0]<queue[child][0])child++
    if(queue[child][0]>=last[0])break
    queue[i]=queue[child];i=child
  }
  queue[i]=last
  return result
}
export const distance=(a:number,b:number)=>Math.abs(xOf(a)-xOf(b))+Math.abs(yOf(a)-yOf(b))
// Reuse the search workspace. Zero marks an unvisited cell.
const parent=new Int32Array(count),cost=new Int32Array(count)
const routes=new Map<string,number[]>()
// A positive site cost steers regional roads. Ordinary walking still uses the base cost.
export function path(seed:number,from:number,to:number,built:readonly string[]=[],allowed?:(p:number)=>boolean|number){
  if(allowed&&(!allowed(from)||!allowed(to)))return []
  if(!passable(terrain(seed,from),built)||!passable(terrain(seed,to),built))return []
  if((regionOf(from)===island)!==(regionOf(to)===island)&&!built.includes('pier'))return []
  if(from===to)return [from]
  const key=[seed,from,to,built.includes('bridge'),built.includes('pier')].join('/')
  const cached=!allowed&&routes.get(key)
  if(cached)return cached.slice()
  const queue:Visit[]=[[0,from,1]]
  cost.fill(0);cost[from]=1
  while(queue.length){
    const [,p,g]=dequeue(queue)
    if(g!==cost[p])continue
    if(p===to){
      const result=[p]
      for(let n=p;n!==from;)result.push(n=parent[n])
      result.reverse()
      if(allowed)return result
      if(routes.size>=640)routes.delete(routes.keys().next().value!)
      routes.set(key,result)
      return result.slice()
    }
    for(const n of [p+1,p-1,p+cols,p-cols]){
      if(cost[n]&&cost[n]<=g+1)continue
      const t=terrain(seed,n)
      if(!passable(t,built)||!connected(n,p))continue
      const access=allowed?.(n)??true
      if(!access)continue
      const step=g+(t==='grove'||t==='scree'?5:t==='ford'?3:1)+Math.abs(heights[n]-heights[p])+
        (typeof access==='number'?access:0)
      if(cost[n]&&cost[n]<=step)continue
      cost[n]=step;parent[n]=p
      enqueue(queue,[step+distance(n,to)*1.65,n,step])
    }
  }
  return []
}
