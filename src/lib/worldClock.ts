import type {World} from './companionWorld'

export const speeds=[1,12,24,60,120,360] as const
export const clockModes=['foreground','background','offline'] as const
export type ClockMode=typeof clockModes[number]
export type TimeSettings=Record<ClockMode,number>&{paused:boolean}
export type WorldClock=TimeSettings&{realAt:number;rate:number;dayStart:number}
export const defaultTime:TimeSettings={foreground:60,background:12,offline:1,paused:false}
export const validSpeed=(n:number)=>speeds.some(v=>v===n)
export function validClock(t:WorldClock){
  return !!t&&Object.keys(t).length===7&&typeof t.paused==='boolean'&&clockModes.every(k=>validSpeed(t[k]))&&
    validSpeed(t.rate)&&Number.isSafeInteger(t.realAt)&&t.realAt>=0&&t.realAt<8640000000000000&&
    Number.isSafeInteger(t.dayStart)&&Math.abs(t.dayStart)<=100000000
}
export function realTime(w:{time:number;stamp?:number;clock?:WorldClock}){
  if(!w.clock)return w.time
  const {realAt,rate}=w.clock
  return realAt+Math.floor((w.time-(w.stamp??w.time))/rate)
}
export function projectedTime(w:World,now:number){
  const c=w.clock
  if(!c)return now
  return c.paused?w.time:w.stamp+Math.max(0,now-c.realAt)*c.rate
}
const steps=[96,175,230,390]
const basePace=(pace:number)=>steps.find(p=>validSpeed(pace/p))
export function validPace(pace:number,scaled:boolean){
  return scaled?Number.isSafeInteger(pace)&&basePace(pace)!==undefined:steps.includes(pace)
}
// While walking, rebase the step origin and retain the sub-tile position.
export function changeRate(w:World,rate:number){
  const c=w.clock!,j=w.job
  if(c.paused||c.rate===rate)return
  if(j.march){c.rate=rate;return}
  const old=j.pace??390,pace=(basePace(old)??390)*rate,ratio=rate/c.rate
  c.rate=rate
  const length=j.route.length-1,arrival=j.start+length*old
  const stay=j.stay&&j.act!=='sleep'
  const duration=(ms:number)=>Math.max(0,Math.round(Math.min(90000*rate,ms*ratio)))
  if(w.time>=arrival){
    if(stay){
      j.start=Math.max(0,w.time-duration(w.time-arrival)-length*pace)
      j.pace=pace
      j.end=w.time+Math.max(1,duration(j.end-w.time))
    }
    return
  }
  const start=Math.max(0,w.time-Math.round((w.time-j.start)*pace/old))
  const next=start+length*pace
  j.start=start;j.pace=pace
  if(j.ride){
    const line=w.society.civic?.lines.find(l=>l.id===j.ride)
    if(line&&next<line.depart){j.end=Math.max(j.end,next+1);return}
    delete j.ride
    j.thought='赶不上这班车了，先到车站歇一会儿。'
  }
  const work=stay?duration(j.end-arrival):j.end-arrival
  j.end=j.act==='sleep'?Math.max(next+1,j.end):next+Math.max(4000*rate,work)
}
