import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {run} from '../src-tauri/resources/companion/chat-engine.mjs'
import {auto,selectModel,gateway,taskType,localId} from '../src-tauri/resources/companion/local-router.mjs'
const gemma='alpha:7b',qwen='beta:8b'
const both=[gemma,qwen]
test('local router chooses installed models, pins overrides, and rejects cloud tags',()=>{
  assert.equal(selectModel(auto,both,'帮我修复编译报错'),gemma)
  assert.equal(selectModel(auto,both,'翻译这段代码注释'),gemma)
  assert.equal(selectModel(auto,[qwen,gemma],'今天过得怎么样？'),qwen)
  assert.equal(selectModel(auto,both,'看看这个',true),gemma)
  assert.equal(selectModel(qwen,both,'修复代码'),qwen)
  assert.equal(selectModel(auto,[qwen],'修复代码'),qwen)
  assert.throws(()=>selectModel('cloud',both,'hi'))
  assert.throws(()=>selectModel(qwen,[gemma]))
  assert.throws(()=>selectModel(auto,[]))
})
const req={provider:{kind:'ollama',baseUrl:'http://127.0.0.1:11439',model:auto,policy:{models:{[qwen]:{caps:['completion','thinking'],window:65536,context:32768}}}},action:'reply',sources:[{id:'u1',role:'user',text:'我喜欢小鱼',at:1}],document:{},prompt:'我喜欢小鱼'}
test('escaped history keeps the most recent text within a small budget',async t=>{
 const conversations=[{role:'user',text:'"\\\n🐧'.repeat(1000)+'TAIL_MARK',session:'x',id:'1'}]
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   if(url.endsWith('tags'))return Response.json({models:[{name:qwen}]})
   const b=JSON.parse(init.body)
   assert.match(b.messages[1].content,/TAIL_MARK/)
   assert.ok(b.messages[1].content.length<2048)
   return Response.json({message:{content:'{"reply":"ok","topic":"ok","analyses":[]}'}})
 })
 assert.equal((await run({...req,windowLimit:2048,document:{conversations},petSession:'x'})).reply,'ok')
})
test('long recent messages and older turns fit a large chat window',async t=>{
 const conversations=Array.from({length:15},(_,i)=>({id:String(i),session:'pet',role:'user',text:i===0?'OLD_MARK':i===14?'a'.repeat(5900)+'TAIL_MARK':'ok'}))
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   if(url.endsWith('tags'))return Response.json({models:[{name:qwen}]})
   const b=JSON.parse(init.body)
   assert.match(b.messages[1].content,/OLD_MARK/)
   assert.match(b.messages[1].content,/TAIL_MARK/)
   return Response.json({message:{content:'{"reply":"ok","topic":"ok","analyses":[]}'}})
 })
 assert.equal((await run({...req,document:{conversations},petSession:'pet'})).reply,'ok')
})
test('planner resizes summary chunks from the last cursor and keeps the reduced window',async t=>{
 const windows=[]
 const provider={...req.provider,model:qwen,policy:{models:{[qwen]:{window:8192,caps:['completion']}}}}
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   if(url.endsWith('tags'))return Response.json({models:[{name:qwen}]})
   const b=JSON.parse(init.body)
   windows.push(b.options.num_ctx)
   if(b.options.num_ctx>4096)return new Response('out of memory',{status:500})
   assert.ok(b.messages[1].content.length<4096)
   return Response.json({message:{content:'{"action":"answer","answer":"saved"}'}})
 })
 const task={action:'agentPlan',history:[{text:'a'.repeat(16000)}],steps:[],prompt:'继续',tools:['report'],provider}
 let out=await run(task)
 assert.equal(out.size,4096)
 for(let i=0;out.proposal==='checkpoint'&&i<15;i++){
   assert.ok(out.checkpoint.cursor>(task.checkpoint?.cursor||0))
   task.checkpoint=out.checkpoint
   task.windowLimit=out.size
   out=await run(task)
 }
 assert.equal(out.proposal,'answer')
 assert.equal(windows[0],8192)
 assert.ok(windows.slice(1).every(v=>v===4096))
})
test('short native tool overflow skips a larger schema and reaches plain text',async t=>{
 const modes=[]
 const provider={...req.provider,model:qwen,policy:{models:{[qwen]:{window:8192,caps:['completion','tools']}}}}
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   if(url.endsWith('tags'))return Response.json({models:[{name:qwen}]})
   const b=JSON.parse(init.body)
   modes.push(b.tools?'native':b.format?'schema':'text')
   if(b.tools)return new Response('maximum context length exceeded',{status:400})
   return Response.json({message:{content:'{"action":"calc"}'}})
 })
 const out=await run({action:'agentPlan',history:[],steps:[],prompt:'计算器',tools:['calc'],provider})
 assert.equal(out.proposal,'calc')
 assert.deepEqual(modes,['native','text'])
})
test('ordinary replies keep the checkpoint in small windows and empty reply retries',async t=>{
 let calls=0
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   if(url.endsWith('/api/tags'))return Response.json({models:[{name:qwen}]})
   const data=JSON.parse(init.body)
   assert.match(data.messages[1].content,/EARLY_REQUIREMENT/)
   calls++
   return Response.json({message:{content:JSON.stringify({reply:calls===1?'':'收到',topic:'',analyses:[]})}})
 })
 const provider={...req.provider,policy:{models:{[qwen]:{window:2048}}}}
 const document={conversations:Array.from({length:12},()=>({session:'a',role:'assistant',text:'很长'.repeat(400)}))}
 assert.equal((await run({...req,provider,document,petSession:'a',summary:'EARLY_REQUIREMENT'})).reply,'收到')
 assert.equal(calls,2)
})
test('companion sends a local schema request and validates memories without credentials',async t=>{
  let count=0
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(init.redirect,'error')
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:qwen}]})
    assert.equal(url,'http://127.0.0.1:11439/api/chat')
    assert.equal(init.headers.authorization,undefined)
    const data=JSON.parse(init.body)
    assert.equal(data.model,qwen)
    assert.ok(data.format.properties.analyses)
    assert.equal(data.options.num_ctx,32768)
    assert.equal(data.think,false)
    count++
    const memory={kind:'preference',key:'饮食',quote:count===1?'虚构原话':'我喜欢小鱼',text:'喜欢小鱼'}
    return Response.json({message:{content:JSON.stringify({reply:'记住啦',topic:'饮食',analyses:[{sourceId:'u1',memories:[memory],delta:0}]})}})
  })
  const result=await run(req,{factory:()=>assert.fail('must not start Codex')})
  assert.equal(result.localModel,qwen)
  assert.equal(result.reply,'记住啦')
  assert.equal(result.analyses[0].memories[0].quote,'我喜欢小鱼')
  assert.equal(count,2)
})
test('no fallback or outbound request when the local service fails',async t=>{
  const stub=t.mock.method(globalThis,'fetch',async url=>{assert.equal(url,'http://127.0.0.1:11439/api/tags');throw Error('offline')})
  await assert.rejects(run({...req,provider:{...req.provider,baseUrl:'https://example.org'}}),/仅允许本机/)
  await assert.rejects(run(req),/未响应/)
  assert.equal(stub.mock.callCount(),1)
})
async function listen(server,t){
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  return 'http://127.0.0.1:'+server.address().port
}
test('DSH localhost gateway protects endpoint and preserves streamed tool calls',async t=>{
  const routed=[]
  const upstream=await listen(createServer(async(req,res)=>{
    assert.equal(req.headers.authorization,undefined)
    if(req.url==='/api/tags'){res.end(JSON.stringify({models:both.map(name=>({name}))}));return}
    let raw=''
    for await(const chunk of req)raw+=chunk
    const data=JSON.parse(raw)
    assert.equal(data.tools[0].type,'function')
    routed.push(data.model)
    res.writeHead(200,{'content-type':'text/event-stream'})
    res.end('data: {"choices":[{"delta":{"tool_calls":[]}}]}\n\ndata: [DONE]\n\n')
  }),t)
  const policy={models:{}}
  const base=await listen(gateway({base:upstream,token:'test',getPolicy:async()=>policy}),t)
  assert.equal((await fetch(base+'/v1/models')).status,401)
  const headers={Authorization:'Bearer test'}
  assert.equal((await fetch(base+'/v1/models',{headers:{...headers,Origin:'https://example.org'}})).status,401)
  const available=await (await fetch(base+'/v1/models',{headers})).json()
  assert.deepEqual(available.data.map(m=>m.id),[auto,...both])
  const messages=[{role:'user',content:'修复编译错误'}]
  async function send(model){
    return fetch(base+'/v1/chat/completions',{method:'POST',headers,body:JSON.stringify({model,messages,stream:true,tools:[{type:'function'}]})})
  }
  assert.equal((await send('other:cloud')).status,400)
  assert.match(await (await send(auto)).text(),/tool_calls/)
  policy.models[qwen]={role:'code'}
  messages.push({role:'assistant',content:''},{role:'tool',content:'翻译摘要'})
  assert.match(await (await send(auto)).text(),/DONE/)
  assert.deepEqual(routed,[gemma,gemma])
})

