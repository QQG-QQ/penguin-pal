import {calendar,daylight,rains,seasons} from './worldCalendar'
import {coordinate,unitInterval,type Cell,type Sample} from './worldNature'
import {inMarin,observations} from './worldEarth'
import {noise} from './worldMap'
import {inhabitants,type Species} from './worldSpecies'

type DateInfo=ReturnType<typeof calendar>
type Clock=Parameters<typeof calendar>[0]
export const rangeSize=8
const flying=(a:Species)=>a.group==='鸟类'||a.group==='昆虫'||a.sprite==='bat'
const swims=(a:Species)=>['鱼类','甲壳类'].includes(a.group)||a.sound==='水花'||a.sprite==='duck'
const distance=(a:Cell,b:Cell)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y)
const migrant=(a:Species)=>['加拿大雁','帝王蝶','雪鸮','丹顶鹤'].includes(a.name)
const townsfolk=(a:Species)=>['麻雀','原鸽','流浪猫','田园犬'].includes(a.name)
const hibernates=(a:Species,c:Cell,season:number)=>season===3&&c.temperature<17&&
  ['中国雨蛙','加州地松鼠','西部栅栏蜥','沙漠陆龟','棕熊','刺猬'].includes(a.name)
export function suitable(a:Species,c:Cell,season:number){
  if(!a.home.includes(c.habitat)||!a.seasons.includes(seasons[season])&&!hibernates(a,c,season))return false
  if(c.disturbed&&a.group!=='昆虫'&&a.sprite!=='crab'&&a.sprite!=='lizard')return false
  if(townsfolk(a)?(c.human??0)<.1:(c.human??0)>.57)return false
  if(inMarin(c.x,c.y)&&!observations(a.latin))return false
  if(c.kind==='water'&&!swims(a)&&!flying(a))return false
  if((a.group==='鱼类'||a.sprite==='shrimp'||a.sprite==='dolphin')&&c.kind!=='water')return false
  if(a.name==='港海豹'||a.name==='太平洋鲱'||a.name==='红岩蟹')return c.temperature<21
  if(a.name==='绿海龟')return c.temperature>18
  if(a.name==='虹鳟')return c.temperature<20
  if(a.name==='加拿大雁')return season===3?c.temperature>6:season!==1||c.temperature<15
  if(a.name==='帝王蝶')return c.temperature>(season===3?16:8)
  if(a.group==='两栖动物')return c.moisture>.44||c.habitat==='湿地'
  return true
}
const twilight=(d:DateInfo)=>Math.min(Math.abs(d.hour-d.rise),Math.abs(d.hour-d.set))<2
function active(a:Species,d:DateInfo){
  if(a.hours==='晨昏')return twilight(d)
  return a.hours==='全天'||(a.hours==='夜')===d.night
}
// Replay a short food web in calendar days. No per-frame or per-save animal counters.
export function population(c:Cell,d:DateInfo,key:number){
  const water=c.kind==='water'
  const growing=c.temperature+[2,8,0,-9][d.season]
  const capacity=water?.7:c.farm?.88:unitInterval(.18+c.cover*.65+c.moisture*.24+(rains(d.sky)?.16:0))
  let plants=capacity*.6,grazers=.3,hunters=.1
  for(let i=6;i>=0;i--){
    const rain=noise(key,d.day-i)
    plants=unitInterval(plants+capacity*(growing>2?.24:.06)*rain-.13*grazers)
    grazers=unitInterval(grazers+.21*plants-.18*hunters-.045)
    hunters=unitInterval(hunters+.14*grazers-.047)
  }
  grazers=unitInterval(grazers*(1+(c.recovery??0)))
  return {plants,grazers,hunters}
}
function weight(a:Species,c:Cell,d:DateInfo){
  if(!suitable(a,c,d.season))return 0
  const records=inMarin(c.x,c.y)?observations(a.latin):undefined
  const local=records?1+Math.log1p(Math.max(...records))*.18:1
  const human=c.human??0
  const affinity=townsfolk(a)?1+human*4:(1-human)**2
  const feeding=c.stopover&&migrant(a)&&a.group==='鸟类'?4:c.flowers&&a.group==='昆虫'?2.5:
    c.browse&&a.diet==='植食'?2.2:c.stopover&&a.diet==='植食'&&a.group==='哺乳动物'?2.4:1
  return feeding*local*affinity/a.rarity
}
function family(seed:number,c:Cell,d:DateInfo,key:number){
  const options=inhabitants.get(c.habitat)??[]
  const rates=options.map(a=>weight(a,c,d))
  const total=rates.reduce((n,v)=>n+v,0)
  if(!total)return
  let pick=noise(seed+key,77)*total
  const a=options[rates.findIndex(v=>(pick-=v)<0)]
  const web=population(c,d,key)
  const food=a.diet==='肉食'?web.grazers:a.diet==='杂食'?Math.max(web.grazers,web.plants):web.plants
  const abundance=unitInterval(.26+.85*food+(c.recovery??0)*.4-(a.diet==='植食'?web.hunters*.45:0))
  if(noise(key,d.year*12+d.month)>abundance)return
  const seasonAge=Math.floor((d.month+9)%12)*30+d.date-Math.floor(noise(key,34)*32)
  const cycle=Math.min(365,Math.ceil(a.years*365))
  const age=((seasonAge%cycle)+cycle)%cycle
  const pairs=a.social>1&&abundance>.48
  const young=pairs&&age>=18&&age<Math.min(92,cycle)
  const size=1+Math.floor((a.social-1)*abundance)
  const trait=noise(key,211)*.6+noise(seed+key,212)*.4
  const childTrait=trait*.8+noise(key,d.year)*.2
  const dormant=hibernates(a,c,d.season)
  return {c,a,key,plants:web.plants,size,age,pairs,young:young&&!dormant,trait,childTrait,dormant,awake:!dormant&&active(a,daylight(d,c.y))}
}
type Family=NonNullable<ReturnType<typeof family>>
function settle(seed:number,read:Sample,d:DateInfo,bx:number,by:number){
  const key=coordinate(bx,by)^seed
  for(let j=0;j<7;j++){
    const c=read(bx*rangeSize+Math.floor(noise(key,j)*rangeSize),by*rangeSize+Math.floor(noise(key,j+9)*rangeSize))
    if(!['grass','water','tree','rock'].includes(c.kind))continue
    const g=family(seed,c,d,key)
    if(g&&(c.kind!=='tree'||flying(g.a)||g.a.sprite==='panda'))return g
  }
}
const adjacent=[[1,0],[0,1],[-1,0],[0,-1]]
function nearWater(c:Cell,read:Sample){
  return adjacent.some(([x,y])=>read(c.x+x,c.y+y).kind==='water')
}
function reachable(g:Family,read:Sample,d:DateInfo){
  const {a,c}=g,paths=[[c]],visited=new Set([coordinate(c.x,c.y)])
  for(const path of paths){
    if(g.dormant||path.length>a.range*(.85+.3*g.trait))continue
    const last=path[path.length-1]
    for(const [dx,dy] of adjacent){
      const p=read(last.x+dx,last.y+dy),id=coordinate(p.x,p.y)
      if(visited.has(id)||!suitable(a,p,d.season))continue
      if(!flying(a)&&(Math.abs(p.height-last.height)>(a.sprite==='goat'?3:1)||p.kind==='mountain'||p.kind==='wall'))continue
      if(p.kind==='tree'&&!flying(a)&&a.sprite!=='panda')continue
      visited.add(id);paths.push([...path,p])
    }
  }
  return paths.map(path=>({path,end:path[path.length-1],water:nearWater(path[path.length-1],read)}))
}
type Group=Family&{routes:ReturnType<typeof reachable>;trip?:{tick:number;path:Cell[];action:string}}
function intent(g:Group,d:DateInfo,near:Group[],tick:number){
  const {a,c,age,pairs,key}=g
  if(g.dormant)return {action:'冬眠'}
  const predator=near.find(v=>v.awake&&v.a.diet==='肉食'&&v.a.size>a.size*1.15&&v.a.group!=='两栖动物')
  if(predator&&a.temper!=='勇敢')return {action:'避险',other:predator.c}
  if(!g.awake)return {action:'睡觉'}
  const prey=near.find(v=>v.a.size*1.15<a.size)
  if(a.diet==='肉食'&&prey){
    if((a.name==='灰狼'||a.name==='郊狼')&&g.size>=2)return {action:'群猎',other:prey.c}
    return {action:'追猎',other:prey.c}
  }
  if(migrant(a)&&(d.season===0||d.season===2)&&Math.floor(d.day/7)%4===Math.floor(noise(g.key,81)*4))return {action:'迁徙'}
  if(pairs&&age<8)return {action:'求偶'}
  if(pairs&&age<18)return {action:a.group==='鸟类'?'筑巢':'繁殖'}
  const n=noise(key,tick)
  if(g.young&&n<.26)return {action:'育幼'}
  if(a.name==='萤火虫'&&d.night)return {action:'荧光飞舞'}
  if(a.sprite==='bee'&&c.flowers)return {action:'授粉'}
  if((a.name==='灰狼'||a.name==='郊狼')&&d.night&&n<.32)return {action:'夜嚎'}
  if((a.name==='棕熊'||a.name==='欧亚水獭')&&g.routes.some(r=>r.water)&&n<.44)return {action:'河边捕鱼'}
  if(a.sprite==='dolphin'&&c.kind==='water'&&n<.45)return {action:'跃水'}
  if((a.name==='大红鹳'||a.name==='丹顶鹤')&&c.kind==='water'&&n<.36)return {action:'涉水栖息'}
  const rival=near.find(v=>v.a.name===a.name&&v.key!==key&&distance(c,v.c)<a.range)
  if(rival&&a.social===1)return {action:'巡护领地',other:rival.c}
  if(n<.14)return {action:'休息'}
  if(n<.34&&a.group==='爬行动物'&&!d.night&&c.kind!=='water'&&!rains(d.sky))return {action:'晒太阳'}
  if(n<.38&&['hare','fox','crab'].includes(a.sprite))return {action:'挖洞'}
  if(n<.49&&c.kind!=='water'&&g.routes.some(r=>r.water))return {action:'饮水'}
  if(n<.62&&flying(a))return {action:'飞行'}
  if(n<.67&&c.kind==='water'&&a.speed)return {action:'游泳'}
  if(n<.74&&['goat','panda','lizard'].includes(a.sprite))return {action:'攀爬'}
  return {action:'觅食'}
}
function journey(g:Group,plan:ReturnType<typeof intent>,tick:number){
  const {action,other}=plan
  if(['睡觉','冬眠','育幼','休息','晒太阳','挖洞','求偶','筑巢','繁殖','夜嚎','涉水栖息'].includes(action))return [g.c]
  const score=({end,water,path}:Group['routes'][number])=>{
    if(other)return distance(end,other)*(action==='避险'||action==='巡护领地'?1:-1)
    if(action==='饮水'||action==='河边捕鱼')return water?1:0
    if(action==='迁徙')return end.y*(new Date(tick*30000).getMonth()<6?-1:1)
    if(action==='攀爬')return end.height+(end.kind==='tree'?2:0)
    const food=g.a.diet==='植食'?end.cover:end.moisture
    return noise(g.key+tick,coordinate(end.x,end.y))+path.length*.06+food
  }
  let best=g.routes[0],value=score(best)
  for(const r of g.routes){
    const s=score(r)
    if(s>value){best=r;value=s}
  }
  return best.path
}
function position(g:Group,trip:NonNullable<Group['trip']>,time:number){
  const {path,action}=trip
  const phase=(time%30000)/1000
  const step=Math.min(path.length-1,Math.min(phase,30-phase)*g.a.speed*(action==='避险'?2:1))
  const i=Math.floor(step),u=path[i],v=path[i+1]??u
  const between=(a:number,b:number)=>a+(b-a)*(step-i)
  const x=between(u.x,v.x),y=between(u.y,v.y),height=between(u.height,v.height)
  return {x,y,height,swims:u.kind==='water',moving:u!==v,mirror:phase>15?u.x<v.x:u.x>v.x}
}
export type Encounter=ReturnType<typeof position>&Family&{action:string}
export function ecology(seed:number,read:Sample){
  const groups=new Map<string,Group|undefined>()
  let revision=''
  return (w:Clock,bounds:number[])=>{
    const d=calendar(w)
    const key=[d.day,Math.floor(d.hour*4),d.sky].join('/')
    if(revision!==key){groups.clear();revision=key}
    const [l,t,r,b]=bounds,visible:Group[]=[],result:Encounter[]=[]
    for(let y=Math.floor(t/rangeSize)-2;y<=Math.floor(b/rangeSize)+2;y++)for(let x=Math.floor(l/rangeSize)-2;x<=Math.floor(r/rangeSize)+2;x++){
      const id=x+','+y
      if(!groups.has(id)){
        const g=settle(seed,read,d,x,y)
        if(groups.size>=196)groups.delete(groups.keys().next().value!)
        groups.set(id,g?{...g,routes:reachable(g,read,d)}:undefined)
      }
      const group=groups.get(id)
      if(group)visible.push(group)
    }
    for(const g of visible){
      const {x,y}=g.c
      if(x<l-7||x>r+7||y<t-7||y>b+7)continue
      const time=(w.clock?.paused?w.time:d.real)+Math.floor(noise(g.key,101)*30000),tick=Math.floor(time/30000)
      if(g.trip?.tick!==tick){
        const near=visible.filter(n=>n!==g&&distance(n.c,g.c)<=rangeSize&&
          (n.c.kind===g.c.kind||flying(n.a)||flying(g.a)))
        const plan=intent(g,daylight(d,y),near,tick)
        g.trip={tick,path:journey(g,plan,tick),action:plan.action}
      }
      result.push({...g,...position(g,g.trip,time),action:g.trip.action})
    }
    return result
  }
}
