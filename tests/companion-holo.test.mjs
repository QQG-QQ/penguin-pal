import ts from 'typescript'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const calls=[], ref=value=>({value})
let response="ready"
const invoke=async(name,args)=>{calls.push(args);if(response==="403")throw "PIN 无效，请重连";return response}
const source=readFileSync("src/lib/holo.ts","utf8").replace(/^import .*$/gm,"")
const api={}
new Function("exports","ref","invoke","localStorage",ts.transpile(source,{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}))(api,ref,invoke,{getItem:()=>'',setItem:()=>{}})
const wait=()=>new Promise(r=>setTimeout(r,10))
api.ip.value='192.168.1.5'; api.pin.value='123';api.connect();assert.equal(calls.length,0)
api.pin.value='123456';api.connect();await wait();assert.equal(api.status.value,'已连接')
api.speak('hello');assert.equal(calls.length,1)
api.petTick(5);await wait();assert.equal(calls.at(-1).mode,5)
api.readAloud.value=true;api.speak('你好');await wait();assert.equal(calls.at(-1).speech,'你好')
response='403';api.petTick(4);await wait();assert.equal(api.enabled.value,false)
console.log('PASS link controls, PIN rejection, state, opt-in voice')