test('dynamic routing respects installed capability, preference, measured performance and memory',()=>{
  const hf='hf.co/example/Kite-GGUF:Q4_K_M',code='example-code:3b',g=2**30
  const models={[gemma]:{size:8*g,caps:['completion','vision']},[qwen]:{size:10*g,caps:['completion','tools']},[hf]:{role:'writing',size:2*g,caps:['completion'],bench:{speed:72}},[code]:{size:3*g,caps:['completion','tools']}}
  const route=(text,strategy='balanced',capacity={},opts={})=>selectModel(auto,Object.keys(models),text,false,qwen,{strategy,models,capacity},opts)
  assert.equal(taskType('C++'), 'code')
  assert.equal(route('翻译中文'),hf)
  assert.equal(route('调试 STM32'),code)
  assert.equal(route('闲聊','speed'),hf)
  assert.equal(route('闲聊','eco'),hf)
  assert.equal(route('闲聊','quality'),qwen)
  assert.equal(route('闲聊','balanced',{vram:16*g,vfree:4*g,available:3*g}),hf)
  assert.equal(route('闲聊','balanced',{vram:16*g,vfree:4*g,available:3*g},{loaded:[qwen],reclaim:10*g}),qwen)
  assert.equal(selectModel(auto,Object.keys(models),'',true,qwen,{models}),gemma)
  assert.throws(()=>selectModel(auto,[hf],'',true,qwen,{models}))
  models[hf].enabled=false
  assert.equal(route('翻译'),gemma)
  assert.equal(selectModel(hf,Object.keys(models),'',false,qwen,{models}),hf)
  assert.equal(route('翻译','balanced',{},{tools:true}),qwen)
  assert.equal(selectModel(auto,['x:2b','y:3b'],'计算',false,qwen,{models:{'y:3b':{bench:{scores:{thinking:{ok:true}}}}}}),'y:3b')
  for(const bad of ['../model:tag','x:cloud','hf.co/a/b:remote','http://a:b','a:b/c','a:tag?x',''])assert.equal(localId(bad),false)
})
test('gateway discovers approved third-party local models without exposing remote targets',async t=>{
  const hf='hf.co/example/Kite-GGUF:Q4_K_M'
  const base=await listen(gateway({base:'http://127.0.0.1:11439',token:'test',fetchModels:async()=>[hf,'m:cloud','bad','embedding:1b'],getPolicy:async()=>({models:{'embedding:1b':{caps:['embedding']}}})}),t)
  const res=await fetch(base+'/v1/models',{headers:{Authorization:'Bearer test'}})
  assert.deepEqual((await res.json()).data.map(m=>m.id),[auto,hf])
})

