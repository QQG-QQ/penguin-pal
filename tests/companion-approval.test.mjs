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
 const calls=[]
 const invoke=async(_, {action,payload})=>{
   calls.push([action,payload])
   if(payload?.id==='plan'){
     const next=plans.shift()
     return next==='answer'||!next?{proposal:'answer',answer:'已完成'}:typeof next==='string'?{proposal:next}:next
   }
   if(payload?.id==='command')return {declined:true}
   if(payload?.id==='report')return {text:'GPU test'}
   if(payload?.id==='analyze')return {text:'analysis',model:'local:1'}
   return {}
 }
 const setup=new Function('ref','watch','computed','defineProps','defineEmits','invoke','nextTick',js+';return {text,send,approve,decline,pending,grants,delegate,revoke,tasks,current,llm,error}')
 const state=setup(ref,watch,computed,()=>props,()=>()=>{},invoke,nextTick)
 props.native=true
 state.llm.value={provider:'ollama',localModel:'local:1'}
 const ask=async prompt=>{state.text.value=prompt;await state.send()}
 return {...state,props,calls,ask}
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
 assert.equal(t.tasks.value.length,0)
})
test('a second tool request needs its own approval and rejection stops the loop',async()=>{
 const t=mount('report','notepad')
 await t.ask('请调查并记录结果')
 await t.approve()
 assert.equal(t.pending.value.id,'notepad')
 t.decline()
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
 t.decline()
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
