<script setup lang="ts">
import {computed,ref} from 'vue'
import type {World} from '../lib/companionWorld'
import {civilization} from '../lib/worldCivilization'
import {techEras} from '../lib/worldAbyssData'
import {
  battleKindNames,chaosDomainNames,civGoodGroups,damageNames,demoStageNames,domainNames,energySpecMap,fieldUnitNames,
  gangKindNames,orgNames,penaltyNames,penaltyOrder,personalVehicleSpecs,pollutionLevelName,regimeNames,zoneNames,type FieldUnit
} from '../lib/worldCivData'
import {cityLots} from '../lib/worldTown'
import {eraTargetKind,buildingEraOf} from '../lib/worldCivData'
import {diagnoseTownBottlenecks,totalWorldPopulation} from '../lib/worldCivSim'
import {
  currencyByEra,formatMoney,formatResourceQty,previewTownInfraBudgets,resourceUnits,
  sampleResidentEconomics,sectorNames,trackedMarketGoods,yuanPerMicroCoin
} from '../lib/worldEconomy'
import {eraReadiness} from '../lib/worldTechnology'
import {fieldPose} from '../lib/worldField'
import {boundaryKindNames,tectonicEventNames,tectonicSummary} from '../lib/worldTectonics'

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
  return u.armed+' 人'+(stopped?'驻点查看':mode)+(u.drone&&u.fuel?' · 无人机伴飞':'')
}
const selectedTown=ref(0)
const activeTown=computed(()=>civ.value?.towns[selectedTown.value]??civ.value?.towns[0])
const readiness=computed(()=>{
  const w=props.world,i=activeTown.value?.town,td=i!==undefined?w.abyss?.towns[i]:undefined
  if(!td||!civ.value||td.techEra>=6)return undefined
  return eraReadiness(net.value,w.society,td,civ.value)
})
const activeEcon=computed(()=>activeTown.value?.econ)
const activeEra=computed(()=>(props.world.abyss?.towns[activeTown.value?.town??0]?.techEra??0) as 0|1|2|3|4|5|6)
const activeCurrency=computed(()=>currencyByEra[activeEcon.value?.currencyEra??activeEra.value]??currencyByEra[4])
const infraBudgets=computed(()=>activeEcon.value?previewTownInfraBudgets(activeEcon.value,activeEra.value):undefined)
const residentSamples=computed(()=>{
  const i=activeTown.value?.town
  if(i===undefined||!civ.value)return []
  return sampleResidentEconomics(props.world.society,civ.value,i,6)
})
const townDiag=computed(()=>{
  const i=activeTown.value?.town
  if(i===undefined||!civ.value)return undefined
  return diagnoseTownBottlenecks(net.value,props.world.society,props.world.abyss,civ.value,i)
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
const industry=computed(()=>{
  const w=props.world,i=activeTown.value?.town
  if(i===undefined)return
  const era=w.abyss?.towns[i]?.techEra??0,city=w.society.counts[i]?.city,r=w.society.civic?.regions[i]
  if(era<3||!city||!r)return
  const lots=cityLots(net.value.layout.districts[i],city).filter(b=>b.primary&&!b.removed&&b.hp>0)
  const pending=lots.filter(b=>eraTargetKind(b.kind,era)).length
  const modern=lots.filter(b=>buildingEraOf(b.kind)>=3).length
  const factory=r.companies[1],stock=activeTown.value!.stock
  const status=factory.closed?'已停业':!factory.staff?'等待工人到岗':r.upkeep?.power===false?'停电':w.society.counts[i].event==='洪水'?'洪水停工':r.wear>=24?'等待检修':factory.staff<3?'人手不足，单批生产':'可安排双批生产'
  return {era,modern,pending,status,staff:factory.staff,orders:r.orders,
    materials:era===3?'砖瓦水泥 '+(stock.砖瓦水泥??0)+' / 石材 '+(stock.石材??0):'特种合金 '+(stock.特种合金??0)+' / 钢材 '+(stock.钢材??0)}
})
const domainKeys=Object.keys(domainNames) as (keyof typeof domainNames)[]
const railGaugeNames:Record<string,string>={steam:'蒸汽铁路',electric:'电气化高铁',maglev:'磁悬浮干线'}
const activeBattles=computed(()=>civ.value?.battles.filter(b=>b.status==='active')??[])
const visibleGangs=computed(()=>civ.value?.gangs.filter(g=>g.discovered&&g.members>0)??[])
const totalPop=computed(()=>totalWorldPopulation(props.world))
const petVehicle=computed(()=>personalVehicleSpecs.find(v=>v.id===civ.value?.pet.vehicleId))
const townFacs=computed(()=>civ.value?.facilities.filter(f=>f.town===selectedTown.value)??[])
const townZones=computed(()=>civ.value?.zones.filter(z=>z.town===selectedTown.value)??[])
const recentLogs=computed(()=>civ.value?.logs.slice().reverse().slice(0,30)??[])
const tectonics=computed(()=>props.world.tectonics)
const tectSummary=computed(()=>tectonicSummary(props.world))
const recentGeoLogs=computed(()=>tectonics.value?.logs.slice().reverse().slice(0,12)??[])
const pactNames:Record<string,string>={none:'普通往来',trade:'通商协定',alliance:'守望同盟',rivalry:'竞争对立'}
const townRelations=computed(()=>{
  const rels=civ.value?.relations
  if(!rels)return []
  return Object.entries(rels).map(([key,rel])=>{
    const [a,b]=key.split('-').map(Number)
    return {key,a,b,nameA:net.value.towns[a]?.name??`城${a}`,nameB:net.value.towns[b]?.name??`城${b}`,...rel}
  }).sort((x,y)=>y.trust-x.trust)
})
const chaos=computed(()=>civ.value?.chaos)
const chaosLevel=computed(()=>{
  const t=chaos.value?.tension??0
  return t>=76?'连锁临界':t>=48?'敏感共振':t>=24?'微澜潜动':'表层平静'
})
const recentChains=computed(()=>chaos.value?.history.slice().reverse().slice(0,8)??[])
const originLabel:Record<string,string>={pet:'企鹅顺手触发',npc:'居民小意外',wildlife:'动物扰动',infra:'设施小故障'}

function fmtPop(n:number){
  return n>=10000?(n/10000).toFixed(2)+'万':String(n)
}
</script>

<template>
  <section v-if="civ" class="civ">
    <div class="banner">
      <div class="row">
        <b>大文明演化总览</b>
        <span class="pill">总人口 {{fmtPop(totalPop)}}</span>
      </div>
      <small>
        现役地图编队 {{civ.units.length}} 支 · 实景交火 {{activeBattles.length}} 处 · 跨城输能 {{civ.energyLinks.length}} 条 · 流放 {{civ.exiles}} 人
      </small>
    </div>

    <details class="card" open>
      <summary>企鹅个人武装与载具 · 见识 {{techEras[civ.pet.knownEra].name}}</summary>
      <small>个人武装（{{techEras[civ.pet.gearEra].name}}）：<b>{{civ.pet.weapon}}</b> · {{civ.pet.armor}}</small>
      <small>
        个人载具：<b>{{petVehicle?petVehicle.name:'步行 / 活体坐骑'}}</b>
        <template v-if="petVehicle">（油电 {{civ.pet.vehicleFuel}}% · 运力 {{petVehicle.cargo}}）</template>
      </small>
      <small>
        目击实景战役 {{civ.pet.battlesSeen}} 场 · 悬赏 {{civ.pet.bounties}} 次 · 个人钱包 {{world.bag.coin}} 币（折合 {{formatMoney(world.bag.coin*yuanPerMicroCoin(civ.pet.knownEra),civ.pet.knownEra)}}）
        <template v-if="civ.pet.wanted>0"> · <b style="color:#b8382c">通缉度 {{civ.pet.wanted}}{{civ.pet.wanted>=30?'（商行拒售）':''}}</b></template>
      </small>
    </details>

    <details class="card" open>
      <summary>混沌蝴蝶效应 · {{chaosLevel}}（张力 {{chaos?.tension??0}}）</summary>
      <small v-if="!chaos?.chains.length">当前大陆表层平稳，微小扰动仍在混沌吸引子中潜伏累积。</small>
      <div v-for="ch in chaos?.chains??[]" :key="ch.id" class="box">
        <div class="row">
          <b>连锁传导中 · {{originLabel[ch.originKind]??'微小扰动'}}</b>
          <span class="tag danger">已传导 {{ch.steps.length}} 环</span>
        </div>
        <div v-for="(st,si) in ch.steps" :key="si" class="step">
          <button class="link" @click="emit('look',st.p)">
            {{si===0?'起风':'→ 第'+si+'环'}} · {{net.towns[st.town]?.name}} · {{st.title}}（{{chaosDomainNames[st.domain]}}）↗
          </button>
          <small>{{st.effect}}</small>
        </div>
      </div>
      <details v-if="recentChains.length" class="sub">
        <summary>历史蝴蝶因果链 · {{recentChains.length}} 条</summary>
        <div v-for="ch in recentChains" :key="'h'+ch.id" class="box">
          <small><b>{{originLabel[ch.originKind]??'微小扰动'}}</b> · {{ch.status==='fizzled'?'自然平息':'传导 '+ch.steps.length+' 环后落定'}}</small>
          <div v-for="(st,si) in ch.steps" :key="si">
            <button class="link" @click="emit('look',st.p)">
              {{si===0?'起风':'→'}} {{st.title}}（{{net.towns[st.town]?.name}}）↗
            </button>
            <small>{{st.effect}}</small>
          </div>
        </div>
      </details>
    </details>

    <details class="card" open>
      <summary>实景动态战场 · {{activeBattles.length}} 处正在交火</summary>
      <small v-if="!activeBattles.length">当前全大陆暂未爆发实时交火，巡逻队与商队正沿路移动。</small>
      <div v-for="b in activeBattles" :key="b.id" class="box">
        <div class="row">
          <button class="link" @click="emit('look',b.p)">
            {{battleKindNames[b.kind]}} · {{b.attackerName}} vs {{b.defenderName}} ↗
          </button>
          <span class="tag danger">第 {{b.rounds}} 轮 · {{damageNames[b.damageType]}}</span>
        </div>
        <small>攻方战力 {{b.attHp}}/{{b.attMax}} · 守方战力 {{b.defHp}}/{{b.defMax}} · {{techEras[b.era].name}}</small>
      </div>
    </details>

    <details class="card" open>
      <summary>地图实时移动编队 · {{civ.units.length}} 支</summary>
      <small v-if="!civ.units.length">暂无在途编队。警力和补给充足时，城镇会派队巡逻。</small>
      <div v-for="u in civ.units" :key="u.id" class="row item">
        <button class="link" @click="locateUnit(u)">
          {{u.name}}（{{fieldUnitNames[u.kind]}}）↗
        </button>
        <small>
          {{unitStatus(u)}} · 补给 {{Math.round(u.supplies)}}%
          · 战力 {{Math.round(u.strength)}}/{{Math.round(u.maxStrength)}}
          <template v-if="u.vehicles"> · 载具{{u.vehicles}}</template>
          <template v-if="u.prisoners"> · 押犯{{u.prisoners}}</template>
        </small>
      </div>
    </details>

    <details v-if="activeTown" class="card" open>
      <summary>城镇大文明档案 · {{net.towns[activeTown.town]?.name}}</summary>
      <div class="town-tabs">
        <button
          v-for="(t,idx) in civ.towns"
          :key="t.town"
          class="chip"
          :class="{on:selectedTown===idx}"
          @click="selectedTown=idx"
        >{{net.towns[idx]?.name}} ({{fmtPop(t.demo.total)}})</button>
      </div>
      <div v-if="industry" class="box">
        <b>{{techEras[industry.era].name}} · 工厂{{industry.status}}</b>
        <small>在岗 {{industry.staff}} 人 · 累计完成 {{industry.orders}} 批 · 供电缺口 {{activeTown.powerDeficit}}</small>
        <small>工业及后续时代建筑 {{industry.modern}} 栋 · 待翻新 {{industry.pending}} 栋</small>
        <small v-if="industry.pending">每栋需任一种建材 4 份 · {{industry.materials}}</small>
      </div>
      <div class="box">
        <div class="row">
          <b>人口曲线 · {{demoStageNames[activeTown.demo.stage]}}</b>
          <small>承载 {{fmtPop(activeTown.demo.capacity)}}</small>
        </div>
        <small>
          城镇人口 {{fmtPop(activeTown.demo.total)}}（含具名居民 {{world.society.counts[activeTown.town]?.people??0}} 人 · 幼 {{fmtPop(activeTown.demo.young)}} / 青壮 {{fmtPop(activeTown.demo.adult)}} / 老 {{fmtPop(activeTown.demo.elder)}}）
          <template v-if="activeTown.demo.displaced"> · 城外避难 {{fmtPop(activeTown.demo.displaced)}} 人</template>
        </small>
        <small>
          出生率 {{activeTown.demo.birthRate}}‰ · 死亡率 {{activeTown.demo.deathRate}}‰ · 预期寿命 {{activeTown.demo.lifeExp}} 岁
          <template v-if="activeTown.demo.babyBoom>0"> · 战后婴儿潮</template>
        </small>
      </div>
      <div class="box">
        <b>组织武装与后勤</b>
        <small>
          {{orgNames.militia}}{{activeTown.forces.militia}} · {{orgNames.army}}{{activeTown.forces.army}} · {{orgNames.adventurer}}{{activeTown.forces.adventurer}} · {{orgNames.coalition}}{{activeTown.forces.coalition}} · 军载具{{activeTown.forces.vehicles}}
        </small>
        <small>
          民兵持械 {{activeTown.citizenArmedPct}}% · 士气 {{activeTown.forces.morale}} · 军粮 {{activeTown.forces.rationSupply}}% · 弹药 {{activeTown.forces.ammoSupply}}% · 油电 {{activeTown.forces.fuelSupply}}%
        </small>
      </div>
      <div class="box">
        <div class="row">
          <b>治理与刑法 · {{regimeNames[activeTown.gov.regime]}}</b>
          <span class="tag" :class="{danger:activeTown.gov.order<45}">治安 {{activeTown.gov.order}}</span>
        </div>
        <small>
          民意 {{activeTown.gov.approval}} · 犯罪率 {{activeTown.gov.crimeRate}} · 警力 {{activeTown.gov.police}} · 巡警无人机 {{activeTown.gov.drones}}
          · {{activeTown.gov.gunControl?'禁武管控':'放开配械'}} · {{activeTown.gov.deathPenalty?'保留极刑':'废止死刑'}}
        </small>
        <button class="link" @click="emit('look',activeTown.gov.prison.p)">
          监狱（{{techEras[activeTown.gov.prison.era].name}} · 在押 {{activeTown.gov.prison.inmates}} / 无期 {{activeTown.gov.prison.lifeInmates}} / 劳役 {{activeTown.gov.prison.laborInmates}}{{activeTown.gov.prison.powerLost?' · 断电高危':''}}）↗
        </button>
        <small>
          累计判决：{{penaltyOrder.filter(k=>activeTown!.gov.penalties[k]>0).map(k=>penaltyNames[k]+activeTown!.gov.penalties[k]).join(' · ')||'暂无重案'}}
        </small>
      </div>
      <div v-if="activeTown.env" class="box">
        <div class="row">
          <b>生态与污染监测 · {{pollutionLevelName(activeTown.env.aqi)}}</b>
          <span class="tag" :class="{danger:activeTown.env.aqi>=55}">综合污染 AQI {{activeTown.env.aqi}}</span>
        </div>
        <small>
          空气 {{activeTown.env.air}} · 水体 {{activeTown.env.water}} · 土壤 {{activeTown.env.soil}}
          <template v-if="activeTown.env.aqi>=55"> · 污染已影响居民健康、农牧产出与民意，市政将自动治污</template>
        </small>
      </div>
      <div v-if="activeTown.domains" class="box">
        <div class="row">
          <b>十二维文明实绩 · 综合时代「{{techEras[activeTown.domains.civEra].name}}」</b>
          <span v-if="readiness" class="tag" :class="{danger:!readiness.ok}">{{readiness.ok?'晋升条件就绪':'晋升待补齐'}}</span>
        </div>
        <small v-if="readiness&&!readiness.ok">下一时代瓶颈：{{readiness.missing}}</small>
        <small>
          {{domainKeys.map(k=>`${domainNames[k]} ${activeTown!.domains![k]}`).join(' · ')}}
        </small>
      </div>
      <div v-if="activeTown.assets" class="box">
        <b>实体装备资产与施工队列（在用/闲置/待修）</b>
        <small v-if="activeTown.assetOps">
          专职配员：司机 {{activeTown.assetOps.drivers}} 人 · 农机劳力 {{activeTown.assetOps.agroCrew}} 人 · 技师 {{activeTown.assetOps.techCrew}} 人
        </small>
        <small>
          机车 {{activeTown.assetOps?`${activeTown.assetOps.activeLocomotives}/${Math.max(0,activeTown.assets.locomotives-activeTown.assetOps.activeLocomotives-activeTown.assetOps.brokenLocomotives)}/${activeTown.assetOps.brokenLocomotives}`:activeTown.assets.locomotives}}
          · 货车 {{activeTown.assetOps?`${activeTown.assetOps.activeTrucks}/${Math.max(0,activeTown.assets.trucks-activeTown.assetOps.activeTrucks-activeTown.assetOps.brokenTrucks)}/${activeTown.assetOps.brokenTrucks}`:activeTown.assets.trucks}}
          · 农机 {{activeTown.assetOps?`${activeTown.assetOps.activeTractors}/${Math.max(0,activeTown.assets.tractors-activeTown.assetOps.activeTractors-activeTown.assetOps.brokenTractors)}/${activeTown.assetOps.brokenTractors}`:activeTown.assets.tractors}}
          · 机床 {{activeTown.assetOps?`${activeTown.assetOps.activeMachines}/${Math.max(0,activeTown.assets.machines-activeTown.assetOps.activeMachines-activeTown.assetOps.brokenMachines)}/${activeTown.assetOps.brokenMachines}`:activeTown.assets.machines}}
          · 机器人 {{activeTown.assetOps?`${activeTown.assetOps.activeRobots}/${Math.max(0,activeTown.assets.robots-activeTown.assetOps.activeRobots-activeTown.assetOps.brokenRobots)}/${activeTown.assetOps.brokenRobots}`:activeTown.assets.robots}}
          · 航天器 {{activeTown.assetOps?`${activeTown.assetOps.activeSpacecraft}/${Math.max(0,activeTown.assets.spacecraft-activeTown.assetOps.activeSpacecraft-activeTown.assetOps.brokenSpacecraft)}/${activeTown.assetOps.brokenSpacecraft}`:activeTown.assets.spacecraft}}
          <template v-if="activeTown.assets.orbitalCollectors"> · 轨道阵列 {{activeTown.assets.orbitalCollectors}}</template>
        </small>
        <small v-if="activeTown.queue?.length">
          在建项目：{{activeTown.queue.map(q=>`${q.kind}(${Math.round(q.progress*100/Math.max(1,q.totalWork))}%)`).join(' · ')}}
        </small>
      </div>
      <div class="box">
        <b>能源设施与城郊农牧工区（发电 {{activeTown.powerGen}} / 需求 {{activeTown.powerDemand}}<template v-if="activeTown.grid?.storageCap"> · 储能 {{activeTown.grid.storage}}/{{activeTown.grid.storageCap}}</template> · 深井惊渊 {{activeTown.deepBreaches}} 次）</b>
        <div class="inline-links">
          <button v-for="f in townFacs" :key="'f'+f.id" class="chip" @click="emit('look',f.p)">
            {{energySpecMap.get(f.kind)?.name}}({{f.hp}}%) ↗
          </button>
          <button v-for="z in townZones" :key="'z'+z.id" class="chip" @click="emit('look',z.p)">
            {{zoneNames[z.kind]}}{{z.kind==='pasture'?' · 存栏 '+(z.livestock??16):''}} · 耐久 {{z.hp}}% ↗
          </button>
        </div>
      </div>
      <div v-if="activeEcon" class="box">
        <div class="row">
          <b>现实经济体量 · {{activeCurrency.regimeName}}</b>
          <span class="tag" :class="{danger:activeEcon.inflationBps>=800||activeEcon.unemploymentBps>=1500}">
            CPI {{(activeEcon.cpi/100).toFixed(1)}} · {{activeEcon.cpiHistory.length>=13?'同比':'累计'}}通胀 {{(activeEcon.inflationBps/100).toFixed(1)}}%
          </span>
        </div>
        <small>
          宏观人口 <b>{{fmtPop(activeEcon.macroPop)}}</b>（含可见具名居民 {{world.society.counts[activeTown.town]?.people??0}} 人 · 1微观币={{formatMoney(yuanPerMicroCoin(activeEcon.currencyEra),activeEcon.currencyEra)}}）
          · 基准利率 {{(activeEcon.policyRateBps/100).toFixed(2)}}% · 失业率 {{(activeEcon.unemploymentBps/100).toFixed(1)}}% · 基尼 {{(activeEcon.giniBps/10000).toFixed(2)}}
        </small>
        <small>
          年 GDP <b>{{formatMoney(activeEcon.gdpAnnual,activeEcon.currencyEra)}}</b>
          · 人均 GDP <b>{{formatMoney(activeEcon.gdpPerCapita,activeEcon.currencyEra)}}</b>
          · 月均薪 <b>{{formatMoney(activeEcon.avgWageMonthly,activeEcon.currencyEra)}}</b>
          · 人均月消费 {{formatMoney(activeEcon.householdConsumption,activeEcon.currencyEra)}}
          · 地价 {{formatMoney(activeEcon.landPrice,activeEcon.currencyEra)}}/㎡
        </small>
        <small>
          权威国库 <b>{{formatMoney(activeEcon.treasury,activeEcon.currencyEra)}}</b>（微观公署余额 {{world.society.civic?.cash['f'+activeTown.town+'_3']??0}} 币，分账列示不叠加）
          · 财政收入 {{formatMoney(activeEcon.fiscalRevenue,activeEcon.currencyEra)}}
          · 支出 {{formatMoney(activeEcon.fiscalExpense,activeEcon.currencyEra)}}
          · {{activeEcon.fiscalDeficit>0?'赤字':'盈余'}} {{formatMoney(Math.abs(activeEcon.fiscalDeficit),activeEcon.currencyEra)}}
          · 政府债务 {{formatMoney(activeEcon.govDebt,activeEcon.currencyEra)}}
        </small>
        <small>
          军事预算 {{formatMoney(activeEcon.militaryBudget,activeEcon.currencyEra)}}
          · 公共服务 {{formatMoney(activeEcon.publicServiceCost,activeEcon.currencyEra)}}
          · M2 {{formatMoney(activeEcon.m2,activeEcon.currencyEra)}}
          · 银行贷款 {{formatMoney(activeEcon.bankLoans,activeEcon.currencyEra)}}
          <template v-if="activeEcon.monthExports||activeEcon.monthImports"> · 本月实交出口 {{formatMoney(activeEcon.monthExports??0,activeEcon.currencyEra)}} / 进口 {{formatMoney(activeEcon.monthImports??0,activeEcon.currencyEra)}}</template>
          <template v-if="activeEcon.writeOffs"> · 累计坏账核销 {{formatMoney(activeEcon.writeOffs,activeEcon.currencyEra)}}</template>
        </small>
        <div v-if="cpiChartPoints" class="chart-wrap">
          <small>近 {{activeEcon.cpiHistory.length}} 月物价走势（CPI 基准 100）</small>
          <svg viewBox="0 0 220 42" class="cpi-svg" preserveAspectRatio="none">
            <polyline fill="none" stroke="#2c5673" stroke-width="2" :points="cpiChartPoints" />
          </svg>
        </div>
        <details class="sub">
          <summary>市场大宗商品实时物价与物理库存（{{trackedMarketGoods.length}} 类）</summary>
          <small>
            {{trackedMarketGoods.map(g=>`${g} ${formatMoney(activeEcon!.prices[g]??resourceUnits[g].packBaseYuan,activeEcon!.currencyEra)}/${resourceUnits[g].packQty}${resourceUnits[g].unit}（库存 ${formatResourceQty(g,activeTown!.stock[g]??0)}）`).join(' · ')}}
          </small>
        </details>
        <details v-if="infraBudgets" class="sub">
          <summary>动态基建工程造价估算（材料/人工/土地/设备/运距）</summary>
          <small>
            {{infraBudgets.powerPlant.name}}：总造价 <b>{{formatMoney(infraBudgets.powerPlant.totalCost,activeEcon.currencyEra)}}</b>（材 {{formatMoney(infraBudgets.powerPlant.materialCost,activeEcon.currencyEra)}} / 工 {{formatMoney(infraBudgets.powerPlant.laborCost,activeEcon.currencyEra)}} / 地 {{formatMoney(infraBudgets.powerPlant.landCost,activeEcon.currencyEra)}} / 备 {{formatMoney(infraBudgets.powerPlant.equipmentCost,activeEcon.currencyEra)}} · {{infraBudgets.powerPlant.areaSqm.toLocaleString()}}㎡ · {{infraBudgets.powerPlant.days}}天）
          </small>
          <small>
            {{infraBudgets.railway.name}}（{{infraBudgets.railway.distanceKm}}公里）：总造价 <b>{{formatMoney(infraBudgets.railway.totalCost,activeEcon.currencyEra)}}</b>（材 {{formatMoney(infraBudgets.railway.materialCost,activeEcon.currencyEra)}} / 工 {{formatMoney(infraBudgets.railway.laborCost,activeEcon.currencyEra)}} / 地 {{formatMoney(infraBudgets.railway.landCost,activeEcon.currencyEra)}} / 运 {{formatMoney(infraBudgets.railway.logisticsCost,activeEcon.currencyEra)}}）
          </small>
          <small>
            {{infraBudgets.agroZone.name}}：总造价 <b>{{formatMoney(infraBudgets.agroZone.totalCost,activeEcon.currencyEra)}}</b>（{{infraBudgets.agroZone.areaSqm.toLocaleString()}}㎡ · {{infraBudgets.agroZone.days}}天）
          </small>
        </details>
        <details class="sub">
          <summary>六大行业企业资产负债表与月度财报</summary>
          <small v-for="f in activeEcon.firms" :key="'firm'+f.sector">
            <b>{{sectorNames[f.sector]}}</b>{{f.bankrupt?' [破产重整]':world.society.civic?.regions[activeTown.town]?.companies[f.sector]?.closed?' [停业待复工]':(world.society.civic?.regions[activeTown.town]?.companies[f.sector]?.staff??1)<=0?' [无工人]':''}} · 现金 {{formatMoney(f.cash,activeEcon.currencyEra)}} · 固资 {{formatMoney(f.fixedAssets,activeEcon.currencyEra)}} · 负债 {{formatMoney(f.debt,activeEcon.currencyEra)}} · 净资产 {{formatMoney(f.equity,activeEcon.currencyEra)}} · 月营收 {{formatMoney(f.revenue,activeEcon.currencyEra)}} · 月利润 {{formatMoney(f.profit,activeEcon.currencyEra)}}
          </small>
        </details>
        <details v-if="residentSamples.length" class="sub">
          <summary>具名居民月薪与个人资产抽样（{{residentSamples.length}} 人）</summary>
          <small v-for="res in residentSamples" :key="'res'+res.id">
            <b>{{res.name}}</b>（{{res.role}} · {{res.status}}<template v-if="res.hoursWorked"> · 本周{{res.hoursWorked}}h</template>）· 月薪 {{formatMoney(res.monthlyWage,activeEcon.currencyEra)}} · 月消费 {{formatMoney(res.monthlyExpense,activeEcon.currencyEra)}} · 个人资产 {{formatMoney(res.personalAssets,activeEcon.currencyEra)}}
          </small>
        </details>
        <details v-if="activeEcon.ledger.length" class="sub">
          <summary>复式会计总账流水（最近 {{Math.min(8,activeEcon.ledger.length)}} 笔）</summary>
          <small v-for="(le,li) in activeEcon.ledger.slice(-8).reverse()" :key="'le'+li">
            第{{le[0]}}天 · 借 {{le[2]}} / 贷 {{le[3]}} · {{formatMoney(le[4],activeEcon.currencyEra)}}（{{le[5]}}）
          </small>
        </details>
      </div>
      <div v-if="townDiag&&(townDiag.eraBlocker||townDiag.idleFactoryReason||townDiag.budgetBlocker||townDiag.committedYuan||townDiag.scarcestGoods.length||townDiag.hasBondDefault)" class="box">
        <b>AI 城市瓶颈与预算诊断</b>
        <small v-if="townDiag.committedYuan||townDiag.budgetBlocker">
          在建已承诺工程款 {{formatMoney(townDiag.committedYuan,activeEcon?.currencyEra??activeEra)}}
          <template v-if="townDiag.budgetBlocker"> · <b style="color:#b8382c">{{townDiag.budgetBlocker}}</b></template>
        </small>
        <small v-if="townDiag.idleFactoryReason">工业状态：{{townDiag.idleFactoryReason}} · 银行{{townDiag.bankOpen?'正常':'停业'}}{{townDiag.hasBondDefault?' · 存在债券违约':''}}</small>
        <small v-if="townDiag.scarcestGoods.length">紧缺物资：{{townDiag.scarcestGoods.join('、')}}</small>
        <small v-if="townDiag.eraBlocker">时代瓶颈：{{townDiag.eraBlocker}}</small>
        <small v-if="townDiag.researchHold">科研制约：{{townDiag.researchHold}}</small>
      </div>
      <details v-for="grp in civGoodGroups" :key="grp.id" class="sub">
        <summary>{{grp.name}}（{{grp.goods.filter(g=>(activeTown!.stock[g]??0)>0).length}}/{{grp.goods.length}}）</summary>
        <small>
          {{grp.goods.map(g=>`${g} ${formatResourceQty(g,activeTown!.stock[g]??0)}`).join(' · ')}}
        </small>
      </details>
    </details>

    <details class="card">
      <summary>跨城铁路（{{civ.railways?.length??0}}）· 电网油管（{{civ.energyLinks.length}}）· 黑帮据点（{{visibleGangs.length}}）</summary>
      <div v-for="rl in civ.railways??[]" :key="'rl'+rl.link" class="row item">
        <button class="link" @click="emit('look',net.towns[net.links[rl.link]?.a??0].p)">
          {{net.towns[net.links[rl.link]?.a??0]?.name}} ↔ {{net.towns[net.links[rl.link]?.b??0]?.name}} · {{railGaugeNames[rl.gauge]??rl.gauge}} ↗
        </button>
        <span class="tag" :class="{danger:rl.hp<=20}">{{rl.hp<=20?'损毁停运':'完好'}} {{rl.hp}}% · 货运 {{rl.freightTotal}}</span>
      </div>
      <div v-for="e in civ.energyLinks" :key="'el'+e.id" class="row item">
        <button class="link" @click="emit('look',net.towns[e.from].p)">
          {{net.towns[e.from]?.name}} ↔ {{net.towns[e.to]?.name}} · {{e.kind==='power'?'高压电网':'输油管道'}} ↗
        </button>
        <span class="tag" :class="{danger:e.broken}">{{e.broken?'已炸断':'输送 '+e.flow+'/'+e.capacity}}</span>
      </div>
      <div v-for="g in visibleGangs" :key="'g'+g.id" class="row item">
        <button class="link" @click="emit('look',g.p)">
          {{g.name}}（{{gangKindNames[g.kind]}} · {{techEras[g.era].name}}）↗
        </button>
        <small>成员 {{g.members}} · 武装 {{g.weapons}} · 载具 {{g.vehicles}} · 完整度 {{g.hp}}%</small>
      </div>
      <small v-if="!civ.energyLinks.length&&!visibleGangs.length">暂无跨城能源线路或已探明黑帮据点。</small>
    </details>

    <details v-if="tectonics&&tectSummary" class="card" open>
      <summary>
        大陆板块与地质构造 · 地震 {{tectSummary.quakes}} · 喷发 {{tectSummary.eruptions}} · 海啸 {{tectSummary.tsunamis}}
      </summary>
      <small>
        高应力边界 {{tectSummary.activeBoundaries}} 条 · 造山隆起 {{tectSummary.ridges}} 处 · 活火山 {{tectSummary.volcanoes}} 处 · 裂谷/新湖 {{tectSummary.lakes}} 处
        <template v-if="tectSummary.ashDays>0"> · 火山灰遮蔽剩余 {{tectSummary.ashDays}} 天</template>
      </small>
      <div class="box">
        <b>板块漂移状态（{{tectonics.plates.length}} 块）</b>
        <small v-for="pl in tectonics.plates" :key="'pl'+pl.id">
          {{pl.name}}（{{pl.kind==='oceanic'?'大洋板块':'大陆板块'}}）· 速度 ({{pl.vx>=0?'+':''}}{{pl.vx}}, {{pl.vy>=0?'+':''}}{{pl.vy}}) · 累计漂移 ({{pl.driftX.toFixed(2)}}, {{pl.driftY.toFixed(2)}}) · 应力 {{pl.stress}}
        </small>
      </div>
      <div class="box">
        <b>活跃板块边界（{{tectonics.boundaries.length}} 条）</b>
        <div v-for="b in tectonics.boundaries" :key="'tb'+b.id" class="row">
          <button class="link" @click="emit('look',b.p)">
            {{tectonics.plates[b.a]?.name}} ↔ {{tectonics.plates[b.b]?.name}} · {{boundaryKindNames[b.kind]}} ↗
          </button>
          <span class="tag" :class="{danger:b.stress>=70}">应力 {{b.stress}} · 活动 {{b.activity}}</span>
        </div>
      </div>
      <details v-if="recentGeoLogs.length" class="sub">
        <summary>近期板块灾害与造陆记录 · {{recentGeoLogs.length}} 条</summary>
        <div v-for="(gl,gi) in recentGeoLogs" :key="gl.day+'-'+gi" class="item">
          <button class="link" @click="emit('look',gl.p)">
            第 {{gl.day}} 天 · {{gl.magnitude.toFixed(1)}} 级{{tectonicEventNames[gl.kind]}} ↗
          </button>
          <small>{{gl.text}}</small>
        </div>
      </details>
    </details>

    <details v-if="townRelations.length" class="card">
      <summary>城邦外交与商盟 · {{townRelations.length}} 组双边关系</summary>
      <div v-for="rel in townRelations.slice(0,16)" :key="rel.key" class="row item">
        <button class="link" @click="emit('look',net.towns[rel.a]?.p??0)">
          {{rel.nameA}} ↔ {{rel.nameB}} ↗
        </button>
        <span class="tag" :class="{danger:rel.pact==='rivalry'}">{{pactNames[rel.pact]??rel.pact}} · 互信 {{rel.trust}}</span>
      </div>
    </details>

    <details class="card">
      <summary>文明动态纪要 · {{civ.logs.length}} 条</summary>
      <div v-for="(l,idx) in recentLogs" :key="l.day+'-'+idx" class="item">
        <small>第 {{l.day}} 天</small>
        <button v-if="l.p!==undefined" class="link" @click="emit('look',l.p!)">{{l.text}} ↗</button>
        <small v-else>{{l.text}}</small>
      </div>
    </details>
  </section>
</template>

<style scoped>
.civ{display:grid;gap:8px;margin-top:8px}
.banner{background:#e7eff5;border:1px solid #8fb1c9;border-radius:8px;padding:8px 10px;display:grid;gap:2px}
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
.cpi-svg{width:100%;height:42px;background:#f7f1e3;border:1px solid #e2cca2;border-radius:4px}
small{font-size:11px;color:#6f583c;line-height:1.45}
</style>
