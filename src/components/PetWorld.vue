<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref,shallowRef} from 'vue'
import {Backpack,BookOpen,Cloud,CloudFog,CloudLightning,CloudRain,Eye,Heart,House,LocateFixed,Minus,Moon,Plus,Snowflake,Sun,Star,Users} from '@lucide/vue'
import {actions,calendar,items,location,neighborJob,neighbors,nextSite,projects,seasons,skies,timeLabel,wishes} from '../lib/companionWorld'
import {channelName,type Snapshot} from '../lib/worldLife'
import {painter} from '../lib/worldPaint'
import {companionArtwork} from '../lib/companionArtwork'

const snapshot=shallowRef<Snapshot>(),canvas=ref<HTMLCanvasElement>()
const world=computed(()=>snapshot.value?.world)
const date=computed(()=>world.value&&calendar(world.value))
const goal=computed(()=>{
  const w=world.value,p=w&&nextSite(w)
  if(!w||!p)return
  const [title,cost]=projects[p]
  const supplies=Object.entries(cost).map(([key,need])=>{
    const k=key as keyof typeof items
    return {item:items[k],have:w.bag[k],need}
  })
  return {title,supplies}
})
const tabs=[{title:'日记',icon:BookOpen},{title:'背包',icon:Backpack},{title:'家园',icon:House}]
const tab=ref(0),follow=ref(true),zoom=ref(1.15),disconnected=ref(false)
const camera={zoom:zoom.value,follow:true,x:.5,y:.5}
let drag:{x:number;y:number}|undefined
function move(e:PointerEvent){
  if(!drag||!canvas.value)return
  follow.value=false
  const size=Math.max(canvas.value.clientWidth,canvas.value.clientHeight*34/23)*zoom.value
  camera.x-=(e.clientX-drag.x)/size;camera.y-=(e.clientY-drag.y)*34/23/size
  drag={x:e.clientX,y:e.clientY}
}
function scale(d:number){zoom.value=Math.round(Math.max(1,Math.min(3,zoom.value+d))*100)/100}
function start(e:PointerEvent){
  if(e.button)return
  canvas.value?.setPointerCapture(e.pointerId)
  drag={x:e.clientX,y:e.clientY}
}
const listener=new BroadcastChannel(channelName)
let frame=0,last=0,received=performance.now(),lastRequest=0
listener.onmessage=e=>{
  if(!e.data||typeof e.data.name!=='string')return
  snapshot.value=e.data
  received=performance.now()
  disconnected.value=false
}
onMounted(()=>{
  document.title='小世界 · PenguinPal'
  const paint=painter(canvas.value!)
  function update(t:number){
    if(t-last>=(snapshot.value?.still?200:40)){
      disconnected.value=t-received>10000
      const interval=!snapshot.value?500:disconnected.value?3000:8000
      if(t-lastRequest>interval){listener.postMessage('watch');lastRequest=t}
      last=t
      camera.follow=follow.value;camera.zoom=zoom.value
      if(world.value)paint(world.value,camera,!!snapshot.value?.still)
    }
    frame=requestAnimationFrame(update)
  }
  listener.postMessage('watch')
  frame=requestAnimationFrame(update)
})
onBeforeUnmount(()=>{cancelAnimationFrame(frame);listener.close()})
</script>

