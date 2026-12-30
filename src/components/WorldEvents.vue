<script setup lang="ts">
import {computed,ref} from 'vue'
import type {World} from '../lib/companionWorld'
import type {Feedback} from '../lib/worldLife'
import {civilization} from '../lib/worldCivilization'
import {catalog,medium,eventRegion,kinds,phases,regionNames,responses,type Response,type Settings,type Story} from '../lib/worldEventData'
import {isNightHour,isUrgentEvent,participants} from '../lib/worldEventPeople'
import {personName} from '../lib/worldPopulation'
import {calendar,timeLabel} from '../lib/worldCalendar'

const props=defineProps<{world:World;enabled:boolean}>()
const emit=defineEmits<{look:[p:number];send:[message:Feedback]}>()
const book=computed(()=>props.world.events)
const townNames=computed(()=>civilization(props.world.seed).towns.map(t=>t.name))
const region=ref(-1),heard=ref(false)
const levels=['平静','日常','活跃'],risks=['关闭','适中','较强']
const settings=[['density','世界节奏'],['disaster','自然灾害'],['conflict','社会冲突'],['setback','其他不利事件']] as const
const active=computed(()=>book.value?.active.filter(matches)??[])
const history=computed(()=>book.value?.history.filter(matches)??[])
const night=computed(()=>isNightHour(calendar(props.world).hour))
const debug=import.meta.env.DEV
function matches(e:{p:number}){return region.value<0||eventRegion(e.p)===region.value}
function date(at:number){const d=new Date(at);return (d.getMonth()+1)+'月'+d.getDate()+'日 '+timeLabel(at)}
function place(e:Story){return townNames.value[e.town]??regionNames[eventRegion(e.p)]}
function origin(id:number){
  const b=book.value!
  const story=b.active.find(e=>e.id===id)??b.history.find(e=>e.id===id)
  return story?catalog[story.kind].name:'此前的事件'
}
function set(key:keyof Settings,value:number){
  emit('send',{seed:props.world.seed,kind:'settings',settings:{...book.value!.settings,[key]:value}})
}
function suggest(id:number,action:Response){
  emit('send',{seed:props.world.seed,kind:'suggest',id,action})
}
</script>

