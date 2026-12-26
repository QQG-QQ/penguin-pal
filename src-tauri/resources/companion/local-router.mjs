// Local-only selection. Anchor an agent tool loop to its original user message.
import http from 'node:http'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'

export const auto = 'penguin-auto'
export function localId(id) {
  return typeof id==='string'&&id.length<=390&&!/cloud|remote|\.\./i.test(id)&&/^(?:hf\.co\/[a-z0-9][a-z0-9_.-]{0,127}\/)?[a-z0-9][a-z0-9_.-]{0,127}:[a-z0-9][a-z0-9_.-]{0,127}$/i.test(id)
}
export function taskType(text='',image=false,tools=false,background=false){
 if(image)return 'vision'
 if(background)return 'background'
 if(/翻译|润色|写作|总结|摘要|周报|文案|translate|summari[zs]e/i.test(text))return 'writing'
 if(/代码|编程|函数|驱动|项目|调试|编译|截图|重构|报错|修复|仓库|脚本|单元测试|构建|排查|单片机|寄存器|嵌入式|c\+\+|\b(git|makefile|cargo|npm|python|rust|debug|refactor|build|cmake|gcc|kernel|implement|fix|repo|code|test|stm32\w*)\b/i.test(text))return 'code'
 if(/证明|数学|求解|逻辑|推导|推理|概率|方程|计算|prove|equation|math/i.test(text))return 'thinking'
 return tools?'tools':'chat'
}
const supports=(rule,cap)=>!rule.caps?.length||rule.caps.includes(cap)
export function selectModel(choice,installed,text='',image=false,_legacy=undefined,policy={},opts={}){
 const table=policy.models||{}
 const capable=id=>localId(id)&&supports(table[id]||{},'completion')&&(!image||supports(table[id]||{},'vision'))&&(!opts.tools||supports(table[id]||{},'tools'))
 const available=installed.filter(capable)
 if(choice!==auto){
   if(!available.includes(choice))throw Error('指定模型不可用，或缺少本次任务需要的能力。')
   return choice
 }
 const pool=available.filter(m=>table[m]?.enabled!==false)
 if(!pool.length)throw Error('没有已启用且满足当前任务能力的本地模型。请检查智能调度设置。')
 const task=taskType(text,image,opts.tools,opts.background)
 const capacity=policy.capacity||{}
 const gpu=capacity.vram||0
 const free=capacity.vfree==null?gpu:Math.min(gpu,capacity.vfree+(opts.reclaim||0))
 // A measured full placement wins over estimates. Never double-count reclaimed
 // memory from the managed service's already adjusted capacity snapshot.
 const fits=id=>{
   if(opts.full?.includes(id))return true
   if(opts.partial?.includes(id))return false
   const m=table[id]
   if(!m?.size)return false
   const kv=(m.kvBytes||98304)*(m.window||4096)
   return Math.max(m.size*1.1+0.65*1073741824+kv,m.bench?.peak||0)<=free*.92
 }
 const usable=free+(capacity.available||0)*0.65
 const strategy=policy.strategy||'balanced'
 const measured=task==='code'?(/单片机|寄存器|嵌入式|stm32/i.test(text)?'embedded':/c\+\+|cpp/i.test(text)?'cpp':'python'):task==='background'?'json':task==='chat'?'writing':task
 const score=id=>{
   const rule=table[id]||{},b=rule.bench||{},size=Number(rule.size||0)/1073741824
   const need=Math.max(Number(rule.size||0)*1.17+1073741824,b.peak||0)
   const active=opts.loaded?.includes(id)
   let skill=rule.role===task?42:0
   if(task==='code'&&/code|programming/i.test(id))skill+=18
   if(task==='thinking'&&/reason|think/i.test(id))skill+=18
   if(task==='thinking'&&rule.caps?.includes('thinking'))skill+=6
   if(task==='vision'&&rule.caps?.includes('vision'))skill+=7
   if(task==='background')skill-=size*2
   const check=b.scores?.[measured]
   if(check)skill+=check.ok?13:-22
   if(opts.tools&&b.scores?.tools?.ok===false)skill-=30
   if(!opts.tools&&b.scores?.json?.ok===false)skill-=16
   let n=skill+(active?9:0)
   if(strategy==='quality')n=skill*1.5+Math.min(16,size)*1.25+(active?3:0)
   if(strategy==='speed')n=skill*.68+Math.min(b.speed||0,100)*.52+(active?25:0)-Math.min(18,(b.ttft||0)/1000)
   if(strategy==='eco')n=skill*.65-size*4+(active?13:0)
   if(gpu&&size&&need>free*.95)n-=35+Math.min(55,(need-free)/1073741824*7)
   if(size&&usable>0&&need>usable)n-=160
   return n
 }
 const resident=gpu&&policy.capacity?.sampled?pool.filter(fits):[]
 return (resident.length?resident:pool).sort((a,b)=>score(b)-score(a))[0]
}
export async function localModels(base) {
 const r=await fetch(base+'/api/tags',{redirect:'error',signal:AbortSignal.timeout(5000)})
 if(!r.ok)throw Error('无法读取 Ollama 模型')
 return (await r.json()).models.filter(m=>!m.remote_host&&!m.remote_model&&localId(m.name)).map(m=>m.name)
}
export async function running(base){
 try{
  const r=await fetch(base+'/api/ps',{redirect:'error',signal:AbortSignal.timeout(1800)})
  const active=(await r.json()).models||[]
  return {loaded:active.map(x=>x.name),full:active.filter(x=>x.size>0&&x.size===x.size_vram).map(x=>x.name),
    partial:active.filter(x=>x.size>0&&x.size_vram>=0&&x.size_vram<x.size).map(x=>x.name),reclaim:active.reduce((sum,m)=>sum+(m.size_vram||0),0)}
 }catch{return {}}
}
async function readPolicy(root){
 if(!root)return {}
 const read=async file=>JSON.parse(await readFile(join(root,file),'utf8'))
 const policy=await read('local-routing.json').catch(e=>{if(e.code==='ENOENT')return {};throw e})
 const capacity=await read('local-capacity.json').catch(()=>null)
 if(capacity&&Date.now()/1000-capacity.time<120)policy.capacity=capacity
 return policy
}
export function gateway({base,token,root,fetchModels=localModels,onActive=()=>{},getPolicy=()=>readPolicy(root)}) {
  // No arbitrary upstream URL, CORS, proxy credentials, cloud model or cloud fallback.
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||!token) throw Error('本地服务配置无效')
  let queue=Promise.resolve()
  const locks=new Map()
  return http.createServer(async(req,res)=>{
    const send=(code,value)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(value))}
    const fail=(code,message)=>send(code,{error:{message,type:'invalid_request_error'}})
    if(req.headers.authorization!=='Bearer '+token || req.headers.origin) return fail(401,'需要本机凭据')
    if(req.method==='GET' && req.url==='/v1/models'){
      try { const available=await fetchModels(base),policy=await getPolicy()
        return send(200,{object:'list',data:[auto,...available.filter(id=>localId(id)&&supports(policy.models?.[id]||{},"completion"))].map(id=>({id,object:'model',owned_by:'PenguinPal'}))})
      }catch{return fail(503,'请先启动本地模型服务')}
    }
    if(req.method!=='POST'||req.url!=='/v1/chat/completions')return fail(404,'仅支持本地聊天')
    let body
    try {
      const parts=[];let size=0
      for await(const chunk of req){size+=chunk.length;if(size>16*1024*1024)return fail(413,'请求过大');parts.push(chunk)}
      body=JSON.parse(Buffer.concat(parts).toString('utf8'))
      if((body.model!==auto&&!localId(body.model))||!Array.isArray(body.messages))throw Error()
    }catch{return fail(400,'模型或消息格式无效')}
    const controller=new AbortController()
    res.once('close',()=>controller.abort())
    const run=async()=>{
      if(res.destroyed)return
      try{
        const last=body.messages.findLast(m=>m.role==='user')?.content
        const text=Array.isArray(last)?last.map(p=>p.text||'').join(' '):String(last??'')
        const image=body.messages.some(m=>Array.isArray(m.content)&&m.content.some(p=>p.type==='image_url'))
        const available=await fetchModels(base),policy=await getPolicy()
        const conversation=body.messages.slice(0,body.messages.findLastIndex(m=>m.role==='user')+1)
        const key=createHash('sha256').update(JSON.stringify([body.user,conversation])).digest('hex')
        const previous=locks.get(key)
        const continuation=['tool','function'].includes(body.messages.at(-1)?.role)
        const pin=body.model===auto&&continuation&&previous?.until>Date.now()?previous.model:body.model
        const model=selectModel(pin,available,text,image,undefined,policy,{tools:!!body.tools?.length,...(root?await running(base):{})})
        if(body.model===auto){
          if(locks.size>=128)locks.delete(locks.keys().next().value)
          locks.set(key,{model,until:Date.now()+1800000})
        }
        onActive(model)
        const response=await fetch(base+'/v1/chat/completions',{method:'POST',redirect:'error',
          signal:AbortSignal.any([controller.signal,AbortSignal.timeout(600000)]),
          headers:{'content-type':'application/json'},body:JSON.stringify({...body,model})})
        res.writeHead(response.status,{'content-type':response.headers.get('content-type')||'application/json'})
        await pipeline(Readable.fromWeb(response.body),res)
      }catch(e){
        if(res.headersSent || res.destroyed)res.destroy()
        else fail(503,e.message?.includes('模型')?e.message:'本地推理不可用，请检查 Ollama 服务。')
      }finally{onActive('')}
    }
    queue=queue.then(run,run)
  })
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const {base,token,port,root}=JSON.parse(process.env.PENGUIN_GATEWAY)
  delete process.env.PENGUIN_GATEWAY
  const server=gateway({base,token,root,onActive:model=>process.stdout.write('active '+model+'\n')})
  server.listen(port,'127.0.0.1',()=>process.stdout.write('ready\n'))
  process.stdin.on('end',()=>{server.closeAllConnections();process.exit(0)})
  process.stdin.resume()
}