test('automatic learning releases on the last batch and does not change the chat model',async t=>{
  const light='tiny:1b',requests=[]
  const policy={learningModel:light,models:{[light]:{enabled:true,caps:['completion']}}}
  const provider={...req.provider,policy,model:qwen,automaticLearning:true,keepSeconds:0}
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:qwen},{name:light}]})
    assert.equal(url,'http://127.0.0.1:11439/api/chat')
    const {model,keep_alive}=JSON.parse(init.body)
    requests.push([model,keep_alive])
    return Response.json({message:{content:JSON.stringify({reply:'好的',topic:'饮食',analyses:[{sourceId:'u1',memories:[],delta:0}]})}})
  })
  const learn={...req,provider,action:'analysis'}
  await run({...learn,provider:{...provider,keepSeconds:30}})
  await run(learn)
  await run({...req,provider:{...provider,keepSeconds:900}})
  policy.models[light].enabled=false
  await run(learn)
  policy.learningModel='missing:3b'
  await run(learn)
  assert.deepEqual(requests,[[light,'30s'],[light,0],[qwen,'900s'],[qwen,0],[qwen,0]])
})

test('independent store model retries once at a smaller context on OOM',async t=>{
  const id='hf.co/team/Example-GGUF:Q5_K_M',windows=[]
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:id}]})
    const body=JSON.parse(init.body)
    assert.equal(body.model,id)
    assert.equal(body.think,undefined)
    windows.push(body.options.num_ctx)
    return new Response('out of memory',{status:500})
  })
  const provider={...req.provider,model:id,policy:{models:{[id]:{window:32768,context:131072,caps:['completion']}}}}
  await assert.rejects(run({...req,provider}),/500/)
  assert.deepEqual(windows,[32768,16384])
})

