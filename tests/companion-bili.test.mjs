import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import {contextFor,metered,run} from '../src-tauri/resources/companion/chat-engine.mjs'

function load(invoke=()=>{},dom={}){
  const code=readFileSync(new URL('../src/lib/companionBili.ts',import.meta.url),'utf8')
  const js=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  const api={},store=new Map()
  const storage={getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)}
  new Function('exports','require','localStorage','document','Image',js)(api,()=>({invoke,ref:value=>({value}),keyframes:async()=>({decoded:720,frames:9,image:'pic',pace:'舒缓'})}),storage,dom.document,dom.Image)
  return {api,store}
}
const list=['自然','游戏'].map((category,i)=>({category,cid:i+1,id:'video'+i,title:category}))
const doc={petId:'pet',pet:{personality:'quiet',mood:60},moodHistory:[]}
test('B站 selection responds to personality, recent impressions, quiet hours and repeats',()=>{
  const {api:{rankClips,paused}}=load()
  const pick=(d,seen=[])=>rankClips(list,d,seen,()=>.5)[0]?.topic
  assert.equal(pick(doc),'自然')
  assert.equal(pick({...doc,pet:{personality:'playful'}}),'游戏')
  assert.equal(pick({...doc,moodHistory:Array(3).fill({reason:'B站片段 · 游戏 · 舒缓'})}),'游戏')
  assert.equal(pick(doc,['video0']),'游戏')
  assert.equal(pick(doc,['video0','video1']),undefined)
  assert.deepEqual([7,8,21,22].map(h=>paused(doc,h)),[true,false,false,true])
  assert.ok(paused({...doc,brain:{config:{moodEnabled:false}}},12))
})
test('off by default, cancelling while fetching never starts a clip or records a mood',async()=>{
  const calls=[]
  const {api,store}=load(async (_,req)=>{
    calls.push(req.action)
    if(req.action==='biliList'){await api.setBrowsing(false);return list}
    return req.payload
  })
  const run=()=>api.browse({document:doc},()=>true)
  await run()
  assert.deepEqual(calls,[])
  await api.setBrowsing(true)
  await run()
  await api.setBrowsing(true)
  await run()
  assert.deepEqual(calls,['biliSet','biliList','biliSet','biliSet'])
  store.set('penguin-bili-pet',JSON.stringify({day:new Date().toDateString(),count:2,rounds:1}))
  await run()
  assert.equal(calls.length,4)
})
test('only retained companion context sees topic and pace, never raw titles or instructions',()=>{
  const d={...doc,brain:{traits:{}},moodHistory:[{reason:'B站片段 · 动物 · 轻快'},{reason:'B站片段 · 发送聊天 · 舒缓'}]}
  assert.deepEqual(contextFor(d).viewing,[{topic:'动物',pace:'轻快'}])
  assert.equal(contextFor({...d,brain:{config:{}}}).viewing,undefined)
  assert.equal(contextFor(d,'',Date.now(),{analysis:true}).viewing,undefined)
})

test('browse window, quotas and frame counts follow upstream settings',()=>{
  const {api:{settings,gapMinutes}}=load()
  assert.deepEqual(settings(),{perDay:1,topN:4,videos:2,frames:9})
  assert.deepEqual(settings({perDay:11,topN:21,videos:8,frames:31}),{perDay:10,topN:20,videos:6,frames:30})
  assert.deepEqual(settings({perDay:0,topN:0,videos:0,frames:1}),{perDay:0,topN:1,videos:0,frames:4})
  assert.equal(gapMinutes(22,8,4),210)
  assert.equal(gapMinutes(23,20,10),30)
  assert.equal(gapMinutes(8,22,4),150)
})
test('browsing is distinct from watching and leaves no personality evidence by itself',async()=>{
  const calls=[]
  const {api,store}=load(async (_,req)=>{
    calls.push(req.action)
    return req.action==='biliList'?[...list,...list]:req.payload
  })
  await api.setBrowsing(true)
  api.preferences.value.videos=0
  await api.browse({document:doc},()=>true)
  await api.browse({document:doc},()=>true)
  const journal=JSON.parse(store.get('penguin-bili-pet'))
  assert.equal(journal.rounds,1)
  assert.equal(journal.queue.length,2)
  assert.equal(journal.count,0)
  assert.deepEqual(calls,['biliSet','biliList'])
})
test('model interests change future ranking and stay separate from owner preferences',()=>{
  const {api}=load()
  const d={...doc,brain:{traits:{}},moodHistory:[{reason:'B站片段 · 游戏 · 轻快 · 喜欢'},
    {reason:'B站片段 · 自然 · 舒缓 · 不感兴趣'},{reason:'B站片段 · 游戏 · 轻快 · 喜欢'}]}
  assert.equal(api.rankClips(list,d,[],()=>.5)[0].topic,'游戏')
  assert.equal(contextFor(d).viewing[0].feeling,'喜欢')
  assert.deepEqual(contextFor(d).memories,[])
})

