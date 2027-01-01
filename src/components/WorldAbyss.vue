<script setup lang="ts">
import {computed,ref} from 'vue'
import type {World} from '../lib/companionWorld'
import {civilization} from '../lib/worldCivilization'
import {settlementTier} from '../lib/worldLedger'
import {regions} from '../lib/worldMap'
import {
  abyssStages,clades,habitatNames,materialNames,outcomeMeta,petPathNames,techEras,traitNames
} from '../lib/worldAbyssData'
import {drawMonster,type MonsterArtSpec} from '../lib/worldAbyssArt'

const props=defineProps<{world:World}>()
const emit=defineEmits<{look:[number]}>()

function paintThumb(canvas:HTMLCanvasElement,spec:MonsterArtSpec){
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  ctx.clearRect(0,0,canvas.width,canvas.height)
  ctx.imageSmoothingEnabled=false
  drawMonster(ctx,(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)},spec,18,22,0,1.05)
}
const vMonster={
  mounted(canvas:HTMLCanvasElement,b:{value:MonsterArtSpec}){paintThumb(canvas,b.value)},
  updated(canvas:HTMLCanvasElement,b:{value:MonsterArtSpec}){paintThumb(canvas,b.value)}
}

const abyss=computed(()=>props.world.abyss)
const net=computed(()=>civilization(props.world.seed))
const dynamicSettlements=computed(()=>props.world.society.civic?.settlements??[])
const totalTownCount=computed(()=>(abyss.value?.towns.length??0)+dynamicSettlements.value.length)
const stageMeta=computed(()=>abyssStages.find(s=>s.id===abyss.value?.stage)??abyssStages[0])
const outcome=computed(()=>abyss.value?outcomeMeta[abyss.value.outcome]:outcomeMeta.evolving)
const visibleSites=computed(()=>abyss.value?.sites.filter(s=>s.surface||s.discovered)??[])
const activeGroups=computed(()=>abyss.value?.groups.filter(g=>g.pop>0).slice().sort((a,b)=>b.pop-a.pop)??[])
const petMaterials=computed(()=>{
  const m=abyss.value?.pet.materials
  if(!m)return []
  return (Object.entries(m) as [keyof typeof materialNames,number][])
    .filter(([,v])=>v>0)
    .map(([k,v])=>`${materialNames[k]} ${v}`)
})
const groupLimit=ref(12),siteLimit=ref(16)
const siteMap=computed(()=>new Map(abyss.value?.sites.map(s=>[s.id,s])??[]))
</script>

