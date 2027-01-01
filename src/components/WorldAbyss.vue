<script setup lang="ts">
import {computed,ref} from 'vue'
import type {World} from '../lib/companionWorld'
import {civilization} from '../lib/worldCivilization'
import {settlementTier} from '../lib/worldLedger'
import {eraReadiness,researchStatus} from '../lib/worldTechnology'
import {regions} from '../lib/worldMap'
import {
  abyssStages,clades,habitatNames,materialNames,outcomeMeta,petPathNames,relationNames,
  techEras,traitNames,warRoleNames,warRoleOrder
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
const townRows=computed(()=>{
  const {society,civ}=props.world
  const history=society.civic?.history.slice().reverse()??[]
  return abyss.value?.towns.map((td,i)=>{
    const research=researchStatus(net.value,society,td)
    const readiness=eraReadiness(net.value,society,td,civ)
    const milestone=history.find(([,town,text])=>town===i&&/试制|技术提升|技术经验|科技退回/.test(text))
    const macro=civ?.towns[i]?.demo.total
    if(!research)return {td,macro,milestone,plan:undefined}
    const [points,...others]=research.checks
    const checks=others.filter(check=>check.need>0)
    const gaps=checks.filter(check=>check.value<check.need)
    const pending=research.projects.filter(project=>!project.done)
    const first=gaps[0],missing=pending[0]?.missing
    const more=gaps.length>1?'，另有 '+(gaps.length-1)+' 项未达标':''
    const obstacle=research.hold||research.plant||(first?`${first.name} ${first.value}/${first.need}${more}`:missing?'试制需要'+missing:!readiness.ok?readiness.missing:'')
    return {td,macro,milestone,plan:{...research,ready:research.ready&&readiness.ok,points,checks,obstacle,completed:research.projects.length-pending.length}}
  })??[]
})
const dynamicSettlements=computed(()=>props.world.society.civic?.settlements??[])
const totalTownCount=computed(()=>(abyss.value?.towns.length??0)+dynamicSettlements.value.length)
const stageMeta=computed(()=>abyssStages.find(s=>s.id===abyss.value?.stage)??abyssStages[0])
const outcome=computed(()=>abyss.value?outcomeMeta[abyss.value.outcome]:outcomeMeta.evolving)
const visibleSites=computed(()=>abyss.value?.sites.filter(s=>s.surface||s.discovered)??[])
const activeGroups=computed(()=>abyss.value?.groups.filter(g=>g.pop>0).slice().sort((a,b)=>b.pop-a.pop)??[])
const logLimit=ref(40),groupLimit=ref(16),siteLimit=ref(20)
const recentLogs=computed(()=>abyss.value?.history.slice().reverse().slice(0,logLimit.value)??[])
const groupMap=computed(()=>new Map(abyss.value?.groups.map(g=>[g.id,g])??[]))
const siteMap=computed(()=>new Map(abyss.value?.sites.map(s=>[s.id,s])??[]))
const groupLabel=(id:number)=>groupMap.value.get(id)?.name??`族群#${id}`
function canLocateLog(p?:number){
  if(p===undefined)return false
  const hidden=abyss.value?.sites.find(s=>s.p===p&&!s.surface&&!s.discovered)
  return !hidden
}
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
      <summary>桌宠动态 · {{petPathNames[abyss.pet.path]}}</summary>
      <p>
        牧场防线 {{abyss.pet.ranchDefense}} · 完整度 {{abyss.pet.ranchIntegrity}}%
        <span v-if="abyss.pet.ranchDestroyed" class="warn"> · 牧场已毁</span>
        <span v-if="abyss.pet.exiled" class="warn"> · 流亡避难中</span>
        <span v-if="abyss.pet.injuryDays>0" class="warn"> · 重伤休养({{abyss.pet.injuryDays}}天)</span>
      </p>
      <small>行动 {{abyss.pet.missions}} 次 · 救援 {{abyss.pet.rescued}} 次 · 悲伤值 {{abyss.pet.grief}} · 悼念熟人 {{abyss.pet.fallenFriends.length}} 位</small>
      <small>随身怪物材料：甲壳 {{abyss.pet.materials.chitin}} / 晶核 {{abyss.pet.materials.core}} / 孢子 {{abyss.pet.materials.spore}} / 灵质 {{abyss.pet.materials.ectoplasm}}</small>
      <div v-if="abyss.pet.tamed.length" class="list">
        <div v-for="t in abyss.pet.tamed" :key="t.id" class="sprite-row">
          <canvas v-monster="{clade:t.clade,tier:1,traits:t.trait?[t.trait]:[],tamed:true}" width="36" height="36" aria-hidden="true"/>
          <small>驯养 · {{t.name}}（{{clades[t.clade].name}} · 亲密 {{t.bond}}{{t.trait?' · '+traitNames[t.trait]:''}}）</small>
        </div>
      </div>
    </details>

    <details class="card" open>
      <summary>地上文明防线与科技 · {{totalTownCount}} 城<template v-if="dynamicSettlements.length">（含新垦 {{dynamicSettlements.length}} 处）</template></summary>
      <div v-for="({td,macro,milestone,plan},i) in townRows" :key="td.town" class="town-box">
        <div class="row">
          <button class="link" @click="emit('look',net.towns[i].p)">
            {{net.towns[i].name}}（登记 {{world.society.counts[i].people}} 人<template v-if="world.society.counts[i].city?.extra?.length"> · 外扩{{world.society.counts[i].city!.extra!.length}}区</template>）↗
          </button>
          <span class="tag" :class="{danger:td.fallen||td.underSiege,ok:td.truceWith>0}">
            {{td.fallen?'已陷落':td.underSiege?'围城中':td.truceWith>0?'有限共存':td.alert>=45?'高警戒':'正常'}}
          </span>
        </div>
        <small>
          <b>{{techEras[td.techEra].name}}</b>
          <template v-if="plan"> → {{plan.next.name}}</template>
          <template v-else-if="!techEras[td.techEra+1]"> · 已达最高时代</template>
          <template v-if="td.techPeak>td.techEra"> · 曾达{{techEras[td.techPeak].name}}</template>
        </small>
        <small v-if="td.development?.decline" class="warn">科技衰退压力已累积 {{td.development.decline}} 天</small>
        <details class="research">
          <summary>
            <template v-if="plan">
              科研点 {{plan.points.value}}/{{plan.points.need}}
              <span v-if="plan.points.value>=plan.points.need" class="tag ok">达标</span>
              · 试制 {{plan.completed}}/{{plan.projects.length}}
              <small v-if="plan.obstacle" class="warn">{{plan.hold?'暂停':'未满足'}} · {{plan.obstacle}}</small>
              <small v-else-if="plan.ready">条件齐备，等待投产</small>
            </template>
            <template v-else>科技详情</template>
          </summary>
          <small>现役装备 · {{techEras[td.techEra].arsenal}}</small>
          <small v-if="macro!==undefined">宏观人口 {{macro}} 人 · 研发按登记人口计算</small>
          <template v-if="plan">
            <div class="checks">
              <small v-for="check in plan.checks" :key="check.name" :class="{warn:check.value<check.need}">
                {{check.name}} {{check.value}}/{{check.need}}
              </small>
            </div>
            <small v-for="project in plan.projects" :key="project.name">
              <b>{{project.done?'已完成':'待试制'}}</b> · {{project.name}}
              <span v-if="!project.done&&project.missing" class="warn">（需要{{project.missing}}）</span>
            </small>
          </template>
          <small>可选加速材料 · {{Object.entries(td.materials).filter(([,v])=>v>0).map(([k,v])=>materialNames[k as keyof typeof materialNames]+v).join(' / ')||'暂无'}}</small>
          <small v-if="milestone">第 {{milestone[0]}} 天 · {{milestone[2]}}</small>
        </details>
        <small>城墙 {{td.wall}} · 瞭望塔 {{td.tower}} · 堡垒 {{td.fort}} · 避难所 {{td.shelter}} · 军备 {{td.arsenal}} · 击退 {{td.raidsRepelled}}</small>
        <small v-if="td.curfew||td.conscription||td.warTax||td.warBonds||td.refugees||td.casualties">
          战时：{{[td.curfew?'宵禁':'',td.conscription?'征召':'',td.warTax?'战税'+td.warTax:'',td.warBonds?'战债'+td.warBonds:'',td.refugees?'难民'+td.refugees:'',td.casualties?'阵亡'+td.casualties:''].filter(Boolean).join(' · ')}}
        </small>
        <small>
          职业：{{warRoleOrder.filter(r=>td.roles[r]>0).map(r=>warRoleNames[r]+td.roles[r]).join(' / ')||'和平编制'}}
        </small>
      </div>
      <div v-for="st in dynamicSettlements" :key="'st-'+(st.id??st.p)" class="town-box">
        <div class="row">
          <button class="link" @click="emit('look',st.p)">
            {{st.name??'驿路新村'}}（{{settlementTier(st)}} · {{st.people??st.homes*4}}人 · {{st.homes}}栋）↗
          </button>
          <span class="tag" :class="{danger:st.fallen||st.underSiege||st.empty>0,ok:!st.fallen&&!st.empty&&st.homes>=6}">
            {{st.fallen||st.empty>0?'荒废':st.underSiege?'围城中':st.refugee?'避难新建':'发展中'}}
          </span>
        </div>
        <small>
          科技：<b>{{techEras[st.techEra??0].name}}</b> · 城墙 {{st.wall??4}} · 击退 {{st.raidsRepelled??0}} · 建于 {{st.year}} 年
        </small>
      </div>
    </details>

    <details class="card">
      <summary>地下巢穴与地表裂隙 · 已探明 {{visibleSites.length}} / {{abyss.sites.length}}</summary>
      <small v-if="!visibleSites.length">暂未探明地下巢穴，侦察员与探险队正在排查地底异动。</small>
      <div v-for="s in visibleSites.slice(0,siteLimit)" :key="s.id" class="row item">
        <button class="link" @click="emit('look',s.p)">
          {{s.name}}（{{s.surface?'地表':'深'+s.depth+'层'}} · {{habitatNames[s.habitat]}}）↗
        </button>
        <small>{{regions[s.region].name}} · 资源 {{s.resources}}/{{s.capacity}} · 孢子 {{s.spore}}<template v-if="s.shelterPop"> · 避难 {{s.shelterPop}}人</template></small>
      </div>
      <button v-if="visibleSites.length>siteLimit" class="more" @click="siteLimit+=40">显示更多巢穴（余 {{visibleSites.length-siteLimit}} 处）</button>
    </details>

    <details class="card">
      <summary>地下怪物生态与进化 · {{activeGroups.length}} 支族群</summary>
      <div v-for="g in activeGroups.slice(0,groupLimit)" :key="g.id" class="item">
        <div class="sprite-row">
          <canvas v-monster="{clade:g.clade,tier:g.tier,traits:g.traits,pop:g.pop}" width="36" height="36" aria-hidden="true"/>
          <div class="meta">
            <div class="row">
              <b>{{g.name}}</b>
              <small>{{clades[g.clade].name}} · {{g.tier}}阶 · {{g.pop}}只<template v-if="g.dormantUntil>abyss.day"> · 休眠</template></small>
            </div>
            <small>
              栖息：{{siteMap.get(g.siteId)?.name??'深渊'}} · 智{{g.intel}}/攻{{g.aggression}}/饥{{g.hunger}} · 武器耐受 {{g.weaponAdapt}}% · 击杀 {{g.kills}}
            </small>
            <small v-if="g.traits.length" class="traits">进化：{{g.traits.map(t=>traitNames[t]).join(' · ')}}</small>
          </div>
        </div>
      </div>
      <button v-if="activeGroups.length>groupLimit" class="more" @click="groupLimit+=32">显示更多族群（余 {{activeGroups.length-groupLimit}} 支）</button>
      <div v-if="abyss.relations.length" class="relations">
        <small><b>物种交互（共 {{abyss.relations.length}} 组）：</b></small>
        <small v-for="(rel,idx) in abyss.relations.slice(0,16)" :key="idx">
          {{groupLabel(rel.a)}} ↔ {{groupLabel(rel.b)}} · {{relationNames[rel.kind]}}（强度 {{rel.intensity}}）
        </small>
      </div>
    </details>

    <details class="card" open>
      <summary>深渊演纪 · {{abyss.history.length}} 条</summary>
      <div v-for="(log,idx) in recentLogs" :key="log.day+'-'+idx" class="log">
        <small>第 {{log.day}} 天</small>
        <button v-if="canLocateLog(log.p)" class="link" @click="emit('look',log.p!)">{{log.text}} ↗</button>
        <p v-else>{{log.text}}</p>
      </div>
      <button v-if="abyss.history.length>logLimit" class="more" @click="logLimit+=80">展开更早演纪（余 {{abyss.history.length-logLimit}} 条）</button>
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
.research{background:#f4e4bc;border-radius:5px;padding:4px 6px;font-size:11px}
.research summary{margin:0;line-height:1.6}
.research small{display:block;margin-top:2px}
.checks{display:grid;grid-template-columns:repeat(auto-fit,minmax(98px,1fr));gap:0 6px;margin:4px 0;padding:3px 0;border-block:1px solid #dec394;font-variant-numeric:tabular-nums}
.town-box,.item,.log{border-top:1px dashed #e2cca2;padding:5px 0;display:grid;gap:2px}
button{border:0;font:inherit;color:inherit;cursor:pointer;background:transparent}
.link{padding:2px 0;background:transparent;color:#35596e;text-align:left;justify-content:flex-start;font-size:12px;font-weight:600;line-height:1.45}
.link:hover{text-decoration:underline;background:transparent}
.more{margin-top:4px;padding:4px 9px;background:#f1dfbc;color:#684227;border-radius:5px;font-size:11px;font-weight:600;justify-self:start}
.more:hover{background:#e8cf9b}
.sprite-row{display:flex;align-items:center;gap:6px}
.sprite-row canvas{width:32px;height:32px;flex:none;image-rendering:pixelated;background:#f4e6c7;border-radius:6px;border:1px solid #dfd0ac}
.sprite-row .meta{flex:1;min-width:0;display:grid;gap:2px}
.traits{color:#6a3875}
.relations{margin-top:6px;padding-top:4px;border-top:1px solid #e2cca2;display:grid;gap:2px}
p{margin:0;font-size:12px}
small{font-size:11px;color:#785d3c;line-height:1.45}
</style>
