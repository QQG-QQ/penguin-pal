import {noise,unitInterval,field} from './worldClimate'
import {dayLength,rains,type Weather} from './worldCalendar'
import {regions,regionOf} from './worldMap'
import {environment,type Cell} from './worldNature'
import type {Society} from './worldSociety'
import type {Network} from './worldCivilization'
import type {EventBook} from './worldEventData'

export const flora=['乔木','灌木','藤蔓','苔藓','花卉','菌类'] as const
export type Basin={water:number;soil:number;snow:number;litter:number;humus:number;bees:number;ants:number;
  pests:number;plants:number[];reserves:number[];temperature:number;game?:number}
const pct=(v:number)=>Math.max(0,Math.min(100,Math.round(v)))
// JSON stores both signed zeroes as 0. Keep fresh and restored climates identical.
const degrees=(v:number)=>Math.round(v)+0
const reserves=[28,1800,24,32]
export function geology(seed:number,c:Cell){
  const band=field(seed+71,c.x+c.y*.43,c.y,19)
  const rock=c.height>=6?'花岗岩':c.habitat==='洞穴'||band>.67?'石灰岩':c.moisture>.64?'冲积层':'砂岩'
  const soil=c.moisture<.25?'砂土':c.habitat==='湿地'?'泥炭土':c.groundwater>.6?'黏土':'壤土'
  return {rock,soil,vein:unitInterval((band-.3)*1.4+c.height*.025),seep:soil==='黏土'?.12:soil==='砂土'?.45:.27}
}
export function microclimate(c:Cell,hour:number,season:number,sky:number){
  const wet=rains(sky)||sky===3
  const sun=Math.cos((hour-14)*Math.PI/12)
  const temperature=c.temperature+[1,7,0,-8][season]+sun*(6-3*c.cover-2*c.moisture)-(wet?2:0)
  return {temperature:degrees(temperature),humidity:pct(100*c.moisture+15*c.cover-9*sun+(wet?22:0))}
}
function initial(c:Cell,seed:number):Basin{
  const plants=[c.cover,.36,.23*c.cover,c.moisture*.48,.29,.11].map(n=>pct(n*80))
  const supply=reserves.slice()
  supply[1]=Math.round(460+geology(seed,c).vein*1340)
  return {water:pct(35+65*c.groundwater),soil:pct(100*c.moisture),snow:0,litter:12,humus:32,
    bees:30,ants:25,pests:10,plants,reserves:supply,temperature:degrees(c.temperature)}
}
function succession(b:Basin,damage:number,pollution:number,seed:number){
  const [tree,shrub,vine,moss,flower]=b.plants
  const warmth=unitInterval((b.temperature+5)/22),wet=b.soil/100
  const light=unitInterval(1-tree/140-shrub/220),shade=1-light
  const fitness=[wet*(1-vine/180),wet*light,wet*tree/90,wet*shade,light*(.4+b.bees/100),wet*b.litter/40]
  const dead=b.plants.map((n,i)=>Math.min(n,Math.round(n*(damage/1700+pollution/3700+(1-wet)*.03+(i===4?1-warmth:0)*.09))))
  const decay=Math.min(b.litter,Math.ceil(wet*warmth*(1+b.ants/20+b.plants[5]/16)))
  b.litter=pct(b.litter+dead.reduce((a,n)=>a+n,0)-decay)
  b.humus=pct(b.humus+decay*.7-Number(warmth>.5))
  b.plants=b.plants.map((n,i)=>{
    const spread=(1+n/24)*(1-n/100)*fitness[i]*warmth*(.6+b.humus/100)
    return pct(n-dead[i]+Math.floor(spread+noise(seed,i)))
  })
  b.bees=pct(b.bees+(flower*warmth-b.bees)/5-pollution/80)
  b.ants=pct(b.ants+((b.litter+moss)*warmth-b.ants)/6)
  b.pests=pct(b.pests+(shrub*wet*warmth-b.pests-b.ants*.5)/5)
}
export function basins(s:Society,seed:number){
  return s.civic!.basins??=regions.map(({x,y})=>initial(environment(seed,x,y),seed))
}
export function basinDay(map:Network,s:Society,season:number,events?:EventBook,weather?:Weather){
  const civic=s.civic!,seed=map.seed
  const damage=regions.map(()=>({density:0,loss:0}))
  civic.regions.forEach((r,i)=>{
    const a=damage[regionOf(map.towns[i].p)]
    a.density++;a.loss+=r.pollution
  })
  for(const [i,b] of basins(s,seed).entries()){
    const {x,y}=regions[i],c=environment(seed,x,y)
    const live=!i&&weather&&s.day===Math.floor((weather.at-new Date(weather.at).getTimezoneOffset()*60000)/dayLength)?weather:undefined
    b.temperature=live?degrees(live.temperature):microclimate(c,12,season,7).temperature
    const rain=live?(rains(live.sky)||live.sky===3?13:0):noise(seed+i,s.day)<c.precipitation?9:0
    const melt=Math.min(b.snow,Math.max(0,b.temperature))
    if(b.temperature<=0)b.snow=pct(b.snow+rain)
    else b.snow-=melt
    const input=b.soil+melt+(b.temperature>0?rain:0)
    const seep=Math.round(Math.max(0,input-44)*geology(seed,c).seep)
    b.soil=pct(input-seep-Math.max(1,b.temperature/7)*(1-b.plants[0]/180))
    b.water=pct(b.water+seep+Math.round(3*c.groundwater)-Number(b.water>65))
    if(s.day%7===0){
      const loss=events?.habitat[i]??0
      succession(b,loss,damage[i].loss/Math.max(1,damage[i].density),seed+i+s.day)
      const limit=Math.max(0,Math.floor((b.plants[0]+b.plants[1]+b.soil)*(100-loss)/800))
      const herd=b.game??Math.min(12,limit)
      b.game=Math.max(0,herd+(herd>limit?-1:Number(herd<limit&&season!==3&&b.water>5)))
    }
    const gains=[b.water>15?3:1,0,b.plants[0]>=20?2:1,b.soil>=32?5:2]
    b.reserves=b.reserves.map((n,j)=>Math.min(reserves[j],n+gains[j]))
  }
}
export function basinAt(s:Society,p:number){return s.civic?.basins?.[regionOf(p)]}
export function validBasins(data:Basin[]){
  const valid=(n:number,max=100)=>Number.isSafeInteger(n)&&n>=0&&n<=max
  return Array.isArray(data)&&data.length===regions.length&&data.every(b=>b&&
    [b.water,b.soil,b.snow,b.litter,b.humus,b.bees,b.ants,b.pests].every(n=>valid(n))&&
    Number.isSafeInteger(b.temperature)&&Math.abs(b.temperature)<=150&&(b.game===undefined||valid(b.game,38))&&
    Array.isArray(b.plants)&&b.plants.length===flora.length&&b.plants.every(n=>valid(n))&&
    Array.isArray(b.reserves)&&b.reserves.length===reserves.length&&b.reserves.every((n,i)=>valid(n,reserves[i])))
}
