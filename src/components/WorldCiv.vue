<script setup lang="ts">
import {computed,ref} from 'vue'
import type {World} from '../lib/companionWorld'
import {civilization} from '../lib/worldCivilization'
import {techEras} from '../lib/worldAbyssData'
import {
  battleKindNames,chaosDomainNames,civGoodGroups,damageNames,demoStageNames,energySpecMap,fieldUnitNames,
  gangKindNames,orgNames,pollutionLevelName,regimeNames,zoneNames,type FieldUnit
} from '../lib/worldCivData'
import {totalWorldPopulation} from '../lib/worldCivSim'
import {
  currencyByEra,formatMoney,formatResourceQty,sampleResidentEconomics,sectorNames
} from '../lib/worldEconomy'
import {eraReadiness,researchStatus} from '../lib/worldTechnology'
import {fieldPose} from '../lib/worldField'
import {boundaryKindNames,tectonicSummary} from '../lib/worldTectonics'

const props=defineProps<{world:World}>()
const emit=defineEmits<{look:[number]}>()

const civ=computed(()=>props.world.civ)
const net=computed(()=>civilization(props.world.seed))
function locateUnit(u:FieldUnit){
  const pose=fieldPose(net.value,u,props.world.time,props.world)
  emit('look',pose.f<.5?pose.a:pose.b)
}
function unitStatus(u:FieldUnit){
  if(u.state==='fighting')return '交火中'
  if(!u.route&&u.stepAt!==undefined)return '等待道路恢复'
  if(u.state==='returning')return '返程'
  if(u.kind!=='patrol')return '行进 '+Math.round(u.progress*100)+'%'
  const mode=!u.vehicles||!u.fuel?'步巡':u.era<=2?'骑巡':'车巡'
  const stopped=u.pace===0||u.route&&!fieldPose(net.value,u,props.world.time,props.world).moving
  return u.armed+' 人'+(stopped?'驻点':mode)
}

const selectedTown=ref(0)
const activeTown=computed(()=>civ.value?.towns[selectedTown.value]??civ.value?.towns[0])
const activeAbyssTown=computed(()=>props.world.abyss?.towns[activeTown.value?.town??0])
const activeEra=computed(()=>(activeAbyssTown.value?.techEra??0) as 0|1|2|3|4|5|6)
const activeEcon=computed(()=>activeTown.value?.econ)
const activeCurrency=computed(()=>currencyByEra[activeEcon.value?.currencyEra??activeEra.value]??currencyByEra[4])

const techProgress=computed(()=>{
  const w=props.world,td=activeAbyssTown.value
  if(!td||!civ.value||td.techEra>=6)return undefined
  const research=researchStatus(net.value,w.society,td)
  const readiness=eraReadiness(net.value,w.society,td,civ.value)
  if(!research)return undefined
  const [points,...others]=research.checks
  const firstGap=others.find(c=>c.need>0&&c.value<c.need)
  const pendingProj=research.projects.find(p=>!p.done)
  const blocker=research.hold||research.plant||(firstGap?`${firstGap.name} ${firstGap.value}/${firstGap.need}`:pendingProj?.missing?'试制需'+pendingProj.missing:!readiness.ok?readiness.missing:'')
  return {
    nextName:research.next.name,
    points:`${points.value}/${points.need}`,
    ready:research.ready&&readiness.ok,
    blocker
  }
})

const residentSamples=computed(()=>{
  const i=activeTown.value?.town
  if(i===undefined||!civ.value)return []
  return sampleResidentEconomics(props.world.society,civ.value,i,6)
})

const cpiChartPoints=computed(()=>{
  const hist=activeEcon.value?.cpiHistory
  if(!hist||hist.length<2)return ''
  const lo=Math.min(...hist)-200,hi=Math.max(...hist)+200,span=Math.max(1,hi-lo)
  return hist.map((v,idx)=>{
    const x=Math.round((idx/(hist.length-1))*220)
    const y=Math.round(38-((v-lo)/span)*32)
    return `${x},${y}`
  }).join(' ')
})

