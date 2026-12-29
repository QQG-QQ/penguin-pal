import {realTime,type WorldClock} from './worldClock'

export const dayLength=86400000
export const weatherLifetime=90*60000
export const seasons=['春','夏','秋','冬']
export const skies=['晴','雨','多云','雪','雾','雷雨','阴','天气未知']
export interface Weather {
  at:number;sky:number;city:string;temperature:number;rise:number|null;set:number|null
}
export function freshWeather(obs:Weather|undefined,real:number){
  return obs&&obs.at<=real&&real-obs.at<weatherLifetime?obs:undefined
}
const solar:Record<string,string>={
  '1/1':'元旦','2/14':'情人节','3/8':'妇女节','3/12':'植树节','5/1':'劳动节','5/4':'青年节',
  '6/1':'儿童节','7/1':'建党节','8/1':'建军节','9/10':'教师节','10/1':'国庆节','12/25':'圣诞节'
}
const lunar:Record<string,string>={
  '1/1':'春节','1/15':'元宵节','2/2':'龙抬头','5/5':'端午节','7/7':'七夕','8/15':'中秋节','9/9':'重阳节','12/8':'腊八节'
}
const chinese=new Intl.DateTimeFormat('en-u-ca-chinese',{month:'numeric',day:'numeric',timeZone:'Asia/Shanghai'})
const verifiedNewYear:Record<number,number>={2027:6,2030:3}
function traditionalDay(date:Date){
  const year=date.getUTCFullYear()
  const first=verifiedNewYear[year]
  if(first&&date.getUTCMonth()===1){
    const offset=date.getUTCDate()-first
    if(offset===-1)return '除夕'
    return lunar['1/'+(offset+1)]||''
  }
  if(chinese.resolvedOptions().calendar!=='chinese')return ''
  return lunar[chinese.format(date)]||(chinese.format(date.getTime()+dayLength)==='1/1'?'除夕':'')
}
const cache=new Map<number,string>()
function festivalOn(day:number){
  const known=cache.get(day)
  if(known!==undefined)return known
  const date=new Date(day*dayLength)
  const year=date.getUTCFullYear(),month=date.getUTCMonth()+1,d=date.getUTCDate()
  const y=year%100
  const qingming=Math.floor(y*.2422+(year>=2000?4.81:5.59))-Math.floor(y/4)
  let fixed=solar[month+'/'+d]
  if(month===4&&d===qingming)fixed='清明节'
  const week=Math.ceil(d/7)
  if(!date.getUTCDay()&&month===5&&week===2)fixed='母亲节'
  if(!date.getUTCDay()&&month===6&&week===3)fixed='父亲节'
  const name=[fixed,traditionalDay(date)].filter(Boolean).join(' · ')
  if(cache.size>32)cache.clear()
  cache.set(day,name)
  return name
}
function localDay(t:Date){
  return Date.UTC(t.getFullYear(),t.getMonth(),t.getDate())/dayLength
}
export function calendar(w:{time:number;weather?:Weather;clock?:WorldClock;stamp?:number}){
  const t=new Date(w.time),year=t.getFullYear(),month=t.getMonth()+1,date=t.getDate()
  const day=localDay(t)
  const season=Math.floor((month+9)%12/3)
  const hour=t.getHours()+t.getMinutes()/60+t.getSeconds()/3600
  const real=realTime(w),today=new Date(real),obs=w.weather
  const holiday=real===w.time?day:localDay(today),realFestival=festivalOn(holiday)
  let dayStart=w.clock?.dayStart??day
  if(w.clock&&w.clock.realAt<today.setHours(0,0,0,0)){
    const elapsed=(real-today.getTime())*(w.clock.paused?0:w.clock.rate)
    dayStart=localDay(new Date(w.time-elapsed))
  }
  const weather=freshWeather(obs,real)
  const localSun=holiday===day?weather:undefined
  const rise=localSun?.rise??360,set=localSun?.set??1080
  return {year,month,date,day,season,hour,festival:dayStart===day?realFestival:'',realFestival,dayStart,real,localSun,
    sky:weather?.sky??7,weather,rise:rise/60,set:set/60,night:hour*60<rise||hour*60>=set}
}
export function timeLabel(at:number){
  const d=new Date(at)
  return [d.getHours(),d.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':')
}
export function wakeAt(at:number){
  const d=new Date(at)
  if(d.getHours()>=6)d.setDate(d.getDate()+1)
  return d.setHours(6,0,0,0)
}
export function rains(sky:number){return sky===1||sky===5}

// The home valley follows the reported sunrise and sunset. Latitude changes the length of the day.
export function daylight(d:ReturnType<typeof calendar>,y:number){
  const equinox=Date.UTC(d.year,2,20)/dayLength
  const tilt=.409*Math.sin(2*Math.PI*(d.day-equinox)/365.2425)
  const arc=(row:number)=>{
    const latitude=Math.max(-1.43,Math.min(1.43,(365-row)*.0036))
    return Math.acos(Math.max(-1,Math.min(1,-Math.tan(latitude)*Math.tan(tilt))))*12/Math.PI
  }
  const half=(d.set-d.rise)/2
  const span=Math.min(12,Math.max(0,arc(y)+(d.localSun?.rise!=null&&d.localSun.set!=null?half-arc(192):0)))
  const noon=(d.set+d.rise)/2,rise=Math.max(0,noon-span),set=Math.min(24,noon+span)
  return {...d,rise,set,night:span<12&&(d.hour<rise||d.hour>=set)}
}
export const moons=['新月','蛾眉月','上弦月','盈凸月','满月','亏凸月','下弦月','残月']
export function oceanClock(time:number,x:number,y:number){
  const days=(time-Date.UTC(2000,0,6,18,14))/dayLength
  const phase=((days/29.53059)%1+1)%1
  const wave=days*2*Math.PI*24/12.42+x*.031
  const spring=.72+.28*Math.cos(4*Math.PI*phase)
  return {phase,moon:moons[Math.round(phase*8)%8],tide:spring*Math.cos(wave),
    current:Math.sin(y*.032)*.55-spring*Math.sin(wave)*.45}
}
