import test from 'node:test'
import assert from 'node:assert/strict'
import {run,validateResult,contextFor,Rpc} from '../src-tauri/resources/companion/chat-engine.mjs'
import {visibleMessage} from '../src-tauri/resources/companion/conversation-events.mjs'

test('revised companionship only guides its scene and never becomes analysis evidence',()=>{
  const at=Date.now()
  const event={at,action:'play',scene:'working',gist:'玩游戏',detail:'玩游戏',cues:['游戏'],feedback:1}
  const document={brain:{experiences:[event,{...event,feedback:-1,gist:'不玩游戏'},
    {...event,scene:'idle'},{...event,scene:'idle',action:'none',feedback:0,gist:'共同的游戏'}]}}
  const correction={action:'play',scene:'working',stance:'avoid',count:1,previous:'old',evidence:'new'}
  const options={scene:'working',reflections:[correction,{...correction,scene:'idle',stance:'tentative'}]}
  const context=contextFor(document,'游戏',at,options)
  assert.deepEqual(context.reflections,[{action:'play',stance:'avoid',revised:true}])
  assert.deepEqual(context.experiences.map(e=>e.gist),['不玩游戏','共同的游戏'])
  const analysis=contextFor(document,'游戏',at,{...options,analysis:true})
  assert.deepEqual(analysis.reflections,[])
  assert.deepEqual(analysis.experiences,[])
  assert.equal(contextFor(document,'游戏',at,{...options,scene:'idle'}).reflections[0].stance,'tentative')
  assert.deepEqual(contextFor({},'游戏',at).reflections,[])
})

