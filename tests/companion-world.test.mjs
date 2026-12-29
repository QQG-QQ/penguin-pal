import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'

const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8')
function compile(name,deps,env={}){
  const code=read('lib/'+name+'.ts')
  const {outputText}=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
  const api={}
  new Function('exports','require',...Object.keys(env),outputText)(api,k=>deps[k],...Object.values(env))
  return api
}
const map=compile('worldMap',{})
const clock=compile('worldCalendar',{})
const engine=compile('companionWorld',{'./worldMap':map,'./worldCalendar':clock})
const {advance,createWorld,calendar,dayLength,offlineLimit,mindOf,actions,projects,stepMs}=engine
const doc={petId:'one',pet:{mood:70,personality:'quiet'},memories:[],brain:{config:{moodEnabled:true},emotions:{calm:40}}}
const mind=mindOf(doc)
const now=new Date(2026,1,16,7).getTime()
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
  const api=compile('worldLife',{'./companionWorld':engine,'./worldMap':map,'@tauri-apps/api/core':{invoke}},{localStorage,BroadcastChannel:Channel})
  return {api,localStorage,store,calls,received,send:data=>channel.onmessage({data})}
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
    const before=structuredClone(w.bag)
    advance(w,w.stamp+j.end-w.time,mind)
    if(j.act==='build')for(const [key,n] of Object.entries(projects[j.project][1]))assert.equal(w.bag[key],before[key]-n)
    assert.ok(Object.values(w.bag).every(n=>Number.isSafeInteger(n)&&n>=0))
    assert.ok(w.energy>=0&&w.energy<=100)
    assert.ok(w.job.end>w.time&&w.job.end-w.time>=(w.job.route.length-1)*stepMs)
  }
  assert.deepEqual(seen,new Set(Object.keys(actions)))
  for(let i=1;i<=14;i++){
    advance(w,now+i*dayLength*30,mind)
    seasons.add(calendar(w).season)
  }
  assert.equal(seasons.size,4)
  assert.ok(w.collection.some(n=>n.includes('纪念章')))
  assert.ok(w.harvest>0&&w.tool>0&&w.village>=24&&w.decor.length&&w.friends.every(v=>v>0))
  assert.deepEqual(new Set(w.built),new Set(Object.keys(projects)))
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
test('只接受旁观请求，切换宠物互不串档，坏档恢复且双坏档不覆盖',()=>{
  const {api,localStorage,store,send,received}=setup()
  const life=api.worldLife(),input={doc,native:false}
  life.tick(input,now)
  assert.equal(received.length,0)
  send('watch')
  const saved=JSON.stringify(received.at(-1))
  send({act:'build',bag:{wood:500}});send('watch')
  assert.equal(JSON.stringify(received.at(-1)),saved)
  life.tick(input,now+180000)
  const [key]=store.keys()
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
test('模型须显式同意且服务商匹配，失败回退、限频与回包白名单',async()=>{
  for(const reply of ['ranch','__proto__','make wood 999']){
    const {api,calls,localStorage}=setup(reply),life=api.worldLife()
    const input={doc,native:true,allowModel:true,provider:'ollama'}
    life.tick(input,now)
    api.setPlanner('one','codex')
    life.tick(input,now+1)
    assert.equal(calls.length,0)
    api.setPlanner('one','ollama')
    life.tick(input,now+2)
    await Promise.resolve()
    life.tick(input,now+3)
    assert.equal(calls.length,1)
    assert.equal(calls[0].args.action,'worldPlan')
    assert.equal(api.loadWorld('one',localStorage).saved.planned,reply==='ranch'?'ranch':null)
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
  const content=JSON.stringify({reply:'angler',command:'ignored'})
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
      for(const cb of rpc.listeners){
        cb({method:'item/completed',params:{item:{type:'agentMessage',text:content}}})
        cb({method:'turn/completed',params:{turn:{status:'completed'}}})
      }
    }
  }}
  assert.deepEqual(await run(input,{factory:()=>rpc}),{reply:'angler'})
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:'small:1b'}]})
    assert.doesNotMatch(opts.body,/PRIVATE/)
    assert.match(opts.body,/小岛心愿/)
    if(url.endsWith('/api/chat')){
      const body=JSON.parse(opts.body)
      assert.equal(body.stream,false)
      assert.equal(body.options.num_predict,96)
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
    w.job={...w.job,act:'build',project:'house',route:[w.home]}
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


test('本地日期决定季节、阳历、农历及双节，跨午夜仍睡到当天六点',()=>{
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
  assert.equal(w.job.end,at(2027,1,1,6))
  advance(w,midnight,mind)
  assert.equal(calendar(w).festival,'元旦')
  assert.equal(w.job.act,'sleep')
  advance(w,at(2027,1,1,6),mind)
  assert.notEqual(w.job.act,'sleep')
  assert.equal(w.journal.filter(j=>j.text.includes('集会开场')).length,1)
})
test('从旧主档或备份迁移时保留物资、日记和种植进度，重复读取不再次换算',()=>{
  const {api,localStorage,store}=setup()
  const old=createWorld(13,now,mind)
  old.version=1;old.time=1500000;old.bag.wood=37;old.built=['house']
  old.job.start=1499000;old.job.end=1504000;old.journal[0].at=1300000
  old.beds[0].planted=1200000;old.beds[0].watered=2
  const key=api.channelName+':save:one'
  store.set(key,JSON.stringify(old))
  const w=api.loadWorld('one',localStorage).saved
  assert.equal(w.version,2);assert.equal(w.job.end,now+4000)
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
  assert.equal((await observe(30)).weatherStatus,'天气更新失败')
  assert.equal(calendar((await observe(34)).world).sky,4)
  assert.equal(attempts,2)
  await observe(35)
  assert.equal(attempts,3)
  assert.equal(calendar((await observe(90)).world).sky,7)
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