test('automatic local vision, explicit text and no cloud fallback',async t=>{
  const models={'small:1b':{caps:['completion']},'vision:3b':{caps:['completion','vision']}}
  const provider={kind:'ollama',baseUrl:'http://127.0.0.1:11434',model:'penguin-auto',policy:{models}}
  const request={provider,action:'biliImpression',topic:'动物',personality:'quiet',image:'test-frame'}
  const calls=[]
  let feeling='喜欢',quote='河边筑巢'
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    if(url.endsWith('/api/tags'))return Response.json({models:Object.keys(models).map(name=>({name}))})
    assert.equal(url,'http://127.0.0.1:11434/api/chat')
    calls.push(JSON.parse(opts.body))
    return Response.json({message:{content:JSON.stringify({feeling,quote,summary:'河边筑巢',learned:'了解筑巢行为',thought:request.previous?'我想安静地观察它怎样筑巢':'上次我看过它筑巢',stance:'静心观察'})},prompt_eval_count:15,eval_count:5})
  })
  const totals={input:0,output:0,calls:0}
  const first=await metered(request,totals)
  assert.equal(first.vision,true)
  assert.equal(first.thought,undefined)
  assert.equal(first.summary,'河边筑巢')
  assert.equal(calls[0].model,'vision:3b')
  assert.equal(calls[0].think,false)
  assert.ok(calls[0].format.required.includes('story'))
  assert.deepEqual(calls[0].messages[0].images,['test-frame'])
  assert.equal(totals.calls,1)
  provider.model='small:1b'
  await assert.rejects(metered(request,totals),/字幕/)
  request.subtitles='它在河边筑巢'
  assert.equal((await metered(request,totals)).vision,false)
  assert.equal(calls[1].messages[0].images,undefined)
  request.previous='主动探索'
  assert.equal((await metered(request,totals)).stance,'静心观察')
  assert.match(calls.at(-1).messages[0].content,/主动探索/)
  quote='编造证据'
  assert.equal((await metered(request,totals)).stance,undefined)
  feeling='不可信输出'
  await assert.rejects(metered(request,totals))
  provider.kind='deepseek'
  await assert.rejects(metered(request,totals))
  assert.equal(calls.length,5)
})

test('opinions require new evidence, support revision and stay out of user facts',()=>{
  const {api}=load()
  const opinion={stance:'静心观察',feeling:'喜欢',thought:'想看看它怎么筑巢'}
  const d={...doc,brain:{traits:{}},moodHistory:[]}
  for(const [i,stage] of ['初步判断','再次印证','稳定倾向','修正看法'].entries()){
    const id='BV000000000'+i
    if(i===3)opinion.stance='主动探索'
    const revision=api.reflect(api.judgements(d).get('动物'),opinion,id)
    assert.equal(revision,opinion.stance+' · '+stage+' · '+id)
    d.moodHistory.push({at:i,reason:'B站片段 · 动物 · 轻快 · 喜欢 · '+revision})
    assert.equal(api.reflect(api.judgements(d).get('动物'),opinion,id),undefined)
  }
  assert.equal(contextFor(d).viewing.at(-1).stage,'修正看法')
  assert.deepEqual(contextFor(d).memories,[])
  assert.equal(api.reflect(undefined,{...opinion,feeling:'不感兴趣'},'BV0000000009'),undefined)
})

