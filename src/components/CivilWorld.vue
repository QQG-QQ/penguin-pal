<script setup lang="ts">
import {computed,ref} from 'vue'
import type {World} from '../lib/companionWorld'
import type {Feedback} from '../lib/worldLife'
import {civilization} from '../lib/worldCivilization'
import {availableFood,firm,foodReserve,office,products,sectors,stock} from '../lib/worldLedger'
import {researchCost,trades} from '../lib/worldTrades'
import {rules} from '../lib/worldClimate'
import {regimes,laws,stages} from '../lib/worldLaw'
import {modes,position} from '../lib/worldTransit'
import {varieties,recipes} from '../lib/worldProduction'
import {timeLabel} from '../lib/worldCalendar'
import {personName} from '../lib/worldPopulation'
import {opinion} from '../lib/worldKnowledge'
import {culture} from '../lib/worldCommunity'
const props=defineProps<{world:World;enabled:boolean}>()
const emit=defineEmits<{look:[p:number];send:[message:Feedback]}>()
const map=computed(()=>civilization(props.world.seed))
const b=computed(()=>props.world.society.civic)
const area=ref(0)
const region=computed(()=>b.value?.regions[area.value])
const food=computed(()=>region.value?.food)
const industry=computed(()=>region.value?.industry)
const count=computed(()=>props.world.society.counts[area.value])
const jobs=computed(()=>trades.flatMap((t,j)=>{
  const a=industry.value
  if(!a||a.demand[j]<2)return []
  return [{name:t.name,worker:a.staff[j],shrinking:a.demand[j]<4}]
}))
const tradition=computed(()=>culture(map.value,area.value))
const debug=import.meta.env.DEV
const accounts=(key:string)=>{
  if(key==='pet')return '企鹅'
  if(key==='escrow')return '货款托管'
  if(key.startsWith('r'))return personName(Number(key.slice(1)))
  const [i,j]=key.slice(1).split('_').map(Number)
  return (map.value.towns[i]?.name??'')+(sectors[j]??'')
}
const perspectives=computed(()=>{
  const id=props.world.events?.heard[0]?.id,book=b.value
  if(!id||!book)return []
  return Object.keys(book.knowledge.locals).map(Number).filter(k=>book.knowledge.locals[k].includes(id))
    .map(key=>personName(key)+' · '+opinion(book,key,id)).slice(0,5)
})
function change(i:number){
  if(i===0||i===1||i===2)emit('send',{kind:'governance',mode:i,seed:props.world.seed})
}
</script>
<template>
  <section v-if="b&&region" class="civic">
    <h3>文明与生活</h3>
    <select v-model="area" aria-label="选择地区">
      <option v-for="(t,i) in map.towns" :key="i" :value="i">{{t.name}}</option>
    </select>
    <div class="figures">
      <span>粮价<b>{{region.price}} 贝币</b></span>
      <span>财政<b>{{b.cash[office(area)]}}</b></span>
      <span>在途<b>{{b.lines.filter(l=>l.to===area).length}} 班</b></span>
    </div>
    <details open>
      <summary>口粮与人口 · {{count.people}} 人</summary>
      <p v-if="!count.people">聚落已废弃，原址和旧屋保留。</p>
      <template v-else>
        <p>可食用 {{availableFood(world.society,area)}} 份 · {{rules.food.reserveDays}} 日储备目标 {{foodReserve(world.society,area)}} 份</p>
        <p v-if="food">本轮应供 {{food.due}} 份 · 缺 {{region.demand}} 份 · {{food.pressure>=rules.food.evacuate?'持续缺粮，寻找迁居地':food.pressure?'供应紧张':'供给稳定'}}</p>
      </template>
      <small v-if="food">累计采集 {{food.gathered}} · 捕鱼 {{food.fished}} · 狩猎 {{food.hunted}} · 运入粮食 {{food.imports}} · 救济 {{food.aid}} 份 · 迁出 {{food.departed}} 人</small>
    </details>
    <details>
      <summary>技术与分工 · {{region.tech}} 级</summary>
      <template v-if="industry">
        <p>{{region.tech===10?'已达当前技术上限':'研究积累 '+industry.study+' / '+researchCost(region.tech)}} · 野外考察 {{industry.surveys}} 次</p>
        <small v-if="region.tech>=7&&region.tech<10">下一级需要研究人员或科研站，累计考察至少 {{(region.tech-6)*3}} 处。</small>
        <p>累计制具 {{industry.tools}} 件 · 外购到站 {{industry.bought}} 件</p>
        <button v-if="industry.sites.length" @click="emit('look',industry.sites[industry.sites.length-1])">查看最近考察地 ↗</button>
        <p v-if="!jobs.length">目前由各行业兼任，尚无稳定的专业岗位。</p>
        <div v-for="job in jobs" :key="job.name" class="line">
          <b>{{job.name}} · {{job.worker<0?'待招聘':personName(job.worker)}}</b>
          <small v-if="job.shrinking">当地需求正在减少</small>
        </div>
        <small v-for="(entry,j) in industry.last" :key="j">{{entry}}</small>
      </template>
      <p v-else>首轮行业统计尚未完成。</p>
    </details>
    <details>
      <summary>风土与生活 · {{tradition.dialect}}</summary>
      <p>「{{tradition.greeting}}」 · {{tradition.cloth}}衣物 · {{tradition.dish}}</p>
      <p>{{Math.floor(tradition.date/100)}} 月 {{tradition.date%100}} 日 {{tradition.festival}} · {{tradition.tale}}。</p>
      <template v-if="region.upkeep">
        <p>{{region.upkeep.power?'有电':'停电'}} · {{region.upkeep.signal?'通信正常':'无信号'}} · 污水负荷 {{region.upkeep.sewage}}%</p>
        <p>损耗　房屋 {{region.upkeep.houses}}% · 道路 {{region.upkeep.road}}% · 车队 {{region.upkeep.fleet}}%</p>
      </template>
      <p>技术 {{region.tech}} 级 · 产线磨损 {{region.wear}} / 24</p>
    </details>
    <details>
      <summary>田地、工厂与商铺</summary>
      <p v-if="region.crop>=0">{{varieties[region.crop].name}} · {{region.area}} 块地 · 生长 {{Math.min(100,Math.floor(region.growth/varieties[region.crop].days))}}%</p>
      <p v-else>农田休整中</p>
      <p>生产 {{region.order<0?'待排产':recipes[region.order].name}} · 已完成 {{region.orders}} 单</p>
      <p>水源 {{region.water}} · 公共预算 {{region.budget}} · 未满足需求 {{region.demand}}</p>
      <p>污染 {{region.pollution}} · 修缮 {{region.works}} 次 · 闲置 {{region.vacant}} 栋</p>
      <div class="stock"><span v-for="k in products" :key="k">{{k}} {{stock(world.society,area,k)}}</span></div>
      <small v-for="([kind,n,age,from],j) in region.batches" :key="j">{{map.towns[from].name}} · {{kind}} {{n}} 份 · 新鲜度 {{Math.round(100-age*100/(kind==='鱼'?6:15))}}%</small>
      <div v-for="(co,i) in region.companies" :key="i" class="line">
        <b>{{sectors[i]}} · {{co.closed?'停业':co.staff+' 人'}}</b>
        <small v-if="co.owner>=0">经营者 {{personName(co.owner)}} · 基础周薪 {{co.wage}} 贝币</small>
        <small>余额 {{b.cash[firm(area,i)]}} · 上月利润 {{co.profit}} · 每股估值 {{co.value}}</small>
      </div>
    </details>
    <details>
      <summary>车船、货物与邮件</summary>
      <p>待寄 {{b.letters[area]}} 封 · 待取 {{b.delivered[area]}} 封</p>
      <small v-if="Object.keys(region.depot).length">到站待入库 · {{Object.entries(region.depot).map(([k,n])=>k+' '+n).join('、')}}</small>
      <p v-if="!b.lines.some(l=>l.from===area||l.to===area)">目前没有在途班次。</p>
      <button v-for="line in b.lines.filter(l=>l.from===area||l.to===area)" :key="line.id"
        @click="emit('look',position(world,map,line).p)">
        <b>{{line.foot?'徒步迁居':modes[line.mode].name}} · {{map.towns[line.from].name}} → {{map.towns[line.to].name}} ↗</b>
        <small>{{timeLabel(line.depart)}} 出发 · {{line.held?'暂停':line.depart>world.time?'集结中':Math.floor(line.elapsed*100/line.duration)+'%'}}
          · {{line.riders.length+Number(world.job.ride===line.id)}} / {{line.seats}} 人</small>
        <small>{{Object.entries(line.cargo).map(([k,n])=>k+' '+n).join('、')||'无货'}} · 邮件 {{line.mail.length+line.letters}}</small>
      </button>
    </details>
    <details>
      <summary>贝币账本与合同</summary>
      <p v-if="b.stall">私人摊位 · 在售 {{b.stall.units}} 份 · 售出 {{b.stall.sold}} 份 · 营收 {{b.stall.revenue}}</p>
      <p>随身 {{b.cash.pet}} 贝币 · 存款 {{b.contracts.filter(a=>a.kind==='存款'&&a.a==='pet'&&a.state==='有效').reduce((n,a)=>n+a.sum,0)}}</p>
      <p>流通总额 {{b.supply}} · 托管 {{b.cash.escrow}}</p>
      <p>累计放贷 {{b.issued}} · 清算损失 {{b.losses}}</p>
      <div v-for="c in b.contracts.filter(c=>c.town===area).slice(-8).reverse()" :key="c.id">
        <b>{{c.kind}} · {{c.sum}} 枚 · {{c.state}}</b>
        <small>{{accounts(c.a)}} → {{accounts(c.b)}}</small>
      </div>
      <p>近期流水</p>
      <small v-for="(e,i) in b.entries.slice(-10).reverse()" :key="i">{{e[4]}} · {{accounts(e[1])}} → {{accounts(e[2])}} · {{e[3]}}</small>
    </details>
    <details>
      <summary>公共治理 · {{regimes[b.mode]}}</summary>
      <div class="modes">
        <button v-for="(label,i) in regimes" :key="i" :disabled="!enabled" :aria-pressed="b.mode===i" @click="change(i)">{{label}}</button>
      </div>
      <p>已结案 {{b.resolved}} 件 · 家园与牧场归企鹅所有</p>
      <p v-if="b.titles['t'+area+'_4']?.tenant">杂货铺承租人 · {{accounts(b.titles['t'+area+'_4'].tenant)}}</p>
      <div v-for="c in b.cases.filter(c=>c.town===area).slice(-8).reverse()" :key="c.id" class="line">
        <b>{{laws[c.law][1]}} · {{stages[c.stage]}}</b>
        <small>{{accounts(c.claimant)}} 申请 · {{c.witness.length}} 名证人 · {{c.officer===undefined?'尚未分派':personName(c.officer)+' 经办'}}</small>
        <small>{{c.proof.join('、')||'等待证据'}} · {{c.result||'处理中'}}</small>
      </div>
      <small v-for="[id,k,date,n] in b.policies.filter(a=>a[0]===area).slice(-5)" :key="id+'-'+date">
        {{laws[k][1]}} · {{new Date(date*86400000).toLocaleDateString('zh-CN')}} · {{n}}
      </small>
    </details>
    <details>
      <summary>企鹅的认识与经历</summary>
      <p>足迹 {{b.knowledge.cells.length}} 个区块 · 熟悉 {{b.knowledge.roads.length}} 条线路</p>
      <p>相识 {{b.knowledge.people.length}} 人 · 亲眼见过 {{world.wild?.length??0}} 种动物</p>
      <p>从书本和课堂学到的物种</p>
      <small>{{b.knowledge.learned.join('、')||'还没有学习记录'}}</small>
      <p>到过的空间</p><small>{{b.knowledge.layers.join('、')||'地面'}}</small>
      <p v-if="perspectives.length">居民对最近一条见闻的看法</p>
      <small v-for="a in perspectives" :key="a">{{a}}</small>
    </details>
    <details>
      <summary>沿革与年鉴</summary>
      <button v-for="v in b.settlements" :key="v.p" @click="emit('look',v.p)">{{map.towns[v.town].name}} · 驿路新村 ↗</button>
      <small v-for="([day,,msg],j) in b.history.filter(a=>a[1]===area).slice(-12).reverse()" :key="j">{{new Date(day*86400000).toLocaleDateString('zh-CN')}} · {{msg}}</small>
      <p v-for="year in b.years.slice(-10).reverse()" :key="year[0]">{{year[0]}} 年 · {{year[1]}} 人 · 累计运送 {{year[2]}} 份物资</p>
    </details>
    <small v-if="debug">世界日 {{b.day}} · 账实差额 {{Object.values(b.cash).reduce((n,v)=>n+v,0)-b.supply}}</small>
  </section>
</template>
<style scoped>
.civic{font-size:13px;color:#65452f;line-height:1.65;margin:12px 0}
h3{font-size:15px;margin:8px 0}
select,button{width:100%;color:inherit;background:#f4e4bc;border:none;border-radius:5px;padding:6px;font:inherit;text-align:left;cursor:pointer}
button{margin:3px 0}
summary{font-weight:600;cursor:pointer;padding:7px 0}
details{border-bottom:1px dashed #d7b581}
small{display:block;color:#826746;font-size:12px}
p,.line{margin:5px 0}
.figures,.modes{display:flex;gap:4px;margin:6px 0}
.figures span{flex:1;background:#f8edcf;padding:6px;border-radius:6px;color:#846348;font-size:12px}
.figures b{display:block;color:#426446;font-size:14px}
.modes button{text-align:center;font-size:12px}
button[aria-pressed=true]{background:#537651;color:#fff9e7}
.stock{display:grid;grid-template-columns:repeat(3,1fr);font-size:12px;color:#826746}
</style>