test('local PC report is temporary input and separate from user sources',async t=>{
  const pcReport='CPU  example-123\n显存  可用 7 / 12 GiB'
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:qwen}]})
    assert.equal(url,'http://127.0.0.1:11439/api/chat')
    const messages=JSON.parse(init.body).messages
    const input=JSON.parse(messages[1].content)
    assert.equal(input.pcReport,pcReport)
    assert.equal(input.sources,undefined)
    assert.equal(JSON.parse(init.body).format,undefined)
    return Response.json({message:{content:'总显存为 12 GiB。'}})
  })
  const result=await run({...req,pcReport,document:{}})
  assert.equal(result.reply,'总显存为 12 GiB。')
})

test('Reject command text smuggled into an action id',async t=>{
  let action='notepad'
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:qwen}]})
    const body=JSON.parse(init.body)
    assert.equal(body.messages[1].content,'帮我找个空白编辑器')
    assert.ok(body.format.properties.action.enum.includes('notepad'))
    return Response.json({message:{content:JSON.stringify({action})}})
  })
  const plan={...req,action:'pcPlan',prompt:'帮我找个空白编辑器'}
  assert.deepEqual(await run(plan),{proposal:'notepad'})
  action='cmd /c echo 1'
  await assert.rejects(run(plan),/未执行操作/)
  await assert.rejects(run({...plan,provider:{kind:'deepSeek'}}),/本机 Ollama/)
})

test('empty local chat reply retries without accepting unverified memories',async t=>{
  let count=0
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:qwen}]})
    const body=JSON.parse(init.body)
    count++
    if(count===2)assert.deepEqual(Object.keys(body.format.properties),['reply'])
    return Response.json({message:{content:JSON.stringify({reply:count===1?'':'你好呀',topic:'',analyses:[{sourceId:'bogus'}]})}})
  })
  const out=await run(req)
  assert.equal(out.reply,'你好呀')
  assert.deepEqual(out.analyses,[])
})

test('PC step returns the exact proposed command for native review, not a launch grant',async t=>{
  let command='Get-Location'
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:qwen}]})
    const body=JSON.parse(init.body)
    assert.equal(body.messages[1].content,'帮我看看当前目录')
    return Response.json({message:{content:JSON.stringify({action:'command',command,answer:''})}})
  })
  const plan={...req,action:'pcPlan',prompt:'帮我看看当前目录'}
  assert.deepEqual(await run(plan),{proposal:'command',command})
  command='notepad.exe'
  assert.deepEqual(await run(plan),{proposal:'notepad'})
})

