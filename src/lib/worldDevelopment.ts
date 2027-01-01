import type {Society} from './worldSociety'
import {openLand,type Network} from './worldCivilization'
import {noise,connected,distance,passable,regionOf,terrain,xOf,yOf,wet,path,cols,rows} from './worldMap'
import {environment} from './worldNature'
import {adjust,contract,districtTitles,firm,office,outpostKinds,outpostLots,projectFunding,settlementName,type Civic,type Settlement,person,record,registerWorker,title,transfer,fits} from './worldLedger'
import {discovery,industry,specialist} from './worldTrades'
import {produceDay} from './worldProduction'
import {financeDay,financeMonth} from './worldFinance'
import {governance} from './worldLaw'
import {conflictsWithSites,plotsConflict,reservedSites,service,type SiteContext,buildable,cityLots,develop,kindMatches,offsets,townBlueprints} from './worldTown'
import {eraSuburbPools} from './worldCivData'
import type {TectonicState} from './worldTectonics'
import {minSpacingFor,scoreBuildingSite} from './worldZoning'
import {dayLength,type Weather} from './worldCalendar'
import {basinDay} from './worldBiosphere'
import {householdDay,localFestival,culture} from './worldCommunity'
import type {EventBook} from './worldEventData'

function identities(s:Society,map:Network){
  const b=s.civic!,alive=new Set<number>()
  for(const [key,,,,parent,until] of s.registry!.rows){
    if(until<0)continue
    alive.add(key)
    if(!(key in b.workers)){
      registerWorker(b,key,map.seed)
      const child=b.workers[key],mentor=b.workers[parent]
      if(mentor)child[8]=Math.round((child[8]+mentor[8])/2)
    }
  }
  for(const id of Object.keys(b.workers)){
    const key=Number(id)
    if(alive.has(key))continue
    const spousePair=s.registry?.marriages?.find(([a,b])=>a===key||b===key)
    const spouseId=spousePair?(spousePair[0]===key?spousePair[1]:spousePair[0]):-1
    const spouse=spouseId>=0?s.registry!.rows.find(a=>a[0]===spouseId&&a[5]>=0):undefined
    const heir=spouse??s.registry!.rows.find(a=>(a[4]===key||s.registry?.coParents?.[a[0]]===key)&&a[5]>=0)
    const home=s.registry!.memorials.find(m=>m[0]===key)?.[3]??0
    const next=heir?person(heir[0]):office(home),old=person(key)
    if(b.cash[old])transfer(b,old,next,b.cash[old],'继承')
    for(const t of Object.values(b.titles)){
      if(t.owner===old)t.owner=next
      if(t.user===old)t.user=next
      if(t.manager===old)t.manager=next
      if(t.tenant===old)t.tenant=''
    }
    for(const c of b.contracts){
      if(c.a===old)c.a=next
      if(c.b===old)c.b=next
    }
    for(const c of b.cases){
      if(c.claimant===old)c.claimant=next
      if(c.actor===old&&c.stage<8)c.actor=next
    }
    const accruedHours=b.paidHours?.[key]??0
    const worker=b.workers[key]
    if(accruedHours>0&&worker&&worker[0]>=0&&worker[7]>0){
      const owed=Math.ceil(worker[7]*Math.min(40,accruedHours)/40)
      if(owed>0)transfer(b,firm(home,worker[0]),next,owed,'遗产结薪')
    }
    delete b.knowledge.locals[key];delete b.workers[key];delete b.cash[old]
    if(b.lives)delete b.lives[key]
    if(b.paidHours)delete b.paidHours[key]
  }
  if(s.registry?.marriages?.length){
    s.registry.marriages=s.registry.marriages.filter(([a,b])=>alive.has(a)&&alive.has(b))
  }
}
function buildings(map:Network,s:Society,i:number,host?:SiteContext){
  const b=s.civic!,r=b.regions[i],c=s.counts[i],plan=map.layout.districts[i]
  r.budget=Math.floor(b.cash[office(i)]*.15)
  const adverse=Number((r.food?.pressure??0)>=15)+Number(c.event==='洪水'||c.event==='干旱')+Number(r.demand>3)+Number(r.outages>=2)
  r.stress=Math.max(0,Math.min(24,r.stress+(adverse?adverse:-1)))
  const n=c.city!.levels.length
  const limit=c.people?Math.max(0,n-8):n
  if(!c.people||r.stress>7&&r.vacant<=limit){
    r.vacant=Math.min(limit,r.vacant+Math.max(1,Math.floor(n/8)))
    r.green=Math.min(100,r.green+3)
    return
  }
  const temp=s.registry!.rows.find(([,born,,home,,ill])=>home===i&&ill>=0&&ill<=s.day&&s.day-born>=6575&&s.day-born<23741)
  if(!temp&&!r.companies[1].staff||r.budget<4||c.event==='洪水')return
  // Allow nascent towns (<8 core lots, missing parcel 7 workshop) lacking tools to hand-build with extra timber.
  const needBootstrap=n<8&&!r.stock.工具
  const materials=(r.vacant>limit||needBootstrap)&&!r.stock.工具?{木材:-3}:{木材:-1,工具:-1}
  if(!fits(s,i,materials))return
  if(r.vacant){
    r.vacant--;r.green=Math.max(0,r.green-6)
    record(b,i,'重新启用'+plan.parcels[n-r.vacant-1].kind)
  }else{
    const site=c.city!.site,progress=c.city!.progress
    const done=develop(plan,c,s.day)
    if(!done&&site===c.city!.site&&progress===c.city!.progress){
      if(!expandSuburb(map,s,i,undefined,undefined,host?.tectonics,host))return
    }else if(done){
      record(b,i,done)
      if(c.city!.levels.length>n)districtTitles(b,map,i,n)
    }
  }
  adjust(s,i,materials)
  transfer(b,office(i),r.companies[1].staff?firm(i,1):person(temp![0]),4,'工程')
  r.works++
}
function proprietor(s:Society,i:number){
  const b=s.civic!,shop=b.regions[i].companies[2],key='t'+i+'_4'
  const rights=b.titles[key]
  if(!rights)return
  const owner=person(shop.owner),worker=b.workers[shop.owner]
  const active=worker?.[0]===2&&!shop.closed&&shop.staff>0
  if(active&&rights.tenant===owner)return
  const old=b.contracts.find(c=>c.kind==='租赁'&&c.asset===key&&c.state==='有效')
  if(old)old.state='履行'
  rights.tenant='';rights.user=rights.manager=rights.owner
  if(!active||b.cash[owner]<3)return
  const lease=contract(b,{a:owner,b:office(i),sum:3,due:b.day+360,town:i,kind:'租赁',rate:0,asset:key})
  if(!lease)return
  transfer(b,owner,office(i),3,'租金')
  rights.user=rights.tenant=rights.manager=owner
  record(b,i,'杂货铺签订新租约')
}
function civilWorks(map:Network,s:Society,i:number){
  const b=s.civic!,r=b.regions[i],t=map.towns[i],c=s.counts[i]
  if(c.people<t.capacity*.55||r.stress||r.budget<24||!r.companies[1].staff)return
  const candidates=map.links.map((l,j)=>({l,j})).filter(({l,j})=>!l.sea&&(l.a===i||l.b===i)&&!b.roads.includes(j))
  if(!candidates.length)return
  // Prioritize links connecting populous or ore-rich trading partners.
  candidates.sort((x,y)=>{
    const ox=x.l.a===i?x.l.b:x.l.a,oy=y.l.a===i?y.l.b:y.l.a
    return (s.counts[oy].people+map.towns[oy].ore*50)-(s.counts[ox].people+map.towns[ox].ore*50)
  })
  const {l,j:index}=candidates[0]
  const distFactor=Math.max(1,Math.min(4,Math.ceil(l.route.length/45)))
  const woodCost=Math.min(10,3+distFactor),steelCost=Math.min(4,1+Math.floor(distFactor/2)),toolCost=Math.min(3,1+Math.floor(distFactor/2))
  const cashCost=Math.min(36,18+distFactor*4)
  if(b.cash[office(i)]<cashCost||!adjust(s,i,{木材:-woodCost,钢材:-steelCost,工具:-toolCost}))return
  transfer(b,office(i),firm(i,1),cashCost,'工程')
  b.roads.push(index)
  if(l.route.some(p=>wet(terrain(map.seed,p))))b.bridges.push(index)
  record(b,i,b.bridges.includes(index)?'按里程架桥并铺设干道':'新干道按里程建成通车')
}
function yard(map:Network,p:number,road:number[]){
  if(p<4*cols||p>=cols*rows||xOf(p)<2||xOf(p)>=cols-2)return false
  return [0,...offsets].every(d=>{
    const q=p+d
    return buildable(q)&&!road.includes(q)&&!map.layout.land.has(q)&&!map.layout.districts.some(z=>z.arable.has(q))&&
      connected(p,q)&&passable(terrain(map.seed,q),[])&&!wet(terrain(map.seed,q))&&openLand(map.seed,q)
  })
}
function occupiedExtra(s:Society,p:number,minDist=4){
  for(const c of s.counts){
    if(c.city?.extra?.some(e=>plotsConflict(e.p,p)||distance(e.p,p)<Math.max(minDist,minSpacingFor(e.kind))))return true
  }
  for(const st of s.civic?.settlements??[]){
    for(const q of st.yards??[st.p])if(plotsConflict(q,p)||distance(q,p)<minDist)return true
  }
  return false
}
export function expandSuburb(map:Network,s:Society,i:number,era?:number,project?:string,tectonics?:TectonicState,host?:SiteContext){
  const b=s.civic!,c=s.counts[i],plan=map.layout.districts[i],city=c.city
  if(!city||(!project&&city.levels.length<Math.min(plan.parcels.length,8))||c.stores<(project?35:35))return false
  const extra=city.extra??[]
  if(!project&&extra.length>=28)return false
  const homesCount=cityLots(plan,city).filter(a=>!a.removed&&a.hp>0&&(kindMatches(a.kind,'民居')||a.kind==='茅草屋')).length
  const crowdedHousing=!project&&c.people>Math.max(1,homesCount)*8
  if(!project&&era===undefined&&!crowdedHousing&&c.people<=(city.levels.length+extra.length)*3.6)return false
  const materials={木材:-4,工具:-1,钢材:-1}
  const factory=b.regions[i].companies[1]
  // Repair ruined suburban project lot instead of deadlocking on extra.some(e=>e.kind===project) with hp===0.
  const ruinedMatch=project?extra.find(e=>e.kind===project&&(e.hp??100)===0):undefined
  if(project&&(factory.closed||!factory.staff||(!ruinedMatch&&extra.some(e=>e.kind===project&&(e.hp??100)>0))||!fits(s,i,materials)))return false
  if(project&&ruinedMatch){
    const {payer,need}=projectFunding(b,i,12)
    if(!transfer(b,payer,firm(i,1),need,'工程'))return false
    adjust(s,i,materials)
    delete ruinedMatch.hp
    c.stores=Math.max(0,c.stores-6)
    record(b,i,'修复重建损毁的「'+project+'」')
    return true
  }
  const center=map.towns[i].p,cx=xOf(center),cy=yOf(center)
  const tech=Math.max(0,Math.min(6,era??host?.abyss?.towns[i]?.techEra??Math.floor((b.regions[i]?.tech??1)/2)))
  const pool=eraSuburbPools[tech]
  const memorialCount=s.registry?.memorials.filter(m=>m[3]===i).length??0
  const wantsCemetery=!project&&memorialCount>=4&&!extra.some(e=>e.kind==='城镇陵园')&&extra.length>=1
  const wantsHousing=!project&&!wantsCemetery&&(homesCount===0||c.people/Math.max(1,homesCount)>6)
  const kind=project??(wantsCemetery?'城镇陵园':wantsHousing?pool[0]:pool[(extra.length+i+s.day)%pool.length])
  if(!townBlueprints.includes(kind as typeof townBlueprints[number]))return false
  const spacing=Math.max(4,minSpacingFor(kind))
  const reserved=reservedSites(s,host,false)
  const pickSite=(strict:boolean)=>{
    let bestP:number|undefined,bestScore=-Infinity
    for(let radius=10;radius<=46;radius+=3){
      for(let step=0;step<24;step++){
        const ang=(step*Math.PI*2)/24+(s.day%7)*0.11
        const x=Math.round(cx+Math.cos(ang)*radius),y=Math.round(cy+Math.sin(ang)*radius)
        if(x<4||x>=cols-4||y<5||y>=rows-4)continue
        const p=y*cols+x
        if(conflictsWithSites(p,reserved,spacing)||occupiedExtra(s,p,spacing)||!yard(map,p,[]))continue
        const sc=scoreBuildingSite(map,map.seed,i,p,kind,tectonics,strict)
        if(sc>bestScore){bestScore=sc;bestP=p}
      }
      if(bestP!==undefined&&bestScore>=35)break
    }
    return bestP
  }
  const allowRelax=kind!=='城镇陵园'&&!/监牢|监狱|拘留|矫正|火药|炼油|化肥|反物质/.test(kind)
  const chosen=pickSite(true)??(allowRelax?pickSite(false):undefined)
  if(chosen===undefined)return false
  if(project){
    const {payer,need}=projectFunding(b,i,12)
    if(!transfer(b,payer,firm(i,1),need,'工程'))return false
    adjust(s,i,materials)
  }
  city.extra=[...extra,{p:chosen,kind,level:1}]
  c.stores=Math.max(0,c.stores-6)
  record(b,i,'城区向外扩建新街区「'+kind+'」')
  return true
}
// Move only the conflicting extension. Lot indices, titles and building state stay intact.
export function repairOverlappingSuburbs(map:Network,s:Society,host:SiteContext){
  const fixed=reservedSites(s,host,false)
  const occupied=reservedSites(s,host)
  let moved=0
  for(const [i,c] of s.counts.entries())for(const lot of c.city?.extra??[]){
    const old=lot.p
    if(conflictsWithSites(old,fixed)){
      const x=xOf(old)
      search:for(let radius=1;radius<=24;radius++){
        for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
          if(Math.max(Math.abs(dx),Math.abs(dy))!==radius||x+dx<4||x+dx>=cols-4)continue
          const p=old+dy*cols+dx
          if(conflictsWithSites(p,occupied,Math.max(4,minSpacingFor(lot.kind)))||!yard(map,p,[]))continue
          if(!Number.isFinite(scoreBuildingSite(map,map.seed,i,p,lot.kind,host.tectonics,true)))continue
          lot.p=p
          occupied.add(p)
          moved++
          break search
        }
      }
    }
    fixed.add(lot.p)
  }
  return moved
}
function nextSettlementId(b:Civic){
  return b.settlements.reduce((m,v)=>Math.max(m,v.id??v.town),7)+1
}
function existingTownNames(map:Network,b:Civic){
  const set=new Set(map.towns.map(t=>t.name))
  for(const v of b.settlements)if(v.name)set.add(v.name)
  return set
}
export function expandOutpost(map:Network,s:Society,site:Settlement,host?:SiteContext){
  const {p,town:i,spur}=site,plots=site.yards??[p]
  const px=xOf(p),py=yOf(p)
  const rings=[
    [-4,0],[4,0],[-8,0],[8,0],[0,-4],[0,4],[-4,-4],[4,-4],[-4,4],[4,4],
    [-8,-4],[8,-4],[-8,4],[8,4],[0,-8],[0,8],[-12,0],[12,0],[-8,-8],[8,-8],[-8,8],[8,8],
    [-12,-4],[12,-4],[-12,4],[12,4],[0,-12],[0,12],[-16,0],[16,0],[-12,-8],[12,-8],[-12,8],[12,8]
  ]
  for(const [dx,dy] of rings){
    const nx=px+dx,ny=py+dy
    if(nx<4||nx>=cols-4||ny<5||ny>=rows-4)continue
    const q=ny*cols+nx
    if(conflictsWithSites(q,reservedSites(s,host),4)||!yard(map,q,spur))continue
    if(!adjust(s,i,{木材:-4,工具:-1}))return false
    const pool=eraSuburbPools[Math.max(0,Math.min(6,site.techEra??0))]
    const nextKind=pool[plots.length%pool.length]??outpostKinds[plots.length%outpostKinds.length]
    site.yards=[...plots,q]
    site.homes=site.yards.length
    site.kinds=site.kinds?[...site.kinds,nextKind]:site.yards.map((_,idx)=>outpostKinds[idx%outpostKinds.length])
    // Additional buildings create room, never residents.
    if(site.wall!==undefined||site.homes>=4)site.wall=Math.min(120,(site.wall??4)+2)
    const lot=outpostLots(site)[site.homes-1]
    s.civic!.titles[lot.id]=title(office(i))
    record(s.civic!,i,(site.name??'驿路新村')+'扩建'+lot.kind)
    const level=site.techEra??0
    if(level<6&&!site.empty&&!site.fallen&&!site.underSiege&&site.homes>=4*(level+1)&&
      s.day-(site.trained??-30)>=30&&adjust(s,i,{工具:-1,矿砂:-2,燃料:-2})){
      site.trained=s.day
      site.techEra=level+1
      record(s.civic!,i,(site.name??'驿路新村')+'在扩建中完成本地工艺试制')
    }
    return true
  }
  return false
}
function campAvailable(map:Network,s:Society,p:number,avoid:number[],host?:SiteContext){
  if(terrain(map.seed,p)!=='grass'||!openLand(map.seed,p)||occupiedExtra(s,p))return false
  if(map.towns.some(t=>distance(p,t.p)<24)||s.civic!.settlements.some(v=>distance(p,v.p)<20))return false
  if(avoid.some(ap=>distance(p,ap)<44))return false
  if(conflictsWithSites(p,reservedSites(s,host),4))return false
  if(host?.tectonics?.mods.some(([mp,kind])=>distance(p,mp)<=2&&(kind==='lava'||kind==='volcano'||kind==='lake'||kind==='rift')))return false
  const cell=environment(map.seed,xOf(p),yOf(p))
  return cell.groundwater>=.25&&cell.height<9&&yard(map,p,[])
}
export function campSite(map:Network,s:Society,town:number,salt:number,avoid:number[],host?:SiteContext){
  const center=map.towns[town].p
  for(let k=0;k<80;k++){
    const angle=(salt+k*137.5)*Math.PI/180,r=26+k%35
    const x=xOf(center)+Math.round(r*Math.cos(angle)),y=yOf(center)+Math.round(r*Math.sin(angle))
    if(x<4||x>=cols-4||y<5||y>=rows-4)continue
    const p=y*cols+x
    if(campAvailable(map,s,p,avoid,host))return p
  }
}
export function foundRefugeeSettlement(map:Network,s:Society,fromTown:number,year:number,refugees:number,site:number[]|number=[],host?:SiteContext){
  const b=s.civic
  if(!b||refugees<4)return
  const p=typeof site==='number'?site:campSite(map,s,fromTown,year,site,host)
  if(p===undefined||!campAvailable(map,s,p,[],host))return
  const id=nextSettlementId(b),name=settlementName(map.seed,p,existingTownNames(map,b),true)
  const created:Settlement={
    id,town:fromTown,p,year,homes:1,empty:0,spur:[p],yards:[p],
    name,people:refugees,kinds:['民居'],refugee:true,wall:6,techEra:0,alert:15,underSiege:false,fallen:false,raidsRepelled:0
  }
  b.settlements.push(created)
  b.titles['s'+id]=title(office(fromTown))
  record(b,fromTown,refugees+' 名迁徙居民抵达并建立新镇「'+name+'」')
  return created
}
function settle(map:Network,s:Society,i:number,year:number,host?:SiteContext){
  const b=s.civic!,c=s.counts[i],r=b.regions[i]
  const surveyed=r.tech>=4&&!!r.industry?.surveys
  if(c.people<Math.min(42,map.towns[i].capacity*(surveyed?.72:.82))||c.stores<55||r.stress||b.cash[office(i)]<30)return
  const road=b.roads.map(j=>map.links[j]).find(l=>l.a===i||l.b===i)
  let p:number|undefined,spur:number[]=[]
  const branch=road?.route.slice().sort((a,d)=>{
    if(!surveyed)return 0
    const sites=r.industry!.sites
    return Math.min(...sites.map(q=>distance(q,a)))-Math.min(...sites.map(q=>distance(q,d)))
  }).find(q=>{
    if(terrain(map.seed,q)!=='grass'||!openLand(map.seed,q)||map.towns.some(t=>distance(q,t.p)<24))return false
    const cell=environment(map.seed,xOf(q),yOf(q))
    return cell.groundwater>(surveyed?.28:.32)&&cell.height<8&&!b.settlements.some(v=>distance(q,v.p)<18)
  })
  if(branch!==undefined){
    const plot=[-6*cols,7,-7,6*cols].map(d=>branch+d).find(q=>distance(q,branch)<=7&&!conflictsWithSites(q,reservedSites(s,host),4)&&yard(map,q,[]))
    if(plot!==undefined){
      const sp=path(map.seed,branch,plot,[],q=>!offsets.includes(q-plot)&&distance(branch,q)<=10&&openLand(map.seed,q)&&map.layout.land.get(q)?.street!==false)
      if(sp.length&&sp.length<=18){p=plot;spur=sp}
    }
  }
  if(p===undefined){
    const cx=xOf(map.towns[i].p),cy=yOf(map.towns[i].p)
    for(let k=0;k<36;k++){
      const ang=((k+year+i)*2.39996)%(Math.PI*2),rad=26+(k%6)*8
      const x=Math.round(cx+Math.cos(ang)*rad),y=Math.round(cy+Math.sin(ang)*rad)
      if(x<10||x>=cols-10||y<10||y>=rows-48)continue
      const q=y*cols+x
      if(terrain(map.seed,q)!=='grass'||!openLand(map.seed,q))continue
      if(map.towns.some(t=>distance(q,t.p)<24)||b.settlements.some(v=>distance(q,v.p)<18))continue
      const cell=environment(map.seed,x,y)
      if(cell.groundwater<.28||cell.height>=8||conflictsWithSites(q,reservedSites(s,host),4)||!yard(map,q,[]))continue
      p=q;spur=[q];break
    }
  }
  if(p===undefined||!adjust(s,i,{粮食:-12,木材:-8,工具:-2}))return
  transfer(b,office(i),firm(i,1),30,'工程')
  const id=nextSettlementId(b)
  const name=settlementName(map.seed,p,existingTownNames(map,b),false)
  b.titles['s'+id]=title(office(i),firm(i,0))
  b.settlements.push({
    id,town:i,p,year,homes:1,empty:0,spur,yards:[p],
    name,people:0,kinds:['驿路客栈'],wall:4,techEra:0,alert:0,underSiege:false,fallen:false,raidsRepelled:0
  })
  record(b,i,'拓荒建立新聚落「'+name+'」')
}
function annual(map:Network,s:Society,year:number,events?:EventBook,host?:SiteContext){
  const b=s.civic!
  for(const [i,r] of b.regions.entries()){
    const area=regionOf(map.towns[i].p)
    const growth=Math.max(0,20+Math.floor(r.green/2)-Math.floor(r.pollution/4))
    r.trees=Math.min(1800,r.trees+growth)
    if(events)events.habitat[area]=Math.max(0,events.habitat[area]-Math.floor(growth/5))
    civilWorks(map,s,i)
    settle(map,s,i,year,host)
  }
  for(const a of b.settlements){
    if(a.fallen||(!a.refugee&&!s.counts[a.town].people)||b.regions[a.town].stress>12)a.empty++
    else if(a.empty)a.empty--
    else{
      const residents=a.people??a.homes*4
      if(residents>=2&&residents<a.homes*6&&adjust(s,a.town,{粮食:-1}))
        a.people=residents+Math.floor(residents*0.02+noise(a.p,year))
      if(year>a.year)expandOutpost(map,s,a,host)
    }
  }
  b.years.push([year,s.counts.reduce((n,c)=>n+c.people,0),s.traded,b.turnover,b.resolved])
  if(b.years.length>100)b.years.shift()
}
export function civilDay(map:Network,s:Society,events?:EventBook,weather?:Weather,host?:SiteContext){
  const b=s.civic!,date=new Date(s.day*dayLength),monthly=date.getUTCDate()===1
  b.day=s.day
  identities(s,map)
  const season=Math.floor(((date.getUTCMonth()+10)%12)/3)
  basinDay(map,s,season,events,weather)
  financeDay(s)
  for(let j=0;j<s.counts.length;j++){
    const i=(s.day+j)%s.counts.length
    const tc=host?.civ?.towns[i]
    const ops=tc?.assetOps
    const actTractors=ops?ops.activeTractors:(tc?.assets?.tractors??0)
    const actMachines=ops?ops.activeMachines:(tc?.assets?.machines??0)
    const actRobots=ops?ops.activeRobots:(tc?.assets?.robots??0)
    const agroMech=Math.min(1,(actTractors*0.2)+(actRobots*0.15))
    const autoRate=Math.min(1,(actMachines*0.08)+(actRobots*0.18))
    const taxRate=tc?.gov.taxRate??12
    produceDay(map,s,i,season,monthly,host?.abyss?.towns[i]?.techEra,agroMech,autoRate,taxRate)
    // Offline/daily-only field survey catchup: when hourly attendance did not run (a.hour < 7),
    // allow staffed surveyors on fieldDay (or Era 4+ research labs with power) to conduct real paid surveys.
    const r=b.regions[i],c=s.counts[i],att=b.attendance
    if(c.people>0&&c.event==='平年'&&(!att||att.hour<7)){
      const ind=industry(r)
      if(s.day%30===i&&ind.lastField<s.day){
        const surveyor=specialist(r,'测绘员')
        const staffLead=s.registry?.rows.find(([k,,,home,,ill])=>home===i&&ill>=0&&ill<=s.day&&b.workers[k]?.[0]===3)?.[0]??-1
        const lead=surveyor>=0?surveyor:(r.industry?.faculty?.members[0]??staffLead)
        const hasTeam=surveyor>=0||(lead>=0&&service(map.layout.districts[i],c,'科研站')>0&&((r.industry?.faculty?.members.length??0)>0||r.companies[3].staff>0))
        const labSurvey=(host?.abyss?.towns[i]?.techEra??0)>=4&&!!r.upkeep?.power&&
          (r.industry?.faculty?.members.length??0)>=3&&(r.stock.电力??0)>=2
        if(hasTeam&&!r.food?.pressure&&c.stores>=20&&(r.stock.水??0)>=2&&b.cash[office(i)]>=r.price){
          const targetP=Math.max(0,Math.min(cols*rows-1,map.towns[i].p+((s.day*13+i*7)%29)-14))
          if(!ind.sites.includes(targetP)&&transfer(b,office(i),firm(i,2),r.price,'野外补给')&&adjust(s,i,{粮食:-1,水:-2})){
            discovery(s,i,targetP,lead)
          }
        }else if(labSurvey&&adjust(s,i,{电力:-2})){
          const fLead=r.industry!.faculty!.members[0]
          const targetP=Math.max(0,Math.min(cols*rows-1,map.towns[i].p+((s.day*17+i*11)%41)-20))
          if(!ind.sites.includes(targetP))discovery(s,i,targetP,fLead)
        }
      }
    }
    governance(map,s,i)
    if(monthly){
      financeMonth(map,s,i,taxRate)
      buildings(map,s,i,host)
      s.counts[i].vacant=s.civic!.regions[i].vacant
    }
    proprietor(s,i)
    const holiday=localFestival(map,i,s.day)
    if(holiday&&s.counts[i].people)record(b,i,holiday+' · '+culture(map,i).tale)
  }
  householdDay(map,s,season)
  if(monthly){
    for(const a of b.settlements){
      if(a.fallen||a.empty)continue
      // Growth is accounted for in the annual census.
      if((a.people??0)>=a.homes*6)expandOutpost(map,s,a,host)
    }
  }
  if(monthly&&!date.getUTCMonth())annual(map,s,date.getUTCFullYear(),events,host)
}