<template>
  <main>
    <section class="map" aria-label="小世界地图">
      <canvas ref="canvas" @wheel.prevent="scale($event.deltaY>0?-.15:.15)" @pointerdown="start"
        @pointermove="move" @lostpointercapture="drag=undefined" aria-label="拖动平移，滚轮缩放，仅供观察"></canvas>
      <template v-if="world&&date">
        <header class="plaque">
          <div class="season">{{seasons[date.season]}}</div>
          <div><b>{{date.year}}年{{date.month}}月{{date.date}}日</b>
            <span>{{date.festival||'溪谷村'}}　{{timeLabel(world.time)}}</span></div>
          <div class="weather" :title="date.weather?'wttr.in · IP 估算 · '+timeLabel(date.weather.at)+' 更新':snapshot?.weatherStatus">
            <component v-if="date.weather" :is="[date.night?Moon:Sun,CloudRain,Cloud,Snowflake,CloudFog,CloudLightning,Cloud][date.sky]" :size="20"/>
            {{skies[date.sky]}} {{date.weather?date.weather.temperature+'°C':''}}
          </div>
        </header>
        <span class="live"><Eye :size="15"/> {{disconnected?'连接中断':'旁观中'}}</span>
        <div class="controls plaque">
          <button aria-label="缩小" :disabled="zoom<=1" @click="scale(-.25)"><Minus :size="17"/></button>
          <span>{{Math.round(zoom*100)}}%</span>
          <button aria-label="放大" :disabled="zoom>=3" @click="scale(.25)"><Plus :size="17"/></button>
          <button :class="{selected:follow}" :aria-pressed="follow" @click="follow=!follow"><LocateFixed :size="16"/> 跟随</button>
        </div>
      </template>
      <p v-else class="waiting">{{snapshot?.notice||(disconnected?'等待桌宠主窗口连接…':'正在打开小世界…')}}</p>
    </section>
    <aside v-if="world&&snapshot&&date">
      <div class="profile">
        <img :src="companionArtwork('happy').src" alt=""/>
        <div><h1>{{snapshot.name}}的小世界</h1>
        <div class="meters"><Heart :size="14" fill="currentColor"/> 心情 {{Math.round(snapshot.mood)}} <i/> 体力 {{world.energy}}</div></div>
      </div>
      <p v-if="snapshot.notice" class="notice">{{snapshot.notice}}</p>
      <div class="source">
        <span v-if="date.weather">{{date.weather.city}} · IP 估算 · {{timeLabel(date.weather.at)}} 更新</span>
        <span v-if="snapshot.weatherStatus"> {{snapshot.weatherStatus}}</span>
      </div>
      <section class="activity">
        <b>{{location(world).walking?'正在赶路 · ':''}}{{actions[world.job.act]}}</b>
        <div class="progress"><i :style="{width:100*(world.time-world.job.start)/(world.job.end-world.job.start)+'%'}"/></div>
        <p>{{world.job.thought}}</p>
        <span><Star :size="14" fill="currentColor"/>今日心愿　{{wishes[world.wish]}}</span>
      </section>
      <nav><button v-for="(t,i) in tabs" :key="t.title" :aria-pressed="tab===i" :class="{selected:tab===i}" @click="tab=i"><component :is="t.icon" :size="16"/>{{t.title}}</button></nav>
      <article :key="tab">
        <template v-if="tab===0">
          <div v-for="(entry,i) in world.journal" :key="entry.at+'-'+i" class="entry">
            <small>{{entry.oldDay?'旧历程 · 第 '+entry.oldDay+' 天':new Date(entry.at).toLocaleDateString('zh-CN')+' · '+timeLabel(entry.at)}} <Star v-if="entry.important" :size="12" fill="currentColor"/></small>
            <p>{{entry.text}}</p>
          </div>
          <p class="muted">保留最近 80 条记录</p>
        </template>
        <template v-else-if="tab===1">
          <h2>随身物资</h2>
          <div class="bag"><div v-for="(name,key) in items" :key="key">{{name}} <b>{{world.bag[key]}}</b></div></div>
          <h2>收藏 · {{world.collection.length}}</h2>
          <p>{{world.collection.join('、')||'还在寻找第一件藏品。'}}</p>
          <h2>探索足迹</h2>
          <p>矿洞 {{world.depth}} 层 · 工具 {{world.tool}} 级 · 收获 {{world.harvest}} 次</p>
        </template>
        <template v-else>
          <template v-if="goal">
            <h2>正在筹备 · {{goal.title}}</h2>
            <div class="bag"><div v-for="s in goal.supplies" :key="s.item">{{s.item}} <b>{{Math.min(s.have,s.need)}} / {{s.need}}</b></div></div>
          </template>
          <h2>建筑 · {{world.built.length}} / {{Object.keys(projects).length}}</h2>
          <p>{{world.built.map(p=>projects[p][0]).join('、')||'暂住在一顶小帐篷里。'}}</p>
          <h2>布置</h2><p>{{world.decor.join('、')||'正在构思怎么装扮新家。'}}</p>
          <h2><Users :size="15"/> 邻居</h2><p v-for="(n,i) in neighbors" :key="n">{{n}} · {{neighborJob(world,i)}} · 来往 {{world.friends[i]}} 次</p>
          <h2>村庄</h2><p>{{world.village>=24?'路灯、风车、集市钟楼':world.village>=12?'路灯、风车':world.village>=4?'路灯':'邻居们正在筹备第一盏路灯。'}}</p>
        </template>
      </article>
      <footer>{{snapshot.model}} · {{snapshot.storage||'本机存档'}}</footer>
    </aside>
  </main>
