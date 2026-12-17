export const scenes = {
  laptop: '敲电脑', glass: '等沙漏', papers: '整理纸张', badge: '出错擦汗',
  token: '吃方糖', purse: '数金币', fish: '胸牌小鱼',
  shy: '害羞捂脸', float: '悬空蹬脚', knock: '敲玻璃', mirror: '照镜子', dance: '脚蹼舞',
  yawn: '伸懒腰', doze: '打瞌睡', biscuit: '偷吃鱼饼', cone: '冰淇淋', hawthorn: '糖葫芦',
  fan: '摇扇纳凉', moon: '吃月饼', car: '小汽车', top: '转陀螺', gaming: '玩掌机',
  shuttle: '踢毽子', balloon: '吹气球', kite: '放风筝', card: '纸牌变鱼', dove: '礼帽变鸽', ghost: '小幽灵'
} as const
export type Scene = keyof typeof scenes
export const sceneIds = Object.keys(scenes) as Scene[]
export const isScene = (value?:string):value is Scene => !!value && Object.prototype.hasOwnProperty.call(scenes,value)
export const snacks:Scene[] = ['biscuit','cone','hawthorn','moon']
export const toys:Scene[] = ['car','top','gaming','shuttle','balloon','kite','card','dove','ghost']
const minute=60_000
function pick<T>(list:T[],random:number){return list[Math.floor(random*list.length)]}
export function chatScene(text:string,random:number):Scene|undefined {
  const s=text.trim()
  if(!s || s.length>64 || /不要|别|取消|停止|不用|不想|代码|实现|提示词|动画文件/.test(s))return
  if(/^(?:帮我|请|看看|查一下|查询|当前|现在|我的|还剩|剩余|还有|多少|查查|看下|[Cc]odex|\s)*(?:额度|[Tt]oken)(?:还剩|剩下|剩余|有|还有|多少|吗|呢|了|[?？!！\s])*$/u.test(s))return 'purse'
  if(/魔术/.test(s))return random<.5?'card':'dove'
  if(/跳个?舞|蹦迪/.test(s))return 'dance'
  if(/可爱|喜欢你|辛苦了|好乖/.test(s))return 'shy'
  if(/漂亮|美美|照.*镜子/.test(s))return 'mirror'
  if(/鬼故事|幽灵/.test(s))return 'ghost'
  if(/瞌睡|睡觉|晚安/.test(s))return 'doze'
  if(/困了|困吗|累了|哈欠/.test(s))return 'yawn'
  if(/热啊|好热|扇风|纳凉/.test(s))return 'fan'
  if(/偷吃|鱼饼/.test(s))return 'biscuit'
  if(/在干嘛|在做什么|陪我玩/.test(s))return pick(toys,random)
  return sceneIds.find(k=>s.includes(scenes[k]))
}

export function petReaction(count:number,affection:number,random:number){
  if(count>=5)return 'annoyed'
  if(count>=3 || (count===2 && affection>=80 && random<.45))return 'shy'
  return count===2?'happy':'pat'
}

export interface QuotaWindow {remainingPercent:number;resetsAt:number|null}
export type QuotaSnapshot={fiveHours:QuotaWindow|null;weekly:QuotaWindow|null}
export class QuotaAlerts {
  private seen=new Map<string,number>()
  accept(value:QuotaSnapshot){
    let alert=false
    for(const key of ['fiveHours','weekly'] as const){
      const w=value?.[key]
      if(!w||!Number.isFinite(w.remainingPercent)||w.remainingPercent<0||w.remainingPercent>100)continue
      const id=key+'-'+w.resetsAt,level=[5,10,20].find(limit=>w.remainingPercent<=limit)
      if(!level){this.seen.delete(id);continue}
      if(level<(this.seen.get(id)??100)){this.seen.set(id,level);alert=true}
    }
    return alert
  }
}