const activeAssets=computed(()=>{
  const a=activeTown.value?.assets,ops=activeTown.value?.assetOps
  if(!a)return []
  const list:[string,number,number][]=[
    ['机车',a.locomotives,ops?.brokenLocomotives??0],
    ['货车',a.trucks,ops?.brokenTrucks??0],
    ['农机',a.tractors,ops?.brokenTractors??0],
    ['机床',a.machines,ops?.brokenMachines??0],
    ['机器人',a.robots,ops?.brokenRobots??0],
    ['航天器',a.spacecraft,ops?.brokenSpacecraft??0],
    ['轨道阵列',a.orbitalCollectors,0]
  ]
  return list.filter(([,n])=>n>0).map(([name,n,broken])=>broken>0?`${name} ${n}（待修 ${broken}）`:`${name} ${n}`)
})

const nonEmptyStocks=computed(()=>{
  const st=activeTown.value?.stock
  if(!st)return []
  return civGoodGroups.map(grp=>({
    id:grp.id,
    name:grp.name,
    items:grp.goods.filter(g=>(st[g]??0)>0).map(g=>`${g} ${formatResourceQty(g,st[g]??0)}`)
  })).filter(g=>g.items.length>0)
})

const railGaugeNames:Record<string,string>={steam:'蒸汽铁路',electric:'电气化高铁',maglev:'磁悬浮干线'}
const activeBattles=computed(()=>civ.value?.battles.filter(b=>b.status==='active')??[])
const visibleGangs=computed(()=>civ.value?.gangs.filter(g=>g.discovered&&g.members>0)??[])
const totalPop=computed(()=>totalWorldPopulation(props.world))
const townFacs=computed(()=>civ.value?.facilities.filter(f=>f.town===selectedTown.value)??[])
const townZones=computed(()=>civ.value?.zones.filter(z=>z.town===selectedTown.value)??[])
const tectonics=computed(()=>props.world.tectonics)
const tectSummary=computed(()=>tectonicSummary(props.world))
const pactNames:Record<string,string>={none:'普通往来',trade:'通商协定',alliance:'守望同盟',rivalry:'竞争对立'}
const townRelations=computed(()=>{
  const rels=civ.value?.relations
  if(!rels)return []
  return Object.entries(rels).map(([key,rel])=>{
    const [a,b]=key.split('-').map(Number)
    return {key,a,b,nameA:net.value.towns[a]?.name??`城${a}`,nameB:net.value.towns[b]?.name??`城${b}`,...rel}
  }).filter(r=>r.pact!=='none').sort((x,y)=>y.trust-x.trust)
})
const chaos=computed(()=>civ.value?.chaos)
const originLabel:Record<string,string>={pet:'企鹅触发',npc:'居民事件',wildlife:'动物扰动',infra:'设施故障'}

function fmtPop(n:number){
  return n>=10000?(n/10000).toFixed(2)+'万':String(n)
}
</script>

