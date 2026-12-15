// Local-only selection. Anchor an agent tool loop to its original user message.
import http from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'

export const gemma = 'gemma4:12b-it-q4_K_M'
export const qwen = 'qwen3.5:9b-q8_0'
export const auto = 'penguin-auto'
export const models = [gemma,qwen]

export function selectModel(choice, installed, text='', image=false, fallback= qwen) {
  const available = models.filter(m=>installed.includes(m))
  if (choice !== auto) {
    if (!available.includes(choice)) throw Error('指定模型未安装，请在「本地 AI」中下载或切换。')
    return choice
  }
  if (!available.length) throw Error('请先在「本地 AI」中下载一个模型。')
  const preferred = image ? gemma
    : /翻译|润色|写作|总结|摘要|周报|文案|translate|summari[zs]e/i.test(text) ? qwen
    : /代码|编程|函数|驱动|项目|调试|编译|截图|重构|报错|修复|仓库|脚本|单元测试|构建|排查|\b(git|makefile|cargo|npm|python|rust|debug|refactor|build|cmake|gcc|kernel|implement|fix|repo|code|test)\b/i.test(text) ? gemma
    : fallback
  return available.includes(preferred) ? preferred : available[0]
}
export async function localModels(base) {
  const r=await fetch(base+'/api/tags',{redirect:'error',signal:AbortSignal.timeout(5000)})
  if (!r.ok) throw Error('无法读取 Ollama 模型')
  return (await r.json()).models.map(m=>m.name)
}

export function gateway({base,token,fetchModels=localModels,onActive=()=>{}}) {
  // No arbitrary upstream URL, CORS, proxy credentials, cloud model or cloud fallback.
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||!token) throw Error('本地服务配置无效')
  let queue=Promise.resolve()
  return http.createServer(async(req,res)=>{
    const send=(code,value)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(value))}
    const fail=(code,message)=>send(code,{error:{message,type:'invalid_request_error'}})
    if(req.headers.authorization!=='Bearer '+token || req.headers.origin) return fail(401,'需要本机凭据')
    if(req.method==='GET' && req.url==='/v1/models'){
      try { const available=await fetchModels(base)
        return send(200,{object:'list',data:[auto,...models.filter(m=>available.includes(m))].map(id=>({id,object:'model',owned_by:'PenguinPal'}))})
      }catch{return fail(503,'请先启动本地模型服务')}
    }
    if(req.method!=='POST'||req.url!=='/v1/chat/completions')return fail(404,'仅支持本地聊天')
    let body
    try {
      const parts=[];let size=0
      for await(const chunk of req){size+=chunk.length;if(size>16*1024*1024)return fail(413,'请求过大');parts.push(chunk)}
      body=JSON.parse(Buffer.concat(parts).toString('utf8'))
      if(![auto,...models].includes(body.model)||!Array.isArray(body.messages))throw Error()
    }catch{return fail(400,'模型或消息格式无效')}
    const controller=new AbortController()
    res.once('close',()=>controller.abort())
    const run=async()=>{
      if(res.destroyed)return
      try{
        const last=body.messages.findLast(m=>m.role==='user')?.content
        const text=Array.isArray(last)?last.map(p=>p.text||'').join(' '):String(last??'')
        const image=Array.isArray(last)&&last.some(p=>p.type==='image_url')
        const model=selectModel(body.model,await fetchModels(base),text,image,gemma)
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
  const {base,token,port}=JSON.parse(process.env.PENGUIN_GATEWAY)
  delete process.env.PENGUIN_GATEWAY
  const server=gateway({base,token,onActive:model=>process.stdout.write('active '+model+'\n')})
  server.listen(port,'127.0.0.1',()=>process.stdout.write('ready\n'))
  process.stdin.on('end',()=>{server.closeAllConnections();process.exit(0)})
  process.stdin.resume()
}
