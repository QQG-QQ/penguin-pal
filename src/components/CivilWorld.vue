<script setup lang="ts">
import {computed,ref} from 'vue'
import type {World} from '../lib/companionWorld'
import {civilization} from '../lib/worldCivilization'
import {citySummary} from '../lib/worldTown'
import {availableFood,firm,foodReserve,office,products,sectors,stock} from '../lib/worldLedger'
import {rules} from '../lib/worldClimate'
import {modes,position} from '../lib/worldTransit'
import {varieties,recipes} from '../lib/worldProduction'
import {timeLabel} from '../lib/worldCalendar'
import {personName} from '../lib/worldPopulation'
import {culture} from '../lib/worldCommunity'
const props=defineProps<{world:World}>()
const emit=defineEmits<{look:[p:number]}>()
const map=computed(()=>civilization(props.world.seed))
const b=computed(()=>props.world.society.civic)
const area=ref(0)
const region=computed(()=>b.value?.regions[area.value])
const food=computed(()=>region.value?.food)
const count=computed(()=>props.world.society.counts[area.value])
const project=computed(()=>citySummary(map.value.layout.districts[area.value],count.value))
const tradition=computed(()=>culture(map.value,area.value))
</script>
<template>
  <section v-if="b&&region" class="civic">
    <select v-model="area" aria-label="选择地区">
      <option v-for="(t,i) in map.towns" :key="i" :value="i">{{t.name}}</option>
    </select>
    <div class="figures">
      <span>粮价<b>{{region.price}} 贝币</b></span>
      <span>财政<b>{{b.cash[office(area)]}}</b></span>
      <span>工程<b>{{project.work||'空闲'}}</b></span>
    </div>
    <small v-if="project.work">{{project.workNote}} · 在途 {{b.lines.filter(l=>l.to===area).length}} 班</small>
    <details>
      <summary>口粮与人口 · {{count.people}} 人</summary>
      <p v-if="!count.people">聚落已废弃，原址和旧屋保留。</p>
      <template v-else>
        <p>可食用 {{availableFood(world.society,area)}} 份 · 储备目标 {{foodReserve(world.society,area)}} 份</p>
        <p v-if="food">本轮应供 {{food.due}} 份 · 缺 {{region.demand}} 份 · {{food.pressure>=rules.food.evacuate?'持续缺粮，寻找迁居地':food.pressure?'供应紧张':'供给稳定'}}</p>
      </template>
    </details>
    <details>
      <summary>田地、工厂与商铺</summary>
      <p v-if="region.crop>=0">{{varieties[region.crop].name}} · {{region.area}} 块地 · 生长 {{Math.min(100,Math.floor(region.growth/varieties[region.crop].days))}}%</p>
      <p v-else>农田休整中</p>
      <p>生产 {{region.order<0?'待排产':recipes[region.order].name}} · 已完成 {{region.orders}} 单</p>
      <div class="stock"><span v-for="k in products" :key="k">{{k}} {{stock(world.society,area,k)}}</span></div>
      <div v-for="(co,i) in region.companies" :key="i" class="line">
        <b>{{sectors[i]}} · {{co.closed?'停业':co.staff+' 人'}}</b>
        <small v-if="co.owner>=0">经营者 {{personName(co.owner)}} · 余额 {{b.cash[firm(area,i)]}}</small>
      </div>
    </details>
    <details>
      <summary>车船与班次</summary>
      <p v-if="!b.lines.some(l=>l.from===area||l.to===area)">目前没有在途班次。</p>
      <button v-for="line in b.lines.filter(l=>l.from===area||l.to===area)" :key="line.id"
        @click="emit('look',position(world,map,line).p)">
        <b>{{line.foot?'徒步迁居':modes[line.mode].name}} · {{map.towns[line.from].name}} → {{map.towns[line.to].name}} ↗</b>
        <small>{{timeLabel(line.depart)}} 出发 · {{line.held?'暂停':line.depart>world.time?'集结中':Math.floor(line.elapsed*100/line.duration)+'%'}}
          · {{line.riders.length+Number(world.job.ride===line.id)}} / {{line.seats}} 人</small>
      </button>
    </details>
    <details>
      <summary>风土与设施 · 技术 {{region.tech}} 级</summary>
      <p>「{{tradition.greeting}}」 · {{tradition.dish}} · {{Math.floor(tradition.date/100)}}月{{tradition.date%100}}日 {{tradition.festival}}</p>
      <p v-if="region.upkeep">{{region.upkeep.power?'供电正常':'停电'}} · {{region.upkeep.signal?'通信正常':'无信号'}}</p>
    </details>
  </section>
</template>
<style scoped>
.civic{font-size:13px;color:#65452f;line-height:1.65;margin:6px 0}
select,button{width:100%;color:inherit;background:#f4e4bc;border:none;border-radius:5px;padding:6px;font:inherit;text-align:left;cursor:pointer}
button{margin:3px 0}
summary{font-weight:600;cursor:pointer;padding:7px 0}
details{border-bottom:1px dashed #d7b581}
small{display:block;color:#826746;font-size:12px}
p,.line{margin:5px 0}
.figures{display:flex;gap:4px;margin:6px 0}
.figures span{flex:1;background:#f8edcf;padding:6px;border-radius:6px;color:#846348;font-size:12px}
.figures b{display:block;color:#426446;font-size:13px}
.stock{display:grid;grid-template-columns:repeat(3,1fr);font-size:12px;color:#826746}
</style>