<template>
  <section v-if="civ" class="civ">
    <div class="banner">
      <div class="row">
        <b>大陆文明总览</b>
        <span class="pill">总人口 {{fmtPop(totalPop)}}</span>
      </div>
      <small>
        编队 {{civ.units.length}} 支 · 交火 {{activeBattles.length}} 处 · 铁路 {{civ.railways?.length??0}} 条 · 输能 {{civ.energyLinks.length}} 条
      </small>
    </div>

    <div v-if="activeBattles.length" class="alert-card">
      <b>实时交火 · {{activeBattles.length}} 处</b>
      <div v-for="b in activeBattles" :key="b.id" class="box">
        <div class="row">
          <button class="link" @click="emit('look',b.p)">
            {{battleKindNames[b.kind]}} · {{b.attackerName}} vs {{b.defenderName}} ↗
          </button>
          <span class="tag danger">第 {{b.rounds}} 轮 · {{damageNames[b.damageType]}}</span>
        </div>
        <small>攻 {{b.attHp}}/{{b.attMax}} · 守 {{b.defHp}}/{{b.defMax}}</small>
      </div>
    </div>

    <div v-if="chaos?.chains.length" class="alert-card">
      <b>连锁事件传导中（张力 {{chaos.tension}}）</b>
      <div v-for="ch in chaos.chains" :key="ch.id" class="box">
        <small><b>{{originLabel[ch.originKind]??'扰动'}}</b> · 已传导 {{ch.steps.length}} 环</small>
        <div v-for="(st,si) in ch.steps" :key="si">
          <button class="link" @click="emit('look',st.p)">
            {{si===0?'起风':'→'}} {{net.towns[st.town]?.name}} · {{st.title}}（{{chaosDomainNames[st.domain]}}）↗
          </button>
        </div>
      </div>
    </div>

    <details v-if="activeTown" class="card" open>
      <summary>城镇档案 · {{net.towns[activeTown.town]?.name}}（{{techEras[activeEra].name}}）</summary>
      <div class="town-tabs">
        <button
          v-for="(t,idx) in civ.towns"
          :key="t.town"
          class="chip"
          :class="{on:selectedTown===idx}"
          @click="selectedTown=idx"
        >{{net.towns[idx]?.name}} ({{fmtPop(t.demo.total)}})</button>
      </div>

      <div class="box">
        <div class="row">
          <b>人口与时代 · {{demoStageNames[activeTown.demo.stage]}}</b>
          <span v-if="techProgress" class="tag" :class="{danger:!techProgress.ready}">
            {{techProgress.ready?'可晋升 '+techProgress.nextName:'科研 '+techProgress.points}}
          </span>
        </div>
        <small>
          人口 <b>{{fmtPop(activeTown.demo.total)}}</b> / 承载 {{fmtPop(activeTown.demo.capacity)}}（幼 {{fmtPop(activeTown.demo.young)}} · 青壮 {{fmtPop(activeTown.demo.adult)}} · 老 {{fmtPop(activeTown.demo.elder)}}）
          <template v-if="activeTown.demo.displaced"> · 避难 {{fmtPop(activeTown.demo.displaced)}}</template>
          <template v-if="activeTown.demo.babyBoom>0"> · 婴儿潮</template>
        </small>
        <small>出生 {{activeTown.demo.birthRate}}‰ · 死亡 {{activeTown.demo.deathRate}}‰ · 寿命 {{activeTown.demo.lifeExp}} 岁</small>
        <small v-if="techProgress&&techProgress.blocker">下一时代（{{techProgress.nextName}}）待补：{{techProgress.blocker}}</small>
      </div>

      <div v-if="activeEcon" class="box">
        <div class="row">
          <b>经济概况 · {{activeCurrency.regimeName}}</b>
          <span class="tag" :class="{danger:activeEcon.inflationBps>=800||activeEcon.unemploymentBps>=1500}">
            通胀 {{(activeEcon.inflationBps/100).toFixed(1)}}% · 失业 {{(activeEcon.unemploymentBps/100).toFixed(1)}}%
          </span>
        </div>
        <small>
          年 GDP <b>{{formatMoney(activeEcon.gdpAnnual,activeEcon.currencyEra)}}</b>
          · 人均 <b>{{formatMoney(activeEcon.gdpPerCapita,activeEcon.currencyEra)}}</b>
          · 月均薪 <b>{{formatMoney(activeEcon.avgWageMonthly,activeEcon.currencyEra)}}</b>
        </small>
        <small>
          国库 <b>{{formatMoney(activeEcon.treasury,activeEcon.currencyEra)}}</b>
          · 财政{{activeEcon.fiscalDeficit>0?'赤字':'盈余'}} {{formatMoney(Math.abs(activeEcon.fiscalDeficit),activeEcon.currencyEra)}}
          <template v-if="activeEcon.govDebt>0"> · 负债 {{formatMoney(activeEcon.govDebt,activeEcon.currencyEra)}}</template>
        </small>
        <div v-if="cpiChartPoints" class="chart-wrap">
          <small>近 {{activeEcon.cpiHistory.length}} 月物价走势（CPI {{(activeEcon.cpi/100).toFixed(1)}}）</small>
          <svg viewBox="0 0 220 42" class="cpi-svg" preserveAspectRatio="none">
            <polyline fill="none" stroke="#2c5673" stroke-width="2" :points="cpiChartPoints" />
          </svg>
        </div>
        <details class="sub">
          <summary>六大行业经营概况</summary>
          <small v-for="f in activeEcon.firms" :key="'firm'+f.sector">
            <b>{{sectorNames[f.sector]}}</b>{{f.bankrupt?' [破产重整]':world.society.civic?.regions[activeTown.town]?.companies[f.sector]?.closed?' [停业]':''}} · 月营收 {{formatMoney(f.revenue,activeEcon.currencyEra)}} · 盈亏 {{f.profit>=0?'+':''}}{{formatMoney(f.profit,activeEcon.currencyEra)}}
          </small>
        </details>
        <details v-if="residentSamples.length" class="sub">
          <summary>居民月薪与资产抽样（{{residentSamples.length}} 人）</summary>
          <small v-for="res in residentSamples" :key="'res'+res.id">
            <b>{{res.name}}</b>（{{res.role}} · {{res.status}}）· 月薪 {{formatMoney(res.monthlyWage,activeEcon.currencyEra)}} · 资产 {{formatMoney(res.personalAssets,activeEcon.currencyEra)}}
          </small>
        </details>
      </div>

      <div class="box">
        <div class="row">
          <b>能源、装备与设施</b>
          <span class="tag" :class="{danger:activeTown.powerDeficit>0}">
            供电 {{activeTown.powerGen}}/{{activeTown.powerDemand}}<template v-if="activeTown.grid?.storageCap"> · 储能 {{activeTown.grid.storage}}</template>
          </span>
        </div>
        <small v-if="activeAssets.length">装备：{{activeAssets.join(' · ')}}</small>
        <small v-if="activeTown.queue?.length">
          在建：{{activeTown.queue.map(q=>`${q.kind}(${Math.round(q.progress*100/Math.max(1,q.totalWork))}%)`).join(' · ')}}
        </small>
        <div v-if="townFacs.length||townZones.length" class="inline-links">
          <button v-for="f in townFacs" :key="'f'+f.id" class="chip" @click="emit('look',f.p)">
            {{energySpecMap.get(f.kind)?.name}}({{f.hp}}%) ↗
          </button>
          <button v-for="z in townZones" :key="'z'+z.id" class="chip" @click="emit('look',z.p)">
            {{zoneNames[z.kind]}}{{z.kind==='pasture'?' '+(z.livestock??16)+'头':''}} ↗
          </button>
        </div>
      </div>

      <div class="box">
        <div class="row">
          <b>治安、武装与环境 · {{regimeNames[activeTown.gov.regime]}}</b>
          <span class="tag" :class="{danger:activeTown.gov.order<45||(activeTown.env?.aqi??0)>=55}">
            治安 {{activeTown.gov.order}}<template v-if="activeTown.env"> · {{pollutionLevelName(activeTown.env.aqi)}}</template>
          </span>
        </div>
        <small>
          民意 {{activeTown.gov.approval}} · 警力 {{activeTown.gov.police}} · {{orgNames.militia}}{{activeTown.forces.militia}} · {{orgNames.army}}{{activeTown.forces.army}} · 士气 {{activeTown.forces.morale}}
        </small>
        <button class="link" @click="emit('look',activeTown.gov.prison.p)">
          监狱：在押 {{activeTown.gov.prison.inmates}} 人<template v-if="activeTown.gov.prison.powerLost">（断电高危）</template> ↗
        </button>
      </div>

      <details v-if="nonEmptyStocks.length" class="sub">
        <summary>城镇物资库存（仅列有库存项）</summary>
        <small v-for="grp in nonEmptyStocks" :key="grp.id">
          <b>{{grp.name}}：</b>{{grp.items.join(' · ')}}
        </small>
      </details>
    </details>

    <details v-if="civ.units.length" class="card">
      <summary>在途编队 · {{civ.units.length}} 支</summary>
      <div v-for="u in civ.units" :key="u.id" class="row item">
        <button class="link" @click="locateUnit(u)">{{u.name}}（{{fieldUnitNames[u.kind]}}）↗</button>
        <small>{{unitStatus(u)}} · 战力 {{Math.round(u.strength)}}/{{Math.round(u.maxStrength)}}</small>
      </div>
    </details>

    <details v-if="(civ.railways?.length??0)||civ.energyLinks.length||visibleGangs.length" class="card">
      <summary>跨城线路与据点（铁路 {{civ.railways?.length??0}} · 电网 {{civ.energyLinks.length}}<template v-if="visibleGangs.length"> · 黑帮 {{visibleGangs.length}}</template>）</summary>
      <div v-for="rl in civ.railways??[]" :key="'rl'+rl.link" class="row item">
        <button class="link" @click="emit('look',net.towns[net.links[rl.link]?.a??0].p)">
          {{net.towns[net.links[rl.link]?.a??0]?.name}} ↔ {{net.towns[net.links[rl.link]?.b??0]?.name}} · {{railGaugeNames[rl.gauge]??rl.gauge}} ↗
        </button>
        <span class="tag" :class="{danger:rl.hp<=20}">{{rl.hp<=20?'损毁':'完好'}} {{rl.hp}}%</span>
      </div>
      <div v-for="e in civ.energyLinks" :key="'el'+e.id" class="row item">
        <button class="link" @click="emit('look',net.towns[e.from].p)">
          {{net.towns[e.from]?.name}} ↔ {{net.towns[e.to]?.name}} · {{e.kind==='power'?'高压电网':'输油管道'}} ↗
        </button>
        <span class="tag" :class="{danger:e.broken}">{{e.broken?'已断':'输送 '+e.flow+'/'+e.capacity}}</span>
      </div>
      <div v-for="g in visibleGangs" :key="'g'+g.id" class="row item">
        <button class="link" @click="emit('look',g.p)">
          {{g.name}}（{{gangKindNames[g.kind]}}）↗
        </button>
        <small>成员 {{g.members}} · 完整度 {{g.hp}}%</small>
      </div>
    </details>

    <details v-if="townRelations.length" class="card">
      <summary>城邦外交 · {{townRelations.length}} 组协定/对立</summary>
      <div v-for="rel in townRelations.slice(0,12)" :key="rel.key" class="row item">
        <button class="link" @click="emit('look',net.towns[rel.a]?.p??0)">{{rel.nameA}} ↔ {{rel.nameB}} ↗</button>
        <span class="tag" :class="{danger:rel.pact==='rivalry'}">{{pactNames[rel.pact]??rel.pact}} · 互信 {{rel.trust}}</span>
      </div>
    </details>

    <details v-if="tectonics&&tectSummary" class="card">
      <summary>地质与灾害 · 地震 {{tectSummary.quakes}} · 喷发 {{tectSummary.eruptions}} · 海啸 {{tectSummary.tsunamis}}</summary>
      <small>
        造山 {{tectSummary.ridges}} 处 · 活火山 {{tectSummary.volcanoes}} 处 · 裂谷/新湖 {{tectSummary.lakes}} 处
        <template v-if="tectSummary.ashDays>0"> · 火山灰剩余 {{tectSummary.ashDays}} 天</template>
      </small>
      <div v-for="b in tectonics.boundaries.filter(x=>x.stress>=45)" :key="'tb'+b.id" class="row item">
        <button class="link" @click="emit('look',b.p)">
          {{tectonics.plates[b.a]?.name}} ↔ {{tectonics.plates[b.b]?.name}} · {{boundaryKindNames[b.kind]}} ↗
        </button>
        <span class="tag" :class="{danger:b.stress>=70}">高应力 {{b.stress}}</span>
      </div>
    </details>
  </section>