</template>

<style scoped>
main{display:flex;height:100%;background:#314c43;color:#493326;font:14px/1.55 "Microsoft YaHei UI",sans-serif;user-select:none}
.map{flex:1;position:relative;min-width:0;overflow:hidden}
canvas{display:block;width:100%;height:100%;cursor:grab;touch-action:none}
canvas:active{cursor:grabbing}
.plaque{position:absolute;display:flex;align-items:center;border:3px solid #573624;background:#fff1c8;border-radius:12px;box-shadow:inset 0 0 0 3px #efc480,0 4px 0 #40271977}
header{left:18px;top:18px;gap:11px;padding:10px 14px 10px 10px}
.season{font:bold 26px/44px serif;color:#fff1c8;background:#397861;width:44px;text-align:center;border-radius:9px;border:2px solid #295341}
header span{display:block;font-size:12px}
.weather{display:grid;justify-items:center;font-size:11px;border-left:1px solid #ceaa72;padding-left:12px}
.live{position:absolute;right:17px;top:18px;display:flex;align-items:center;gap:6px;background:#183e34dd;color:#fff9df;padding:6px 11px;border-radius:18px;font-size:12px}
.controls{left:18px;bottom:18px;gap:3px;padding:6px;font:bold 13px monospace}
button{display:inline-flex;align-items:center;justify-content:center;gap:5px;border:0;background:transparent;color:inherit;cursor:pointer;border-radius:6px;padding:8px;font:600 13px "Microsoft YaHei UI",sans-serif}
button:hover{background:#f2d89b}
button:disabled{opacity:.4;cursor:default}
button.selected{background:#356d57;color:#fff8d7}
.waiting{position:absolute;inset:45% 0 0;color:white;text-align:center}
aside{width:clamp(254px,27vw,320px);display:flex;flex-direction:column;border-left:5px solid #653c28;background:#fff5da;box-shadow:inset 4px 0 #e6c287;z-index:1}
.profile,.meters,h2,.activity span{display:flex;align-items:center;gap:7px}
.profile{background:#f4d398;padding:18px;gap:12px;border-bottom:2px solid #d1a46b}
.profile img{width:54px;height:54px;border-radius:50%;background:#ffefc9;border:2px solid #97633a}
h1{font-size:18px;overflow-wrap:anywhere}
.meters{font-size:12px;margin-top:4px}
.meters svg{color:#cf5640}
.meters i{width:1px;height:12px;background:#bf9255}
.activity{padding:18px 20px 12px}
.activity b{font-size:16px;color:#2d674e}
.progress{background:#e7cf9d;height:6px;margin:9px 0 12px;border-radius:3px;overflow:hidden}
.progress i{display:block;background:#68995a;height:100%}
.activity p{background:#f7e7c1;padding:10px 12px;border-radius:4px 10px 10px 10px}
.activity span{margin-top:12px;color:#805126;font-size:13px}
.activity svg,.entry svg{color:#d28b28}
nav{display:flex;gap:4px;margin:0 17px;padding-bottom:10px;border-bottom:2px solid #d7b581}
nav button{flex:1;padding:8px 0}
article{padding:0 20px 17px;overflow:auto;flex:1;scrollbar-width:thin;scrollbar-color:#d4b987 transparent}
.entry{border-bottom:1px dashed #dfc9a3;padding:11px 0}
small,footer,.muted{font-size:12px;color:#826746}
.muted{margin-top:14px}
h2{font-size:14px;color:#88552e;margin:14px 0 6px}
.bag{display:grid;grid-template-columns:1fr 1fr;gap:5px}
.bag div{display:flex;justify-content:space-between;padding:6px 10px;background:#f4e4bc;border-radius:5px}
footer{padding:10px 16px;text-align:center;border-top:1px solid #dbc090;background:#f6e4ba}
.notice{background:#ffe2ad;color:#8d3825;padding:8px 16px}
.source{color:#795732;padding:8px 18px 0;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media(max-width:780px){header{left:9px;top:10px;gap:7px;padding:8px}.live{right:8px;top:10px}}
@media(max-height:570px){.profile{padding:8px 16px}.activity{padding:9px 16px}.activity p{padding:6px 8px}.profile img{width:42px;height:42px}}
</style>
