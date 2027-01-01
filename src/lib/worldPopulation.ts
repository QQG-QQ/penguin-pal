import {adjust,firm,office,person,sectorRole,stock,transfer} from './worldLedger'
import {trades as specialties} from './worldTrades'
import {rules} from './worldClimate'
import {noise} from './worldMap'
import {neighbors,trades} from './worldRegions'
import {service} from './worldTown'
import type {Network} from './worldCivilization'
import type {Society} from './worldSociety'

// Compact rows keep individual identities, including non-featured residents, in the shared save.
type Life=[id:number,born:number,origin:number,town:number,parent:number,illUntil:number]
type Memorial=[id:number,born:number,origin:number,town:number,parent:number,died:number,visits:number]
type Pregnancy=[mother:number,father:number,due:number,town:number]
export type Registry={coParents?:Record<number,number>;pregnancies?:Pregnancy[];marriages?:[number,number][];next:number;rows:Life[];births:number;deaths:number;memorials:Memorial[]}
const {population:cfg}=rules
const gestationDays=270
const named=neighbors.length
const ageAt=(row:Life,day:number)=>Math.floor((day-row[1])/cfg.yearDays)
const nameFirst='松云南小飞青晴谷海夕兰朝杉星沙春林苏叶陆顾江周沈许程白夏秋冬温宁安方景清岚溪竹梅荷柳桑柏桐枫霜露云霞初明远朗怀知乐书锦悠'
const nameLast='远桥川溪宁兰花叶秋风玉月雪河树林舟帆原野山泉汀洲烟波澄光晴昼微澜疏影青崖竹韵松涛寒汀落雁星移清欢嘉木令仪景行安澜知微归舟'
const nameSurnames='林苏叶陆顾江周沈许程白夏温宁安方'
const twoCharNames:string[]=(()=>{
  const taken=new Set(neighbors),first=[...new Set([...nameFirst])],last=[...new Set([...nameLast])],pool:string[]=[]
  for(const a of first){
    for(const b of last){
      if(a===b)continue
      const full=a+b
      if(!taken.has(full)){
        taken.add(full)
        pool.push(full)
      }
    }
  }
  return pool
})()
function coprimeStep(size:number,preferred:number){
  const gcd=(a:number,b:number):number=>b?gcd(b,a%b):a
  let step=preferred%size||1
  while(gcd(step,size)!==1)step=(step+1)%size||1
  return step
}
const twoCharStep=coprimeStep(twoCharNames.length,1973)
export function personName(id:number){
  if(id<named)return neighbors[id]
  const index=id-named,total=twoCharNames.length
  if(index<total)return twoCharNames[(index*twoCharStep+137)%total]
  const extra=index-total,surnames=[...nameSurnames]
  const slot=extra%total,round=Math.floor(extra/total)
  const base=twoCharNames[(slot*twoCharStep+521)%total]
  const choices=surnames.filter(s=>s!==base[0])
  return choices[(round+slot)%choices.length]+base
}
export function startRegistry(seed:number,s:Society){
  const rows:Life[]=[]
  function add(town:number,known:boolean){
    const id=rows.length
    const years=known&&id<21?19+noise(seed+41,id)*43:noise(seed+37,id)*87
    rows.push([id,s.day-Math.floor(years*cfg.yearDays),town,town,-1,0])
  }
  for(const town of s.homes)add(town,true)
  for(const [i,c] of s.counts.entries()){
    const assigned=s.homes.filter(n=>n===i).length
    c.people=Math.max(c.people,assigned)
    for(let n=assigned;n<c.people;n++)add(i,false)
  }
  return {next:rows.length,rows,births:0,deaths:0,memorials:[]} satisfies Registry
}
export function profile(s:Society,slot:number){
  const row=s.registry!.rows[slot]
  const [key,,origin,,parent,until]=row,age=ageAt(row,s.day)
  const role=age<6?'幼儿':age<cfg.adult?'学生':age>=cfg.retire?'退休居民':
    trades[key<named?key:Math.floor(noise(origin+353,key)*trades.length)]
  const profession=role==='草药师'&&key>=named&&key%2?'医生':role
  const job=s.civic?.workers[key]
  const district=s.civic?.regions[row[3]],specialty=specialties[district?.industry?.staff.indexOf(key)??-1]
  let current=profession
  if(job&&age>=cfg.adult&&age<cfg.retire){
    current=specialty?.sector===job[0]?specialty.name:sectorRole(job[0],key,profession)
    if(!specialty&&district?.industry&&['木匠','铁匠'].includes(current))current=job[0]===2?'商人':'工人'
  }
  return {key,age,origin,parent,role:current,name:personName(key),alive:until>=0,sick:until>s.day}
}
export function censusByAge(s:Society){
  const totals=s.counts.map(()=>({young:0,adult:0,old:0,sick:0}))
  for(const row of s.registry!.rows){
    if(row[5]<0)continue
    const c=totals[row[3]],age=ageAt(row,s.day)
    if(age<cfg.adult)c.young++
    else if(age>=cfg.retire)c.old++
    else c.adult++
    if(row[5]>s.day)c.sick++
  }
  return totals
}
export function validRegistry(s:Society){
  const book=s.registry
  if(!book||!Array.isArray(book.rows)||book.rows.length<named||book.rows.length>cfg.limit||
    !Array.isArray(book.memorials)||book.memorials.length>cfg.memorials||
    ![book.next,book.births,book.deaths].every(n=>Number.isSafeInteger(n)&&n>=0))return false
  if(book.coParents!==undefined&&(!book.coParents||typeof book.coParents!=='object'||Array.isArray(book.coParents)||
    Object.keys(book.coParents).length>cfg.limit||Object.entries(book.coParents).some(([child,parent])=>
      !/^\d+$/.test(child)||+child>=book.next||!Number.isSafeInteger(parent)||parent<0||parent>=+child)))return false
  if(book.pregnancies!==undefined){
    const mothers=new Set<number>()
    if(!Array.isArray(book.pregnancies)||book.pregnancies.length>cfg.limit)return false
    for(const p of book.pregnancies){
      if(!Array.isArray(p)||p.length!==4||!p.every(Number.isSafeInteger))return false
      const [mother,father,due,town]=p
      if(mother<0||mother>=book.next||father<0||father>=book.next||mother===father||mothers.has(mother)||
        !s.counts[town]||due<0||due>s.day+300)return false
      mothers.add(mother)
    }
  }
  if(book.marriages!==undefined){
    const wed=new Set<number>()
    if(!Array.isArray(book.marriages)||book.marriages.length>cfg.limit)return false
    for(const m of book.marriages){
      if(!Array.isArray(m)||m.length!==2||!m.every(Number.isSafeInteger))return false
      const [a,b]=m
      if(a<0||a>=book.next||b<0||b>=book.next||a===b||wed.has(a)||wed.has(b))return false
      wed.add(a);wed.add(b)
    }
  }
  const ids=new Set<number>(),counts=s.counts.map(()=>0)
  const valid=(row:number[],len:number)=>Array.isArray(row)&&row.length===len&&row.every(Number.isSafeInteger)&&
    row[0]>=0&&row[0]<book.next&&row[1]<=s.day&&row[1]>=-50000&&!!s.counts[row[2]]&&!!s.counts[row[3]]&&
    row[4]>=-1&&row[4]<row[0]
  for(const [slot,row] of book.rows.entries()){
    if(!valid(row,6)||ids.has(row[0])||row[5]<-1||row[5]>s.day+30||
      (slot<named?row[3]!==s.homes[slot]:row[5]===-1))return false
    ids.add(row[0])
    if(row[5]>=0)counts[row[3]]++
  }
  return counts.every((n,i)=>n===s.counts[i].people)&&book.memorials.every(e=>valid(e,7)&&e[5]>=e[1]&&e[5]<=s.day&&e[6]>=0)
}
type MedCapacity={beds:number;staff:number;power:boolean;level:number;treated:number}
function medicalCapacities(map:Network,s:Society,away:Set<number>,civ?:import('./worldCivData').CivState):MedCapacity[]{
  const caps:MedCapacity[]=s.counts.map((town,i)=>{
    const plan=map.layout.districts[i]
    const clinic=service(plan,town,'诊所'),hospital=service(plan,town,'医院')
    const tc=civ?.towns[i]
    // Honor grid hospital priority power protection during citywide blackouts!
    const power=tc?.grid!==undefined?tc.grid.hospitalPowered:(s.civic?.regions[i]?.upkeep?.power!==false)
    const effHospital=power?hospital:Math.min(hospital,1)
    return {beds:clinic*3+effHospital*6,staff:0,power,level:clinic+2*effHospital,treated:0}
  })
  for(const [slot,row] of s.registry!.rows.entries()){
    if(row[5]<0||row[5]>s.day||away.has(row[0])||s.civic?.visitors?.[row[0]])continue
    const role=profile(s,slot).role
    if(role==='医生'||role==='草药师')caps[row[3]].staff++
  }
  return caps
}
export function receiveTreatment(s:Society,townIdx:number,residentId:number,cap:MedCapacity|undefined){
  if(!cap||cap.level<=0)return 0
  if(!s.civic)return cap.level
  const maxPatients=Math.min(cap.beds,cap.staff*4)
  if(cap.staff<=0||cap.treated>=maxPatients)return 0
  if(stock(s,townIdx,'药材')<=0)return 0
  const fee=cap.level>=2?2:1
  const payer=person(residentId),hospitalAcc=firm(townIdx,3)
  // Self-pay goes to public hospital account (firm 3); indigent municipal medical aid pays an active local medic
  // or local medicine supplier (firm 2), NEVER self-transferring office(i)===firm(i,3)!
  let paid=transfer(s.civic,payer,hospitalAcc,fee,'医疗')
  if(!paid){
    const away=passengersAway(s)
    const medicRow=s.registry?.rows.find((row,slot)=>
      row[3]===townIdx&&row[0]!==residentId&&row[5]>=0&&row[5]<=s.day&&!away.has(row[0])&&!s.civic?.visitors?.[row[0]]&&
      (profile(s,slot).role==='医生'||profile(s,slot).role==='草药师')&&s.civic?.cash[person(row[0])]!==undefined
    )
    const aidRecipient=medicRow?person(medicRow[0]):firm(townIdx,2)
    paid=transfer(s.civic,office(townIdx),aidRecipient,fee,'医疗救助')
  }
  if(!paid)return 0
  if(!adjust(s,townIdx,{药材:-1}))return 0
  cap.treated++
  return cap.level
}
function health(map:Network,s:Society,row:Life,sickRate=0,medCap?:MedCapacity){
  const [id,,,home,,until]=row,age=ageAt(row,s.day)
  const i=s.civic?.visitors?.[id]?.town??home,town=s.counts[i]
  const life=s.civic?.lives?.[id],outages=s.civic?.regions[i].outages??0
  const sewage=(s.civic?.regions[i].upkeep?.sewage??0)>70?1.3:1
  const poll=s.civic?.regions[i].pollution??0
  const smog=poll>=35?1+Math.min(0.85,(poll-30)/75):1
  const contagion=sickRate>.08?1+Math.min(1,(sickRate-.08)*4):1
  const shortage=s.civic?.regions[i].food?.pressure
  const hunger=shortage===undefined?(town.stores<15?1.8:1):1+Math.min(4,shortage/30)
  const hazard=(town.event==='洪水'?2:1)*hunger*(1+outages*.15+(life&&life.comfort<35?.35:0))
  const sick=until>s.day
  const care=sick?receiveTreatment(s,i,id,medCap):0
  const risk=(.0015+.008*Math.exp((age-60)/10)+(sick?.13:0))*hazard/(cfg.yearDays*(1+care*.09))
  if(age>=111||noise(map.seed+id*457,s.day)<risk)return '去世'
  if(until===s.day){row[5]=0;return '康复'}
  if(!sick&&noise(map.seed+id*317,s.day+13)<cfg.illness*hazard*sewage*smog*contagion*(age>=cfg.retire?1.7:1)){
    const initCare=receiveTreatment(s,i,id,medCap)
    row[5]=s.day+Math.max(2,5+Math.floor(noise(id,s.day)*8)-initCare)
    return '生病'
  }
  if(age!==ageAt(row,s.day-1))return age===cfg.adult?'成年':age===cfg.retire?'退休':''
  return ''
}
function retireIdentity(s:Society,i:number,visits?:number[],census?:{births:number;deaths?:number}[]){
  const book=s.registry!,person=book.rows[i]
  const [key,born,origin,town,parent]=person
  if(s.civic?.visitors)delete s.civic.visitors[key]
  if(book.coParents)delete book.coParents[key]
  if(book.pregnancies)book.pregnancies=book.pregnancies.filter(p=>p[0]!==key)
  if(!s.civic&&book.marriages)book.marriages=book.marriages.filter(([a,b])=>a!==key&&b!==key)
  book.deaths++;s.counts[town].people--
  if(census?.[town])census[town].deaths=(census[town].deaths??0)+1
  book.memorials.push([key,born,origin,town,parent,s.day,i<named?visits?.[i]??0:0])
  if(book.memorials.length>cfg.memorials)book.memorials.shift()
  if(i>=named){book.rows.splice(i,1);return}
  person[5]=-1
  s.bonds[i]=0;s.bonds[(i+named-1)%named]=0
  if(visits)visits[i]=0
}
function fillHouseholds(s:Society){
  const rows=s.registry!.rows
  for(let i=0;i<named;i++){
    if(rows[i][5]>=0)continue
    const local=(r:Life,j:number)=>j>=named&&r[3]===s.homes[i]
    let next=rows.findIndex((r,j)=>local(r,j)&&r[4]===rows[i][0])
    if(next<0)next=rows.findIndex(local)
    if(next>=0)rows[i]=rows.splice(next,1)[0]
  }
}
export function passengersAway(s:Society){
  return new Set(s.civic?.lines.flatMap(l=>l.guests?l.riders.concat(l.guests):l.riders))
}
export function vitalDay(map:Network,s:Society,visits?:number[],census?:{births:number;deaths?:number}[],couples:[number,number][]=[],civ?:import('./worldCivData').CivState){
  const book=s.registry!,parents:Life[][]=s.counts.map(()=>[]),news:string[]=[]
  const away=passengersAway(s)
  const medCaps=medicalCapacities(map,s,away,civ)
  const sickCounts=s.counts.map(()=>0)
  for(const row of book.rows)if(row[5]>s.day)sickCounts[row[3]]++
  for(let i=book.rows.length-1;i>=0;i--){
    const row=book.rows[i],town=row[3]
    if(row[5]<0||away.has(row[0]))continue
    const rate=sickCounts[town]/Math.max(1,s.counts[town].people)
    const event=health(map,s,row,rate,medCaps[s.civic?.visitors?.[row[0]]?.town??town])
    if(event&&(event==='去世'||i<named))news.push(map.towns[town].name+'的'+personName(row[0])+event)
    if(event==='去世'){retireIdentity(s,i,visits,census);continue}
    const age=ageAt(row,s.day)
    if(age>=20&&age<=44&&row[5]<=s.day&&!s.civic?.visitors?.[row[0]])parents[town].push(row)
  }
  const aliveIds=new Set(book.rows.filter(r=>r[5]>=0).map(r=>r[0]))
  if(book.marriages?.length){
    book.marriages=book.marriages.filter(([a,b])=>
      (aliveIds.has(a)||!!s.civic?.workers[a])&&(aliveIds.has(b)||!!s.civic?.workers[b])&&(aliveIds.has(a)||aliveIds.has(b))
    )
  }
  const activeMarriages=book.marriages?.filter(([a,b])=>aliveIds.has(a)&&aliveIds.has(b))??[]
  const allCouples:[number,number][]=activeMarriages.length?[...couples,...activeMarriages]:couples
  const occupied=new Set(allCouples.flat())
  const canPair=(a:Life,b:Life,blocked:Set<number>)=>{
    if(blocked.has(a[0]))return false
    const left=[a[4],book.coParents?.[a[0]]].filter(v=>v!==undefined&&v>=0)
    const right=[b[4],book.coParents?.[b[0]]].filter(v=>v!==undefined&&v>=0)
    return a!==b&&!left.includes(b[0])&&!right.includes(a[0])&&!left.some(v=>right.includes(v))
  }
  const pickPair=(adults:Life[],townP:number,salt:number,blocked:Set<number>):[number,number]|undefined=>{
    const matched=allCouples.find(([a,b])=>{
      const x=adults.find(v=>v[0]===a),y=adults.find(v=>v[0]===b)
      return x&&y&&canPair(x,y,blocked)
    })
    if(matched)return matched
    const free=adults.filter(v=>!occupied.has(v[0])&&!blocked.has(v[0]))
    if(free.length<2)return
    const first=free[Math.floor(noise(townP,salt)*free.length)]
    const other=free.find(v=>canPair(first,v,blocked))
    return other?[first[0],other[0]]:undefined
  }
  // Natural whole-city marriage formation for unmarried unrelated working-age adults.
  if(s.day%15===0){
    const wedSet=new Set([...couples.flat(),...(book.marriages?.flat()??[])])
    for(const [i,adults] of parents.entries()){
      if(adults.length<4||s.counts[i].stores<20)continue
      const singles=adults.filter(v=>!wedSet.has(v[0]))
      if(singles.length<2||noise(map.towns[i].p+map.seed,s.day+79)>=0.22)continue
      const first=singles[Math.floor(noise(map.towns[i].p,s.day+83)*singles.length)]
      const other=singles.find(v=>v!==first&&Math.abs(ageAt(v,s.day)-ageAt(first,s.day))<=16&&canPair(first,v,new Set()))
      if(!other)continue
      const list=book.marriages??=[]
      list.push([first[0],other[0]])
      wedSet.add(first[0]);wedSet.add(other[0])
      occupied.add(first[0]);occupied.add(other[0])
    }
  }
  // Initialize ongoing pregnancies on first tick of a fresh or legacy save so living towns don't start with a 9-month birth drought.
  if(book.pregnancies===undefined){
    book.pregnancies=[]
    const seeded=new Set<number>()
    for(const [i,adults] of parents.entries()){
      const c=s.counts[i],t=map.towns[i]
      if(adults.length<2||c.stores<15)continue
      const chance=cfg.annualBirths*adults.length*3/cfg.yearDays*Math.min(1,c.stores/60)*Math.max(.05,1.8-c.people/t.capacity)
      for(let offset=0;offset<gestationDays;offset++){
        const due=s.day+offset
        if(noise(t.p+map.seed,due+31)>=chance)continue
        const pair=pickPair(adults,t.p,due,seeded)
        if(!pair)break
        seeded.add(pair[0])
        book.pregnancies.push([pair[0],pair[1],due,i])
      }
    }
  }
  // Deliver due pregnancies whose mothers are still alive and in town.
  if(book.pregnancies.length){
    const keep:Pregnancy[]=[]
    for(const preg of book.pregnancies){
      const [mother,father,due]=preg
      const mom=book.rows.find(r=>r[0]===mother&&r[5]>=0)
      if(!mom)continue
      if(due>s.day){keep.push([mother,father,due,mom[3]]);continue}
      const town=mom[3],c=s.counts[town],t=map.towns[town]
      if(away.has(mother)||s.civic?.visitors?.[mother]){
        if(s.day-due<20)keep.push([mother,father,due,town])
        continue
      }
      if(book.rows.length>=cfg.limit||c.stores<10)continue
      const key=book.next++
      const relatives=book.coParents??={}
      relatives[key]=father
      book.rows.push([key,s.day,town,town,mother,0])
      c.people++;book.births++
      if(census)census[town].births++
      news.push(t.name+'的'+personName(mother)+'家迎来了'+personName(key))
    }
    book.pregnancies=keep
  }
  const blocked=new Set<number>([
    ...book.pregnancies.map(p=>p[0]),
    ...book.rows.filter(r=>r[5]>=0&&s.day-r[1]<180&&r[4]>=0).map(r=>r[4])
  ])
  for(const [i,adults] of parents.entries()){
    const c=s.counts[i],t=map.towns[i]
    if(adults.length<2||book.rows.length>=cfg.limit||c.stores<15)continue
    const incoming=s.civic?.lines.reduce((n,l)=>n+(l.to===i?l.riders.length:0),0)??0
    if(incoming&&c.people+incoming>=t.capacity)continue
    const due=s.day+gestationDays
    const chance=cfg.annualBirths*adults.length*3/cfg.yearDays*Math.min(1,c.stores/60)*Math.max(.05,1.8-c.people/t.capacity)
    if(noise(t.p+map.seed,due+31)>=chance)continue
    const pair=pickPair(adults,t.p,due,blocked)
    if(!pair)continue
    blocked.add(pair[0])
    book.pregnancies.push([pair[0],pair[1],due,i])
  }
  fillHouseholds(s)
  return news
}
function eligibleRelocateIndices(s:Society,fromTown:number,limit:number){
  const book=s.registry
  if(!book||limit<=0||s.counts[fromTown].people<32)return []
  const b=s.civic,away=passengersAway(s)
  const pregnant=new Set(book.pregnancies?.map(p=>p[0])??[])
  const owners=new Set(b?.regions[fromTown]?.companies.map(co=>co.owner).filter(k=>k>=0)??[])
  const minorParents=new Set<number>()
  for(const r of book.rows){
    if(r[5]<0||s.day-r[1]>=cfg.adult*cfg.yearDays)continue
    if(r[4]>=0)minorParents.add(r[4])
    const co=book.coParents?.[r[0]]
    if(co!==undefined)minorParents.add(co)
  }
  const busyParties=new Set<string>()
  if(b){
    for(const c of b.contracts)if(c.state==='有效'||c.state==='违约'){busyParties.add(c.a);busyParties.add(c.b)}
    for(const c of b.cases)if(c.stage<8){busyParties.add(c.actor);busyParties.add(c.claimant)}
  }
  const indices:number[]=[]
  const maxTake=Math.min(limit,Math.max(0,s.counts[fromTown].people-28))
  for(let idx=book.rows.length-1;idx>=named&&indices.length<maxTake;idx--){
    const row=book.rows[idx],key=row[0],age=ageAt(row,s.day)
    if(row[3]!==fromTown||row[5]<0||row[5]>s.day||age<cfg.adult||age>=cfg.retire)continue
    if(away.has(key)||b?.visitors?.[key]||owners.has(key)||pregnant.has(key)||minorParents.has(key)||busyParties.has(person(key)))continue
    indices.push(idx)
  }
  return indices
}
export function canRelocateAdults(s:Society,fromTown:number,minRequired:number){
  return eligibleRelocateIndices(s,fromTown,minRequired).length>=minRequired
}
export function relocateAdults(s:Society,fromTown:number,limit:number,minRequired=1){
  const book=s.registry
  if(!book)return 0
  const indices=eligibleRelocateIndices(s,fromTown,limit)
  // Atomic guard: if fewer than minRequired eligible adults exist, abort cleanly with ZERO mutations!
  if(indices.length<minRequired)return 0
  const b=s.civic
  for(const idx of indices){
    const row=book.rows[idx],key=row[0]
    book.rows.splice(idx,1)
    s.counts[fromTown].people--
    if(book.coParents)delete book.coParents[key]
    if(book.marriages)book.marriages=book.marriages.filter(([a,b])=>a!==key&&b!==key)
    if(b){
      const old=person(key),dest=office(fromTown)
      if(b.cash[old])transfer(b,old,dest,b.cash[old],'迁移结算')
      for(const t of Object.values(b.titles)){
        if(t.owner===old)t.owner=dest
        if(t.user===old)t.user=dest
        if(t.manager===old)t.manager=dest
        if(t.tenant===old)t.tenant=''
      }
      for(const c of b.contracts){
        if(c.a===old)c.a=dest
        if(c.b===old)c.b=dest
      }
      for(const c of b.cases)if(c.claimant===old)c.claimant=dest
      delete b.knowledge.locals[key];delete b.workers[key];delete b.cash[old]
      if(b.lives)delete b.lives[key]
      if(b.paidHours)delete b.paidHours[key]
    }
  }
  return indices.length
}
export function resettleTownFrom(s:Society,fromTown:number,toTown:number,limit:number){
  const book=s.registry
  if(!book||fromTown===toTown||limit<=0||s.counts[fromTown].people<24)return 0
  const b=s.civic,away=passengersAway(s)
  const owners=new Set(b?.regions[fromTown]?.companies.map(co=>co.owner).filter(k=>k>=0)??[])
  let moved=0
  for(let idx=book.rows.length-1;idx>=named&&moved<limit&&s.counts[fromTown].people>18;idx--){
    const row=book.rows[idx],key=row[0],age=ageAt(row,s.day)
    if(row[3]!==fromTown||row[5]<0||row[5]>s.day||age<cfg.adult||age>=cfg.retire)continue
    if(away.has(key)||b?.visitors?.[key]||owners.has(key))continue
    row[3]=toTown
    s.counts[fromTown].people--;s.counts[toTown].people++
    if(b?.workers[key]){b.workers[key][0]=-1;b.workers[key][6]=b.workers[key][7]=0}
    moved++
  }
  return moved
}
export function applyWarCasualties(s:Society,town:number,limit:number,visits?:number[],census?:{births:number;deaths?:number}[]){
  const book=s.registry
  if(!book||limit<=0||!s.counts[town]?.people)return [] as {key:number;slot:number;wasFriend:boolean}[]
  const away=passengersAway(s)
  const fallen:{key:number;slot:number;wasFriend:boolean}[]=[]
  for(let i=book.rows.length-1;i>=0&&fallen.length<limit;i--){
    const row=book.rows[i]
    if(row[3]!==town||row[5]<0||away.has(row[0])||s.civic?.visitors?.[row[0]])continue
    const wasFriend=i<named&&(visits?.[i]??0)>0
    fallen.push({key:row[0],slot:i,wasFriend})
    retireIdentity(s,i,visits,census)
  }
  fillHouseholds(s)
  return fallen
}
export function migrate(s:Society,from:number,to:number,limit:number,busy?:Set<number>){
  if(from===to||limit<=0)return 0
  if(s.civic){
    const r=s.civic.regions[from],people=s.counts[from].people
    const away=s.civic.lines.reduce((n,l)=>n+(l.from===from&&!l.boarding?l.riders.length:0),0)
    const left=Math.min(limit,people)-away
    if(left>0&&(!r.relocation||r.relocation.until<s.day||limit>=people||r.relocation.to===to&&left>r.relocation.left))
      r.relocation={to,left,until:s.day+6,relief:!s.counts[to].people}
    return 0
  }
  const rows=s.registry!.rows,away=passengersAway(s)
  const eligible=(row:Life)=>row[3]===from&&!busy?.has(row[0])&&!away.has(row[0])&&
    row[5]>=0&&row[5]<=s.day&&ageAt(row,s.day)>=cfg.adult&&ageAt(row,s.day)<cfg.retire
  const id=s.moving?-1:rows.findIndex((r,i)=>i>1&&i<named&&i!==20&&eligible(r)&&s.homes.lastIndexOf(from)>i)
  if(id>=0)s.moving={id,to}
  let moved=0
  for(let i=named;i<rows.length&&moved<limit-Number(id>=0);i++){
    if(!eligible(rows[i]))continue
    rows[i][3]=to;moved++
  }
  s.counts[from].people-=moved;s.counts[to].people+=moved
  return moved+Number(id>=0)
}
