import {noise,rules} from './worldClimate'
import {person,firm,office,stock,transfer,adjust,record,shopOpen,type Good,type Civic} from './worldLedger'
import {personName} from './worldPopulation'
import type {Network} from './worldCivilization'
import type {Society} from './worldSociety'
import type {World} from './companionWorld'

const cultures=[
  {dialect:'港湾话',greeting:'顺潮呀',festival:'归帆节',date:615,food:'鱼',dish:'海盐烤鱼',cloth:'帆布',tint:'#427c9d',tale:'老船灯能为雾里归来的小船指路'},
  {dialect:'山地话',greeting:'山道平安',festival:'开山会',date:909,food:'粮食',dish:'烤麦饼',cloth:'毛呢',tint:'#954638',tale:'翻过第三道山脊，石头会唱歌'},
  {dialect:'林乡话',greeting:'林风好',festival:'护林日',date:412,food:'果蔬',dish:'山果羹',cloth:'麻布',tint:'#537555',tale:'第一棵老树下藏着春天的种子'},
  {dialect:'溪谷话',greeting:'禾苗好呀',festival:'尝新会',date:923,food:'粮食',dish:'新米饭',cloth:'棉布',tint:'#b47433',tale:'第一粒谷种来自衔穗飞来的白鸟'}
] as const
export function culture(map:Network,i:number){
  const t=map.towns[i]
  return cultures[t.harbor?0:t.ore>t.soils?1:t.resource>t.soils?2:3]
}
export function localFestival(map:Network,i:number,day:number){
  const c=culture(map,i),date=new Date(day*86400000)
  return (date.getUTCMonth()+1)*100+date.getUTCDate()===c.date?c.festival:''
}
const pastimes=[
  ['阅读','图书馆','读完一本地方志'],['远足','公园','结识邻里'],['观星','公园','辨认星座'],
  ['戏剧','剧院','看一场戏'],['园艺','农场','学习育苗'],['烘焙','面包店','尝遍当地面包']
]
export type DailyLife={wear:number;winter:boolean;radio:number;comfort:number;visits:number;met:number;bond:number;last:number}
export function interests(b:Civic,key:number){
  const life=b.lives?.[key],worker=b.workers[key]
  const [hobby,place,aim]=pastimes[Math.floor(noise(key,453)*pastimes.length)]
  const personality=(worker?.[8]??50)>65?'外向':(worker?.[8]??50)<35?'内敛':'随和'
  const goal=(life?.comfort??60)<35?'改善生活':(life?.visits??0)<3?aim:'和朋友分享'+hobby
  return {hobby,place,goal,personality,early:noise(key,96)<.5}
}
export function validLives(b:Civic){
  if(b.lives===undefined)return true
  const lives=b.lives
  return !!lives&&!Array.isArray(lives)&&typeof lives==='object'&&Object.keys(lives).length<=rules.population.limit&&
    Object.entries(lives).every(([key,a])=>/^\d+$/.test(key)&&b.workers[+key]&&a&&typeof a.winter==='boolean'&&
      [a.wear,a.radio,a.comfort,a.bond].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100)&&
      [a.visits,a.last].every(n=>Number.isSafeInteger(n)&&n>=0)&&Number.isSafeInteger(a.met)&&a.met>=-1)
}
function purchase(s:Society,i:number,key:number,k:Good,price:number,payer?:string){
  const b=s.civic!,r=b.regions[i],from=payer??person(key)
  if(!shopOpen(r)||!stock(s,i,k)||b.cash[from]<price+r.price*2)return false
  if(!transfer(b,from,firm(i,2),price,'零售'))return false
  if(!adjust(s,i,{[k]:-1}))return false
  const wholesale=Math.max(1,Math.floor(price*.6))
  const supplier=k==='成品'?firm(i,1):firm(i,0)
  transfer(b,firm(i,2),supplier,wholesale,'采购')
  return true
}
function guardianAccount(s:Society,key:number,parent:number,town:number){
  const rows=s.registry!.rows
  const parents=[parent,s.registry!.coParents?.[key]].filter((id):id is number=>id!==undefined&&id>=0)
  for(const id of parents){
    if(rows.some(r=>r[0]===id&&r[5]>=0&&r[3]===town))return person(id)
  }
  return office(town)
}
export function householdDay(map:Network,s:Society,season:number){
  const b=s.civic!,lives=b.lives??={}
  const adultDays=rules.population.adult*rules.population.yearDays
  for(const [key,born,,i,parent,health] of s.registry!.rows){
    if(health<0||b.visitors?.[key]||b.lines.some(l=>l.riders.includes(key)))continue
    const custom=culture(map,i),r=b.regions[i],worker=b.workers[key]
    const a=lives[key]??={wear:10,winter:season===3,radio:0,comfort:60,visits:0,met:-1,bond:0,last:0}
    const minor=s.day-born<adultDays
    const cold=season===3,holiday=localFestival(map,i,s.day)
    const worn=a.wear>=80||a.winter!==cold
    const payer=minor?guardianAccount(s,key,parent,i):person(key)
    if(s.day%3===key%3)a.wear=Math.min(100,a.wear+(cold&&!a.winter?3:1))
    if(a.radio&&s.day%7===key%7)a.radio--
    if(worn&&purchase(s,i,key,'成品',cold?7:4,payer)){
      a.wear=0;a.winter=cold
      if(!adjust(s,i,{废料:1}))r.pollution++
      record(b,i,personName(key)+' 换上了'+custom.cloth+(cold?'夹袄':'便衣'))
    }else if(!minor&&!a.radio&&r.upkeep?.signal&&purchase(s,i,key,'成品',10)){
      a.radio=100
      record(b,i,personName(key)+' 买了一台收音机')
    }
    const dinner=(holiday||key%7===s.day%7)&&purchase(s,i,key,custom.food,r.price,payer)
    if(dinner&&holiday)record(b,i,holiday+' · '+personName(key)+' 家做了'+custom.dish)
    const shift=b.attendance?.work[key],fatigue=Math.max(0,(shift?.[2]??0)-8)
    const funds=b.cash[payer]??0
    const target=55+Math.min(20,funds/6)+r.tech-r.outages*9-(worn?14:0)-(health>s.day?16:0)-fatigue
    a.comfort=Math.max(0,Math.min(100,Math.round((9*a.comfort+target)/10)+(dinner?4:0)))
    if(s.day%30===key%30&&!minor)
      worker[8]=Math.min(100,Math.max(0,worker[8]+(a.comfort>65?1:a.comfort<40?-1:0)))
  }
}
export function experience(w:World,people:{key:number;town:number;p:number;inside?:number;alive:boolean;task:string}[]){
  const b=w.society.civic!
  for(const a of people){
    const life=b.lives?.[a.key]
    if(!a.alive||!life||life.last===b.day)continue
    const other=people.find(n=>n.alive&&n.key!==a.key&&n.inside===a.inside&&n.p===a.p)
    const leisure=a.inside!==undefined&&a.task.startsWith('爱好')
    if(!other&&!leisure)continue
    if(leisure||new Date(w.time).getHours()>=18)life.last=b.day
    if(leisure){
      life.visits++
      life.comfort=Math.min(100,life.comfort+3)
      if(life.visits%3===0)b.workers[a.key][1]=Math.min(9,b.workers[a.key][1]+1)
    }
    if(other){
      life.bond=life.met===other.key?Math.min(100,life.bond+3):1
      life.met=other.key
      const i=people.indexOf(a)
      if(other===people[(i+1)%people.length])w.society.bonds[i]=Math.min(1000,w.society.bonds[i]+3)
      if(life.bond===1)record(b,a.town,personName(a.key)+' 遇见了'+personName(other.key))
    }
  }
}