</template>

<style scoped>
.civ{display:grid;gap:8px;margin-top:8px}
.banner{background:#e7eff5;border:1px solid #8fb1c9;border-radius:8px;padding:8px 10px;display:grid;gap:2px}
.alert-card{background:#fae9e2;border:1px solid #d99b8c;border-radius:8px;padding:7px 9px;display:grid;gap:4px}
.row{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.pill,.tag{font-size:11px;padding:1px 6px;border-radius:10px;background:#d6e4ef;color:#234359}
.tag.danger{background:#e7b7ab;color:#7e1f14}
.card{border-bottom:1px solid #e7d4af;padding-bottom:6px}
.card summary{font-weight:600;color:#41566a;cursor:pointer;margin:4px 0}
.sub summary{font-size:11px;font-weight:600;color:#684e34;cursor:pointer;margin:3px 0}
.sub small{display:block;padding:2px 0;border-top:1px dotted #e8d8b7}
.box,.item{border-top:1px dashed #e2cca2;padding:5px 0;display:grid;gap:2px}
.town-tabs,.inline-links{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0}
button{border:0;font:inherit;color:inherit;cursor:pointer;background:transparent}
.chip{font-size:11px;padding:2px 7px;border-radius:10px;background:#efe2c6;color:#5a3e24}
.chip.on{background:#3e6782;color:#fff}
.link{padding:2px 0;color:#2c5673;text-align:left;font-size:12px;font-weight:600;line-height:1.4}
.link:hover{text-decoration:underline}
.chart-wrap{display:grid;gap:2px;margin:3px 0}
.cpi-svg{width:100%;height:38px;background:#f7f1e3;border:1px solid #e2cca2;border-radius:4px}
small{font-size:11px;color:#6f583c;line-height:1.45}
</style>
