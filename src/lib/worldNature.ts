import {climate,coordinate,field,mix,smooth,unitInterval} from './worldClimate'
export {coordinate,unitInterval}
import {continentality,inMarin,marinSample,type Climate} from './worldEarth'
import {basin,biome,cols,elevation,noise,rows,sea,seaDepth,sightAt,terrain,tidal,tile,waterfalls,wet,type Terrain} from './worldMap'

export const color={
  温带森林:'#76ac61',针叶林:'#54886a',竹林:'#82ba63',热带雨林:'#389963',
  草原:'#afca60',丘陵:'#98b66b',峡谷:'#ba7950',高山:'#948a7f',雪山:'#d8eff5',
  沙漠:'#ebc077',戈壁:'#c49d70',绿洲:'#8ebe65',河流:'#55adc3',湖泊:'#4c9fbc',
  湿地:'#73ad8b',瀑布:'#a3dfed',海岸:'#eace90',岛屿:'#7aba67',珊瑚礁:'#45c7b8',
  海洋:'#3268a1',极地:'#dcf1ff',苔原:'#95b0a0',洞穴:'#73606a'
}
export type Habitat=keyof typeof color
export interface Cell {
  x:number;y:number;height:number;temperature:number;moisture:number;cover:number
  human?:number;farm?:boolean;recovery?:number;stopover?:boolean;flowers?:boolean
  disturbed?:boolean;browse?:boolean
  habitat:Habitat;kind:Terrain;depth:number;precipitation:number;groundwater:number
}
export const inside=(x:number,y:number)=>x>=0&&y>=0&&x<cols&&y<rows
function landType(c:Cell,channel:boolean,island:boolean):Habitat{
  const {height:h,temperature:t,moisture:m,cover:v}=c
  if(t<0)return h>=7?'雪山':'极地'
  if(h>=13)return t<6?'雪山':'高山'
  if(channel)return '峡谷'
  if(t<4)return '苔原'
  if(island&&v<.67)return '岛屿'
  if(m<.26)return t>13&&h<6?'沙漠':'戈壁'
  if(h<2&&m>.84)return '湿地'
  if(v>.44){
    if(t<10)return '针叶林'
    if(t>21&&m>.66)return '热带雨林'
    if(t>12&&m>.68)return '竹林'
    return '温带森林'
  }
  return h>=5?'丘陵':'草原'
}
function ocean(c:Cell):Habitat{
  return c.depth<.4&&c.temperature>20?'珊瑚礁':'海洋'
}
function baseCell(seed:number,x:number,y:number,height:number,kind:Terrain):Cell{
  const climateAt=inside(x,y)?basin(seed,tile(x,y)):climate(seed,x,y,height)
  const {temperature,moisture}=climateAt
  const cover=unitInterval((moisture-.13)*1.25)*unitInterval((temperature+1)/9)*unitInterval((16-height)/5)
  return {x,y,height,...climateAt,cover,kind,depth:0,habitat:'草原'}
}
function settled(seed:number,x:number,y:number){
  const p=tile(x,y),kind=terrain(seed,p),c=baseCell(seed,x,y,elevation(p),kind)
  if(kind==='ford')c.kind='water'
  if(kind==='grove')c.kind='tree'
  if(kind==='scree')c.kind='rock'
  const area=biome(p),site=sightAt.get(p)
  if(site?.kind==='mine')c.habitat='洞穴'
  else if(wet(kind)&&waterfalls(seed).has(p))c.habitat='瀑布'
  else if(wet(kind)){
    c.depth=seaDepth(x,y)
    c.habitat=sea(x,y)?ocean(c):area===4?'湿地':basin(seed,p).lake?'湖泊':'河流'
  }else if((area===7||c.moisture<.27)&&[1,-1,cols,-cols,2,-2,cols*2,-cols*2].some(d=>terrain(seed,p+d)==='water')){
    c.habitat='绿洲'
  }else if(area===4&&c.height<=1)c.habitat='湿地'
  else if((area===10||area===11)&&c.height<=1&&y>285&&[0,3,-3].some(dx=>sea(x+dx,y)||sea(x+dx,y+4)||sea(x+dx,y-4)))c.habitat='海岸'
  else c.habitat=landType(c,area===5&&c.height<8,area===11)
  return c
}
export function margin(x:number,y:number){
  return Math.max(-x,x-cols+1,-y,y-rows+1,0)
}
function frontier(seed:number,x:number,y:number){
  const warp=field(seed+5,x,y,47)*25
  const shelf=.71*field(seed,x+warp,y,104)+.29*field(seed+1,x,y+warp,36)
  const edge=margin(x,y),shore=smooth(unitInterval(edge/(32+warp)))
  const coast=unitInterval((edge-40)/135)*(continentality(x,y)-.5)*.36
  const u=Math.max(0,Math.min(cols-1,x)),v=Math.max(0,Math.min(rows-1,y))
  const incoming=y-mix(tidal(u),tidal(x),smooth(unitInterval(edge/18)))
  const boundary=incoming>=0?-Math.max(.005,unitInterval(incoming/15)/6):.012
  const z=mix(boundary,shelf-.38+coast,shore)
  const river=Math.abs(field(seed+3,x+warp,y+field(seed+41,x,y,19)*12,58)-.5)
  const cut=unitInterval(1-river*12)*shore
  const h=Math.round(unitInterval(z*1.75)*(18-12*cut))
  const c=baseCell(seed,x,y,h,'grass')
  const spring=field(seed+72,x,y,17)
  if(z<0){
    c.depth=unitInterval(-z*6)
    c.kind='water';c.habitat=ocean(c)
  }else if(river<.018*shore&&edge>8&&c.precipitation>.27||spring>1-.05*shore&&h<6&&c.groundwater>.47){
    c.kind='water';c.habitat=spring>.95?'湖泊':h>=6&&cut>.8?'瀑布':'河流'
  }else if(z<.025&&edge>5&&Math.abs(incoming)<8)c.habitat='海岸'
  else if(spring>.79&&c.moisture<.26&&h<6&&c.groundwater>.19)c.habitat='绿洲'
  else c.habitat=landType(c,cut>.52&&z>.25,z<.16&&shelf<.53&&c.temperature>16)
  if(c.kind==='water')return c
  const n=noise(seed,coordinate(x,y))
  if(h>7&&n<.009&&cut>.15)c.habitat='洞穴'
  if(c.habitat==='洞穴'||h>6&&n<.18)c.kind='rock'
  else if(edge<32&&field(seed+92,x,y,6)>edge/32){
    const near=terrain(seed,tile(u+Math.sign(u-x)*(1+edge%10),v+Math.sign(v-y)*(1+edge%10)))
    if(near==='grove'||near==='tree')c.kind='tree'
    else if(near==='scree'||near==='rock')c.kind='rock'
  }else if(n<(c.habitat==='绿洲'?.36:c.cover*.53))c.kind='tree'
  return c
}
function coastalRange(c:Cell,seed:number,climate?:Climate){
  const {x,y}=c,{meters,water,weight,normal}=marinSample(x,y,climate)
  c.height=Math.round(mix(c.height,meters/48,weight))
  c.temperature=mix(c.temperature,(normal?.[0]??15)-meters*.005,weight)
  c.moisture=mix(c.moisture,unitInterval((normal?.[1]??870)/1500+meters*.00036),weight)
  c.cover=mix(c.cover,unitInterval((c.moisture-.24)*1.52),weight)
  if(field(seed+8,x,y,7)>=weight)return c
  c.kind='grass';c.depth=0
  if(water===3)c.habitat='海岸'
  else if(water||!meters){
    c.kind='water';c.habitat=water===2?'湖泊':'海洋'
    c.depth=water?0:.45
  }else{
    c.habitat=meters>610?'高山':c.cover>.5?'温带森林':'丘陵'
    if(noise(seed+72,coordinate(x,y))<c.cover*.52)c.kind='tree'
  }
  return c
}
export function environment(seed:number,x:number,y:number,climate?:Climate){
  if(inside(x,y))return settled(seed,x,y)
  const land=frontier(seed,x,y)
  return inMarin(x,y)?coastalRange(land,seed,climate):land
}
// Negative chunk coordinates use floor. Reads never advance the world's RNG.
export const blockSize=16
export function natureCache(seed:number,climate?:Climate){
  const blocks=new Map<string,(Cell|undefined)[]>()
  function read(x:number,y:number){
    const a=Math.floor(x/blockSize),b=Math.floor(y/blockSize),id=a+','+b
    const cells=blocks.get(id)??new Array<Cell|undefined>(blockSize**2)
    if(!blocks.has(id)){
      if(blocks.size>=64)blocks.delete(blocks.keys().next().value!)
      blocks.set(id,cells)
    }
    return cells[(y-b*blockSize)*blockSize+x-a*blockSize]??=environment(seed,x,y,climate)
  }
  return {read,blocks}
}
export type Sample=ReturnType<typeof natureCache>['read']