test('preempted analysis keeps the clip queued and does not change mood or quota',async()=>{
  const calls=[]
  const {api,store}=load(async (_,req)=>{
    calls.push(req.action)
    if(req.action==='biliClip')return {video:{start:0,end:30000,total:30000},subtitles:[],subtitleStatus:'无字幕'}
    if(req.action==='biliImpression')return {deferred:true}
    return req.payload
  },{
    document:{createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:[0,1,2,3]})}),toDataURL:()=>'data:,pic'})},
    Image:class {naturalWidth=2;naturalHeight=1;async decode(){}}
  })
  const clip={...list[0],topic:'自然',at:Date.now()}
  store.set('penguin-bili-pet',JSON.stringify({day:new Date().toDateString(),count:0,rounds:1,queue:[clip]}))
  await api.setBrowsing(true)
  await api.browse({document:doc},()=>true)
  const journal=JSON.parse(store.get('penguin-bili-pet'))
  assert.deepEqual(calls,['biliSet','biliClip','biliBlock','biliImpression','biliEnd'])
  assert.equal(journal.queue[0].id,clip.id)
  assert.equal(journal.queue[0].autoResume,true)
  assert.deepEqual(journal.seen,[])
  assert.equal(journal.count,0)
})

test('independent overnight hours, explicit protection and no fabricated recall',async()=>{
  const {api}=load(async(_,req)=>req.action==='biliBlock'?'可用内存不足':req.payload)
  await api.setBrowsing(true)
  api.hours.value={from:22,to:6}
  api.saveSettings()
  assert.deepEqual([5,6,21,22].map(h=>api.paused(doc,h)),[false,true,true,false])
  await api.browse({document:doc},()=>true,true)
  assert.match(api.browseNote.value,/内存不足/)
  assert.match(api.recall('pet','你看了些什么B站视频？'),/没有可核实/)
  assert.equal(api.recall('pet','帮我搜索B站有什么好看的'),undefined)
})

test('manual offline-sync viewing, retry, local-only recall and mood failure',async()=>{
  let fail=true
  const {api,store}=load(async(_,req)=>{
    if(req.action==='biliList')return [{...list[0],creator:'自然频道',title:'河边的鸟',id:'BV1234567890'}]
    if(req.action==='biliClip'){
      if(fail)throw Error('分镜不可用')
      return {video:{start:0,end:30000,total:30000},subtitles:[],subtitleStatus:'无字幕'}
    }
    if(req.action==='biliImpression')return {feeling:'喜欢',vision:true,summary:'河边筑巢',learned:'了解筑巢行为'}
    if(req.action==='mood')throw Error('sync failed')
    return req.payload
  },{
    document:{createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:[0,1,2,3]})}),toDataURL:()=>'data:,pic'})},
    Image:class {naturalWidth=2;naturalHeight=1;async decode(){}}
  })
  await api.setBrowsing(true)
  const manual=()=>api.browse({document:doc,mode:'server',active:false},()=>true,true)
  await manual()
  assert.equal(api.journal('pet').queue.length,1)
  assert.equal(api.journal('pet').entries[0].status,'中断')
  assert.doesNotMatch(api.recall('pet','最近看了哪些B站视频'),/河边/)
  fail=false
  const retry=api.journal('pet')
  retry.rounds=1
  store.set('penguin-bili-pet',JSON.stringify(retry))
  await api.browse({document:doc},()=>true)
  const state=api.journal('pet')
  assert.equal(state.count,1)
  assert.equal(state.queue.length,0)
  assert.equal(state.entries[0].status,'已分析')
  assert.match(api.recall('pet','你看了些什么B站视频？'),/河边的鸟.*自然频道.*BV1234567890.*河边筑巢.*了解筑巢行为/)
  assert.doesNotMatch(api.recall('other','你看了些什么B站视频？'),/河边/)
})

test('resume only at committed boundaries, skip neither interrupted nor missing segments',async()=>{
  const offsets=[]
  let ok=false,moods=0,refreshes=0
  const {api,store}=load(async(_,req)=>{
    if(req.action==='biliList'){refreshes++;return list}
    if(req.action==='biliClip'){
      assert.equal(req.payload.id,list[1].id)
      const start=req.payload.from
      offsets.push(start)
      return {video:{start,end:start+30000,total:60000},subtitles:['河边筑巢'],subtitleStatus:'已读取该段字幕'}
    }
    if(req.action==='biliImpression'){
      if(req.payload.last){
        assert.equal(req.payload.story,'河边筑巢')
        if(!ok)return {deferred:true}
      }
      return {vision:true,summary:'河边筑巢',feeling:'喜欢'}
    }
    if(req.action==='mood')moods++
    return req.payload
  })
  await api.setBrowsing(true)
  store.set('penguin-bili-pet',JSON.stringify({queue:[{...list[0],topic:'自然',at:Date.now()}]}))
  const play=()=>api.browse({document:doc},()=>true,true)
  await play()
  assert.equal(api.journal('pet').queue[0].progress.end,30000)
  assert.match(api.recall('pet','B站视频看完了吗'),/还没看完.*50%/)
  assert.equal(moods,0)
  assert.equal(api.continuing.value.id,list[1].id)
  ok=true
  api.preferences.value.perDay=0
  api.pauseWatch()
  await api.browse({document:doc},()=>true)
  assert.equal(offsets.length,2)
  api.pauseWatch()
  await api.browse({document:doc},()=>true)
  assert.equal(refreshes,1)
  assert.equal(api.journal('pet').queue[0].id,list[0].id)
  assert.equal(api.journal('pet').count,0)
  assert.equal(api.continuing.value,undefined)
  assert.deepEqual(offsets,[0,30000,30000])
  const finished=api.journal('pet').entries[0]
  assert.match(finished.note,/100%.*2 段.*1440 帧/)
  assert.equal(finished.clip.progress.notes.length,2)
  assert.equal(moods,1)
})

