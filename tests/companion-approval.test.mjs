import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import {ref,computed,watch,nextTick,reactive} from 'vue'

// Exercise the same Vue setup code as the desktop, replacing only Tauri IPC.
function mount(...plans){
 const code=readFileSync(new URL('../src/components/CompanionChat.vue',import.meta.url),'utf8').split('<script setup lang="ts">')[1].split('</script>')[0].replace(/^import .*$/gm,'')
 const js=ts.transpile(code,{target:ts.ScriptTarget.ES2022})
 const props=reactive({active:true,native:false,session:'first'})
 const calls=[],records=[]
 const invoke=async(_, {action,payload})=>{
   if(action==='recordPcTurn'){records.push(payload);return {turnId:'turn'+records.length}}
   if(action==='llmGet')return {provider:'ollama',localModel:'local:1'}
   if(action==='localChoices')return ['local:1']
   calls.push([action,payload])
   if(payload?.id==='plan'){
     const next=plans.shift()
     return next==='answer'||!next?{proposal:'answer',answer:'已完成'}:typeof next==='string'?{proposal:next}:next
   }
   if(['search','readWeb'].includes(payload?.id))return {links:['https://example.org/'],text:'public result'}
   if(payload?.id==='command')return {declined:true}
   if(payload?.id==='report')return {text:'GPU test'}
   if(payload?.id==='analyze')return {text:'analysis',model:'local:1'}
   return {}
 }
 const setup=new Function('ref','watch','computed','defineProps','defineEmits','invoke','nextTick',js+';return {text,send,approve,decline,pending,grants,delegate,revoke,tasks,current,llm,error,rows,webMode}')
 const state=setup(ref,watch,computed,()=>props,()=>()=>{},invoke,nextTick)
 props.native=true
 state.llm.value={provider:'ollama',localModel:'local:1'}
 const ask=async prompt=>{state.text.value=prompt;await state.send()}
 return {...state,props,calls,ask,records}
}
test('the entire multiline request reaches the model, and approval resumes that request',async()=>{
 const q='分析一下我电脑配置，如果我想安装\ndeepseek-v4.1-flash本地部署，需要升级电脑什么配置'
 const t=mount('report')
 await t.ask(q)
 assert.equal(t.calls.length,1)
 assert.equal(t.calls[0][1].question,q)
 assert.equal(t.pending.value.id,'report')
 await t.approve()
 assert.deepEqual(t.calls.map(c=>c[1].id),['plan','report','plan'])
 assert.equal(t.calls[2][1].steps[0].text,'GPU test')
 assert.equal(t.current.value.reply,'已完成')
 assert.equal(t.error.value,'')
 t.props.active=false
 assert.equal(t.tasks.value.length,1)
 assert.deepEqual(t.records,[{session:'first',input:q,reply:'已完成'}])
})
test('a second tool request needs its own approval and rejection stops the loop',async()=>{
 const t=mount('report','notepad')
 await t.ask('请调查并记录结果')
 await t.approve()
 assert.equal(t.pending.value.id,'notepad')
 await t.decline()
 assert.deepEqual(t.calls.map(c=>c[1].id),['plan','report','plan'])
 assert.ok(t.current.value.reply.includes('拒绝'))
})
test('delegation never skips native shell approval or retries a declined command',async()=>{
 const t=mount('report',{proposal:'command',command:'Get-Location'})
 t.delegate.value=true
 await t.ask('请查看电脑和目录')
 assert.deepEqual(t.calls.map(c=>c[1].id),['plan','report','plan','command'])
 assert.deepEqual(t.calls.at(-1)[1],{id:'command',command:'Get-Location'})
 assert.ok(t.current.value.reply.includes('拒绝'))
 t.props.active=false
 assert.equal(t.delegate.value,false)
})
test('remember approval for a single action only and clear on session change',async()=>{
 const t=mount('notepad','answer','notepad','answer','cmd','notepad')
 await t.ask('帮我开记事本')
 await t.approve(true)
 await t.ask('再开一个')
 assert.equal(t.calls.filter(c=>c[1].id==='notepad').length,2)
 await t.ask('打开 CMD')
 assert.equal(t.pending.value.id,'cmd')
 await t.decline()
 t.props.session='second'
 await t.ask('打开记事本')
 assert.equal(t.pending.value.id,'notepad')
})
test('duplicate tool steps stop, and normal chat remains available',async()=>{
 const t=mount('report','report','none')
 t.delegate.value=true
 await t.ask('看看我的配置')
 assert.equal(t.calls.filter(c=>c[1].id==='report').length,1)
 await t.ask('你好')
 assert.equal(t.calls.at(-1)[0],'send')
})

test('closing during an approved operation continues to the next approval',async()=>{
 const t=mount('report','notepad','answer')
 await t.ask('先查配置再打开记事本')
 const work=t.approve(true)
 t.props.active=false
 await work
 assert.equal(t.pending.value.id,'notepad')
 assert.deepEqual(t.grants.value,[])
 t.props.active=true
 await nextTick()
 await t.approve()
 assert.equal(t.records.length,1)
 t.props.view={document:{conversations:[
   {session:'first',role:'user',id:'turn1-0',text:'先查配置再打开记事本'},
   {session:'first',role:'assistant',id:'turn1-1',text:'已完成'}
 ]}}
 assert.equal(t.rows.value.length,1)
 t.tasks.value=[]
 assert.equal(t.rows.value.length,2)
 assert.equal(t.rows.value[1].m.text,'已完成')
 assert.equal(t.records[0].reply,'已完成')
})
test('a direct local answer completes while hidden and is recorded once',async()=>{
 const t=mount('answer')
 const work=t.ask('继续分析')
 t.props.active=false
 await work
 assert.equal(t.records.length,1)
 t.props.active=true
 await nextTick()
 assert.equal(t.current.value.reply,'已完成')
})

const search={proposal:'search',command:'example'}
const read={proposal:'readWeb',command:'https://example.org/'}
test('web permissions are distinct and sources survive saving',async()=>{
 const t=mount(search,read,'answer')
 t.delegate.value=true
 await t.ask('查资料')
 assert.equal(t.calls.length,1)
 assert.equal(t.pending.value.id,'search')
 await t.approve(true)
 assert.deepEqual(t.calls.map(c=>c[1].id),['plan','search','plan','readWeb','plan'])
 assert.match(t.records[0].reply,/已读取 · https:\/\/example.org/)
 t.props.active=false
 assert.equal(t.webMode.value,'ask')
})
test('off and declined requests never reach web tools',async()=>{
 for(const off of [true,false]){
  const t=mount(search)
  if(off)t.webMode.value='off'
  await t.ask('查资料')
  if(!off)await t.decline()
  assert.equal(t.calls.length,1)
  assert.equal(t.calls[0][1].web,!off)
 }
})
test('web content cannot auto-approve a local action or unrelated destination',async()=>{
 for(const next of ['report',{proposal:'readWeb',command:'https://other.example/'}]){
  const t=mount(search,next)
  t.webMode.value='auto'
  t.delegate.value=true
  await t.ask('查资料')
  assert.ok(t.pending.value)
  assert.equal(t.calls.length,3)
 }
})
