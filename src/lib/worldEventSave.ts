import type {World} from './companionWorld'
import type {Network} from './worldCivilization'
import {catalog,channels,kinds,options,regionNames,validSettings,type Duty,type Incident,type Report,type Story} from './worldEventData'
import {cols,rows,connected,distance} from './worldMap'

const number=(n:number)=>Number.isSafeInteger(n)&&n>=0
const strings=(s:string)=>typeof s==='string'&&s.length<=96
const tile=(p:number)=>number(p)&&p<cols*rows
const list=<T>(a:T[],max:number)=>Array.isArray(a)&&a.length<=max
const validLocation=(p:number)=>tile(p)||p===-1
function route(a:number[],max:number){
  return list(a,max)&&a.length>0&&a.every((p,i)=>tile(p)&&(!i||distance(a[i-1],p)===1&&connected(a[i-1],p)))
}
function duty(a:Duty,returning=false){
  return !!a&&number(a.key)&&strings(a.role)&&strings(a.task)&&number(a.start)&&number(a.returnAt)&&
    a.start<=a.returnAt&&route(a.route,120)&&route(a.back,240)&&
    (a.times===undefined||list(a.times,240)&&a.times.length===(returning?a.back:a.route).length&&
      a.times.every((n,i,t)=>number(n)&&(i?n>t[i-1]:n===0)))
}
function record(o:Record<string,unknown>,limit:number){
  return !!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length<=limit
}
export function validReport(r:Report,serial:number,towns:number){
  const town=(i:number)=>i===-1||number(i)&&i<towns
  return !!r&&number(r.id)&&r.id>0&&r.id<=serial&&number(r.at)&&town(r.town)&&town(r.source)&&
    (r.listeners===undefined||list(r.listeners,24)&&r.listeners.every(number)&&new Set(r.listeners).size===r.listeners.length)&&
    (r.tv===undefined||r.tv===true)&&number(r.via)&&r.via<channels.length&&number(r.trust)&&r.trust<=100&&number(r.phase)&&r.phase<=6
}
export function validEvents(w:World,map:Network){
  const b=w.events,j=w.job
  if(!b)return b===undefined&&j.eventId===undefined&&j.response===undefined
  if(!number(b.serial)||!number(b.next)||b.next<=w.time||!number(b.revision)||!validSettings(b.settings))return false
  const id=(i:number)=>number(i)&&i>0&&i<=b.serial
  const town=(i:number)=>i===-1||number(i)&&i<map.towns.length
  const story=(e:Story)=>!!e&&id(e.id)&&kinds.includes(e.kind)&&town(e.town)&&validLocation(e.p)&&
    (catalog[e.kind].scope!=='town'&&['closure','repair','shortage','rescue'].indexOf(e.kind)<0||e.town>=0)&&
    (e.choice===undefined||options.includes(e.choice))&&number(e.cause)&&e.cause<e.id&&number(e.start)&&number(e.end)&&list(e.people,6)&&e.people.every(number)&&strings(e.detail)
  const active=(e:Incident)=>story(e)&&number(e.phase)&&e.phase<4&&number(e.due)&&e.due>w.time&&e.due<=e.end&&
    e.start<=e.end&&e.due>=e.start&&[1,2].includes(e.strength)&&number(e.help)&&e.help<=1&&list(e.crew,3)&&e.crew.every(d=>duty(d))&&
    (e.considered===undefined||typeof e.considered==='boolean')&&
    (e.kind!=='pests'&&e.kind!=='boar_raid'||number(e.plot)&&e.plot<w.beds.length)&&
    (!['closure','repair'].includes(e.kind)||number(e.link)&&e.link<map.links.length&&!map.links[e.link].sea&&
      (e.kind!=='closure'||(b.routes?.[e.link]??map.links[e.link].route).includes(e.p)))
  const report=(r:Report)=>validReport(r,b.serial,map.towns.length)
  if(!list(b.active,24)||!b.active.every(active)||!list(b.history,100)||
    new Set([...b.active,...b.history].map(e=>e.id)).size!==b.active.length+b.history.length||!b.history.every(a=>story(a)&&[4,6].includes(a.phase))||
    !list(b.returns,24)||!b.returns.every(d=>duty(d,true))||!list(b.reports,120)||!b.reports.every(report)||
    !list(b.heard,24)||!b.heard.every(h=>report(h)&&kinds.includes(h.kind)&&validLocation(h.p)&&strings(h.detail)))return false
  if(!list(b.months,60)||!b.months.every(row=>row&&[row.month,row.people,row.stock,row.damage].every(number)&&
    record(row.counts,kinds.length)&&Object.entries(row.counts).every(([k,n])=>kinds.some(a=>a===k)&&n!==undefined&&number(n))))return false
  if(!record(b.routes,map.links.length)||!Object.entries(b.routes).every(([key,a])=>{
    const l=map.links[Number(key)]
    return !!l&&!l.sea&&route(a,768)&&a[0]===l.route[0]&&a[a.length-1]===l.route[l.route.length-1]
  }))return false
  if(j.eventId!==undefined||j.response!==undefined){
    if(!id(j.eventId!)||!options.includes(j.response!)||j.stay||j.survey||!['visit','explore','rest'].includes(j.act))return false
  }
  const tip=b.suggestion
  return (tip===undefined||!!tip&&id(tip.id)&&options.includes(tip.action)&&number(tip.until))&&
    list(b.habitat,regionNames.length)&&b.habitat.length===regionNames.length&&b.habitat.every(n=>number(n)&&n<=100)&&
    number(b.ranch?.damage)&&number(b.ranch?.chicks)&&record(b.cool,512)&&Object.values(b.cool).every(number)&&
    record(b.service,96)&&Object.values(b.service).every(number)&&list(b.bonds,24)&&b.bonds.every(p=>list(p,2)&&p.length===2&&p.every(number))&&
    list(b.log,128)&&b.log.every(r=>list(r,3)&&r.length===3&&r.every(number)&&id(r[1])&&r[2]<=6)
}