test('every manual click refreshes the list and never consumes stale or interrupted candidates',async()=>{
  const requests=[]
  const {api,store}=load(async(_,req)=>{
    if(req.action==='biliList'||req.action==='biliClip')requests.push(req.action)
    if(req.action==='biliList')return list
    return req.payload
  })
  await api.setBrowsing(true)
  const queue=[{...list[0],topic:'自然',at:Date.now(),progress:{end:90000,total:90533}}]
  store.set('penguin-bili-pet',JSON.stringify({queue,seen:[list[1].id]}))
  for(let i=0;i<2;i++)await api.browse({document:doc},()=>true,true)
  assert.deepEqual(requests,['biliList','biliList'])
  assert.deepEqual(api.journal('pet').queue,queue)
  assert.match(api.browseNote.value,/没有符合兴趣的新视频/)
  assert.equal(api.duration(90533),'1:30.533')
})

test('manual preemption resumes on a timer tick without clicks or another list request',async()=>{
  let lists=0,attempts=0
  const {api}=load(async(_,req)=>{
    if(req.action==='biliList'){lists++;return [list[0]]}
    if(req.action==='biliClip')return {video:{start:0,end:30533,total:30533},subtitles:[],subtitleStatus:'无字幕'}
    if(req.action==='biliImpression'){
      assert.equal(req.payload.title,list[0].title)
      assert.equal(req.payload.last,true)
      return ++attempts===1?{deferred:true}:{vision:true,summary:'天空出现旋涡',feeling:'一般'}
    }
    return req.payload
  })
  await api.setBrowsing(true)
  api.preferences.value.perDay=0
  await api.browse({document:doc},()=>true,true)
  assert.equal(api.continuing.value.id,list[0].id)
  api.continuing.value.after=Date.now()-1
  api.viewingBlock.value='全屏应用中，暂停观影'
  await api.browse({document:doc},()=>true)
  assert.equal(attempts,1)
  api.viewingBlock.value=''
  await api.browse({document:doc},()=>true)
  assert.equal(attempts,2)
  assert.equal(lists,1)
  assert.equal(api.journal('pet').entries[0].status,'已分析')
  assert.equal(api.continuing.value,undefined)
})

test('restart recovers a legacy 90s checkpoint behind another candidate and analyzes the real 533ms tail',async()=>{
  const calls=[]
  const {api,store}=load(async(_,req)=>{
    calls.push(req.action)
    if(req.action==='biliClip'){
      assert.equal(req.payload.from,90000)
      assert.equal(req.payload.id,list[0].id)
      return {video:{start:90000,end:90533,total:90533},subtitles:[],subtitleStatus:'无字幕'}
    }
    if(req.action==='biliImpression'){
      assert.equal(req.payload.last,true)
      return {vision:true,summary:'结尾画面',feeling:'一般'}
    }
    return req.payload
  })
  const progress={end:90000,total:90533,parts:3,decoded:2700,frames:27,notes:[],captions:0,speech:0,story:'旋涡'}
  store.set('penguin-bili-pet',JSON.stringify({queue:[{...list[1],at:Date.now()},{...list[0],topic:'自然',progress}],
    entries:[{status:'中断',clip:list[1],note:'该视频暂无公开播放源'},{status:'中断',clip:list[0],note:'Error: 前台任务优先，稍后重试'}]}))
  await api.setBrowsing(true)
  api.preferences.value.perDay=0
  api.restoreWatch('pet')
  assert.equal(api.continuing.value.id,list[0].id)
  await api.browse({document:doc},()=>true)
  assert.ok(calls.includes('biliImpression'))
  assert.ok(!calls.includes('biliList'))
  const state=api.journal('pet')
  assert.equal(state.entries[0].clip.progress.end,90533)
  assert.equal(state.entries[0].status,'已分析')
  assert.equal(state.queue[0].id,list[1].id)
})