<template>
  <div v-if="book" class="record">
    <div class="row">
      <button :aria-pressed="!heard" @click="heard=false">世界纪事</button>
      <button :aria-pressed="heard" @click="heard=true">企鹅见闻</button>
    </div>
    <select v-model="region" aria-label="事件地区">
      <option :value="-1">全部地区</option>
      <option v-for="(name,i) in regionNames" :key="name" :value="i">{{name}}</option>
    </select>
    <details>
      <summary>事件设置 · {{levels[book.settings.density]}}</summary>
      <small>{{enabled?'调整会影响未来事件，已有影响会保留。':'当前设备仅可旁观。'}}</small>
      <div v-for="[key,label] in settings" :key="key" class="row">
        <span>{{label}}</span>
        <button v-for="(name,i) in key==='density'?levels:risks" :key="name" :disabled="!enabled"
          :aria-pressed="book.settings[key]===i" @click="set(key,i)">{{name}}</button>
      </div>
    </details>
    <template v-if="heard">
      <small>只记录企鹅亲历或听来的消息。建议由企鹅自己决定是否采纳。</small>
      <p v-if="!book.heard.some(matches)">还没有听到这里的消息。</p>
      <div v-for="h in book.heard.filter(matches)" :key="h.id" class="story">
        <small>{{date(h.at)}} · {{medium(h)}} · 可信度 {{h.trust}}%</small>
        <button class="loc" @click="emit('look',h.p)">{{regionNames[eventRegion(h.p)]}} · {{catalog[h.kind].name}} ↗</button>
        <p>{{phases[h.phase]}}{{h.detail?' · '+h.detail:''}}</p>
        <small v-if="h.via">消息来自{{townNames[h.source]}}</small>
        <details v-if="enabled&&h.p>=0&&h.phase>0&&world.job.eventId!==h.id&&book.active.some(e=>e.id===h.id&&!e.choice)">
          <summary>{{book.suggestion?.id===h.id?'已建议'+book.suggestion.action:'给企鹅一个建议'}}</summary>
          <div class="row"><button v-for="action in responses(h.kind,world.energy)" :key="action" @click="suggest(h.id,action)">{{action}}</button></div>
        </details>
      </div>
    </template>
    <template v-else>
      <small>旁观视角 · 切换到现场不会通知企鹅。</small>
      <h3>此刻 · {{active.length}}</h3>
      <p v-if="!active.length">这里暂时很安静。</p>
      <div v-for="e in active" :key="e.id" class="story">
        <small>{{place(e)}} · {{catalog[e.kind].group}} · {{phases[e.phase]}}</small>
        <button class="loc" @click="emit('look',e.p)">{{participants(e)}} ↗</button>
        <p v-if="e.detail">{{e.detail}}</p>
        <small v-if="e.cause">起因 · {{origin(e.cause)}}</small>
        <small v-for="d in e.crew" :key="d.key">{{personName(d.key)}} · {{d.role}} · {{d.task}}</small>
        <small v-if="!e.crew.length&&e.phase>0&&night&&!isUrgentEvent(e.kind)&&['build','repair','research','care','shortage'].includes(e.kind)">夜间休工，天亮后继续</small>
        <small v-if="e.choice">企鹅选择了{{e.choice}}</small>
        <small>{{e.phase?'预计至 '+date(e.end):'预计 '+date(e.start)+' 开始'}}</small>
      </div>
      <h3>留下的变化</h3>
      <p>牧场孵出 {{book.ranch.chicks}} 只雏鸡 · 菜地受损 {{book.ranch.damage}} 次</p>
      <p>现有 {{book.bonds.length}} 对伴侣 · 改道 {{Object.keys(book.routes).length}} 处</p>
      <template v-for="(loss,i) in book.habitat" :key="i">
        <small v-if="loss&&(region<0||region===i)">{{regionNames[i]}} · 植被恢复至 {{100-loss}}%</small>
      </template>
      <details v-if="book.months.length">
        <summary>各地月报 · {{book.months.length}} 个月</summary>
        <small>按事件结束月份汇总，人口和库存取当月最近一次记录。</small>
        <details v-for="row in book.months" :key="row.month">
          <summary>{{Math.floor(row.month/100)}} 年 {{row.month%100}} 月 · {{row.people}} 人</summary>
          <small>库存 {{row.stock}} · {{row.damage}} 个地区待恢复</small>
          <template v-for="kind in kinds" :key="kind">
            <small v-if="row.counts[kind]">{{catalog[kind].name}} × {{row.counts[kind]}}</small>
          </template>
        </details>
      </details>
      <h3>往事 · {{history.length}}</h3>
      <div v-for="e in history" :key="e.id" class="story">
        <small>{{date(e.end)}} · {{place(e)}} · {{phases[e.phase]}}</small>
        <button class="loc" @click="emit('look',e.p)">{{participants(e)}} ↗</button>
        <p v-if="e.detail">{{e.detail}}</p>
        <small v-if="e.cause">起因 · {{origin(e.cause)}}</small>
        <small v-if="e.choice">企鹅选择了{{e.choice}}</small>
      </div>
      <details v-if="debug">
        <summary>调度记录 · 种子 {{world.seed}}</summary>
        <small>下次采样 {{date(book.next)}} · 共 {{book.serial}} 件</small>
        <small v-for="[at,id,phase] in book.log.slice(-16).reverse()" :key="id+'-'+phase">
          {{date(at)}} #{{id}} {{origin(id)}} · {{phases[phase]}}
        </small>
      </details>
    </template>
  </div>
  <p v-else>等待主设备同步世界纪事…</p>
</template>

<style scoped>
.record{font-size:13px;color:#65452f;line-height:1.6}
.row{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin:9px 0}
.row span{flex:1;min-width:74px}
button,select{font:inherit;border:0;color:inherit;cursor:pointer}
.row button,select{border-radius:6px;background:#f4e4bc;flex:1;padding:5px;white-space:nowrap}
.row button[aria-pressed=true]{color:#fff9e7;background:#537651}
button:disabled{cursor:default;opacity:.7}
select{width:100%;margin-bottom:5px}
summary{cursor:pointer;font-weight:600;padding:7px 0}
small{display:block;color:#826746;font-size:12px}
h3{font-size:14px;color:#88552e;margin:14px 0 2px}
.story{padding:9px 0;border-bottom:1px dashed #d7b581}
.loc{background:none;padding:4px 0;text-align:left;font-weight:700;color:#426446}
.loc:hover{text-decoration:underline}
p{margin:2px 0}
</style>