const source={id:'u1',role:'user',text:'我喜欢清淡的小鱼，谢谢你陪我',at:1}
const output={reply:'清淡的小鱼，记住啦。',topic:'小鱼口味',analyses:[{sourceId:'u1',memories:[{kind:'preference',key:'饮食',text:'喜欢清淡的小鱼',quote:'我喜欢清淡的小鱼'}],delta:2,reason:'受到感谢',quote:'谢谢你陪我'}]}
function mock(value=output,{tool=false,fail=false,early=false}={}){
  const calls=[],listeners=new Set()
  const rpc={calls,listeners,notify(){},close(){this.closed=true},async request(method,params){
    calls.push({method,params})
    if(fail)throw Error('连接失败')
    if(method==='config/read')return {config:{mcp_servers:{privateServer:{token:'never-copy'}}}}
    if(method==='thread/start')return {thread:{id:'ephemeral'}}
    if(method==='thread/list')return {data:[{id:'old',name:'历史聊天'}]}
    if(method==='thread/read')return {thread:{id:'old',updatedAt:10}}
    if(method==='thread/turns/list')return {data:[{startedAt:9,items:[{id:'u',type:'userMessage',content:[{type:'text',text:'我喜欢小鱼'}]},{id:'tool',type:'commandExecution',text:'secret'},{id:'thinking',type:'agentMessage',phase:'commentary',text:'hidden'},{id:'a',type:'agentMessage',phase:'final_answer',text:'好呀'}]}]}
    if(method==='turn/start'){
      const deliver=()=>{for(const cb of listeners){if(tool)cb({method:'item/started',params:{threadId:'ephemeral',item:{type:'commandExecution'}}});else cb({method:'item/completed',params:{threadId:'ephemeral',item:{type:'agentMessage',phase:'final_answer',text:JSON.stringify(value)}}});cb({method:'turn/completed',params:{threadId:'ephemeral',turn:{status:'completed'}}})}}
      if(early){deliver();await new Promise(resolve=>setTimeout(resolve,5))}else queueMicrotask(deliver)
    }
    return {}
  }}
  return rpc
}
test('bubble reply, learning and opener use ephemeral inference and preserve selected model defaults',async()=>{
  for(const action of ['reply','analysis','opener']){
    const rpc=mock(action==='opener'?{...output,analyses:[]}:output)
    await run({action,sources:action==='opener'?[]:[source],document:{},prompt:'小鱼'}, {factory:()=>rpc})
    const start=rpc.calls.find(x=>x.method==='thread/start').params
    assert.equal(start.ephemeral,true);assert.equal(start.approvalPolicy,'never');assert.equal(start.sandbox,'read-only')
    assert.equal(start.model,'gpt-6.1-sol');assert.deepEqual(start.config.mcp_servers,{privateServer:{enabled:false}})
    assert.ok(!JSON.stringify(rpc.calls).includes('never-copy'))
    assert.ok(!rpc.calls.some(x=>x.method==='thread/resume'));assert.equal(rpc.closed,true)
  }
})
test('bubble follows the active CLI configuration unless a companion model was explicitly chosen',async()=>{
  for(const override of ['', 'explicit-model']){
    const rpc=mock()
    const request=rpc.request.bind(rpc)
    rpc.request=(method,params)=>method==='config/read'
      ? Promise.resolve({config:{model:'direct-provider-model',model_provider:'penguinpal-direct'}})
      : request(method,params)
    await run({action:'reply',sources:[source],document:{brain:{config:{model:override}}},prompt:'小鱼'}, {factory:()=>rpc})
    const start=rpc.calls.find(x=>x.method==='thread/start').params
    assert.equal(start.model,override||undefined)
  }
})
test('read-only history import never starts or resumes a thread and excludes tools and commentary',async()=>{
  const rpc=mock();const result=await run({action:'read',threadId:'old'},{factory:()=>rpc})
  assert.deepEqual(result.messages.map(x=>x.role),['user','assistant'])
  assert.equal(result.messages[0].id,visibleMessage({session_id:'old',turn_id:'',hook_event_name:'UserPromptSubmit',prompt:'我喜欢小鱼'}).id)
  assert.ok(rpc.calls.every(x=>!['thread/start','thread/resume','turn/start'].includes(x.method)))
  assert.equal((await run({action:'sessions'},{factory:()=>mock()})).sessions.length,1)
})
test('learning rejects fabricated sources, unsupported facts and mood without evidence',()=>{
  assert.equal(validateResult(output,[source]).analyses[0].delta,2)
  for(const edit of [x=>x.analyses[0].sourceId='missing',x=>x.analyses[0].memories[0].quote='不存在的原话',x=>x.analyses[0].quote='',x=>x.analyses[0].delta=4]){
    const invalid=structuredClone(output);edit(invalid);assert.throws(()=>validateResult(invalid,[source]))
  }
  assert.throws(()=>validateResult({...output,analyses:[output.analyses[0],output.analyses[0]]},[source]))
})
test('recall prioritizes relevant preferences without filling unrelated slots or reviving tombstones',()=>{
  const at=20*86400000
  const memories=[{text:'【喜好】清淡小鱼',at:1},{text:'【近况】过期事情',at:1},{text:'已遗忘',at,deleted:true},...Array.from({length:20},(_,n)=>({text:'普通记录'+n,at}))]
  const result=contextFor({memories},'小鱼',at)
  assert.match(result.memories[0].text,/小鱼/);assert.ok(!JSON.stringify(result).includes('已遗忘'));assert.ok(!JSON.stringify(result).includes('过期事情'));assert.equal(result.memories.length,1)
})
test('live experience requires a real quote and background analysis cannot train a habit',async()=>{
  const candidate={scene:'idle',action:'wait',feedback:1,important:false,gist:'谢谢安静陪着',quote:'谢谢你陪我',cues:['陪伴']}
  const value=structuredClone(output);value.analyses[0].experience=candidate
  const request={sources:[source],learnExperiences:true}
  assert.deepEqual((await run({...request,action:'reply'},{factory:()=>mock(value)})).analyses[0].experience,candidate)
  assert.equal((await run({...request,action:'analysis'},{factory:()=>mock(value)})).analyses[0].experience,undefined)
  assert.equal((await run({...request,action:'reply',learnExperiences:false},{factory:()=>mock(value)})).analyses[0].experience,undefined)
  candidate.quote='从未说过的话'
  assert.equal((await run({...request,action:'reply'},{factory:()=>mock(value)})).analyses[0].experience,undefined)
})
test('bubble context isolates recent work chats and does not inject unrelated fact summaries',async()=>{
  const rpc=mock()
  const document={conversations:[{id:'other',session:'work',role:'user',text:'previous work chat'},
    {id:'reply',session:'pet',role:'assistant',text:'上一轮陪伴'},{...source,session:'pet'}],
    memories:[{id:'unused',text:'【喜好】看海',at:1}],brain:{memories:{unused:{key:'sea',kind:'preference'}}}}
  await run({action:'reply',sources:[source],prompt:source.text,document,petSession:'pet',scene:'idle',habit:'wait'},{factory:()=>rpc})
  const input=JSON.parse(rpc.calls.find(call=>call.method==='turn/start').params.input[0].text)
  assert.deepEqual(input.context.recent.map(item=>item.text),['上一轮陪伴'])
  assert.deepEqual(input.context.knownFacts,[])
  assert.equal(input.context.habit,'wait')
  assert.equal(input.prompt,'')
})
test('tool attempts, early notification failures and connection errors stop generation',async()=>{
  await assert.rejects(run({action:'reply',sources:[source]},{factory:()=>mock(output,{tool:true,early:true})}),/调用工具/)
  await assert.rejects(run({action:'reply'},{factory:()=>mock(output,{fail:true})}),/连接失败/)
})
test('RPC timeout terminates a silent process and rejects pending requests',async()=>{
  const rpc=new Rpc(process.execPath,['-e','setInterval(()=>{},1000)'],{timeout:40})
  await assert.rejects(rpc.request('initialize'),/超时/);assert.equal(rpc.closed,true)
})
test('background history requires every queued source to be acknowledged, including empty findings',async()=>{
  await assert.rejects(run({action:'analysis',sources:[source]},{factory:()=>mock({...output,analyses:[]})}),/未完整整理/)
  const empty={...output,analyses:[{sourceId:source.id,memories:[],delta:0,reason:'',quote:''}]}
  assert.equal((await run({action:'analysis',sources:[source]},{factory:()=>mock(empty)})).analyses.length,1)
})