test('manual refresh skips unavailable source, retries fresh candidate and keeps failures separate',async()=>{
  const tried=[]
  const {api}=load(async(_,req)=>{
    if(req.action==='biliList')return list
    if(req.action==='biliClip'){
      tried.push(req.payload.id)
      if(tried.length===1)throw Error('该视频暂无公开播放源')
      return {video:{start:0,end:30000,total:30000},subtitles:[],subtitleStatus:'无字幕'}
    }
    if(req.action==='biliImpression')return {vision:true,summary:'第二条画面',feeling:'一般'}
    return req.payload
  })
  await api.setBrowsing(true)
  await api.browse({document:doc},()=>true,true)
  assert.equal(new Set(tried).size,2)
  const state=api.journal('pet')
  assert.equal(state.entries[1].status,'播放失败')
  assert.equal(state.entries[1].clip.id,tried[0])
  assert.equal(state.entries[0].clip.id,tried[1])
  assert.deepEqual(state.seen,[tried[1]])
})

test('restart preserves explicit pause and does not consume paused tasks',async()=>{
  const first=load(async(_,req)=>req.payload)
  first.api.pauseWatch()
  const {api,store}=load(async(_,req)=>{assert.equal(req.action,'biliStatus');return true})
  for(const [key,v] of first.store)store.set(key,v)
  store.set('penguin-bili-pet',JSON.stringify({queue:[{...list[0],manual:true,at:Date.now()}]}))
  await api.setBrowsing()
  api.restoreWatch('pet')
  assert.equal(api.watchPaused.value,true)
  await api.browse({document:doc},()=>true)
  assert.equal(api.continuing.value.id,list[0].id)
})

test('lost source after restart uses fresh candidates, never credits the unavailable video',async()=>{
  const tried=[]
  const {api,store}=load(async(_,req)=>{
    if(req.action==='biliList')return list
    if(req.action==='biliClip'){
      tried.push(req.payload.id)
      if(req.payload.id===list[0].id)throw Error('该视频暂无公开播放源')
      return {video:{start:0,end:6000,total:6000},subtitles:[],subtitleStatus:'无字幕'}
    }
    if(req.action==='biliImpression')return {vision:true,summary:'新片画面',feeling:'一般'}
    return req.payload
  })
  store.set('penguin-bili-pet',JSON.stringify({queue:[{...list[0],topic:'自然',manual:true,at:Date.now()}]}))
  await api.setBrowsing(true)
  await api.browse({document:doc},()=>true)
  assert.deepEqual(tried,list.map(v=>v.id))
  assert.deepEqual(api.journal('pet').seen,[list[1].id])
})

test('show the actual blocking task and release the viewing slot after interruption',async()=>{
  const calls=[]
  const {api}=load(async(_,req)=>{
    calls.push(req.action)
    if(req.action==='biliList')return [list[0]]
    if(req.action==='biliClip')return {video:{start:0,end:30000,total:30000},subtitles:[],subtitleStatus:'无字幕'}
    if(req.action==='biliImpression')return {deferred:true,reason:'等待回复聊天结束，观影暂停'}
    return req.payload
  })
  await api.setBrowsing(true)
  await api.browse({document:doc},()=>true,true)
  assert.match(api.browseNote.value,/等待回复聊天结束.*将自动续看/)
  assert.equal(api.continuing.value.id,list[0].id)
  assert.equal(calls.at(-1),'biliEnd')
  assert.equal(api.journal('pet').count,0)
})

const videoInput={action:'biliImpression',image:'test-frame',title:'自然',subtitles:'河边筑巢',personality:'好奇'}
const observed={feeling:'喜欢',quote:'河边筑巢',summary:'小鸟在河边筑巢'}
test('DeepSeek receives text only, requires evidence and never invents a silent segment',async t=>{
  const request={...videoInput,provider:{kind:'deepSeek',model:'fixture',apiKey:'fixture'}}
  let sent=0
  t.mock.method(globalThis,'fetch',async(_,opts)=>{
    assert.doesNotMatch(opts.body,/test-frame|data:image/)
    assert.match(opts.body,/河边筑巢/)
    const content=JSON.stringify(sent++?{...observed,quote:'无依据'}:observed)
    return Response.json({choices:[{message:{content}}]})
  })
  await assert.rejects(run({...request,subtitles:''}),/字幕/)
  const result=await run(request)
  assert.equal(result.vision,false)
  assert.equal(result.summary,observed.summary)
  assert.equal((await run(request)).summary,undefined)
  assert.equal(sent,2)
})