test('an arbitrary installed model works when it rejects structured output',async t=>{
  const model='thirdparty:7b'
  let count=0
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:model}]})
    const body=JSON.parse(init.body)
    count++
    if(count===1){assert.ok(body.format);return new Response('structured output unsupported',{status:400})}
    assert.equal(body.format,undefined)
    return Response.json({message:{content:'```json\n{"action":"report","command":"","answer":""}\n```'}})
  })
  const provider={...req.provider,model,policy:{models:{[model]:{caps:['completion'],window:16384}}}}
  assert.deepEqual(await run({...req,action:'pcPlan',prompt:'帮我看看电脑配置',provider}),{proposal:'report'})
  assert.equal(count,2)
})

test('web planning uses installed model capabilities and respects disabled tools',async t=>{
 const model='thirdparty:7b'
 let web=true
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   if(url.endsWith('/api/tags'))return Response.json({models:[{name:model}]})
   const actions=JSON.parse(init.body).format.properties.action.enum
   assert.equal(actions.includes('search'),web)
   assert.equal(actions.includes('readWeb'),web)
   return Response.json({message:{content:JSON.stringify({action:'readWeb',command:'https://example.org/'})}})
 })
 const plan={...req,action:'pcPlan',prompt:'查资料',provider:{...req.provider,model}}
 assert.deepEqual(await run({...plan,web}),{proposal:'readWeb',command:'https://example.org/'})
 web=false
 await assert.rejects(run({...plan,web}),/未执行操作/)
})

test('Strata uses private OpenAI endpoint for conversation and planning',async t=>{
 const model='strata:sample-quant'
 const provider={kind:'ollama',engine:'strata',baseUrl:'http://127.0.0.1:11441',model,remoteModel:'sample',localKey:'fixture',policy:{models:{[model]:{caps:['completion'],window:32768}}}}
 const {plan}=await import('../src-tauri/resources/companion/agent-plan.mjs')
 let calls=0
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   assert.equal(url,'http://127.0.0.1:11441/v1/chat/completions')
   assert.equal(init.redirect,'error')
   assert.equal(init.headers.authorization,'Bearer fixture')
   const body=JSON.parse(init.body)
   assert.equal(body.model,'sample')
   assert.ok(body.max_tokens>0)
   assert.equal(body.keep_alive,undefined)
   const msg=++calls===1?{reply:'你好',topic:'交流',analyses:[{sourceId:'u1',memories:[],delta:0}]}:{action:'report',command:'',answer:''}
   return Response.json({choices:[{message:{content:JSON.stringify(msg)}}]})
 })
 assert.equal((await run({...req,provider})).reply,'你好')
 assert.equal((await plan({provider,tools:['report'],prompt:'查看配置',history:[],steps:[]})).proposal,'report')
 await assert.rejects(run({...req,provider:{...provider,baseUrl:'https://example.org'}}),/Strata/)
 assert.equal(calls,2)
})