test('chat context carries worldDigest and bounded worldImprints while keeping analysis clean',()=>{
  const at=Date.now()
  const document={
    moodHistory:[
      {id:'w1',at,value:71,reason:'小世界 · 垂钓 · 舒缓 · 在河边钓到一条鲜鱼'},
      {id:'w2',at:at+1,value:72,reason:'小世界 · 远行 · 轻快 · 第一次到达了雾菇谷'},
      {id:'other',at:at+2,value:72,reason:'普通心情记录'}
    ],
    brain:{traits:{calm:36,happy:30},config:{moodEnabled:true}}
  }
  const replyCtx=contextFor(document,'你在小世界里干嘛呢？',at,{worldDigest:'当前在途（探索自然），准备去雾菇谷。'})
  assert.match(replyCtx.worldDigest,/雾菇谷/)
  assert.ok(replyCtx.worldDigestHint.includes('自然聊起'))
  assert.equal(replyCtx.worldImprints.length,2)
  assert.equal(replyCtx.worldImprints[0].category,'垂钓')
  assert.equal(replyCtx.worldImprints[1].tone,'轻快')
  const analysisCtx=contextFor(document,'你在小世界里干嘛呢？',at,{analysis:true,worldDigest:'当前在途'})
  assert.equal(analysisCtx.worldImprints,undefined)
})

test('world memories use their own recall cap and never crowd out core user preferences',()=>{
  const at=Date.now()
  const document={
    memories:[
      {id:'w1',at:at+5,text:'小世界 · 我自己建好了木屋。'},
      {id:'w2',at:at+4,text:'小世界 · 我自己建好了凉亭。'},
      {id:'w3',at:at+3,text:'小世界 · 我自己建好了灯塔。'},
      {id:'u1',at:at+2,text:'【喜好】周末喜欢喝美式咖啡'},
      {id:'u2',at:at+1,text:'【喜好】喜欢清淡的小鱼'},
      {id:'u3',at:at,text:'【约定】晚上十点一起休息'}
    ]
  }
  const opener=contextFor(document,'',at,{proactive:true})
  const worldPicked=opener.memories.filter(m=>m.text.startsWith('小世界 · '))
  const userPicked=opener.memories.filter(m=>!m.text.startsWith('小世界 · '))
  assert.equal(worldPicked.length,2)
  assert.equal(userPicked.length,3)
})