// Only genuine work -> end transitions can produce a filing scene.
export class WorkScenes {
  status='idle'
  private began=-1
  private typedSince=0
  private tokenAt=0
  private filing=false
  private failed=false
  private lastError=-Infinity
  private showError=false
  private nextToken=0
  private reward:Scene='papers'
  update(status:string,now:number,random:number){
    if(status!==this.status){
      const wasBusy=['working','waiting','toolError'].includes(this.status)
      if(status==='working'){
        this.typedSince=now
        if(!wasBusy||this.began<0){
          this.began=now;this.failed=false;this.nextToken=now+3*minute
        }
      }
      this.filing=status==='ended' && wasBusy && this.began>=0 && now-this.began>=30000
      this.reward=!this.failed && now-this.began>=5*minute && random<.2?'fish':'papers'
      if(status==='toolError'){
        this.failed=true
        this.showError=now-this.lastError>=30000
        if(this.showError)this.lastError=now
      }
      if(!['working','waiting','toolError'].includes(status))this.began=-1
      this.tokenAt=0
      this.status=status
    }
    if(status==='working' && now>=this.nextToken && now-this.typedSince>3000){
      this.tokenAt=now;this.nextToken=now+10*minute
    }
  }
  current(now:number){
    if(this.status==='working' && now-this.typedSince>=3000)return this.tokenAt && now-this.tokenAt<8000?'token':'laptop-loop'
    if(this.status==='waiting')return 'glass-loop'
    if(this.status==='toolError'&&this.showError)return 'badge-loop'
    if(this.filing)return this.reward
  }
}

interface Context {
  energy:number; hunger:number; mood:number; idleSeconds:number; afterWork:boolean
  rhythm:'calm'|'balanced'|'lively'; play:boolean
}
const lunar = new Intl.DateTimeFormat('en-u-ca-chinese',{month:'numeric',day:'numeric'})
export function nearMoonFestival(d:Date){
  const parts=lunar.formatToParts(d)
  const get=(name:string)=>Number(parts.find(p=>p.type===name)?.value)
  return get('month')===8 && Math.abs(get('day')-15)<=1
}
export class Leisure {
  private recent:Scene[]=[]
  private last=new Map<Scene,number>()
  private due=[0,0,0]
  private date=''
  private daily=new Map<Scene,number>()
  private quietUntil=0
  private day(now:number){
    const date=new Date(now).toDateString()
    if(this.date!==date){this.daily.clear();this.date=date}
  }
  record(id:Scene,now:number){
    this.day(now)
    this.last.set(id,now)
    this.daily.set(id,(this.daily.get(id)??0)+1)
    this.recent=[id,...this.recent].slice(0,5)
    this.quietUntil=now+2*minute
  }
  dueScene(now:number,c:Context,rng:()=>number):Scene|undefined {
    if(now<this.quietUntil || c.idleSeconds>300)return
    const d=new Date(now),h=d.getHours(),month=d.getMonth()+1
    const factor=c.rhythm==='calm'?2:c.rhythm==='lively'?.7:1
    const ranges=[[2,3],[5,7],[20,20]]
    const schedule=(i:number)=>now+(ranges[i][0]+rng()*ranges[i][1])*factor*minute
    if(!this.due[0]){this.due=ranges.map((_,i)=>schedule(i));return}
    if(now<Math.min(...this.due))return
    this.day(now)
    const weekend=[0,6].includes(d.getDay()),summer=month>=6&&month<=9
    const available=(id:Scene)=>{
      const minutes=id==='yawn'?50:id==='doze'?20:30
      if((this.recent.includes(id)&&now-(this.last.get(id)??0)<60*minute)||now-(this.last.get(id)??-Infinity)<minutes*minute)return false
      const limit=id==='cone'||id==='moon'?2:id==='hawthorn'?1:Infinity
      return (this.daily.get(id)??0)<limit
    }
    const daily:Scene[]=[],games:Scene[]=[],rare:Scene[]=[]
    if(h>=7)daily.push('mirror','yawn')
    if(h>=22||h<7||c.energy<45||c.idleSeconds>120||h===13)daily.push('doze')
    if(c.hunger>70)daily.push('biscuit')
    if(summer&&h>=12&&h<=18)daily.push('fan','cone')
    if((month===12||month<3)&&h>=12&&h<21)daily.push('hawthorn')
    if(nearMoonFestival(d))daily.unshift('moon')
    if(h>=7&&h<23&&c.energy>=40){
      games.push('car','top')
      if(h>=18||weekend||c.afterWork)games.push('gaming','gaming')
      if(c.energy>=65&&c.mood>=55)games.push('shuttle','balloon')
      if(h<18&&(weekend||month>=3&&month<=5))games.push('kite')
      if(c.mood>=60||c.play)rare.push('card','dove')
    }
    if(h>=20||h<1||(month===10&&d.getDate()===31))rare.push('ghost')
    for(const i of [2,1,0]){
      if(now<this.due[i])continue
      this.due[i]=schedule(i)
      const pool=[daily,games,rare][i].filter(available)
      if(pool.length && (h>=7||rng()<.2)){
        const id=pick(pool,rng())
        this.record(id,now)
        return id
      }
    }
  }
}