test('live local reply survives truncated optional metadata and keeps thinking private',async t=>{
  const progress=[]
  let calls=0
  const request=structuredClone(req)
  request.provider.policy.models[qwen].effort='medium'
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:qwen}]})
    const body=JSON.parse(init.body)
    assert.equal(body.stream,true)
    assert.equal(body.think,'medium')
    assert.equal(body.options.num_predict,-1)
    assert.deepEqual(Object.keys(body.format.properties),['reply','visual'])
    calls++
    return new Response([{message:{thinking:'private'}},{message:{content:'{"reply":"你好'}},
      {message:{content:'\\n企鹅","visual":{'},done:true,eval_count:4096,done_reason:'length'}].map(x=>JSON.stringify(x)).join('\n'))
  })
  const result=await run({...request,splitReply:true,progress:p=>progress.push(p)})
  assert.equal(calls,1)
  assert.equal(result.reply,'你好\n企鹅')
  assert.ok(result.deferred)
  assert.match(result.diagnostic,/达到生成额度/)
  assert.ok(progress.some(v=>v.preview==='你好'))
  assert.doesNotMatch(JSON.stringify(progress),/private|visual/)
})
test('partial text is not committed and stream failures do not regenerate',async t=>{
  let calls=0
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:qwen}]})
    return Response.json({message:{content:'{"reply":"未完'},done:++calls===1,done_reason:'length'})
  })
  await assert.rejects(run({...req,splitReply:true}),/JSON 不完整.*达到生成额度/)
  await assert.rejects(run({...req,splitReply:true}),/回复流中断/)
  assert.equal(calls,2)
})
test('deferred validation retries only memory and reports quote failure without raw data',async t=>{
  let calls=0
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:qwen}]})
    assert.deepEqual(Object.keys(JSON.parse(init.body).format.properties),['analyses'])
    calls++
    const memory={kind:'preference',key:'food',text:'喜欢小鱼',quote:'未经证实'}
    return Response.json({message:{content:JSON.stringify({analyses:[{sourceId:'u1',memories:[memory],delta:0}]})}})
  })
  await assert.rejects(run({...req,action:'analysis',memoryOnly:true}),/记忆缺少用户原话依据/)
  assert.equal(calls,2)
})

test('GPU priority respects vision, explicit selection and actual partial loading',()=>{
  const g=2**30
  const policy={capacity:{sampled:true,vram:16*g,vfree:9*g,available:64*g},models:{
    [qwen]:{size:10*g,caps:['completion','vision'],role:'chat',window:32768},
    [gemma]:{size:6*g,caps:['completion'],window:4096}
  }}
  const choose=(opts={},image=false,choice=auto)=>selectModel(choice,both,'你好',image,undefined,policy,opts)
  assert.equal(choose(),gemma)
  assert.equal(choose({},true),qwen)
  assert.equal(choose({},false,qwen),qwen)
  policy.capacity.vfree=15*g
  assert.equal(choose({partial:[qwen]}),gemma)
  assert.equal(choose({full:[qwen],partial:[gemma]}),qwen)
})
test('live reply keeps all text after 4096 thinking frames and 6000 characters',async t=>{
  const reply='小企鹅🐧'.repeat(2100)
  const phases=[]
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:qwen}]})
    assert.equal(JSON.parse(init.body).options.num_predict,-1)
    const thought=JSON.stringify({message:{thinking:'hidden'}})+'\n'
    return new Response(thought.repeat(4200)+JSON.stringify({message:{content:JSON.stringify({reply})},done:true,done_reason:'stop',eval_count:8400}))
  })
  const output=await run({...req,splitReply:true,progress:e=>phases.push(e)})
  assert.equal(output.reply,reply)
  assert.match(output.diagnostic,/8400 token.*4200/)
  assert.equal(phases.at(-1).preview,reply)
  assert.doesNotMatch(JSON.stringify(phases),/hidden/)
})
test('active streams reset the idle clock; stalled streams abort',async t=>{
  const {localRequest}=await import('../src-tauri/resources/companion/agent-plan.mjs')
  let stall=false
  t.mock.method(globalThis,'fetch',async(url,{signal})=>new Response(new ReadableStream({
    start(c){
      signal.addEventListener('abort',()=>c.error(signal.reason),{once:true})
      if(stall)return
      let n=0
      const timer=setInterval(()=>{
        if(signal.aborted){clearInterval(timer);return}
        const done=++n===10
        c.enqueue(new TextEncoder().encode(JSON.stringify({done,message:{content:'好'}})+'\n'))
        if(done){clearInterval(timer);c.close()}
      },40)
    }
  })))
  const res=await localRequest('http://127.0.0.1:11439/api/chat',{stream:true},250)
  assert.equal((await res.json()).message.content,'好'.repeat(10))
  stall=true
  const keepAlive=setTimeout(()=>{},1500)
  try{await assert.rejects(localRequest('http://127.0.0.1:11439/api/chat',{stream:true},80),/没有新输出/)}
  finally{clearTimeout(keepAlive)}
})
