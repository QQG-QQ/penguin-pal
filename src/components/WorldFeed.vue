<script setup lang="ts">
import {computed,ref} from 'vue'
import type {World} from '../lib/companionWorld'
import type {Feedback} from '../lib/worldLife'
import {civilization} from '../lib/worldCivilization'
import {catalog,eventRegion,phases,regionNames,type Settings,type Story} from '../lib/worldEventData'
import {participants} from '../lib/worldEventPeople'
import {dayLength,timeLabel} from '../lib/worldCalendar'
import {tectonicEventNames} from '../lib/worldTectonics'

type FeedCat='all'|'journal'|'event'|'local'|'civ'|'abyss'
interface FeedItem {
  id:string
  cat:Exclude<FeedCat,'all'>
  tag:string
  tone:string
  sortAt:number
  seq:number
  timeText:string
  title?:string
  text:string
  p?:number
}

const props=defineProps<{world:World;enabled:boolean}>()
const emit=defineEmits<{look:[p:number];send:[message:Feedback]}>()

const filter=ref<FeedCat>('all')
const limit=ref(80)
const book=computed(()=>props.world.events)
const net=computed(()=>civilization(props.world.seed))
const townNames=computed(()=>net.value.towns.map(t=>t.name))

const levels=['平静','日常','活跃'],risks=['关闭','适中','较强']
const settings=[['density','世界节奏'],['disaster','自然灾害'],['conflict','社会冲突'],['setback','其他不利事件']] as const

function fmtTime(at:number){
  const d=new Date(at)
  return `${d.getFullYear()}/${d.getMonth()+1}/${d.getDate()} ${timeLabel(at)}`
}
function fmtDay(day:number){
  const d=new Date(day*dayLength)
  return `${d.getUTCFullYear()}/${d.getUTCMonth()+1}/${d.getUTCDate()}`
}
function place(e:Story){
  return townNames.value[e.town]??regionNames[eventRegion(e.p)]
}
function canLocateAbyss(p?:number){
  if(p===undefined)return false
  const hidden=props.world.abyss?.sites.find(s=>s.p===p&&!s.surface&&!s.discovered)
  return !hidden
}
function setOpt(key:keyof Settings,value:number){
  if(!book.value)return
  emit('send',{seed:props.world.seed,kind:'settings',settings:{...book.value.settings,[key]:value}})
}

const activeEvents=computed(()=>book.value?.active??[])

const allItems=computed<FeedItem[]>(()=>{
  const w=props.world
  const out:FeedItem[]=[]

  // 1. 企鹅日记
  const journal=w.journal??[]
  for(let i=0;i<journal.length;i++){
    const e=journal[i]
    out.push({
      id:`j-${e.at}-${i}`,
      cat:'journal',
      tag:'日记',
      tone:'journal',
      sortAt:e.at,
      seq:journal.length-i,
      timeText:e.oldDay?`第 ${e.oldDay} 天`:fmtTime(e.at),
      text:e.text
    })
  }

  // 2. 事件往事
  const hist=w.events?.history??[]
  for(let i=0;i<hist.length;i++){
    const e=hist[i]
    out.push({
      id:`ev-${e.id}`,
      cat:'event',
      tag:'往事',
      tone:'event',
      sortAt:e.end,
      seq:hist.length-i,
      timeText:`${fmtTime(e.end)} · ${place(e)}`,
      title:participants(e),
      text:e.detail||phases[e.phase]||'',
      p:e.p
    })
  }

  // 3. 地方纪事
  const socHist=w.society.history??[]
  for(let i=0;i<socHist.length;i++){
    const e=socHist[i]
    out.push({
      id:`loc-${e.day}-${i}`,
      cat:'local',
      tag:'地方',
      tone:'local',
      sortAt:e.day*dayLength+43200000,
      seq:i,
      timeText:fmtDay(e.day),
      text:e.text
    })
  }

  // 4. 文明动态与板块地质记录
  const civLogs=w.civ?.logs??[]
  for(let i=0;i<civLogs.length;i++){
    const l=civLogs[i]
    out.push({
      id:`civ-${l.day}-${i}`,
      cat:'civ',
      tag:'文明',
      tone:'civ',
      sortAt:l.day*dayLength+64800000,
      seq:i,
      timeText:fmtDay(l.day),
      text:l.text,
      p:l.p
    })
  }
  const geoLogs=w.tectonics?.logs??[]
  for(let i=0;i<geoLogs.length;i++){
    const gl=geoLogs[i]
    out.push({
      id:`geo-${gl.day}-${i}`,
      cat:'civ',
      tag:'地质',
      tone:'geo',
      sortAt:gl.day*dayLength+68400000,
      seq:i,
      timeText:fmtDay(gl.day),
      title:`${gl.magnitude.toFixed(1)} 级${tectonicEventNames[gl.kind]}`,
      text:gl.text,
      p:gl.p
    })
  }

  // 5. 深渊演纪
  const abLogs=w.abyss?.history??[]
  for(let i=0;i<abLogs.length;i++){
    const l=abLogs[i]
    out.push({
      id:`ab-${l.day}-${i}`,
      cat:'abyss',
      tag:'深渊',
      tone:'abyss',
      sortAt:l.day*dayLength+54000000,
      seq:i,
      timeText:fmtDay(l.day),
      text:l.text,
      p:canLocateAbyss(l.p)?l.p:undefined
    })
  }

  out.sort((a,b)=>(b.sortAt-a.sortAt)||(b.seq-a.seq))
  return out
})

