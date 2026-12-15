import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {run} from '../src-tauri/resources/companion/chat-engine.mjs'
import {auto,gemma,qwen,selectModel,gateway} from '../src-tauri/resources/companion/local-router.mjs'
const both=[gemma,qwen]
test('local router chooses installed models, pins overrides, and rejects cloud tags',()=>{
  assert.equal(selectModel(auto,both,'帮我修复编译报错'),gemma)
  assert.equal(selectModel(auto,both,'翻译这段代码注释'),qwen)
  assert.equal(selectModel(auto,both,'今天过得怎么样？'),qwen)
  assert.equal(selectModel(auto,both,'看看这个',true),gemma)
  assert.equal(selectModel(qwen,both,'修复代码'),qwen)
  assert.equal(selectModel(auto,[qwen],'修复代码'),qwen)
  assert.throws(()=>selectModel('cloud',both,'hi'))
  assert.throws(()=>selectModel(qwen,[gemma]))
  assert.throws(()=>selectModel(auto,[]))
})
const req={provider:{kind:'ollama',baseUrl:'http://127.0.0.1:11439',model:auto},action:'reply',sources:[{id:'u1',role:'user',text:'我喜欢小鱼',at:1}],document:{},prompt:'我喜欢小鱼'}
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
    assert.equal(data.options.num_ctx,16384)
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
  const base=await listen(gateway({base:upstream,token:'test'}),t)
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
  messages.push({role:'assistant',content:''},{role:'tool',content:'翻译摘要'})
  assert.match(await (await send(auto)).text(),/DONE/)
  assert.deepEqual(routed,[gemma,gemma])
})
