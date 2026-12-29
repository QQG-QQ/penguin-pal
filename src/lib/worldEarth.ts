import {earthLand} from './earthLand'
import {earthWater} from './earthWater'
import {earthLife} from './earthLife'

const symbols='0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-'
export const marin={x:-176,y:96,width:144,height:120}
export function inMarin(x:number,y:number){
  return x>=marin.x&&x<marin.x+marin.width&&y>=marin.y&&y<marin.y+marin.height
}
export type Climate=([number,number]|null)[]
export function readClimate(raw:string):Climate{
  if(raw.length>1024)throw Error()
  const data=JSON.parse(raw)
  if(data?.source!=='wc2.1_10m_bio'||!Array.isArray(data.cells)||data.cells.length!==6||
    !data.cells.some(Boolean)||!data.cells.every((a:unknown)=>a===null||Array.isArray(a)&&a.length===2&&
    a.every(Number.isFinite)&&a[0]>-50&&a[0]<55&&a[1]>=0&&a[1]<20000))throw Error()
  return data.cells
}
export function marinSample(x:number,y:number,climate?:Climate){
  const u=x-marin.x,v=y-marin.y
  const meters=symbols.indexOf(earthLand.relief[v][u])*13
  const edge=Math.min(u,v,marin.width-1-u,marin.height-1-v)
  const water=Number(earthWater.mask[v][u])
  const index=Math.floor(343.68+(u+.5)*.01)-343+3*Math.floor(.12+(v+.5)*.008)
  return {meters,water,weight:Math.min(1,edge/14),normal:climate?.[index]}
}
// A softly sampled global land mask biases distant coastlines, without repeating individual tiles.
export function continentality(x:number,y:number){
  const u=((x*.25+83)%360+360)%360,v=89.5-88*Math.cos((y+507)*.0036)
  const a=Math.floor(u),b=Math.floor(v)
  const row=(j:number)=>{
    const s=earthLand.outline[j]
    return (symbols.indexOf(s[a])*(1-u+a)+symbols.indexOf(s[(a+1)%360])*(u-a))/63
  }
  return row(b)*(1-v+b)+row(b+1)*(v-b)
}
export function observations(name:string){
  const counts:Record<string,number[]>=earthLife.counts
  return counts[name]
}
