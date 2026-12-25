<script setup lang="ts">
import {onBeforeUnmount,onMounted,ref} from 'vue'
import {invoke} from '@tauri-apps/api/core'
import QRCode from 'qrcode'

const saved=ref(false),qr=ref(''),note=ref(''),pending=ref(false)
const call=<T>(action:string)=>invoke<T>('companion_chat',{action:'biliAuth'+action})
let generation=0,timer:number|undefined
function cancel(){
  generation++
  window.clearTimeout(timer)
  qr.value=''
  if(pending.value)void call('Cancel').catch(()=>{})
  pending.value=false
  note.value=''
}
function failed(id:number,error:unknown){
  if(id!==generation)return
  cancel()
  note.value=String(error)
}
async function poll(id:number){
  if(id!==generation)return
  try{
    const status=await call<string>('Poll')
    if(id!==generation)return
    if(status==='saved'||status==='expired'){
      pending.value=false
      qr.value=''
      if(status==='saved')saved.value=true
      note.value=status==='saved'?'已登录，可读取可用字幕':'二维码已过期，请重新申请'
      return
    }
    note.value=status==='confirm'?'已扫码，请在手机上确认':'请用哔哩哔哩 App 扫码'
    timer=window.setTimeout(()=>void poll(id),3000)
  }catch(e){failed(id,e)}
}
async function start(){
  const id=++generation
  pending.value=true
  note.value='正在申请二维码…'
  try{
    const url=await call<string>('Start')
    const image=await QRCode.toDataURL(url,{width:200,margin:4})
    if(id!==generation)return
    qr.value=image
    await poll(id)
  }catch(e){failed(id,e)}
}
async function forget(){
  cancel()
  try{await call('Forget');saved.value=false;note.value='已清除本机登录'}catch(e){note.value=String(e)}
}
onMounted(async()=>{
  const id=generation
  try{const value=await call<boolean>('Status');if(id===generation)saved.value=value}catch(e){failed(id,e)}
})
onBeforeUnmount(cancel)
</script>
<template>
  <div>
    <small>{{saved?'本机已有登录凭据':'未登录，仍可看公开分镜'}}。扫码仅用于读取字幕，不评论、不点赞。凭据由 Windows 加密，不参与同步。</small>
    <div class="buttons">
      <button v-if="!pending" @click="start">{{saved?'重新扫码':'B 站扫码登录'}}</button>
      <button v-else @click="cancel">取消扫码</button>
      <button v-if="saved" @click="forget">清除本机登录</button>
    </div>
    <img v-if="qr" :src="qr" width="200" height="200" alt="哔哩哔哩登录二维码"/>
    <p role="status">{{note}}</p>
  </div>
</template>