<template>
  <section v-if="abyss" class="abyss">
    <div class="banner">
      <div class="row">
        <b>地底苏醒 · {{stageMeta.name}}</b>
        <span class="pill">{{outcome.name}}</span>
      </div>
      <small>地下：{{stageMeta.underground}}</small>
      <small>地上：{{stageMeta.surface}}</small>
      <small v-if="abyss.outcome!=='evolving'">格局：{{outcome.summary}}</small>
    </div>

    <div class="stats">
      <div><span>活跃怪物</span><b>{{abyss.totalMonsters}}</b></div>
      <div><span>地表巢穴</span><b>{{abyss.surfaceNests}}</b></div>
      <div><span>交战城镇</span><b>{{abyss.activeWars}}</b></div>
      <div><span>人类伤亡</span><b>{{abyss.totalCasualties}}</b></div>
      <div><span>击杀怪物</span><b>{{abyss.totalMonsterLosses}}</b></div>
      <div><span>共存/王国</span><b>{{abyss.peaceTreaties}} / {{abyss.monsterKingdoms}}</b></div>
    </div>

    <details class="card" open>
      <summary>桌宠深渊状态 · {{petPathNames[abyss.pet.path]}}</summary>
      <small>
        牧场防线 {{abyss.pet.ranchDefense}} · 完整度 {{abyss.pet.ranchIntegrity}}%
        <span v-if="abyss.pet.ranchDestroyed" class="warn"> · 牧场已毁</span>
        <span v-if="abyss.pet.exiled" class="warn"> · 流亡避难中</span>
        <span v-if="abyss.pet.injuryDays>0" class="warn"> · 重伤休养({{abyss.pet.injuryDays}}天)</span>
      </small>
      <small v-if="petMaterials.length">战利品：{{petMaterials.join(' · ')}}</small>
      <div v-if="abyss.pet.tamed.length" class="list">
        <div v-for="t in abyss.pet.tamed" :key="t.id" class="sprite-row">
          <canvas v-monster="{clade:t.clade,tier:1,traits:t.trait?[t.trait]:[],tamed:true}" width="36" height="36" aria-hidden="true"/>
          <small>驯养 · {{t.name}}（{{clades[t.clade].name}} · 亲密 {{t.bond}}{{t.trait?' · '+traitNames[t.trait]:''}}）</small>
        </div>
      </div>
    </details>

    <details class="card" open>
      <summary>地下怪物生态 · {{activeGroups.length}} 支族群</summary>
      <div v-for="g in activeGroups.slice(0,groupLimit)" :key="g.id" class="item">
        <div class="sprite-row">
          <canvas v-monster="{clade:g.clade,tier:g.tier,traits:g.traits,pop:g.pop}" width="36" height="36" aria-hidden="true"/>
          <div class="meta">
            <div class="row">
              <b>{{g.name}}</b>
              <small>{{clades[g.clade].name}} · {{g.tier}}阶 · {{g.pop}}只<template v-if="g.dormantUntil>abyss.day"> · 休眠</template></small>
            </div>
            <small>栖息：{{siteMap.get(g.siteId)?.name??'深渊'}}<template v-if="g.kills"> · 战绩 {{g.kills}}</template></small>
            <small v-if="g.traits.length" class="traits">进化：{{g.traits.map(t=>traitNames[t]).join(' · ')}}</small>
          </div>
        </div>
      </div>
      <button v-if="activeGroups.length>groupLimit" class="more" @click="groupLimit+=24">显示更多族群（余 {{activeGroups.length-groupLimit}} 支）</button>
    </details>

    <details class="card">
      <summary>已探明巢穴与裂隙 · {{visibleSites.length}} / {{abyss.sites.length}}</summary>
      <small v-if="!visibleSites.length">暂未探明地下巢穴，侦察队正在排查地底异动。</small>
      <div v-for="s in visibleSites.slice(0,siteLimit)" :key="s.id" class="row item">
        <button class="link" @click="emit('look',s.p)">
          {{s.name}}（{{s.surface?'地表':'深'+s.depth+'层'}} · {{habitatNames[s.habitat]}}）↗
        </button>
        <small>{{regions[s.region].name}}<template v-if="s.shelterPop"> · 避难 {{s.shelterPop}}人</template></small>
      </div>
      <button v-if="visibleSites.length>siteLimit" class="more" @click="siteLimit+=32">显示更多巢穴（余 {{visibleSites.length-siteLimit}} 处）</button>
    </details>

    <details class="card">
      <summary>地上城镇防线 · {{totalTownCount}} 城</summary>
      <div v-for="(td,i) in abyss.towns" :key="td.town" class="town-box">
        <div class="row">
          <button class="link" @click="emit('look',net.towns[i].p)">{{net.towns[i].name}} ↗</button>
          <span class="tag" :class="{danger:td.fallen||td.underSiege,ok:td.truceWith>0}">
            {{td.fallen?'已陷落':td.underSiege?'围城中':td.truceWith>0?'共存':td.alert>=45?'高警戒':'安稳'}}
          </span>
        </div>
        <small>
          {{techEras[td.techEra].name}} · 城墙 {{td.wall}} · 击退 {{td.raidsRepelled}}
          <template v-if="td.casualties"> · 伤亡 {{td.casualties}}</template>
        </small>
      </div>
      <div v-for="st in dynamicSettlements" :key="'st-'+(st.id??st.p)" class="town-box">
        <div class="row">
          <button class="link" @click="emit('look',st.p)">
            {{st.name??'驿路新村'}}（{{settlementTier(st)}}）↗
          </button>
          <span class="tag" :class="{danger:st.fallen||st.underSiege||st.empty>0,ok:!st.fallen&&!st.empty&&st.homes>=6}">
            {{st.fallen||st.empty>0?'荒废':st.underSiege?'围城中':st.refugee?'避难新建':'发展中'}}
          </span>
        </div>
        <small>{{techEras[st.techEra??0].name}} · 城墙 {{st.wall??4}} · 击退 {{st.raidsRepelled??0}}</small>
      </div>
    </details>
  </section>
</template>

<style scoped>
.abyss{display:grid;gap:8px;margin-top:8px}
.banner{background:#f3dfbe;border:1px solid #c99d66;border-radius:8px;padding:8px 10px;display:grid;gap:2px}
.row{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.pill,.tag{font-size:11px;padding:1px 6px;border-radius:10px;background:#e4cfb0;color:#5f3b22}
.tag.danger{background:#e7b7ab;color:#7e1f14}
.tag.ok{background:#cfe5c5;color:#245437}
.warn{color:#9a2b1c;font-weight:600}
.stats{display:grid;grid-template-columns:1fr 1fr;gap:4px}
.stats div{display:flex;justify-content:space-between;background:#f4e4bc;border-radius:5px;padding:4px 8px;font-size:12px}
.card{border-bottom:1px solid #e7d4af;padding-bottom:6px}
.card summary{font-weight:600;color:#6f3e24;cursor:pointer;margin:4px 0}
.town-box,.item{border-top:1px dashed #e2cca2;padding:5px 0;display:grid;gap:2px}
button{border:0;font:inherit;color:inherit;cursor:pointer;background:transparent}
.link{padding:2px 0;background:transparent;color:#35596e;text-align:left;justify-content:flex-start;font-size:12px;font-weight:600;line-height:1.45}
.link:hover{text-decoration:underline;background:transparent}
.more{margin-top:4px;padding:4px 9px;background:#f1dfbc;color:#684227;border-radius:5px;font-size:11px;font-weight:600;justify-self:start}
.more:hover{background:#e8cf9b}
.sprite-row{display:flex;align-items:center;gap:6px}
.sprite-row canvas{width:32px;height:32px;flex:none;image-rendering:pixelated;background:#f4e6c7;border-radius:6px;border:1px solid #dfd0ac}
.sprite-row .meta{flex:1;min-width:0;display:grid;gap:2px}
.traits{color:#6a3875}
small{font-size:11px;color:#785d3c;line-height:1.45}
</style>