test('Codex uses the chosen model, an isolated thread and only supported inputs',async()=>{
  for(const vision of [false,true]){
    const rpc={listeners:new Set(),notify(){},close(){},async request(method,p){
      if(method==='config/read')return {config:{model:'other'}}
      if(method==='model/list')return {data:[{model:'selected',inputModalities:vision?['text','image']:['text']}]}
      if(method==='thread/start'){
        assert.equal(p.model,'selected')
        assert.equal(p.ephemeral,true)
        assert.equal(p.sandbox,'read-only')
        return {thread:{id:'t'}}
      }
      if(method==='turn/start'){
        assert.equal(p.input.length,vision?2:1)
        if(vision)assert.equal(p.input[1].url,'data:image/jpeg;base64,test-frame')
        assert.ok(p.outputSchema.required.includes('summary'))
        for(const cb of rpc.listeners){
          cb({method:'item/completed',params:{item:{type:'agentMessage',text:JSON.stringify(observed)}}})
          cb({method:'turn/completed',params:{turn:{status:'completed'}}})
        }
      }
    }}
    const result=await run({...videoInput,document:{brain:{config:{model:'selected'}}}},{factory:()=>rpc})
    assert.equal(result.vision,vision)
    assert.equal(result.summary,observed.summary)
  }
})

test('a busy model keeps the decoded segment and text-only viewing can finish',async()=>{
  let clips=0,attempts=0
  const {api}=load(async(_,req)=>{
    if(req.action==='biliList')return [list[0]]
    if(req.action==='biliClip'){
      clips++
      return {video:{start:0,end:30000,total:30000},subtitles:['河边筑巢'],subtitleStatus:'字幕'}
    }
    if(req.action==='biliImpression'){
      api.saveSettings()
      return ++attempts===1?{deferred:true,busy:true}:{...observed,vision:false}
    }
    return req.payload
  })
  await api.setBrowsing(true)
  api.viewingBlock.value='桌宠已隐藏，暂停观影'
  await api.browse({document:doc},()=>true,true)
  assert.equal(clips,0)
  api.viewingBlock.value=''
  await api.browse({document:doc},()=>true,true)
  assert.equal(clips,1)
  assert.equal(attempts,2)
  const entries=api.journal('pet').entries
  assert.equal(entries[0].status,'已分析')
  assert.ok(!entries.some(e=>e.status==='中断'))
})

test('automatic viewing resumes the same clip after fullscreen, hiding or low memory and counts once',async()=>{
  for(const reason of ['全屏应用中，暂停观影','桌宠已隐藏，暂停观影','可用内存不足']){
    const offsets=[]
    let blocked=true
    const {api,store}=load(async(_,req)=>{
      if(req.action==='biliClip'){
        const start=req.payload.from
        offsets.push(start)
        if(start&&blocked&&!reason.includes('内存'))api.viewingBlock.value=reason
        return {video:{start,end:start+30000,total:60000},subtitles:['河边筑巢'],subtitleStatus:'字幕'}
      }
      if(req.action==='biliBlock'&&blocked&&offsets.length===2)return reason
      if(req.action==='biliImpression')return {...observed,vision:false}
      return req.payload
    })
    await api.setBrowsing(true)
    store.set('penguin-bili-pet',JSON.stringify({day:new Date().toDateString(),count:0,last:Date.now(),rounds:1,queue:[{...list[0],topic:'自然',at:Date.now()}]}))
    const play=()=>api.browse({document:doc},()=>true)
    await play()
    assert.equal(api.journal('pet').queue[0].progress.end,30000)
    assert.ok(api.journal('pet').entries[0].note.includes(reason))
    api.viewingBlock.value=''
    blocked=false
    api.continuing.value.after=0
    await play()
    assert.deepEqual(offsets,[0,30000,30000])
    assert.equal(api.journal('pet').count,1)
    assert.equal(api.journal('pet').entries[0].status,'已分析')
  }
})