const counts=computed(()=>{
  const c={all:allItems.value.length,journal:0,event:0,local:0,civ:0,abyss:0}
  for(const item of allItems.value)c[item.cat]++
  return c
})

const filtered=computed(()=>filter.value==='all'?allItems.value:allItems.value.filter(i=>i.cat===filter.value))
const visible=computed(()=>filtered.value.slice(0,limit.value))

const filterTabs:{key:FeedCat;label:string}[]=[
  {key:'all',label:'全部'},
  {key:'journal',label:'日记'},
  {key:'event',label:'往事'},
  {key:'local',label:'地方'},
  {key:'civ',label:'文明'},
  {key:'abyss',label:'深渊'}
]
function choose(k:FeedCat){
  filter.value=k
  limit.value=80
}
</script>

<template>
  <section class="feed">
    <div v-if="activeEvents.length" class="live-box">
      <div class="live-head">此刻正在发生 · {{activeEvents.length}}</div>
      <div v-for="e in activeEvents" :key="e.id" class="live-item">
        <button class="loc" @click="emit('look',e.p)">{{place(e)}} · {{participants(e)}} ↗</button>
        <small>{{catalog[e.kind].group}} · {{phases[e.phase]}}<template v-if="e.detail"> · {{e.detail}}</template></small>
      </div>
    </div>

    <div class="filters" role="tablist" aria-label="世界动态分类">
      <button
        v-for="t in filterTabs"
        :key="t.key"
        class="chip"
        :class="{on:filter===t.key}"
        @click="choose(t.key)"
      >{{t.label}}<template v-if="counts[t.key]"> {{counts[t.key]}}</template></button>
    </div>

    <details v-if="book" class="opts">
      <summary>事件设置 · {{levels[book.settings.density]}}</summary>
      <small>{{enabled?'调整会影响未来事件，已有影响保留。':'当前设备仅可旁观。'}}</small>
      <div v-for="[key,label] in settings" :key="key" class="opt-row">
        <span>{{label}}</span>
        <button
          v-for="(name,i) in key==='density'?levels:risks"
          :key="name"
          :disabled="!enabled"
          :aria-pressed="book.settings[key]===i"
          @click="setOpt(key,i)"
        >{{name}}</button>
      </div>
    </details>

    <p v-if="!visible.length" class="empty">暂无相关世界动态。</p>

    <div v-for="item in visible" :key="item.id" class="entry">
      <div class="meta">
        <span class="badge" :class="item.tone">{{item.tag}}</span>
        <small>{{item.timeText}}</small>
      </div>
      <button v-if="item.p!==undefined" class="loc" @click="emit('look',item.p!)">
        <template v-if="item.title"><b>{{item.title}}</b> · </template>{{item.text}} ↗
      </button>
      <p v-else>
        <template v-if="item.title"><b>{{item.title}}</b> · </template>{{item.text}}
      </p>
    </div>

    <button v-if="filtered.length>limit" class="more" @click="limit+=80">
      加载更早动态（余 {{filtered.length-limit}} 条）
    </button>
  </section>
</template>

<style scoped>
.feed{display:grid;gap:6px;padding-top:8px;font-size:13px;color:#5b3d28}
.live-box{background:#f5e4bc;border:1px solid #d4af73;border-radius:8px;padding:7px 9px;display:grid;gap:4px}
.live-head{font-size:12px;font-weight:700;color:#854a1f}
.live-item{border-top:1px dashed #d8ba85;padding-top:4px}
.filters{display:flex;flex-wrap:wrap;gap:4px}
button{border:0;font:inherit;color:inherit;cursor:pointer;background:transparent}
.chip{font-size:11px;padding:3px 7px;border-radius:10px;background:#f1e1bc;color:#684829}
.chip.on{background:#356d57;color:#fff8dc}
.opts{background:#f8ecd0;border-radius:6px;padding:4px 8px;font-size:12px}
.opts summary{cursor:pointer;font-weight:600;color:#7a5632;padding:2px 0}
.opt-row{display:flex;align-items:center;gap:4px;margin:5px 0}
.opt-row span{flex:1;min-width:72px;font-size:11px}
.opt-row button{flex:1;padding:3px 4px;border-radius:5px;background:#eedcb3;font-size:11px}
.opt-row button[aria-pressed=true]{background:#4a7353;color:#fff9e7}
.opt-row button:disabled{opacity:.55;cursor:default}
.entry{border-bottom:1px dashed #dfc9a3;padding:7px 0;display:grid;gap:2px}
.meta{display:flex;align-items:center;gap:6px}
.badge{font-size:10px;font-weight:700;padding:1px 5px;border-radius:8px;line-height:1.4}
.badge.journal{background:#dcebd1;color:#2c5b37}
.badge.event{background:#f2deb7;color:#7a4b1f}
.badge.local{background:#d9ebe6;color:#265b55}
.badge.civ{background:#d8e5f0;color:#244864}
.badge.geo{background:#f0d4c6;color:#7e2c1b}
.badge.abyss{background:#ead6e7;color:#65285a}
small{font-size:11px;color:#826746;line-height:1.4}
p{margin:0;line-height:1.5;font-size:12.5px}
.loc{padding:1px 0;text-align:left;color:#2d5648;line-height:1.5;font-size:12.5px}
.loc:hover{text-decoration:underline}
.more{margin-top:4px;padding:6px 10px;background:#f1dfbc;color:#684227;border-radius:6px;font-size:12px;font-weight:600;justify-self:start}
.more:hover{background:#e8cf9b}
.empty{font-size:12px;color:#8a6f4d;margin:8px 0}
</style>
