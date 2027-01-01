import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'

const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8')
function compile(name,deps,env={}){
  const code=read('lib/'+name+'.ts')
  const {outputText}=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
  const api={}
  new Function('exports','require',...Object.keys(env),outputText)(api,k=>{
    if(!(k in deps))throw new Error(`Missing module dependency ${k} while loading ${name}`)
    return deps[k]
  },...Object.values(env))
  return api
}
const deps={}
for(const name of ['worldClimate','worldMap','worldTravel','worldClock','worldCalendar','earthLand','earthWater','earthLife','worldEarth',
  'worldSpecies','worldNature','worldBiosphere','worldAnimals','worldEcology','worldRegions','worldCivData','worldTown','worldInteriors','worldLedger','worldTrades','worldPopulation',
  'worldEventData','worldCivilization','worldTerrain','worldTectonics','worldZoning','worldExpansion','worldSurvey','worldLaw','worldFinance','worldCommunity','worldProduction','worldDevelopment',
  'worldAbyssData','worldTechnology','worldAbyss','worldAbyssSave','worldEconomy','worldTransit','worldJourney','worldField','worldCivSim','worldCivSave',
  'worldKnowledge','worldExchange','worldEventSave','worldCivicSave','worldSociety','worldPlaces','worldEventPeople','worldNews',
  'worldEventRules','worldEvents','companionWorld','worldScenery','worldAbyssArt','worldCivArt','worldWilderness','worldArchitecture','worldBuildings',
  'worldAtlas','worldCamera','worldFauna','worldFarmArt','worldRoomArt','worldRooms']){
  deps['./'+name]=compile(name,deps)
}
const {'./worldClimate':climate,'./worldMap':map,'./worldCalendar':clock,'./worldEarth':earth,
  './worldSpecies':species,'./worldNature':nature,'./worldEcology':eco,'./worldRegions':geography,
  './worldTown':town,'./worldPopulation':population,'./worldCivilization':civ,'./worldSurvey':survey,
  './worldSociety':society,'./companionWorld':engine}=deps
const {advance,createWorld,calendar,dayLength,offlineLimit,mindOf,actions,projects,stepMs}=engine
const doc={petId:'one',pet:{mood:70,personality:'quiet'},memories:[],brain:{config:{moodEnabled:true},emotions:{calm:40}}}
const mind=mindOf(doc)
const now=new Date(2026,1,16,7).getTime()
test('路程按地理距离和地形计时，沿途逐格推进，健康和天气影响步速',()=>{
  const {routeProfile,walkDuration,walkIndex,walkingSpeed}=deps['./worldTravel']
  const net=civ.civilization(42),route=map.path(42,map.sites.forage,map.regions[3].center)
  assert.ok(route.length>150)
  const profile=routeProfile(net,route),duration=walkDuration(net,route)
  assert.ok(profile.metres>20000&&duration>5*3600000)
  assert.equal(walkIndex(net,route,duration),route.length-1)
  assert.equal(walkIndex(net,route,-1),0)
  assert.ok(walkDuration(net,route,walkingSpeed(72,true,1))>duration)
  for(let i=1;i<route.length;i++)assert.equal(walkIndex(net,route,profile.costs[i]*900),i)
})
test('跨区步行先备足往返食水，调速不改进度和到达时间，休息后续走',()=>{
  const w=createWorld(42,now,mind),{api}=setup()
  const {planWalk,prepare,footPosition,travelCost}=deps['./worldJourney']
  const timer=deps['./worldClock'],route=map.path(w.seed,map.sites.forage,map.regions[3].center)
  w.clock={...timer.defaultTime,rate:24,realAt:now,dayStart:calendar(w).day}
  const march=planWalk(w,route),end=march.arrival+60000
  const before=JSON.stringify(w)
  assert.ok(prepare(w,route,march))
  assert.equal(JSON.stringify(w),before)
  w.bag.fruit=50
  w.pack={food:0,water:50,tent:0}
  assert.equal(prepare(w,route,march),undefined)
  w.job={act:'explore',route,start:now,end,thought:'去林间看看',march}
  assert.ok(w.pack.food>0&&w.bag.fruit<50)
  assert.ok(end-now>6*3600000)
  const mid=now+2*3600000
  advance(w,mid,mind)
  const at=engine.location(w),food=w.pack.food,water=w.pack.water
  for(const speed of timer.speeds){
    timer.changeRate(w,speed)
    assert.deepEqual(engine.location(w),at)
    assert.equal(w.job.end,end)
  }
  const saved=api.parseWorld(JSON.stringify(w))
  assert.ok(saved)
  assert.match(api.worldRecall('one','小世界在做什么？',{world:{data:saved}}),/正在步行/)
  const offline=structuredClone(saved)
  engine.finishTravel(offline,end+3*3600000,mind)
  assert.ok(offline.lands[3].visits&&offline.journal.some(e=>e.text.includes('第一次到达雾菇谷')))
  travelCost(w,end)
  assert.deepEqual(offline.pack,w.pack)
  for(let time=mid;time<end;){
    time=Math.min(time+450000,end)
    travelCost(saved,time);saved.time=time
  }
  assert.deepEqual(saved.pack,w.pack)
  assert.equal(saved.energy,w.energy)
  assert.ok(w.pack.food<food&&w.pack.water<water)
  assert.equal(footPosition(saved).i,route.length-1)
  const night=new Date(now).setHours(23,0,0,0)
  if(night<march.arrival)assert.equal(footPosition(w,night).rest,'扎营过夜')
  w.job.march.arrival++
  assert.equal(api.parseWorld(JSON.stringify(w)),undefined)
})
test('岛屿渡船按班次等候，预付返程只收一次，海上有独立行程',()=>{
  const {planWalk,prepare,journeyInfo}=deps['./worldJourney']
  const {petPay,office}=deps['./worldLedger'],{modes}=deps['./worldTransit']
  const w=createWorld(42,now,mind),fare=modes[1].cost*2
  w.built.push('pier','bridge')
  const route=map.path(w.seed,map.regions[10].center,map.regions[11].center,w.built)
  const march=planWalk(w,route)
  w.pack={food:60,water:60,tent:5}
  const before=structuredClone(w.pack)
  assert.equal(prepare(w,route,march),'旅费不足')
  assert.deepEqual(w.pack,before)
  assert.ok(petPay(w,office(0),-fare,'工资'))
  assert.equal(prepare(w,route,march),undefined)
  assert.equal(w.bag.coin,0)
  assert.equal(w.pack.pass,true)
  w.job={act:'explore',route,start:now,end:march.arrival+60000,thought:'去看海',march}
  const steps=new Set()
  let last=0
  for(let time=now;time<march.arrival;time+=60000){
    const info=journeyInfo({...w,time})
    steps.add(info.mode)
    assert.ok(info.done>=last&&info.done<=info.total)
    last=info.done
  }
  assert.ok(steps.has('候船')&&steps.has('渡轮'))
  const back=route.slice().reverse()
  w.time=march.arrival
  assert.equal(prepare(w,back,planWalk(w,back)),undefined)
  assert.equal(w.pack.pass,false)
  assert.equal(w.society.civic.entries.filter(e=>e[4]==='售票').length,1)
})
test('企鹅班车延误跨日仍可读档，到站前不结算目的地，拒绝伪造票价',()=>{
  const {api}=setup(),{rideJob}=deps['./worldExchange'],{journeyInfo}=deps['./worldJourney']
  const {petPay,office}=deps['./worldLedger'],{modes}=deps['./worldTransit']
  const w=createWorld(42,now,mind),net=civ.civilization(42),b=w.society.civic
  const link=net.links[0],p=net.towns[link.a].p,to=net.towns[link.b].p,hour=3600000
  const metres=deps['./worldTravel'].routeProfile(net,link.route).metres
  const {seats,capacity,cost}=modes[0]
  const line={id:++b.serial,link:0,from:link.a,to:link.b,mode:0,depart:now+hour,duration:hour,
    elapsed:0,delay:0,held:false,seats,capacity,metres,cargo:{},mail:[],riders:[],letters:0}
  b.lines.push(line)
  assert.ok(petPay(w,office(0),-2*cost,'工资'))
  w.job=rideJob(w,{route:line,to:p,fare:cost,label:modes[0].name},[p])
  assert.equal(w.bag.coin,cost)
  assert.equal(journeyInfo(w).total,metres)
  assert.equal(journeyInfo(w).done,0)
  assert.ok(api.parseWorld(JSON.stringify(w)))
  line.depart-=26*hour;line.delay=25*hour;line.held=true
  w.job.start-=26*hour;w.job.march.arrival=w.job.start;w.job.end=now+hour
  assert.equal(journeyInfo(w).eta,'等待通行')
  const saved=api.parseWorld(JSON.stringify(w))
  assert.ok(saved)
  assert.equal(engine.location(saved).from,p)
  const area=map.regionOf(to),before=w.lands[area].visits
  advance(saved,now+hour,mind)
  assert.equal(saved.lands[area].visits,before)
  assert.equal(saved.job.ride,line.id)
  advance(saved,now+2*hour+1000,mind)
  assert.equal(saved.lands[area].visits,before+1)
  assert.equal(engine.location(saved).from,to)
  w.job.march.paid=cost+1
  assert.equal(api.parseWorld(JSON.stringify(w)),undefined)
})
test('临时乘客验票后才扣款，异地办事往返不迁籍且保留岗位',()=>{
  const {transportHour,modes}=deps['./worldTransit'],{validCivic}=deps['./worldCivicSave']
  const net=civ.civilization(23),w=createWorld(23,now,mind),s=w.society,b=s.civic
  const tick=()=>{
    w.time+=3600000
    transportHour(w,net,time=>society.locations({...w,time}))
    assert.ok(validCivic(w,net))
  }
  let run
  for(let i=0;i<96&&!run;i++){tick();run=b.lines.find(l=>l.guests?.length&&l.boarding)}
  assert.ok(run?.metres>0)
  const k=run.guests[0],row=s.registry.rows.find(a=>a[0]===k),job=b.workers[k][0],before=b.cash['r'+k]
  assert.equal(row[3],run.from)
  const damaged=structuredClone(w)
  damaged.society.civic.lines.find(l=>l.id===run.id).guests.push(k)
  assert.equal(validCivic(damaged,net),false)
  const late=structuredClone(w)
  late.time+=3600000
  const missed=late.society.civic.lines.find(l=>l.id===run.id)
  let checked=false
  transportHour(late,net,()=>({get(key){
    if(key!==k)return
    checked=true
    assert.ok(missed.boarding?.some(t=>t[0]===key))
  }}))
  assert.ok(checked)
  assert.equal(late.society.civic.cash['r'+k],before)
  tick()
  assert.equal(b.cash['r'+k],before-modes[run.mode].cost)
  let away=false
  for(let i=0;i<96&&b.visitors[k];i++){
    tick();away||=!!b.visitors[k]?.at
    assert.equal(row[3],run.from);assert.equal(b.workers[k][0],job)
  }
  assert.ok(away&&b.arrivals[k]&&!b.visitors[k])
  assert.equal(Object.values(b.cash).reduce((a,t)=>a+t,0),b.supply)
})
test('封路不预支出勤和课时，重放整点不重复计工',()=>{
  for(const id of [0,13]){
    const noon=new Date(2026,11,29,12).getTime(),w=createWorld(53451,noon,mind)
    const s=w.society,b=s.civic,a=society.resident(w,id)
    const students=society.localTravelers(w,a.town,true).filter(p=>p.inside===a.p&&p.role==='学生')
    const p=a.out[id?1:3],start=noon-6*3600000
    w.events.active.push({kind:'closure',phase:1,crew:[],p,start})
    const waiting=society.attendanceHour(w)[id]
    assert.equal(waiting.working,false)
    assert.equal(b.attendance.work[a.key],undefined)
    if(id)assert.ok(students.length&&students.every(q=>!b.attendance.lessons[q.key]))
    society.releaseRoad(w,p,start);w.events.active.pop()
    assert.equal(society.resident(w,id).p,waiting.p)
    w.time+=3600000
    assert.equal(society.attendanceHour(w)[id].inside,a.inside)
    society.attendanceHour(w)
    if(id)assert.ok(students.every(q=>b.attendance.lessons[q.key]===1))
    else{
      assert.equal(b.attendance.work[a.key][2],1)
      assert.ok(society.validAttendance(s))
      b.attendance.work[a.key][2]=25
      assert.equal(society.validAttendance(s),false)
    }
  }
})
test('救援途中封路等待，解封从原地继续，补给不足不扣款',()=>{
  const {dispatch,arrived,disband,finishReturns,reliefSupplies}=deps['./worldEventPeople']
  const {dutyAt,resumeDuties,hourMs}=deps['./worldEventData']
  const w=createWorld(42,now,mind),s=w.society,b=w.events,c=s.civic,p=civ.civilization(w.seed).towns[0].p
  const e={kind:'rescue',id:1,phase:1,town:0,p,start:now,end:now+18*hourMs,crew:[],people:[]}
  b.active.push(e);dispatch(w,e)
  const d=e.crew.find(a=>a.route.length>=4)
  assert.ok(d)
  e.crew=[d]
  const stop=d.route[1],road=d.route[2]
  b.active.push({id:2,kind:'closure',phase:1,p:road,start:now+1,crew:[]})
  w.time+=d.times.at(-1)+1
  assert.equal(dutyAt(b,d.key,w.time).p,stop)
  assert.equal(arrived(w,e).length,0)
  resumeDuties(b,road,w.time);b.active.pop()
  assert.equal(dutyAt(b,d.key,w.time).p,stop)
  w.time+=d.times.at(-1)
  assert.deepEqual(arrived(w,e),[d])
  disband(w,e)
  const back=b.returns[0]
  assert.ok(back&&back.back.at(-1)===society.residentHome(w,0,d.key))
  assert.equal(dutyAt(b,d.key,w.time).p,p)
  w.time+=back.times.at(-1)
  finishReturns(w)
  assert.equal(dutyAt(b,d.key,w.time),undefined)
  c.regions[0].stock.水=0
  const funds={...c.cash},food=s.counts[0].stores
  assert.equal(reliefSupplies(w,0,1),false)
  assert.deepEqual({...c.cash},funds)
  assert.equal(s.counts[0].stores,food)
})
test('居民只传播确切听过的阶段，新消息不会沿用旧听众',()=>{
  const {informed,localNews}=deps['./worldKnowledge']
  const w=createWorld(42,now,mind),p=civ.civilization(w.seed).towns[0].p
  const a={...society.resident(w,0),p,inside:undefined}
  const r={id:1,phase:1,town:0,source:0,trust:100,at:now,via:2}
  const update={...r,phase:4,at:now+1}
  w.events.reports.push(r,update);localNews(w,[a])
  assert.equal(informed(w,a.key,r),true)
  w.time++
  assert.equal(informed(w,a.key,update),false)
  localNews(w,[a])
  assert.equal(informed(w,a.key,update),true)
})
function setup(reply='wander'){
  const store=new Map(),calls=[],received=[]
  const localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}
  let channel
  class Channel{
    constructor(){channel=this}
    postMessage(m){received.push(structuredClone(m))}
    close(){channel=undefined}
  }
  async function invoke(cmd,args){calls.push({cmd,args});return typeof reply==='function'?reply(cmd,args):reply}
  const bridge=compile('worldBridge',deps,{localStorage})
  const api=compile('worldLife',{...deps,'./worldBridge':bridge,'@tauri-apps/api/core':{invoke}},{localStorage,BroadcastChannel:Channel})
  return {api,bridge,localStorage,store,calls,received,send:data=>channel.onmessage({data})}
}
test('不同种子和全部选址能到达农田、河岸、矿洞及交易地点，沿途不穿墙过水',()=>{
  for(let i=0;i<16;i++)for(const from of map.cottages)for(const to of [...Object.values(map.sites),...map.plots]){
    const route=map.path(i,from,to)
    assert.equal(route.at(-1),to)
    for(const [j,p] of route.entries()){
      assert.ok(['grass','trail','ford'].includes(map.terrain(i,p)))
      if(j)assert.ok([1,map.cols].includes(Math.abs(route[j-1]-p)))
    }
  }
})
test('相同存档按秒推进、关闭观察窗口和重启追赶结果相同，长时间离线有上限',()=>{
  const a=createWorld(177,now,mind),b=structuredClone(a)
  for(let t=1000;t<=offlineLimit;t+=1000)advance(a,now+t,mind)
  advance(b,now+offlineLimit,mind)
  assert.deepEqual(a,b)
  const before=b.village
  advance(b,now+dayLength*400,mind)
  assert.equal(b.time,now+dayLength*400)
  assert.ok(b.village-before<=3)
  advance(b,now,mind)
  assert.equal(b.time,now)
  assert.ok(b.job.start<=now&&b.job.end>now)
  assert.ok(b.journal.length<=80)
})
test('长期模拟涵盖四季、节日、建村、养殖、烹饪和收藏，资源不会透支',()=>{
  const w=createWorld(23,now,mind),seen=new Set(),seasons=new Set()
  for(let i=0;i<1800;i++){
    const j=w.job
    seen.add(j.act);seasons.add(calendar(w).season)
    if(j.act==='build'&&j.project){
      const settled=structuredClone(w)
      advance(settled,j.end,mind,true)
      assert.ok(settled.built.includes(j.project))
      for(const [key,n] of Object.entries(projects[j.project][1])){
        if(key==='coin')assert.ok(settled.society.civic.entries.some(([,from,,sum,reason])=>from==='pet'&&reason==='工程'&&sum===n))
        else assert.equal(settled.bag[key],w.bag[key]-n)
      }
    }
    advance(w,w.stamp+j.end-w.time,mind)
    if(j.act==='build'&&j.project)assert.ok(w.built.includes(j.project))
    assert.ok(Object.values(w.bag).every(n=>Number.isSafeInteger(n)&&n>=0))
    assert.ok(w.energy>=0&&w.energy<=100)
    assert.ok(w.job.end>w.time&&w.job.end-w.time>=(w.job.route.length-1)*(w.job.pace??stepMs))
  }
  assert.deepEqual(seen,new Set(Object.keys(actions)))
  for(let i=1;i<=14;i++){
    advance(w,w.time+dayLength*30,mind)
    seasons.add(calendar(w).season)
  }
  assert.equal(seasons.size,4)
  assert.ok(w.collection.some(n=>n.includes('纪念章')))
  assert.ok(w.harvest>0&&w.tool>0&&w.village>=24&&w.decor.length)
  assert.ok(w.friends.some((value,i)=>value>0&&w.society.civic.knowledge.people.includes(w.society.registry.rows[i][0])))
  assert.ok(w.built.length>7&&w.built.length<Object.keys(projects).length)
  assert.ok(w.lands.filter(l=>l.visits>0).length>=6)
  if(w.lands[map.island].visits)assert.ok(w.built.includes('pier'))
})
test('性格影响选址，心情改变活动，心情停用时忽略情绪，明日愿望只在醒来时生效',()=>{
  const other=mindOf({...doc,pet:{personality:'playful',mood:95}})
  let homes=0,different=0
  for(let i=0;i<48;i++){
    const a=createWorld(i,now,mind),b=createWorld(i,now,other)
    if(a.home!==b.home)homes++
    advance(a,now+dayLength/2,mind)
    const c=createWorld(i,now,mind)
    advance(c,now+dayLength/2,{...mind,mood:10,stress:90})
    if(a.job.act!==c.job.act)different++
  }
  assert.ok(homes>20&&different>10)
  assert.equal(mindOf({...doc,brain:{...doc.brain,config:{moodEnabled:false}}}).calm,0)
  const w=createWorld(1,now,mind)
  w.planned='wander'
  advance(w,now+dayLength,mind)
  assert.equal(w.wish,'wander');assert.equal(w.planned,null)
})
test('日记只接收当前行动的白名单建议，主机可撤回或指定一次活动，禁止改物资',()=>{
  const {api,received,send}=setup(),life=api.worldLife()
  life.tick({doc,native:false},now);send('watch')
  const current=()=>received.at(-1).world,w=current()
  const request={kind:'intent',mode:'direct',start:w.job.start,seed:w.seed,act:'rest'}
  for(const bad of [{seed:-1},{start:0},{act:'build'},{mode:'force'}])send({...request,...bad})
  assert.equal(current().intent,undefined)
  send({...request,mode:'company'})
  assert.equal(current().intent.mode,'company')
  send({...request,mode:'watch'})
  assert.equal(current().intent,undefined)
  send({...request,bag:{wood:900}})
  assert.deepEqual(current().job,w.job)
  assert.deepEqual(current().bag,w.bag)
  const replay=api.parseWorld(JSON.stringify(current()))
  assert.equal(replay.intent.act,'rest')
  advance(replay,replay.job.end,mind)
  assert.equal(replay.job.act,'rest')
  assert.equal(replay.intent,undefined)
  const broken=structuredClone(current())
  broken.intent.act='build'
  assert.equal(api.parseWorld(JSON.stringify(broken)),undefined)
  life.close()
})
test('切换宠物互不串档，坏档恢复且双坏档不覆盖',()=>{
  const {api,localStorage,store,send,received}=setup()
  const life=api.worldLife(),input={doc,native:false}
  life.tick(input,now)
  assert.equal(received.length,0)
  send('watch')
  const saved=JSON.stringify(received.at(-1))
  send({act:'build',bag:{wood:500}});send('watch')
  assert.equal(JSON.stringify(received.at(-1)),saved)
  // Long journeys can still be in progress after three minutes without a second save.
  life.tick(input,received.at(-1).world.job.end)
  const [key]=store.keys()
  assert.ok(api.parseWorld(store.get(key+':previous')))
  store.set(key,'{}')
  assert.ok(api.loadWorld('one',localStorage).recovered)
  life.tick({...input,doc:{...doc,petId:'two'}},now)
  assert.ok(api.loadWorld('two',localStorage).saved)
  store.set(key+':previous','bad')
  life.tick(input,now+200000)
  assert.match(received.at(-1).notice,/无法识别/)
  assert.equal(store.get(key),'{}')
  life.close()
})
test('大陆各站点、工地和 204 块田均可达，渡船和南部捷径需先建设',()=>{
  assert.equal(map.cols*map.rows,196608)
  assert.equal(map.sights.flat().filter(s=>s.kind==='mine').length,12)
  assert.equal(new Set(map.fields).size,204)
  assert.equal(new Set(engine.crops).size,40)
  assert.equal(new Set(engine.fish).size,52)
  assert.equal(new Set(engine.neighbors).size,24)
  assert.equal(Object.keys(projects).length,40)
  const from=map.cottages[0],coast=map.regions[map.port].center,island=map.regions[map.island].center
  const built=['bridge','pier']
  for(const seed of [3,1001]){
    assert.deepEqual(map.path(seed,from,island),[])
    assert.ok(map.path(seed,coast,island,['pier']).some(p=>map.terrain(seed,p)==='ferry'))
    const plain=map.regions[9].center
    assert.ok(map.path(seed,coast,plain,['bridge']).length<map.path(seed,coast,plain).length)
    for(const [i,region] of map.regions.entries()){
      const stops=i?[...Object.keys(map.stops).map(k=>map.stopAt(i,k)),...[0,1,2].map(j=>map.lotAt(i,j))]:map.fields
      for(const end of [...stops,...map.sights[i].map(s=>s.p)]){
        assert.equal(map.regionOf(end),i,region.name)
        const route=map.path(seed,from,end,built)
        assert.equal(route.at(-1),end,region.name)
        for(const [n,p] of route.entries()){
          assert.ok(map.passable(map.terrain(seed,p),built))
          if(n){
            assert.equal(map.distance(route[n-1],p),1)
            assert.ok(map.connected(route[n-1],p))
          }
        }
      }
    }
  }
})
test('先有水土再有聚落，商路绕开保护区，海路连接港口，人口不按地区分配',()=>{
  const seed=12345,net=civ.civilization(seed)
  const w=createWorld(seed,new Date(2026,3,7,13).getTime(),mind)
  assert.ok(net.towns.length>1&&net.towns.length<map.regions.length)
  for(const t of net.towns){
    assert.ok(t.water>0&&t.score>0&&t.resource>0)
    assert.ok(civ.openLand(seed,t.p)&&t.lots.every(p=>civ.openLand(seed,p)))
    assert.ok(civ.densityAt(t,{people:100},map.xOf(t.p),map.yOf(t.p))>
      civ.densityAt(t,{people:100},map.xOf(t.p)+1,map.yOf(t.p)))
  }
  assert.ok(net.lanes.size>0&&net.links.some(e=>e.sea))
  for(const e of net.links){
    assert.equal(e.route[0],net.towns[e.a].p)
    assert.equal(e.route.at(-1),net.towns[e.b].p)
    if(e.sea)assert.ok(net.towns[e.a].harbor&&net.towns[e.b].harbor)
    for(const [j,p] of e.route.entries()){
      if(j)assert.equal(map.distance(e.route[j-1],p),1)
      assert.ok(e.sea&&net.lanes.has(p)||civ.openLand(seed,p))
    }
  }
  const empty=map.tile(140,370)
  assert.equal(society.landUse(w,140,370).zone,0)
  assert.equal(society.encounter(w,empty),undefined)
  assert.equal(society.encounter(w,empty,true),undefined)
  assert.equal(society.encounter(w,map.sites.trade,true)?.id,1)
  assert.equal(society.landUse(w,-104,156).farm,false)
  assert.ok(map.waterfalls(seed).size>0)
  for(const p of map.waterfalls(seed)){
    assert.ok(map.elevation(p-3*map.cols)-map.elevation(p)>=2)
    assert.ok(map.basin(seed,p).stream)
  }
})
test('旧版聚落的居民从住所出发，迁移跨夜不断路，离线和逐日结算一致',()=>{
  const seed=851811,time=new Date(2026,4,1,12).getTime(),net=civ.civilization(seed)
  const w=createWorld(seed,time,mind),other=createWorld(seed,time,{...mind,personality:'playful'})
  const link=net.links.find(l=>!l.sea&&l.b!==0)
  for(const state of [w,other]){
    delete state.society.civic
    delete state.events
    state.society.counts[link.a].stores=150
    state.society.counts[link.b].stores=0
  }
  let arrived=0
  for(let day=0;day<16;day++){
    w.time=time+day*dayLength
    society.progressSociety(w,w.time)
    for(const [id] of engine.neighbors.entries()){
      const a=society.resident(w,id)
      assert.equal(a.out[0],a.home)
      assert.equal(a.origin,society.birth(net,id))
      for(const [j,p] of a.out.entries()){
        if(j)assert.equal(map.distance(a.out[j-1],p),1)
        const zone=society.landUse(w,map.xOf(p),map.yOf(p)).zone
        assert.ok(zone>=2||zone===1&&['科研员','护林员'].includes(a.role))
      }
    }
    const move=w.society.moving
    if(!move)continue
    const night=structuredClone(w)
    night.time=new Date(w.time).setHours(23,59,59,999)
    night.job.end=night.time+60000
    assert.equal(engine.playbackTime(night,night.time+5000),night.time)
    const last=society.resident(night,move.id)
    assert.equal(last.p,society.residence(net,move.to,move.id))
    night.time++
    society.progressSociety(night,night.time)
    assert.equal(society.resident(night,move.id).home,last.p)
    arrived++
  }
  assert.ok(arrived>0&&w.society.traded>0&&w.society.history.length>0)
  society.progressSociety(other,w.time)
  assert.deepEqual(w.society,other.society)
  assert.equal(society.progressSociety(other,time),false)
  society.progressSociety(other,time+dayLength*2000)
  assert.ok(other.society.history.length<=180&&society.validSociety(other.society,net))
})
test('港湾、山地及西部边界连续，住宅有独立门址、室内与通往镇中心的路线',()=>{
  const seed=53451,w=createWorld(seed,now,mind),net=civ.civilization(seed)
  const places=deps['./worldPlaces'].spaces(w)
  for(let y=1;y<map.rows-1;y++){
    const west=nature.environment(seed,-1,y),east=nature.environment(seed,0,y)
    assert.ok(Math.abs(west.height-east.height)<=1)
    if(Math.abs(y-map.tidal(0))>1)assert.equal(west.kind==='water',east.kind==='water')
  }
  const tide=Array.from({length:map.cols},(_,x)=>map.tidal(x))
  assert.ok(Math.max(...tide)-Math.min(...tide)>20)
  for(let p=map.cols+1;p<map.cols*(map.rows-1);p+=11){
    if(map.xOf(p))assert.ok(map.connected(p,p-1)&&map.connected(p,p-map.cols))
  }
  const ids=new Set(),doors=new Set()
  for(const [i,plan] of net.layout.districts.entries()){
    const count=w.society.counts[i]
    const houses=town.citySummary(plan,count).buildings.filter(b=>b.kind==='民居')
    if(count.people>=80)assert.ok(houses.length>=Math.ceil(count.people/16))
    for(const lot of plan.annexes){
      assert.ok(!ids.has(lot.id)&&!doors.has(lot.p)&&!plan.arable.has(lot.p))
      ids.add(lot.id);doors.add(lot.p)
      const path=plan.paths.get(lot.p)
      assert.equal(path[0],net.towns[i].p)
      assert.equal(path.at(-1),lot.p)
      assert.ok(path.every((p,j)=>!j||map.distance(path[j-1],p)===1&&map.connected(path[j-1],p)))
      if(count.city.levels[lot.parent])assert.ok(places.some(p=>p.id===lot.id&&p.p===lot.p&&p.kind===lot.kind))
    }
  }
  assert.ok(ids.size>0&&net.lanes.size>0)
})
test('全景在窄窗及全屏保留完整西岸和大陆，滚轮放大锚定光标并可缩回全景',()=>{
  const camera=deps['./worldCamera'],atlas=deps['./worldAtlas']
  for(const [clientWidth,clientHeight] of [[412,480],[870,740],[1920,1080],[3440,1440]]){
    const size={clientWidth,clientHeight},at={x:clientWidth*.36,y:clientHeight*.44}
    const {dx,dy,scale}=camera.projection(size,camera.panorama)
    assert.ok(dx+atlas.atlasWest*24*scale>=0&&dx+camera.worldWidth*scale<=clientWidth)
    assert.ok(dy>=100&&dy+camera.worldHeight*scale<=clientHeight-100)
    const before=camera.worldPoint(size,camera.panorama,at)
    const close=camera.zoomAt(size,camera.panorama,20,at),after=camera.worldPoint(size,close,at)
    const s=camera.scaleFor(size,close.zoom)
    assert.ok(Math.abs(after.x-before.x)*s<=.51&&Math.abs(after.y-before.y)*s<=.51)
    assert.equal(camera.zoomAt(size,close,100).zoom,camera.maxZoom)
    assert.deepEqual(camera.zoomAt(size,close,.01,at),camera.panorama)
  }
})
test('点选学校屋顶、附楼、家园和码头，夜间公共旁观不影响真实准入或探索记录',()=>{
  const w=createWorld(53451,new Date(2026,11,29,21,5).getTime(),mind)
  const saved=JSON.stringify(w),{spaces,accessReason}=deps['./worldPlaces'],list=spaces(w)
  const {X,Y}=deps['./worldScenery'],{placeAt}=deps['./worldCamera'],{roomView}=deps['./worldRooms']
  const school=list.find(p=>p.kind==='学校'&&civ.civilization(w.seed).layout.districts[p.town].parcels.some(a=>a.p===p.p&&a.wide))
  const home=list.find(p=>p.id==='home'),house=list.find(p=>p.kind==='民居')
  for(const [site,x,y] of [[school,-64,-114],[school,0,-24],[home,0,-21],
      [list.find(p=>p.id.startsWith('q')),0,44],[list.find(p=>p.kind==='法院'),0,-20]]){
    assert.ok(site)
    assert.equal(placeAt(w,{x:X(site.p)+x,y:Y(site.p)+y})?.id,site.id)
  }
  assert.equal(placeAt(w,{x:-300,y:-300}),undefined)
  assert.equal(accessReason(w,school),'非开放时段')
  assert.ok(roomView(w,{place:school.id,room:0}).name.includes('教室'))
  assert.equal(accessReason(w,house),'需要住户邀请')
  assert.equal(deps['./worldRooms'].occupiedRoom(w,house,0),2)
  for(const room of [0,1,2])assert.equal(roomView(w,{place:house.id,room})?.room,room)
  const police=list.find(p=>p.kind==='警察局')
  assert.ok(police)
  assert.equal(roomView(w,{place:police.id,room:2}),undefined)
  assert.equal(roomView(w,{place:school.id,room:80}),undefined)
  assert.equal(JSON.stringify(w),saved)
})
test('新房间布局保留旧家具编号和移位，主门与侧门都能通到设施前方',()=>{
  const {interior,indoorRoute,entrance,backDoor}=deps['./worldInteriors']
  const w=createWorld(53451,now,mind)
  w.built=Object.keys(projects)
  const kinds=new Set(deps['./worldPlaces'].spaces(w).map(p=>p.kind))
  for(const kind of ['餐厅','银行','商贸公司','证券交易所','木工坊','驿路客栈'])kinds.add(kind)
  for(const kind of kinds)for(const p of [19,24]){
    const plan=interior({kind,p,level:3})
    assert.ok(plan.items.length<=64)
    assert.equal(new Set(plan.items.map(o=>o.cell)).size,plan.items.length,kind)
    for(const o of plan.items){
      assert.ok(!plan.cells.has(o.cell)&&plan.cells.has(o.at),kind+o.kind)
      for(const door of [entrance,backDoor])assert.equal(indoorRoute(plan,door,o.at).at(-1),o.at,kind+o.kind)
    }
  }
  for(const cell of [145,154]){
    const m=interior({kind:'民居',p:19,level:1},{moved:{0:cell}})
    assert.deepEqual(m.items.slice(0,7).map(o=>o.kind),['沙发','衣柜','镜子','炉灶','储物柜','床','椅子'])
    assert.equal(m.items[0].cell,cell)
    assert.ok(indoorRoute(m,entrance,m.items[0].at).length)
  }
})
test('到达集市的居民仍在街景，室内未分到家具也保留，旁观不占用家具',()=>{
  const w=createWorld(53451,new Date(2026,11,29,12,0).getTime(),mind)
  const {spaces,roomVisitors,occupants}=deps['./worldPlaces']
  let market=0,total=0
  for(const [i,t] of civ.civilization(w.seed).towns.entries()){
    const all=society.localTravelers(w,i,true)
    const outdoor=all.filter(a=>a.inside===undefined)
    market+=outdoor.filter(a=>a.p===t.market).length
    assert.deepEqual(society.localTravelers(w,i).map(a=>a.key),outdoor.map(a=>a.key))
    for(const site of spaces(w).filter(p=>p.town===i&&p.kind==='学校')){
      const assigned=occupants(w,site),visitors=roomVisitors(w,site)
      total+=visitors.length
      assert.ok(visitors.length>=all.filter(a=>a.inside===site.p).length)
      assert.equal(visitors.filter(a=>a.object!==undefined).length,assigned.length)
      assert.deepEqual(occupants(w,site),assigned)
    }
  }
  assert.ok(market>0&&total>0)
})
test('新版客货运输经过线路，跨日补算与逐时推进一致，资金与在途托管守恒',()=>{
  const seed=851811,time=new Date(2026,4,1,12).getTime(),net=civ.civilization(seed)
  const w=createWorld(seed,time,mind),link=net.links.find(l=>!l.sea&&l.b!==0)
  w.society.counts[link.a].stores=150
  w.society.counts[link.b].stores=0
  const other=structuredClone(w),book=w.society.civic
  const {progressEvents}=deps['./worldEvents']
  let riders=0,freight=0
  for(let i=1;i<=16*24;i++){
    w.time=time+i*3600000
    progressEvents(w,w.time,false)
    for(const line of book.lines){
      assert.ok(line.elapsed<line.duration&&line.riders.length<=line.seats)
      if(line.contract)freight++
      for(const key of line.riders){
        riders++
        assert.equal(w.society.registry.rows.find(row=>row[0]===key)[3],line.from)
      }
    }
    const pending=book.contracts.filter(c=>c.kind==='运输'&&c.state==='有效')
    assert.equal(book.cash.escrow,pending.reduce((n,c)=>n+c.sum,0))
    assert.equal(Object.values(book.cash).reduce((a,b)=>a+b,0),book.supply)
  }
  assert.ok(riders>0&&freight>0&&w.society.traded>0)
  progressEvents(other,w.time,false)
  assert.deepEqual(w.society,other.society)
})
test('流域逐日演变，矿脉不再生，月相潮汐和季节性日照随时空改变',()=>{
  const {daylight,oceanClock}=clock,{basinDay,validBasins}=deps['./worldBiosphere']
  const w=createWorld(72,now,mind),s=w.society,net=civ.civilization(w.seed)
  const a=calendar({time:new Date(2026,5,21,12).getTime()}),b=calendar({time:new Date(2026,11,21,12).getTime()})
  assert.ok(daylight(a,20).rise<daylight(a,320).rise&&daylight(b,20).rise>daylight(b,320).rise)
  assert.notEqual(oceanClock(now,0,0).moon,oceanClock(now+7*dayLength,0,0).moon)
  assert.notEqual(oceanClock(now,0,0).tide,oceanClock(now+3600000,0,0).tide)
  basinDay(net,s,0)
  const patch=s.civic.basins[0],plants=patch.plants.slice()
  patch.reserves[0]=patch.reserves[1]=0
  for(let i=0;i<91;i++){s.day++;basinDay(net,s,1)}
  assert.ok(validBasins(s.civic.basins))
  assert.ok(patch.reserves[0]>0&&patch.reserves[1]===0)
  assert.notDeepEqual(plants,patch.plants)
  patch.water=-1
  assert.equal(validBasins(s.civic.basins),false)
})
test('旧端扣库存和居民离世后接管，断电停播、冷藏耗电、满仓也能处理过期食物',()=>{
  const {api}=setup(),{adjust}=deps['./worldLedger'],{preserve}=deps['./worldProduction']
  const w=createWorld(73,now,mind),s=w.society,r=s.civic.regions[0]
  r.upkeep={houses:0,fleet:0,road:0,sewage:0,power:true,signal:true}
  r.stock.鱼=3;r.stock.果蔬=0;r.stock.废料=10000;r.stock.电力=3
  r.batches=[['鱼',4,0,0]]
  s.civic.lives={999999:{wear:0,winter:false,radio:0,comfort:50,visits:0,met:-1,bond:0,last:0}}
  const loaded=api.parseWorld(JSON.stringify(w))
  assert.deepEqual(loaded.society.civic.lives,{})
  assert.equal(loaded.society.civic.regions[0].batches[0][1],3)
  r.batches[0][1]=3
  const {spread}=deps['./worldNews']
  spread(w,{town:0,id:1,phase:1,kind:'flood'})
  assert.ok(w.events.reports.some(a=>a.via===3))
  preserve(s,0,true)
  assert.equal(r.stock.电力,2)
  assert.equal(r.batches[0][2],1)
  assert.ok(adjust(s,0,{电力:-2}))
  assert.equal(r.upkeep.signal,false)
  spread(w,{town:0,id:2,phase:1,kind:'flood'})
  assert.ok(!w.events.reports.some(a=>a.id===2&&a.via===3))
  preserve(s,0,true);preserve(s,0,true)
  assert.equal(r.stock.鱼,0)
  assert.equal(r.stock.废料,10000)
  assert.equal(r.pollution,3)
  assert.deepEqual(r.batches,[])
})
test('果蔬运抵保留来源与鲜度，长时间延误只转入回收，托管结清一次',()=>{
  const {transportHour,modes}=deps['./worldTransit'],{firm,contract,transfer}=deps['./worldLedger']
  const {api}=setup(),hour=3600000
  for(const age of [2,14]){
    const w=createWorld(72,now,mind),b=w.society.civic,net=civ.civilization(w.seed)
    const {a:from,b:to}=net.links[0],r=b.regions[to]
    const a=firm(to,2),seller=firm(from,0),price=6
    const bill=contract(b,{town:to,kind:'运输',a,b:seller,sum:price,due:b.day+1,rate:0})
    assert.ok(transfer(b,a,'escrow',price,'托管'))
    const line={id:++b.serial,link:0,from,to,mode:0,depart:now-8*hour,duration:hour,elapsed:0,
      seats:modes[0].seats,capacity:modes[0].capacity,cargo:{果蔬:2},fresh:[age,from],contract:bill.id,
      mail:[],riders:[],letters:0,delay:7*hour,held:false}
    b.lines.push(line)
    assert.ok(api.parseWorld(JSON.stringify(w)))
    line.fresh=[15,from]
    assert.equal(api.parseWorld(JSON.stringify(w)),undefined)
    line.fresh=[age,from]
    const before=r.stock.果蔬,cash=b.cash[seller],expense=r.companies[2].expense
    transportHour(w,net);transportHour(w,net)
    assert.equal(b.cash.escrow,0)
    assert.equal(b.cash[seller],cash+price)
    assert.equal(r.companies[2].expense,expense+price)
    assert.equal(r.stock.果蔬,before+(age===2?2:0))
    if(age===2)assert.deepEqual(r.batches[0],['果蔬',2,3,from])
    else assert.equal(r.stock.废料,2)
  }
})
test('缺粮时用真实鱼果配给，废料满仓仍能收割',()=>{
  const {api}=setup(),w=createWorld(23,now,mind),s=w.society,b=s.civic,net=civ.civilization(23)
  const {produceDay}=deps['./worldProduction'],{person,firm,transfer,office}=deps['./worldLedger']
  const i=3,c=s.counts[i],r=b.regions[i]
  const due=s.registry.rows.filter(a=>a[3]===i&&a[0]%10===s.day%10)
  assert.ok(due.length)
  for(const a of [...due.map(row=>person(row[0])),office(i)])transfer(b,a,firm(i,4),b.cash[a],'储蓄')
  c.stores=0;r.protected=1
  Object.assign(r.stock,{鱼:due.length,果蔬:0,种子:0})
  produceDay(net,s,i,0,false)
  assert.equal(r.demand,0)
  assert.equal(r.food.due,due.length)
  assert.equal(r.stock.鱼,0)
  produceDay(net,s,i,0,false)
  assert.equal(r.demand,due.length)
  assert.ok(r.food.pressure>0)
  Object.assign(r,{crop:0,area:2,growth:1200,health:100})
  r.stock.废料=10000
  produceDay(net,s,i,0,false)
  assert.equal(r.crop,-1)
  assert.ok(c.stores>0)
  assert.ok(api.parseWorld(JSON.stringify(w)))
  r.food.pressure=-1
  assert.equal(api.parseWorld(JSON.stringify(w)),undefined)
})
test('农具岗位随持续需求出现和退出，制造用料付薪，测绘实绩不重复入账',()=>{
  const {api}=setup(),w=createWorld(23,now,mind),s=w.society,b=s.civic,net=civ.civilization(23)
  const {employment,toolmaking,discovery,research,specialist}=deps['./worldTrades']
  const i=3,r=b.regions[i],rows=s.registry.rows
  const slot=rows.findIndex(([k,,,town])=>town===i&&b.workers[k][0]===0),key=rows[slot][0],crew=new Set([key])
  r.stock.工具=0;r.stock.木材=3
  employment(net,s,i,[key])
  assert.equal(specialist(r,'木匠'),-1)
  employment(net,s,i,[key])
  assert.equal(population.profile(s,slot).role,'木匠')
  const before=b.cash['r'+key]
  toolmaking(s,i,crew)
  assert.equal(r.stock.木材,0)
  assert.equal(r.stock.工具,2)
  assert.equal(b.cash['r'+key],before+2)
  toolmaking(s,i,crew)
  assert.equal(r.stock.工具,2)
  r.tech=5
  employment(net,s,i,[key])
  assert.equal(population.profile(s,slot).role,'木匠')
  employment(net,s,i,[key]);employment(net,s,i,[key])
  assert.notEqual(population.profile(s,slot).role,'木匠')
  const fog=structuredClone(b.knowledge)
  assert.ok(discovery(s,i,w.home,key))
  assert.equal(discovery(s,i,w.home,key),false)
  assert.deepEqual(b.knowledge,fog)
  r.industry.study=24
  research(net,s,i,crew)
  assert.equal(r.tech,5)
  r.tech=10
  const supply=structuredClone(r.stock)
  research(net,s,i,crew)
  assert.deepEqual(supply,r.stock)
  assert.ok(api.parseWorld(JSON.stringify(w)))
  r.industry.sites=[-1]
  assert.equal(api.parseWorld(JSON.stringify(w)),undefined)
})
test('职业演化采用近期订单，离岗与停业取消岗位收益，熟练工可在产业恢复后回流',()=>{
  const w=createWorld(23,now,mind),s=w.society,b=s.civic,net=civ.civilization(23)
  const {employment,industry,staffed}=deps['./worldTrades']
  const {provisions}=deps['./worldLedger']
  const i=2,r=b.regions[i],key=s.registry.rows.find(a=>a[3]===i&&b.workers[a[0]][0]===2)[0]
  const f=provisions(r)
  industry(r);r.tech=5;r.price=2;r.stock.工具=30
  function month(imports){
    f.imports+=imports
    employment(net,s,i,[key])
  }
  b.workers[key][1]=1;b.workers[key][2]=0
  month(2);month(1)
  assert.equal(staffed(s,i,'采购员'),false)
  b.workers[key][1]=3
  month(1)
  assert.ok(staffed(s,i,'采购员'))
  r.companies[2].closed=true
  assert.equal(staffed(s,i,'采购员'),false)
  r.companies[2].closed=false
  month(0);month(0);month(0)
  assert.equal(staffed(s,i,'采购员'),false)
  month(1);month(1)
  assert.ok(staffed(s,i,'采购员'))
  b.workers[key][0]=1
  assert.equal(staffed(s,i,'采购员'),false)
})
function eraFixture(){
  const w=createWorld(42,now,mind),s=w.society,b=s.civic,net=civ.civilization(w.seed)
  const abyss=deps['./worldAbyss'].ensureAbyss(w),sim=deps['./worldCivSim'],c=sim.ensureCiv(w)
  const t=abyss.towns[1],r=b.regions[1],tech=deps['./worldTechnology'],lab=deps['./worldTrades'].industry(r)
  t.techEra=t.techPeak=1
  const members=s.registry.rows.filter(a=>a[3]===1&&b.workers[a[0]]).map(a=>a[0]).slice(0,3)
  lab.faculty={day:s.day,members,education:55}
  for(const j of [0,2,5])r.companies[j].staff=0
  return {w,s,b,net,abyss,sim,c,t,r,tech,lab}
}
test('世界结算：战债足额放款，到期只还一次，旧违约记录不能反向扣款',()=>{
  const {s,b}=eraFixture(),{office,bank,contract,transfer}=deps['./worldLedger']
  const {defenseBonds,financeDay}=deps['./worldFinance'],a=office(1),l=bank(1)
  b.cash[a]=10;b.cash[l]=79
  assert.equal(defenseBonds(b,1,true),0)
  assert.deepEqual([b.cash[a],b.cash[l]],[10,79])
  b.cash[l]=300
  assert.equal(defenseBonds(b,1,true),1)
  assert.deepEqual([b.cash[a],b.cash[l]],[90,220])
  b.day+=180;financeDay(s);financeDay(s)
  assert.deepEqual([b.cash[a],b.cash[l]],[7,303])
  const legacy=()=>contract(b,{town:1,a,b:l,sum:80,kind:'债券',rate:4,due:b.day+1})
  const unproven=legacy()
  financeDay(s)
  assert.equal(unproven.state,'清算')
  const stale=legacy(),partial=legacy()
  stale.state='违约'
  assert.ok(transfer(b,l,a,55,'战争债券'))
  b.day+=92;financeDay(s)
  assert.deepEqual([stale.state,partial.state,partial.sum,b.cash[a],b.cash[l]],['清算','履行',55,5,305])
})
test('世界结算：停业和无人工厂不能投产，复工后完成试制，留守居民可恢复自治',()=>{
  const {w,s,net,t,r,tech,abyss}=eraFixture(),factory=r.companies[1]
  t.techProgress=95;r.tech=1;r.orders=3
  t.development={ore:14,energy:8,decline:0,projects:['教育 · 工匠传习','军事 · 火药配制']}
  factory.closed=true
  assert.equal(tech.stepTechnology(net,s,t),undefined)
  factory.closed=false;factory.staff=0
  assert.equal(tech.stepTechnology(net,s,t),undefined)
  factory.staff=1
  assert.match(tech.stepTechnology(net,s,t),/火器时代/)
  abyss.groups=[];t.fallen=true;t.occupiedBy=0
  for(let i=1;i<=30;i++){
    s.day++;deps['./worldAbyss'].abyssDay(net,s,w.home,abyss,w.friends)
    assert.equal(t.fallen,i<30)
  }
})
test('世界结算：战时撤离分批到站迁籍，途中不重复迁移，失守可扩大全员撤离',()=>{
  const {api}=setup(),at=new Date(2026,1,16,0).getTime(),w=createWorld(23,at,mind),s=w.society,b=s.civic
  const {totalWorldPopulation,ensureCiv}=deps['./worldCivSim']
  ensureCiv(w)
  const count=totalWorldPopulation(w)
  s.counts[4].stores=180;s.counts[3].stores=180
  population.migrate(s,4,3,8)
  const step=h=>{advance(w,at+h*3600000,mind,false,true);assert.ok(api.parseWorld(JSON.stringify(w)))}
  step(5);step(6);step(8)
  const line=b.lines.find(l=>l.relocation==='evacuate')
  assert.ok(line.elapsed>0&&line.elapsed<line.duration&&line.riders.includes(5))
  assert.equal(s.homes[5],4)
  const copy=structuredClone(s)
  population.migrate(copy,4,3,copy.counts[4].people)
  assert.equal(copy.civic.regions[4].relocation.left,copy.counts[4].people-line.riders.length)
  step(10)
  assert.equal(s.homes[5],3)
  assert.equal(b.workers[5][0],-1)
  assert.equal(totalWorldPopulation(w),count)
  step(30);step(36)
  assert.deepEqual([s.counts[4].people,s.counts[3].people,w.abyss.towns[3].refugees],[81,42,8])
  assert.equal(b.regions[4].relocation,undefined)
})
test('世界结算：重建队到站才复业，破产工厂保持关闭',()=>{
  const {api}=setup(),at=new Date(2026,1,16,0).getTime(),w=createWorld(23,at,mind),s=w.society,r=s.civic.regions[3]
  const t=deps['./worldAbyss'].ensureAbyss(w).towns[3]
  population.applyWarCasualties(s,3,s.counts[3].people,w.friends)
  t.fallen=true;r.companies[1].closed=true
  deps['./worldLedger'].abandon(s,3)
  population.migrate(s,4,3,8)
  advance(w,at+6*3600000,mind,false,true)
  assert.ok(t.fallen&&r.companies.every(a=>a.closed))
  advance(w,at+10*3600000,mind,false,true)
  assert.ok(!t.fallen&&s.counts[3].people>0)
  assert.equal(r.food.abandoned,undefined)
  assert.deepEqual(r.companies.map(a=>a.closed),[false,true,false,false,false,false])
  assert.ok(api.parseWorld(JSON.stringify(w)))
})
test('世界结算：旧档在途访客纠正错籍并保留票据，不能再被战时征用',()=>{
  const {api}=setup(),w=createWorld(23,now,mind),s=w.society,b=s.civic
  let bus
  for(let h=1;h<=96&&!bus;h++){
    advance(w,now+h*3600000,mind,false,true)
    bus=b.lines.find(l=>l.guests?.some(k=>k>=s.homes.length)&&!l.boarding)
  }
  const key=bus.guests.find(k=>k>=s.homes.length),row=s.registry.rows.find(a=>a[0]===key)
  const target=(bus.from+2)%s.counts.length
  row[3]=target;s.counts[bus.from].people--;s.counts[target].people++
  const saved=api.parseWorld(JSON.stringify(w)).society
  assert.equal(saved.registry.rows.find(a=>a[0]===key)[3],bus.from)
  assert.ok(saved.civic.lines.some(l=>l.guests?.includes(key)))
  assert.ok(!population.applyWarCasualties(saved,bus.from,5000).some(a=>a.key===key))
  const named=structuredClone(s)
  const slot=named.homes.findIndex((i,k)=>i===bus.from&&k>1&&!b.visitors[k])
  assert.ok(slot>=0)
  const guest=named.registry.rows[slot],id=guest[0]
  named.civic.lines.find(l=>l.id===bus.id).guests.push(id)
  named.civic.visitors[id]={...named.civic.visitors[key]}
  named.homes[slot]=guest[3]=target
  named.counts[bus.from].people--;named.counts[target].people++
  const fixed=api.parseWorld(JSON.stringify({...w,society:named})).society
  assert.equal(fixed.homes[slot],bus.from)
  assert.equal(fixed.registry.rows[slot][3],bus.from)
})
test('世界结算：驾驶按里程扣油，目的地不能提前购物，旧车可跨时代加油',()=>{
  const {w,net,c,sim,t,b}=eraFixture(),j=deps['./worldJourney']
  const route=net.links.find(l=>!l.sea).route.slice(0,60)
  c.pet.vehicleId='motorbike'
  const m=j.planWalk(w,route)
  w.job={start:now,end:m.arrival+1000,act:'explore',thought:'',route,march:m}
  assert.ok(j.validJourney(w)&&m.fuel>0)
  assert.match(j.journeyInfo(w).mode,/摩托/)
  assert.deepEqual(sim.petCivShopOptions(w),[])
  const mid=Math.floor((now+m.arrival)/2)
  j.travelCost(w,mid);w.time=mid
  const empty=structuredClone(w)
  empty.civ.pet.vehicleFuel=0
  assert.equal(j.validJourney(empty),false)
  j.travelCost(w,m.arrival);w.time=m.arrival
  assert.equal(c.pet.vehicleFuel,100-m.fuel)
  c.pet.vehicleId='ev_pickup'
  assert.ok(j.validJourney(w))
  c.pet.vehicleId='motorbike';c.pet.vehicleFuel=0
  assert.equal(j.planWalk(w,route).vehicle,undefined)
  w.job={route:[net.towns[1].p],start:w.time,end:w.time+60000,act:'rest',thought:''}
  w.bag.coin=b.cash.pet=15;t.techEra=4;c.towns[1].stock.燃油=7
  sim.stepCivRealtime(w,net,60000,w.time,true)
  assert.equal(b.cash.pet,15)
  assert.ok(sim.buyPetCivUpgrade(w,'refill').ok)
  assert.deepEqual([w.bag.coin,b.cash.pet,c.pet.vehicleId,c.pet.vehicleFuel,c.towns[1].stock.燃油],[10,10,'motorbike',100,2])
  w.bag.coin=b.cash.pet=200;c.pet.gearEra=4;c.pet.vehicleFuel=0;c.towns[1].stock.燃油=6
  sim.stepCivRealtime(w,net,60000)
  assert.deepEqual([w.bag.coin,c.pet.vehicleId,c.pet.vehicleFuel],[195,'motorbike',100])
  w.job.survey=true;w.job.march=j.planWalk(w,w.job.route,60000)
  assert.deepEqual(sim.petCivShopOptions(w),[])
})
test('世界结算：野外拦截不损城墙，真实攻城扣除人口，负货物被拒绝',()=>{
  const {w,net,c,sim,t}=eraFixture(),d=c.towns[1].demo,wall=t.wall
  d.adult+=20;d.total+=20;c.totalMacroPop+=20
  const pop=d.total
  const battle=defenderKind=>({id:c.nextId++,kind:'siege',attackerKind:'monster_raid',defenderKind,status:'active',p:net.towns[1].p,town:1,era:1,damageType:'melee',
    attackerName:'袭击者',defenderName:'守卫',attHp:1000,attMax:1000,defHp:1,defMax:1,rounds:1,startedAt:now-600000,lastAt:now-600000})
  c.battles=[battle('patrol')]
  sim.stepCivRealtime(w,net,600000)
  assert.deepEqual([t.wall,d.total],[wall,pop])
  c.battles=[battle('town_wall')]
  sim.stepCivRealtime(w,net,600000)
  assert.ok(t.wall<wall&&d.total<pop&&d.total===d.young+d.adult+d.elder)
  assert.deepEqual([t.casualties,w.abyss.totalCasualties],[pop-d.total,pop-d.total])
  const u=c.units[0]
  u.mission='trade';u.cargo={粮食:1}
  assert.ok(deps['./worldCivSave'].validCiv(w))
  u.cargo.粮食=-1
  assert.equal(deps['./worldCivSave'].validCiv(w),false)
})
test('世界结算：围城援粮按班次在途，抵达一次入库，拒绝混入托管货款',()=>{
  const {api}=setup(),{transportHour,lineMode,modes}=deps['./worldTransit'],hour=3600000
  let at=new Date(2026,1,16,5).getTime()
  while(calendar({time:at}).day%3)at+=dayLength
  const w=createWorld(23,at,mind),net=civ.civilization(23),s=w.society,b=s.civic
  const {towns}=deps['./worldAbyss'].ensureAbyss(w),from=4,to=3
  towns[from].roles.hauler=1;towns[to].underSiege=true
  s.counts[from].stores=175;s.counts[to].stores=80
  const link=net.links.findIndex(l=>[l.a,l.b].includes(from)&&[l.a,l.b].includes(to))
  const h=modes[lineMode(net,s,link)].hours[0]
  w.time=w.stamp=at+(h-6)*hour
  w.job={act:'rest',start:w.time,end:w.time+12*hour,route:[w.home],thought:''}
  const supplies=towns[to].supplies,stock=towns[from].supplies
  const empty=structuredClone(w)
  empty.abyss.towns[from].supplies=0
  transportHour(empty,net)
  assert.equal(empty.society.civic.lines.find(l=>l.from===from&&l.to===to).aid,0)
  assert.ok(api.parseWorld(JSON.stringify(empty)))
  transportHour(w,net)
  const line=b.lines.find(l=>l.aid&&l.from===from&&l.to===to)
  assert.equal(line.cargo.粮食,6)
  assert.deepEqual([line.aid,towns[from].supplies],[10,stock-10])
  assert.deepEqual([s.counts[from].stores,s.counts[to].stores,towns[to].supplies],[169,80,supplies])
  assert.ok(api.parseWorld(JSON.stringify(w)))
  line.contract=2
  assert.equal(api.parseWorld(JSON.stringify(w)),undefined)
  delete line.contract
  for(let i=0;i<2;i++){w.time+=hour;transportHour(w,net)}
  assert.deepEqual([s.counts[to].stores,towns[to].supplies],[86,supplies+10])
  for(let i=0;i<2;i++){w.time+=hour;transportHour(w,net)}
  assert.deepEqual([b.regions[to].food.imports,towns[to].supplies],[6,supplies+10])
})
function closeRoad(w,link,p,start,end=start+4*dayLength){
  const active=start<=w.time
  w.events.active.push({kind:'closure',id:++w.events.serial,link,town:civ.civilization(w.seed).links[link].a,p,start,end,
    phase:active?3:0,due:active?end:start,cause:0,strength:1,crew:[],help:0,people:[],plot:-1,detail:'道路受损'})
}
function islandTrip(){
  const {petPay,office}=deps['./worldLedger'],w=createWorld(42,now,mind)
  w.built.push('pier','bridge');w.pack={food:90,water:90,tent:12};w.lands[11].visits=1
  assert.ok(petPay(w,office(0),-16,'工资'))
  w.job={act:'rest',route:[80531],start:now,end:now+15000,thought:engine.aiThinkingThought}
  const fish=t=>{
    t.aiOrder={day:t.society.day,at:t.time,act:'fish',region:11,thought:'去海岛钓鱼'}
    assert.ok(engine.applyPendingAiOrder(t,mind))
    assert.ok(t.job.route.some(q=>map.terrain(t.seed,q)==='ferry'))
  }
  fish(w)
  return {w,fish}
}
test('联动边界：登船前封路，读档改道与返程只收一次往返船票',()=>{
  const {api}=setup(),{prepare,planWalk,travelCost}=deps['./worldJourney']
  const {w,fish}=islandTrip(),p=95924,start=now+367618
  assert.ok(w.job.route.includes(p))
  closeRoad(w,2,p,start)
  advance(w,start,mind,false,true)
  const t=api.parseWorld(JSON.stringify(w))
  assert.ok(t);fish(t)
  assert.ok(!t.job.route.includes(p))
  const back=t.job.route.slice().reverse()
  travelCost(t,t.job.march.arrival);t.time=t.job.march.arrival
  assert.equal(prepare(t,back,planWalk(t,back)),undefined)
  assert.equal(t.bag.coin,8)
  assert.deepEqual(t.society.civic.entries.filter(e=>e[1]==='pet'&&e[4]==='售票').map(e=>e[3]),[8])
})
test('联动边界：渡轮航行中陆路中断，靠岸后才改道',()=>{
  const {w}=islandTrip(),{prepare,planWalk,stepTimeAt}=deps['./worldJourney'],{api}=setup()
  const route=w.job.route.slice().reverse(),march=planWalk(w,route)
  assert.equal(prepare(w,route,march),undefined)
  w.job={act:'explore',route,start:now,end:march.arrival+60000,thought:'回家',march}
  const first=route.findIndex(p=>map.terrain(w.seed,p)==='ferry')
  const land=route.findIndex((p,i)=>i>first&&map.terrain(w.seed,p)!=='ferry')
  const start=stepTimeAt(w,first+2),arrival=stepTimeAt(w,land)
  closeRoad(w,2,95924,start)
  advance(w,start-15000,mind,false,true);advance(w,start,mind,false,true)
  assert.equal(w.job.route.length,route.length)
  const saved=api.parseWorld(JSON.stringify(w))
  assert.ok(saved)
  advance(saved,arrival,mind,false,true)
  assert.deepEqual(saved.job.route,[route[land]])
  assert.equal(saved.bag.coin,8)
})
test('联动边界：途中封路，援粮须等解封才能入库',()=>{
  const {api}=setup(),at=new Date(2026,1,18,0).getTime(),h=3600000
  const w=createWorld(23,at,mind),s=w.society,t=w.abyss.towns,net=civ.civilization(w.seed)
  t[4].roles.hauler=1;t[4].supplies=10;t[3].underSiege=true
  s.counts[4].stores=175;s.counts[3].stores=80
  const before=t[3].supplies
  advance(w,at+6*h,mind,false,true)
  const line=s.civic.lines.find(l=>l.from===4&&l.to===3&&l.aid===10)
  assert.equal(line.depart,at+6*h)
  const road=net.links[line.link].route
  closeRoad(w,line.link,road[Math.floor(road.length/2)],line.depart+60000,at+102*h)
  advance(w,at+6.5*h,mind,false,true)
  assert.ok(deps['./worldTransit'].runFraction(w.time,line)<.5)
  const saved=api.parseWorld(JSON.stringify(w))
  assert.ok(saved)
  advance(saved,at+7*h,mind,false,true)
  const run=saved.society.civic.lines.find(l=>l.id===line.id)
  assert.ok(run?.held&&run.elapsed<run.duration)
  assert.deepEqual([saved.society.counts[3].stores,saved.abyss.towns[3].supplies],[80,before])
  saved.events.active=saved.events.active.filter(e=>e.kind!=='closure')
  advance(saved,at+10*h,mind,false,true)
  assert.equal(saved.abyss.towns[3].supplies,before+10)
})
test('联动边界：撤离队封路过夜，目的地陷落后不得继续迁入',()=>{
  const {api}=setup(),at=new Date(2026,1,16,0).getTime(),h=3600000
  const w=createWorld(23,at,mind),s=w.society,net=civ.civilization(w.seed)
  s.counts[3].stores=s.counts[4].stores=180
  population.migrate(s,3,4,4)
  advance(w,at+5*h,mind,false,true)
  const run=s.civic.lines.find(l=>l.relocation==='evacuate'),keys=[...run.riders]
  assert.equal(keys.length,4)
  const road=net.links[run.link].route
  closeRoad(w,run.link,road[Math.floor(road.length/2)],w.time,at+29*h)
  advance(w,at+23*h,mind,false,true)
  assert.ok(run.held&&!run.elapsed)
  const a=w.abyss,t=a.towns[4],g=a.groups[0]
  Object.assign(t,{wall:0,siegeDays:4,underSiege:true})
  g.pop=300
  Object.assign(a.sites.find(v=>v.id===g.siteId),{p:net.towns[4].p+5,surface:true,depth:0})
  advance(w,at+24*h,mind,false,true)
  assert.ok(t.fallen)
  const saved=api.parseWorld(JSON.stringify(w))
  assert.ok(saved)
  advance(saved,at+33*h,mind,false,true)
  assert.ok(keys.every(k=>saved.society.registry.rows.find(r=>r[0]===k)?.[3]===3))
  assert.equal(saved.abyss.towns[4].refugees,0)
})
test('联动边界：空城停产停招，旧库存不抹除',()=>{
  const w=createWorld(23,now,mind),s=w.society,i=3,r=s.civic.regions[i],c=w.civ,t=c.towns[i]
  population.applyWarCasualties(s,i,s.counts[i].people,w.friends)
  deps['./worldLedger'].abandon(s,i)
  const previous=t.demo.total
  c.totalMacroPop+=20;t.demo.total+=20;t.demo.adult+=20
  deps['./worldCivSim'].stepCivDay(civ.civilization(23),s,w.abyss,w,s.counts.map((c,j)=>({people:j===i?previous:c.people,births:0})))
  t.stock={原木:7};s.counts[i].stores=0
  advance(w,now+66*3600000,mind,false,true)
  assert.deepEqual([t.demo.total,t.foodOutput,t.gov.police,t.forces.army,s.counts[i].stores],[0,0,0,0,0])
  assert.deepEqual(t.stock,{原木:7})
  const defense=w.abyss.towns[i]
  assert.deepEqual([t.demo.displaced,r.water,r.upkeep.power,r.upkeep.signal,defense.scoutNet,defense.roles.soldier],[20,0,false,false,0,0])
  assert.ok(r.companies.every(co=>co.closed)&&setup().api.parseWorld(JSON.stringify(w)))
})
test('联动边界：输油不能抵扣电力缺口',()=>{
  const w=createWorld(23,now,mind),net=civ.civilization(w.seed),a=w.abyss,c=w.civ
  const link=net.links.findIndex(l=>!l.sea),{a:i,b:k}=net.links[link]
  a.towns[i].techEra=a.towns[i].techPeak=3;a.towns[k].techEra=a.towns[k].techPeak=4
  c.towns[i].stock.原油=90;c.towns[k].stock.原油=0;c.towns[k].stock.电力=0
  c.energyLinks=[{id:c.nextId++,kind:'pipeline',from:i,to:k,link,capacity:30,flow:0,hp:100,broken:false}]
  const control=structuredClone(w)
  control.civ.energyLinks=[]
  for(const z of [control,w])advance(z,now+19*3600000,mind,false,true)
  assert.equal(c.towns[k].stock.原油,30)
  assert.equal(c.towns[k].powerDeficit,control.civ.towns[k].powerDeficit)
})
function nextShock(kind,lucky){
 const w=createWorld(23,now,mind),s=w.society,net=civ.civilization(w.seed),a=w.abyss,sim=deps['./worldCivSim'],c=sim.ensureCiv(w)
 const i=0,t=c.towns[i],g=t.gov,p=g.prison
 c.gangs=c.gangs.filter(x=>x.town!==i)
 g.crimeRate=97
 Object.assign(p,{powerLost:true,inmates:0,lifeInmates:2})
 if(lucky)c.gangs.push({id:c.nextId++,town:i,p:net.towns[i].p,name:'团伙',members:1})
 const f=deps['./worldLedger'].provisions(s.civic.regions[i])
 if(kind==='market')f.pressure=145
 const ch=c.chaos
 const chain={id:1,originTown:i,originKind:'society',status:'active',intensity:1,nextDay:c.day,steps:[{town:i,domain:'grid'}]}
 Object.assign(ch,{chains:[chain],lastDay:c.day-1,x:.05,y:lucky?.5:.1,tension:95})
 sim.stepChaosDay(net,s,a,c,w)
 return {step:chain.steps[1],gang:c.gangs.find(x=>x.town===i),p,f}
}
test('联动边界：治安事件拘捕人数不得超过实际成员',()=>{
  const {gang,p,step}=nextShock('order',true)
  assert.equal(step.domain,'order')
  assert.deepEqual([gang.members,p.inmates],[0,1])
})
test('联动边界：越狱组成人数来自实际释放的囚犯',()=>{
  const {gang,p,step}=nextShock('order',false)
  assert.equal(step.domain,'order')
  assert.deepEqual([gang.members,p.lifeInmates],[2,0])
})
test('联动边界：恶化事件不会降低高位缺粮压力',()=>{
  const {f,step}=nextShock('market',false)
  assert.equal(step.domain,'market')
  assert.equal(f.pressure,159)
})
test('联动边界：断粮徒步队不迁入陷落地，旧档无战时标识也能返程',()=>{
  const {api}=setup(),at=new Date(2026,1,16,0).getTime(),h=3600000
  const w=createWorld(23,at,mind),s=w.society,b=s.civic
  s.counts[4].stores=0;s.counts[3].stores=180
  deps['./worldLedger'].provisions(b.regions[4]).pressure=60
  b.regions[4].stock.燃料=0
  advance(w,at+6*h,mind,false,true)
  const run=b.lines.find(l=>l.foot&&l.from===4&&l.to===3)
  assert.equal(run.riders.length,4)
  w.abyss.towns[3].fallen=true
  advance(w,at+7*h,mind,false,true)
  assert.ok(run.withdrawing)
  const saved=api.parseWorld(JSON.stringify(w))
  assert.ok(saved)
  advance(saved,at+10*h,mind,false,true)
  assert.ok(run.riders.every(k=>saved.society.registry.rows.find(r=>r[0]===k)?.[3]===4))
})
test('联动边界：班车退回迁居乘客，随车货款和信件只结算一次',()=>{
  const at=new Date(2026,1,17,0).getTime(),h=3600000,{api}=setup()
  const w=createWorld(23,at,mind),s=w.society,b=s.civic
  s.counts[4].stores=0;s.counts[3].stores=180
  deps['./worldLedger'].provisions(b.regions[4]).pressure=60
  b.letters[4]=2
  for(const i of [4,3,0,7])b.regions[i].stock.工具=i===4?16:i===3?0:2
  advance(w,at+6*h,mind,false,true)
  const line=b.lines.find(l=>l.from===4&&l.to===3&&l.riders.length)
  const keys=[...line.riders],order=b.contracts.find(c=>c.id===line.contract),before=b.delivered[3]
  assert.deepEqual([keys.length,line.cargo.工具,line.letters],[4,3,2])
  w.abyss.towns[3].fallen=true
  advance(w,at+7*h,mind,false,true)
  assert.ok(line.withdrawing&&order.state==='履行')
  const saved=api.parseWorld(JSON.stringify(w))
  assert.ok(saved)
  advance(saved,at+9*h,mind,false,true)
  assert.equal(saved.society.civic.delivered[3]-before,2)
  assert.ok(!saved.society.civic.lines.some(l=>l.id===line.id))
  assert.ok(keys.every(k=>saved.society.registry.rows.find(r=>r[0]===k)?.[3]===4))
  assert.ok(api.parseWorld(JSON.stringify(saved)))
})
test('联动边界：临近到站撤回不跳格，返程沿抢修后的路走',()=>{
  const {api}=setup(),at=new Date(2026,1,16,0).getTime(),h=3600000
  const net=civ.civilization(23),tr=deps['./worldTransit']
  const w=createWorld(23,at,mind),s=w.society
  s.counts[3].stores=s.counts[4].stores=180
  population.migrate(s,3,4,4)
  advance(w,at+9*h-360,mind,false,true)
  const line=s.civic.lines.find(l=>l.relocation==='evacuate')
  const from=tr.position(w,net,line).progress,road=net.links[line.link].route
  w.abyss.towns[4].underSiege=true
  advance(w,at+9*h,mind,false,true)
  assert.ok(line.withdrawing)
  assert.equal(tr.position(w,net,line).progress,from)
  tr.stopAtClosure(w,net,road[52])
  const detour=map.path(23,road[50],road[54],[],p=>p!==road[52]&&net.layout.land.get(p)?.street!==false&&civ.openLand(23,p))
  w.events.routes[line.link]=road.slice(0,50).concat(detour,road.slice(55))
  advance(w,at+10*h,mind,false,true)
  assert.ok(line.track.length>road.length&&!line.track.includes(road[52]))
  assert.equal(tr.position(w,net,line).p,net.towns[4].p)
  assert.ok(api.parseWorld(JSON.stringify(w)))
})
test('联动边界：同城同日出生和死亡各自计数，解除围困后清除旧避难人数',()=>{
  const at=now+65*dayLength,w=createWorld(23,at,mind),s=w.society,d=w.civ.towns[5].demo
  const row=s.registry.rows.filter(r=>r[3]===5&&r[5]>=0).at(-1)
  row[1]=s.day-Math.ceil(111*365.2425)
  const before=d.total,key=s.registry.next
  w.abyss.sites[0].shelterPop=30
  society.progressSociety(w,at+dayLength)
  assert.ok(s.registry.rows.some(r=>r[0]===key&&r[3]===5))
  assert.deepEqual([d.births,d.deaths,d.total,w.abyss.sites[0].shelterPop],[1,1,before,0])
})
test('联动边界：储电用尽后实验室停产，反应堆消耗的晶核不能隔日重生',()=>{
  const net=civ.civilization(23),h=3600000
  for(const era of [4,5]){
    const w=createWorld(23,now,mind),c=w.civ,t=c.towns[0],a=w.abyss.towns[0]
    c.facilities=[];c.energyLinks=[]
    c.zones=[{id:c.nextId++,town:0,kind:'protein_lab',p:net.towns[0].p,era:4,scale:1,hp:100}]
    a.techEra=a.techPeak=era
    t.stock={}
    if(era===4)t.stock.电力=200
    else{
      a.materials.core=1
      c.facilities.push({id:c.nextId++,town:0,kind:'crystal_reactor',p:net.towns[0].p,era,hp:100,active:true})
    }
    advance(w,now+19*h,mind,false,true)
    assert.ok(t.livestockOutput>0&&!t.powerDeficit&&!t.gov.prison.powerLost)
    if(era===5)assert.ok(!a.materials.core&&t.powerGen>0)
    else assert.ok(t.stock.电力<=200-t.powerDemand)
    advance(w,now+43*h,mind,false,true)
    assert.equal(t.powerGen,0)
    if(era===4){
      advance(w,now+67*h,mind,false,true)
      assert.ok(t.gov.prison.powerLost&&!t.livestockOutput&&!t.stock.电力)
      const r=w.society.civic.regions[0]
      assert.ok(r.outages>0&&r.upkeep.blackout&&!r.upkeep.power&&!r.upkeep.signal)
      t.stock.电力=400
      advance(w,now+91*h,mind,false,true)
      assert.ok(!r.upkeep.blackout&&r.upkeep.power&&!t.gov.prison.powerLost)
    }
    assert.ok(setup().api.parseWorld(JSON.stringify(w)))
  }
})
test('联动边界：电网抢修只接入实际备用电量，缺电状态同步至公共设施',()=>{
  for(const supply of [0,15,90]){
    const w=createWorld(23,now,mind),net=civ.civilization(23),s=w.society,c=w.civ,t=c.towns[0],r=s.civic.regions[0]
    c.facilities=[];c.zones=[];c.energyLinks=[];t.stock={};r.stock.电力=supply
    w.abyss.towns[0].techEra=w.abyss.towns[0].techPeak=4
    const chain={id:1,originTown:0,originKind:'npc',status:'active',intensity:1,nextDay:c.day,steps:[{day:c.day-1,town:0,p:net.towns[0].p,domain:'order',title:'前日',effect:'抢修'}]}
    Object.assign(c.chaos,{x:.05,y:.5,tension:95,lastDay:c.day-1,chains:[chain]})
    deps['./worldCivSim'].stepCivDay(net,s,w.abyss,w)
    const used=Math.min(18,Math.max(0,supply-1))
    assert.equal(chain.steps[1].domain,'grid')
    assert.deepEqual([t.powerDeficit,r.stock.电力,t.stock.电力??0],[t.powerDemand-used,supply-used,0])
    assert.ok(r.outages>0&&t.gov.prison.powerLost&&!r.upkeep.power)
    assert.ok(setup().api.parseWorld(JSON.stringify(w)))
  }
})
function visitWorld(hour=13,seed=23,bond=5){
  const w=createWorld(seed,new Date(2027,4,16,hour,19).getTime(),mind)
  w.home=map.cottages[0]
  w.built.push('house')
  w.friends[1]=bond
  if(bond)w.society.civic.knowledge.people.push(1)
  w.job={act:'rest',route:[w.home],start:w.time,end:w.time+15000,thought:engine.aiThinkingThought}
  return w
}
function orderVisit(w,opts={}){
  w.aiOrder={day:w.society.day,at:w.time,act:'visit',thought:'想去阿松家坐坐。',...opts}
  assert.ok(engine.applyPendingAiOrder(w,mind))
}
test('真实拜访：按旧指令的人名走到工坊，见到阿松才交谈，不使用家具或重复结算',()=>{
  const {api}=setup()
  const reload=w=>api.parseWorld(JSON.stringify(w))
  let w=visitWorld(8)
  orderVisit(w)
  assert.equal(w.job.visitKey,1)
  assert.equal(w.job.route.at(-1),society.resident(w,1).home)
  assert.ok(w.job.route.length>1&&!w.job.stay)
  w=reload(w)
  advance(w,w.job.march.arrival+30000,mind,false,true)
  w=reload(w)
  assert.equal(w.job.stay.id,'forge')
  const view=deps['./worldRooms'].roomView(w)
  assert.match(view.name,/交谈/)
  assert.equal(deps['./worldRooms'].occupiedRoom(w,view.place,1),view.room)
  const host=view.people.find(v=>v.a.key===1).pos
  assert.equal(Math.max(Math.abs(view.pet.x-host.x),Math.abs(view.pet.y-host.y)),24)
  assert.equal(w.friends[1],5)
  const energy=w.energy
  w.aiOrder={day:w.society.day,at:w.time,act:'visit',thought:'想去阿松家坐坐。',visitKey:1}
  advance(w,w.job.end,mind,false,true)
  assert.equal(w.aiOrder,undefined)
  assert.match(w.journal[0].text,/在工坊的.*和阿松聊/)
  assert.equal(w.friends[1],6)
  assert.ok(w.energy<energy)
  w=reload(w)
  orderVisit(w,{visitKey:1})
  assert.ok(w.job.replan)
  assert.equal(w.friends[1],6)
})
test('真实拜访：在门口就能进门，编号零有效，冲突和未结识的居民不能被替换',()=>{
  const {api}=setup()
  for(const id of [0,1]){
    const w=visitWorld(18)
    w.friends[0]=5
    w.job.route=[society.resident(w,id).home]
    orderVisit(w,{visitKey:id,thought:'去找'+engine.neighbors[id]+'。'})
    assert.equal(w.job.route.length,1)
    assert.equal(w.job.stay.host,id)
    assert.ok(api.parseWorld(JSON.stringify(w)))
    advance(w,w.job.end,mind,false,true)
    assert.equal(w.friends[id],6)
    assert.equal(w.friends[1-id],5)
  }
  for(const key of [0,999999]){
    const w=visitWorld(18)
    w.friends[0]=5
    orderVisit(w,{visitKey:key})
    assert.ok(w.job.replan)
    assert.ok(!w.journal.some(e=>e.text.includes('阿松')))
    assert.ok(api.parseWorld(JSON.stringify(w)))
    w.job.visitKey=0
    assert.equal(api.parseWorld(JSON.stringify(w)),undefined)
  }
})
test('真实拜访：外出、中途离开和旧档独处均不算见面，街头见到本人才增加关系',()=>{
  const {api}=setup()
  for(const hour of [9,13]){
    const w=visitWorld(hour)
    orderVisit(w,{visitKey:1})
    advance(w,w.job.march.arrival,mind,false,true)
    assert.equal(!!w.job.stay,hour===9)
    advance(w,w.job.end,mind,false,true)
    assert.equal(w.friends[1],5)
    assert.match(w.journal[0].text,/没见到/)
    assert.equal(w.journal[0].visitKey,1)
  }
  const legacy=visitWorld()
  legacy.job={...legacy.job,act:'visit',end:legacy.time+1815000,thought:'找朋友。',stay:{id:'home',entry:0,object:0}}
  const old=api.parseWorld(JSON.stringify(legacy))
  assert.ok(old&&!deps['./worldPlaces'].activeStay(old))
  advance(old,old.job.end,mind,false,true)
  assert.equal(old.friends[1],5)
  assert.doesNotMatch(old.journal[0].text,/交谈/)
  assert.ok(api.parseWorld(JSON.stringify(old)))
  const street=visitWorld(13,42,0)
  orderVisit(street,{visitKey:1})
  advance(street,street.job.end,mind,false,true)
  assert.equal(street.friends[1],1)
  assert.match(street.journal[0].text,/阿松/)
})
test('真实拜访：等待见面结果再规划，连续一小时重复指令不能刷屏或原地空转',async()=>{
  for(const rate of [24,60,360]){
    const reply=rate===60?{reply:'friends'}:{act:'visit',visitKey:1,thought:'去找阿松。'}
    const w=visitWorld()
    w.clock={foreground:rate,background:rate,offline:rate,paused:false,rate,realAt:w.time,dayStart:calendar(w).day}
    const {api,calls,localStorage}=setup(reply)
    api.saveWorld('one',w,localStorage)
    const life=api.worldLife()
    for(let i=0;i<=3600/rate;i++){
      life.tick({doc,native:true,allowModel:true,provider:'deepseek'},w.time+i*1000)
      await Promise.resolve()
    }
    await life.flush()
    life.close()
    const saved=api.loadWorld('one',localStorage).saved
    const orders=calls.filter(c=>c.args.action==='worldPlan').map(c=>c.args.payload)
    assert.ok(orders.length>=2&&orders.length<=6)
    assert.ok(orders[0].knownPeople.some(p=>p.key===1))
    assert.ok(!orders[1].knownPeople.some(p=>p.key===1))
    assert.ok(orders[1].recentLife.some(text=>text.includes('没见到阿松')))
    assert.equal(saved.journal.filter(e=>e.visitKey===1).length,1)
    assert.ok(!saved.journal.some(e=>e.text.includes('在家的客厅里交谈')))
    assert.ok(saved.journal.some(e=>e.at>w.time+600000&&!e.text.includes('拜访')))
  }
})
test('真实拜访：一倍速收到延迟回包后从当下退避，让日常决策接手',async()=>{
  const w=visitWorld()
  w.clock={foreground:1,background:1,offline:1,paused:false,rate:1,realAt:w.time,dayStart:calendar(w).day}
  w.journal.unshift({at:w.time,text:'没见到阿松。',visitKey:1,important:false})
  let answer
  const {api,calls,localStorage}=setup(cmd=>cmd==='companion_chat'?new Promise(resolve=>answer=resolve):undefined)
  api.saveWorld('one',w,localStorage)
  const life=api.worldLife()
  for(let i=0;i<45;i++){
    life.tick({doc,native:true,allowModel:true,provider:'deepseek'},w.time+i*1000)
    if(i===21)answer({act:'visit',visitKey:1,thought:'去找阿松。'})
    await Promise.resolve()
    await Promise.resolve()
  }
  await life.flush()
  life.close()
  assert.equal(calls.filter(c=>c.args.action==='worldPlan').length,1)
  const saved=api.loadWorld('one',localStorage).saved
  assert.notEqual(saved.job.thought,engine.aiThinkingThought)
  assert.notEqual(saved.job.act,'visit')
})
test('真实拜访：原地入户跨过离线补算上限仍结算一次，记忆区分好友全名和扑空',()=>{
  for(const hour of [8,13]){
    const {api,bridge,localStorage}=setup(),w=visitWorld(hour,23,4)
    w.job.route=[society.resident(w,1).home]
    const prev=bridge.captureWorldSnapshot(w),state=bridge.loadBridgeState('one',now,localStorage)
    orderVisit(w)
    const at=w.job.end
    advance(w,at+offlineLimit+60000,mind,false,true)
    const saved=api.parseWorld(JSON.stringify(w))
    advance(saved,saved.time+60000,mind,false,true)
    assert.equal(saved.friends[1],hour===8?5:4)
    assert.deepEqual(saved.journal.filter(e=>e.visitKey===1).map(e=>e.at),[at])
    const [item]=bridge.collectWorldSyncItems(prev,saved,state,now+10000)
    assert.match(item.memoryText,hour===8?/阿松成了好朋友/:/没见到阿松/)
    assert.equal(item.tone,hour===8?'轻快':'波折')
    assert.ok(state.pendingRoutine.every(t=>!t.includes('「思考」')))
  }
})
test('真实拜访：不能隔着班车和乘客谈话，途中登车也不能结算',()=>{
  const w=visitWorld(14),b=w.society.civic,net=civ.civilization(w.seed)
  const link=net.links.findIndex(l=>l.a===0||l.b===0),edge=net.links[link]
  const {seats,capacity,speed}=deps['./worldTransit'].modes[0]
  const metres=deps['./worldTravel'].routeProfile(net,edge.route).metres
  b.lines.push({id:++b.serial,link,from:0,to:edge.a||edge.b,mode:0,depart:w.time-19*60000,
    duration:Math.ceil(metres*3600/speed),elapsed:0,delay:0,held:true,seats,capacity,metres,cargo:{},mail:[],riders:[1],letters:0})
  const p=society.resident(w,1).p
  w.job.route=[p]
  orderVisit(w,{visitKey:1})
  assert.ok(w.job.replan)
  assert.equal(society.encounter(w,p,false,1),undefined)
  w.job={act:'visit',route:[p],start:w.time,end:w.time+75000,thought:'找阿松。',visitKey:1}
  advance(w,w.job.end,mind,false,true)
  assert.equal(w.friends[1],5)
  assert.match(w.journal[0].text,/没见到阿松/)
})
test('真实拜访：未点名的旧预读只绑定本次候选，补给不足后暂缓重试该居民',async()=>{
  const input={doc,native:true,allowModel:true,provider:'deepseek'}
  const w=visitWorld(8),{api,calls,localStorage}=setup({act:'visit',thought:'去拜访朋友。'})
  w.friends.splice(0,5,3,3,5,5,5)
  w.rng=2
  w.job.thought='先坐一会儿。'
  api.saveWorld('one',w,localStorage)
  const life=api.worldLife()
  life.tick(input,w.time)
  await Promise.resolve()
  const choices=calls.find(c=>c.args.action==='worldPlan').args.payload.knownPeople
  const key=api.loadWorld('one',localStorage).saved.aiOrder.visitKey
  assert.ok(choices.some(p=>p.key===key)&&key>=2)
  life.close()
  const tired=visitWorld(8)
  tired.energy=12
  tired.friends[2]=6
  orderVisit(tired,{visitKey:2,thought:'去找铃铛。'})
  assert.ok(tired.job.replan)
  assert.equal(tired.journal[0].visitKey,2)
  assert.ok(!engine.visitOptions(tired,tired.home).some(p=>p.available&&p.key===2))
})
test('真实拜访：关闭规划撤销预读但保留当前行程，全屏期间丢弃迟到的指令',async()=>{
  const input={doc,native:true,allowModel:true,provider:'deepseek'}
  const reply={act:'visit',visitKey:1,thought:'去找阿松。'}
  for(const fullscreen of [true,false]){
    let answer
    const {api,localStorage}=setup(cmd=>cmd==='companion_chat'?new Promise(done=>answer=done):undefined)
    const w=visitWorld(8)
    if(!fullscreen)w.job.thought='休息一会儿。'
    api.saveWorld('one',w,localStorage)
    const life=api.worldLife()
    life.tick(input,w.time)
    if(fullscreen)life.tick({...input,allowModel:false,fullscreen},w.time+1000)
    answer(reply)
    await new Promise(resolve=>setImmediate(resolve))
    if(!fullscreen){
      assert.equal(api.loadWorld('one',localStorage).saved.aiOrder.visitKey,1)
      api.setPlanner('one','off')
      life.tick(input,w.time+100)
    }
    await life.flush()
    const saved=api.loadWorld('one',localStorage).saved
    assert.equal(saved.aiOrder,undefined)
    assert.equal(saved.job.thought,w.job.thought)
    assert.ok(saved.journal.every(e=>!e.text.includes('去找阿松')))
    life.close()
  }
})
test('真实拜访：节日遇到迁居队员可寒暄，只有在集会上见面才交换纪念章',()=>{
  const start=new Date(2026,1,16,0).getTime(),w=createWorld(23,start,mind),s=w.society
  s.counts[4].stores=s.counts[3].stores=180
  population.migrate(s,4,3,8)
  const meet=id=>{
    const r=society.resident(w,id)
    w.job={act:'visit',thought:'打个招呼。',start:w.time,end:w.time+75000,route:[r.p],visitKey:r.key}
    advance(w,w.job.end,mind,false,true)
    assert.equal(w.friends[id],1)
  }
  for(const h of [5,6,8])advance(w,start+h*3600000,mind,false,true)
  assert.match(society.resident(w,5).task,/徒步迁居/)
  meet(5)
  assert.ok(!w.collection.includes('除夕纪念章'))
  for(let h=9;h<=15;h++){
    advance(w,start+h*3600000,mind,false,true)
    const host=society.resident(w,1)
    if(host.task.startsWith('参加')&&host.elapsed>0){meet(1);break}
  }
  assert.ok(w.collection.includes('除夕纪念章'))
})
test('时代研发：旧档溢出、单人团队和未采矿藏不能越过实物试制，投产只扣一次',()=>{
  const {w,s,b,net,t,r,tech,lab}=eraFixture(),{api}=setup()
  t.techProgress=120;t.techPeak=0
  assert.ok(api.parseWorld(JSON.stringify(w)))
  deps['./worldAbyss'].ensureAbyss(w)
  assert.equal(t.techProgress,95)
  assert.equal(t.techPeak,1)
  r.tech=1;r.orders=2
  const team=lab.faculty.members
  lab.faculty.members=team.slice(0,1)
  const blocked=tech.researchStatus(net,s,t)
  assert.equal(blocked.canInvest,false)
  assert.equal(tech.changeResearch(t,100),0)
  tech.stepTechnology(net,s,t)
  assert.equal(t.development.ore,0)
  lab.faculty.members=team;r.ore=200
  Object.assign(r.stock,{矿砂:0,钢材:0,燃料:10,电力:0})
  tech.stepTechnology(net,s,t)
  assert.equal(t.development.ore,0)
  r.stock.矿砂=15
  const {office,firm}=deps['./worldLedger'],fund=office(1),factory=firm(1,1)
  const before=b.cash[factory]
  b.cash[fund]=29
  for(let day=0;day<7;day++){
    s.day++;lab.faculty.day=s.day
    tech.stepTechnology(net,s,t)
  }
  assert.equal(r.stock.矿砂,1)
  assert.equal(r.stock.燃料,2)
  assert.equal(t.development.projects.length,2)
  assert.equal(t.techEra,1)
  assert.equal(tech.researchStatus(net,s,t).ready,false)
  b.cash[fund]=30
  assert.match(tech.stepTechnology(net,s,t),/火器时代/)
  assert.deepEqual([t.techEra,t.techPeak,t.techProgress,b.cash[factory]-before,b.cash[fund]],[2,2,0,30,0])
  assert.equal(t.development,undefined)
  assert.equal(tech.stepTechnology(net,s,t),undefined)
  assert.equal(b.entries.filter(e=>e.at(-1)==='科研投入').length,1)
})
test('时代研发：财政不足时本地企业出资，工资和周转金、银行存款不能挪用',()=>{
  const {s,b,net,t,r,tech}=eraFixture(),{firm,office,bank}=deps['./worldLedger']
  t.techProgress=95;r.tech=1;r.orders=3
  t.development={ore:14,energy:8,decline:0,projects:['教育 · 工匠传习','军事 · 火药配制']}
  b.cash[office(1)]=0
  const company=firm(1,2),factory=firm(1,1),before=b.cash[factory],deposits=b.cash[bank(1)]
  Object.assign(r.companies[2],{staff:2,wage:3})
  b.cash[company]=119
  assert.equal(tech.stepTechnology(net,s,t),undefined)
  b.cash[company]++
  r.companies[2].closed=true
  assert.equal(tech.stepTechnology(net,s,t),undefined)
  r.companies[2].closed=false
  assert.equal(tech.researchStatus(net,s,t).funding.payer,company)
  assert.match(tech.stepTechnology(net,s,t),/商行出资 30/)
  assert.deepEqual([b.cash[company],b.cash[factory]-before,b.cash[bank(1)]],[90,30,deposits])
})
test('时代研发：最后一点可由钢材电力补足，停工不耗材，连续失序才退级',()=>{
  const {w,s,b,net,t,r,tech,lab}=eraFixture(),{api}=setup()
  r.tech=1;t.techProgress=95
  t.development={ore:13,energy:7,decline:0,projects:[]}
  Object.assign(r.stock,{矿砂:0,燃料:0,钢材:2,电力:3})
  const save=api.parseWorld(JSON.stringify(w))
  assert.ok(save)
  assert.deepEqual(save.abyss.towns[1].development,t.development)
  t.development.projects=['军事 · 火药配制']
  assert.equal(api.parseWorld(JSON.stringify(w)),undefined)
  t.development.projects=[]
  lab.faculty.day--
  tech.stepTechnology(net,s,t)
  assert.equal(r.stock.钢材,2)
  lab.faculty.day=b.day
  tech.stepTechnology(net,s,t)
  assert.deepEqual([r.stock.钢材,r.stock.电力,t.development.ore,t.development.energy],[1,2,14,8])
  r.outages=3
  for(let i=0;i<11;i++)tech.stepTechnology(net,s,t)
  assert.equal(t.techEra,1)
  assert.match(tech.stepTechnology(net,s,t),/退回/)
  assert.deepEqual([t.techEra,t.techPeak,t.techProgress,t.development],[0,1,0,undefined])
})
test('时代研发：住宅翻新后仍可到岗，教育按本地出勤统计，具名测绘员到达才入账',()=>{
  const {w,s,b,net,r,lab}=eraFixture(),{researchTeam,trades,industry}=deps['./worldTrades']
  const city=s.counts[1].city,plan=net.layout.districts[1]
  city.kinds??={}
  for(const lot of town.cityLots(plan,city))if(lot.kind==='民居'&&lot.primary)city.kinds[lot.index]='砖木民居'
  const key=s.registry.rows.slice(engine.neighbors.length).find(a=>a[3]===1&&b.workers[a[0]])[0]
  assert.ok(Number.isInteger(society.residentHome(w,1,key)))
  b.workers[key]=[1,3,2]
  researchTeam(net,s,1,new Set([key]),false)
  assert.deepEqual(lab.faculty.members,[key])
  assert.equal(lab.faculty.education,53+r.tech*5)
  const id=0,home=s.homes[id],a=industry(b.regions[home])
  a.staff[trades.findIndex(t=>t.name==='测绘员')]=id
  society.attendanceHour(w)
  b.attendance.trails=[id]
  assert.equal(a.surveys,0)
  for(let hour=8;hour<=15;hour++){
    w.time=new Date(now).setHours(hour)
    const person=society.attendanceHour(w)[id]
    if(a.surveys){assert.equal(person.p,a.sites[0]);break}
  }
  assert.equal(a.surveys,1)
})
test('时代研发：技术随班次抵达，冷却期间不重复，旧班次不追补',()=>{
  const {w,s,b,net,t,r,lab}=eraFixture(),{transportHour,modes}=deps['./worldTransit'],hour=3600000
  const {a:from,b:to}=net.links[0]
  assert.equal(to,t.town)
  r.tech=1;t.techProgress=94
  const line={id:++b.serial,link:0,from,to,mode:0,depart:now,duration:hour,elapsed:0,
    seats:modes[0].seats,capacity:modes[0].capacity,cargo:{},mail:[],riders:[],letters:1,delay:0,held:false,knowledge:[3,2]}
  b.lines=[line]
  assert.ok(setup().api.parseWorld(JSON.stringify(w)))
  transportHour(w,net)
  assert.equal(lab.study,0)
  w.time+=hour
  transportHour(w,net)
  assert.deepEqual([lab.study,t.techProgress,t.techEra],[1,95,1])
  t.techProgress=80
  b.lines=[{...line,id:++b.serial}]
  transportHour(w,net)
  assert.equal(t.techProgress,80)
  b.day+=31
  b.lines=[{...line,id:++b.serial,knowledge:undefined}]
  transportHour(w,net)
  assert.equal(t.techProgress,80)
  assert.equal(s.civic.regions[to].industry.study,1)
})
test('时代研发：远征合战仅一队携带，回城入库一次，旧战利品不重入',()=>{
  const {w,net,abyss,sim,c,t}=eraFixture(),{validCiv}=deps['./worldCivSave']
  const {clades,materialNames}=deps['./worldAbyssData'],g=abyss.groups[0],p=net.towns[1].p
  abyss.groups=[g];g.pop=1;g.dormantUntil=0
  const id=c.nextId++,drop=clades[g.clade].drop,good=materialNames[drop],loss=g.losses
  c.battles=[{id,kind:'nest_purge',status:'active',p,town:1,era:1,targetId:g.siteId,damageType:'melee',
    attackerName:'远征队',defenderName:'巢穴',attHp:1000,attMax:1000,defHp:1,defMax:1,rounds:1,startedAt:now-600000,lastAt:now-600000}]
  const group={name:'远征队',kind:'army',faction:'civil',town:1,era:1,state:'fighting',battleId:id,mission:'purge_nest',
    fromP:p,toP:p,p,progress:1,speed:.1,strength:100,maxStrength:100,morale:100,armed:4,vehicles:0,supplies:80,fuel:0,bornAt:now-600000}
  c.units=[{...group,id:c.nextId++},{...group,id:c.nextId++}]
  sim.stepCivRealtime(w,net,600000)
  assert.equal(g.losses-loss,1)
  assert.equal(c.units.filter(u=>u.specimens).length,1)
  assert.equal(t.materials[drop],0)
  assert.ok(validCiv(w))
  const courier=c.units.find(u=>u.specimens)
  courier.specimens[drop]=-1
  assert.equal(validCiv(w),false)
  courier.specimens[drop]=1
  c.units.find(u=>!u.specimens).cargo={[good]:5}
  for(let i=1;i<4;i++)sim.stepCivRealtime(w,net,600000,now+i*600000)
  assert.equal(t.materials[drop],1)
  assert.equal(c.towns[1].stock[good],1)
})
test('时代研发：六次晋升循序投产，所缺设施须付费建成，最高时代封顶',()=>{
  const {w,s,b,net,t,r,tech,lab}=eraFixture(),{office}=deps['./worldLedger']
  const {expandSuburb}=deps['./worldDevelopment']
  t.techEra=0;t.techPeak=0;t.techProgress=0
  r.tech=10;r.orders=20;r.water=10;lab.surveys=10
  r.upkeep.power=true;r.upkeep.signal=true
  Object.assign(r.stock,{钢材:200,电力:200,木材:100,工具:30})
  lab.faculty.members=s.registry.rows.filter(a=>a[3]===1&&b.workers[a[0]]).map(a=>a[0]).slice(0,10)
  lab.faculty.education=90
  s.counts[1].stores=200
  b.cash[office(1)]=3000
  const built=[]
  for(let day=0;day<400&&t.techEra<6;day++){
    b.day=++s.day;lab.faculty.day=s.day
    const before=t.techEra,state=tech.researchStatus(net,s,t)
    const project=state.projects.find(p=>p.build)?.build
    if(project){
      const funds=b.cash[office(1)]
      b.cash[office(1)]=0
      assert.equal(expandSuburb(net,s,1,before,project),false)
      b.cash[office(1)]=funds
      assert.ok(expandSuburb(net,s,1,before,project))
      assert.equal(b.cash[office(1)],funds-12)
      assert.ok(town.service(net.layout.districts[1],s.counts[1],project))
      built.push(project)
    }
    tech.stepTechnology(net,s,t)
    assert.ok(t.techEra===before||t.techEra===before+1)
    assert.ok(deps['./worldAbyssSave'].validAbyss(w))
  }
  assert.equal(t.techEra,6,JSON.stringify(tech.researchStatus(net,s,t)))
  assert.ok(built.includes('科研站'))
  assert.equal(b.entries.filter(e=>e.at(-1)==='科研投入').length,6)
  assert.equal(tech.changeResearch(t,10000),0)
  assert.equal(tech.researchStatus(net,s,t),undefined)
})
test('科技进步受设施和实地成果限制，联网银行由在岗人员评估新贷款',()=>{
  const w=createWorld(23,now,mind),s=w.society,b=s.civic,i=2,r=b.regions[i],net=civ.civilization(23)
  const {industry,research,trades}=deps['./worldTrades'],{firm,bank,transfer}=deps['./worldLedger']
  const a=industry(r),key=s.registry.rows.find(row=>row[3]===i&&b.workers[row[0]][0]===4)[0]
  assert.ok(town.service(net.layout.districts[i],s.counts[i],'银行'))
  r.tech=7;r.orders=30;a.study=24;r.upkeep.signal=true
  research(net,s,i,new Set([key]))
  assert.equal(r.tech,7)
  a.staff[trades.findIndex(t=>t.name==='信贷分析师')]=key
  const farm=firm(i,0)
  transfer(b,farm,bank(i),b.cash[farm]-15,'存入')
  const plain=structuredClone(s)
  plain.civic.regions[i].upkeep.signal=false
  for(const state of [s,plain]){
    deps['./worldFinance'].financeMonth(net,state,i)
    const loan=state.civic.contracts.find(t=>t.kind==='借贷'&&t.b===farm)
    assert.equal(loan.rate,state===s?3:5)
    assert.equal(Object.values(state.civic.cash).reduce((sum,n)=>sum+n,0),b.supply)
  }
})
test('小额粮单与农具订单先托管再到站，付不起时不消耗应急运力',()=>{
  const {api}=setup(),time=new Date(2026,1,16,13).getTime(),net=civ.civilization(23)
  const {transportHour}=deps['./worldTransit'],{firm,office,transfer,stock}=deps['./worldLedger']
  const from=0,to=1
  for(const good of ['粮食','工具',null]){
    const w=createWorld(23,time,mind),s=w.society,b=s.civic
    const a=firm(to,2),r=b.regions[to],source=b.regions[from],cash=firm(to,4)
    for(const k of [a,office(to),firm(to,0)])transfer(b,k,cash,b.cash[k],'存入')
    if(good)transfer(b,cash,good==='工具'?firm(to,0):office(to),3,'转账')
    s.counts[from].stores=160;s.counts[to].stores=good==='工具'?100:0
    r.stock.鱼=r.stock.果蔬=0
    if(good==='工具')r.stock.工具=0
    const fuel=source.stock.燃料
    transportHour(w,net)
    const line=b.lines.find(l=>l.from===from&&l.to===to)
    if(!good){
      assert.equal(line,undefined)
      assert.equal(source.stock.燃料,fuel)
      continue
    }
    assert.equal(line.cargo[good],1)
    assert.equal(stock(s,to,good),0)
    assert.ok(api.parseWorld(JSON.stringify(w)))
    const contract=b.contracts.find(c=>c.id===line.contract)
    assert.equal(contract.sum,3)
    for(let h=0;h<100&&b.lines.includes(line);h++){
      w.time+=3600000
      transportHour(w,net)
    }
    assert.equal(contract.state,'履行')
    assert.ok(stock(s,to,good)>=1)
    assert.equal(Object.values(b.cash).reduce((n,v)=>n+v,0),b.supply)
  }
})
test('持续断粮才会举家迁居，封路等待，抵达才移籍并废弃旧村',()=>{
  const {api}=setup(),{transportHour}=deps['./worldTransit'],{provisions}=deps['./worldLedger']
  const net=civ.civilization(23),hour=3600000
  let time=new Date(2026,1,16,5).getTime()
  while(calendar({time}).day%7!==0)time+=dayLength
  const w=createWorld(23,time,mind),s=w.society,b=s.civic,from=0,to=1
  const c=s.counts[from],r=b.regions[from],rows=s.registry.rows
  const family=rows.filter(a=>a[3]===from).slice(0,2)
  family[1][1]=s.day-365*5;family[1][4]=family[0][0]
  for(const [slot,a] of rows.entries()){
    if(a[3]!==from||family.includes(a))continue
    a[3]=4;c.people--;s.counts[4].people++
    if(slot<s.homes.length)s.homes[slot]=4
  }
  const ids=family.map(a=>a[0]),origins=family.map(a=>a[2]),old=s.counts[to].people
  c.stores=0;r.stock.燃料=0;s.counts[to].stores=160
  provisions(r).pressure=climate.rules.food.evacuate-1
  transportHour(w,net)
  assert.ok(!b.lines.some(l=>l.from===from))
  r.food.pressure++
  transportHour(w,net)
  const line=b.lines.find(l=>l.from===from&&l.to===to)
  assert.ok(line?.foot)
  assert.deepEqual(line.riders,ids)
  assert.equal(c.people,2)
  assert.ok(api.parseWorld(JSON.stringify(w)))
  const overnight=structuredClone(s)
  overnight.day++
  population.vitalDay(net,overnight)
  assert.equal(overnight.counts[from].people,2)
  assert.equal(overnight.registry.rows.find(a=>a[0]===ids[1])[3],from)
  w.events.active.push({kind:'closure',phase:1,p:net.links[line.link].route[2]})
  w.time+=hour;transportHour(w,net)
  w.time+=hour;transportHour(w,net)
  assert.equal(line.held,true)
  assert.equal(line.elapsed,0)
  w.events.active.pop()
  for(let h=0;h<300&&b.lines.includes(line);h++){
    w.time+=hour;transportHour(w,net)
  }
  assert.equal(c.people,0)
  assert.equal(s.counts[to].people,old+2)
  assert.deepEqual(family.map(a=>a[2]),origins)
  assert.ok(r.companies.every(co=>!co.staff&&co.closed))
  assert.equal(r.food.abandoned,s.day)
  assert.equal(society.validSociety(s,net),true)
  assert.equal(deps['./worldCivicSave'].validCivic(w,net),true)
})
test('三十个月重载，城镇保留生产能力，设施维修后继续生产，现金总额守恒',()=>{
  const {api}=setup()
  let w=createWorld(23,now,mind),previous=0
  for(let month=1;month<=30;month++){
    advance(w,now+month*30*dayLength,mind)
    w=api.parseWorld(JSON.stringify(w))
    assert.ok(w,'月 '+month)
    const b=w.society.civic
    assert.equal(Object.values(b.cash).reduce((n,v)=>n+v,0),b.supply)
    assert.ok(b.regions.every(r=>r.wear<=24&&Object.values(r.stock).every(v=>v>=0)))
    if(month===12)previous=b.regions.reduce((n,r)=>n+r.orders,0)
  }
  const b=w.society.civic
  assert.ok(b.regions.reduce((n,r)=>n+r.orders,0)>previous+100)
  assert.ok(b.regions.some(r=>r.companies[1].staff&&r.companies[0].staff))
  assert.ok(Object.values(b.lives).some(a=>a.met>=0||a.visits))
})
test('旧大陆只补建社会记录，非法人口、迁移、重复日期不能覆盖进度',()=>{
  const {api}=setup(),w=createWorld(53451,now,mind)
  const old=structuredClone(w)
  delete old.society
  assert.deepEqual(api.parseWorld(JSON.stringify(old)),JSON.parse(JSON.stringify(w)))
  for(const patch of [{counts:[]},{moving:{id:6,to:99}},{homes:[]},{bonds:[-2]},
    {history:[{day:11,text:'旱季'},{day:11,text:'洪水'}]},{traded:-1}]){
    const broken={...w,society:{...w.society,...patch}}
    assert.equal(api.parseWorld(JSON.stringify(broken)),undefined)
  }
})
test('地形过渡有多档混合，负坐标、分块接缝和缓存淘汰可复现',()=>{
  const blends=new Set()
  let lastForest=1
  for(let x=89;x<215;x++){
    const mix=map.mixture(map.tile(x,55))
    let total=0,forest=0
    for(let i=1;i<mix.length;i+=2){
      total+=mix[i]
      if(mix[i-1]===2)forest=mix[i]
    }
    assert.ok(Math.abs(total-1)<1e-6)
    assert.ok(Math.abs(forest-lastForest)<.08)
    lastForest=forest
    blends.add(forest)
  }
  assert.equal(lastForest,0)
  assert.ok(blends.size>=16)
  const cache=nature.natureCache(53451)
  const points=[[-1,0],[-16,9],[-17,10],[512,384],[135000,-41000],[-106,123]]
  const before=points.map(p=>cache.read(...p))
  for(let x=-10000;x<10000;x+=16)cache.read(x,-33)
  assert.ok(cache.blocks.size<=64)
  assert.deepEqual(points.map(p=>cache.read(...p)),before)
  assert.notDeepEqual(nature.environment(53451,-233,66),nature.environment(789,-233,66))
  const habitats=new Set()
  for(let y=-240;y<540;y+=4)for(let x=-490;x<700;x+=4)habitats.add(cache.read(x,y).habitat)
  for(const {p} of map.sightAt.values())habitats.add(cache.read(map.xOf(p),map.yOf(p)).habitat)
  assert.deepEqual(habitats,new Set(Object.keys(nature.color)))
})
test('马林样区读取实测地形、物种统计和可选本地气候，拒绝格式错误及极端值',()=>{
  assert.ok(earth.observations('Anas platyrhynchos').every(n=>n>0))
  assert.equal(earth.inMarin(-104,152),true)
  const data={source:'wc2.1_10m_bio',cells:Array(6).fill([11,900])}
  const climate=earth.readClimate(JSON.stringify(data))
  const cell=nature.environment(14,-104,152,climate)
  assert.equal(cell.temperature,11-earth.marinSample(-104,152).meters*.005)
  assert.notEqual(cell.temperature,nature.environment(14,-104,152).temperature)
  for(const cells of [[],Array(6).fill(null),Array(6).fill([12,-1]),Array(6).fill([100,890])])
    assert.throws(()=>earth.readClimate(JSON.stringify({...data,cells})))
  assert.throws(()=>earth.readClimate('{'))
  assert.throws(()=>earth.readClimate(' '.repeat(1025)))
})
test('四季昼夜的生态重放覆盖八类动物，运动中始终符合水陆和栖息条件',()=>{
  const sample=nature.natureCache(53451),simulate=eco.ecology(53451,sample.read)
  const found=new Set(),behavior=new Set()
  assert.equal(new Set(species.species.map(a=>a.latin)).size,species.species.length)
  assert.equal(new Set(species.species.map(a=>a.group)).size,8)
  let births=0
  for(let n=0;n<220;n++){
    const w={time:new Date(2026,n%12,n%28+1,n*7%24).getTime()+45000}
    const x=Math.floor(map.noise(n,3)*820)-190,y=Math.floor(map.noise(n,6)*560)-90
    const bounds=[x,y,x+38,y+24]
    const animals=simulate(w,bounds)
    if(!n)assert.deepEqual(animals,eco.ecology(53451,sample.read)(w,bounds))
    for(const g of animals){
      found.add(g.a.name);behavior.add(g.action)
      if(g.young)births++
      const c=sample.read(Math.round(g.x),Math.round(g.y))
      assert.ok(eco.suitable(g.a,c,calendar(w).season))
      if(g.a.group==='鱼类')assert.equal(c.kind,'water')
      if(earth.inMarin(c.x,c.y))assert.ok(earth.observations(g.a.latin))
    }
  }
  assert.ok(births>0)
  assert.ok(found.size>=40)
  for(const label of ['休息','睡觉','觅食','饮水','挖洞','避险','追猎','攀爬','飞行','游泳','迁徙','筑巢','求偶','繁殖','晒太阳'])assert.ok(behavior.has(label),label)
})
test('热气球由企鹅自主决定，观察不写入，完整考察只记一次，重启、中断和非法进度处理',()=>{
  const w=createWorld(58,now,mind),{api}=setup()
  w.built.push('pier')
  for(let n=0;n<960&&!w.job.survey;n++)advance(w,w.job.end,mind)
  assert.equal(w.job.survey,true)
  const start=w.job.start+(w.job.route.length-1)*(w.job.pace??stepMs)
  const point=t=>survey.flight({...w,time:start+(w.job.end-start)*t})
  assert.equal(point(0).x,map.xOf(engine.destination(w)))
  assert.ok(point(1/6).x>point(.5).x&&point(1/6).x<point(0).x)
  const to=survey.surveyPoint(w.job.surveyId)
  assert.equal(nature.inside(to.x,to.y),false)
  assert.ok(Math.hypot(to.x-point(.5).x,to.y-point(.5).y)<1e-6)
  assert.ok(Math.abs(point(1).x-point(0).x)<1e-6)
  advance(w,w.job.end-1000,mind)
  const json=JSON.stringify(w)
  assert.ok(survey.flight(w))
  assert.equal(JSON.stringify(w),json)
  const restored=api.parseWorld(json)
  assert.ok(restored)
  for(const prop of [{surveys:-1},{tracks:[1]},{wild:['伪造']},{mapWidth:128},{job:{...w.job,surveyId:-1}},{job:{...w.job,act:'rest'}}])
    assert.equal(api.parseWorld(JSON.stringify({...w,...prop})),undefined)
  const cancelled=structuredClone(w)
  advance(cancelled,Math.min(w.time-3600000,new Date(w.time).setHours(3,0,0,0)),mind)
  assert.equal(cancelled.surveys??0,0)
  advance(w,w.job.end,mind);advance(restored,restored.job.end,mind)
  assert.equal(w.surveys,1)
  assert.deepEqual(w.tracks,[restored.tracks[0]])
  assert.deepEqual(survey.surveyPoint(w.tracks[0]),to)
  assert.deepEqual(JSON.parse(JSON.stringify(w)),JSON.parse(JSON.stringify(restored)))
  assert.equal(new Set(Array.from({length:2000},(_,n)=>JSON.stringify(survey.surveyPoint(n)))).size,2000)
})
test('同一地图不预排行程，不同性情会改变下一步和首次远方目的地',()=>{
  const a=createWorld(58,now,mind)
  a.built.push('pier')
  const journeys=new Set(),flights=new Set()
  for(const personality of ['warm','gentle','playful','quiet']){
    const w=structuredClone(a),m={...mind,personality,mood:personality==='quiet'?45:88}
    const sequence=[]
    for(let i=0;i<800&&!w.job.survey;i++){
      advance(w,w.job.end,m)
      assert.equal(w.trip?.steps,undefined)
      sequence.push([w.job.act,engine.destination(w)])
    }
    journeys.add(JSON.stringify(sequence.slice(0,25)))
    if(w.job.survey)flights.add(w.job.surveyId)
  }
  assert.ok(journeys.size>1&&flights.size>1)
  const b=structuredClone(a)
  a.trip={region:2,steps:['visit','fish']}
  b.trip={region:2,steps:['wood','trade']}
  advance(a,a.job.end,mind);advance(b,b.job.end,mind)
  assert.deepEqual(a,b)
})
test('旧村庄整条路线、种植和关系保留，旧端旁观不触发迁移写入，接管后只写一次',async()=>{
  const old=createWorld(1337,now,mind)
  Object.assign(old,{version:2,home:249,built:['house'],friends:[17,42],harvest:22})
  old.beds[4]={kind:3,watered:1,planted:now-200000}
  old.job={act:'rest',route:[249,250,251],start:now,end:now+60000,thought:'看看河边'}
  for(const k of ['mapWidth','society','events','spaces','lands','trip','nextTrip','nextBuild'])delete old[k]
  let view={mode:'server',document:doc,active:false,lastSync:now,world:{token:'legacy',revision:7,data:old}}
  const {api,calls,send,received}=setup((_,{payload})=>({...view,savedToken:'new',world:{revision:8,token:'new',data:payload.data}}))
  const life=api.worldLife(v=>view=v)
  life.tick({view,doc,native:true},now)
  send('watch')
  const {world:w}=received.at(-1)
  assert.equal(calls.length,0)
  assert.equal(w.version,3)
  assert.equal(w.home,map.cottages[0])
  assert.deepEqual(w.job.route,old.job.route.map(map.fromVillage))
  assert.deepEqual(w.beds,old.beds)
  assert.deepEqual(w.built,old.built)
  assert.deepEqual(w.friends.slice(0,2),old.friends)
  assert.equal(w.friends.length,24)
  assert.equal(w.harvest,22)
  assert.equal(old.version,2)
  view.active=true
  life.tick({view,doc,native:true},now+100)
  await life.flush()
  life.tick({view,doc,native:true},now+200)
  assert.equal(calls.length,1)
  assert.equal(calls[0].args.payload.data.version,3)
  assert.equal(calls[0].args.payload.token,'legacy')
  life.close()
})
test('开垦需抵达田边，按畦消耗农具，重载后再播种，旧档保留熟地和作物',()=>{
  const {api}=setup(),w=createWorld(71,now,mind)
  const cleared=a=>a.beds.filter(b=>!b.untilled).length
  assert.equal(cleared(w),4)
  function work(a,plot,p=map.fields[plot]){
    a.job={act:'farm',route:[p],start:a.time,end:a.time+60000,plot,thought:'耕作'}
    advance(a,a.job.end,mind)
  }
  const {tools,water,seed}=w.society.civic.garden
  work(w,4,w.home)
  assert.equal(cleared(w),4)
  const missing=structuredClone(w)
  missing.society.civic.garden.tools=0
  work(missing,4)
  assert.equal(cleared(missing),4)
  missing.bag.iron=1
  work(missing,4)
  assert.equal(missing.bag.iron,0)
  assert.equal(missing.society.civic.garden.tools,19)
  work(w,4)
  const g=w.society.civic.garden
  assert.deepEqual([cleared(w),g.tools,g.water,g.seed,w.beds[4].planted],[8,tools-1,water,seed,0])
  const loaded=api.parseWorld(JSON.stringify(w))
  assert.equal(cleared(loaded),8)
  work(loaded,4)
  assert.equal(loaded.beds[4].planted,loaded.time)
  assert.equal(loaded.society.civic.garden.seed,seed-1)
  loaded.beds[4].untilled=true
  assert.equal(api.parseWorld(JSON.stringify(loaded)).beds[4].untilled,undefined)
  for(const b of loaded.beds)delete b.untilled
  assert.equal(cleared(api.parseWorld(JSON.stringify(loaded))),12)
  loaded.beds[5].untilled='yes'
  assert.equal(api.parseWorld(JSON.stringify(loaded)),undefined)
})
test('家园与城镇的 46 种作物各有独立轮廓，随生长改变且不超出地块',()=>{
  const {cropArt}=deps['./worldFarmArt']
  const names=new Set([...engine.crops,...deps['./worldProduction'].varieties.map(v=>v.name)])
  const shapes=new Set()
  for(const name of names){
    const frames=[.1,.3,.65,1].map(g=>{
      const pixels=new Set()
      cropArt((x,y,a,b,c)=>{
        assert.ok(c&&x>=0&&x+a<=24&&y>=0&&y+b<=24)
        for(let i=x;i<x+a;i++)for(let j=y;j<y+b;j++)pixels.add(i+j*24)
      },12,18,name,g)
      assert.ok(pixels.size,name)
      return [...pixels].sort((a,b)=>a-b).join(',')
    })
    assert.equal(new Set(frames).size,4,name)
    shapes.add(frames.at(-1))
  }
  assert.equal(shapes.size,46)
})
test('拒绝非法路线、未解锁海岛、空旅行计划和伪造扩田',()=>{
  const {api}=setup(),w=createWorld(1,now,mind)
  for(const patch of [{job:{...w.job,route:[w.home,map.sites.mine]}},{job:{...w.job,route:[map.regions[11].center]}},
    {trip:{region:11,steps:['fish']}},{trip:{region:2,steps:[]}},{trip:{region:1,steps:['build']}},
    {lands:w.lands.slice(1)},{nextTrip:-1},{built:['terrace']}]){
    assert.equal(api.parseWorld(JSON.stringify({...w,...patch})),undefined)
  }
})
test('跨 22 点不强制终止旅行，在线与恢复保留路线和当前行动',()=>{
  const at=new Date(2026,11,29,21,59,57).getTime()
  for(const [area,shelter] of [[11,'hut'],[2,'lodge'],[6,'camp'],[7,'caravan']]){
    const a=createWorld(77,at,mind)
    a.built=['pier',shelter]
    const route=map.path(a.seed,map.stopAt(area,'wood'),map.stopAt(area,'fish'),a.built)
    a.job={act:'fish',start:at,end:at+60000,route,thought:'试试手气'}
    a.trip={region:area,steps:['visit']}
    const b=structuredClone(a)
    for(let n=1;n<=4;n++)advance(a,at+n*1000,mind)
    advance(b,at+4000,mind)
    assert.deepEqual(a,b)
    assert.equal(a.job.act,'fish')
    assert.deepEqual(a.job.route,route)
    assert.equal(a.trip.region,area)
    assert.equal(a.bag.fish,0)
  }
})
test('自动远行可收集各地物资，长期发展能完成全部工程且完整存档可重载',()=>{
  const {api}=setup()
  const w=createWorld(23,new Date(2026,11,29,8).getTime(),mind)
  let journeys=0
  for(let i=0;i<9500&&(w.built.length<40||!w.lands[2].cut);i++){
    if(w.trip){
      journeys++
      assert.equal(map.regionOf(engine.destination(w)),w.trip.region)
    }
    advance(w,w.job.end,mind)
    if(i%500===0)assert.ok(api.parseWorld(JSON.stringify(w)))
  }
  assert.ok(journeys>100&&w.lands.every(l=>l.visits))
  assert.deepEqual(new Set(w.built),new Set(Object.keys(projects)))
  assert.equal(w.beds.length,204)
  assert.ok(w.beds.slice(12).some(b=>!b.untilled))
  assert.ok(w.beds.every(b=>!b.untilled||!b.planted&&!b.watered))
  assert.ok(w.harvest>0&&w.lands[2].cut>0)
  assert.ok(engine.fish.filter(f=>w.collection.includes(f)).length>10)
  const body=JSON.stringify(w)
  assert.ok(api.parseWorld(body.padEnd(5*1024*1024+1)))
  assert.deepEqual(api.parseWorld(body),JSON.parse(body))
})
test('跨区市集的实际入口位于家园时仍可存档，行动不会记成零号远行',()=>{
  const {api}=setup(),at=new Date(2026,3,17,12,15).getTime()
  const state={personality:'quiet',mood:78,calm:48,joy:30,social:12,stress:8}
  const w=createWorld(53451,at,state)
  const market=civ.civilization(w.seed).towns.find(t=>map.regionOf(t.p)>0&&map.regionOf(t.market)===0)
  assert.ok(market)
  let entered=false
  for(let i=0;i<4600;i++){
    advance(w,w.job.end,state)
    const end=engine.destination(w)
    if(w.trip)assert.ok(w.trip.region>0&&w.trip.region===map.regionOf(end))
    if(w.job.act==='trade'&&end===market.market){
      assert.equal(w.trip,undefined)
      assert.ok(api.parseWorld(JSON.stringify(w)))
      entered=true
    }
  }
  assert.ok(entered)
})
test('AI 深度大脑默认开启无冷却，可显式关闭、失败退避与回包白名单',async()=>{
  for(const reply of ['ranch','__proto__','make wood 999']){
    const {api,calls,localStorage}=setup(reply),life=api.worldLife()
    const input={doc,native:true,allowModel:true,provider:'ollama'}
    api.saveWorld('one',createWorld(1,now,mind),localStorage)
    api.setPlanner('one','off')
    life.tick(input,now)
    assert.equal(calls.length,0)
    api.setPlanner('one','auto')
    life.tick(input,now+1)
    await Promise.resolve()
    life.tick(input,now+2)
    assert.equal(calls.length,1)
    assert.equal(calls[0].args.action,'worldPlan')
    const saved=api.loadWorld('one',localStorage).saved
    assert.equal(saved.planned,reply==='ranch'?'ranch':null)
    assert.equal(saved.aiPlan?.stepsLeft,reply==='ranch'?1:undefined)
    assert.equal(saved.aiOrder?.wish,reply==='ranch'?'ranch':undefined)
    assert.equal(api.worldRecall('one','给我去小世界盖房子'),undefined)
    assert.equal(api.worldRecall('one','能帮我写一个农场程序吗？'),undefined)
    assert.match(api.worldRecall('one','你在小世界做什么？'),/小世界/)
    assert.match(api.worldRecall('one','小世界在做什么？'),/小世界/)
    life.close()
  }
})
test('写入失败保留可见警告且不调用云端，观察组件只读',()=>{
  const {api,calls,localStorage,received,send}=setup()
  api.setPlanner('one','deepseek')
  localStorage.setItem=()=>{throw Error('quota')}
  const life=api.worldLife()
  life.tick({doc,native:true,allowModel:true,provider:'deepseek'},now)
  send('watch')
  assert.equal(calls.length,0)
  assert.match(received.at(-1).notice,/未保存/)
  assert.doesNotMatch(read('components/PetWorld.vue'),/invoke\(|localStorage|advance\(|saveWorld\(/)
  life.close()
})

test('模型规划仅传固定游戏提示，忽略聊天与记忆，多余输出不能触发工具',async t=>{
  const {run}=await import('../src-tauri/resources/companion/chat-engine.mjs')
  const input={action:'worldPlan',prompt:'小岛心愿',document:{brain:{config:{model:'chosen'}},memories:[{text:'PRIVATE'}]},
    sources:[{role:'user',text:'PRIVATE'}]}
  let content=JSON.stringify({reply:'angler',command:'ignored'})
  const rpc={listeners:new Set(),notify(){},close(){},async request(method,p){
    if(method==='config/read')return {config:{}}
    if(method==='thread/start'){
      assert.equal(p.model,'chosen')
      assert.equal(p.ephemeral,true)
      assert.equal(p.sandbox,'read-only')
      return {thread:{id:'local'}}
    }
    if(method==='turn/start'){
      assert.deepEqual(p.input,[{type:'text',text:input.prompt}])
      assert.deepEqual(p.outputSchema.properties.reply.enum,Object.keys(engine.wishes))
      assert.equal(p.outputSchema.properties.visitKey.type,'integer')
      for(const cb of rpc.listeners){
        cb({method:'item/completed',params:{item:{type:'agentMessage',text:content}}})
        cb({method:'turn/completed',params:{turn:{status:'completed'}}})
      }
    }
  }}
  assert.deepEqual(await run(input,{factory:()=>rpc}),{reply:'angler'})
  content=JSON.stringify({reply:'friends',act:'visit',visitKey:0})
  assert.deepEqual(await run(input,{factory:()=>rpc}),{reply:'friends',act:'visit',visitKey:0})
  content=JSON.stringify({reply:'angler',visitKey:0,command:'ignored'})
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:'small:1b'}]})
    assert.doesNotMatch(opts.body,/PRIVATE/)
    assert.match(opts.body,/小岛心愿/)
    if(url.endsWith('/api/chat')){
      const body=JSON.parse(opts.body)
      assert.equal(body.stream,false)
      assert.equal(body.options.num_predict,260)
      return Response.json({message:{content}})
    }
    return Response.json({choices:[{message:{content}}]})
  })
  for(const provider of [{kind:'deepSeek',apiKey:'fixture'},{kind:'ollama',baseUrl:'http://127.0.0.1:11434',model:'small:1b'}])
    assert.deepEqual(await run({...input,provider}),{reply:'angler'})
})
test('建成里程碑的心情与记忆尊重开关，普通行动和离线补算不批量回写',async()=>{
  for(const enabled of [true,false]){
    const {api,calls,localStorage}=setup()
    const life=api.worldLife(),input={doc:{...doc,social:enabled?undefined:{enabled:false},brain:{config:{moodEnabled:enabled}}},native:true,provider:'codex'}
    api.saveWorld('one',createWorld(29,now,mind),localStorage)
    life.tick(input,now+dayLength*2)
    assert.equal(calls.length,0)
    const w=createWorld(45,now,mind)
    w.bag.wood=5;w.bag.stone=3
    delete w.trip
    w.job={act:'build',project:'house',route:[w.home],start:now,end:now+60000,thought:'建造木屋'}
    const fresh=api.worldLife()
    api.saveWorld('one',w,localStorage)
    fresh.tick(input,now)
    fresh.tick(input,now+w.job.end-w.time)
    await new Promise(resolve=>setImmediate(resolve))
    assert.deepEqual(calls.map(c=>c.args.action),enabled?['mood','memory']:[])
    assert.match(fresh.takeNews(),/木屋/)
    assert.equal(fresh.takeNews(),'')
    fresh.close();life.close()
  }
})


test('本地日期决定季节、阳历、农历及双节，跨午夜按已决定的起床时间睡眠',()=>{
  const at=(y,m,d,h=12)=>new Date(y,m-1,d,h).getTime()
  for(const [y,m,d,label] of [[2026,2,16,'除夕'],[2026,2,17,'春节'],[2026,4,5,'清明节'],
    [2026,6,19,'端午节'],[2026,9,25,'中秋节'],[2027,2,6,'春节'],[2020,10,1,'国庆节 · 中秋节'],
    [2027,2,5,'除夕'],[2027,2,7,''],[2027,2,20,'元宵节'],[2027,2,21,''],
    [2030,2,1,''],[2030,2,2,'除夕'],[2030,2,3,'春节'],[2030,2,17,'元宵节'],
    [2024,2,29,''],[2026,12,29,''],[2027,1,1,'元旦']]){
    assert.equal(calendar({time:at(y,m,d)}).festival,label)
  }
  assert.deepEqual([3,6,9,12].map(m=>calendar({time:at(2026,m,1)}).season),[0,1,2,3])
  const midnight=at(2027,1,1,0)
  const w=createWorld(1,midnight-1000,mind)
  assert.equal(clock.timeLabel(w.time),'23:59')
  const wake=w.job.end
  assert.ok(wake>at(2027,1,1,6)&&wake<at(2027,1,1,9))
  advance(w,midnight,mind)
  assert.equal(calendar(w).festival,'元旦')
  assert.equal(w.job.act,'sleep')
  assert.equal(w.job.end,wake)
  advance(w,wake,mind)
  assert.notEqual(w.job.act,'sleep')
  assert.equal(w.morningDay,calendar(w).day)
})
test('从旧主档或备份迁移时保留物资、日记和种植进度，重复读取不再次换算',()=>{
  const {api,localStorage,store}=setup()
  const old=createWorld(13,now,mind)
  old.version=1;old.time=1500000;old.bag.wood=37;old.built=['house']
  old.home=249;old.job.route=[249,250];old.friends=[3,2]
  delete old.lands;delete old.nextTrip;delete old.nextBuild
  old.job.start=1499000;old.job.end=1504000;old.journal[0].at=1300000
  old.beds[0].planted=1200000;old.beds[0].watered=2
  const key=api.channelName+':save:one'
  store.set(key,JSON.stringify(old))
  const w=api.loadWorld('one',localStorage).saved
  assert.equal(w.version,3);assert.equal(w.job.end,now+4000)
  assert.equal(w.home,map.fromVillage(249));assert.deepEqual(w.job.route,[249,250].map(map.fromVillage))
  assert.deepEqual(w.friends.slice(0,2),[3,2]);assert.equal(w.friends.length,24)
  assert.equal(w.bag.wood,37);assert.deepEqual(w.built,['house'])
  assert.equal(w.beds[0].planted,now-dayLength/4);assert.equal(w.beds[1].planted,0)
  assert.equal(w.journal[0].oldDay,2)
  api.saveWorld('one',w,localStorage)
  assert.deepEqual(api.loadWorld('one',localStorage).saved,w)
  store.set(key,'bad')
  assert.deepEqual(api.loadWorld('one',localStorage).saved,w)
})
test('天气与天光会过期，实际降雨自动浇地，晴天不浇',()=>{
  const w=createWorld(42,now,mind)
  w.beds[0].planted=now
  w.weather={at:now,city:'Example',sky:0,rise:460,set:1080,temperature:22}
  assert.ok(calendar(w).night)
  advance(w,now+100,mind)
  assert.equal(w.beds[0].watered,0)
  w.weather.sky=5
  advance(w,now+1000,mind)
  assert.equal(w.beds[0].watered,2)
  assert.equal(calendar({...w,time:now+90*60000}).sky,7)
  assert.equal(calendar({...w,time:now-1}).weather,undefined)
})
test('时间倍率按观看、后台、退出分别累计，暂停跨重启且调速不追溯',async t=>{
  let stamp=now
  t.mock.method(Date,'now',()=>stamp)
  const {api,received,send,localStorage}=setup(),input={doc,native:false}
  api.saveWorld('one',createWorld(23,stamp,mind),localStorage)
  let life=api.worldLife()
  const read=()=>received.at(-1).world
  const set=(field,value)=>send({seed:23,kind:'clock',field,value})
  const pass=ms=>life.tick(input,stamp+=ms)
  pass(0);pass(1000);send('watch')
  let expected=now+1000
  assert.equal(read().time,expected)
  assert.equal(read().clock.rate,1)
  for(const rate of [60,1,12,24,120,360]){
    set('foreground',rate)
    pass(1000)
    expected+=rate*1000
    assert.equal(read().time,expected)
    assert.equal(read().stamp,expected)
    assert.equal(read().clock.realAt,stamp)
    assert.ok(api.parseWorld(JSON.stringify(read())))
  }
  for(const bad of [0,-1,true,7,1.5,'60'])set('foreground',bad)
  set('realAt',0);set('paused',1)
  assert.equal(read().clock.rate,360)
  assert.equal(read().clock.realAt,stamp)
  set('background',24);send('hidden');pass(5000)
  await life.flush()
  expected+=120000
  assert.equal(api.loadWorld('one',localStorage).saved.time,expected)
  send('watch');stamp+=60000;set('offline',12)
  expected+=60000
  assert.equal(read().time,expected)
  life.close();life=api.worldLife()
  pass(10000);send('watch');set('paused',true)
  expected+=120000
  assert.equal(read().time,expected)
  const saved=read()
  life.close();life=api.worldLife()
  pass(dayLength);send('watch')
  assert.equal(read().time,expected)
  assert.deepEqual(read().job,saved.job)
  assert.ok(received.at(-1).frozen)
  stamp+=60000;set('paused',false);pass(1000)
  assert.equal(read().time,expected+360000)
  pass(-2000)
  assert.match(received.at(-1).notice,/对时/)
  assert.equal(read().time,expected+360000)
  life.close()
})

test('世界时钟跨日不重复放假，天气与生日沿用现实日历且不写入世界',()=>{
  const {api}=setup(),w=createWorld(23,now,mind)
  const timer=deps['./worldClock']
  w.clock={...timer.defaultTime,realAt:now,dayStart:calendar(w).day,rate:1}
  timer.changeRate(w,60)
  w.weather={at:now,city:'test',sky:1,rise:420,set:1080,temperature:19}
  assert.ok(calendar(w).festival.includes('除夕'))
  assert.equal(api.localBirthday('02-29'),'02-29')
  assert.equal(timer.validPace('390',true),false)
  assert.equal(timer.validPace(390*360,true),true)
  assert.equal(timer.validPace(390*360,false),false)
  assert.equal(api.localBirthday('02-30'),undefined)
  assert.equal(api.localBirthday(),'02-29')
  for(let i=0;i<24;i++)advance(w,w.time+3600000,mind)
  const d=calendar(w)
  assert.equal(d.real,now+24*60000)
  assert.equal(d.simulated,true)
  assert.ok(d.sky>=0&&d.sky<=6,'加速跨日后应使用世界自然气候而非锁死现实天气')
  assert.equal(d.festival,'')
  assert.ok(d.realFestival.includes('除夕'))
  assert.ok(w.society.day===d.day)
  assert.equal(calendar({...w,time:now+90*60000*60}).liveWeather,undefined)
  assert.equal(calendar({...w,time:now+17*3600000*60}).festival,'春节')
  assert.ok(!JSON.stringify(w.clock).includes('02-29'))
  for(const bad of [{paused:1},{offline:true},{rate:2},{realAt:-1},{dayStart:.1},{city:'other'}]){
    assert.equal(api.parseWorld(JSON.stringify({...w,clock:{...w.clock,...bad}})),undefined)
  }
})

test('时钟换速保留在途和进屋步幅，360 倍在线卡顿不触发离线跳步',()=>{
  const timer=deps['./worldClock'],w=createWorld(23,now,mind)
  w.clock={...timer.defaultTime,realAt:now,dayStart:calendar(w).day,rate:1}
  const a=structuredClone(w)
  a.job={act:'visit',start:now-195,end:now+60000,route:[1,2,3],thought:''}
  timer.changeRate(a,60)
  assert.equal(engine.location(a).fraction,.5)
  assert.equal(engine.playbackTime(a,now+195),now+195*60)
  assert.equal(engine.location({...a,time:now+195*60}).from,2)
  a.job={act:'visit',start:now-3000*60,end:now+21000*60,route:[1],stay:{},thought:''}
  timer.changeRate(a,360)
  assert.equal((now-a.job.start)/360,3000)
  assert.equal((a.job.end-now)/360,21000)
  const pausedJob=structuredClone(a.job)
  a.clock.paused=true
  timer.changeRate(a,1)
  assert.deepEqual(a.job,pausedJob)
  a.clock.paused=false
  a.job={act:'explore',ride:4,start:now,end:now+3600000,route:[1,2,3],thought:'',pace:390*360}
  a.society.civic.lines=[{id:4,depart:now+60000}]
  timer.changeRate(a,1)
  assert.equal(a.job.ride,4)
  timer.changeRate(a,360)
  assert.equal(a.job.ride,undefined)
  assert.equal(a.job.route.at(-1),3)
  timer.changeRate(w,360)
  const other=structuredClone(w)
  for(let i=0;i<21;i++)advance(w,w.time+360000,mind)
  advance(other,now+21*360000,mind)
  assert.equal(other.rng,w.rng)
  assert.deepEqual(other.job,w.job)
  assert.deepEqual(other.collection,w.collection)
})

test('时钟只由主机结算，旁观不外推，接管和连续调速暂停不会丢失',async t=>{
  let stamp=now
  t.mock.method(Date,'now',()=>stamp)
  const w=createWorld(23,now,mind)
  w.clock={...deps['./worldClock'].defaultTime,rate:1,realAt:stamp,dayStart:calendar(w).day}
  deps['./worldClock'].changeRate(w,60)
  let view={mode:'server',active:false,lastSync:now,world:{revision:4,token:'start',data:w},document:doc}
  const {api,received,calls,send}=setup((_,{payload})=>{
    const token='next'+calls.length
    return {...view,savedToken:token,world:{token,revision:5,data:structuredClone(payload.data)}}
  })
  const life=api.worldLife(v=>view=v),tick=()=>life.tick({doc,native:true,view},stamp)
  const change=(field,value)=>send({kind:'clock',seed:23,field,value})
  tick();send('watch');stamp+=30000;tick();change('paused',true)
  assert.equal(received.at(-1).world.time,now)
  assert.equal(calls.length,0)
  stamp+=16000;view={...view,lastSync:stamp,active:true};tick()
  assert.equal(received.at(-1).world.time,now+46000)
  change('foreground',120);change('paused',true)
  await life.flush()
  assert.equal(view.world.data.clock.paused,true)
  assert.equal(view.world.data.clock.rate,120)
  assert.equal(view.world.data.time,now+46000)
  assert.ok(api.parseWorld(JSON.stringify(view.world.data)))
  life.close()
})

test('长离线时钟分批补算，完整恢复前保留原存档',async t=>{
  const {api,localStorage,received,send}=setup(),w=createWorld(23,now,mind)
  const stamp=now+dayLength/24
  t.mock.method(Date,'now',()=>stamp)
  w.clock={...deps['./worldClock'].defaultTime,offline:360,rate:1,realAt:now,dayStart:calendar(w).day}
  api.saveWorld('one',w,localStorage)
  const life=api.worldLife(),tick=()=>life.tick({doc,native:false},stamp)
  tick();send('watch')
  assert.match(received.at(-1).notice,/分批恢复/)
  await life.flush()
  assert.equal(api.loadWorld('one',localStorage).saved.time,now)
  tick();tick()
  const result=received.at(-1).world
  assert.equal(result.time,now+dayLength*15)
  assert.equal(result.society.day,w.society.day+15)
  assert.equal(api.loadWorld('one',localStorage).saved.time,result.time)
  deps['./worldClock'].changeRate(w,360)
  advance(w,result.time,mind)
  assert.deepEqual(result.society.civic.cash,w.society.civic.cash)
  assert.equal(result.events.serial,w.events.serial)
  life.close()
})

test('自动天气每半小时更新，关闭立即清除，不把定位写入宠物档案',async t=>{
  let stamp=now
  t.mock.method(Date,'now',()=>stamp)
  const {api,calls,store,received,send}=setup({city:'PrivateTown',temperature:11,sky:1,rise:360,set:1080})
  const life=api.worldLife(),input={doc,native:true,allowWeather:true}
  life.tick(input,stamp);send('watch')
  await new Promise(resolve=>setImmediate(resolve))
  life.tick(input,stamp+=1000)
  assert.equal(received.at(-1).world.weather.city,'PrivateTown')
  life.tick(input,stamp+=29*60000)
  assert.equal(calls.filter(c=>c.cmd==='companion_weather').length,1)
  assert.ok([...store.values()].every(v=>!v.includes('PrivateTown')))
  life.tick(input,stamp+=60000)
  assert.equal(calls.filter(c=>c.cmd==='companion_weather').length,2)
  api.setWeather(false)
  send('watch')
  assert.equal(received.at(-1).world.weather,undefined)
  assert.equal(received.at(-1).weatherStatus,'实时天气已暂停')
  life.tick(input,stamp+=1000)
  assert.equal(received.at(-1).world.weather,undefined)
  life.close()
})
test('联网失败不伪造天气，短暂沿用上次观测，五分钟后重试',async t=>{
  let stamp=now,attempts=0
  t.mock.method(Date,'now',()=>stamp)
  const {api,received,send}=setup(cmd=>{
    if(cmd!=='companion_weather')return
    if(++attempts>1)throw Error('network')
    return {city:'Example',temperature:8,sky:4,rise:420,set:1080}
  })
  const life=api.worldLife(),input={doc,native:true,allowWeather:true}
  async function observe(minutes){
    stamp=now+minutes*60000
    life.tick(input,stamp)
    await new Promise(resolve=>setImmediate(resolve))
    life.tick(input,stamp+1)
    send('watch')
    return received.at(-1)
  }
  assert.equal(calendar((await observe(0)).world).sky,4)
  assert.match((await observe(30)).weatherStatus,/天气更新失败.*重试/)
  assert.equal(calendar((await observe(34)).world).sky,4)
  assert.equal(attempts,2)
  await observe(35)
  assert.equal(attempts,3)
  assert.equal(calendar((await observe(90)).world).sky,7)
  life.close()
})


test('天气短暂故障五秒后只切换一次格式，限流按服务给出的时间等待',async t=>{
  let stamp=now
  t.mock.method(Date,'now',()=>stamp)
  const formats=[]
  const {api,send,received}=setup((cmd,options)=>{
    assert.equal(cmd,'companion_weather')
    formats.push(options.backup)
    if(formats.length===1)throw {reason:'请求超时',retryable:true}
    if(formats.length===2)throw {reason:'天气服务限流（HTTP 429）',retryAfter:900,retryable:false}
    return {city:'Example',sky:0,temperature:18,rise:380,set:1100}
  })
  const life=api.worldLife(),input={doc,native:true,allowWeather:true}
  async function observe(ms){
    stamp=now+ms
    life.tick(input,stamp)
    await new Promise(resolve=>setImmediate(resolve))
    life.tick(input,stamp)
    send('watch')
    return received.at(-1)
  }
  assert.match((await observe(0)).weatherStatus,/请求超时.*5 秒/)
  await observe(4999)
  assert.deepEqual(formats,[false])
  assert.match((await observe(5000)).weatherStatus,/429.*重试/)
  api.setWeather(false)
  await observe(6000)
  api.setWeather(true)
  assert.match((await observe(7000)).weatherStatus,/429/)
  assert.equal(formats.length,2)
  await observe(904999)
  assert.deepEqual(formats,[false,true])
  const recovered=await observe(905000)
  assert.equal(recovered.weatherStatus,'')
  assert.equal(recovered.world.weather.temperature,18)
  assert.deepEqual(formats,[false,true,false])
  life.close()
})

test('天气开关快速切换时丢弃上次返回，旧错误和原始地址不出现在界面',async t=>{
  let stamp=now,finish
  t.mock.method(Date,'now',()=>stamp)
  const {api,send,received,calls}=setup(()=>{
    if(!finish)return new Promise(resolve=>finish=resolve)
    throw 'unexpected private diagnostic'
  })
  const life=api.worldLife(),input={doc,native:true,allowWeather:true}
  life.tick(input,stamp)
  api.setWeather(false)
  finish({city:'OldCity',sky:0,temperature:22,rise:null,set:null})
  await new Promise(resolve=>setImmediate(resolve))
  api.setWeather(true)
  life.tick(input,stamp+=1000)
  await new Promise(resolve=>setImmediate(resolve))
  life.tick(input,stamp+=1000);send('watch')
  assert.equal(calls.length,2)
  assert.equal(received.at(-1).world.weather,undefined)
  assert.match(received.at(-1).weatherStatus,/天气更新失败/)
  assert.ok(!JSON.stringify(received).includes('private diagnostic'))
  life.close()
})

test('旁观机不建档、不结算、不规划，接管后按共享存档继续，失联及对时期间暂停',async()=>{
  const {api,calls,received,send}=setup((_,{payload})=>({...view,savedToken:'written',
    world:{revision:1,token:'written',data:structuredClone(payload.data)},worldPending:true}))
  const life=api.worldLife(next=>view=next)
  const remote=createWorld(65,now,mind)
  let view={mode:'server',active:false,lastSync:now,document:doc}
  const tick=stamp=>life.tick({doc,native:true,view,allowModel:false,provider:'ollama'},stamp)
  tick(now);send('watch')
  assert.equal(received.at(-1).world,undefined)
  view.world={revision:1,token:'first',data:remote}
  const later=remote.job.end+2000
  view.lastSync=later
  tick(later)
  assert.equal(received.at(-1).model,'正在旁观')
  send({kind:'intent',start:remote.job.start,mode:'direct',seed:remote.seed,act:'rest'})
  send('watch')
  assert.equal(received.at(-1).world.intent,undefined)
  assert.deepEqual(received.at(-1).world.bag,remote.bag)
  assert.equal(received.at(-1).world.job.end,remote.job.end)
  view={...view,active:true,lastSync:now-1000}
  tick(now-1000)
  assert.match(received.at(-1).notice,/对时/)
  assert.equal(calls.length,0)
  view.lastSync=later
  tick(later);await life.flush()
  assert.equal(calls.length,1)
  assert.equal(calls[0].args.action,'world')
  assert.equal(calls[0].args.payload.token,'first')
  assert.ok(view.world.data.job.end>later)
  assert.equal(view.world.data.seed,remote.seed)
  assert.equal(remote.stamp,now)
  tick(later+45000)
  assert.match(received.at(-1).notice,/等待服务器/)
  assert.equal(calls.length,1)
  view={...view,active:false,lastSync:later+46000,worldPending:false,world:{revision:3,token:'next',data:createWorld(77,later+46000,mind)}}
  tick(later+46000)
  assert.equal(received.at(-1).world.seed,77)
  assert.equal(life.takeNews(),'')
  life.close()
})

test('迁移原本机存档，保存不传天气，晚到的回复不覆盖同一只宠物的新世界',async()=>{
  const other=createWorld(77,now,mind)
  const {api,calls,localStorage,received,send}=setup((cmd,{payload})=>{
    assert.equal(cmd,'companion_sync')
    assert.equal(payload.data.seed,23)
    assert.equal(payload.token,'')
    return {...view,savedToken:'mine',world:{token:'replacement',data:other}}
  })
  api.saveWorld('one',{...createWorld(23,now,mind),weather:{city:'private'}},localStorage)
  let view={mode:'local',document:doc}
  const life=api.worldLife(next=>view=next)
  life.tick({doc,native:true,view},now)
  await life.flush()
  life.tick({doc,native:true,view},now+1)
  send('watch')
  assert.equal(received.at(-1).world.seed,77)
  assert.equal(calls.length,1)
  assert.ok(!JSON.stringify(calls).includes('private'))
  life.close()
})

test('写入失败时阻止导出旧进度，重试成功后允许导出',async()=>{
  let fail=true,view={mode:'local',document:doc}
  const {api}=setup((cmd,{action,payload})=>{
    if(action==='status')return view
    if(fail)throw Error('保存失败')
    return {...view,savedToken:'second',world:{token:'second',data:payload.data}}
  })
  const life=api.worldLife(next=>view=next)
  life.tick({doc,native:true,view},now)
  await assert.rejects(life.flush(),/保存失败/)
  fail=false
  life.tick({doc,native:true,view},now+1)
  await life.flush()
  assert.equal(view.world.token,'second')
  life.close()
})


test('主设备转为旁观后丢弃尚未完成的模型心愿',async t=>{
  t.mock.method(Date,'now',()=>now)
  let finish
  const {api,calls,received,send}=setup((cmd,{payload})=>{
    if(cmd==='companion_chat')return new Promise(resolve=>{finish=resolve})
    return {...view,savedToken:'mine',world:{token:'mine',revision:1,data:structuredClone(payload.data)}}
  })
  let view={mode:'server',active:true,document:doc,lastSync:now,world:{token:'initial',revision:1,data:createWorld(84,now,mind)}}
  const life=api.worldLife(next=>view=next)
  api.setPlanner('one','ollama')
  const tick=()=>life.tick({doc,native:true,view,allowModel:true,provider:'ollama'},now)
  tick();await life.flush()
  view={...view,active:false}
  tick()
  finish('ranch')
  await new Promise(resolve=>setImmediate(resolve))
  tick();send('watch')
  assert.equal(received.at(-1).world.planned,null)
  assert.equal(received.at(-1).model,'正在旁观')
  assert.deepEqual(calls.map(c=>c.args.action),['world','worldPlan'])
  life.close()
})

test('小世界高光排队、提交防丢、跨设备节流、离线合并与反向偏好正常工作',async()=>{
  const {bridge,localStorage}=setup()
  const w=createWorld(42,now,mind)
  const base=bridge.captureWorldSnapshot(w)
  const state=bridge.loadBridgeState('one',now,localStorage)

  assert.deepEqual(bridge.collectWorldSyncItems(base,w,state,now,{first:true}),[])

  const next=structuredClone(w)
  next.built.push('house')
  const builtItems=bridge.collectWorldSyncItems(base,next,state,now+1000)
  assert.equal(builtItems.length,1)
  assert.equal(builtItems[0].memoryText,'小世界 · 我自己建好了木屋。')
  assert.match(builtItems[0].moodReason,/^小世界 · 建造 · 轻快 · /)
  bridge.commitSyncedItems(state,builtItems,now+1000)

  const snap2=bridge.captureWorldSnapshot(next)
  next.lands[2].visits=1
  next.wild=[...(next.wild??[]),'白鹭']
  assert.deepEqual(bridge.collectWorldSyncItems(snap2,next,state,now+60000),[])
  assert.equal(state.pendingHighlights.length,2)
  const landItems=bridge.collectWorldSyncItems(bridge.captureWorldSnapshot(next),next,state,now+4*60000)
  assert.equal(landItems.length,1)
  assert.equal(landItems[0].category,'远行')
  bridge.commitSyncedItems(state,landItems,now+4*60000)
  const wildItems=bridge.collectWorldSyncItems(bridge.captureWorldSnapshot(next),next,state,now+8*60000)
  assert.equal(wildItems.length,1)
  assert.equal(wildItems[0].category,'探索')
  assert.match(wildItems[0].memoryText,/白鹭/)
  bridge.commitSyncedItems(state,wildItems,now+8*60000)

  const snap3=bridge.captureWorldSnapshot(next)
  next.journal.unshift({at:next.time+1000,text:'买好班车票去北岸镇。',important:false})
  next.journal.unshift({at:next.time+2000,text:'河边钓到一条鲜鱼。',important:false})
  const firstDigest=bridge.collectWorldSyncItems(snap3,next,state,now+9*60000)
  assert.equal(firstDigest.length,1)
  assert.equal(firstDigest[0].kind,'digest')
  assert.match(firstDigest[0].memoryText,/小世界日常/)
  bridge.commitSyncedItems(state,firstDigest,now+9*60000)

  const freshDeviceState=bridge.loadBridgeState('two',now+30*60000,localStorage)
  const crossDoc={
    ...doc,
    moodHistory:[{id:'m1',at:now+9*60000,value:71,reason:firstDigest[0].moodReason}]
  }
  const snapCross=bridge.captureWorldSnapshot(next)
  next.journal.unshift({at:next.time+2500,text:'又去林间采了蘑菇。',important:false})
  assert.deepEqual(bridge.collectWorldSyncItems(snapCross,next,freshDeviceState,now+30*60000,{doc:crossDoc}),[])

  const catchupTarget=structuredClone(next)
  catchupTarget.built.push('pier')
  catchupTarget.wild=[...(catchupTarget.wild??[]),'雪兔']
  const catchupItems=bridge.collectWorldSyncItems(bridge.captureWorldSnapshot(next),catchupTarget,state,now+6*3600000,{afterCatchup:true})
  assert.equal(catchupItems.length,1)
  assert.match(catchupItems[0].memoryText,/离线这段时间在小世界/)
  bridge.commitSyncedItems(state,catchupItems,now+6*3600000)

  bridge.setWorldMindSync(false,localStorage)
  assert.equal(bridge.worldMindSyncEnabled(localStorage),false)
  assert.deepEqual(bridge.collectWorldSyncItems(bridge.captureWorldSnapshot(next),catchupTarget,state,now+10*3600000,{enabled:false}),[])

  const recorded=[]
  await bridge.syncWorldItems({
    ...doc,
    memories:[{id:'dup',text:builtItems[0].memoryText,at:now,deleted:false}],
    social:{enabled:true}
  },builtItems,async(action,payload)=>{recorded.push({action,payload})})
  assert.deepEqual(recorded.map(r=>r.action),['mood'])

  const enrichedMind=mindOf({
    ...doc,
    memories:[
      {id:'u1',text:'【喜好】周末喜欢去河边钓鱼',at:now,deleted:false},
      {id:'u2',text:'【喜好】也爱吃鲜鱼和鱼汤',at:now,deleted:false},
      {id:'w1',text:'小世界 · 我自己建好了木屋。',at:now,deleted:false}
    ]
  })
  assert.equal(enrichedMind.preference.fish,2)
  assert.equal(mindOf(doc).preference,undefined)
})

test('居民大字库取名不重名且无编号后缀，非紧急施工按作息休工且不派高龄居民',()=>{
  const names=new Set()
  for(let id=0;id<10000;id++){
    const name=population.personName(id)
    assert.ok(name&&!/·\d+/.test(name),name)
    assert.ok(!names.has(name),`duplicate name ${name} at ${id}`)
    names.add(name)
  }
  const {dispatch,restNightCrew}=deps['./worldEventPeople']
  const {candidates}=deps['./worldEventRules']
  const {validEvents}=deps['./worldEventSave']
  const {hourMs}=deps['./worldEventData']
  const dayStart=new Date(2026,5,10,9,0,0,0).getTime()
  const w=createWorld(42,dayStart,mind),net=civ.civilization(42)
  const nightTime=new Date(2026,5,10,22,0,0,0).getTime()
  w.time=w.stamp=nightTime
  w.events=deps['./worldEvents'].eventBook(nightTime)
  const buildNight={id:1,kind:'build',town:0,p:net.towns[0].p,cause:0,start:nightTime,end:nightTime+10*hourMs,
    phase:1,due:nightTime+hourMs,strength:1,link:-1,crew:[],help:0,people:[],plot:0,detail:'住宅'}
  w.events.active.push(buildNight)
  dispatch(w,buildNight)
  assert.equal(buildNight.crew.length,0)

  w.time=w.stamp=dayStart
  w.events=deps['./worldEvents'].eventBook(dayStart)
  const repair={id:1,kind:'repair',town:0,p:net.towns[0].p,cause:0,start:dayStart,end:dayStart+36*hourMs,
    phase:1,due:dayStart+hourMs,strength:1,link:0,crew:[],help:0,people:[],plot:-1,detail:''}
  w.events.serial=1
  w.events.active.push(repair)
  dispatch(w,repair)
  assert.ok(repair.crew.length>0)
  const nightCutoff=new Date(dayStart).setHours(21,0,0,0)
  for(const d of repair.crew){
    assert.ok(d.returnAt<=nightCutoff)
    const row=w.society.registry.rows.find(r=>r[0]===d.key)
    const age=Math.floor((w.society.day-row[1])/365.2425)
    assert.ok(age<65,`retired resident ${d.key} age ${age} should not be assigned heavy repair`)
  }
  w.time=w.stamp=nightCutoff
  w.events.next=nightCutoff+hourMs
  repair.due=nightCutoff+hourMs
  restNightCrew(w,repair)
  assert.equal(repair.crew.length,0)
  assert.equal(validEvents(w,net),true)

  const lateAfternoon=new Date(2026,5,10,17,0,0,0).getTime()
  w.time=w.stamp=lateAfternoon
  w.events=deps['./worldEvents'].eventBook(lateAfternoon)
  const lateCandidates=candidates(w,false,false)
  assert.ok(!lateCandidates.some(c=>c.kind==='build'||c.kind==='opening'||c.kind==='wedding'))

  const {inAtlas}=deps['./worldAtlas']
  assert.equal(inAtlas(273,433),true)
  assert.equal(inAtlas(273,900),false)
  const {isNightHour,isEveningEvent}=deps['./worldEventPeople']
  assert.equal(isEveningEvent('feast'),true)
  assert.equal(isNightHour(21,true),false)
  assert.equal(isNightHour(23,true),true)
  assert.equal(isNightHour(21,false),true)

  const plan0=net.layout.districts[0],city0=w.society.counts[0].city
  const targetPlot=city0.levels.length
  if(targetPlot<plan0.parcels.length){
    city0.site=targetPlot;city0.progress=96
    const buildFinish={id:2,kind:'build',town:0,p:plan0.parcels[targetPlot].p,cause:0,start:dayStart,end:dayStart+2*hourMs,
      phase:2,due:dayStart+2*hourMs,strength:1,link:-1,crew:[],help:1,people:[],plot:targetPlot,detail:plan0.parcels[targetPlot].kind}
    w.events=deps['./worldEvents'].eventBook(dayStart)
    w.events.serial=2;w.events.active.push(buildFinish)
    w.time=w.stamp=dayStart+2*hourMs
    deps['./worldEvents'].progressEvents(w,dayStart+2*hourMs,false)
    assert.equal(city0.site,-1)
    assert.equal(city0.progress,0)
    assert.equal(city0.levels.length,targetPlot+1)
    assert.match(w.events.history[0].detail,/直接(建成了|翻修了)/)
  }

  const terrainMod=deps['./worldTerrain']
  const tw=createWorld(42,dayStart,mind)
  terrainMod.recordTreeCut(tw,map.sites.wood)
  assert.ok(tw.scars.some(s=>s[1]===terrainMod.scarKinds.stump))
  assert.ok(tw.scars.some(s=>s[1]===terrainMod.scarKinds.sapling))
  const sap=tw.scars.find(s=>s[1]===terrainMod.scarKinds.sapling)
  assert.equal(terrainMod.saplingStage(sap[2],sap[2]),0)
  assert.equal(terrainMod.saplingStage(sap[2],sap[2]+12*dayLength),2)
  terrainMod.recordMiningPit(tw,map.sites.mine)
  assert.ok(tw.scars.some(s=>s[1]===terrainMod.scarKinds.pit))
  terrainMod.recordDisasterScar(tw,'fire',map.regions[2].center,2)
  assert.ok(tw.scars.some(s=>s[1]===terrainMod.scarKinds.scorch))
  assert.equal(terrainMod.validScars(tw),true)
  tw.time+=26*dayLength
  terrainMod.evolveScars(tw)
  assert.ok(!tw.scars.some(s=>s[1]===terrainMod.scarKinds.sapling&&s[0]===sap[0]))
  assert.ok(tw.scars.some(s=>s[1]===terrainMod.scarKinds.pit))

  const animalMod=deps['./worldAnimals']
  const {planWalk,journeyInfo}=deps['./worldJourney']
  const aw=createWorld(42,dayStart,mind)
  aw.built.push('coop','barn','mill')
  animalMod.stockRanch(aw)
  assert.equal(aw.animals.livestock.length,10)
  assert.ok(aw.animals.livestock.some(a=>a.kind==='pig')&&aw.animals.livestock.some(a=>a.kind==='goose')&&aw.animals.livestock.some(a=>a.kind==='rabbit'))
  animalMod.hatchChick(aw)
  assert.equal(aw.animals.livestock.length,11)
  const yieldRes=animalMod.feedRanchAnimals(aw)
  assert.ok(yieldRes.eggs>=1&&yieldRes.milk>=1&&yieldRes.woolCoin>=1)
  const route=map.path(aw.seed,map.sites.forage,map.regions[3].center)
  const footMarch=planWalk(aw,route)
  aw.animals.tamed.push(
    {id:aw.animals.next++,kind:'horse',name:'野马',nick:'追风',role:'mount',bond:50,at:dayStart},
    {id:aw.animals.next++,kind:'red_panda',name:'小熊猫',nick:'红豆',role:'pet',bond:40,at:dayStart},
    {id:aw.animals.next++,kind:'camel',name:'双峰驼',nick:'沙舟',role:'mount',bond:45,at:dayStart}
  )
  aw.animals.mount=aw.animals.tamed[0].id
  const mountMarch=planWalk(aw,route)
  assert.ok(mountMarch.speed>footMarch.speed&&mountMarch.speed<=50)
  assert.ok(animalMod.mountLoadFactor({...aw,animals:{...aw.animals,mount:aw.animals.tamed[2].id}})<animalMod.mountLoadFactor(aw))
  aw.job={act:'explore',route,start:dayStart,end:mountMarch.arrival+60000,thought:'骑马远行',march:mountMarch}
  assert.equal(journeyInfo({...aw,time:dayStart+60000}).mode,'骑乘追风')
  assert.ok(species.species.length>=65)
  aw.pack={food:0,water:5,tent:1};aw.bag.fruit=0;aw.bag.fish=0
  const huntBasin=deps['./worldBiosphere'].basinAt(aw.society,map.regions[2].center)
  huntBasin.game=6
  const huntLine=animalMod.trySustainableHunt(aw,map.regions[2].center)
  assert.match(huntLine,/限猎了一只/)
  assert.equal(huntBasin.game,5)
  assert.equal(aw.animals.huntedCount,1)
  assert.equal(animalMod.trySustainableHunt(aw,map.regions[2].center),undefined)
  assert.equal(animalMod.validAnimals(aw),true)

  const deerSpec=species.species.find(a=>a.name==='骡鹿')
  const baseCell={x:100,y:100,height:3,temperature:15,moisture:.5,cover:.6,habitat:'温带森林',kind:'grass',depth:0,precipitation:.4,groundwater:.5}
  assert.equal(eco.suitable(deerSpec,baseCell,1),true)
  assert.equal(eco.suitable(deerSpec,{...baseCell,disturbed:true},1),false)
  const {catalog,responses}=deps['./worldEventData']
  assert.ok(catalog.migration&&catalog.rare_sighting&&catalog.boar_raid)
  assert.ok(responses('boar_raid',80).includes('帮忙'))
})

test('地底苏醒：强制开启、1~5层深层暗脉起步、旧档迁移与存档强校验',()=>{
  const {api}=setup(),abyssData=deps['./worldAbyssData'],abyssSave=deps['./worldAbyssSave']
  const start=new Date(2026,5,1,9,0).getTime()
  const w=createWorld(202612,start,mind)
  assert.ok(w.abyss)
  assert.equal(w.abyss.stage,'dormant')
  assert.ok(w.abyss.sites.some(s=>s.depth===1)&&w.abyss.sites.some(s=>s.depth===3)&&w.abyss.sites.some(s=>s.depth>=4))
  const siteMap=new Map(w.abyss.sites.map(s=>[s.id,s]))
  assert.ok(w.abyss.groups.every(g=>siteMap.get(g.siteId).depth>=4),'初始族群仅潜伏在深度4~5深层暗脉')
  assert.equal(w.abyss.towns.length,w.society.counts.length)
  assert.equal(abyssSave.validAbyss(w),true)

  const legacy=JSON.parse(JSON.stringify(w))
  delete legacy.abyss
  const restored=api.parseWorld(JSON.stringify(legacy))
  assert.ok(restored?.abyss&&restored.abyss.stage==='dormant')

  const broken=JSON.parse(JSON.stringify(w))
  broken.abyss.towns[0].techEra=99
  assert.equal(api.parseWorld(JSON.stringify(broken)),undefined)
  assert.equal(abyssData.techEras.length,7)
})

test('地底苏醒：自然无跳级逐层演化、多年多世界分化与科技倒退',()=>{
  const abyssMod=deps['./worldAbyss'],abyssData=deps['./worldAbyssData'],abyssSave=deps['./worldAbyssSave']
  const start=new Date(2026,0,1,8,0).getTime()
  const w=createWorld(778899,start,mind)
  const net0=civ.civilization(w.seed)
  let sawSurface=false,sawWar=false
  const seenStages=new Set([w.abyss.stage])
  for(let d=1;d<=900;d++){
    w.society.day++
    abyssMod.abyssDay(net0,w.society,w.home,w.abyss,w.friends)
    seenStages.add(w.abyss.stage)
    if(w.abyss.surfaceNests>0)sawSurface=true
    if(w.abyss.totalMonsterLosses>0||w.abyss.totalCasualties>0)sawWar=true
    if(d%150===0)assert.equal(abyssSave.validAbyss(w),true)
  }
  assert.ok(seenStages.has('gestation')&&seenStages.has('emergence'))
  assert.ok(abyssData.stageIndex(w.abyss.stage)>=abyssData.stageIndex('warfare'))
  assert.ok(sawSurface&&sawWar)

  const outcomes=new Set()
  for(const seed of [23,1001,2002]){
    const cw=createWorld(seed,start,mind)
    const net=civ.civilization(cw.seed)
    for(let d=0;d<2400;d++){
      cw.society.day++
      abyssMod.abyssDay(net,cw.society,cw.home,cw.abyss,cw.friends)
    }
    assert.equal(abyssSave.validAbyss(cw),true)
    assert.ok(cw.abyss.history.length>120,'多年演化历史完整保留不截断')
    const activeKeys=cw.abyss.groups.filter(g=>g.dormantUntil<=cw.abyss.day).map(g=>`${g.siteId}:${g.clade}:${g.faction}`)
    assert.equal(new Set(activeKeys).size,activeKeys.length,'同地同纲同派系自然合群不碎片化')
    outcomes.add(cw.abyss.stage+':'+cw.abyss.outcome)
  }
  assert.ok(outcomes.size>=2)

  const rw=createWorld(424242,start,mind)
  const rnet=civ.civilization(rw.seed)
  const td=rw.abyss.towns[0]
  td.techEra=3;td.techPeak=3;td.techProgress=0;td.fallen=true
  for(let d=0;d<20;d++){
    rw.society.day++
    abyssMod.abyssDay(rnet,rw.society,rw.home,rw.abyss,rw.friends)
  }
  assert.ok(td.techEra<3)
})

test('地底苏醒：牧场被毁触发桌宠重伤休养、流亡重建与人格记忆同步',()=>{
  const abyssMod=deps['./worldAbyss'],abyssData=deps['./worldAbyssData']
  const localStorage={data:{},getItem(k){return this.data[k]??null},setItem(k,v){this.data[k]=String(v)}}
  const bridge=compile('worldBridge',deps,{localStorage})
  const start=new Date(2026,0,1,8,0).getTime()
  const w=createWorld(556677,start,mind)
  const net=civ.civilization(w.seed)
  const ab=abyssMod.ensureAbyss(w)
  const snapBefore=bridge.captureWorldSnapshot(w)

  const nearSite={
    id:ab.nextId++,name:'家园裂隙',habitat:'burrow',p:w.home,region:0,depth:0,surface:true,
    capacity:120,resources:100,spore:10,temp:18,clearedDay:0,discovered:true,links:[],shelterPop:0
  }
  ab.sites.push(nearSite)
  ab.groups.push({
    id:ab.nextId++,clade:abyssData.cladeOrder[3],name:'狂暴巨兽#999',siteId:nearSite.id,
    pop:40,biomass:400,hunger:20,age:10,dormantUntil:0,intel:30,aggression:95,social:20,
    tier:4,weaponAdapt:20,diseaseAdapt:0,envAdapt:30,traits:['carapace'],faction:999,diplomacy:0,kills:10,losses:0
  })
  ab.pet.ranchDefense=0;ab.pet.ranchIntegrity=10

  w.society.day++
  abyssMod.abyssDay(net,w.society,w.home,ab,w.friends)
  assert.equal(ab.pet.ranchDestroyed,true)
  assert.equal(ab.pet.exiled,true)
  assert.ok(ab.pet.injuryDays>0)

  const bstate=bridge.loadBridgeState('pet-test',start,localStorage)
  const syncItems=bridge.collectWorldSyncItems(snapBefore,w,bstate,start+1000)
  assert.ok(syncItems.concat(bstate.pendingHighlights).some(item=>item.key.startsWith('abyss:ranch-lost:')))

  advance(w,w.job.end+1000,mind)
  assert.equal(w.job.act,'rest')
  assert.match(w.job.thought,/静养/)

  ab.groups=ab.groups.filter(g=>g.siteId!==nearSite.id)
  ab.pet.injuryDays=0
  for(let d=0;d<6;d++){
    w.society.day++
    abyssMod.abyssDay(net,w.society,w.home,ab,w.friends)
  }
  assert.equal(ab.pet.ranchDestroyed,false)
  assert.equal(ab.pet.exiled,false)
})

test('地底苏醒：程序化动态像素画覆盖6大纲目、8进化特性、7时代城防与驯养生物',()=>{
  const art=deps['./worldAbyssArt'],abyssData=deps['./worldAbyssData']
  const start=new Date(2026,0,1,8,0).getTime()
  const w=createWorld(9001,start,mind)
  const net=civ.civilization(w.seed)
  let rects=0,arcs=0
  const ctx={
    save(){},restore(){},beginPath(){},stroke(){arcs++},fill(){arcs++},
    ellipse(){},arc(){},moveTo(){},lineTo(){},setLineDash(){},
    globalAlpha:1,fillStyle:'',strokeStyle:'',lineWidth:1
  }
  const brush=()=>{rects++}
  const allTraits=Object.keys(abyssData.traitNames)
  for(const [i,clade] of abyssData.cladeOrder.entries()){
    art.drawMonster(ctx,brush,{clade,tier:(i%5)+1,traits:[allTraits[i],allTraits[(i+2)%allTraits.length]],pop:25},100,100,1200)
  }
  for(let era=0;era<=6;era++){
    const td=w.abyss.towns[era%w.abyss.towns.length]
    td.techEra=era;td.wall=60;td.underSiege=true;td.truceWith=era===6?1:0
    w.abyss.sites[0].surface=true;w.abyss.sites[0].shelterPop=12
    w.abyss.groups[0].siteId=w.abyss.sites[0].id
    art.drawAbyssLayer(ctx,brush,w,net,()=>true,1500+era*200)
  }
  w.abyss.pet.tamed.push({id:99,clade:'fungal',name:'菌灵#99',bond:60,tamedDay:1,trait:'spore_cloud'})
  art.drawTamedMonsters(ctx,brush,w,200,200,2000)
  assert.ok(rects>300&&arcs>20)
})

test('自由开垦与建筑无上限，经典地标与自由建筑合并且全建筑由桌宠与城镇自主摧毁修复改建拆除',()=>{
  const exp=deps['./worldExpansion'],places=deps['./worldPlaces'],{api}=setup()
  const start=new Date(2026,2,10,9,0).getTime()
  const w=createWorld(12345,start,mind)
  w.built.push('house','pier','coop','bridge','beacon')

  assert.ok(exp.customBlueprints.length>=50)
  assert.ok(town.townBlueprints.length>=30)
  for(const key of Object.keys(projects)){
    const loc=exp.projectLocation(w,key)
    assert.ok(Number.isSafeInteger(loc)&&loc>=0&&loc<map.cols*map.rows)
  }

  const farmTiles=[]
  w.customPlots=[]
  for(let i=0;i<15;i++){
    const tile=exp.findOpenFarmTile(w,w.home)
    assert.ok(tile!==undefined)
    farmTiles.push(tile)
    w.customPlots.push({p:tile,kind:i%geography.crops.length,watered:2,planted:start-dayLength*2})
  }
  assert.equal(w.customPlots.length,15)

  w.customBuilds=[]
  for(let i=0;i<6;i++){
    const tile=exp.findOpenBuildTile(w,w.home)
    assert.ok(tile!==undefined)
    const bpIdx=exp.pickPetBlueprintIndex(w,map.regionOf(tile),i%2===0,(i+1)/7)
    const bp=exp.customBlueprints[bpIdx]
    w.customBuilds.push({id:exp.nextCustomBuildId(w),kind:bp.kind,name:exp.buildDisplayName(bp,tile),p:tile,level:1+i,at:start,hp:100})
  }
  assert.equal(exp.allPetBuilds(w,projects).length,w.built.length+w.customBuilds.length)
  assert.ok(places.spaces(w).some(p=>p.id.startsWith('cb_')))
  assert.ok(api.parseWorld(JSON.stringify(w)))

  const targetBuild=w.customBuilds[0]
  const hits=exp.damageNearbyStructures(w,targetBuild.p,60,120)
  assert.ok(hits.length>0)
  assert.ok(targetBuild.hp<100)
  assert.ok(w.customPlots.some(p=>p.ruined===true))
  assert.ok(w.landmarkMods&&Object.keys(w.landmarkMods).length>0)
  assert.ok(api.parseWorld(JSON.stringify(w)))

  w.bag.wood=50;w.bag.stone=50;w.bag.iron=20
  targetBuild.hp=0
  w.job={act:'build',route:[targetBuild.p],start:w.time,end:w.time+60000,thought:'重建受损建筑',customBuild:{op:'repair',id:targetBuild.id,p:targetBuild.p}}
  advance(w,w.job.end,mind)
  assert.equal(w.customBuilds.find(b=>b.id===targetBuild.id).hp,100)

  const defIdx=exp.customBlueprints.findIndex(b=>b.kind==='应急中心')
  w.job={act:'build',route:[targetBuild.p],start:w.time,end:w.time+60000,thought:'自主改建用途',customBuild:{op:'repurpose',id:targetBuild.id,bp:defIdx,p:targetBuild.p}}
  advance(w,w.job.end,mind)
  assert.equal(w.customBuilds.find(b=>b.id===targetBuild.id).kind,'应急中心')
  assert.ok(exp.customDefenseBonus(w)>0)

  const beforeLen=w.customBuilds.length
  w.job={act:'build',route:[targetBuild.p],start:w.time,end:w.time+60000,thought:'自主拆除旧址',customBuild:{op:'demolish',id:targetBuild.id,p:targetBuild.p}}
  advance(w,w.job.end,mind)
  assert.equal(w.customBuilds.length,beforeLen-1)

  const lmPos=exp.projectLocation(w,'beacon')
  w.job={act:'build',route:[lmPos],start:w.time,end:w.time+60000,thought:'自主拆除地标',customBuild:{op:'demolishLandmark',landmark:'beacon',p:lmPos}}
  advance(w,w.job.end,mind)
  assert.equal(exp.allPetBuilds(w,projects).some(b=>b.key==='beacon'),false)
  assert.equal(exp.demolishedPetLandmarks(w,projects).some(b=>b.key==='beacon'),true)

  assert.ok(exp.repurposeLandmark(w,'house',defIdx))
  assert.equal(exp.allPetBuilds(w,projects).find(b=>b.key==='house').kind,'应急中心')
  assert.equal(exp.upgradeLandmark(w,'house').level,2)

  const net=civ.civilization(w.seed)
  const city0=w.society.counts[0].city
  city0.levels[0]=5
  city0.site=0
  city0.progress=40
  assert.equal(town.damageTownLot(city0,1,120),0)
  assert.equal(town.lotHp(city0,1),0)
  assert.equal(town.validCity(city0,net.layout.districts[0]),true)
  assert.equal(town.repairTownLot(city0,1),true)
  assert.equal(town.lotHp(city0,1),100)
  assert.equal(town.repurposeTownLot(city0,1,'应急中心'),true)
  assert.equal(town.lotKind(net.layout.districts[0],city0,1),'应急中心')
  assert.equal(town.demolishTownLot(city0,1),true)
  assert.equal(town.lotRemoved(city0,1),true)
  assert.ok(api.parseWorld(JSON.stringify(w)))

  const animalMod=deps['./worldAnimals']
  const aw=createWorld(54321,start,mind)
  aw.built.push('coop','barn')
  animalMod.stockRanch(aw)
  for(let k=0;k<22;k++)animalMod.hatchChick(aw)
  assert.ok(aw.animals.livestock.length>24)
  for(let k=0;k<18;k++){
    aw.animals.tamed.push({id:aw.animals.next++,kind:'fox',name:'赤狐',nick:'火尾#'+k,role:'pet',bond:40,at:start})
  }
  assert.ok(aw.animals.tamed.length>14)
  assert.ok(api.parseWorld(JSON.stringify(aw)))

  const ledger=deps['./worldLedger']
  const summary=ledger.summarizeLedger([
    [1,'f0_2','pet',12,'采购'],
    [1,'pet','f0_5',4,'售票'],
    [2,'r5','pet',6,'零售'],
    [2,'pet','f0_1',5,'工程']
  ],k=>k==='pet')
  assert.equal(summary.income,18)
  assert.equal(summary.expense,9)
  assert.equal(summary.net,9)
  assert.equal(summary.items.length,4)
  assert.equal(ledger.ledgerPartyName(net,'f0_2'),net.towns[0].name+'商行')
})

test('AI 逐单拍板：严格企鹅视野、预读与思考等待、全行为控制、全屏暂停与长期记忆',async()=>{
  const replies=[
    {act:'build',wish:'builder',buildOp:'new',buildTarget:'house',region:6,abyssPath:'defender',goal:'先把木屋建好再添养鸡鸭',thought:'材料充足，先盖木屋。'},
    {act:'livestock',wish:'ranch',animalKind:'chicken',mountId:0,thought:'添养一只母鸡照料牧场。'},
    {act:'tame',wish:'wander',animalKind:'horse',region:0,goal:'none',thought:'带点果子去寻访驯服野马。'},
    {act:'build',wish:'builder',buildOp:'new',buildTarget:'barn',thought:'尝试建牛棚看看材料够不够。'}
  ]
  let planIdx=0
  const {api,calls,localStorage,received,send}=setup(cmd=>{
    if(cmd!=='companion_chat')return
    return replies[Math.min(planIdx++,replies.length-1)]
  })
  const w0=createWorld(777,now,mind)
  w0.clock={foreground:1,background:1,offline:1,paused:false,rate:1,realAt:now,dayStart:calendar(w0).day}
  w0.built.push('bridge','pier','coop')
  w0.bag.wood=40;w0.bag.stone=30;w0.bag.fruit=6
  w0.animals={next:3,huntedAt:0,huntedCount:0,livestock:[],mount:1,tamed:[
    {id:1,kind:'horse',name:'野马',nick:'追风',role:'mount',bond:50,at:now},
    {id:2,kind:'fox',name:'赤狐',nick:'火尾',role:'pet',bond:68,at:now}
  ]}
  w0.friends[0]=4
  w0.journal.unshift({at:now-60000,text:'刚收完一波草莓，香甜极了。',important:false})
  api.saveWorld('one',w0,localStorage)
  const life=api.worldLife()
  const input={doc,native:true,allowModel:true,provider:'deepseek'}
  assert.equal(api.planner('one'),'auto')

  const planCalls=()=>calls.filter(c=>c.args.action==='worldPlan')
  life.tick(input,now)
  await Promise.resolve()
  assert.equal(planCalls().length,1)
  const payload1=planCalls()[0].args.payload
  assert.deepEqual(payload1.knownRegions,[0])
  assert.ok(payload1.unknownReachable>0)
  assert.equal(payload1.canBalloon,true)
  assert.equal(payload1.mounts.length,1)
  assert.equal(payload1.companions.length,1)
  assert.equal(payload1.companions[0].kind,'fox')
  assert.equal(payload1.closeFriends,1)
  assert.ok(payload1.knownPeople.length>=1&&typeof payload1.knownPeople[0].name==='string')
  assert.equal(typeof payload1.vibe,'string')
  assert.equal(typeof payload1.fedToday,'boolean')
  assert.equal(typeof payload1.woodCutToday,'boolean')
  assert.equal(typeof payload1.nearbyThirsty,'number')
  assert.equal(typeof payload1.nearbyEmpty,'number')
  assert.ok(payload1.recentLife.includes('刚收完一波草莓，香甜极了。'))
  assert.ok(payload1.livestockKinds.includes('chicken'))
  assert.ok(payload1.buildOptions.some(o=>o.op==='new'&&o.target==='house'))
  const buildCats=new Set(payload1.buildOptions.map(o=>deps['./worldExpansion'].customBlueprints.find(bp=>bp.kind===o.target)?.category).filter(Boolean))
  assert.ok(buildCats.size>=3)
  assert.equal(payload1.abyssStage,undefined)
  assert.equal(payload1.activeWars,undefined)
  assert.equal(payload1.seenNests,undefined)

  const saved1=api.loadWorld('one',localStorage).saved
  assert.equal(saved1.aiOrder.act,'build')
  assert.equal(saved1.aiOrder.buildTarget,'house')
  assert.equal(saved1.aiOrder.goal,'先把木屋建好再添养鸡鸭')
  assert.equal(saved1.aiPlan.goal,'先把木屋建好再添养鸡鸭')
  assert.equal(saved1.aiOrder.region,undefined)
  assert.equal(saved1.aiOrder.abyssPath,undefined)
  assert.match(saved1.journal[0].text,/「思考」材料充足，先盖木屋/)

  const t1=saved1.job.end+1000
  life.tick(input,t1)
  await Promise.resolve()
  const savedAfter1=api.loadWorld('one',localStorage).saved
  assert.equal(savedAfter1.job.act,'build')
  assert.equal(savedAfter1.job.project,'house')
  assert.equal(savedAfter1.job.thought,'材料充足，先盖木屋。')
  assert.equal(planCalls().length,2)
  assert.equal(planCalls()[1].args.payload.currentGoal,'先把木屋建好再添养鸡鸭')
  assert.equal(savedAfter1.aiOrder.act,'livestock')
  assert.equal(savedAfter1.aiPlan.goal,'先把木屋建好再添养鸡鸭')

  const t2=savedAfter1.job.end+1000
  life.tick(input,t2)
  await Promise.resolve()
  const savedAfter2=api.loadWorld('one',localStorage).saved
  assert.equal(savedAfter2.job.act,'feed')
  assert.equal(savedAfter2.job.livestockKind,'chicken')
  assert.equal(savedAfter2.animals.mount,undefined)
  assert.equal(planCalls().length,3)
  assert.equal(savedAfter2.aiPlan.goal,undefined)

  const t3=savedAfter2.job.end+1000
  life.tick(input,t3)
  await Promise.resolve()
  const savedAfter3=api.loadWorld('one',localStorage).saved
  assert.ok(savedAfter3.animals.livestock.some(a=>a.kind==='chicken'))
  assert.equal(savedAfter3.job.act,'forage')
  assert.equal(savedAfter3.job.tameKind,'horse')
  assert.equal(planCalls().length,4)

  const t4=savedAfter3.job.end+1000
  life.tick(input,t4)
  await Promise.resolve()
  const savedAfter4=api.loadWorld('one',localStorage).saved
  assert.equal(savedAfter4.job.act,'rest')
  assert.match(savedAfter4.job.thought,/还缺/)

  send('watch')
  const beforeFsTime=savedAfter4.time
  const beforeFsCalls=planCalls().length
  life.tick({...input,fullscreen:true},t4+120000)
  assert.equal(received.at(-1).frozen,true)
  assert.match(received.at(-1).model,/全屏/)
  assert.equal(received.at(-1).world.time,beforeFsTime)
  assert.equal(planCalls().length,beforeFsCalls)
  life.tick({...input,fullscreen:false},t4+121000)
  assert.ok(received.at(-1).world.time-beforeFsTime<=10000)
  life.close()

  let resolveHold
  const ctxHold=setup(cmd=>cmd==='companion_chat'?new Promise(r=>{resolveHold=r}):undefined)
  const wHold=createWorld(555,now,mind)
  wHold.clock={foreground:1,background:1,offline:1,paused:false,rate:1,realAt:now,dayStart:calendar(wHold).day}
  ctxHold.api.saveWorld('one',wHold,ctxHold.localStorage)
  const lifeHold=ctxHold.api.worldLife()
  lifeHold.tick({doc,native:true,allowModel:true,provider:'ollama'},now)
  lifeHold.tick({doc,native:true,allowModel:true,provider:'ollama'},wHold.job.end+1000)
  const holding=ctxHold.api.loadWorld('one',ctxHold.localStorage).saved
  assert.equal(holding.job.thought,engine.aiThinkingThought)
  resolveHold({act:'fish',wish:'angler',thought:'想好了，去河边钓会儿鱼。'})
  await new Promise(r=>setImmediate(r))
  const resumed=ctxHold.api.loadWorld('one',ctxHold.localStorage).saved
  assert.equal(resumed.job.act,'fish')
  assert.equal(resumed.job.thought,'想好了，去河边钓会儿鱼。')
  lifeHold.close()

  const exp=deps['./worldExpansion']
  const wMem=createWorld(888,now,mind)
  exp.recordChronicle(wMem,10,'home_destroyed',0,5)
  exp.recordChronicle(wMem,12,'friend_lost',0,5)
  exp.recordChronicle(wMem,25,'region_first',2,3)
  for(let i=0;i<100;i++)wMem.journal.unshift({at:now+i*1000,text:'日常流水'+i,important:false})
  wMem.journal.length=80
  let resolveMem
  const ctx2=setup(()=>new Promise(r=>{resolveMem=r}))
  ctx2.api.saveWorld('one',wMem,ctx2.localStorage)
  const life2=ctx2.api.worldLife()
  life2.tick({doc,native:true,allowModel:true,provider:'ollama'},now)
  assert.equal(ctx2.calls.length,1)
  const chron=ctx2.calls[0].args.payload.chronicle
  assert.ok(chron.some(e=>e.kind==='home_destroyed'&&e.day===10&&e.weight===5))
  assert.ok(chron.some(e=>e.kind==='friend_lost'&&e.day===12&&e.weight===5))
  assert.ok(chron.some(e=>e.kind==='region_first'&&e.region===2))
  resolveMem({act:'wood',wish:'builder',thought:'记住之前的经历，先把家园和防线做好。'})
  await new Promise(r=>setImmediate(r))
  const afterMem=ctx2.api.loadWorld('one',ctx2.localStorage).saved
  assert.equal(afterMem.aiPlan.wish,'builder')
  assert.equal(afterMem.aiOrder.act,'wood')
  assert.ok(ctx2.api.parseWorld(JSON.stringify(afterMem)))
  life2.close()

  let resolveStale
  const ctx3=setup(()=>new Promise(r=>{resolveStale=r}))
  const wStale=createWorld(999,now,mind)
  ctx3.api.saveWorld('one',wStale,ctx3.localStorage)
  const life3=ctx3.api.worldLife()
  life3.tick({doc,native:true,allowModel:true,provider:'ollama'},now)
  life3.tick({doc,native:true,allowModel:true,provider:'ollama'},now+4*dayLength)
  resolveStale({act:'feed',wish:'ranch',thought:'过期计划'})
  await new Promise(r=>setImmediate(r))
  const afterStale=ctx3.api.loadWorld('one',ctx3.localStorage).saved
  assert.equal(afterStale.aiPlan,undefined)
  assert.equal(afterStale.aiOrder,undefined)
  life3.close()

  const animalMod=deps['./worldAnimals']
  const wm=createWorld(321,now,mind)
  wm.animals={next:4,huntedAt:0,huntedCount:0,livestock:[],tamed:[
    {id:1,kind:'horse',name:'野马',nick:'追风',role:'mount',bond:50,at:now},
    {id:2,kind:'reindeer',name:'驯鹿',nick:'霜角',role:'mount',bond:50,at:now},
    {id:3,kind:'camel',name:'双峰驼',nick:'沙舟',role:'mount',bond:50,at:now}
  ]}
  animalMod.autoSelectMount(wm,6,3)
  assert.equal(wm.animals.mount,2)
  animalMod.autoSelectMount(wm,7,0)
  assert.equal(wm.animals.mount,3)
  animalMod.autoSelectMount(wm,1,0)
  assert.equal(wm.animals.mount,1)

  const bad=structuredClone(afterMem)
  bad.aiOrder.thought='bad\nline'
  assert.equal(ctx2.api.parseWorld(JSON.stringify(bad)),undefined)
  const badAct=structuredClone(afterMem)
  badAct.aiOrder.act='hack'
  assert.equal(ctx2.api.parseWorld(JSON.stringify(badAct)),undefined)
  const badGoal=structuredClone(afterMem)
  badGoal.aiPlan.goal='bad\ngoal'
  assert.equal(ctx2.api.parseWorld(JSON.stringify(badGoal)),undefined)
  const badChron=structuredClone(afterMem)
  badChron.chronicle=[{day:10,lastDay:5,kind:'home_destroyed',region:0,weight:5,count:1}]
  assert.equal(ctx2.api.parseWorld(JSON.stringify(badChron)),undefined)

  const abyssMod=deps['./worldAbyss']
  const wDorm=createWorld(4321,now,mind)
  abyssMod.ensureAbyss(wDorm)
  const dormNet=civ.civilization(wDorm.seed)
  assert.equal(wDorm.abyss.stage,'dormant')
  for(let d=0;d<25;d++){
    wDorm.society.day++
    abyssMod.abyssDay(dormNet,wDorm.society,wDorm.home,wDorm.abyss,wDorm.friends,wDorm)
    if(wDorm.abyss.stage!=='dormant'||wDorm.abyss.sites.some(st=>st.discovered))break
    assert.equal(wDorm.abyss.pet.path,'ranch')
    assert.equal(wDorm.abyss.pet.missions,0)
    assert.equal(wDorm.abyss.pet.rescued,0)
  }

  const wGhost=createWorld(6789,now,mind)
  abyssMod.ensureAbyss(wGhost)
  wGhost.abyss.stage='dormant'
  wGhost.abyss.surfaceNests=0
  for(const st of wGhost.abyss.sites)st.discovered=false
  wGhost.abyss.pet.path='crafter'
  wGhost.abyss.pet.missions=4
  wGhost.abyss.pet.rescued=5
  exp.recordChronicle(wGhost,10,'monster_fought',0,4)
  exp.recordChronicle(wGhost,10,'home_built',0,3)
  const healed=ctx2.api.parseWorld(JSON.stringify(wGhost))
  assert.ok(healed)
  assert.equal(healed.abyss.pet.path,'ranch')
  assert.equal(healed.abyss.pet.missions,0)
  assert.equal(healed.abyss.pet.rescued,0)
  assert.equal(healed.chronicle.some(e=>e.kind==='monster_fought'),false)
  assert.equal(healed.chronicle.some(e=>e.kind==='home_built'),true)

  assert.doesNotMatch(read('components/PetWorld.vue'),/直接控制一次|陪伴建议|设为坐骑/)
  assert.doesNotMatch(read('components/WorldEvents.vue'),/给企鹅一个建议/)
})

test('城镇自由外扩街区、自然开垦/避难新建多座独立城镇，且深渊怪物与巢穴去数字编号',()=>{
  const dev=deps['./worldDevelopment'],places=deps['./worldPlaces'],abyssMod=deps['./worldAbyss'],ledger=deps['./worldLedger'],{api}=setup()
  const start=new Date(2026,4,1,9,0).getTime()
  const w=createWorld(24680,start,mind)
  const net=civ.civilization(w.seed)
  engine.initializeCivic(w)
  abyssMod.ensureAbyss(w)

  assert.ok(w.abyss.groups.every(g=>!/#\d+$/.test(g.name)))
  assert.ok(w.abyss.sites.every(s=>!/#\d+$/.test(s.name)))
  const legacyNum=structuredClone(w)
  legacyNum.abyss.groups[0].name='腐雾孢潮#17'
  legacyNum.abyss.sites[0].name='潮汐湾深脉新窟#22'
  legacyNum.abyss.pet.tamed.push({id:legacyNum.abyss.nextId++,clade:'fungal',name:'菌灵幼崽#99',bond:40,tamedDay:1})
  const cleaned=api.parseWorld(JSON.stringify(legacyNum))
  assert.ok(cleaned)
  assert.ok(!/#\d+$/.test(cleaned.abyss.groups[0].name))
  assert.ok(!/#\d+$/.test(cleaned.abyss.sites[0].name))
  assert.ok(!/#\d+$/.test(cleaned.abyss.pet.tamed[0].name))

  const plan0=net.layout.districts[0],city0=w.society.counts[0].city,origPeople=w.society.counts[0].people
  city0.levels=plan0.parcels.map(()=>2)
  w.society.counts[0].people=plan0.parcels.length*6+30
  w.society.counts[0].stores=120
  assert.equal(dev.expandSuburb(net,w.society,0),true)
  assert.equal(dev.expandSuburb(net,w.society,0),true)
  assert.equal(city0.extra.length,2)
  assert.ok(town.cityLots(plan0,city0).length>=plan0.parcels.length+2)
  assert.ok(places.spaces(w).some(p=>p.id==='te0_0'))
  assert.equal(town.damageExtraLot(city0,0,120),0)
  assert.equal(town.repairExtraLot(city0,0),true)
  assert.equal(town.repurposeExtraLot(city0,0,'科研站'),true)
  assert.equal(city0.extra[0].kind,'科研站')
  assert.equal(town.demolishExtraLot(city0,1),true)
  assert.equal(city0.extra.length,1)
  w.society.counts[0].people=origPeople
  assert.ok(api.parseWorld(JSON.stringify(w)))

  w.society.civic.regions[0].stock.木材=120
  w.society.civic.regions[0].stock.工具=60
  const created=[]
  for(let k=0;k<10;k++){
    const st=dev.foundRefugeeSettlement(net,w.society,0,2026+k,12,[])
    if(st)created.push(st)
  }
  assert.ok(created.length>=9)
  assert.ok(w.society.civic.settlements.length>=9)
  const growSite=created[0]
  assert.ok(growSite.name&&!/#\d+$/.test(growSite.name))
  for(let step=0;step<6;step++)dev.expandOutpost(net,w.society,growSite)
  assert.ok(growSite.homes>=6)
  assert.equal(growSite.yards.length,growSite.homes)
  assert.equal(growSite.kinds.length,growSite.homes)
  assert.equal(ledger.settlementTier(growSite),'成长小镇')
  assert.ok(places.spaces(w).some(p=>p.id==='s'+growSite.id+'_5'))
  assert.ok(api.parseWorld(JSON.stringify(w)))
})

test('大文明全系统：分时代建筑渐进翻新、企鹅时代家园、人口转型曲线、49种细分材料与能源设施、深层采矿惊动深渊、三类载具、个人与组织武装、犯罪黑帮监狱8级刑法、实时编队与实景战斗',()=>{
  const civData=deps['./worldCivData'],civSim=deps['./worldCivSim'],civSave=deps['./worldCivSave']
  const abyssMod=deps['./worldAbyss'],exp=deps['./worldExpansion'],{api}=setup()
  const start=new Date(2026,4,1,9,0).getTime()
  const w=createWorld(42,start,mind)
  const net=civ.civilization(w.seed)
  engine.initializeCivic(w)
  abyssMod.ensureAbyss(w)
  const c=civSim.ensureCiv(w)

  assert.equal(civData.civGoodGroups.length,6)
  assert.ok(civData.civGoods.length>=46)
  assert.ok(civData.energySpecs.length>=20)
  assert.equal(civData.penaltyOrder.length,8)
  assert.equal(civData.personalVehicleSpecs.length,7)
  assert.equal(civData.personalGearSpecs.length,7)
  assert.ok(c.facilities.length>=net.towns.length)
  assert.ok(c.zones.some(z=>z.kind==='farm_belt')&&c.zones.some(z=>z.kind==='pasture'))
  assert.ok(civSave.validCiv(w))

  w.society.civic.regions[0].upkeep.power=false
  w.society.civic.regions[0].tech=1
  w.abyss.towns[0].techEra=1
  civSim.stepCivDay(net,w.society,w.abyss,w)
  assert.ok((c.towns[0].stock.肉类??0)>0&&(c.towns[0].stock.有机肥??0)>0&&(c.towns[0].stock.冷兵器甲胄??0)>0)

  w.abyss.towns[0].techEra=3
  w.abyss.towns[1].techEra=4
  c.towns[0].demo.total=2400
  c.towns[0].stock.砖瓦水泥=120;c.towns[0].stock.钢材=120;c.towns[0].stock.原油=60;c.towns[0].stock.煤炭=120
  c.towns[1].stock.特种合金=80;c.towns[1].stock.电力=120;c.towns[1].stock.稀土矿=60
  const baseDay=w.society.day
  for(let d=0;d<45;d++){
    w.society.day=baseDay+d+1
    civSim.stepCivDay(net,w.society,w.abyss,w)
  }
  // A fixed population without sufficient food must not receive automatic daily births.
  assert.equal(c.towns[0].demo.total,2400+c.towns[0].demo.births-c.towns[0].demo.deaths-
    c.units.filter(u=>u.town===0).reduce((sum,u)=>sum+(u.settlers??0),0))
  assert.ok(c.towns[0].demo.capacity>500)
  assert.ok(w.society.counts[0].farms>14)
  assert.ok(c.energyLinks.some(e=>e.kind==='power')&&c.energyLinks.some(e=>e.kind==='pipeline'))
  const renovated=Object.values(w.society.counts[0].city.kinds??{}).some(k=>/红砖公寓|机械厂|食品加工厂|医院|兵工厂/.test(k))
  assert.ok(renovated)
  assert.ok(town.service(net.layout.districts[0],w.society.counts[0],'民居')>0)
  assert.ok(c.towns[0].gov.prison.era>=3)

  const coinDelta=2000-w.bag.coin
  w.bag.coin=2000
  w.society.civic.cash.pet=2000
  w.society.civic.supply+=coinDelta
  w.job={act:'rest',start:w.time,end:w.time+60000,route:[net.towns[1].p],thought:''}
  civSim.stepCivRealtime(w,net,600000)
  assert.equal(c.pet.knownEra,4)
  assert.equal(c.pet.gearEra,4)
  assert.equal(c.pet.vehicleId,'ev_pickup')
  assert.equal(w.bag.coin,2000-150-165)
  assert.equal(w.bag.coin,w.society.civic.cash.pet)
  assert.ok(exp.customBlueprints.some(bp=>bp.era===4&&bp.kind==='智能温室群'))
  const idxEra4=exp.pickPetBlueprintIndex(w,0,false,0.95)
  assert.ok((exp.customBlueprints[idxEra4].era??0)<=4)

  const aiTestW=createWorld(55123,start,mind)
  engine.initializeCivic(aiTestW)
  abyssMod.ensureAbyss(aiTestW)
  civSim.ensureCiv(aiTestW)
  aiTestW.built.push('house')
  aiTestW.bag.wood=80;aiTestW.bag.stone=80;aiTestW.bag.iron=20;aiTestW.bag.fruit=40
  const addCoin=500-aiTestW.bag.coin
  aiTestW.bag.coin=500;aiTestW.society.civic.cash.pet=500;aiTestW.society.civic.supply+=addCoin
  aiTestW.abyss.towns[1].techEra=2
  aiTestW.job={act:'rest',start:start,end:start+60000,route:[civ.civilization(aiTestW.seed).towns[1].p],thought:engine.aiThinkingThought}
  aiTestW.aiPlan={day:1,at:start,wish:'builder',focus:['build'],thought:'先看看城镇再决定。',stepsLeft:1}
  aiTestW.aiOrder={day:1,at:start,act:'build',region:0,buildOp:'new',buildTarget:'智能温室群',buildPlace:'home',thought:'试试看高时代温室。'}
  assert.equal(engine.applyPendingAiOrder(aiTestW,mind),true)
  assert.ok(aiTestW.job.thought.includes('时代工艺'))
  civSim.stepCivRealtime(aiTestW,civ.civilization(aiTestW.seed),600000)
  assert.equal(aiTestW.civ.pet.knownEra,2)
  assert.equal(aiTestW.civ.pet.gearEra,0)
  assert.equal(aiTestW.civ.pet.vehicleId,undefined)
  aiTestW.job.thought=engine.aiThinkingThought
  aiTestW.aiOrder={day:1,at:start,act:'build',region:0,buildOp:'new',buildTarget:'library',buildPlace:'water',civBuy:'vehicle',thought:'先买辆自行车，再回溪谷水边修座河畔书屋。'}
  assert.equal(engine.applyPendingAiOrder(aiTestW,mind),true)
  assert.equal(aiTestW.civ.pet.vehicleId,'bicycle')
  assert.ok(aiTestW.bag.coin<=500-42&&aiTestW.bag.coin>=440)
  assert.equal(aiTestW.bag.coin,aiTestW.society.civic.cash.pet)
  assert.equal(aiTestW.job.act,'build')
  assert.equal(aiTestW.job.project,'library')
  const chosenLibTile=aiTestW.job.route[aiTestW.job.route.length-1]
  assert.equal(map.regionOf(chosenLibTile),0)
  assert.notEqual(chosenLibTile,exp.defaultProjectLocation(aiTestW,'library'))
  engine.advance(aiTestW,aiTestW.job.end+1000,mind,false,true)
  assert.ok(aiTestW.built.includes('library'))
  assert.equal(aiTestW.landmarkMods?.library?.p,chosenLibTile)
  assert.equal(exp.projectLocation(aiTestW,'library'),chosenLibTile)
  assert.ok(deps['./worldPlaces'].spaces(aiTestW).some(sp=>sp.id==='b1'&&sp.p===chosenLibTile))
  aiTestW.society.civic.day=aiTestW.society.day
  aiTestW.stamp=aiTestW.time
  delete aiTestW.job.march
  aiTestW.job.start=aiTestW.time;aiTestW.job.end=aiTestW.time+60000;aiTestW.job.route=[aiTestW.home]
  if(aiTestW.events)aiTestW.events.next=Math.max(aiTestW.events.next,aiTestW.time+60000)
  const restoredAi=api.parseWorld(JSON.stringify(aiTestW))
  assert.ok(restoredAi)
  assert.equal(restoredAi.landmarkMods?.library?.p,chosenLibTile)

  const hiddenBefore=w.abyss.sites.find(s=>!s.discovered&&!s.surface)
  if(hiddenBefore){
    c.facilities.push({id:c.nextId++,town:0,kind:'uranium_mine',p:hiddenBefore.p,era:4,hp:100,active:true})
    c.towns[0].stock.电力=500;c.towns[0].stock.机械零件=100
    for(let d=0;d<60&&!hiddenBefore.discovered;d++){
      w.society.day++
      civSim.stepCivDay(net,w.society,w.abyss,w)
    }
    assert.equal(hiddenBefore.discovered,true)
    assert.ok(c.towns[0].deepBreaches>=1)
  }

  c.towns[0].gov.crimeRate=78
  c.towns[0].gov.order=32
  c.towns[0].gov.prison.powerLost=true
  const gangId=c.nextId++
  c.gangs.push({
    id:gangId,name:'断桥匪帮',kind:'bandit',town:0,p:net.towns[0].p+10,era:3,
    members:12,weapons:8,vehicles:2,funds:120,hp:100,discovered:true,notoriety:50,raidedDay:0
  })
  c.units.push({
    id:c.nextId++,kind:'army',name:'扫黑远征军',faction:'civil',town:0,targetId:gangId,mission:'raid_gang',era:3,
    fromP:net.towns[0].p,toP:net.towns[0].p+10,p:net.towns[0].p,progress:0,speed:0.5,
    strength:160,maxStrength:160,morale:90,armed:20,vehicles:3,supplies:100,fuel:100,state:'moving',bornAt:w.time
  })
  let sawLiveBattle=false,sawEscort=false
  for(let step=0;step<25;step++){
    w.time+=600000
    civSim.stepCivRealtime(w,net,600000)
    if(c.battles.some(b=>b.status==='active'&&b.kind==='gang_raid'))sawLiveBattle=true
    if(c.units.some(u=>u.mission==='escort_prisoner'&&(u.prisoners??0)>0))sawEscort=true
  }
  assert.ok(sawLiveBattle)
  assert.ok(sawEscort||c.towns[0].gov.prison.inmates>0)

  w.society.civic.day=w.society.day
  w.stamp=w.time
  delete w.job.march
  w.job.start=w.time
  w.job.end=w.time+60000
  w.job.route=[w.home]
  if(w.events)w.events.next=Math.max(w.events.next,w.time+60000)
  assert.equal(civSave.validCiv(w),true)
  const restored=api.parseWorld(JSON.stringify(w))
  assert.ok(restored)
  assert.equal(restored.civ.pet.vehicleId,'ev_pickup')
  assert.ok(restored.civ.totalMacroPop>2000)
})

function patrolWorld(){
  const w=createWorld(42,now,mind),net=civ.civilization(w.seed),sim=deps['./worldCivSim']
  engine.initializeCivic(w)
  deps['./worldAbyss'].ensureAbyss(w)
  const c=sim.ensureCiv(w),field=deps['./worldField']
  function tick(){
    w.time+=field.fieldStep
    sim.stepCivRealtime(w,net,field.fieldStep)
  }
  return {w,net,c,field,tick,valid:deps['./worldCivSave'].validCiv}
}

test('巡防警队沿街经过多个驻点，连续换班，画面按真实路径插值，封路不得穿行',()=>{
  const {w,net,c,field,tick,valid}=patrolWorld()
  tick()
  const team=c.units.find(u=>u.town===0)
  assert.equal(team.fromP,field.patrolPost(net,w,0))
  assert.ok(team.route.length>2)
  const pose=field.fieldPose(net,team,w.time+10000,w)
  assert.ok(pose.moving&&pose.f>0&&pose.f<1)
  assert.equal(pose.a,team.p)
  assert.equal(map.distance(pose.a,pose.b),1)
  const events={active:[{kind:'closure',phase:1,p:pose.b}]}
  const halted=structuredClone(team)
  field.advanceField(net,{...w,events},halted,w.time+300000,300000,7)
  assert.equal(halted.p,team.p)
  assert.equal(halted.pace,0)
  field.advanceField(net,w,halted,w.time+2100000,300000,7)
  assert.notEqual(halted.p,team.p)
  const stops=new Set(),shifts=new Set()
  for(let i=0;i<288;i++){
    const list=c.units.filter(u=>u.kind==='patrol'&&u.town===0)
    assert.equal(list.length,1)
    const u=list[0]
    stops.add(u.toP);shifts.add(u.id)
    assert.ok(valid(w))
    assert.ok(u.route.every((p,j)=>map.passable(map.terrain(w.seed,p),w.built)&&
      town.cityTile(net.layout,w.society.counts,p,w.built)?.street!==false&&(!j||map.distance(p,u.route[j-1])===1)))
    tick()
  }
  assert.ok(stops.size>=3&&shifts.size>=3)
})

test('巡防警队按人力、口粮、饮水及车辆派遣，旧编队能从当前位置续走并从交战点返程',()=>{
  const {w,net,c,field,tick,valid}=patrolWorld()
  w.society.counts[0].people=0
  c.towns[1].demo.adult=1
  delete c.towns[2].stock.水
  const tc=c.towns[3],before=tc.stock.耐储食品
  w.abyss.towns[3].techEra=4
  tc.gov.drones=1;tc.forces.vehicles=1;tc.stock.电力=1
  tick()
  assert.ok(c.units.every(u=>u.town>=3))
  const u=c.units.find(v=>v.town===3)
  assert.equal(u.vehicles,1)
  assert.ok(u.drone&&!tc.stock.电力)
  assert.equal(tc.stock.耐储食品,before-1)
  const restored=JSON.parse(JSON.stringify(w))
  assert.ok(valid(restored))
  restored.civ.units[0].route=[0,u.toP]
  assert.equal(valid(restored),false)
  const old=u.route[1],post=u.fromP
  u.p=old;delete u.route;delete u.stepAt;delete u.pace;delete u.stop
  assert.ok(valid(w))
  field.advanceField(net,w,u,w.time+1,1,7)
  assert.equal(u.p,old)
  u.state='fighting'
  assert.equal(field.fieldPose(net,u,w.time+60000,w).moving,false)
  field.reverseUnit(u)
  field.advanceField(net,w,u,w.time+2,1,7)
  assert.equal(u.route[0],old)
  assert.equal(u.toP,post)
  assert.equal(tc.stock.耐储食品,before-1)
})

test('巡防警队接到本镇救援后沿路赶赴，缺油时步巡，旧档误落水的队伍能恢复',()=>{
  const {w,net,c,field,tick}=patrolWorld()
  const tc=c.towns[0]
  w.abyss.towns[0].techEra=3
  tc.forces.vehicles=1
  delete tc.stock.燃油
  tick()
  const u=c.units.find(o=>o.town===0)
  assert.ok(!u.vehicles&&u.pace>0)
  const dest=u.toP,target=u.route[1]
  assert.notEqual(target,dest)
  const old={...u,route:undefined,pace:undefined,stepAt:undefined,p:0}
  field.advanceField(net,w,old,w.time,0,7)
  assert.ok(old.route.includes(old.p)&&map.passable(map.terrain(w.seed,old.p),w.built))
  w.events={active:[{kind:'rescue',town:0,phase:2,p:target}]}
  for(let i=0;i<12&&u.toP===dest;i++)tick()
  assert.equal(u.toP,target)
  assert.equal(u.route[0],dest)
  assert.equal(u.p,dest)
})

test('巡防警队有独立步态，驻点停步，坐骑、警车和无人机只在实际配备时绘制',()=>{
  const {w,net,c,tick}=patrolWorld()
  tick()
  const u=c.units[0]
  w.civ={units:[u],energyLinks:[],towns:[],zones:[],facilities:[],gangs:[],battles:[]}
  function frame(t){
    const pixels=[]
    deps['./worldCivArt'].drawCivLayer({},(...args)=>pixels.push(args),w,net,()=>true,t,false,0)
    return pixels
  }
  const steps=frame(100)
  assert.ok(steps.length>30)
  assert.notDeepEqual(steps,frame(260))
  u.pace=0
  assert.deepEqual(frame(100),frame(260))
  u.vehicles=1;u.fuel=100;u.era=2
  const horse=frame(100)
  assert.notDeepEqual(horse,steps)
  u.era=4
  const car=frame(100)
  assert.notDeepEqual(car,horse)
  u.drone=true
  assert.ok(frame(100).length>car.length)
  u.fuel=0
  const foot=frame(100)
  u.drone=false;u.vehicles=0
  assert.deepEqual(frame(100),foot)
})

test('混沌蝴蝶效应：初值敏感分岔、真实跨系统多步因果链、潜伏期零剧透与存档校验',()=>{
  const civSim=deps['./worldCivSim'],civSave=deps['./worldCivSave'],abyssMod=deps['./worldAbyss'],{api}=setup()
  const start=new Date(2026,5,1,9,0).getTime()
  const wA=createWorld(88421,start,mind),wB=createWorld(88421,start,mind)
  engine.initializeCivic(wA);engine.initializeCivic(wB)
  abyssMod.ensureAbyss(wA);abyssMod.ensureAbyss(wB)
  civSim.ensureCiv(wA);civSim.ensureCiv(wB)
  const net=civ.civilization(wA.seed)
  wB.harvest+=1
  for(let d=1;d<=25;d++){
    wA.society.day++;wA.civ.day=wA.society.day
    wB.society.day++;wB.civ.day=wB.society.day
    civSim.stepChaosDay(net,wA.society,wA.abyss,wA.civ,wA)
    civSim.stepChaosDay(net,wB.society,wB.abyss,wB.civ,wB)
  }
  assert.ok(Math.abs(wA.civ.chaos.x-wB.civ.chaos.x)>0.02||Math.abs(wA.civ.chaos.y-wB.civ.chaos.y)>0.02)

  wA.abyss.towns[0].techEra=3
  wA.abyss.towns[1].techEra=4
  let calmFizzled=0,calmDeep=0
  for(let d=0;d<220;d++){
    wA.society.day++;wA.civ.day=wA.society.day
    const beforeLen=wA.civ.chaos.history.length
    const prevTop=wA.civ.chaos.history[beforeLen-1]?.id
    civSim.stepChaosDay(net,wA.society,wA.abyss,wA.civ,wA)
    const newest=wA.civ.chaos.history[wA.civ.chaos.history.length-1]
    if(newest&&newest.id!==prevTop){
      if(newest.status==='fizzled')calmFizzled++
      else if(newest.steps.length>=4)calmDeep++
    }
  }
  assert.ok(calmFizzled>calmDeep)

  wA.civ.chaos.tension=88
  wA.civ.towns[0].powerDeficit=35
  wA.civ.towns[0].gov.crimeRate=72
  for(let d=0;d<90;d++){
    wA.society.day++
    civSim.stepCivDay(net,wA.society,wA.abyss,wA)
  }
  const allChains=[...wA.civ.chaos.chains,...wA.civ.chaos.history]
  assert.ok(allChains.length>=2)
  const multiStep=allChains.find(ch=>ch.steps.length>=2)
  assert.ok(multiStep)
  assert.notEqual(multiStep.steps[0].domain,multiStep.steps[1].domain)
  assert.ok(allChains.every(ch=>ch.steps.every(st=>!st.title.includes('深渊')&&!st.effect.includes('深渊'))))
  assert.ok(wA.civ.logs.every(l=>!l.text.includes('未酿成连锁')))

  wA.society.civic.day=wA.society.day
  wA.stamp=wA.time
  delete wA.job.march
  wA.job.start=wA.time;wA.job.end=wA.time+60000;wA.job.route=[wA.home]
  if(wA.events)wA.events.next=Math.max(wA.events.next,wA.time+60000)
  assert.equal(civSave.validCiv(wA),true)
  const restored=api.parseWorld(JSON.stringify(wA))
  assert.ok(restored)
  assert.ok(restored.civ.chaos.chains.length+restored.civ.chaos.history.length>=2)
})

// Controlled subsystem checks use the production implementations, without advancing
// unrelated events or loading a user's save.
function auditModule(name,methods){
  const source=read('lib/'+name+'.ts')+'\nexport {'+methods+'}'
  const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
  const api={}
  new Function('exports','require',outputText)(api,k=>deps[k])
  return api
}
const auditCiv=auditModule('worldCivSim','stepDemographics,stepEnergyAndMaterials,stepForcesAndGovernance,startBattle')
test('真实结算：空栏和幼畜不产蛋奶，保留种畜，出栏可做饭且不影响伙伴',()=>{
  const w=createWorld(42,now,mind),a=deps['./worldAnimals'],{api}=setup()
  w.built.push('coop','barn')
  const book=a.ensureAnimals(w)
  assert.equal(a.feedRanchAnimals(w).eggs,0)
  w.bag.fruit=15
  for(let k=0;k<3;k++)a.raiseLivestockByAi(w,'pig')
  const young=a.feedRanchAnimals(w)
  assert.deepEqual([young.eggs,young.milk,young.woolCoin,young.meat],[0,0,0,0])
  book.livestock.forEach(x=>x.born-=20*dayLength)
  const harvest=a.feedRanchAnimals(w)
  assert.deepEqual([book.livestock.filter(x=>x.born<now).length,harvest.meat,harvest.woolCoin],[2,6,0])
  assert.ok(api.parseWorld(JSON.stringify(w)))
  const produce=auditModule('companionWorld','produce').produce
  assert.match(produce(w,'cook'),/炖肉/)
  assert.equal(book.meat,5)
  book.meat=-1
  assert.equal(a.validAnimals(w),false)
})
test('真实结算：牧场断粮停产、存栏与肉量守恒，垂直农场断电停产',()=>{
  const w=createWorld(42,now,mind),c=w.civ,tc=c.towns[0],net=civ.civilization(w.seed)
  const z=c.zones.find(z=>z.town===0&&z.kind==='pasture')
  c.zones=[z];c.facilities=[]
  const step=()=>auditCiv.stepEnergyAndMaterials(net,w.society,w.abyss,c,tc,0,1,false)
  z.livestock=16;tc.stock={}
  for(let i=0;i<10;i++){c.day++;step()}
  assert.ok(!tc.livestockOutput&&!tc.stock.肉类&&!tc.stock.蛋奶&&z.livestock<16)
  z.scale=1;z.livestock=16;tc.stock={饲料:10,水:10}
  c.day=7*3000+1-z.id
  step()
  assert.ok(tc.stock.肉类>0)
  assert.equal(tc.stock.肉类,4*(16-z.livestock))
  z.kind='vertical_farm';tc.stock={种子:2,水:20};c.day=21000-z.id
  step()
  assert.ok(!tc.foodOutput&&!tc.stock.粮食)
  tc.stock.电力=4;step()
  assert.ok(tc.foodOutput>0&&!tc.stock.电力)
})
test('真实结算：火器时代按年率增长，额外人口消耗粮食，医疗扣库存',()=>{
  const w=createWorld(42,now,mind),c=w.civ,tc=c.towns[0],net=civ.civilization(w.seed)
  w.abyss.towns[0].techEra=2
  const n=tc.demo.total
  const step=()=>auditCiv.stepDemographics(net,w.society,w.abyss,c,tc,0,false)
  tc.stock={粮食:10000}
  for(let i=0;i<365;i++){c.day++;step()}
  assert.equal(tc.demo.total,n)
  tc.demo.total+=500;tc.stock.现代医药=1
  const before=tc.stock.粮食
  step()
  assert.equal(before-tc.stock.粮食,50)
  assert.ok(!tc.stock.现代医药)
  assert.equal(tc.demo.young+tc.demo.adult+tc.demo.elder,tc.demo.total)
})
test('真实结算：空仓不补给，劳役独立释放，设施分期修复',()=>{
  const w=createWorld(42,now,mind),c=w.civ,t=c.towns[0],net=civ.civilization(w.seed)
  const f=t.forces,p=t.gov.prison
  p.inmates=0;p.laborInmates=3;p.hp=20
  f.ammoSupply=f.rationSupply=f.fuelSupply=10
  t.stock={}
  auditCiv.stepForcesAndGovernance(net,w.society,w.abyss,c,t,0,true)
  assert.deepEqual([f.ammoSupply,f.rationSupply,f.fuelSupply,p.laborInmates],[10,10,10,2])
  const fac=c.facilities.find(e=>e.town===0);fac.hp=0
  t.stock={原木:50,石材:50,基础工具:12}
  for(let i=0;i<4;i++)auditCiv.stepEnergyAndMaterials(net,w.society,w.abyss,c,t,0,0,true)
  assert.equal(p.hp,100);assert.equal(fac.hp,100)
})
test('真实结算：清巢时代加成属于远征军，缺弹降低伤害',()=>{
  function fight(era,ammo){
    const w=createWorld(42,now,mind),c=w.civ,net=civ.civilization(w.seed)
    c.towns[0].forces.ammoSupply=ammo
    const b=auditCiv.startBattle(c,'nest_purge',net.towns[0].p,0,era,'远征队','巢穴','army','monster_nest',100,100,now,90000)
    auditCiv.stepCivRealtime(w,net,60000,now+60000,true)
    return b
  }
  const a=fight(0,100),b=fight(2,100),d=fight(2,0)
  assert.equal(a.attHp,b.attHp)
  assert.ok(b.defHp<a.defHp&&b.defHp<d.defHp)
})
test('真实结算：未发现或休眠的族群不能停火，灭绝后协议失效',()=>{
  const w=createWorld(42,now,mind),a=w.abyss,net=civ.civilization(w.seed)
  const g=a.groups[0],site=a.sites.find(v=>v.id===g.siteId)
  const mod=auditModule('worldAbyss','stepSurfaceAndWar,evaluateOutcome,choosePetPath')
  a.groups=[g];Object.assign(g,{clade:'sapient',traits:['diplomatic'],pop:30,dormantUntil:a.day+1000,faction:109})
  site.discovered=false;site.p=net.towns[0].p;site.depth=5
  for(let i=0;i<40;i++){a.day++;mod.stepSurfaceAndWar(a,42,w.society,net)}
  assert.equal(a.towns[0].truceWith,0)
  site.discovered=true;g.dormantUntil=0;g.traits=[]
  assert.ok(Array.from({length:100},()=>{a.day++;return mod.choosePetPath(a,42,0,new Map([[site.id,site]]))}).includes('diplomat'))
  a.towns[0].truceWith=g.faction;a.groups=[]
  mod.evaluateOutcome(a,w.society)
  assert.equal(a.peaceTreaties,0)
})
test('真实结算：缺果蔬先采集，补足后执行原来的添养计划，失败次数有上限',()=>{
  const {decide}=auditModule('companionWorld','decide')
  const w=createWorld(42,now,mind)
  w.built.push('coop')
  w.bag.fruit=0;w.energy=90
  w.aiOrder={day:w.society.day,at:w.time,act:'livestock',animalKind:'duck',thought:'养鸭'}
  const first=decide(w,mind,true)
  assert.equal(first.act,'forage')
  assert.equal(w.animals.pendingFeed.kind,'duck')
  const saved=structuredClone(w)
  w.bag.fruit=2
  assert.equal(decide(w,mind,true).livestockKind,'duck')
  assert.equal(w.animals.pendingFeed,undefined)
  for(let i=0;i<3;i++)decide(saved,mind,true)
  assert.equal(saved.animals.pendingFeed,undefined)
})
test('真实结算：新生儿记录双亲，住房扩建不会产生人口，家庭消费覆盖全城',()=>{
  const w=createWorld(42,now,mind),s=w.society,net=civ.civilization(42),dev=deps['./worldDevelopment']
  const st=dev.foundRefugeeSettlement(net,s,0,2026,4)
  const before=auditCiv.totalWorldPopulation(w)
  assert.ok(dev.expandOutpost(net,s,st))
  assert.equal(auditCiv.totalWorldPopulation(w),before)
  deps['./worldCommunity'].householdDay(net,s,0)
  assert.equal(Object.keys(s.civic.lives).length,s.registry.rows.length)
  for(let i=0;i<365;i++){s.day++;population.vitalDay(net,s)}
  const children=s.registry.rows.filter(row=>row[4]>=0)
  assert.ok(children.length>0)
  for(const row of children){
    const second=s.registry.coParents[row[0]]
    assert.ok(Number.isInteger(second)&&second!==row[4]&&second<row[0])
  }
  assert.ok(population.validRegistry(s))
})
test('真实结算：孕期妊娠按期分娩，未成年人不独立购置收音机，零售向工厂回款',()=>{
  const w=createWorld(42,now,mind),s=w.society,net=civ.civilization(42),L=deps['./worldLedger']
  const reg=s.registry
  const mother=reg.rows.find(r=>r[3]===0&&r[5]>=0&&s.day-r[1]>=20*365&&s.day-r[1]<=40*365)
  const father=reg.rows.find(r=>r[3]===0&&r[5]>=0&&r[0]!==mother[0]&&s.day-r[1]>=20*365&&s.day-r[1]<=40*365)
  reg.pregnancies=[[mother[0],father[0],s.day+2,0]]
  assert.equal(population.validRegistry(s),true)
  s.day++;population.vitalDay(net,s)
  assert.equal(reg.births,0)
  s.day++;population.vitalDay(net,s)
  assert.equal(reg.births,1)
  const baby=reg.rows[reg.rows.length-1]
  assert.equal(baby[4],mother[0])
  assert.equal(reg.coParents[baby[0]],father[0])
  assert.deepEqual(reg.pregnancies,[])
  assert.equal(population.validRegistry(s),true)

  const b=s.civic,r0=b.regions[0]
  L.registerWorker(b,baby[0],42)
  b.cash[L.person(baby[0])]=80;b.supply+=80
  r0.stock.成品=20;r0.companies[2].staff=3;r0.companies[2].closed=false
  r0.upkeep={houses:0,road:0,fleet:0,sewage:0,signal:true,power:true}
  const facBefore=b.cash[L.firm(0,1)]
  deps['./worldCommunity'].householdDay(net,s,3)
  assert.equal(b.lives[baby[0]].radio,0)
  assert.ok(b.cash[L.firm(0,1)]>facBefore)
  const sum=Object.values(b.cash).reduce((a,v)=>a+v,0)
  assert.equal(sum,b.supply)
})
test('真实结算：电储上限、留种恢复、草药治病、多邻城商队、野战截击与监狱口粮',()=>{
  const w=createWorld(42,now,mind),c=w.civ,tc=c.towns[0],net=civ.civilization(42)
  const mod=auditModule('worldCivSim','stepDemographics,stepEnergyAndMaterials,stepForcesAndGovernance,startBattle,spawnDailyFieldUnits')
  // Seed recovery from grain & herbal treatment in era 1
  w.abyss.towns[0].techEra=1
  const farm=c.zones.find(z=>z.town===0&&z.kind==='farm_belt')
  c.zones=[farm];c.facilities=[]
  tc.stock={粮食:20,水:20}
  c.day=7*3000-farm.id
  mod.stepEnergyAndMaterials(net,w.society,w.abyss,c,tc,0,1,false)
  assert.ok(tc.foodOutput>0&&(tc.stock.种子??0)>=1)
  const sickRow=w.society.registry.rows.find(r=>r[3]===0&&r[5]>=0)
  sickRow[5]=w.society.day+5
  tc.stock={草药:3}
  mod.stepDemographics(net,w.society,w.abyss,c,tc,0,false)
  assert.equal(sickRow[5],w.society.day+4)
  assert.equal(tc.stock.草药,2)
  // Prison rations & security decay on empty stock
  tc.gov.prison.inmates=12;tc.gov.prison.security=70;tc.stock={}
  mod.stepForcesAndGovernance(net,w.society,w.abyss,c,tc,0,false)
  assert.ok(tc.gov.prison.security<70)
  // Multi-neighbor caravan selection
  const nbs=net.links.filter(l=>!l.sea&&(l.a===0||l.b===0)).map(l=>l.a===0?l.b:l.a)
  const seen=new Set()
  for(let d=1;d<=60;d++){
    c.day=d;c.units=[];tc.stock={粮食:200,水:50}
    for(const nb of nbs)c.towns[nb].stock={粮食:0}
    mod.spawnDailyFieldUnits(net,w.society,w.abyss,c,now+d*dayLength)
    for(const u of c.units)if(u.kind==='caravan'&&u.town===0)seen.add(u.targetTown)
  }
  assert.ok(seen.size>=2)
  // Field interception reduces monster group pop & grants specimens
  const grp=w.abyss.groups[0];grp.pop=30;grp.dormantUntil=0
  const b=mod.startBattle(c,'siege',net.towns[0].p,0,3,grp.name,'援军','monster_raid','army',40,200,now,grp.id)
  const uM={id:9901,kind:'monster_raid',name:grp.name,faction:'monster',town:0,targetTown:0,targetId:grp.id,mission:'siege',era:0,fromP:net.towns[0].p,toP:net.towns[0].p,p:net.towns[0].p,progress:.5,speed:.08,strength:40,maxStrength:40,morale:90,armed:30,vehicles:0,supplies:100,fuel:100,state:'fighting',battleId:b.id,bornAt:now}
  const uA={id:9902,kind:'army',name:'援军',faction:'civil',town:0,mission:'reinforce',era:3,fromP:net.towns[0].p,toP:net.towns[0].p,p:net.towns[0].p,progress:.5,speed:.1,strength:200,maxStrength:200,morale:90,armed:10,vehicles:1,supplies:100,fuel:100,state:'fighting',battleId:b.id,bornAt:now}
  c.units=[uM,uA]
  for(let k=1;k<=10&&b.status==='active';k++)mod.stepCivRealtime(w,net,240000,now+k*240000,true)
  assert.equal(b.status,'def_win')
  assert.ok(grp.pop<30)
  assert.ok(uA.specimens&&Object.values(uA.specimens).some(v=>v>0))
  assert.equal(deps['./worldCivSave'].validCiv(w),true)
})
test('真实结算：私人牧场长期断粮损耗、鲜肉变质与集市出售闭环',()=>{
  const w=createWorld(42,now,mind),a=deps['./worldAnimals'],ex=deps['./worldExchange']
  w.built.push('coop','barn')
  a.stockRanch(w)
  w.animals.meat=12
  const before=w.animals.livestock.length
  for(let d=1;d<=25;d++)a.stepRanchDay(w,now+d*dayLength,1)
  assert.ok(w.animals.livestock.length<before)
  assert.ok(w.animals.meat<12)
  w.animals.meat=4
  const r0=w.society.civic.regions[0]
  r0.companies[2].staff=3;r0.companies[2].closed=false
  const coinBefore=w.bag.coin,civMeatBefore=w.civ.towns[0].stock.肉类??0
  const msg=ex.sale(w,0)
  assert.match(msg,/牧场鲜肉/)
  assert.equal(w.animals.meat,2)
  assert.ok(w.bag.coin>coinBefore)
  assert.equal(w.civ.towns[0].stock.肉类,civMeatBefore+2)
})
test('大陆板块构造：漂移、碰撞造山、火山喷发、张裂成湖、俯冲海啸与存档校验',()=>{
  const tect=deps['./worldTectonics']
  const {api}=setup()
  const w=createWorld(42,now,mind),net=civ.civilization(42)
  assert.ok(w.tectonics)
  assert.equal(tect.validTectonics(w),true)
  assert.equal(w.tectonics.plates.length,5)
  assert.ok(w.tectonics.boundaries.length>=3)

  // Save/load round-trip & negative validation checks
  const parsed=api.parseWorld(JSON.stringify(w))
  assert.ok(parsed?.tectonics)
  const badPlate=structuredClone(w);badPlate.tectonics.plates[0].stress=150
  assert.equal(tect.validTectonics(badPlate),false)
  assert.equal(api.parseWorld(JSON.stringify(badPlate)),undefined)
  const badMod=structuredClone(w);badMod.tectonics.mods.push([100,'ridge',99,1,2])
  assert.equal(tect.validTectonics(badMod),false)

  // Plate drift genuinely moves plate centers & driftX/driftY via real advance() loop
  const p0x=w.tectonics.plates[0].cx,p0y=w.tectonics.plates[0].cy
  for(let d=1;d<=40;d++){
    advance(w,now+d*dayLength,mind)
  }
  assert.ok(w.tectonics.plates[0].cx!==p0x||w.tectonics.plates[0].cy!==p0y)
  assert.ok(Math.abs(w.tectonics.plates[0].driftX)>0||Math.abs(w.tectonics.plates[0].driftY)>0)

  // Convergent uplift & volcanic eruption deform terrain and affect elevation/biosphere/ash
  const conv=w.tectonics.boundaries.find(b=>b.kind==='convergent')??w.tectonics.boundaries[0]
  conv.kind='convergent';conv.stress=95
  const resUp=tect.triggerTectonicEvent(net,w.society,w.abyss,w.civ,w.tectonics,conv,w,'uplift')
  assert.equal(resUp.kind,'uplift')
  const ridgeMod=w.tectonics.mods.find(m=>m[1]==='ridge')
  assert.ok(ridgeMod)
  assert.equal(tect.tectonicTerrain(w,ridgeMod[0]),'rock')
  assert.ok(tect.tectonicElevation(w,ridgeMod[0])>map.elevation(ridgeMod[0]))

  conv.stress=95
  const resVol=tect.triggerTectonicEvent(net,w.society,w.abyss,w.civ,w.tectonics,conv,w,'eruption')
  assert.equal(resVol.kind,'eruption')
  assert.ok(w.tectonics.eruptions>=1&&w.tectonics.ashDays>0)
  assert.ok(w.tectonics.mods.some(m=>m[1]==='volcano'))

  // Divergent rift collapse creates rift & rift lake ('water' terrain)
  const divB=w.tectonics.boundaries.find(b=>b.kind==='divergent')??w.tectonics.boundaries[1]
  divB.kind='divergent';divB.stress=95
  tect.triggerTectonicEvent(net,w.society,w.abyss,w.civ,w.tectonics,divB,w,'rift_collapse')
  const lakeMod=w.tectonics.mods.find(m=>m[1]==='lake')
  assert.ok(lakeMod)
  assert.equal(tect.tectonicTerrain(w,lakeMod[0]),'water')

  // Coastal subduction tsunami floods harbor towns and records scars
  const oceanB=w.tectonics.boundaries.find(b=>w.tectonics.plates[b.a].kind==='oceanic'||w.tectonics.plates[b.b].kind==='oceanic')??w.tectonics.boundaries[0]
  oceanB.stress=95
  tect.triggerTectonicEvent(net,w.society,w.abyss,w.civ,w.tectonics,oceanB,w,'tsunami')
  assert.ok(w.tectonics.tsunamis>=1)
  assert.ok(w.society.counts.some((c,i)=>net.towns[i].harbor&&c.event==='洪水'))

  // Protected tiles (home & town centers) must never be overwritten by tectonic mods
  for(const m of w.tectonics.mods){
    assert.ok(map.distance(m[0],w.home)>6)
    for(const town of net.towns)assert.ok(map.distance(m[0],town.p)>7)
  }
  assert.equal(tect.validTectonics(w),true)
  assert.ok(api.parseWorld(JSON.stringify(w)))
})
test('真实结算：全城婚姻与配偶优先继承、离线光复、城邦外交、高时代废料化肥封顶',()=>{
  const w=createWorld(42,now,mind),net=civ.civilization(42)
  const s=w.society,reg=s.registry,L=deps['./worldLedger']
  // Whole-city marriages & spouse-first inheritance
  const adults=reg.rows.filter(r=>r[3]===0&&r[5]>=0&&s.day-r[1]>=24*365&&s.day-r[1]<=50*365)
  assert.ok(adults.length>=2)
  const [spA,spB]=adults
  reg.marriages=[[spA[0],spB[0]]]
  assert.equal(population.validRegistry(s),true)
  L.registerWorker(s.civic,spA[0],42);L.registerWorker(s.civic,spB[0],42)
  s.civic.cash[L.person(spA[0])]=240;s.civic.supply+=240
  const bBefore=s.civic.cash[L.person(spB[0])]??0
  const devMod=auditModule('worldDevelopment','identities')
  spA[5]=-1
  devMod.identities(s,net)
  assert.equal(s.civic.cash[L.person(spA[0])]??0,0)
  assert.equal(s.civic.cash[L.person(spB[0])],bBefore+240)
  assert.equal(reg.marriages.length,0)

  // Offline fallen-town liberation via resettleTownFrom
  const td=w.abyss.towns[1],rescuerTown=net.links.find(l=>!l.sea&&(l.a===1||l.b===1))
  const fromIdx=rescuerTown?(rescuerTown.a===1?rescuerTown.b:rescuerTown.a):0
  // Evacuate town 1 to rescuer town & mark town 1 fallen with expired relief relocation
  population.resettleTownFrom(s,1,fromIdx,s.counts[1].people+50)
  // Clear any remaining town 1 people if any
  for(const row of s.registry.rows){
    if(row[3]===1&&row[5]>=0){row[3]=fromIdx;s.counts[1].people--;s.counts[fromIdx].people++}
  }
  for(let k=0;k<s.homes.length;k++)if(s.homes[k]===1)s.homes[k]=fromIdx
  td.fallen=true;td.occupiedBy=0
  w.abyss.towns[fromIdx].roles.soldier=20;w.abyss.towns[fromIdx].arsenal=80
  s.civic.regions[fromIdx].relocation={to:1,left:6,until:s.day,relief:true}
  const beforeFrom=s.counts[fromIdx].people
  s.day++
  deps['./worldAbyss'].abyssDay(net,s,w.home,w.abyss)
  assert.equal(td.fallen,false)
  assert.equal(s.civic.regions[fromIdx].relocation,undefined)
  assert.ok(s.counts[1].people>0)
  assert.equal(s.counts[fromIdx].people+s.counts[1].people,beforeFrom)

  // Inter-town diplomacy relations validation & persistence
  w.civ.relations={'0-1':{trust:78,pact:'alliance',lastDay:s.day}}
  assert.equal(deps['./worldCivSave'].validCiv(w),true)
  const badRel=structuredClone(w);badRel.civ.relations={'0-1':{trust:999,pact:'alliance',lastDay:s.day}}
  assert.equal(deps['./worldCivSave'].validCiv(badRel),false)

  // High-era waste & fertilizer stay bounded (no runaway 7000+ pile-up)
  const r0=s.civic.regions[0]
  r0.stock.废料=500;r0.stock.肥料=45
  for(let d=0;d<30;d++)deps['./worldProduction'].produceDay(net,s,0,1,false)
  assert.ok(r0.stock.废料<200,'高时代废料应能快速清运而非失控堆积: '+r0.stock.废料)
  assert.ok(r0.stock.肥料<=50,'化肥库存在高位时不应继续堆肥堆积: '+r0.stock.肥料)
})
test('污染联动、因地制宜分区（含城镇陵园）、分级建筑建模、城镇扩建与牧场防刷鸡护栏',()=>{
  const zoning=deps['./worldZoning'],buildings=deps['./worldBuildings'],dev=deps['./worldDevelopment']
  const a=deps['./worldAnimals'],{api}=setup()
  const w=createWorld(42,now,mind),net=civ.civilization(42)

  // 1. Building size tiers & distinct pixel dimensions (chicken coop < hospital < orbital launchport)
  const measure=(kind)=>{
    let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity
    const r=(x,y,bw,bh)=>{minX=Math.min(minX,x);maxX=Math.max(maxX,x+bw);minY=Math.min(minY,y);maxY=Math.max(maxY,y+bh)}
    buildings.projectModel(r,net.towns[0].p,kind,0,false)
    return {w:maxX-minX,h:maxY-minY}
  }
  const coop=measure('鸡舍'),hosp=measure('医院'),port=measure('轨道发射港'),cem=measure('城镇陵园')
  assert.ok(coop.w<hosp.w&&hosp.w<=port.w,`建筑尺寸应符合体量分级: coop=${coop.w}, hosp=${hosp.w}, port=${port.w}`)
  assert.ok(cem.w>=60,'城镇陵园应有独立围墙与墓碑建模')
  for(const k of ['木栅哨岗','土窖','铁匠铺','兵营','火药工坊','砖窑','红砖监狱','光伏电站阵','无人机港','现代矫正中心','聚变电站','机甲工坊','隔离矫正塔','轨道发射港','反物质能源核','力场拘留塔','城镇陵园']){
    const dim=measure(k)
    assert.ok(dim.w>20&&dim.h>14,'每个建筑应可绘制独立建模: '+k)
  }

  // 2. Zoning: cemetery & hazard strictly rejected near residential/plaza
  const plan0=net.layout.districts[0],home0=plan0.homes[0]??net.towns[0].p
  assert.equal(zoning.scoreBuildingSite(net,w.seed,0,home0,'城镇陵园',w.tectonics,true),-Infinity)
  assert.equal(zoning.scoreBuildingSite(net,w.seed,0,plan0.square,'红砖监狱',w.tectonics,true),-Infinity)
  assert.equal(zoning.scoreBuildingSite(net,w.seed,0,plan0.square,'化肥厂',w.tectonics,true),-Infinity)
  // Town expansion unblocked & cemetery placed in quiet outskirts away from residential
  w.society.counts[0].stores=120
  w.society.counts[0].people=w.society.counts[0].city.levels.length*5
  for(let m=0;m<5;m++)w.society.registry.memorials.push([1000+m,1,0,0,-1,w.society.day,0])
  assert.equal(dev.expandSuburb(net,w.society,0,2,undefined,w.tectonics),true)
  assert.equal(dev.expandSuburb(net,w.society,0,2,undefined,w.tectonics),true)
  const cemLot=w.society.counts[0].city.extra.find(e=>e.kind==='城镇陵园')
  assert.ok(cemLot,'城镇有先人纪念记录后应在郊外自然建成城镇陵园')
  assert.ok(map.distance(cemLot.p,net.towns[0].p)>=14&&map.distance(cemLot.p,plan0.square)>=14)
  for(const h of plan0.homes)assert.ok(map.distance(cemLot.p,h)>=13,'城镇陵园不得建在居民区附近')

  // 3. Pollution mechanism & validation & cross-system linkages
  const tc0=w.civ.towns[0]
  w.civ.facilities.push({id:9801,town:0,kind:'thermal_plant',p:net.towns[0].p,era:3,hp:100,active:true})
  tc0.stock.煤炭=200;tc0.env={air:62,water:58,soil:52,aqi:58}
  assert.equal(deps['./worldCivSave'].validCiv(w),true)
  const badEnv=structuredClone(w);badEnv.civ.towns[0].env={air:150,water:0,soil:0,aqi:50}
  assert.equal(deps['./worldCivSave'].validCiv(badEnv),false)
  w.society.day++;w.society.civic.day=w.society.day
  deps['./worldCivSim'].stepCivDay(net,w.society,w.abyss,w)
  assert.ok(w.civ.towns[0].env&&w.civ.towns[0].env.aqi>=0&&w.civ.towns[0].env.aqi<=100)
  assert.equal(deps['./worldCivSave'].validCiv(w),true)

  // 4. Ranch capacity & hungry guardrails prevent chicken #56 + depleted-berry forage loop
  const rw=createWorld(42,now,mind)
  rw.built.push('coop')
  rw.bag.fruit=40
  const cap=a.livestockCapacity(rw)
  for(let k=0;k<cap+5;k++)a.raiseLivestockByAi(rw,'chicken')
  assert.equal(rw.animals.livestock.length,cap,'添养家畜不得突破牧舍容量上限')
  rw.aiOrder={day:rw.society.day,at:rw.time,act:'livestock',animalKind:'chicken',thought:'再养一只母鸡'}
  rw.job={act:'rest',route:[rw.home],start:rw.time,end:rw.time+1000,thought:engine.aiThinkingThought}
  assert.equal(engine.applyPendingAiOrder(rw,mind),true)
  assert.equal(rw.job.act,'rest')
  assert.match(rw.job.thought,/栏位已满/)
  assert.equal(rw.animals.pendingFeed,undefined)

  // Depleted local wild berries must not loop forage
  const rw2=createWorld(42,now,mind)
  rw2.built.push('coop');rw2.bag.fruit=0
  rw2.society.civic.basins[0].reserves[3]=0
  rw2.aiOrder={day:rw2.society.day,at:rw2.time,act:'livestock',animalKind:'chicken',thought:'养鸡'}
  rw2.job={act:'rest',route:[rw2.home],start:rw2.time,end:rw2.time+1000,thought:engine.aiThinkingThought}
  engine.applyPendingAiOrder(rw2,mind)
  assert.equal(rw2.job.act,'rest')
  assert.match(rw2.job.thought,/野果还没长熟/)
  assert.equal(rw2.animals.pendingFeed,undefined)
})

test('私宅室内分房与站位防扎堆、扩建优先补住房与城郊民居通勤',()=>{
  const evening=new Date(2027,5,14,19,50).getTime()
  const w=createWorld(53451,evening,mind)
  const net=civ.civilization(w.seed)
  const {spaces,roomVisitors}=deps['./worldPlaces']
  const {interior,cellY}=deps['./worldInteriors']
  const {visitorPositions}=deps['./worldRooms']
  const dev=deps['./worldDevelopment']

  // 1. Force many residents into town 0 and check a residential house at 19:50
  const town0Houses=spaces(w).filter(p=>p.town===0&&p.id.startsWith('t0_')&&deps['./worldTown'].kindMatches(p.kind,'民居'))
  assert.ok(town0Houses.length>0)
  // Upgrade first house to 砖木民居 and inject extra town-0 residents to simulate crowded evening
  const house=town0Houses[0]
  const reg=w.society.registry
  const baseKey=reg.next
  for(let k=0;k<32;k++){
    reg.rows.push([baseKey+k,w.society.day-9000-(k%5)*1200,k%2,0,-1,0,0,0])
    reg.next++
  }
  w.society.counts[0].people+=32

  const allVis=roomVisitors(w,house)
  assert.ok(allVis.length>=8,'测试需构造足够多同住居民')
  // Visitors must be distributed across multiple rooms, not 100% dumped into room 0 (客厅)
  const visRooms=new Set(allVis.map(v=>v.room))
  assert.ok(visRooms.size>=2,'19:50 私宅居民应分散到多个房间，而非全挤进客厅')

  const planMap=interior(house,w.spaces?.places[house.id])
  const placed=visitorPositions(w,house,planMap)
  const publicRooms=planMap.areas.filter(a=>!a.staff).length
  assert.ok(placed.length<=Math.max(4,publicRooms*2)+4,'私宅同屏展示人数应受限，不再二十人挤爆一室')
  const placedRooms=new Set(placed.map(v=>v.pos.room))
  assert.ok(placedRooms.size>=2,'同屏渲染居民应自然分散在客厅、厨房、卧室等房间')
  const room0Placed=placed.filter(v=>v.pos.room===0)
  assert.ok(room0Placed.length<=4,'客厅不应挤满十几人')
  // Check nobody forms a bottom-row queue line at y=11 across all living-room standers
  const y11Count=room0Placed.filter(v=>cellY(v.at)===11).length
  assert.ok(y11Count<=2,'客厅站位不应齐刷刷排在最底下一排 y=11')

  // 2. When housing is crowded, expandSuburb prioritizes building residential housing
  w.society.counts[0].stores=200
  const extraBefore=(w.society.counts[0].city.extra??[]).length
  assert.equal(dev.expandSuburb(net,w.society,0,1,undefined,w.tectonics),true)
  const builtKind=w.society.counts[0].city.extra[extraBefore].kind
  assert.equal(builtKind,'砖木民居','住房拥挤时城镇扩建应优先建当前时代民居')

  // 3. Era 0 茅草屋 counts as housing and suburb residents can still commute on workdays
  const midday=new Date(2026,11,29,11,0).getTime()
  const w2=createWorld(53451,midday,mind)
  w2.society.counts[0].stores=200
  assert.equal(dev.expandSuburb(net,w2.society,0,0,undefined,w2.tectonics),true)
  const thatch=w2.society.counts[0].city.extra.find(e=>e.kind==='茅草屋')
  assert.ok(thatch,'时代0住房紧张时应扩建茅草屋')
  const walkers=society.localTravelers(w2,0,true)
  assert.ok(walkers.length>0)
})

test('加速世界跨入夏季不再锁死现实冬雨与现实元旦，按季节昼夜动态变化天气',()=>{
  const realJan1=new Date(2027,0,1,8,10).getTime()
  const june11=new Date(2027,5,11,13,0).getTime()
  const w=createWorld(53451,june11,mind)
  const timer=deps['./worldClock']
  w.clock={...timer.defaultTime,rate:360,foreground:360,realAt:realJan1,dayStart:calendar({time:june11}).day}
  w.stamp=june11
  w.weather={at:realJan1,city:'RealCity',sky:1,rise:430,set:1030,temperature:6}

  const skiesSeen=new Set(),temps=[]
  for(let d=0;d<14;d++){
    for(const h of [9,15]){
      const t=june11+d*dayLength+(h-13)*3600000
      const c=calendar({...w,time:t})
      assert.equal(c.simulated,true)
      assert.equal(c.season,1,'6月应为夏季')
      skiesSeen.add(c.sky)
      temps.push(c.weather.temperature)
      if(d===6)assert.equal(c.worldFestival,'','6月17日不应显示现实元旦')
    }
  }
  assert.ok(skiesSeen.size>=3,'两周夏季天气应有晴/多云/雨等多种变化，不应一直下雨')
  assert.ok(skiesSeen.has(0),'两周夏季应包含晴天')
  assert.ok(Math.min(...temps)>=18&&Math.max(...temps)>=26,'夏季世界气温应合理，不应卡在现实冬季6°C')
})

test('野外设施悬停识别、城镇陵园注册、动态连接支路与时代铺装、生态加速恢复与节日逛街',()=>{
  const w=createWorld(53451,new Date(2027,0,1,12,0).getTime(),mind)
  const net=civ.civilization(w.seed)
  const {featureAt,buildRoadOverlay}=deps['./worldCamera']
  const {X,Y}=deps['./worldScenery']
  const {designFor,interior,entrance,indoorRoute}=deps['./worldInteriors']
  const dev=deps['./worldDevelopment']

  // 1. 城镇陵园 registered in interiors + featureAt recognizes charcoal_kiln, pasture, prison, gang
  assert.ok(designFor('城镇陵园'))
  const cemPlan=interior({id:'te0_c',p:net.towns[0].p,doors:[net.towns[0].p],kind:'城镇陵园',name:'城镇陵园',town:0,level:1,region:0})
  assert.ok(cemPlan.items.length>=2&&indoorRoute(cemPlan,entrance,cemPlan.items[0].at).length>0)
  const facP=net.towns[0].p+6
  w.civ.facilities.push({id:9901,town:0,kind:'charcoal_kiln',p:facP,era:1,hp:100,active:true})
  const hitFac=featureAt(w,{x:X(facP),y:Y(facP)-10})
  assert.ok(hitFac&&hitFac.label.includes('烧炭窑')&&hitFac.detail.includes('木炭'))
  const pr=w.civ.towns[0].gov.prison
  const hitPr=featureAt(w,{x:X(pr.p),y:Y(pr.p)-12})
  assert.ok(hitPr&&/拘留|监牢|监狱|矫正/.test(hitPr.label))

  // 2. Dynamic branch roads connect suburb expansion & civ facilities + era 4 modern paving
  w.society.counts[0].stores=200
  assert.equal(dev.expandSuburb(net,w.society,0,2,undefined,w.tectonics),true)
  const ex=w.society.counts[0].city.extra[0]
  w.abyss.towns[0].techEra=2
  const ov2=buildRoadOverlay(w)
  assert.ok(ov2.detours.has(ex.p),'城郊扩建建筑应纳入道路网络')
  assert.ok(ov2.detours.size>w.society.counts[0].city.extra.length+2,'应自动生成连接支路而非只涂建筑脚下1格')
  assert.ok(ov2.pavedRoads.has(ex.p),'时代2+城镇支路应升级石板铺装')
  w.abyss.towns[0].techEra=4
  const ov4=buildRoadOverlay(w)
  assert.ok(ov4.modernRoads.has(ex.p),'时代4+城镇道路应升级现代柏油路')

  // 3. Faster ecological habitat recovery (not 14 days per 1 point)
  w.events=deps['./worldEvents'].eventBook(w.time)
  w.events.habitat[0]=40
  const startDay=w.time
  for(let d=1;d<=10;d++){
    w.time=startDay+d*dayLength
    w.stamp=w.time
    w.society.day++
    deps['./worldEvents'].progressEvents(w,w.time,false)
  }
  assert.ok(w.events.habitat[0]<=36,'10天内栖息地受损度应明显下降，不再14天才减1点')

  // 4. Festival daytime (Jan 1 12:00) ordinary townspeople attend square/market instead of 100% locked indoors
  const fw=createWorld(53451,new Date(2027,0,1,12,0).getTime(),mind)
  const outdoorFest=society.localTravelers(fw,1,false)
  assert.ok(outdoorFest.some(p=>p.task==='参加节日集会'),'节日白天应有部分普通镇民出门逛节')
})

test('七大跨系统联动闭环：板块阻路与火山灰气候、双轨库存互通、主动治污与下游传导、外交制裁、企鹅装备赏金与主动植树',()=>{
  const w=createWorld(53451,new Date(2027,5,15,10,0).getTime(),mind)
  const net=civ.civilization(w.seed)
  const tect=deps['./worldTectonics']
  const civSim=deps['./worldCivSim']

  // 1. Tectonic lava/lake blocks movement + volcanic ash slows open-air crops & cools simulated weather
  const testTile=w.home+2
  w.tectonics.mods.push([testTile,'lava',2,w.society.day,2])
  assert.equal(tect.tectonicBlocked(w,testTile),true)
  const baseDur=deps['./worldExchange'].farmDuration(w,0)
  w.tectonics.ashDays=10
  const ashDur=deps['./worldExchange'].farmDuration(w,0)
  assert.ok(ashDur>baseDur,'火山灰期间露天作物生长应明显变慢')
  const simClean=deps['./worldCalendar'].worldWeather(20900,1,14,53451,0,0)
  const simAsh=deps['./worldCalendar'].worldWeather(20900,1,14,53451,0,10)
  assert.ok(simAsh.temperature<=simClean.temperature-2,'火山灰应降低加速世界模拟气温')

  // 2. Dual-economy conserved bridge: macro tc.stock replenishes low civic r.stock
  const r0=w.society.civic.regions[0],tc0=w.civ.towns[0]
  const b0=deps['./worldBiosphere'].basinAt(w.society,net.towns[0].p)
  if(b0)b0.reserves[2]=0
  r0.stock.木材=2;tc0.stock.原木=80
  w.society.day++;w.society.civic.day=w.society.day
  civSim.stepCivDay(net,w.society,w.abyss,w)
  assert.ok(r0.stock.木材>2,'大文明原木盈余应自动补给旧账本木材')
  assert.ok(tc0.stock.原木<80,'双轨互通应守恒扣减大文明库存')

  // 3. Active pollution governance: high AQI throttles high-pollution power plants when power reserve suffices
  w.civ.facilities.push({id:9951,town:0,kind:'thermal_plant',p:net.towns[0].p+12,era:3,hp:100,active:true})
  tc0.stock.煤炭=100;tc0.stock.电力=400;tc0.env={air:82,water:70,soil:65,aqi:75}
  w.society.day++;w.society.civic.day=w.society.day
  civSim.stepCivDay(net,w.society,w.abyss,w)
  const therm=w.civ.facilities.find(f=>f.id===9951)
  assert.equal(therm.active,false,'高AQI且电力充裕时城镇应主动限停高污染火电')

  // 4. Diplomacy embargo: rivalry halts energyLink transfer
  const landLinkIdx=net.links.findIndex(l=>!l.sea)
  if(landLinkIdx>=0){
    const l=net.links[landLinkIdx]
    const k=l.a<l.b?l.a+'-'+l.b:l.b+'-'+l.a
    w.civ.relations??={}
    w.civ.relations[k]={trust:10,pact:'rivalry',tradeCount:0,lastDay:w.society.day}
    w.civ.energyLinks.push({id:9952,kind:'power',from:l.a,to:l.b,link:landLinkIdx,capacity:50,flow:0,hp:100,broken:false})
    w.civ.towns[l.a].stock.电力=300;w.civ.towns[l.b].stock.电力=0
    w.society.day++;w.society.civic.day=w.society.day
    civSim.stepCivDay(net,w.society,w.abyss,w)
    assert.equal(w.civ.energyLinks.find(e=>e.id===9952).flow,0,'敌对城邦之间应中断跨城输电')
  }

  // 5. Wanted blocks pet civ shop & decays daily
  w.civ.pet.wanted=40
  assert.deepEqual(civSim.petCivShopOptions(w,net),[],'高通缉度时城镇商行应拒绝出售武装/载具')
  w.society.day++;w.society.civic.day=w.society.day
  civSim.stepCivDay(net,w.society,w.abyss,w)
  assert.equal(w.civ.pet.wanted,39,'通缉度应随天数自然衰减')
})

test('十二大系统全面修复回归：存档校验与备份安全、迁徙不计死亡、牧场破死锁与单畜恢复、零储林不产木、电网成本、工时结薪、公署发赏、旁观不领赏、禁罚无辜、医院消耗与多校考勤、族群适应编号分离',()=>{
  const {api}=setup()
  const animals=deps['./worldAnimals']
  const civSim=deps['./worldCivSim']
  const ledger=deps['./worldLedger']
  const prod=deps['./worldProduction']
  const evPeople=deps['./worldEventPeople']
  const baseTime=new Date(2027,5,15,10,0).getTime()

  // 1a. High gearEra disaster relief keeps e.help <= 1 (valid save) while still granting gear bonus in rememberCrew
  {
    const w=createWorld(53451,baseTime,mind)
    w.civ.pet.gearEra=6
    const officeBefore=w.society.civic.cash[ledger.office(0)]
    const factoryBefore=w.society.civic.cash[ledger.firm(0,1)]
    const coinBefore=w.bag.coin
    const inc={
      id:++w.events.serial,kind:'fire',town:0,p:w.home+3,cause:0,
      start:w.time-60000,end:w.time+6*3600000,phase:1,due:w.time+3600000,
      strength:1,link:-1,crew:[],help:0,people:[],plot:-1,detail:''
    }
    w.events.active.push(inc)
    w.job={act:'explore',eventId:inc.id,response:'帮忙',route:[w.home],start:w.time,end:w.time+60000,thought:'去救火'}
    advance(w,w.time+60000,mind)
    assert.equal(inc.help,1,'高时代装备救灾后 e.help 必须保持 <= 1 以通过存档校验')
    assert.ok(api.parseWorld(JSON.stringify({...w,weather:undefined})),'高时代装备救灾后存档必须能正常读取')
    assert.ok(evPeople.rememberCrew(w,inc)>=3,'高时代装备救援加成应在 rememberCrew 中生效')
    // 5b. Bounty deducted from municipal office(0), never factory firm(0,1)
    assert.equal(w.society.civic.cash[ledger.firm(0,1)],factoryBefore,'城镇赏金不得扣除工厂资金')
    assert.ok(w.society.civic.cash[ledger.office(0)]<officeBefore,'城镇赏金应从公署账户支出')
    assert.ok(w.bag.coin>coinBefore,'桌宠应收到公署颁发的救灾赏金')
  }

  // 1b. saveWorld never deletes :previous backup when primary write fails
  {
    const w1=createWorld(42,baseTime,mind)
    const w2=createWorld(42,baseTime+60000,mind)
    const data=new Map()
    let failPrimary=false
    const flakyStorage={
      getItem:k=>data.get(k)??null,
      setItem:(k,v)=>{
        if(failPrimary&&!k.endsWith(':previous'))throw new Error('QuotaExceededError')
        data.set(k,v)
      },
      removeItem:k=>{data.delete(k)}
    }
    api.saveWorld('safe-pet',w1,flakyStorage)
    api.saveWorld('safe-pet',w2,flakyStorage)
    const prevKey=[...data.keys()].find(k=>k.endsWith(':previous'))
    assert.ok(prevKey&&data.get(prevKey),'二次保存应写入 :previous 备份')
    failPrimary=true
    assert.throws(()=>api.saveWorld('safe-pet',createWorld(42,baseTime+120000,mind),flakyStorage))
    assert.ok(api.parseWorld(data.get(prevKey)),'主档写入失败时不得删除 :previous 备用存档')
  }

  // 2. Migration must NEVER be counted as deaths in macro demographics
  {
    const w=createWorld(53451,baseTime,mind)
    const net=civ.civilization(w.seed)
    const deathsBefore=w.civ.towns[0].demo.deaths
    const peopleBefore=w.society.counts[0].people
    const census=w.society.counts.map(c=>({people:c.people,births:0,deaths:0}))
    const moved=population.resettleTownFrom(w.society,0,1,4)
    assert.ok(moved>0)
    assert.equal(w.society.counts[0].people,peopleBefore-moved)
    w.society.day++;w.society.civic.day=w.society.day
    civSim.stepCivDay(net,w.society,w.abyss,w,census)
    assert.equal(w.civ.towns[0].demo.deaths,deathsBefore,'人口迁出不得被误统计为死亡')
  }

  // 3a. Coop filled by 2 chickens + 2 ducks + 2 rabbits (cap=6) breaks deadlock: culls oldest & resumes breeding
  {
    const w=createWorld(42,baseTime+30*dayLength,mind)
    w.built.push('coop')
    assert.equal(animals.livestockCapacity(w),6)
    const bornOld=w.time-20*dayLength
    w.animals={
      next:7,tamed:[],huntedAt:0,huntedCount:0,lastBirth:0,
      livestock:[
        {id:1,kind:'chicken',name:'鸡一',born:bornOld-3*dayLength,fedAt:w.time,mood:80},
        {id:2,kind:'chicken',name:'鸡二',born:bornOld,fedAt:w.time,mood:80},
        {id:3,kind:'duck',name:'鸭一',born:bornOld,fedAt:w.time,mood:80},
        {id:4,kind:'duck',name:'鸭二',born:bornOld,fedAt:w.time,mood:80},
        {id:5,kind:'rabbit',name:'兔一',born:bornOld,fedAt:w.time,mood:80},
        {id:6,kind:'rabbit',name:'兔二',born:bornOld,fedAt:w.time,mood:80}
      ]
    }
    const res=animals.feedRanchAnimals(w)
    assert.ok(res.meat>0&&res.sold.length>0,'满栏 2鸡+2鸭+2兔 时应打破僵局正常出栏产肉')
    assert.ok((w.animals.harvested??0)>=1,'出栏记录应递增')
    assert.ok(w.animals.livestock.some(a=>a.id>=7),'出栏腾出栏位后应立即恢复繁殖幼崽')
  }

  // 3b. Pasture with 1 remaining livestock recovers on monthly cycle with real feed/water cost
  {
    const w=createWorld(53451,new Date(Date.UTC(2027,5,30,10,0)).getTime(),mind)
    const net=civ.civilization(w.seed)
    const pasture=w.civ.zones.find(z=>z.town===0&&z.kind==='pasture')??(w.civ.zones.push({id:9990,town:0,kind:'pasture',p:w.home+10,era:0,scale:1,hp:100,livestock:1}),w.civ.zones.at(-1))
    pasture.livestock=1
    w.civ.towns[0].stock.饲料=20;w.civ.towns[0].stock.水=20
    w.society.day=Math.floor(Date.UTC(2027,6,1)/dayLength)
    w.society.civic.day=w.society.day
    civSim.stepCivDay(net,w.society,w.abyss,w)
    assert.ok(pasture.livestock>=2,'养殖场剩余 1 只牲畜时应能消耗饲料与水补栏恢复繁殖')
  }

  // 4. Energy links cannot be built or repaired with zero materials/cash/staff; require real resources
  {
    const w=createWorld(53451,new Date(Date.UTC(2027,6,1,10,0)).getTime(),mind)
    const net=civ.civilization(w.seed)
    const linkIdx=net.links.findIndex(l=>!l.sea)
    const l=net.links[linkIdx]
    w.abyss.towns[l.a].techEra=3;w.abyss.towns[l.b].techEra=3
    w.civ.energyLinks=[]
    w.civ.facilities=[]
    for(const ti of [l.a,l.b]){
      w.civ.towns[ti].stock.钢材=0;w.civ.towns[ti].stock.铜材线缆=0;w.civ.towns[ti].stock.基础工具=0
      w.civ.towns[ti].stock.铁矿=0;w.civ.towns[ti].stock.铜矿=0
      w.society.civic.regions[ti].stock.钢材=0
    }
    w.society.day=Math.floor(Date.UTC(2027,6,1)/dayLength)
    w.society.civic.day=w.society.day
    civSim.stepCivDay(net,w.society,w.abyss,w)
    assert.equal(w.civ.energyLinks.some(e=>e.link===linkIdx&&e.kind==='power'),false,'无材料时不得凭空架设跨城电网')
    w.civ.energyLinks.push({id:9981,kind:'power',from:l.a,to:l.b,link:linkIdx,capacity:120,flow:0,hp:30,broken:true})
    for(const ti of [l.a,l.b]){
      w.civ.towns[ti].stock.钢材=0;w.civ.towns[ti].stock.铜材线缆=0;w.civ.towns[ti].stock.铁矿=0;w.civ.towns[ti].stock.铜矿=0
      w.society.civic.regions[ti].stock.钢材=0
    }
    civSim.stepCivDay(net,w.society,w.abyss,w)
    assert.equal(w.civ.energyLinks.find(e=>e.id===9981).hp,30,'无材料时破损电网不得凭空修复')
    // Even with materials, closed factories (no labor) cannot repair
    w.civ.towns[l.a].stock.钢材=10;w.civ.towns[l.a].stock.铜材线缆=10
    w.society.civic.regions[l.a].companies[1].closed=true
    w.society.civic.regions[l.b].companies[1].closed=true
    civSim.stepCivDay(net,w.society,w.abyss,w)
    assert.equal(w.civ.energyLinks.find(e=>e.id===9981).hp,30,'无施工人员/工厂停业时不得凭空修复电网')
    // Even with materials + staff, zero municipal funds cannot repair
    w.society.civic.regions[l.a].companies[1].closed=false
    w.society.civic.regions[l.a].companies[1].staff=2
    const savedCashA=w.society.civic.cash[ledger.office(l.a)]
    w.society.civic.cash[ledger.office(l.a)]=0
    w.society.civic.cash[ledger.firm(l.a,1)]+=savedCashA
    civSim.stepCivDay(net,w.society,w.abyss,w)
    assert.equal(w.civ.energyLinks.find(e=>e.id===9981).hp,30,'无公署工程资金时不得凭空修复电网')
    // Restore budget and verify repair succeeds and consumes real steel + municipal funds
    w.society.civic.cash[ledger.firm(l.a,1)]-=savedCashA
    w.society.civic.cash[ledger.office(l.a)]=savedCashA
    const offCashBefore=w.society.civic.cash[ledger.office(l.a)]
    const steelBefore=w.civ.towns[l.a].stock.钢材
    civSim.stepCivDay(net,w.society,w.abyss,w)
    assert.ok(w.civ.energyLinks.find(e=>e.id===9981).hp>30,'材料、人员与预算齐全时应正常修复电网')
    assert.ok(w.civ.towns[l.a].stock.钢材<steelBefore,'电网维修必须实际消耗钢材')
    assert.ok(w.society.civic.cash[ledger.office(l.a)]<offCashBefore,'电网维修必须实际支付工程资金')
  }

  // 5a. Company closure / job transfer settles accrued paidHours instead of deleting unpaid wages
  {
    const w=createWorld(42,baseTime,mind)
    const net=civ.civilization(w.seed)
    const b=w.society.civic,r0=b.regions[0]
    const workerEntry=Object.entries(b.workers).find(([k,v])=>v[0]===1&&v[7]>0&&w.society.registry.rows.some(row=>row[0]===+k&&row[3]===0&&row[5]>=0))
    assert.ok(workerEntry)
    const key=Number(workerEntry[0])
    b.paidHours??={}
    b.paidHours[key]=24
    const cashBefore=b.cash[ledger.person(key)]
    r0.companies[1].closed=true
    prod.workforce(net,w.society,0,false)
    assert.equal(b.paidHours[key],undefined,'停业结薪后应清零已结算工时')
    assert.ok(b.cash[ledger.person(key)]>cashBefore||b.cases.some(c=>c.law===4&&c.claimant===ledger.person(key)),'企业停业时必须结清累计工时工资或立案追薪，不得抹消工时')
  }

  // 6a. Pet merely standing near a battle earns ZERO bounty and deals ZERO damage
  {
    const w=createWorld(53451,baseTime,mind)
    const net=civ.civilization(w.seed)
    w.civ.pet.gearEra=3
    w.civ.pet.bounties=0
    const battlePos=w.home+2
    w.job={act:'rest',route:[w.home],start:w.time,end:w.time+3600000,thought:'休息'}
    w.civ.battles.push({
      id:9971,kind:'gang_raid',p:battlePos,town:0,era:3,damageType:'ballistic',
      attackerName:'扫黑军',defenderName:'匪帮',attackerKind:'army',defenderKind:'gang_base',
      attHp:80,attMax:80,defHp:1,defMax:40,rounds:0,startedAt:w.time-300000,lastAt:w.time-300000,status:'active'
    })
    const coinBefore=w.bag.coin
    civSim.stepCivRealtime(w,net,300000,w.time+300000,false)
    assert.equal(w.civ.pet.bounties,0,'桌宠在战斗附近旁观休息不得领取战斗赏金')
    assert.equal(w.bag.coin,coinBefore,'旁观战斗不得增加贝币')
  }

  // 6b. Macro crime enforcement NEVER deducts coins from random innocent residents
  {
    const w=createWorld(53451,baseTime,mind)
    const net=civ.civilization(w.seed)
    w.civ.towns[0].gov.crimeRate=98
    w.civ.gangs=[]
    const beforeEntries=w.society.civic.entries.filter(e=>e[4]==='罚金').length
    for(let d=0;d<30;d++){
      w.society.day++;w.society.civic.day=w.society.day
      civSim.stepCivDay(net,w.society,w.abyss,w)
    }
    const afterEntries=w.society.civic.entries.filter(e=>e[4]==='罚金').length
    assert.equal(afterEntries,beforeEntries,'不得随机挑选无辜普通居民代缴其他案件罚金')
  }

  // 7a & 7b. Hospital consumes real medicine when treating sick patients + multi-school attendance recognizes all teachers
  {
    const w=createWorld(53451,new Date(2027,5,16,10,0).getTime(),mind)
    const net=civ.civilization(w.seed)
    const r0=w.society.civic.regions[0]
    r0.stock.药材=12
    const sickTarget=w.society.registry.rows.find(row=>row[3]===0&&row[5]>=0)
    assert.ok(sickTarget)
    sickTarget[5]=w.society.day+5
    // Ensure a healthy medical staff exists in town 0
    const medRow=w.society.registry.rows.findIndex((row,slot)=>row[3]===0&&row[5]>=0&&row[0]!==sickTarget[0]&&['医生','草药师'].includes(population.profile(w.society,slot).role))
    if(medRow>=0){
      const medBefore=r0.stock.药材
      population.vitalDay(net,w.society)
      assert.ok(r0.stock.药材<medBefore,'医院/诊所救治伤病居民必须实际消耗药材库存')
    }
    const plan=net.layout.districts[1],c1=w.society.counts[1]
    const school1=town.facility(plan,c1,'学校')
    assert.ok(school1!==undefined)
    const school2=plan.square+5
    c1.city.extra=[...(c1.city.extra??[]),{p:school2,kind:'学校',level:1}]
    const schools=town.facilities(plan,c1,'学校')
    assert.ok(schools.length>=2&&schools.includes(school1)&&schools.includes(school2),'facilities() 应识别城镇全部运营中的学校')
  }

  // 8. Tectonic lava halts land transit consistently & withdrawing transit refunds cargo + escrow
  {
    const w=createWorld(53451,baseTime,mind)
    const net=civ.civilization(w.seed)
    const b=w.society.civic
    const linkIdx=net.links.findIndex(l=>!l.sea&&l.route.length>6)
    const l=net.links[linkIdx]
    const midTile=l.route[Math.floor(l.route.length/2)]
    w.tectonics.mods.push([midTile,'lava',2,w.society.day,2])
    const line={
      id:++b.serial,link:linkIdx,from:l.a,to:l.b,mode:0,depart:w.time-3600000,duration:4*3600000,
      elapsed:3600000,delay:0,held:false,seats:8,capacity:12,metres:20000,
      cargo:{粮食:5},mail:[],riders:[],letters:0
    }
    b.lines.push(line)
    deps['./worldTransit'].transportHour(w,net)
    assert.equal(line.held,true,'板块熔岩覆盖主干道时班车必须一致判定受阻停驶')
    // Withdraw line back to origin and verify cargo returns to depot (never lost)
    line.withdrawing=true;line.elapsed=0
    const depotBefore=b.regions[l.a].depot.粮食??0
    const stockBefore=w.society.counts[l.a].stores
    deps['./worldTransit'].transportHour(w,net)
    assert.ok((b.regions[l.a].depot.粮食??0)+w.society.counts[l.a].stores>=depotBefore+stockBefore+5,'折返班车未交付货物必须退回始发地库房，不得凭空消失')
  }

  // 9. Zero forest reserve yields 0 wood even when habitat damage >= 30
  {
    const w=createWorld(53451,baseTime,mind)
    const basin=deps['./worldBiosphere'].basinAt(w.society,map.sites.wood)
    assert.ok(basin)
    basin.reserves[2]=0
    w.events.habitat[0]=50
    const woodBefore=w.bag.wood
    w.job={act:'wood',route:[map.sites.wood],start:w.time,end:w.time+60000,thought:'查看林地'}
    advance(w,w.time+60000,mind)
    assert.equal(w.bag.wood,woodBefore,'森林储量为零时不得凭空获得木材')
    assert.ok(w.events.habitat[0]<50,'森林储量为零时仍应执行补种树苗恢复栖息地')
  }

  // 11. civ.groupAdapt keys by actual monster group.id (never site.id) during nest_purge
  {
    const w=createWorld(53451,baseTime,mind)
    const net=civ.civilization(w.seed)
    const site=w.abyss.sites[0]
    const grp={
      id:8888,clade:'swarm',name:'测试虫群',siteId:site.id,pop:30,biomass:300,
      hunger:10,age:5,dormantUntil:0,intel:20,aggression:80,social:60,tier:2,
      weaponAdapt:0,diseaseAdapt:0,envAdapt:20,traits:[],faction:8888,diplomacy:0,kills:0,losses:0
    }
    w.abyss.groups.push(grp)
    w.civ.groupAdapt={}
    w.civ.battles.push({
      id:9972,kind:'nest_purge',p:site.p,town:0,era:3,damageType:'ballistic',
      attackerName:'清剿军',defenderName:site.name,attackerKind:'army',defenderKind:'monster_nest',
      attHp:80,attMax:80,defHp:80,defMax:80,rounds:0,startedAt:w.time-300000,lastAt:w.time-300000,
      targetId:site.id,status:'active'
    })
    civSim.stepCivRealtime(w,net,300000,w.time+300000,false)
    assert.equal(w.civ.groupAdapt[String(site.id)],undefined,'清巢战斗不得把巢穴 site.id 写入 groupAdapt')
    assert.ok((w.civ.groupAdapt['8888']?.ballistic??0)>0,'清巢战斗应按真实怪物族群 group.id 累计战斗适应度')
  }

  // 12. Long-run stability: abyss history/site/group caps, stale groupAdapt pruning, and offline attendance parity
  {
    const w=createWorld(53451,baseTime,mind)
    const net=civ.civilization(w.seed)
    // Simulate offline catchup where attendance exists from midnight (hour=0, work={})
    w.society.civic.attendance={day:w.society.day,hour:0,sky:0,roads:[],trails:[],rest:[],returning:{},work:{},lessons:{}}
    const crew=prod.workforce(net,w.society,0,false)
    assert.ok(crew.onDuty.size>0&&crew.labor.some(n=>n>0),'离线多日补算（attendance.hour===0）时不得将全城在岗工人判定为全员旷工')
    // Stale groupAdapt entry pruned on 1st of month
    w.civ.groupAdapt['999999']={melee:12,ballistic:8,explosive:0,energy:0}
    w.society.day=Math.floor(Date.UTC(2027,6,1)/dayLength)
    w.society.civic.day=w.society.day
    civSim.stepCivDay(net,w.society,w.abyss,w)
    assert.equal(w.civ.groupAdapt['999999'],undefined,'月结应清理已灭绝怪物族群的失效 groupAdapt 条目')
    // Abyss history cap & monster carrying capacity over 200 days
    for(let k=0;k<260;k++)w.abyss.history.push({day:w.abyss.day,text:'minor '+k,major:false})
    w.abyss.history.push({day:w.abyss.day,text:'major milestone',major:true})
    deps['./worldAbyss'].ensureAbyss(w)
    assert.ok(w.abyss.history.length<=200,'abyss.history 必须受限于 200 条以内以防长期存档膨胀')
    assert.ok(w.abyss.history.some(h=>h.text==='major milestone'),'裁剪 abyss.history 时应优先保留 major 历史里程碑')
    // Expired food batch with stock mismatch must never corrupt save validation
    const r0=w.society.civic.regions[0]
    r0.stock.鱼=0
    r0.batches=[['鱼',5,5,0]]
    prod.preserve(w.society,0,false)
    assert.equal(r0.batches.some(b=>b[0]==='鱼'&&b[2]>=6),false,'preserve() 必须清理过期变质批次，防止库存偏差导致存档损坏')
    assert.ok(deps['./worldCivicSave'].validCivic(w,net),'清理过期批次后存档校验必须通过')
  }
})
test('空间回归：扩建、附属设施和自由建筑避开对角交叠，修复旧档不丢楼层及耐久',()=>{
  const dev=deps['./worldDevelopment'],exp=deps['./worldExpansion']
  assert.ok(town.plotsConflict(87277,86255))
  for(const seed of [42,23,53451]){
    const w=createWorld(seed,now,mind),s=w.society,net=civ.civilization(seed)
    const c=s.counts[0]
    for(let n=0;n<28;n++){
      c.stores=200;s.day++
      dev.expandSuburb(net,s,0,1,undefined,w.tectonics,w)
    }
    assert.ok(c.city.extra.length>=14)
    const used=new Set()
    const anchors=[...w.civ.facilities,...w.civ.zones,...w.civ.towns.map(t=>t.gov.prison),...c.city.extra]
    for(const {p} of anchors){
      assert.ok(p>=0)
      for(const d of [0,...town.offsets]){
        assert.ok(!used.has(p+d),'冲突地块 '+(p+d)+' 种子 '+seed)
        used.add(p+d)
      }
    }
    assert.equal(exp.canPlaceBuilding(w,c.city.extra[0].p,net),false)
  }
  const w=createWorld(42,now,mind),net=civ.civilization(42),city=w.society.counts[0].city
  city.extra=[{p:87277,kind:'巡防所',level:1},{p:86255,kind:'粮仓',level:3,hp:47}]
  const {api}=setup(),loaded=api.parseWorld(JSON.stringify(w))
  assert.ok(loaded)
  const lots=loaded.society.counts[0].city.extra
  assert.equal(lots.length,2)
  assert.equal(town.plotsConflict(lots[0].p,lots[1].p),false)
  assert.deepEqual([lots[1].kind,lots[1].level,lots[1].hp],['粮仓',3,47])
  assert.equal(dev.repairOverlappingSuburbs(net,loaded.society,loaded),0)
})
test('工业回归：足额扣电和钢材才可双批制造零件，断电停工',()=>{
  const w=createWorld(42,now,mind),s=w.society,net=civ.civilization(42),r=s.civic.regions[0]
  const city=s.counts[0].city
  city.kinds={0:'机械厂'}
  r.companies[1].staff=3;r.companies[1].closed=false
  function run(era,power,steel,on=true){
    r.upkeep.power=on;r.work=0;r.order=2;r.wear=0;r.orders=0
    Object.assign(r.stock,{钢材:steel,电力:power,零件:0})
    deps['./worldProduction'].factory(net,s,0,8,era)
    return [r.stock.钢材,r.stock.电力,r.stock.零件,r.wear,r.orders]
  }
  assert.deepEqual(run(2,3,2),[1,2,3,1,1])
  assert.deepEqual(run(3,3,2),[0,0,6,2,2])
  assert.deepEqual(run(3,2,2),[1,1,3,1,1])
  assert.deepEqual(run(3,3,1),[0,2,3,1,1])
  assert.deepEqual(run(3,3,2,false),[2,3,0,0,0])
})
test('全时代回归1：职能守恒升级树、建筑能力映射、逐级翻新成本与损毁科研站修复',()=>{
  const civData=deps['./worldCivData'],dev=deps['./worldDevelopment']
  // 医院/科研/治安/仓储职能独立，不跨职能变异
  assert.equal(civData.eraTargetKind('医院',6),'医疗舱中心')
  assert.equal(civData.eraTargetKind('医疗舱中心',6),'行星医疗中枢')
  assert.equal(civData.eraTargetKind('科研站',6),'科研中心')
  assert.equal(civData.eraTargetKind('科研中心',6),'量子实验室')
  assert.equal(civData.eraTargetKind('木栅哨岗',6),'巡防所')
  assert.equal(civData.eraTargetKind('巡防所',6),'警察局')
  assert.equal(civData.eraTargetKind('粮仓',6),'货栈')
  assert.equal(civData.eraTargetKind('货栈',6),'冷链物流')
  // 禁止一次跨多时代跳级翻新，且成本随时代递增
  assert.equal(civData.eraTargetKind('茅草屋',6),'民居')
  assert.equal(civData.eraTargetKind('民居',6),'砖木民居')
  assert.equal(civData.eraTargetKind('砖木民居',6),'砖瓦联排楼')
  assert.ok(civData.renovationCostForEra(6).cash>civData.renovationCostForEra(3).cash)
  assert.ok(civData.renovationCostForEra(3).cash>civData.renovationCostForEra(1).cash)
  // 能力映射统一识别高阶建筑
  assert.equal(town.kindMatches('科研中心','科研站'),true)
  assert.equal(town.kindMatches('量子实验室','科研站'),true)
  assert.equal(town.kindMatches('发电站','电力站'),true)
  assert.equal(town.kindMatches('聚变电站','电力站'),true)
  assert.equal(town.kindMatches('私塾','学校'),true)
  assert.equal(town.kindMatches('书院','学校'),true)
  // 城郊科研站损毁(hp=0)时应可原位修复而非永久锁死
  const w=createWorld(42,now,mind),net=civ.civilization(42),s=w.society
  const c0=s.counts[0],r0=s.civic.regions[0]
  c0.stores=80
  r0.companies[1].closed=false;r0.companies[1].staff=3
  Object.assign(r0.stock,{木材:20,工具:10,钢材:10})
  s.civic.cash[deps['./worldLedger'].office(0)]=120
  c0.city.extra=[{p:net.towns[0].p+12,kind:'科研站',level:1,hp:0}]
  assert.equal(dev.expandSuburb(net,s,0,4,'科研站',w.tectonics,w),true)
  assert.equal(c0.city.extra[0].hp,undefined)
})
test('全时代回归2：零白嫖设施队列、储能电站真实充放电与停电连锁后果',()=>{
  const civData=deps['./worldCivData'],civSim=deps['./worldCivSim'],prod=deps['./worldProduction']
  // 水车、风车不产电；储能电站纯储能不凭空发电
  assert.equal(civData.energySpecMap.get('waterwheel').outputs.电力??0,0)
  assert.equal(civData.energySpecMap.get('windmill').outputs.电力??0,0)
  const batSpec=civData.energySpecMap.get('battery_station')
  assert.deepEqual(batSpec.outputs,{})
  assert.equal(batSpec.storageCap,180)
  const w=createWorld(42,now,mind),net=civ.civilization(42),s=w.society
  const tc=w.civ.towns[0],r0=s.civic.regions[0]
  w.abyss.towns[0].techEra=4
  // 仅保留一座储能电站且无任何发电源：充放净产出必须为 0
  w.civ.facilities=w.civ.facilities.filter(f=>f.town!==0)
  w.civ.facilities.push({id:w.civ.nextId++,town:0,kind:'battery_station',p:net.towns[0].p+15,era:4,hp:100,active:true})
  tc.stock.电力=0;tc.grid={storage:0,storageCap:180,hospitalPowered:true,priorityCut:0,lossPct:5}
  const approvalBefore=tc.gov.approval,crimeBefore=tc.gov.crimeRate
  w.society.day++
  civSim.stepCivDay(net,s,w.abyss,w)
  assert.equal(tc.powerGen,0)
  assert.ok(tc.powerDeficit>0)
  assert.ok(tc.gov.approval<approvalBefore,'严重缺电应降低居民满意度')
  assert.ok(tc.gov.crimeRate>crimeBefore,'严重缺电应推高治安风险')
  // 停电时排水站失效，污水加速累积
  r0.upkeep.power=false
  const sewageBefore=r0.upkeep.sewage
  prod.produceDay(net,s,0,false,calendar(w),0,0,0)
  assert.ok(r0.upkeep.sewage>sewageBefore,'停电时排水停摆应导致污水累积')
  // 储能充电与放电：先给盈余电力充入电池，再断发电验证电池真实放电补足缺口
  tc.stock.电力=tc.powerDemand+80
  w.society.day++
  civSim.stepCivDay(net,s,w.abyss,w)
  assert.ok((tc.grid?.storage??0)>0,'电网盈余应充入储能电站')
  const stored=tc.grid.storage
  // 宏观盈余电力通过统一并网桥安全输送至 r.stock.电力
  assert.ok((r0.stock.电力??0)>0,'宏观富余电力应并入经典电网库存供电气化设施使用')
  tc.stock.电力=0
  w.society.day++
  civSim.stepCivDay(net,s,w.abyss,w)
  assert.ok(tc.grid.storage<stored,'缺电时储能电站应实际放电')
  // 设施建设必须扣款进入施工队列，经真实工期后竣工
  tc.stock.砖瓦水泥=40;tc.stock.钢材=40;tc.stock.煤炭=40
  tc.powerGen=0;tc.powerDeficit=30;tc.queue=[]
  const o0=deps['./worldLedger'].office(0),addCash=200-(s.civic.cash[o0]??0)
  s.civic.cash[o0]=200;s.civic.supply+=addCash
  const steelBefore=tc.stock.钢材
  while(w.society.day%7!==0)w.society.day++
  civSim.stepCivDay(net,s,w.abyss,w)
  assert.ok((tc.queue?.length??0)>=1,'缺电立项电厂应进入施工队列而非凭空瞬间建成')
  assert.ok(tc.stock.钢材<steelBefore,'立项电厂必须真实扣除钢材')
})
test('全时代回归3：实体铁路牵引与货运、机械化农业减员、三批自动化产线与科技倒退维护',()=>{
  const transit=deps['./worldTransit'],prod=deps['./worldProduction'],civSim=deps['./worldCivSim']
  const w=createWorld(42,now,mind),net=civ.civilization(42),s=w.society
  const landLink=net.links.findIndex(l=>!l.sea)
  assert.ok(landLink>=0)
  const link=net.links[landLink]
  // 蒸汽铁路识别为铁路模式并消耗燃料，电气化铁路消耗电力
  w.civ.railways=[{link:landLink,gauge:'steam',hp:100,builtPct:100,freightTotal:0}]
  assert.equal(transit.lineMode(net,s,landLink,w.civ),2)
  assert.equal(transit.railGaugeOf(w,landLink),'steam')
  w.civ.railways[0].gauge='electric'
  assert.equal(transit.railGaugeOf(w,landLink),'electric')
  // 农业机械化率提高应真实降低农业岗位占比，释放劳动力进入二三产业
  const r0=s.civic.regions[0],c0=s.counts[0]
  c0.people=80;s.registry.rows.filter(r=>r[3]===0).forEach(r=>{r[1]=s.day-9000;r[5]=0})
  const wLow=structuredClone(w),wHigh=structuredClone(w)
  prod.produceDay(net,wLow.society,0,false,calendar(w),3,0,0)
  prod.produceDay(net,wHigh.society,0,false,calendar(w),3,1,0)
  assert.ok(wHigh.society.civic.regions[0].companies[0].staff<=wLow.society.civic.regions[0].companies[0].staff,'高农机普及率应降低农业岗位需求')
  // Era 4+ 自动化率 >= 0.35 可执行 3 批流水线制造 (order 2 = 零件)
  r0.companies[1].staff=3;r0.companies[1].closed=false;r0.upkeep.power=true
  s.counts[0].city.kinds={0:'自动化工厂'}
  r0.work=0;r0.order=2;r0.wear=0;r0.orders=0
  Object.assign(r0.stock,{钢材:5,电力:6,零件:0})
  prod.factory(net,s,0,10,4,0.5)
  assert.equal(r0.orders,3,'信息时代自动化工厂应支持三批流水线生产')
  assert.equal(r0.stock.零件,9)
  // 科技倒退后高时代设施缺少备件会停运封存并损耗耐久
  const wReg=createWorld(42,now,mind)
  wReg.abyss.towns[0].techEra=2
  const hiFac={id:wReg.civ.nextId++,town:0,kind:'fusion_plant',p:net.towns[0].p+18,era:5,hp:100,active:true}
  wReg.civ.facilities.push(hiFac)
  wReg.civ.towns[0].stock.特种合金=0;wReg.civ.towns[0].stock.电子芯片=0
  wReg.society.day=Math.floor(Date.UTC(2027,6,1)/dayLength)
  wReg.society.civic.day=wReg.society.day
  civSim.stepCivDay(net,wReg.society,wReg.abyss,wReg)
  assert.equal(hiFac.active,false,'科技倒退且无备件时高时代聚变电站必须停运封存')
  assert.ok(hiFac.hp<100,'科技倒退缺少备件维护时高时代设施耐久应下降')
})
test('全时代回归4：污染持久性与流域水污扩散、离线勘测与十二维文明谱及三端存档校验',()=>{
  const tech=deps['./worldTechnology'],civSim=deps['./worldCivSim'],civSave=deps['./worldCivSave'],dev=deps['./worldDevelopment']
  const {api}=setup()
  const w=createWorld(42,now,mind),net=civ.civilization(42),s=w.society
  // 1. 十二维文明发展谱与时代就绪门槛（阻止零建筑跳级）
  const tc0=w.civ.towns[0],td0=w.abyss.towns[0]
  td0.techEra=2
  const rCheck=tech.eraReadiness(net,s,td0,w.civ)
  assert.equal(rCheck.ok,false,'初始无配套工业建筑与动力设施时 eraReadiness 必须阻断时代跳级')
  // 2. 离线/逐日模拟可自行推进勘测（不再因桌宠不在场永久 surveys=0）
  s.civic.regions[0].tech=4
  const ind0=deps['./worldTrades'].industry(s.civic.regions[0])
  ind0.surveys=0
  ind0.lastField=0
  delete s.civic.attendance
  s.counts[0].stores=120
  s.civic.regions[0].stock.水=40
  s.civic.regions[0].stock.粮食=120
  const o0=deps['./worldLedger'].office(0),addCash=200-(s.civic.cash[o0]??0)
  s.civic.cash[o0]=200;s.civic.supply+=addCash
  const leadId=s.registry.rows.find(r=>r[3]===0)[0]
  ind0.faculty={members:[leadId],education:40,papers:0}
  s.counts[0].city.extra=[{p:net.towns[0].p+14,kind:'科研站',level:1}]
  const wth=calendar(w)
  for(let d=0;d<35;d++){
    s.day++;s.civic.day=s.day
    s.counts[0].stores=Math.max(s.counts[0].stores,80)
    dev.civilDay(net,s,w.events,wth,w)
  }
  assert.ok(ind0.surveys>=1,'逐日/离线模拟在无桌宠在场时也应能由专业勘探队推进 surveys')
  // 3. 污染持久性：高土壤污染停产 1 天后不应单日蒸发 10%
  tc0.env={air:80,water:80,soil:80,aqi:80}
  w.civ.facilities=w.civ.facilities.filter(f=>f.town!==0)
  s.day++
  civSim.stepCivDay(net,s,w.abyss,w)
  assert.ok(tc0.env.soil>=72,'土壤污染应具备现实持久性，不得单日骤降')
  assert.ok(tc0.domains&&typeof tc0.domains.civEra==='number'&&tc0.domains.science>=0&&tc0.domains.living<=100)
  // 4. 存档校验：带新字段与旧存档缺省字段均合法，非法字段必须被拒绝
  w.society.civic.day=w.society.day;w.stamp=w.time
  w.civ.railways=[{link:0,gauge:'steam',hp:100,builtPct:100,freightTotal:12}]
  tc0.queue=[{id:999,category:'facility',kind:'thermal_plant',p:net.towns[0].p+10,era:3,progress:3,totalWork:12}]
  assert.equal(civSave.validCiv(w),true)
  assert.ok(api.parseWorld(JSON.stringify(w)),'含新十二维/资产/队列/电网/铁路字段的完整存档应通过 parseWorld')
  // 旧存档兼容（删除全部新增可选字段）
  const legacy=structuredClone(w)
  delete legacy.civ.railways
  for(const t of legacy.civ.towns){delete t.domains;delete t.assets;delete t.queue;delete t.grid}
  assert.equal(civSave.validCiv(legacy),true,'旧版本存档缺少新增可选字段时必须保持 100% 兼容')
  // 非法字段拒绝
  const badDomain=structuredClone(w);badDomain.civ.towns[0].domains.civEra=7
  assert.equal(civSave.validCiv(badDomain),false)
  const badAsset=structuredClone(w);badAsset.civ.towns[0].assets.tractors=-1
  assert.equal(civSave.validCiv(badAsset),false)
  const badRail=structuredClone(w);badRail.civ.railways[0].gauge='warp'
  assert.equal(civSave.validCiv(badRail),false)
  const badQueue=structuredClone(w);badQueue.civ.towns[0].queue[0].category='magic'
  assert.equal(civSave.validCiv(badQueue),false)
})
test('全时代回归5：六阶段铁路发车与专职司机、装备待修与配额、两大时代解死锁、煤枯竭应急转型与三端资产运维校验',()=>{
  const transit=deps['./worldTransit'],tech=deps['./worldTechnology'],civSim=deps['./worldCivSim'],civSave=deps['./worldCivSave']
  const {api}=setup()
  const w=createWorld(42,now,mind),net=civ.civilization(42),s=w.society
  const landLink=net.links.findIndex(l=>!l.sea)
  assert.ok(landLink>=0)
  // 1. 移除公路+车站旁路：未建成实体铁路或铁轨损毁(hp<=20)不得识别为铁路模式
  s.civic.roads.push(landLink)
  for(const end of [net.links[landLink].a,net.links[landLink].b]){
    s.counts[end].city.extra=[...(s.counts[end].city.extra??[]),{p:net.towns[end].p+16,kind:'车站',level:1}]
  }
  w.civ.railways=[]
  assert.equal(transit.lineMode(net,s,landLink,w.civ),0,'仅有公路和车站但无实体铁轨时必须归为公路而非火车')
  w.civ.railways=[{link:landLink,gauge:'steam',hp:15,builtPct:100,freightTotal:0}]
  assert.equal(transit.lineMode(net,s,landLink,w.civ),0,'损毁铁轨(hp<=20)必须停运退回公路')
  w.civ.railways[0].hp=80
  assert.equal(transit.lineMode(net,s,landLink,w.civ),2,'完好实体铁轨(hp>20)才允许按铁路模式调度')
  // 2. 专职司机配额与装备待修：无司机时 activeLocomotives 必须为 0，有待修机车时不计入可用
  const tc0=w.civ.towns[0],r0=s.civic.regions[0]
  w.abyss.towns[0].techEra=3
  tc0.assets={tractors:4,locomotives:3,trucks:3,machines:4,robots:0,spacecraft:0,orbitalCollectors:0}
  tc0.assetOps={brokenTractors:1,brokenLocomotives:1,brokenTrucks:0,brokenMachines:0,brokenRobots:0,brokenSpacecraft:0,
    activeTractors:0,activeLocomotives:0,activeTrucks:0,activeMachines:0,activeRobots:0,activeSpacecraft:0,drivers:0,agroCrew:0,techCrew:0}
  r0.companies[5].staff=0;r0.companies[2].staff=5 // 杂货铺有人但运输公司 0 司机
  s.day++;s.civic.day=s.day
  civSim.stepCivDay(net,s,w.abyss,w)
  assert.equal(tc0.assetOps.drivers,0,'运输公司 0 人时司机数必须为 0，不得借用杂货铺店员')
  assert.equal(tc0.assetOps.activeLocomotives,0,'无专职司机时机车必须闲置在车库不得投入运行')
  r0.companies[5].staff=2;r0.companies[5].closed=false
  s.day++;s.civic.day=s.day
  civSim.stepCivDay(net,s,w.abyss,w)
  assert.equal(tc0.assetOps.drivers,2)
  assert.ok(tc0.assetOps.activeLocomotives<=2&&tc0.assetOps.activeLocomotives>=1,'有 2 名司机且 1 台待修时在用机车受完好台数与司机数双约束')
  // 3. 时代死锁已解除：非矿城 Era 2 有烧炭窑/水车+木炭可进入 Era 3；Era 4 全部可升级建筑完成后不受非梯队公建分母卡死
  const wDead=createWorld(42,now,mind)
  wDead.abyss.towns[1].techEra=2
  wDead.civ.facilities=wDead.civ.facilities.filter(f=>f.town!==1)
  wDead.civ.facilities.push({id:9901,town:1,kind:'charcoal_kiln',p:net.towns[1].p+12,era:1,hp:100,active:true})
  wDead.civ.towns[1].stock.木炭=20
  const plan1=net.layout.districts[1],city1=wDead.society.counts[1].city
  city1.kinds={}
  for(let k=0;k<city1.levels.length;k++){
    const kind=plan1.parcels[k]?.kind
    if(kind==='民居')city1.kinds[String(k)]='砖瓦联排楼'
    else if(kind==='粮仓')city1.kinds[String(k)]='货栈'
    else if(kind==='诊所')city1.kinds[String(k)]='诊所'
  }
  assert.equal(tech.eraReadiness(net,wDead.society,wDead.abyss.towns[1],wDead.civ).ok,true,'非矿城具备 Era 1 能源设施与木炭储量应可通过 Era 2→3 就绪校验')
  // 4. assetOps 三端存档校验（含合法通过、旧档缺省兼容与非法负值拒绝）
  w.society.civic.day=w.society.day;w.stamp=w.time
  assert.equal(civSave.validCiv(w),true)
  assert.ok(api.parseWorld(JSON.stringify(w)),'含 assetOps 的完整存档应通过 parseWorld')
  const badOps=structuredClone(w);badOps.civ.towns[0].assetOps.drivers=-1
  assert.equal(civSave.validCiv(badOps),false)
})
test('全时代回归6：Codex专项审查9大核心缺陷（真实大宗装卸/断轨停车/铁路防重不降级/电网储能/医院优先供电/非法targetId/零电治污/农机空转/施工人力与翻新扣款）',()=>{
  const transit=deps['./worldTransit'],civSim=deps['./worldCivSim'],civSave=deps['./worldCivSave'],ledger=deps['./worldLedger'],tech=deps['./worldTechnology']
  const {api}=setup()
  const net=civ.civilization(42)
  const landLink=net.links.findIndex(l=>!l.sea)
  const {a:tA,b:tB}=net.links[landLink]

  // 1 & 2. 真实大宗装卸 + 断轨即时停车：空车不得事后从始发城扣货，装车必须发车即扣、到达卸货、中断原路退回；断轨 hp<=20 立即停车
  {
    const w=createWorld(42,new Date(2027,5,10,7,0).getTime(),mind),s=w.society
    for(const ti of [tA,tB]){
      w.abyss.towns[ti].techEra=3
      s.counts[ti].city.extra=[...(s.counts[ti].city.extra??[]),{p:net.towns[ti].p+16,kind:'车站',level:1}]
      s.civic.regions[ti].companies[5].closed=false
      s.civic.regions[ti].companies[5].staff=4
      s.civic.regions[ti].stock.燃料=30;s.civic.regions[ti].stock.水=30
      w.civ.towns[ti].assets={tractors:0,locomotives:3,trucks:0,machines:0,robots:0,spacecraft:0,orbitalCollectors:0}
      w.civ.towns[ti].assetOps={brokenTractors:0,brokenLocomotives:0,brokenTrucks:0,brokenMachines:0,brokenRobots:0,brokenSpacecraft:0,
        activeTractors:0,activeLocomotives:3,activeTrucks:0,activeMachines:0,activeRobots:0,activeSpacecraft:0,drivers:4,agroCrew:0,techCrew:0}
    }
    w.civ.railways=[{link:landLink,gauge:'steam',hp:100,builtPct:100,freightTotal:0}]
    // 1a) 空车（无 line.bulk）到达终点，始发城煤炭=100、终点=0，事后不得偷扣也不得凭空卸货
    w.civ.towns[tA].stock.煤炭=100;w.civ.towns[tB].stock.煤炭=0
    const emptyTrain={id:88801,link:landLink,from:tA,to:tB,mode:2,depart:w.time-3600000,duration:3600000,elapsed:0,delay:0,held:false,seats:30,capacity:40,riders:[],cargo:{},mail:[],letters:0}
    s.civic.lines=[emptyTrain]
    w.time+=3600000;w.stamp=w.time
    transit.transportHour(w,net)
    assert.equal(w.civ.towns[tA].stock.煤炭,100,'空车到达不得事后从始发城偷扣煤炭')
    assert.equal(w.civ.towns[tB].stock.煤炭,0,'空车到达不得凭空卸出大宗货运')
    assert.equal(w.civ.railways[0].freightTotal,0,'空车到达不得虚增铁路货运量')
    // 1b) 真实满载发车：发车即扣始发城 stock，携带 line.bulk 并在到达时准确卸入终点（6:00 调度 7:00 班次）
    w.time=new Date(2027,5,10,6,0).getTime();w.stamp=w.time
    w.civ.towns[tA].stock.煤炭=100;w.civ.towns[tB].stock.煤炭=0
    s.civic.lines=[]
    transit.transportHour(w,net)
    const train=s.civic.lines.find(l=>l.link===landLink&&l.from===tA&&l.mode===2&&l.bulk&&Object.keys(l.bulk).length>0)
    assert.ok(train,'存在显著大宗差价/缺口时火车发车应真实装载 line.bulk')
    const loadedCoal=train.bulk.煤炭??0
    assert.ok(loadedCoal>0,'始发城富余煤炭应装入 train.bulk')
    assert.equal(w.civ.towns[tA].stock.煤炭,100-loadedCoal,'煤炭必须在发车装车瞬间从始发城扣除')
    // 2) 发车后在途断轨即时停车（hp 降为 0 时下一小时不得前进）
    w.time+=3600000;w.stamp=w.time
    transit.transportHour(w,net) // 7:00 正式发车离站
    w.civ.railways[0].hp=0
    const beforeElapsed=train.elapsed
    w.time+=3600000;w.stamp=w.time
    transit.transportHour(w,net)
    assert.equal(train.held,true,'铁轨损毁后在途列车必须立即停车等待')
    assert.equal(train.elapsed,beforeElapsed,'断轨停车后在途列车进度不得继续推进')
    // 抢通铁轨后列车恢复运行并卸货到终点
    w.civ.railways[0].hp=100
    for(let h=0;h<24&&s.civic.lines.includes(train);h++){
      w.time+=3600000;w.stamp=w.time
      transit.transportHour(w,net)
    }
    assert.ok((w.civ.towns[tB].stock.煤炭??0)>=loadedCoal,'列车到达后应将随车 bulk 煤炭完整卸入终点城')
    assert.ok(w.civ.railways[0].freightTotal>=loadedCoal)
  }

  // 3. 铁路跨城防重锁 + 制式单调不降级
  {
    const w=createWorld(42,now,mind),s=w.society
    for(const ti of [tA,tB]){
      w.abyss.towns[ti].techEra=4
      w.civ.towns[ti].assets={tractors:0,locomotives:3,trucks:0,machines:2,robots:0,spacecraft:0,orbitalCollectors:0}
      w.civ.towns[ti].stock={钢材:200,铜材线缆:200,原木:200,特种合金:100,电子芯片:100,粮食:200,水:200,电力:200}
      const o=ledger.office(ti),add=500-(s.civic.cash[o]??0)
      if(add>0){s.civic.cash[o]=500;s.civic.supply+=add}
    }
    w.civ.railways=[]
    s.day=Math.floor(Date.UTC(2027,6,1)/dayLength);s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    const railQueues=w.civ.towns.flatMap(t=>t.queue??[]).filter(q=>q.category==='rail'&&q.targetId===landLink)
    assert.ok(railQueues.length<=1,'同一条跨城铁路绝不得被两端城镇同时重复立项扣费')
    // 制式单调不降级：已有 maglev 铁路，后续竣工 steam 项目不得覆盖降级
    w.civ.railways=[{link:landLink,gauge:'maglev',hp:80,builtPct:100,freightTotal:10}]
    w.civ.towns[tA].queue=[{id:99901,category:'rail',kind:'steam',p:net.towns[tA].p,era:3,progress:9,totalWork:10,targetId:landLink}]
    s.civic.regions[tA].companies[1].closed=false;s.civic.regions[tA].companies[1].staff=4
    s.day++;s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(w.civ.railways.find(r=>r.link===landLink).gauge,'maglev','已有磁悬浮铁路不得被旧蒸汽工程竣工覆盖降级')
  }

  // 4 & 5. 混沌电网故障保留电池储能 + 医院优先供电不被全城停电覆盖
  {
    const w=createWorld(23,now,mind),net23=civ.civilization(23),s=w.society,tc0=w.civ.towns[0],r0=s.civic.regions[0]
    w.abyss.towns[0].techEra=4
    w.civ.facilities=[{id:9001,town:0,kind:'battery_station',p:net23.towns[0].p+14,era:4,hp:100,active:true}]
    tc0.grid={storage:120,storageCap:180,hospitalPowered:true,priorityCut:0,lossPct:6}
    tc0.stock.电力=0
    const chain={id:1,originTown:0,originKind:'npc',status:'active',intensity:1,nextDay:w.civ.day,steps:[{day:w.civ.day-1,town:0,p:net23.towns[0].p,domain:'order',title:'前日',effect:'故障'}]}
    Object.assign(w.civ.chaos,{x:.05,y:.2,tension:95,lastDay:w.civ.day-1,chains:[chain]})
    civSim.stepCivDay(net23,s,w.abyss,w)
    assert.equal(tc0.grid.storageCap,180,'电网混沌故障调用 syncPower 后绝不得清零储能站 storageCap')
    assert.ok(tc0.grid.storage>0,'有余电储能站在故障放电后应保留剩余储能而非归零')
    // 医院优先供电：当 grid.hospitalPowered===true 且全城停电 upkeep.power===false 时，医疗评分必须享受医院供电加成
    r0.upkeep.power=false
    s.counts[0].city.extra=[...(s.counts[0].city.extra??[]),{p:net23.towns[0].p+18,kind:'医院',level:1}]
    tc0.grid.hospitalPowered=true
    const medOn=tech.computeTownDomains(net23,s,0,w.abyss.towns[0],tc0,w.civ).medical
    tc0.grid.hospitalPowered=false
    const medOff=tech.computeTownDomains(net23,s,0,w.abyss.towns[0],tc0,w.civ).medical
    assert.ok(medOn>medOff,'全城停电但医院优先供电生效时医疗能力必须显著高于断电状态')
  }

  // 6. 非法 rail targetId 存档校验拒绝 + 运行期安全防崩
  {
    const w=createWorld(42,now,mind)
    w.society.civic.day=w.society.day;w.stamp=w.time
    const badRailQ=structuredClone(w)
    badRailQ.civ.towns[0].queue=[{id:99902,category:'rail',kind:'steam',p:net.towns[0].p,era:3,progress:5,totalWork:10,targetId:99999}]
    assert.equal(civSave.validCiv(badRailQ),false,'越界 targetId=99999 的铁路队列存档必须被 validCiv 拒绝')
    assert.equal(api.parseWorld(JSON.stringify(badRailQ)),undefined,'越界 targetId=99999 的铁路队列存档必须被 parseWorld 拒绝')
    // 即使内存注入异常 targetId=99999，步进也不得崩溃
    w.civ.towns[0].queue=[{id:99903,category:'rail',kind:'steam',p:net.towns[0].p,era:3,progress:9,totalWork:10,targetId:99999}]
    w.society.civic.regions[0].companies[1].staff=4
    w.society.day++;w.society.civic.day=w.society.day
    civSim.stepCivDay(net,w.society,w.abyss,w)
    assert.ok(true)
  }

  // 7. 零电城镇不得开展市政治污 + 停摆/损坏车辆不产生尾气
  {
    const w=createWorld(42,now,mind),s=w.society,tc0=w.civ.towns[0]
    w.civ.facilities=[];w.civ.zones=[]
    tc0.stock.水=40;tc0.stock.电力=0
    tc0.env={air:70,water:70,soil:70,aqi:70}
    const o0=ledger.office(0),cashBefore=s.civic.cash[o0]
    s.day=Math.floor(Date.UTC(2027,6,1)/dayLength);s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.ok(!w.civ.logs.some(l=>l.text.includes('市政治污')),'零电力城镇绝不得执行需要水电的市政治污')
    assert.ok(!s.civic.entries.some(e=>e[4]==='治污'),'未执行市政治污时账本不得产生治污扣款')
    assert.ok(tc0.env.soil>=65,'未执行市政治污时土壤污染不得被白嫖削减')
  }

  // 8. 机械化农业空转日不烧油，牧场不套用拖拉机烧油
  {
    const w=createWorld(42,now,mind),s=w.society,tc0=w.civ.towns[0]
    w.abyss.towns[0].techEra=3
    w.civ.facilities=[]
    w.civ.zones=[{id:7001,town:0,kind:'pasture',p:net.towns[0].p+12,era:3,scale:1,hp:100,livestock:20}]
    tc0.assets={tractors:4,locomotives:0,trucks:0,machines:0,robots:0,spacecraft:0,orbitalCollectors:0}
    tc0.assetOps={brokenTractors:0,brokenLocomotives:0,brokenTrucks:0,brokenMachines:0,brokenRobots:0,brokenSpacecraft:0,
      activeTractors:4,activeLocomotives:0,activeTrucks:0,activeMachines:0,activeRobots:0,activeSpacecraft:0,drivers:0,agroCrew:4,techCrew:0}
    tc0.stock.燃油=20;tc0.stock.饲料=50;tc0.stock.水=50
    s.civic.regions[0].companies[0].staff=4
    s.day++;s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(tc0.stock.燃油,20,'仅有牧场无农田作业日时拖拉机不得白白消耗燃油')
  }

  // 9. 施工零人停摆 + 多项目拆分工力 + 建筑翻新真实扣款
  {
    const w=createWorld(42,now,mind),s=w.society,tc0=w.civ.towns[0],r0=s.civic.regions[0]
    w.abyss.towns[0].techEra=3
    tc0.queue=[
      {id:99911,category:'facility',kind:'thermal_plant',p:net.towns[0].p+12,era:3,progress:0,totalWork:40},
      {id:99912,category:'facility',kind:'wind_farm',p:net.towns[0].p+16,era:3,progress:0,totalWork:40}
    ]
    r0.companies[1].closed=true;r0.companies[1].staff=0
    s.day++;s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(tc0.queue[0].progress+tc0.queue[1].progress,0,'建筑工业公司停业且 0 人时施工队进度必须为 0')
    r0.companies[1].closed=false;r0.companies[1].staff=4
    s.day++;s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    const gained=tc0.queue[0].progress+tc0.queue[1].progress
    assert.ok(gained>=1&&gained<=8,'2 个并行工程必须拆分总工力而非各自白嫖满额工力')
    // 建筑翻新真实扣款
    tc0.stock.原木=100;tc0.stock.石材=100;tc0.stock.砖瓦水泥=100;tc0.stock.钢材=100
    const o0=ledger.office(0),add=200-(s.civic.cash[o0]??0)
    if(add>0){s.civic.cash[o0]=200;s.civic.supply+=add}
    const beforeRenCash=s.civic.cash[o0]
    // 找一个翻新日（day % 7 === 0）
    while((s.day+1)%7!==0)s.day++
    s.day++;s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.ok(s.civic.cash[o0]<beforeRenCash,'建筑翻新必须真实扣除市政翻新经费')
  }
})
test('全时代回归7：六大守恒与二轮Codex13项审查（洪水零复制/单车防多线/总载重上限/缺工自救/产线设施硬门槛/待机零耗电/牧场转型清算/退款/bad_zone拦截/储能上限钳位）',()=>{
  const transit=deps['./worldTransit'],civSim=deps['./worldCivSim'],civSave=deps['./worldCivSave'],civicSave=deps['./worldCivicSave'],ledger=deps['./worldLedger'],tech=deps['./worldTechnology'],prod=deps['./worldProduction']
  const {api}=setup()
  const net=civ.civilization(42)
  const landLink=net.links.findIndex(l=>!l.sea)
  const {a:tA,b:tB}=net.links[landLink]

  // 1. P0 洪水返程零货物复制：24 煤炭 + 迁徙居民抵达洪水目的城后，总煤炭严格守恒为 124（绝不变 148）
  {
    const w=createWorld(42,new Date(2027,5,10,8,0).getTime(),mind),s=w.society
    w.civ.railways=[{link:landLink,gauge:'steam',hp:100,builtPct:100,freightTotal:0}]
    w.civ.towns[tA].stock.煤炭=100;w.civ.towns[tB].stock.煤炭=0
    s.counts[tB].event='洪水'
    const rider=s.registry.rows.find(r=>r[3]===tA&&r[5]>=0)[0]
    const train={id:++s.civic.serial,link:landLink,from:tA,to:tB,mode:2,depart:w.time-3600000,duration:3600000,elapsed:0,delay:0,held:false,seats:30,capacity:40,riders:[rider],cargo:{},bulk:{煤炭:24},mail:[],letters:0}
    s.civic.lines=[train]
    // 抵达洪水目的城：卸下 24 煤炭并触发原路返程
    w.time+=3600000;w.stamp=w.time
    transit.transportHour(w,net)
    assert.equal(train.withdrawing,true,'目的城洪水时迁徙列车应触发原路返程')
    assert.equal(train.bulk,undefined,'卸货返程后原列车 bulk 必须立即清空')
    assert.equal(w.civ.towns[tA].stock.煤炭+w.civ.towns[tB].stock.煤炭,124,'到站遇洪水时全大陆煤炭总量必须严格守恒为 124')
    // 返程回到出发城：绝不得再次退还 24 煤炭造成凭空复制
    for(let h=0;h<6&&s.civic.lines.includes(train);h++){
      w.time+=3600000;w.stamp=w.time
      transit.transportHour(w,net)
    }
    assert.equal(w.civ.towns[tA].stock.煤炭,100,'出发城煤炭不得被重复退还')
    assert.equal(w.civ.towns[tB].stock.煤炭,24,'目的城应保留已卸下的 24 煤炭')
    assert.equal(w.civ.towns[tA].stock.煤炭+w.civ.towns[tB].stock.煤炭,124,'全流程结束煤炭总量严格守恒（零复制）')
  }

  // 2 & 3. 单辆卡车+1名司机绝不可同时跑多条线路 + 公路/铁路统一总载重上限（含存档校验）
  {
    const w=createWorld(42,new Date(2027,5,10,5,0).getTime(),mind),s=w.society
    // 找一个至少连接 2 条陆路的中心城镇
    let hub=0
    for(let ti=0;ti<net.towns.length;ti++){
      if(net.links.filter(l=>!l.sea&&(l.a===ti||l.b===ti)).length>=2){hub=ti;break}
    }
    w.civ.railways=[]
    w.abyss.towns[hub].techEra=3
    w.civ.towns[hub].assets={tractors:0,locomotives:0,trucks:1,machines:0,robots:0,spacecraft:0,orbitalCollectors:0}
    w.civ.towns[hub].assetOps={brokenTractors:0,brokenLocomotives:0,brokenTrucks:0,brokenMachines:0,brokenRobots:0,brokenSpacecraft:0,
      activeTractors:0,activeLocomotives:0,activeTrucks:1,activeMachines:0,activeRobots:0,activeSpacecraft:0,drivers:1,agroCrew:0,techCrew:0}
    s.civic.regions[hub].companies[5].closed=false;s.civic.regions[hub].companies[5].staff=1
    s.civic.regions[hub].companies[2].closed=false;s.civic.regions[hub].companies[2].staff=0
    s.civic.regions[hub].stock.燃料=50
    w.civ.towns[hub].stock.煤炭=100
    for(let ti=0;ti<w.civ.towns.length;ti++)if(ti!==hub)w.civ.towns[ti].stock.煤炭=0
    s.civic.lines=[]
    transit.transportHour(w,net)
    const hubBulkRuns=s.civic.lines.filter(l=>l.from===hub&&!l.foot&&l.bulk&&Object.keys(l.bulk).length>0)
    assert.ok(hubBulkRuns.length<=1,'仅有 1 辆卡车与 1 名司机时同小时最多只能发 1 趟公路大宗班次')
    for(const l of s.civic.lines){
      const totalLoad=Object.values(l.cargo).reduce((n,v)=>n+(v??0),0)+Object.values(l.bulk??{}).reduce((n,v)=>n+(v??0),0)
      assert.ok(totalLoad<=l.capacity,`单车总载重 ${totalLoad} 不得超过车辆容量 ${l.capacity}`)
    }
    // 存档校验必须拦截超载（公路 capacity=12 时 bulk=16 必须拒绝）
    w.society.civic.day=w.society.day;w.stamp=w.time
    const overload=structuredClone(w)
    overload.society.civic.lines=[{id:++overload.society.civic.serial,link:landLink,from:tA,to:tB,mode:0,depart:w.time,duration:3600000,elapsed:0,delay:0,held:false,seats:8,capacity:12,riders:[],cargo:{},bulk:{煤炭:16},mail:[],letters:0}]
    assert.equal(civicSave.validCivic(overload,net),false,'公路大宗载重 16 超过标称容量 12 时存档校验必须拒绝')
  }

  // 4. 落后小城（核心地块 < 8、尚未建成工坊）具备自救施工与岗位机制，不再全年 0 工业人员停滞
  {
    const w=createWorld(42,now,mind),s=w.society
    s.counts[0].city.levels=s.counts[0].city.levels.slice(0,6)
    s.counts[0].city.extra=[]
    s.civic.regions[0].companies[1].closed=false;s.civic.regions[0].companies[1].staff=0
    prod.produceDay(net,s,0,true,calendar(w),0,0,0)
    assert.ok(s.civic.regions[0].companies[1].staff>=1,'尚未建满 8 栋核心建筑的村镇应允许组织基础工匠施工岗自救')
  }

  // 5 & 7. 专业设施硬门槛（无电子晶圆厂 0 芯片、无机械厂 0 机械零件）+ 无产出工厂不白白扣电
  {
    const w=createWorld(42,now,mind),s=w.society,tc0=w.civ.towns[0],r0=s.civic.regions[0]
    w.abyss.towns[0].techEra=4
    w.civ.facilities=[];w.civ.zones=[]
    s.counts[0].city.kinds={};s.counts[0].city.extra=[]
    r0.companies[1].closed=false;r0.companies[1].staff=4
    tc0.stock={稀土矿:50,铜材线缆:50,钢材:50,水:50,电力:60,粮食:100}
    s.day++;s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(tc0.stock.电子芯片??0,0,'未建成电子晶圆厂时不得凭空量产电子芯片')
    assert.equal(tc0.stock.机械零件??0,0,'未建成机械厂时不得凭空量产机械零件')
    // 工厂无任何可产原材料时不得白白扣工业基础电力（待机零工业耗电）
    const wIdle=createWorld(42,now,mind),sIdle=wIdle.society,tcI=wIdle.civ.towns[0]
    wIdle.abyss.towns[0].techEra=3
    wIdle.civ.facilities=[];wIdle.civ.zones=[]
    sIdle.civic.regions[0].companies[1].closed=false;sIdle.civic.regions[0].companies[1].staff=4
    sIdle.civic.regions[0].stock.电力=20 // 经典电网库存已足，避免触发并网转移干扰电力守恒检验
    tcI.stock={电力:200,粮食:200,水:50};tcI.powerDemand=0
    // 清空流域储量使采矿/伐木也不产生原材料
    const basin=deps['./worldBiosphere'].basinAt(sIdle,net.towns[0].p)
    if(basin)basin.reserves=[0,0,0]
    sIdle.day++;sIdle.civic.day=sIdle.day
    civSim.stepCivDay(net,sIdle,wIdle.abyss,wIdle)
    // 城市生活电网按 demand 扣电，工厂空转 0 批绝不得额外扣除 2 点工业运行基础电
    const pDemand=tcI.powerDemand
    assert.equal(tcI.stock.电力??0,Math.max(0,200-pDemand),'0 产出待机工厂不得额外扣除工业运行基础电力')
  }

  // 8. 牧场升级蛋白质实验室必须清算原存栏 37 头牲畜并清除 livestock 字段（保留至少 1 座兄妹传统牧场）
  {
    const w=createWorld(42,now,mind),s=w.society,tc0=w.civ.towns[0]
    w.abyss.towns[0].techEra=5
    w.civ.zones=[
      {id:7701,town:0,kind:'pasture',p:net.towns[0].p+12,era:3,scale:1,hp:100,livestock:37},
      {id:7702,town:0,kind:'pasture',p:net.towns[0].p+18,era:3,scale:1,hp:100,livestock:120}
    ]
    tc0.queue=[{id:99701,category:'zone_upgrade',kind:'protein_lab',p:net.towns[0].p+12,era:5,progress:9,totalWork:10,targetId:7701,paidCost:{钢材:4},paidCash:12}]
    tc0.stock.肉类=0;tc0.stock.原皮羊毛=0;tc0.stock.粮食=200;tc0.stock.水=100;tc0.stock.电力=100
    s.civic.regions[0].companies[1].closed=false;s.civic.regions[0].companies[1].staff=4
    s.day++;s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    const z=w.civ.zones.find(x=>x.id===7701)
    assert.equal(z.kind,'protein_lab')
    assert.equal(z.livestock,undefined,'升级为蛋白质实验室后不得遗留无人管理的 livestock 字段')
    assert.ok((tc0.stock.肉类??0)>=140,'兄妹牧场满栏时原 37 头牲畜必须合理出栏结算为肉类')
    assert.ok((tc0.stock.原皮羊毛??0)>=37,'原 37 头牲畜必须结算对应原皮羊毛')
  }

  // 9. 时代 4→5 电子工业门槛：仅靠 1 单位贸易芯片不能满足现代工业条件
  {
    const w=createWorld(42,now,mind),s=w.society,td0=w.abyss.towns[0],tc0=w.civ.towns[0]
    td0.techEra=4
    s.counts[0].city.extra=[]
    const plan0=net.layout.districts[0],city0=s.counts[0].city
    city0.kinds={}
    for(let k=0;k<city0.levels.length;k++){
      const kind=plan0.parcels[k]?.kind
      if(kind==='民居')city0.kinds[String(k)]='高层住宅'
      else if(kind==='木工坊'||kind==='磨坊')city0.kinds[String(k)]='自动化工厂'
      else if(kind==='粮仓')city0.kinds[String(k)]='冷链物流库'
      else if(kind==='诊所')city0.kinds[String(k)]='现代医院'
    }
    tc0.stock.电子芯片=1
    tc0.assets={tractors:0,locomotives:0,trucks:0,machines:0,robots:0,spacecraft:0,orbitalCollectors:0}
    tc0.assetOps={brokenTractors:0,brokenLocomotives:0,brokenTrucks:0,brokenMachines:0,brokenRobots:0,brokenSpacecraft:0,
      activeTractors:0,activeLocomotives:0,activeTrucks:0,activeMachines:0,activeRobots:0,activeSpacecraft:0,drivers:0,agroCrew:0,techCrew:0}
    assert.equal(tech.eraReadiness(net,s,td0,w.civ).ok,false,'仅有 1 单位库存芯片且无电子晶圆厂/规模化机床时不得满足 5 级时代现代工业条件')
  }

  // 11. 重复/无法落地的工程完工必须按实付记录退还材料与经费（零资源黑洞）
  {
    const w=createWorld(42,now,mind),s=w.society,tc0=w.civ.towns[0]
    w.civ.facilities=[
      {id:8801,town:0,kind:'thermal_plant',p:net.towns[0].p+12,era:3,hp:100,active:true},
      {id:8802,town:0,kind:'thermal_plant',p:net.towns[0].p+18,era:3,hp:100,active:true}
    ]
    tc0.queue=[{id:99702,category:'facility',kind:'thermal_plant',p:net.towns[0].p+12,era:3,progress:11,totalWork:12,paidCost:{砖瓦水泥:10,钢材:8},paidCash:22}]
    tc0.stock.砖瓦水泥=0;tc0.stock.钢材=0
    const o0=ledger.office(0),f1=ledger.firm(0,1)
    s.civic.cash[f1]+=50;s.civic.supply+=50
    const cashBefore=s.civic.cash[o0]
    s.civic.regions[0].companies[1].closed=false;s.civic.regions[0].companies[1].staff=4
    s.day++;s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.ok((tc0.stock.砖瓦水泥??0)>=10&&(tc0.stock.钢材??0)>=8,'重复/无法落地工程完工必须退还实付建材')
    assert.ok(s.civic.cash[o0]>=cashBefore+22,'重复/无法落地工程完工必须退还实付工程款')
  }

  // 12 & 13. 非法队列类型 bad_zone 存档拦截 + 储能容量缩水时剩余储能自动钳位且存档校验 storage <= storageCap
  {
    const w=createWorld(42,now,mind),s=w.society,tc0=w.civ.towns[0]
    w.society.civic.day=w.society.day;w.stamp=w.time
    const badZoneQ=structuredClone(w)
    badZoneQ.civ.towns[0].queue=[{id:99703,category:'zone_upgrade',kind:'bad_zone',p:net.towns[0].p+12,era:4,progress:5,totalWork:10,targetId:1}]
    assert.equal(civSave.validCiv(badZoneQ),false,'非法园区类型 bad_zone 必须在入档校验阶段被拦截')
    assert.equal(api.parseWorld(JSON.stringify(badZoneQ)),undefined)
    // 储能容量从 360 跌至 180 时，剩余储能 350 必须钳位 <= 180
    w.abyss.towns[0].techEra=4
    w.civ.facilities=[{id:8802,town:0,kind:'battery_station',p:net.towns[0].p+14,era:4,hp:100,active:true}]
    tc0.grid={storage:350,storageCap:360,hospitalPowered:true,priorityCut:0,lossPct:6}
    const overBat=structuredClone(w);overBat.civ.towns[0].grid.storageCap=180
    assert.equal(civSave.validCiv(overBat),false,'storage > storageCap 的异常存档必须被拦截')
    s.day++;s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(tc0.grid.storageCap,180)
    assert.ok(tc0.grid.storage<=180,'储能站损毁缩容后剩余储能必须钳位不超过当前 storageCap')
  }
})
test('全时代回归8：三轮Codex专项（真实税率征税/市政债翻新/原子工业耗电/实付退款零炼金/不存在园区引用拦截/多卡车严格运力/在途大宗预留/最后传统牧场双保险）',()=>{
  const transit=deps['./worldTransit'],civSim=deps['./worldCivSim'],civSave=deps['./worldCivSave'],ledger=deps['./worldLedger'],fin=deps['./worldFinance']
  const {api}=setup()
  const net=civ.civilization(42)

  // 1 & 2. 政府 taxRate 真实接入企业利润征税（12% vs 24%）+ 财政枯竭时发债/联建翻新守恒不卡死
  {
    const wLo=createWorld(42,now,mind),wHi=structuredClone(wLo)
    for(const w of [wLo,wHi]){
      const r=w.society.civic.regions[0]
      r.companies[1].closed=false;r.companies[1].revenue=200;r.companies[1].expense=100
      const f1=ledger.firm(0,1),add=300-(w.society.civic.cash[f1]??0)
      if(add>0){w.society.civic.cash[f1]=300;w.society.civic.supply+=add}
    }
    const o0=ledger.office(0),loBefore=wLo.society.civic.cash[o0],hiBefore=wHi.society.civic.cash[o0]
    fin.financeMonth(net,wLo.society,0,12)
    fin.financeMonth(net,wHi.society,0,24)
    assert.equal(wLo.society.civic.cash[o0]-loBefore,12,'12% 税率对 100 利润应征税 12')
    assert.equal(wHi.society.civic.cash[o0]-hiBefore,24,'24% 税率对 100 利润应征税 24（不再写死 10%）')
    // 财政为 0 时可通过真实市政公债完成时代翻新（全城货币守恒）
    const wBond=createWorld(42,now,mind),s=wBond.society,b=s.civic
    wBond.abyss.towns[0].techEra=4
    b.cash[ledger.bank(0)]+=200;b.supply+=200
    b.cash[ledger.firm(0,1)]+=b.cash[o0];b.cash[o0]=0
    wBond.civ.towns[0].stock={原木:80,石材:80,砖瓦水泥:80,钢材:80,特种合金:40,电子芯片:20,粮食:200,水:100,电力:100}
    s.civic.regions[0].companies[1].closed=false;s.civic.regions[0].companies[1].staff=4
    const supplyBefore=b.supply
    while((s.day+1)%7!==0)s.day++
    s.day++;s.civic.day=s.day
    civSim.stepCivDay(net,s,wBond.abyss,wBond)
    assert.equal(b.supply,supplyBefore,'发债翻新全流程货币总量必须严格守恒')
    assert.ok(b.contracts.some(c=>c.b===o0&&c.kind==='债券')||Object.keys(s.counts[0].city.kinds??{}).length>0,'财政余额为 0 时应能借银行公债或商行联建推进翻新')
  }

  // 3. 原子工业电力扣除：芯片配方 4 电 + 工业基础 2 电 = 6 电；仅有 4 或 5 电时绝不得产出芯片！
  {
    for(const initP of [4,5,6]){
      const w=createWorld(42,now,mind),s=w.society,tc0=w.civ.towns[0],r0=s.civic.regions[0]
      w.abyss.towns[0].techEra=4
      w.civ.facilities=[];w.civ.zones=[]
      s.counts[0].city.extra=[{p:net.towns[0].p+14,kind:'电子晶圆厂',level:1}]
      r0.companies[1].closed=false;r0.companies[1].staff=4
      const basin=deps['./worldBiosphere'].basinAt(s,net.towns[0].p)
      if(basin)basin.reserves=[0,0,0]
      tc0.stock={稀土矿:20,铜材线缆:20,水:20,电力:initP,粮食:200}
      s.day=Math.floor(Date.UTC(2027,5,10)/dayLength);s.civic.day=s.day // 夏季（无冬季取暖耗电干扰）
      civSim.stepCivDay(net,s,w.abyss,w)
      if(initP<6)assert.equal(tc0.stock.电子芯片??0,0,`初始电力 ${initP} 不足 4+2=6 时绝不得产出芯片`)
      else assert.ok((tc0.stock.电子芯片??0)>0,'初始电力 6 满足 4+2 原子扣电时应正常产出芯片')
    }
  }

  // 4 & 5. 实付退款零炼金（应急光伏失败只退原木+石材，绝不凭空退电子芯片！）+ 不存在 targetId=99999 存档拦截且零白嫖退款
  {
    const w=createWorld(42,now,mind),s=w.society,tc0=w.civ.towns[0]
    w.civ.facilities=[
      {id:9501,town:0,kind:'solar_farm',p:net.towns[0].p+12,era:4,hp:100,active:true},
      {id:9502,town:0,kind:'solar_farm',p:net.towns[0].p+18,era:4,hp:100,active:true}
    ]
    tc0.queue=[{id:99801,category:'facility',kind:'solar_farm',p:net.towns[0].p+12,era:4,progress:15,totalWork:16,paidCost:{原木:8,石材:6},paidCash:12}]
    tc0.stock={原木:0,石材:0,钢材:0,电子芯片:0,粮食:200,水:100}
    s.civic.regions[0].companies[1].closed=false;s.civic.regions[0].companies[1].staff=4
    s.day++;s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(tc0.stock.电子芯片??0,0,'应急光伏退款绝不得凭空产生标准造价里的电子芯片')
    assert.equal(tc0.stock.钢材??0,0,'应急光伏退款绝不得凭空产生钢材')
    assert.ok((tc0.stock.原木??0)>=8&&(tc0.stock.石材??0)>=6,'应按实付记录准确退还原木与石材')
    // 不存在的园区 targetId=99999：存档校验必须拒绝，且无 paidCost 时运行期也不得白嫖退款
    w.society.civic.day=w.society.day;w.stamp=w.time
    const ghostQ=structuredClone(w)
    ghostQ.civ.towns[0].queue=[{id:99802,category:'zone_upgrade',kind:'protein_lab',p:net.towns[0].p+12,era:5,progress:9,totalWork:10,targetId:99999}]
    assert.equal(civSave.validCiv(ghostQ),false,'指向不存在园区 targetId=99999 的升级任务必须被存档校验拒绝')
    assert.equal(api.parseWorld(JSON.stringify(ghostQ)),undefined)
    tc0.queue=[{id:99803,category:'zone_upgrade',kind:'protein_lab',p:net.towns[0].p+12,era:5,progress:9,totalWork:10,targetId:99999}]
    tc0.stock.特种合金=0;tc0.stock.电子芯片=0
    s.day++;s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(tc0.stock.特种合金??0,0,'无实付凭证的幽灵工程绝不得白嫖退款特种合金')
    assert.equal(tc0.stock.电子芯片??0,0,'无实付凭证的幽灵工程绝不得白嫖退款电子芯片')
  }

  // 6 & 7. 3 辆卡车 + 3 名司机在 4 条线路上的总大宗运量严格 <= 3*4=12 + 在途大宗需求预留防重复配送
  {
    const w=createWorld(42,new Date(2027,5,10,5,0).getTime(),mind),s=w.society
    let hub=0
    for(let ti=0;ti<net.towns.length;ti++){
      if(net.links.filter(l=>!l.sea&&(l.a===ti||l.b===ti)).length>=3){hub=ti;break}
    }
    w.civ.railways=[]
    w.abyss.towns[hub].techEra=3
    w.civ.towns[hub].assets={tractors:0,locomotives:0,trucks:3,machines:0,robots:0,spacecraft:0,orbitalCollectors:0}
    w.civ.towns[hub].assetOps={brokenTractors:0,brokenLocomotives:0,brokenTrucks:0,brokenMachines:0,brokenRobots:0,brokenSpacecraft:0,
      activeTractors:0,activeLocomotives:0,activeTrucks:3,activeMachines:0,activeRobots:0,activeSpacecraft:0,drivers:3,agroCrew:0,techCrew:0}
    s.civic.regions[hub].companies[5].closed=false;s.civic.regions[hub].companies[5].staff=3
    s.civic.regions[hub].companies[2].closed=false;s.civic.regions[hub].companies[2].staff=0
    s.civic.regions[hub].stock.燃料=60
    w.civ.towns[hub].stock.煤炭=100
    for(let ti=0;ti<w.civ.towns.length;ti++)if(ti!==hub)w.civ.towns[ti].stock.煤炭=0
    s.civic.lines=[]
    transit.transportHour(w,net)
    const hubBulk=s.civic.lines.filter(l=>l.from===hub&&!l.foot&&l.bulk).reduce((n,l)=>n+(l.bulk.煤炭??0),0)
    assert.ok(hubBulk<=12,`3 辆卡车单小时大宗总运量 ${hubBulk} 必须严格 <= 3×4=12（不得把 3 辆车算成 6 辆车）`)
    // 在途预留：目标城煤炭=0，但已有 24 煤炭在途，补发最多只补 4 单位（28-24=4）
    const link0=net.links.findIndex(l=>!l.sea&&(l.a===hub||l.b===hub))
    const peer=net.links[link0].a===hub?net.links[link0].b:net.links[link0].a
    w.civ.towns[peer].stock.煤炭=0;w.civ.towns[hub].stock.煤炭=100
    w.civ.towns[hub].assets.locomotives=2;w.civ.towns[hub].assetOps.activeLocomotives=2
    w.civ.railways=[{link:link0,gauge:'steam',hp:100,builtPct:100,freightTotal:0}]
    s.civic.regions[hub].stock.水=30
    w.time=new Date(2027,5,10,6,0).getTime();w.stamp=w.time
    const existingId=++s.civic.serial
    const otherSender=net.towns.findIndex((_,idx)=>idx!==hub&&idx!==peer)
    s.civic.lines=[{id:existingId,link:link0,from:otherSender,to:peer,mode:2,depart:w.time-1000,duration:3600000,elapsed:0,delay:0,held:false,seats:30,capacity:40,riders:[],cargo:{},bulk:{煤炭:24},mail:[],letters:0}]
    transit.transportHour(w,net)
    const addedRun=s.civic.lines.find(l=>l.id!==existingId&&l.from===hub&&l.to===peer&&l.bulk)
    assert.ok(!addedRun||(addedRun.bulk.煤炭??0)<=4,'目标城已有 24 煤炭在途时其他城最多只能补发 4 单位，不得按 0 库存重复满发')
  }

  // 8. 保留最后一座传统牧场双保险：2 座牧场连排两月也绝不会双双转型清零！
  {
    const w=createWorld(42,now,mind),s=w.society,tc0=w.civ.towns[0]
    w.abyss.towns[0].techEra=5
    w.civ.zones=[
      {id:7801,town:0,kind:'pasture',p:net.towns[0].p+12,era:3,scale:1,hp:100,livestock:20},
      {id:7802,town:0,kind:'pasture',p:net.towns[0].p+18,era:3,scale:1,hp:100,livestock:20}
    ]
    tc0.stock={钢材:100,电子芯片:50,特种合金:50,机械零件:50,粮食:200,饲料:200,水:200,电力:200}
    const o0=ledger.office(0);s.civic.cash[o0]+=300;s.civic.supply+=300
    s.civic.regions[0].companies[1].closed=true;s.civic.regions[0].companies[1].staff=0 // 暂时停工使第一个升级停在队列中
    s.day=Math.floor(Date.UTC(2027,6,1)/dayLength);s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    s.day=Math.floor(Date.UTC(2027,7,1)/dayLength);s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    const upgCount=(tc0.queue??[]).filter(q=>q.category==='zone_upgrade'&&q.kind==='protein_lab').length
    assert.ok(upgCount<=1,'2 座牧场停工期间连经两月立项也最多只能立项 1 座转型，绝不得绕过保底把两座牧场都排进队列')
  }
})
test('全时代回归9：六大社会系统深度审查（金融偿付红线与主权信用/医疗救助实扣与医院优先供电/军饷人力上限/监狱容量与狱政经费/离线教育与成人培训/战后重建实耗/地底互市资源守恒）',()=>{
  const fin=deps['./worldFinance'],pop=deps['./worldPopulation'],prod=deps['./worldProduction'],civSim=deps['./worldCivSim'],ledger=deps['./worldLedger'],abyssMod=deps['./worldAbyss']
  const net=civ.civilization(42)

  // 1. 金融分红偿付红线（低余额不掏空发薪底线）+ 市政违约期居民停购新公债
  {
    const w=createWorld(42,now,mind),s=w.society,b=s.civic
    const r0=b.regions[0],f1=ledger.firm(0,1),o0=ledger.office(0)
    const richId=s.registry.rows.find(r=>r[3]===0&&r[5]>=0)[0]
    const pAcc=ledger.person(richId)
    b.cash[pAcc]+=200;b.supply+=200
    // 银行营业并持仓一份股权，但工厂现金仅 25（低于 40 偿付底线）
    r0.companies[4].closed=false;r0.companies[4].staff=2
    s.counts[0].city.extra=[{p:net.towns[0].p+12,kind:'银行',level:1}]
    r0.companies[1].closed=false;r0.companies[1].revenue=200;r0.companies[1].expense=50
    const drain=Math.max(0,b.cash[f1]-25)
    b.cash[f1]-=drain;b.cash[o0]+=drain
    b.contracts.push({id:++b.serial,town:0,kind:'股权',a:pAcc,b:f1,sum:100,rate:0,signed:b.day-10,due:b.day+100,state:'有效'})
    // 存在一笔未清偿违约市政债且公署余额 < 160
    b.cash[o0]=20
    b.contracts.push({id:++b.serial,town:0,kind:'债券',a:pAcc,b:o0,sum:30,rate:4,signed:b.day-100,due:b.day-10,state:'违约'})
    const divBefore=b.entries.filter(e=>e[4]==='分红').length
    const bondBefore=b.contracts.filter(c=>c.kind==='债券'&&c.b===o0).length
    fin.financeMonth(net,s,0,12)
    assert.equal(b.entries.filter(e=>e[4]==='分红').length,divBefore,'企业余额低于运营安全底线 40 时不得掏空工资储备分红')
    assert.equal(b.contracts.filter(c=>c.kind==='债券'&&c.b===o0).length,bondBefore,'市政存在违约债券时居民不得继续盲目认购新公债')
  }

  // 2. 医疗救助真实扣款（不自转账）+ 全城停电但医院优先供电时保留完整床位（无条件断言，不允许跳过）
  {
    const w=createWorld(53451,new Date(2027,5,16,10,0).getTime(),mind),net5=civ.civilization(53451),s=w.society,b=s.civic
    const r0=b.regions[0],o0=ledger.office(0)
    r0.stock.药材=12
    const sick=s.registry.rows.find(row=>row[3]===0&&row[5]>=0)
    sick[5]=s.day+5
    // 让病人零现金触发市政医疗救助，确保有至少一名医务/诊所床位且公署资金充足
    s.counts[0].city.extra=[{p:net5.towns[0].p+12,kind:'医院',level:1}]
    const pAcc=ledger.person(sick[0]),moved=b.cash[pAcc]
    b.cash[pAcc]=0;b.cash[o0]+=moved+200;b.supply+=200
    const oBefore=b.cash[o0],medBefore=r0.stock.药材,supplyBefore=b.supply
    // 全城停电但医院优先供电
    r0.upkeep.power=false
    w.civ.towns[0].grid={storage:20,storageCap:180,hospitalPowered:true,priorityCut:10,lossPct:6}
    const care=pop.receiveTreatment(s,0,sick[0],{beds:6,staff:2,level:2,treated:0,power:true})
    assert.equal(care,2,'贫困患者在市政金库与药材充足时必须无条件成功获得医疗救助')
    assert.equal(r0.stock.药材,medBefore-1,'医疗救助成功必须真实扣除 1 份药材')
    assert.equal(b.cash[o0],oBefore-2,'医疗救助成功必须真实扣除市政金库 2 贝币')
    assert.equal(Object.values(b.cash).reduce((n,v)=>n+v,0),supplyBefore,'医疗救助后全城货币总量必须守恒')
  }

  // 3 & 4. 军事人力受青壮年上限约束且欠薪裁减士气下滑 + 监狱受容量与狱政经费约束
  {
    const w=createWorld(42,now,mind),s=w.society,b=s.civic,tc0=w.civ.towns[0]
    tc0.demo.adult=12;tc0.demo.total=20
    tc0.forces.army=10;tc0.forces.militia=10;tc0.forces.rationSupply=0
    const o0=ledger.office(0),oldCash=b.cash[o0]
    b.cash[o0]=0;b.cash[ledger.firm(0,2)]+=oldCash
    // 监狱满员超载 + 无狱政经费
    tc0.gov.prison.era=0;tc0.gov.prison.hp=100;tc0.gov.prison.inmates=20;tc0.gov.prison.security=80
    const secBefore=tc0.gov.prison.security
    s.day=Math.floor(Date.UTC(2027,6,1)/dayLength);b.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.ok(tc0.forces.army+tc0.forces.militia<=12,'军队与民兵总编制不得突破青壮年人口物理约束')
    assert.ok(tc0.forces.army<10,'财政欠薪且断粮时常备军应因士气低落与裁减而缩编')
    assert.ok(tc0.gov.prison.security<secBefore,'监狱超载且无狱政经费时监管安全度必须下降')
  }

  // 5. 离线/逐日模拟中有学校与在岗教师时学龄儿童可真实增长学历
  {
    const w=createWorld(42,now,mind),s=w.society,b=s.civic
    const r0=b.regions[0]
    s.counts[0].city.extra=[{p:net.towns[0].p+12,kind:'学校',level:1}]
    r0.companies[3].closed=false;r0.companies[3].staff=3
    delete b.attendance
    // 造 6 名 10 岁学龄儿童
    const kids=s.registry.rows.filter(r=>r[3]===0&&r[5]>=0).slice(0,6)
    for(const k of kids){k[1]=s.day-10*365;k[5]=0;b.workers[k[0]][2]=0}
    let gained=0
    for(let m=1;m<=12;m++){
      s.day=Math.floor(Date.UTC(2027,m,1)/dayLength);b.day=s.day
      prod.produceDay(net,s,0,1,true,2,0,0,12)
    }
    gained=kids.reduce((n,k)=>n+b.workers[k[0]][2],0)
    assert.ok(gained>=1,'逐日/离线模拟中具备学校与在岗教师时学龄儿童应获得真实学历成长')
  }

  // 6. 地底停火互市必须消耗洞穴真实 resources（0 资源洞穴不得凭空产出怪物材料）
  {
    const w=createWorld(42,now,mind),s=w.society,td0=w.abyss.towns[0],tc0=w.civ.towns[0]
    const grp=w.abyss.groups[0],site=w.abyss.sites.find(st=>st.id===grp.siteId)
    site.discovered=true;site.resources=0
    grp.pop=20;grp.dormantUntil=0
    td0.truceWith=grp.faction;td0.fallen=false;td0.underSiege=false
    const drop=deps['./worldAbyssData'].clades[grp.clade].drop
    td0.materials[drop]=0
    tc0.stock.粮食=50;tc0.stock.基础工具=10
    s.day=Math.floor(Date.UTC(2027,6,1)/dayLength);s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(td0.materials[drop],0,'资源枯竭(resources=0)的地底洞穴不得在互市中凭空产出怪物材料')
    site.resources=20
    s.day=Math.floor(Date.UTC(2027,7,1)/dayLength);s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(site.resources,14,'洞穴资源充足时互市应真实扣减洞穴 6 单位储量')
    assert.ok(w.civ.logs.some(l=>l.text.includes('和平互市')),'洞穴资源充足时应成功达成和平互市并换回对应材料')
  }
})

test('全时代回归10：全城镇原始时代起步、史诗多代科研节奏与物理文明度门控、企业联建电厂及受损设施实耗维修与多燃料火电',()=>{
  const net=civ.civilization(42),civSim=deps['./worldCivSim'],ledger=deps['./worldLedger']
  const tech=deps['./worldTechnology'],civSave=deps['./worldCivSave'],civicSave=deps['./worldCivicSave']

  // 1. 新世界全部城镇统一从原始时代 Era 0 起步，自然运行 2 年不得飙升到未来/星际时代
  {
    const w=createWorld(42,now,mind),s=w.society
    assert.ok(w.abyss.towns.every(t=>t.techEra===0),'新开档全部城镇必须统一从原始时代 Era 0 起步')
    for(let d=1;d<=730;d++){
      w.time+=dayLength;w.stamp=w.time
      society.progressSociety(w,w.time)
    }
    const maxEra2y=Math.max(...w.abyss.towns.map(t=>t.techEra))
    assert.ok(maxEra2y<=2,`史诗多代档运行 2 年最高时代不应超过火器时代，实得 ${maxEra2y}`)
    assert.ok(civSave.validCiv(w)&&civicSave.validCivic(w,net),'2 年长跑后文明与市政存档校验须保持通过')
  }

  // 2. Era 5→6 必须受综合文明度 domains.civEra 与高阶自动化/能源成熟度约束，不能“空壳跳级”
  {
    const w=createWorld(42,now,mind),s=w.society,td=w.abyss.towns[1],tc=w.civ.towns[1]
    td.techEra=5;td.techPeak=5
    const plan=net.layout.districts[1],city=s.counts[1].city
    city.kinds={}
    for(let k=0;k<city.levels.length;k++){
      const kind=plan.parcels[k]?.kind
      if(kind==='民居')city.kinds[String(k)]='生态塔楼'
      else if(kind==='粮仓')city.kinds[String(k)]='生态补给库'
      else if(kind==='诊所')city.kinds[String(k)]='医疗舱中心'
      else if(kind==='木工坊'||kind==='冶炼厂'||kind==='磨坊')city.kinds[String(k)]='机甲工坊'
    }
    city.extra=[{p:net.towns[1].p+12,kind:'轨道发射港',level:1}]
    tc.assets={tractors:0,locomotives:0,trucks:0,machines:3,robots:1,spacecraft:1,orbitalCollectors:0}
    tc.assetOps={brokenTractors:0,brokenLocomotives:0,brokenTrucks:0,brokenMachines:0,brokenRobots:0,brokenSpacecraft:0,activeTractors:0,activeLocomotives:0,activeTrucks:0,activeMachines:3,activeRobots:1,activeSpacecraft:1,drivers:0,techCrew:4,agroCrew:0}
    tc.domains={science:80,industry:40,agro:40,urban:70,energy:30,transit:40,military:40,medical:50,education:60,info:50,automation:20,living:50,civEra:3}
    const blocked=tech.eraReadiness(net,s,td,w.civ)
    assert.equal(blocked.ok,false,'综合文明度 civEra<4 或自动化/能源未达标时不得跳级进入星际时代')
    assert.equal(blocked.code,'maturity')
    tc.domains={...tc.domains,civEra:5,automation:55,energy:70}
    assert.equal(tech.eraReadiness(net,s,td,w.civ).ok,true,'综合文明度、航天设施与自动化能源均达标后才允许迈入星际时代')
  }

  // 3. 市政零余额但本地商行富余时，可通过企业联建维修受损水电站并保持货币总供给严格守恒，火电缺煤时支持燃油/木炭兜底
  {
    const w=createWorld(42,now,mind),s=w.society,b=s.civic,tc=w.civ.towns[1]
    w.abyss.towns[1].techEra=3;w.abyss.towns[1].techPeak=3
    const o1=ledger.office(1),f2=ledger.firm(1,2),supplyBefore=b.supply
    b.cash[f2]+=b.cash[o1]+500;b.cash[o1]=0
    const actualSupply=Object.values(b.cash).reduce((n,v)=>n+v,0)
    b.supply=actualSupply
    b.regions[1].companies[1].closed=false;b.regions[1].companies[1].staff=4
    tc.stock.砖瓦水泥=30;tc.stock.钢材=30;tc.stock.煤炭=0;tc.stock.木炭=24;tc.stock.电力=0
    const dam={id:9911,town:1,kind:'hydro_dam',p:net.towns[1].p+15,era:3,hp:40,active:true}
    const therm={id:9912,town:1,kind:'thermal_plant',p:net.towns[1].p+18,era:3,hp:100,active:true}
    w.civ.facilities.push(dam,therm)
    const f2Before=b.cash[f2]
    s.day=Math.floor(Date.UTC(2027,6,1)/dayLength);b.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.ok(dam.hp>40,`受损水电站应通过企业联建消耗建材与资金修复，实得 hp=${dam.hp}`)
    assert.ok(b.cash[f2]<f2Before,'企业联建维修必须真实扣除本地富余企业资金')
    assert.ok(therm.active&&(tc.stock.木炭??0)<24,'火电厂在煤炭归零时应能真实消耗木炭维持发电')
    assert.ok(tc.powerGen>0,'修复水电与多燃料火电应产生真实供电')
    assert.equal(Object.values(b.cash).reduce((n,v)=>n+v,0),b.supply,'企业联建与设施维护全过程货币总量必须严格守恒')
    assert.ok(supplyBefore>0&&civSave.validCiv(w)&&civicSave.validCivic(w,net))
  }
})

test('P0回归：A01迁徙原子性/A02营地防重叠/A03医疗与狱政实付/B02伪造实付凭证拦截/D01地底材料零截断',()=>{
  const net=civ.civilization(42),civSim=deps['./worldCivSim'],ledger=deps['./worldLedger']
  const civSave=deps['./worldCivSave'],dev=deps['./worldDevelopment'],pop=deps['./worldPopulation']

  // A01: 仅 1~3 名可迁徙成年人时 dispatchSettlers 必须原子失败，不注销居民、不扣粮水、不改账目
  {
    const w=createWorld(42,now,mind),s=w.society,c=w.civ,tc=c.towns[0]
    const copy=structuredClone(s)
    assert.equal(pop.relocateAdults(copy,0,1),1)
    const eligibleIds=[]
    for(let k=0;k<3;k++){
      const c2=structuredClone(s)
      for(const id of eligibleIds){const row=c2.registry.rows.find(r=>r[0]===id);if(row)row[5]=s.day+5}
      if(!pop.relocateAdults(c2,0,1))break
      const picked=s.registry.rows.find(a=>!c2.registry.rows.some(x=>x[0]===a[0]))[0]
      eligibleIds.push(picked)
    }
    assert.equal(eligibleIds.length,3)
    for(const keep of [1,2,3]){
      const w2=createWorld(42,now,mind),s2=w2.society,c2=w2.civ,tc2=c2.towns[0]
      const allowed=new Set(eligibleIds.slice(0,keep))
      for(const a of s2.registry.rows)if(a[3]===0&&a[5]>=0&&!allowed.has(a[0]))a[5]=s2.day+5
      tc2.demo.total=s2.counts[0].people;tc2.stock={粮食:20,水:20}
      const beforePop=s2.counts[0].people,beforeRows=s2.registry.rows.length
      civSim.stepCivDay(net,s2,w2.abyss,w2)
      // Also directly verify relocateAdults(s, 0, 4, 4) atomic rollback
      const moved=pop.relocateAdults(s2,0,4,4)
      assert.equal(moved,0,`仅 ${keep} 名可迁徙成人时 relocateAdults(...,4,4) 必须返回 0`)
      assert.equal(s2.counts[0].people,beforePop,`仅 ${keep} 名可迁徙成人时城 0 人口不得减少`)
      assert.equal(s2.registry.rows.length,beforeRows,`仅 ${keep} 名可迁徙成人时居民花名册不得丢失记录`)
      for(const id of allowed)assert.ok(s2.registry.rows.some(x=>x[0]===id),`居民 ${id} 不得被误注销`)
    }
  }

  // A02: 难民村选址与落地必须感知能源设施/园区/在建项目等全局占地，禁止压在既有设施上
  {
    const w=createWorld(42,now,mind),s=w.society,c=w.civ
    const p=dev.campSite(net,s,0,123,[])
    assert.notEqual(p,undefined)
    c.facilities[0].p=p
    const countBefore=s.civic.settlements.length
    const built=dev.foundRefugeeSettlement(net,s,0,2027,4,p)
    assert.equal(built,undefined,'目标地块已被能源设施占用时 foundRefugeeSettlement 必须拒绝重叠落村')
    assert.equal(s.civic.settlements.length,countBefore,'拒绝重叠落村时聚落总数不得增加')
    const alt=dev.campSite(net,s,0,123,[])
    assert.ok(alt===undefined||alt!==p,'campSite 必须避开已被能源设施占用的地块')
  }

  // A03: 贫困患者医疗救助与狱政经费不得因 office(i)===firm(i,3) 自转账而恒定失败
  {
    const w=createWorld(42,now,mind),s=w.society,b=s.civic,r=b.regions[0],tc=w.civ.towns[0]
    const o=ledger.office(0),patient=s.registry.rows.find(x=>x[3]===0&&x[5]>=0)[0]
    r.stock.药材=12;b.cash[o]=500;b.cash[ledger.person(patient)]=0
    const supplyBefore=Object.values(b.cash).reduce((n,v)=>n+v,0)
    b.supply=supplyBefore
    const cap={beds:20,staff:5,level:2,treated:0,power:true}
    const care=pop.receiveTreatment(s,0,patient,cap)
    assert.equal(care,2,'市政金库充足时贫困患者(余额 0)必须获得真实医疗救助而非自转账失败')
    assert.equal(r.stock.药材,11,'医疗救助成功必须真实消耗 1 份药材')
    assert.equal(b.cash[o],498,'医疗救助成功必须真实扣除市政金库 2 贝币')
    assert.equal(cap.treated,1,'医疗救助成功必须递增当日接诊人数')
    assert.equal(Object.values(b.cash).reduce((n,v)=>n+v,0),supplyBefore,'医疗救助后总货币量严格守恒')

    // 监狱有充足经费且不超载、有食水时，月结不得触发欠费惩罚
    tc.demo.adult=30;tc.demo.total=50;tc.stock={粮食:500,水:500}
    const oBeforePrison=b.cash[o]
    Object.assign(tc.gov.prison,{inmates:1,laborInmates:0,lifeInmates:0,security:80,hp:100,era:1})
    s.day=Math.floor(Date.UTC(2027,6,1)/dayLength);b.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.ok(tc.gov.prison.security>=80,`资金与食水充足且未超载的监狱月结安全度不得跌落，实得 ${tc.gov.prison.security}`)
    assert.ok(b.cash[o]<oBeforePrison,'正常狱政月结必须真实支付狱政经费')
    assert.equal(Object.values(b.cash).reduce((n,v)=>n+v,0),supplyBefore,'狱政付款后总货币量严格守恒')
  }

  // B02: 伪造或超额 paidCost 队列凭证必须被 validCiv 严格拦截，不得通过重复工程退款套利
  {
    const w=createWorld(42,now,mind),s=w.society,c=w.civ,tc=c.towns[0]
    const f=c.facilities.find(x=>x.town===0)
    assert.ok(f)
    tc.queue=[{id:c.nextId++,category:'facility',kind:f.kind,era:f.era,p:f.p,totalWork:1,progress:0,paidCost:{电子芯片:9999}}]
    assert.equal(civSave.validCiv(w),false,'伐木场队列塞入非法 paidCost:{电子芯片:9999} 必须被 validCiv 拒绝')
    // 合法造价的伐木场队列必须通过
    tc.queue=[{id:c.nextId++,category:'facility',kind:'woodyard',era:0,p:f.p,totalWork:4,progress:0,paidCost:{原木:6},paidCash:4}]
    assert.equal(civSave.validCiv(w),true,'合法造价的伐木场队列必须通过 validCiv')
    // 重复 id 必须拒绝
    tc.queue.push({...tc.queue[0]})
    assert.equal(civSave.validCiv(w),false,'重复项目 id 的施工队列必须被 validCiv 拒绝')
  }

  // D01: 地底材料超过城镇仓库上限(capacity)时日结不得截断销毁权威库存
  {
    const w=createWorld(42,now,mind),s=w.society,c=w.civ,tc=c.towns[0],td=w.abyss.towns[0]
    tc.demo.total=50;tc.demo.adult=24;tc.stock={};td.materials.chitin=250;td.materials.core=180;td.techEra=0
    s.civic.regions[0].companies[1].closed=true
    s.day=Math.floor(Date.UTC(2027,6,2)/dayLength);s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(td.materials.chitin,250,`工厂停业时地底甲壳权威库存不得被仓库上限截断，实得 ${td.materials.chitin}`)
    assert.equal(td.materials.core,180,`工厂停业时地底晶核权威库存不得被仓库上限截断，实得 ${td.materials.core}`)
  }
})

test('P1回归：A05军力人力硬上限/B01停业与违约禁贷/B03退款立应收/B04敌对禁运与在途统一预留/C02拆毁废墟禁刷配套率/D02断电禁冷藏/D04离岗税率与教师实核',()=>{
  const net=civ.civilization(42),civSim=deps['./worldCivSim'],ledger=deps['./worldLedger']
  const tech=deps['./worldTechnology'],tr=deps['./worldTransit'],fin=deps['./worldFinance'],prod=deps['./worldProduction']

  // A05: 成年人口为 0 / 1 / 骤降至 12 时，军队与民兵总编制必须立即严守人力硬上限，不得超编
  {
    for(const [adult,initArmy] of [[0,1],[1,1],[12,30]]){
      const w=createWorld(42,now,mind),s=w.society,b=s.civic,tc=w.civ.towns[0],o=ledger.office(0)
      b.cash[o]=500;tc.stock={粮食:500,水:500};tc.forces.rationSupply=80;tc.forces.army=initArmy
      // 真实调整户籍成年人口数量为 0 / 1 / 12（其余设为 10 岁未成年），贯穿人口普查→军力编制全链路
      let keptAdults=0
      for(const row of s.registry.rows){
        if(row[3]!==0||row[5]<0)continue
        if(keptAdults<adult){row[1]=s.day-25*365;keptAdults++}
        else row[1]=s.day-10*365
      }
      tc.demo.total=s.counts[0].people;tc.demo.adult=adult
      s.day=Math.floor(Date.UTC(2027,6,1)/dayLength);b.day=s.day
      civSim.stepCivDay(net,s,w.abyss,w)
      assert.ok(tc.forces.army+tc.forces.militia<=adult,`成年人口 ${adult} 时军队(${tc.forces.army})+民兵(${tc.forces.militia})不得超过青壮年人数`)
      if(adult===0)assert.equal(tc.forces.army+tc.forces.militia+tc.gov.police,0,'无成年人口时常备军、民兵与巡警均须归零')
    }
  }

  // B01: 银行停业或市政存在未清偿违约债券时，payRenovation/payBuildCost 均不得继续向银行发债，且正利率小额债须计息
  {
    const w=createWorld(42,now,mind),s=w.society,b=s.civic,r=b.regions[0],tc=w.civ.towns[0]
    const bk=ledger.bank(0),of=ledger.office(0)
    b.cash[bk]=500;b.cash[of]=0
    for(const j of [0,2,5])b.cash[ledger.firm(0,j)]=0
    r.companies[4].closed=true
    tc.stock={钢材:50,机械零件:20,砖瓦水泥:50,原木:50,石材:50}
    w.abyss.towns[0].techEra=4;w.abyss.towns[0].techPeak=4
    const bondsBefore=b.contracts.filter(c=>c.kind==='债券').length
    s.day=Math.floor(Date.UTC(2027,6,1)/dayLength);b.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(b.contracts.filter(c=>c.kind==='债券').length,bondsBefore,'银行停业时市政不得借发市政债/基建公债')
    // 银行恢复营业但存在一笔违约债券时，仍不得再借新债
    r.companies[4].closed=false;r.companies[4].staff=2
    b.contracts.push({id:++b.serial,town:0,kind:'债券',a:bk,b:of,sum:14,rate:4,signed:b.day-200,due:b.day-20,state:'违约'})
    const bondsAfterDefault=b.contracts.filter(c=>c.kind==='债券').length
    s.day+=7;b.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(b.contracts.filter(c=>c.kind==='债券').length,bondsAfterDefault,'存在未清偿违约债时不得继续向银行借发新债')
    // 小额正利率债券到期偿付至少计 1 贝币利息（不再向下取整为 0 白嫖无息贷）
    const wInt=createWorld(42,now,mind),sb=wInt.society.civic
    const cSmall=ledger.contract(sb,{town:0,kind:'债券',a:ledger.bank(0),b:ledger.office(0),sum:14,rate:4,due:sb.day})
    sb.cash[ledger.office(0)]=100
    const bkBefore=sb.cash[ledger.bank(0)]
    fin.financeDay(wInt.society)
    assert.equal(cSmall.state,'履行')
    assert.ok(sb.cash[ledger.bank(0)]-bkBefore>=15,`14 贝币 4% 债券到期应至少偿还 15(本14+息1)，实得 ${sb.cash[ledger.bank(0)]-bkBefore}`)
  }

  // B03: 重复工程退款时若施工方现金不足，必须生成真实应收债权合同而非仅写日志
  {
    const w=createWorld(42,now,mind),s=w.society,b=s.civic,tc=w.civ.towns[0],f=w.civ.facilities[0]
    b.cash[ledger.firm(0,1)]=3
    tc.queue=[{id:w.civ.nextId++,category:'facility',kind:f.kind,era:f.era,p:f.p,totalWork:1,progress:0,paidCost:{原木:6},paidCash:4}]
    b.regions[0].companies[1].closed=false;b.regions[0].companies[1].staff=4
    const loansBefore=b.contracts.filter(c=>c.b===ledger.firm(0,1)&&c.kind==='借贷'&&c.state==='有效').length
    s.day=Math.floor(Date.UTC(2027,6,2)/dayLength);b.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    const loansAfter=b.contracts.filter(c=>c.b===ledger.firm(0,1)&&c.kind==='借贷'&&c.state==='有效')
    assert.ok(loansAfter.length>loansBefore,'施工方余款不足以全额退还工程款时必须生成真实应收账款合同')
    assert.equal(loansAfter.at(-1).sum,1,'应收账款金额应精确等于未退余额 4-3=1')
  }

  // B04: 外交处于 rivalry 敌对状态时，worldTransit 不得向敌对城市发运大宗工业物资
  {
    const w=createWorld(42,now,mind),s=w.society,c=w.civ
    w.time=new Date(2027,5,10,5,0).getTime()
    c.relations={}
    for(let i=1;i<c.towns.length;i++)c.relations['0-'+i]={trust:0,pact:'rivalry'}
    const hub=0,reg=s.civic.regions[hub]
    Object.assign(reg.stock,{燃料:50,水:40})
    Object.assign(reg.companies[5],{closed:false,staff:3})
    reg.companies[2].closed=false
    c.towns[hub].assets={tractors:0,locomotives:0,trucks:3,machines:0,robots:0,spacecraft:0,orbitalCollectors:0}
    c.towns[hub].assetOps={brokenTractors:0,brokenLocomotives:0,brokenTrucks:0,brokenMachines:0,brokenRobots:0,brokenSpacecraft:0,activeTractors:0,activeLocomotives:0,activeTrucks:3,activeMachines:0,activeRobots:0,activeSpacecraft:0,drivers:3,agroCrew:0,techCrew:0}
    s.civic.lines=[];c.railways=[]
    for(const t of c.towns)t.stock.煤炭=0
    c.towns[hub].stock.煤炭=100
    tr.transportHour(w,net)
    const rivalBulk=s.civic.lines.filter(x=>x.from===hub&&x.bulk&&Object.keys(x.bulk).length>0)
    assert.equal(rivalBulk.length,0,`外交处于 rivalry 敌对状态时不得发运大宗工业物资，实发 ${JSON.stringify(rivalBulk.map(l=>[l.to,l.bulk]))}`)
  }

  // C02: 拆除或损毁落后建筑变成废墟/空城时，eraReadiness 不得把空分母当作 100% 配套达标
  {
    const w=createWorld(42,now,mind),s=w.society,td=w.abyss.towns[1],tc=w.civ.towns[1]
    td.techEra=2;td.techPeak=2
    const plan=net.layout.districts[1],city=s.counts[1].city
    city.ruins={};city.kinds={}
    for(let k=0;k<city.levels.length;k++)city.ruins[String(k)]=0
    tc.powerGen=50
    const res=tech.eraReadiness(net,s,td,w.civ)
    assert.equal(res.ok,false,'全城建筑化为废墟时 eraReadiness 不得因空分母而判定配套达标')
    assert.equal(res.code,'build')
  }

  // D02: 无实发电(powerGen=0)仅靠残留 1 单位电力库存不得长期享受冷链减腐效果
  {
    const w=createWorld(42,now,mind),s=w.society,tc=w.civ.towns[0]
    w.abyss.towns[0].techEra=3;tc.powerGen=0;tc.powerDemand=80;tc.powerDeficit=80
    tc.stock={鲜鱼:100,电力:1,原木:100,石材:100}
    w.civ.facilities=w.civ.facilities.filter(f=>f.town!==0)
    w.civ.zones=w.civ.zones.filter(z=>z.town!==0)
    s.day=Math.floor(Date.UTC(2027,6,2)/dayLength);s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.ok((tc.stock.鲜鱼??0)<=92,`无实发电仅残留 1 电时鲜鱼必须按常温腐败(-10)，而非冷链(-3)，实余 ${tc.stock.鲜鱼}`)
  }

  // D04: 离线教育要求城内有真实在岗公共教育部门教师/高学历教员（全员无教师且低学历时不得凭空涨学历），且离岗结薪与 taxRate 一致
  {
    const w=createWorld(42,now,mind),s=w.society,b=s.civic,r0=b.regions[0]
    s.counts[0].city.extra=[{p:net.towns[0].p+12,kind:'学校',level:1}]
    r0.companies[3].closed=false;r0.companies[3].staff=2
    delete b.attendance
    // 起始日设为 2027-01-01，城 0 全部成年人休病假不在岗且学历归零（无任何在岗健康教师或合格公共教员）
    s.day=Math.floor(Date.UTC(2027,0,1)/dayLength);b.day=s.day
    const kids=[]
    for(const [slot,row] of s.registry.rows.entries()){
      if(row[3]!==0||row[5]<0)continue
      if(kids.length<6){row[1]=s.day-10*365;row[5]=0;b.workers[row[0]][0]=-1;b.workers[row[0]][2]=0;kids.push(row)}
      else{row[5]=s.day+400;b.workers[row[0]][0]=0;b.workers[row[0]][2]=0}
    }
    for(let m=1;m<=12;m++){
      s.day=Math.floor(Date.UTC(2027,m,1)/dayLength);b.day=s.day
      prod.produceDay(net,s,0,1,true,2,0,0,12)
    }
    const gainedNoTeacher=kids.reduce((n,k)=>n+b.workers[k[0]][2],0)
    assert.equal(gainedNoTeacher,0,'城内无在岗健康教师或合格公共教育人员时，离线教育不得凭空增长儿童学历')
    // 验证 D06 结构化瓶颈诊断接口
    const diag=civSim.diagnoseTownBottlenecks(net,s,w.abyss,w.civ,0)
    assert.equal(diag.town,0)
    assert.equal(typeof diag.treasury,'number')
    assert.ok(Array.isArray(diag.scarcestGoods))
  }
})

test('二轮审查回归：R01废墟防重叠/R02双电厂竣工一致性/R03企业联建原路退款/R04合同满额待结追偿/R05迁徙自预留放行/R06足额零借款/R07维修人力统一/R08家养牧场实耗冷链/L02铁路次选',()=>{
  const net=civ.civilization(42),civSim=deps['./worldCivSim'],ledger=deps['./worldLedger']
  const dev=deps['./worldDevelopment'],animals=deps['./worldAnimals'],civSave=deps['./worldCivSave']

  // R01: hp=0 能源设施废墟仍保留占地，禁止在其同格建村；若旧档已有重叠也不得原位复活压住新村
  {
    const w=createWorld(42,now,mind),s=w.society,c=w.civ,t=c.towns[0]
    const p=dev.campSite(net,s,0,123,[],w)
    assert.notEqual(p,undefined)
    const f=c.facilities[0]
    f.p=p;f.hp=0
    const beforeN=s.civic.settlements.length
    const built=dev.foundRefugeeSettlement(net,s,0,2027,4,p,w)
    assert.equal(built,undefined,'hp=0 未清场的能源设施废墟仍须保留占地，禁止在其上新建村落')
    assert.equal(s.civic.settlements.length,beforeN)
    // 即使旧档里人为存在同格冲突，月度结算也不得把 hp=0 废墟原地复活与新村重叠
    s.civic.settlements.push({id:99,town:0,p,year:2027,homes:1,empty:0,spur:[p],yards:[p],name:'旧档村',people:4,kinds:['民居'],refugee:true,wall:6,techEra:0,alert:0,underSiege:false,fallen:false,raidsRepelled:0})
    t.stock={原木:80,石材:80,基础工具:20,砖瓦水泥:50,钢材:50}
    s.day=Math.floor(Date.UTC(2027,6,1)/dayLength);s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(f.hp,0,'同格已被既有村落占用时，废墟不得原位复活导致建筑重叠')
  }

  // R02 & R03: 缺电时第二座同类火电厂应正常竣工（不再立项批准却完工被拒）；若因满额真实取消，企业联建款须原路退回商行而非公署
  {
    const w=createWorld(42,now,mind),s=w.society,c=w.civ,t=c.towns[0],b=s.civic
    w.abyss.towns[0].techEra=3;c.day=14
    c.facilities=[{id:999,town:0,kind:'thermal_plant',p:net.towns[0].p+25,era:3,hp:100,active:true}]
    t.powerDeficit=90;t.powerGen=0;t.powerDemand=90;t.stock={钢材:50,砖瓦水泥:50,煤炭:50,原木:50,石材:50}
    b.cash.f0_3=0;b.cash.f0_2=500;b.regions[0].companies[2].closed=false
    b.regions[0].companies[1].staff=5;b.regions[0].companies[1].closed=false
    s.day=Math.floor(Date.UTC(2027,6,1)/dayLength);b.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.ok(t.queue?.some(q=>q.kind==='thermal_plant'),'缺电且仅有 1 座火电厂时应成功立项第 2 座火电厂')
    assert.equal(t.queue.find(q=>q.kind==='thermal_plant').paidPayer,'f0_2','企业联建立项必须记录真实付款账户 f0_2')
    for(let d=0;d<20&&t.queue?.length;d++){
      s.day++;b.day=s.day
      civSim.stepCivDay(net,s,w.abyss,w)
    }
    assert.equal(c.facilities.filter(f=>f.town===0&&f.kind==='thermal_plant'&&f.hp>0).length,2,'第 2 座火电厂竣工时应正常落成投产，不得与立项规则冲突而取消')
    // 构造已有 2 座满额火电厂后强制取消第 3 座由 f0_2 付款的工程：退款必须原路退回 f0_2，公署 f0_3 不得渔利
    b.cash.f0_3=0;b.cash.f0_2=400;b.cash.f0_1=200
    const f2Before=b.cash.f0_2,f3Before=b.cash.f0_3
    t.queue=[{id:c.nextId++,category:'facility',kind:'thermal_plant',era:3,p:net.towns[0].p+30,totalWork:1,progress:0,paidCost:{砖瓦水泥:10,钢材:8},paidCash:22,paidPayer:'f0_2'}]
    s.day++;b.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(b.cash.f0_2,f2Before+22,'企业联建工程取消时实付经费必须原路退回商行 f0_2')
    assert.equal(b.cash.f0_3,f3Before,'企业联建工程退款不得误入公署 f0_3')
    assert.ok(civSave.validCiv(w),'含 paidPayer 的队列与完工存档须通过 validCiv')
  }

  // R04: 合同满额(180份全有效)且施工方无现金时，退款追偿不得蒸发，须落入持久化待结队列并可随后续资金/空位清偿
  {
    const w=createWorld(42,now,mind),s=w.society,b=s.civic,c=w.civ,t=c.towns[0]
    b.cash.f0_1=0;b.cash.f0_2=500
    while(b.contracts.length<180)ledger.contract(b,{town:0,kind:'借贷',a:'f0_4',b:'f0_2',due:b.day+90,rate:2,sum:1})
    c.facilities=[
      {id:901,town:0,kind:'thermal_plant',p:net.towns[0].p+22,era:3,hp:100,active:true},
      {id:902,town:0,kind:'thermal_plant',p:net.towns[0].p+30,era:3,hp:100,active:true}
    ]
    t.queue=[{id:c.nextId++,category:'facility',kind:'thermal_plant',era:3,p:net.towns[0].p+35,totalWork:1,progress:0,paidCost:{砖瓦水泥:10,钢材:8},paidCash:22,paidPayer:'f0_2'}]
    b.regions[0].companies[1].closed=false;b.regions[0].companies[1].staff=4
    s.day=Math.floor(Date.UTC(2027,6,2)/dayLength);b.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.ok((t.pendingRefunds?.length??0)>=1,'合同池满 180 份且施工方无现金时，未退余款必须持久化进入 pendingRefunds 不得蒸发')
    assert.equal(t.pendingRefunds[0].amount,22)
    assert.equal(t.pendingRefunds[0].payer,'f0_2')
    assert.ok(civSave.validCiv(w),'含 pendingRefunds 的存档必须通过 validCiv')
    // 次日施工方入账 30 后应自动清偿该笔待结退款给 f0_2
    b.cash.f0_1=30
    const f2Before=b.cash.f0_2
    s.day++;b.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(b.cash.f0_2,f2Before+22,'施工方恢复资金后必须自动清偿 pendingRefunds 给原付款方 f0_2')
    assert.equal(t.pendingRefunds?.length??0,0,'清偿完毕后 pendingRefunds 必须清空防重复退款')
  }

  // R05: 迁徙队抵达自己预留的 toP 时，不得被自身预留挡住而瞬移到另一格建村
  {
    const w=createWorld(42,now,mind),s=w.society,c=w.civ,t=c.towns[0],b=s.civic
    t.stock={粮食:80,水:80};t.demo.total=s.counts[0].people+15;t.demo.adult=30
    // 构造一次合法出发并到达原预留点
    const hazards=w.abyss.sites.filter(st=>st.surface).map(st=>st.p)
    const goal=dev.campSite(net,s,0,c.day,hazards,w)
    assert.notEqual(goal,undefined)
    const u={id:c.nextId++,kind:'refugee',name:'迁徙队',faction:'civil',town:0,mission:'migrate',era:0,settlers:6,
      fromP:net.towns[0].p,toP:goal,p:goal,progress:1,speed:0.1,strength:22,maxStrength:22,morale:68,armed:2,vehicles:0,supplies:80,fuel:0,state:'moving',bornAt:now}
    c.units.push(u)
    const count=b.settlements.length
    civSim.stepCivRealtime(w,net,1000,now+1000)
    assert.equal(b.settlements.length,count+1)
    assert.equal(b.settlements.at(-1).p,goal,'迁徙队抵达无外部冲突的预留地块时，必须在原预留坐标落村而非被自身预留阻挡')
  }

  // R06: 公款恰好等于工程款(22)时应直接足额支付，不得多余借出 1 贝币小额债券
  {
    // R06: 城 1 公款恰好等于火电厂造价(22)时直接足额支付，零基建公债、零小额债券
    const w=createWorld(42,now,mind),s=w.society,b=s.civic,t=w.civ.towns[1]
    b.cash.f1_3=22;b.cash.f1_4=500;b.regions[1].companies[4].closed=false
    for(const j of [0,2,5])b.cash['f1_'+j]=10
    b.contracts=[];t.stock={砖瓦水泥:10,钢材:8,煤炭:50}
    w.abyss.towns[1].techEra=3
    t.powerDeficit=80;t.powerDemand=80;t.powerGen=0
    w.civ.facilities=w.civ.facilities.filter(f=>f.town!==1)
    let d7=Math.floor(Date.UTC(2027,6,2)/dayLength)
    while(d7%7!==0)d7++
    s.day=d7;b.day=d7
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.ok(t.queue?.some(q=>q.kind==='thermal_plant'),'公款恰为 22 时应能直接立项 22 贝币火电厂')
    assert.equal(b.contracts.filter(x=>x.kind==='债券'&&x.town===1).length,0,'公款恰好足额时不得多此一举向银行借出 1 贝币小额债券')
    assert.equal(b.cash.f1_3,0,'足额付款后公署余额应恰好归零而非留 1 贝币并发 1 贝币债')
  }

  // R07: 工厂停业、在岗 0 人且公款 0 时，月度不得绕过人力与经费约束自动把受损设施修满
  {
    const w=createWorld(42,now,mind),s=w.society,c=w.civ,t=c.towns[0]
    t.stock={原木:90,石材:90,基础工具:90,砖瓦水泥:50,钢材:50}
    const f=c.facilities[0];f.hp=10
    Object.assign(s.civic.regions[0].companies[1],{closed:true,staff:0})
    s.civic.cash.f0_3=0
    for(const j of [0,2,5])s.civic.cash['f0_'+j]=0
    s.day=Math.floor(Date.UTC(2027,6,1)/dayLength);s.civic.day=s.day
    civSim.stepCivDay(net,s,w.abyss,w)
    assert.equal(f.hp,10,'工厂停业、无施工人员且无资金时，设施耐久不得绕过人力/经费限制自动修复')
  }

  // R08: 非冬季无发电仅残留 1 单位电量时，桌宠家养牧场鲜肉不得白嫖永久冷链保鲜
  {
    const w0=createWorld(42,now,mind),w1=createWorld(42,now,mind),w2=createWorld(42,now,mind)
    w0.built=[];w0.animals={livestock:[],meat:120};w0.civ.towns[0].stock.电力=0;w0.civ.towns[0].powerGen=0
    w1.built=[];w1.animals={livestock:[],meat:120};w1.civ.towns[0].stock.电力=1;w1.civ.towns[0].powerGen=0
    w2.built=[];w2.animals={livestock:[],meat:120};w2.civ.towns[0].stock.电力=20;w2.civ.towns[0].powerGen=40
    animals.stepRanchDay(w0,now,1)
    animals.stepRanchDay(w1,now,1)
    animals.stepRanchDay(w2,now,1)
    assert.equal(w1.animals.meat,w0.animals.meat,'非冬季仅 1 单位余电且无实发电时家养鲜肉须按常温损耗，不得白嫖冷链')
    assert.ok(w2.animals.meat>w0.animals.meat&&w2.civ.towns[0].stock.电力===19,'有真实供电/足额储电时家养鲜肉冷藏须实际扣除 1 单位电力')
  }

  // L02: 首选最长铁路线路造价超预算时，AI 必须继续尝试次选可负担线路，不能只看 railCands[0] 就直接放弃
  {
    const w=createWorld(42,now,mind),s=w.society,b=s.civic,c=w.civ
    const hub=5,tc=c.towns[hub]
    w.abyss.towns[hub].techEra=3;w.abyss.towns[hub].techPeak=3
    tc.assets={tractors:0,locomotives:2,trucks:0,machines:2,robots:0,spacecraft:0,orbitalCollectors:0}
    tc.assetOps={brokenTractors:0,brokenLocomotives:0,brokenTrucks:0,brokenMachines:0,brokenRobots:0,brokenSpacecraft:0,activeTractors:0,activeLocomotives:2,activeTrucks:0,activeMachines:2,activeRobots:0,activeSpacecraft:0,drivers:2,agroCrew:0,techCrew:4}
    // 找城 5 相邻的非海路边，把排序第一的邻城设为敌对(rivalry)，验证 AI 自动转选次选邻城开工蒸汽铁路
    const adj=net.links.map((l,idx)=>({l,idx})).filter(({l})=>!l.sea&&(l.a===hub||l.b===hub))
    if(adj.length>=2){
      adj.sort((x,y)=>{
        const ox=x.l.a===hub?x.l.b:x.l.a,oy=y.l.a===hub?y.l.b:y.l.a
        return (s.counts[oy].people+net.towns[oy].ore*80)-(s.counts[ox].people+net.towns[ox].ore*80)
      })
      const firstOther=adj[0].l.a===hub?adj[0].l.b:adj[0].l.a
      const rk=hub<firstOther?`${hub}-${firstOther}`:`${firstOther}-${hub}`
      c.relations={[rk]:{trust:0,pact:'rivalry'}}
      tc.stock.钢材=40;tc.stock.原木=40;b.cash[ledger.office(hub)]=200
      s.day=Math.floor(Date.UTC(2027,6,1)/dayLength);b.day=s.day
      civSim.stepCivDay(net,s,w.abyss,w)
      assert.ok(tc.queue?.some(q=>q.category==='rail'&&q.targetId!==adj[0].idx),'首选线路不可行时铁路 AI 必须继续尝试次选可行线路并成功立项')
    }
  }
  function c_town(w){return w.civ.towns[0]}
})

test('现实经济重构回归：分时代币制/物理单位/RMB购买力与动态工程造价/复式记账与资产负债恒等/破产复苏/危机冲击/旧档一次性迁移/三端溢出拦截',()=>{
  const net=civ.civilization(42),civSim=deps['./worldCivSim'],civSave=deps['./worldCivSave'],econMod=deps['./worldEconomy']

  // 1. 分时代币制（0-6时代）、物理单位、万/亿/万亿格式化
  assert.equal(econMod.currencyByEra.length,7)
  assert.match(econMod.currencyByEra[0].regimeName,/以物易物|贝壳/)
  assert.match(econMod.currencyByEra[1].regimeName,/铜钱|碎银/)
  assert.match(econMod.currencyByEra[4].regimeName,/现代信用法币/)
  assert.match(econMod.currencyByEra[5].regimeName,/数字货币/)
  assert.match(econMod.currencyByEra[6].regimeName,/星际/)
  assert.equal(econMod.formatMoney(8500,4),'¥8,500元')
  assert.equal(econMod.formatMoney(125000,4),'¥12.50万元')
  assert.equal(econMod.formatMoney(350_000_000,4),'¥3.50亿元')
  assert.equal(econMod.formatMoney(2_400_000_000_000,4),'¥2.40万亿元')
  assert.equal(econMod.resourceUnits.粮食.unit,'吨')
  assert.equal(econMod.resourceUnits.电力.unit,'千瓦时')
  assert.equal(econMod.resourceUnits.燃油.unit,'升')
  assert.equal(econMod.resourceUnits.肉类.unit,'公斤')
  assert.match(econMod.formatResourceQty('电力',12),/千瓦时/)

  // 2. 现代(时代4)真实 RMB 购买力规模、动态基建造价与宏观-微观双层不重复计数
  const w=createWorld(42,now,mind),s=w.society,c=w.civ,t0=c.towns[0]
  w.abyss.towns[0].techEra=4;w.abyss.towns[0].techPeak=4
  t0.demo.capacity=4000;t0.foodOutput=180;t0.livestockOutput=80;t0.powerGen=240;t0.stock.粮食=200;t0.stock.电力=180
  delete t0.econ
  delete c.econVersion
  // 旧存档缺少 econ 与 econVersion 必须 100% 通过校验（零旧档破坏）
  assert.equal(civSave.validCiv(w),true,'不含 econ 的旧存档必须完全通过存档校验')
  // ensureCiv 触发一次性确定性迁移
  civSim.ensureCiv(w)
  assert.equal(c.econVersion,1)
  assert.ok(t0.econ,'旧存档加载后必须完成一次性经济数据迁移')
  assert.equal(t0.econ.currencyEra,4)
  assert.ok(t0.econ.avgWageMonthly>=4000&&t0.econ.avgWageMonthly<=35000,'现代居民月薪应在现实数千至数万元区间')
  assert.ok(t0.econ.macroPop>=t0.demo.total&&t0.econ.macroPop>=s.counts[0].people&&t0.econ.macroPop>=10000,'现代城市在实有粮食/供电与住宅支撑下宏观人口应同步扩大且不低于微观居民数')
  assert.ok(t0.econ.gdpAnnual>=1_000_000_000,'现代城市年 GDP 应达到数十亿以上现实规模')
  assert.ok(t0.econ.firms.some(f=>f.fixedAssets+f.cash+f.inventoryVal>=10_000_000),'现代企业资产应达到数千万至百亿元现实规模')
  for(const f of t0.econ.firms){
    assert.equal(f.equity,f.cash+f.inventoryVal+f.fixedAssets-f.debt,'六大行业资产负债表须严格恒等: equity = cash + inv + fixed - debt')
  }
  const budgets=econMod.previewTownInfraBudgets(t0.econ,4)
  assert.ok(budgets.powerPlant.totalCost>=10_000_000&&budgets.powerPlant.landCost>0&&budgets.powerPlant.laborCost>0&&budgets.powerPlant.materialCost>0,'核电/火电厂造价须由材料/人工/土地/设备动态计算达到现实规模')
  const shortRail=econMod.estimateProjectCostYuan(t0.econ,4,{category:'rail',kind:'electric',cost:{钢材:8,铜材线缆:6},days:24,distanceKm:10})
  const longRail=econMod.estimateProjectCostYuan(t0.econ,4,{category:'rail',kind:'electric',cost:{钢材:8,铜材线缆:6},days:48,distanceKm:60})
  assert.ok(longRail.totalCost>shortRail.totalCost&&longRail.logisticsCost>shortRail.logisticsCost&&longRail.landCost>shortRail.landCost,'更长运距与工期的铁路造价必须动态高于短距离工程')
  const resSamples=econMod.sampleResidentEconomics(s,c,0,6)
  assert.ok(resSamples.length>0&&resSamples.length<=s.counts[0].people&&resSamples.every(r=>r.personalAssets>0),'可见具名居民月薪与个人资产映射须真实且不重复统计人口')

  // 3. 时代币制演进 + 危机冲击(停电+围城+缺粮)导致通胀/失业/赤字上升 + 破产坏账核销与灾后复产复苏
  const prevCpi=t0.econ.cpi
  const firmInd=t0.econ.firms[1]
  firmInd.cash=0;firmInd.debt=Math.round(firmInd.fixedAssets*0.95+firmInd.inventoryVal+50_000_000)
  econMod.syncTownEconAggregates(t0.econ)
  t0.stock.粮食=0;t0.stock.煤炭=0;t0.stock.电力=0;t0.powerDemand=120;t0.powerDeficit=120
  w.abyss.towns[0].underSiege=true
  s.civic.regions[0].food={...(s.civic.regions[0].food??{}),pressure:35}
  for(let m=0;m<4;m++){
    c.day+=30
    econMod.stepTownEconomyMonth(net,s,w.abyss,c,t0,0)
  }
  assert.ok(t0.econ.cpi>prevCpi,'停电、围城与缺粮冲击必须推高 CPI 物价')
  assert.ok(t0.econ.firms[1].bankrupt&&t0.econ.writeOffs>0,'资不抵债企业必须触发正式破产并产生坏账核销记账')
  assert.ok(t0.econ.ledger.some(e=>e[1]==='writeoff'),'破产核销必须进入复式会计流水')
  // 解除危机后银行重整放贷复产 + 晋升时代 5 触发数字货币发行记账
  w.abyss.towns[0].underSiege=false
  w.abyss.towns[0].techEra=5
  t0.stock.粮食=200;t0.stock.煤炭=200;t0.stock.电力=200;t0.powerDeficit=0
  s.civic.regions[0].food={...(s.civic.regions[0].food??{}),pressure:0}
  s.civic.regions[0].companies[1].closed=false
  t0.econ.treasury=Math.max(t0.econ.treasury,500_000_000)
  for(let m=0;m<3;m++){
    c.day+=30
    econMod.stepTownEconomyMonth(net,s,w.abyss,c,t0,0)
  }
  assert.equal(t0.econ.currencyEra,5,'时代升级后币制必须自动演进到数字货币')
  assert.equal(t0.econ.firms[1].bankrupt,false,'危机解除且流动性恢复后破产行业应能完成重组复产')
  assert.ok(t0.econ.ledger.some(e=>e[1]==='issue')&&t0.econ.ledger.some(e=>e[1]==='loan'),'货币发行与贷款重组必须有完整会计记录')
  assert.equal(civSave.validCiv(w),true,'危机与复苏后的经济状态必须完整通过存档校验')

  // 4. 校验安全边界：篡改资产负债恒等或超过 1e15 溢出上限必须被拦截
  const badEq=structuredClone(w)
  badEq.civ.towns[0].econ.firms[0].equity+=1
  assert.equal(civSave.validCiv(badEq),false,'篡改企业资产负债恒等式必须被拦截')
  const badOverflow=structuredClone(w)
  badOverflow.civ.towns[0].econ.gdpAnnual=econMod.MAX_ECON_MONEY+1
  assert.equal(civSave.validCiv(badOverflow),false,'超过安全整数上限 1e15 的金额必须被拦截防溢出')
})

test('经济专项审查回归：E01权威国库联动/E02重整对手分录/E03分红入户/E04全账跨户校验/E05空城零营收/E06停业零营收/E07物流复工/E08宏观人口物理联动/E09CPI满12月同比/E10真实交割净出口',()=>{
  const net=civ.civilization(42),civSim=deps['./worldCivSim'],civSave=deps['./worldCivSave'],econMod=deps['./worldEconomy'],ledger=deps['./worldLedger'],fin=deps['./worldFinance']
  const base=createWorld(42,now,mind)
  econMod.ensureWorldEconomy(net,base.society,base.abyss,base.civ)

  // E01: 权威国库与实际工程付款严格联动（4组对照 + 退款回账）
  {
    const runCase=(treasury,cash)=>{
      const x=structuredClone(base),t=x.civ.towns[0],b=x.society.civic
      t.econ.treasury=treasury
      b.regions[0].companies[4].closed=true
      for(const k of [0,2,5])b.cash[ledger.firm(0,k)]=0
      b.cash[ledger.office(0)]=cash
      t.stock={钢材:8,砖瓦水泥:10}
      const out={}
      const ok=civSim.payBuildCost(x.society,0,t.stock,{钢材:8,砖瓦水泥:10},22,out,x.civ)
      return {ok,treasury:t.econ.treasury,cash:b.cash[ledger.office(0)],firmCash:t.econ.firms[1].cash,ledger:t.econ.ledger,out,econ:t.econ}
    }
    const c00=runCase(0,0)
    assert.equal(c00.ok,false,'E01: 宏观与微观均无资金时必须拒付')
    const c10=runCase(1_000_000_000_000,0)
    assert.equal(c10.ok,true,'E01: 万亿国库足额时必须允许直接支付工程款')
    assert.ok(c10.treasury<1_000_000_000_000,'E01: 支付工程款后国库余额必须真实扣减')
    assert.ok(c10.ledger.some(e=>e[1]==='project'),'E01: 工程付款必须在总账留下可追溯凭证')
    assert.equal(econMod.validTownEconomy(c10.econ),true,'E01: 工程付款后经济账本须满足全部恒等式')
    const c01=runCase(0,100)
    assert.equal(c01.ok,false,'E01: 权威国库归零时不得绕过国库直接用小额公署余额付款')
    assert.equal(c01.cash,100,'E01: 拒付后公署余额不得被扣除')
    const c11=runCase(1_000_000_000_000,100)
    assert.equal(c11.ok,true,'E01: 双层均有预算时须同步实扣')
    assert.equal(c11.cash,78,'E01: 微观账本须扣除 22')
    assert.ok(c11.treasury<1_000_000_000_000,'E01: 宏观国库须按同一凭证同步扣除对应人民币金额')
  }

  // E02: 破产重整必须有严格对手分录（银行停业走财政注资，无出资方则重整失败，银行营业走等额借贷）
  {
    // 2a: 银行停业 + 财政有钱 -> 走财政注资（扣减国库、不增假贷款、不记 loan）
    const x=structuredClone(base),t=x.civ.towns[0],r=x.society.civic.regions[0],f=t.econ.firms[1]
    f.bankrupt=true;f.cash=0;f.debt=0;f.equity=f.inventoryVal+f.fixedAssets
    t.econ.bankLoans=t.econ.firms.reduce((n,u)=>n+u.debt,0)
    t.econ.treasury=100_000_000;r.companies[1].closed=false;r.companies[1].staff=4;r.companies[4].closed=true
    r.upkeep.blackout=false;t.powerDeficit=0;x.abyss.towns[0].alert=0
    const trBefore=t.econ.treasury
    econMod.stepTownEconomyMonth(net,x.society,x.abyss,x.civ,t,0)
    assert.equal(f.bankrupt,false,'E02a: 银行停业但财政有充足国库时可由财政注资重整')
    assert.equal(f.debt,0,'E02a: 财政注资重整不得凭空生成银行负债')
    assert.ok(t.econ.treasury<trBefore,'E02a: 财政注资必须真实扣减财政国库')
    assert.equal(t.econ.ledger.some(e=>e[1]==='loan'&&e[5].includes('重整')),false,'E02a: 银行停业时绝不得登记商业银行重整贷款')
    assert.equal(econMod.validTownEconomy(t.econ),true)

    // 2b: 银行停业且财政归零 -> 无出资方，重整必须失败
    const xNo=structuredClone(base),tNo=xNo.civ.towns[0],rNo=xNo.society.civic.regions[0],fNo=tNo.econ.firms[1]
    fNo.bankrupt=true;fNo.cash=0;fNo.debt=0;fNo.equity=fNo.inventoryVal+fNo.fixedAssets
    tNo.econ.bankLoans=tNo.econ.firms.reduce((n,u)=>n+u.debt,0)
    tNo.econ.treasury=0;rNo.companies[1].closed=false;rNo.companies[1].staff=4;rNo.companies[4].closed=true
    rNo.upkeep.blackout=false;tNo.powerDeficit=0;xNo.abyss.towns[0].alert=0
    econMod.stepTownEconomyMonth(net,xNo.society,xNo.abyss,xNo.civ,tNo,0)
    assert.equal(fNo.bankrupt,true,'E02b: 银行停业且国库归零时无合法出资方，不得凭空重整')
    assert.equal(fNo.cash,0,'E02b: 重整失败时企业现金须仍为 0')

    // 2c: 银行营业 -> 重整贷款金额与新增负债、新增现金严格 1:1 相等（零凭空净资产）
    const xBk=structuredClone(base),tBk=xBk.civ.towns[0],rBk=xBk.society.civic.regions[0],fBk=tBk.econ.firms[1]
    fBk.bankrupt=true;fBk.cash=0;fBk.debt=0;fBk.equity=fBk.inventoryVal+fBk.fixedAssets
    tBk.econ.bankLoans=tBk.econ.firms.reduce((n,u)=>n+u.debt,0)
    tBk.econ.treasury=0;rBk.companies[1].closed=false;rBk.companies[1].staff=4;rBk.companies[4].closed=false;rBk.companies[4].staff=2
    rBk.upkeep.blackout=false;tBk.powerDeficit=0;xBk.abyss.towns[0].alert=0
    econMod.stepTownEconomyMonth(net,xBk.society,xBk.abyss,xBk.civ,tBk,0)
    assert.equal(fBk.bankrupt,false,'E02c: 银行正常营业时应放贷重整')
    assert.equal(fBk.cash,fBk.debt,'E02c: 贷款重整新增现金必须与新增债务严格 1:1 相等，禁止凭空多出净资产')
    const loanEntry=tBk.econ.ledger.find(e=>e[1]==='loan'&&e[5].includes('重整'))
    assert.ok(loanEntry&&loanEntry[4]===fBk.debt,'E02c: 重整贷款分录金额必须与实际新增债务一致')
  }

  // E03: 企业分红必须真实流入持股家庭与分红税国库，并记入总账流水（不得凭空乘 0.92 蒸发）
  {
    const runDiv=(delta)=>{
      const x=structuredClone(base),e0=x.civ.towns[0].econ,f=e0.firms[1]
      f.cash=100_000_000+delta;f.debt=0;f.equity=f.cash+f.inventoryVal+f.fixedAssets
      e0.bankLoans=e0.firms.reduce((n,u)=>n+u.debt,0)
      econMod.stepTownEconomyMonth(net,x.society,x.abyss,x.civ,x.civ.towns[0],0)
      return {cash:f.cash,tiers:e0.householdTiers,treasury:e0.treasury,divLogs:e0.ledger.filter(j=>j[5].includes('分红'))}
    }
    const d0=runDiv(0),d1=runDiv(100_000_000)
    assert.ok(d1.divLogs.length>0,'E03: 超额现金分红必须有明确分红会计流水')
    assert.ok(d1.tiers[2]>d0.tiers[2]||d1.tiers[1]>d0.tiers[1],'E03: 多派发的分红必须真实进入持股家庭账户，不得凭空蒸发')
    assert.ok(d1.treasury>d0.treasury,'E03: 分红股息税必须真实进入财政国库')
  }

  // E04: 全账跨账户一致性校验（bankLoans / fiscalDeficit / m2 / bankDeposits）
  {
    const x=structuredClone(base),e=x.civ.towns[0].econ
    econMod.stepTownEconomyMonth(net,x.society,x.abyss,x.civ,x.civ.towns[0],0)
    assert.equal(econMod.validTownEconomy(e),true,'E04: 正常月结后经济数据必须通过全账校验')
    const badLoan=structuredClone(e);badLoan.bankLoans=0
    assert.equal(econMod.validTownEconomy(badLoan),false,'E04: 篡改 bankLoans 与企业负债合计不符必须被拦截')
    const badDef=structuredClone(e);badDef.fiscalDeficit=99999999
    assert.equal(econMod.validTownEconomy(badDef),false,'E04: 篡改 fiscalDeficit 与收支差额不符必须被拦截')
    const badM2=structuredClone(e);badM2.m2=0
    assert.equal(econMod.validTownEconomy(badM2),false,'E04: 篡改 m2 与存款+基础货币口径不符必须被拦截')
    const badDep=structuredClone(e);badDep.bankDeposits=0
    assert.equal(econMod.validTownEconomy(badDep),false,'E04: bankDeposits 小于企业现金总额必须被拦截')
  }

  // E05: 无人空城严禁产生本地工资、营业收入与本地税收
  {
    const x=structuredClone(base),t=x.civ.towns[0],r=x.society.civic.regions[0]
    x.society.counts[0].people=0;t.demo.total=0;t.demo.adult=0;x.abyss.towns[0].fallen=true
    for(const co of r.companies){co.closed=true;co.staff=0}
    econMod.stepTownEconomyMonth(net,x.society,x.abyss,x.civ,t,0)
    assert.equal(t.econ.macroPop,0,'E05: 空城宏观人口必须为 0')
    assert.equal(t.econ.firms[1].revenue,0,'E05: 空城工业营收必须为 0')
    assert.equal(t.econ.fiscalRevenue,0,'E05: 空城财政税收必须为 0')
    assert.equal(t.econ.gdpAnnual,0,'E05: 空城年 GDP 必须为 0')
    assert.equal(econMod.validTownEconomy(t.econ),true,'E05: 空城账本须继续满足跨户校验')
  }

  // E06: 微观全部停业的企业月营收必须为 0（不可乘 0.45 伪造营业收入）
  {
    const x=structuredClone(base),t=x.civ.towns[0],r=x.society.civic.regions[0]
    for(const co of r.companies){co.closed=true;co.staff=0}
    econMod.stepTownEconomyMonth(net,x.society,x.abyss,x.civ,t,0)
    assert.equal(t.econ.firms[1].revenue,0,'E06: 微观停业工业企业不得产生虚假月营业收入')
    assert.ok(t.econ.unemploymentBps>=8000,'E06: 全城企业停业时失业率必须如实飙升')
    const samples=econMod.sampleResidentEconomics(x.society,x.civ,0,6)
    assert.ok(samples.every(sr=>sr.monthlyWage===0),'E06: 雇主已停业时抽样居民月薪须为 0')
  }

  // E07: 居民城公署余额仅 1 但银行或姐妹企业富余时，停业的交通物流企业(companies[5])可通过市场重整/收购复工
  {
    const x=structuredClone(base),b=x.society.civic,r=b.regions[0]
    r.companies[5].closed=true;r.companies[5].staff=0
    b.cash[ledger.office(0)]=1
    b.cash[ledger.firm(0,5)]=0
    b.cash[ledger.firm(0,2)]=400
    b.titles['equipment0_5']=ledger.title(ledger.bank(0))
    const supBefore=Object.values(b.cash).reduce((n,v)=>n+v,0)
    b.supply=supBefore
    fin.financeMonth(net,x.society,0,12)
    assert.equal(r.companies[5].closed,false,'E07: 公署缺钱但姐妹商行/银行富余且有居民城时，停业交通物流企业应能完成收购或重整复工')
    assert.equal(Object.values(b.cash).reduce((n,v)=>n+v,0),supBefore,'E07: 企业收购复工过程微观货币总量必须严格守恒')
  }

  // E08: 宏观人口受物理粮食/供电/住宅承载力共同约束（杜绝 131 人小城膨胀到 1200 万）且消耗真实资源
  {
    const x=structuredClone(base),t=x.civ.towns[0]
    x.abyss.towns[0].techEra=4;t.demo.capacity=2000;t.foodOutput=20;t.livestockOutput=10;t.powerGen=40;t.stock.粮食=50;t.stock.电力=40
    econMod.stepTownEconomyMonth(net,x.society,x.abyss,x.civ,t,0)
    assert.ok(t.econ.macroPop<500_000&&t.econ.macroPop>=t.demo.total,'E08: 宏观人口必须与物理粮食/供电承载力匹配，禁止脱离物理产出虚高至千万级')
  }

  // E09: CPI 同比必须回看满 12 个间隔（length - 13）
  {
    const x=structuredClone(base),e=x.civ.towns[0].econ
    e.cpiHistory=[8000,...Array(11).fill(10000)];e.cpi=10000
    econMod.stepTownEconomyMonth(net,x.society,x.abyss,x.civ,x.civ.towns[0],0)
    const expectedYoy=Math.round((e.cpi-8000)/8000*10000)
    assert.equal(e.inflationBps,expectedYoy,'E09: 满 13 个月度点后 CPI 同比必须对比 12 个月前(length-13)而非 11 个月前')
  }

  // E10: 无关铁路与断轨铁路绝不得虚增城市 GDP；真实逐小时交割货运才计入始发城出口与到站城进口
  {
    const edge=net.links.findIndex(l=>!l.sea),{a,b:end}=net.links[edge]
    const unrelated=net.towns.findIndex((_,j)=>j!==a&&j!==end)
    const runGdp=(rail)=>{
      const x=structuredClone(base)
      x.civ.railways=rail
      econMod.stepTownEconomyMonth(net,x.society,x.abyss,x.civ,x.civ.towns[unrelated],unrelated)
      return x.civ.towns[unrelated].econ.gdpAnnual
    }
    const gNone=runGdp([])
    const gBroken=runGdp([{link:edge,hp:0,builtPct:100,gauge:'steam',freightTotal:0}])
    const gFull=runGdp([{link:edge,hp:0,builtPct:100,gauge:'steam',freightTotal:10000}])
    assert.equal(gBroken,gNone,'E10: 断轨/无关铁路绝不得增加无关城市的 GDP')
    assert.equal(gFull,gNone,'E10: 仅挂历史累计货运数字绝不得增加无关城市的 GDP')
    // 验证逐小时真实交割记入进出口且跨城净出口抵销为 0
    const ev=deps['./worldEvents'],start=new Date(2027,5,10,5).getTime()
    const x=createWorld(42,start,mind)
    econMod.ensureWorldEconomy(net,x.society,x.abyss,x.civ)
    for(const i of [a,end]){
      x.abyss.towns[i].techEra=3
      const r=x.society.civic.regions[i],t=x.civ.towns[i],city=x.society.counts[i].city
      city.extra=[...(city.extra??[]),{p:net.towns[i].p+16,kind:'车站',level:1}]
      Object.assign(r.companies[5],{closed:false,staff:4});Object.assign(r.stock,{燃料:30,水:30})
      t.assets={tractors:0,locomotives:3,trucks:0,machines:0,robots:0,spacecraft:0,orbitalCollectors:0}
      t.assetOps={activeLocomotives:3,brokenLocomotives:0,drivers:4}
      t.stock.煤炭=i===a?100:0
    }
    x.civ.railways=[{link:edge,gauge:'steam',hp:100,builtPct:100,freightTotal:0}]
    for(let at=start+3600000;at<=start+7*3600000;at+=3600000)ev.progressEvents(x,at,false)
    assert.ok(x.civ.railways[0].freightTotal>0,'E10: 逐小时运输应完成真实铁路货运交割')
    assert.ok((x.civ.towns[a].econ.monthExports??0)>0,'E10: 始发城真实交割后必须计入当月出口货值')
    assert.equal(x.civ.towns[a].econ.monthExports,x.civ.towns[end].econ.monthImports,'E10: 双城交割的出口与进口货值必须严格相等、内贸净额抵销')
  }

  // E11: 宏观人口用电物理联动 + 居民退休/考勤/实际工资核对 + 预算瓶颈与在建已承诺额诊断
  {
    const x1=structuredClone(base),x2=structuredClone(base)
    x1.abyss.towns[0].techEra=4;x2.abyss.towns[0].techEra=4
    x1.civ.towns[0].econ.macroPop=x1.civ.towns[0].demo.total
    x2.civ.towns[0].econ.macroPop=x2.civ.towns[0].demo.total+18000
    x1.society.day++;x1.society.civic.day=x1.society.day
    x2.society.day++;x2.society.civic.day=x2.society.day
    civSim.stepCivDay(net,x1.society,x1.abyss,x1)
    civSim.stepCivDay(net,x2.society,x2.abyss,x2)
    assert.ok(x2.civ.towns[0].powerDemand>x1.civ.towns[0].powerDemand,'E11: 宏观都市人口增长必须真实拉高物理电力负荷')

    // 居民退休必须显示退休且月薪归零
    const xr=structuredClone(base)
    const firstAdult=xr.society.registry.rows.find(r=>r[3]===0&&r[5]>=0&&xr.society.day-r[1]>=18*365)
    assert.ok(firstAdult)
    firstAdult[1]=xr.society.day-70*365
    const sample=econMod.sampleResidentEconomics(xr.society,xr.civ,0,20).find(r=>r.id===firstAdult[0])
    assert.ok(sample&&sample.status==='退休'&&sample.monthlyWage===0,'E11: 退休居民月薪须为 0 且状态标明退休')

    // 居民月薪与个人资产须按个人购买力换算，严禁错乘宏观基建汇率导致 20x-80x 虚高
    const xw=structuredClone(base),t2=xw.civ.towns[0]
    xw.abyss.towns[0].techEra=2
    t2.econ.currencyEra=2
    t2.econ.avgWageMonthly=2800
    t2.econ.householdConsumption=1500
    t2.econ.householdTiers=[12000,36000,120000]
    const activeWorker=xw.society.registry.rows.find(r=>r[3]===0&&r[5]>=0&&xw.society.day-r[1]>=20*365&&xw.society.day-r[1]<60*365&&(xw.society.civic.workers[r[0]]?.[0]??-1)>=0)
    assert.ok(activeWorker)
    const wk=xw.society.civic.workers[activeWorker[0]]
    wk[0]=1;wk[1]=4;wk[2]=2;wk[7]=5
    xw.society.civic.regions[0].companies[1].closed=false
    xw.society.civic.regions[0].companies[1].staff=4
    xw.society.civic.cash[ledger.person(activeWorker[0])]=30
    const healthySample=econMod.sampleResidentEconomics(xw.society,xw.civ,0,30).find(r=>r.id===activeWorker[0])
    assert.ok(healthySample,'E11: 应能抽样到在岗工人')
    assert.ok(healthySample.monthlyWage>=1800&&healthySample.monthlyWage<=6000,`E11: 银元时代工人月薪应在合理购买力区间，实得=${healthySample.monthlyWage}`)
    assert.ok(healthySample.personalAssets<100_000,`E11: 持有 30 微观币不应错乘宏观汇率暴涨，实得=${healthySample.personalAssets}`)
    // 休病假工资须统一按 5 折计算
    activeWorker[5]=xw.society.day+5
    const sickSample=econMod.sampleResidentEconomics(xw.society,xw.civ,0,30).find(r=>r.id===activeWorker[0])
    assert.ok(sickSample&&sickSample.status==='休病假'&&Math.abs(sickSample.monthlyWage-Math.round(healthySample.monthlyWage*0.5))<=2,'E11: 休病假月薪须统一按在岗工资 5 折计算')

    // 预算诊断必须准确统计在建已承诺额并给出无法立项的真实原因
    const xd=structuredClone(base)
    xd.civ.towns[0].econ.treasury=0
    xd.civ.towns[0].queue=[{id:888,category:'facility',kind:'woodyard',p:net.towns[0].p+12,era:0,progress:1,totalWork:4,paidYuan:4000}]
    for(const j of [0,2,5])xd.society.civic.cash[ledger.firm(0,j)]=0
    xd.society.civic.regions[0].companies[4].closed=true
    const diag=civSim.diagnoseTownBottlenecks(net,xd.society,xd.abyss,xd.civ,0)
    assert.equal(diag.committedYuan,4000,'E11: 必须准确汇总在建项目已承诺人民币预算')
    assert.match(diag.budgetBlocker,/银行停业/,'E11: 必须向界面准确报告国库不足且银行停业的真实立项阻塞原因')
  }
})

test('人口与地底怪物繁衍节奏回归：丰裕工业城宏观人口向住宅承载力自然增长且严格守恒、地底族群数年内自然扩增并破土涌现',()=>{
  const net=civ.civilization(42),civSim=deps['./worldCivSim'],abyssMod=deps['./worldAbyss'],civSave=deps['./worldCivSave']
  const w=createWorld(42,now,mind),s=w.society,c=w.civ,t0=c.towns[0]
  // 1. 工业时代高承载、粮食充裕的和平城镇：月度人口应稳步增长超过微观户籍基数，且出生/死亡/年龄结构严格守恒
  w.abyss.towns[0].techEra=3;w.abyss.towns[0].techPeak=3
  s.counts[0].city.extra=[...(s.counts[0].city.extra??[]),...Array.from({length:12},(_,k)=>({p:net.towns[0].p+20+k,kind:'红砖公寓',level:3}))]
  t0.stock.粮食=400;t0.stock.耐储食品=120;t0.stock.水=300;t0.foodOutput=60
  const initPop=t0.demo.total,initBirths=t0.demo.births,initDeaths=t0.demo.deaths
  for(let m=1;m<=12;m++){
    s.day+=30;s.civic.day=s.day;c.day=s.day
    auditCiv.stepDemographics(net,s,w.abyss,c,t0,0,true)
    t0.stock.粮食=Math.max(t0.stock.粮食,300);t0.stock.水=Math.max(t0.stock.水,200)
  }
  assert.ok(t0.demo.total>initPop+40,`丰裕高承载工业城 12 个月后宏观人口应明显增长，原=${initPop} 现=${t0.demo.total}`)
  assert.equal(t0.demo.total,initPop+(t0.demo.births-initBirths)-(t0.demo.deaths-initDeaths),'宏观人口增长必须严格计入 births 保持守恒')
  assert.equal(t0.demo.young+t0.demo.adult+t0.demo.elder,t0.demo.total,'幼/青壮/老年人口之和必须严格等于总人口')

  // 2. 地底怪物在自然演化下（3 年）应稳定扩增种群并自然掘进突破浅层/地表，且不突破生态容量上限
  const wa=createWorld(42,now,mind)
  const initMonsters=wa.abyss.totalMonsters
  let peakMonsters=initMonsters,sawSurface=false
  for(let d=1;d<=3*365;d++){
    wa.society.day++;wa.society.civic.day=wa.society.day
    abyssMod.abyssDay(net,wa.society,wa.home,wa.abyss,undefined,wa)
    if(wa.abyss.totalMonsters>peakMonsters)peakMonsters=wa.abyss.totalMonsters
    if(wa.abyss.surfaceNests>0)sawSurface=true
  }
  assert.ok(peakMonsters>=initMonsters*5,`地底怪物 3 年内峰值种群应显著增长（初始 ${initMonsters}，峰值 ${peakMonsters}）`)
  assert.ok(sawSurface,'地底怪物在数年自然演化中应能掘进破土形成地表巢穴')
  assert.ok(wa.abyss.surfaceNests<=12&&wa.abyss.sites.length<=48&&wa.abyss.groups.length<=64,'怪物扩张仍须严格受地表巢穴与洞穴生态容量上限约束')
  assert.equal(civSave.validCiv(w),true)
})
