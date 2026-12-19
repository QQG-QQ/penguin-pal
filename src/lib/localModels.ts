export interface Hardware {temperature?:number;watts?:number;gpu?:string; vram?:number; vfree?:number; ram?:number; available?:number; free?:number}
export type Entry = {name:string;size:number;kvBytes?:number;context_length?:number;size_vram?:number;expires_at?:string;digest?:string;caps?:string[];license?:string;context?:number|string;revision?:string;file?:string;parts?:number;label?:string;blocked?:string;details?:{parameter_size?:string;quantization_level?:string}}
export type Family = {id:string;source:string;summary:string;caps:string[];publisher?:string;base?:string;popularity?:number;date?:string;license?:string;revision?:string}
export type Catalog = {updated:number;checked?:number;families:Family[];versions:Record<string,Entry[]>;warnings?:string[]}
export type Bench = {at:number;speed:number;peak:number;ttft?:number;load?:number;scores:Record<string,{ok:boolean;error?:string;sample?:string}>}
export type Rule = {effort?:string;limit?:number;role?:string;enabled?:boolean;bench?:Bench;revision?:string}
export type Policy = {maxTemp?:number;keepMinutes?:number;learningModel?:string;strategy:string;daily:boolean;game:boolean;models:Record<string,Rule>}
export const roles:Record<string,string>={auto:'自动判断',chat:'日常聊天',writing:'写作翻译',code:'代码开发',thinking:'逻辑推理',vision:'图片理解',tools:'工具调用',background:'后台陪伴'}
export const tests:Record<string,string>={writing:'中文指令',thinking:'数学',python:'Python',cpp:'C++',embedded:'嵌入式',json:'JSON',vision:'图片理解',tools:'工具调用'}
export const strategies:Record<string,string>={balanced:'均衡',quality:'质量优先',speed:'速度优先',eco:'节省资源'}
const labels:Record<string,string>={...roles,completion:'对话',audio:'音频',embedding:'向量'}
const GiB=1073741824
export const gb=(n?:number)=>typeof n==='number'?(n/GiB).toFixed(n<GiB?2:1)+' GiB':'未检测'
export const family=(id:string)=>id.split(':')[0]
export const tag=(id:string)=>id.split(':')[1]
export const dateText=(seconds?:number)=>seconds?new Date(seconds*1000).toLocaleString('zh-CN',{hour12:false}):'内置精选'
export const capabilities=(caps?:string[])=>caps?.map(c=>labels[c]||c).join(' · ')||'待验证'
export const displayName=(v:Entry)=>v.blocked?family(v.name)+':'+v.label:v.name
export const versionLabel=(v:Entry)=>[v.label||tag(v.name),v.size?gb(v.size):'总大小未知',
  v.parts&&v.parts>1?v.parts+' 卷':'',v.blocked?'仅查看':''].filter(Boolean).join(' · ')
export function groupRepos<T extends {f:Family}>(rows:T[], chosen:Record<string,string>){
  const groups=new Map<string,T[]>()
  for(const row of rows){
    const key=row.f.base||row.f.id
    const matches=groups.get(key)
    if(matches)matches.push(row)
    else groups.set(key,[row])
  }
  return Array.from(groups,([key,items])=>({
    ...(items.find(item=>item.f.id===chosen[key])||items[0]), key,
    repos:items.map(item=>item.f).sort((a,b)=>a.id.localeCompare(b.id))
  }))
}
export function spec(v:Entry){
  if(v.blocked)return v.label||'仅查看'
  const p=v.details?.parameter_size||v.name.match(/(?:^|[:\-])([\d.]+[bm])(?:-|$)/i)?.[1]?.toUpperCase()
  const q=v.details?.quantization_level||tag(v.name)?.match(/(?:^|-)((?:I?Q\d[\w]*|BF16|F16|F32))$/i)?.[1]?.toUpperCase()
  return [p,q].filter(Boolean).join(' · ')||tag(v.name)
}
// Mirror local_ai/context.rs for live previews, including uninstalled entries.
export function autoWindow(v:Entry,h:Hardware,reclaim:number){
  const cap=Number(v.context)>0?Number(v.context):8192
  const gpu=Math.min(h.vram||0,(h.vfree||0)+reclaim),ram=h.available||0
  if(!v.size||!(gpu+ram))return Math.min(cap,4096)
  const base=v.size*1.10+0.65*GiB
  const budget=!h.vram?ram*.55:gpu*.92>=base+.375*GiB?gpu*.92:Math.min(base+.375*GiB,gpu*.92+ram*.55)
  const tokens=Math.max(2048,(budget-base)/(v.kvBytes||98304))
  return Math.min(cap,2**Math.floor(Math.log2(tokens)))
}
export function estimate(v:Entry,h:Hardware,reclaim:number,owned:boolean,ctx:number){
  const need=v.size*1.1+GiB*0.65+ctx*(v.kvBytes||98304)
  const storage=v.size*1.1+GiB
  const free=Math.min(h.vram||0,(h.vfree??h.vram??0)+reclaim)
  const disk=!owned&&h.free!=null&&h.free<storage
  const base={need,storage,disk}
  if(!v.size)return {...base,rank:-3,title:'无法估算',hint:'权重大小不完整'}
  if(disk)return {...base,rank:-2,title:'磁盘不足',hint:'建议先清理安装盘'}
  if(!h.vram&&!h.ram)return {...base,rank:0,title:'待检测',hint:'资源信息不足'}
  if(need<=free)return {...base,rank:4,title:'适合本机',hint:'释放当前模型后预计可全显存运行'}
  if(need<=(h.vram||0))return {...base,rank:3,title:'显存紧张',hint:'建议关闭占用显存的应用'}
  if(need<=free+(h.available||0)*.7)return {...base,rank:2,title:'混合运行',hint:'部分计算可能转到 CPU，响应较慢'}
  if(need<=(h.vram||0)+(h.ram||0)*.75)return {...base,rank:1,title:'资源紧张',hint:'可用内存偏少，建议选择更小量化'}
  return {...base,rank:-1,title:'预计内存不足',hint:'请优先选择更小的量化版本'}
}
export function useCase(f:Family){
  if(/coder|code|starcoder|devstral/i.test(f.id))return '代码补全、调试与开发'
  if(/reason|r1|think|qwq|math/i.test(f.id))return '数学、逻辑与多步推理'
  if(f.caps?.includes('vision'))return '多模态对话与图片理解'
  if(f.caps?.includes('tools'))return '对话与工具调用'
  if(/qwen|glm|yi-|deepseek|baichuan/i.test(f.id))return '中文问答与写作'
  return '通用对话候选'
}

export function expiryText(expires:string|undefined,now:number){
  if(!expires)return '未提供释放时间'
  const end=Date.parse(expires)
  if(!Number.isFinite(end))return '未提供释放时间'
  if(end-now>86400000)return '长期保留'
  const seconds=Math.ceil((end-now)/1000)
  if(seconds<=0)return '等待引擎卸载'
  return '预计 '+Math.floor(seconds/60)+' 分 '+String(seconds%60).padStart(2,'0')+' 秒后释放'
}
