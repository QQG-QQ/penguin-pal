import {regions,regionOf,xOf,yOf} from './worldMap'
import {rules} from './worldClimate'
import {routeIndex} from './worldTravel'

export const hourMs=3600000
export const marin=-1
export const eventPoint=(p:number)=>p===marin?{x:-104,y:152}:{x:xOf(p),y:yOf(p)}
export const eventRegion=(p:number)=>p===marin?regions.length:regionOf(p)
export const regionNames=[...regions.map(r=>r.name),'马林海岸']
export const phases=['预兆','发生','发展','响应','结束','余波','中断'] as const
export const channels=['亲眼观察','口耳相传','公告栏','本地广播','信件','报纸','旅行者'] as const
export const medium=(r:Report)=>r.via===3&&r.tv?'电视':channels[r.via]
export const options=['观察','帮忙','调查','记录','社交','避险'] as const
export type Response=typeof options[number]
export type Settings={density:0|1|2;disaster:number;conflict:number;setback:number}
export const defaultSettings:Settings={density:1,disaster:1,conflict:1,setback:1}
export function validSettings(s:Settings){
  return !!s&&[s.density,s.disaster,s.conflict,s.setback].every(v=>Number.isInteger(v)&&v>=0&&v<=2)
}
type Risk='disaster'|'conflict'|'setback'|'normal'
type Scope='land'|'town'|'home'|'self'|'chain'
function rule(name:string,group:string,scope:Scope,timing:[number,number,number],risk:Risk='normal'){
  const [weight,cooldown,hours]=timing
  return {name,group,scope,weight,cooldown,hours,risk}
}
export const catalog={
  storm:rule('强降雨','气象','land',[.019,120,14],'disaster'),
  typhoon:rule('沿海风暴','气象','land',[.003,960,36],'disaster'),
  drought:rule('水源枯竭','水文','town',[.006,600,144],'disaster'),
  slide:rule('山坡滑塌','地质','land',[.003,720,72],'disaster'),
  flood:rule('河水溢岸','水文','chain',[.8,240,48],'disaster'),
  sky:rule('流星划过夜空','天文','land',[.036,96,1/60]),
  bloom:rule('成片野花盛开','生态','land',[.052,480,120]),
  birds:rule('候鸟停歇','生态','land',[.085,192,30]),
  migration:rule('兽群迁徙过境','生态','land',[.044,360,28]),
  rare_sighting:rule('珍稀物种现身','生态','land',[.03,480,24]),
  fire:rule('山林失火','生态','land',[.005,1440,36],'disaster'),
  regrowth:rule('林下植被恢复','生态','chain',[1,0,24*62]),
  dispute:rule('集市摊位纠纷','社会','town',[.021,144,5],'conflict'),
  market:rule('赶集换货','经济','town',[.095,72,6]),
  opening:rule('杂货铺开张','商业','town',[.22,960,8]),
  feast:rule('节日庆典','文化','town',[.71,24,5]),
  wedding:rule('举行婚礼','家庭','town',[.08,360,6]),
  care:rule('邻里探病','人口','town',[.055,72,16]),
  closure:rule('道路中断','交通','chain',[.91,0,96],'disaster'),
  shortage:rule('货运受阻，物资紧张','经济','chain',[1,0,48],'setback'),
  rescue:rule('居民组织救援','公共安全','chain',[1,0,18]),
  repair:rule('勘察与抢修','建设','chain',[1,0,36]),
  research:rule('野外样本研究','科研','town',[.041,216,26]),
  build:rule('邻里协助施工','建设','town',[.065,96,10]),
  pests:rule('菜地出现虫害','私人牧场','home',[.057,168,12],'setback'),
  boar_raid:rule('野猪下山拱田','生态','home',[.034,240,10],'setback'),
  hatch:rule('鸡舍孵出雏鸡','私人牧场','home',[.056,144,36]),
  inspiration:rule('旅途中的灵感','个人生活','self',[.09,72,1]),
  reunion:rule('老友相聚','多角色关系','town',[.063,72,4])
}
export type Kind=keyof typeof catalog
export const kinds=Object.keys(catalog) as Kind[]
export const byScope=(scope:Scope)=>kinds.filter(k=>catalog[k].scope===scope)
export const risky=(kind:Kind)=>catalog[kind].risk==='disaster'
export function responses(kind:Kind,energy:number){
  if(risky(kind))return ['避险','观察'] as Response[]
  const list:Response[]=['观察','调查','记录']
  if(['feast','reunion','wedding','market','opening'].includes(kind))list.push('社交')
  if(energy>45&&['repair','rescue','build','pests','boar_raid','shortage','care'].includes(kind))list.push('帮忙')
  return list
}
export type Duty={key:number;role:string;task:string;start:number;route:number[];returnAt:number;back:number[];times?:number[]}
export type Story={
  id:number;kind:Kind;town:number;p:number;cause:number;start:number;end:number;phase:number
  people:number[];detail:string;choice?:Response
}
export type Incident=Story&{
  due:number;strength:number;link:number;crew:Duty[];help:number;considered?:boolean;plot:number
}
export type Report={id:number;town:number;via:number;at:number;trust:number;source:number;phase:number;tv?:true;listeners?:number[]}
export type Heard=Report&{kind:Kind;p:number;detail:string}
export type EventBook={
  next:number;serial:number;revision:number;settings:Settings
  active:Incident[];history:Story[]
  months:{month:number;people:number;stock:number;damage:number;counts:Partial<Record<Kind,number>>}[]
  cool:Record<string,number>
  reports:Report[];heard:Heard[];suggestion?:{id:number;action:Response;until:number}
  routes:Record<number,number[]>;bonds:[number,number][];service:Record<number,number>
  habitat:number[];ranch:{chicks:number;damage:number}
  log:[number,number,number][];returns:Duty[]
}
export function closures(b?:EventBook){
  return b?.active.filter(e=>e.kind==='closure'&&e.phase>=1&&e.phase<=3)??[]
}
export function blocked(b:EventBook|undefined,p:number){
  return !!b?.active.some(e=>e.kind==='closure'&&e.phase>=1&&e.phase<=3&&e.p===p)
}
export function disaster(b:EventBook|undefined,town:number){
  const e=b?.active.find(a=>a.town===town&&a.phase>=1&&a.phase<=3&&(a.kind==='flood'||a.kind==='drought'))
  return e?.kind==='flood'?'洪水':e?'干旱':undefined
}
export const stepTime=rules.travel.stepSeconds*1000
export function dutyPosition(book:EventBook,d:Duty,time:number,returning=false){
  const route=returning?d.back:d.route,start=returning?d.returnAt:d.start
  const times=d.times??route.map((_,i)=>i*stepTime)
  let elapsed=time-start,stop=-1
  for(const e of closures(book)){
    const i=route.indexOf(e.p)
    if(i>0&&e.start<start+times[i]&&time>=e.start&&elapsed>=times[i-1]){
      elapsed=Math.max(times[i-1],e.start-start);stop=e.p
    }
  }
  const pos=routeIndex(times,elapsed),index=Math.floor(pos),p=route[index]
  return {p,q:route[index+1]??p,fraction:pos-index,elapsed:(elapsed-times[times.length-1])/1000,
    task:stop>=0?'等待道路恢复':returning?'返回街区':d.task,inside:undefined,out:route,stop,index,offset:elapsed-times[index]}
}
export function resumeDuties(book:EventBook,p:number,time:number){
  function resume(d:Duty,returning:boolean){
    const pos=dutyPosition(book,d,time,returning)
    if(pos.stop!==p)return
    const route=pos.out.slice(pos.index)
    if(returning){d.back=route;d.returnAt=time-pos.offset}
    else{d.route=route;d.start=time-pos.offset}
    const times=d.times
    if(times)d.times=times.slice(pos.index).map(t=>t-times[pos.index])
  }
  for(const d of book.returns)resume(d,true)
  for(const e of book.active)for(const d of e.crew)resume(d,false)
}
export function dutyAt(book:EventBook|undefined,key:number,time:number){
  if(!book)return
  const back=book.returns.find(d=>d.key===key&&time>=d.returnAt)
  if(back)return dutyPosition(book,back,time,true)
  for(const e of book.active){
    const duty=e.crew.find(d=>d.key===key&&time>=d.start)
    if(duty)return dutyPosition(book,duty,time)
  }
}
