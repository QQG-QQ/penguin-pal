<script setup lang="ts">
import {computed,ref,onBeforeUnmount} from 'vue'
import type {World} from '../lib/companionWorld'
import {groups,species,type Species} from '../lib/worldSpecies'
import {observations,readClimate,type Climate} from '../lib/worldEarth'
import {earthLife} from '../lib/earthLife'
import {dataLinks,worldCredits} from '../lib/worldCredits'

const props=defineProps<{world:World;near:string[]}>()
const emit=defineEmits<{look:[number?];climate:[Climate]}>()
const selected=ref<Species>(),category=ref(''),status=ref('')
const counts=computed(()=>selected.value&&observations(selected.value.latin))
const choices=computed(()=>species.filter(a=>!category.value||category.value===a.group))
async function climateFile(event:Event){
  const input=event.target as HTMLInputElement,file=input.files?.[0]
  if(!file)return
  try{
    if(file.size>1024)throw Error()
    emit('climate',readClimate(await file.text()))
    status.value='已载入马林海岸的本地气候层，仅影响本次观看。'
  }catch{status.value='无法识别气候数据，请选择转换后的 WorldClim JSON。'}
  input.value=''
}
let audio:AudioContext|undefined
onBeforeUnmount(()=>{void audio?.close()})
function listen(a:Species){
  const context=audio??=new AudioContext()
  const hz=context.sampleRate,buffer=context.createBuffer(1,Math.floor(hz*.42),hz)
  const values=buffer.getChannelData(0)
  let hiss=0
  for(let i=0;i<values.length;i++){
    const t=i/hz
    hiss=hiss*.74+(Math.random()-.5)*.26
    const wing=a.sound==='振翅'?166:a.sound==='拍翅'?7:a.sound==='水花'?23:13
    const voice=a.sound==='蛙鸣'?Math.sin(2200*t+7*Math.sin(t*42))*.18:
      a.sound==='振翅'?Math.sin(wing*t*6.28)*.09:hiss
    values[i]=voice*Math.sin(i/values.length*Math.PI)**2*(.5+.4*Math.cos(t*wing*6.28))
  }
  const source=context.createBufferSource()
  source.buffer=buffer;source.connect(context.destination);source.start()
}
</script>

<template>
  <section>
    <h2>远方考察 · {{world.surveys||0}} 次</h2>
    <button class="marin" @click="emit('look')">马林海岸　<span>地理样区 ↗</span></button>
    <button v-if="world.surveys" class="marin" @click="emit('look',world.tracks?.[world.tracks.length-1]??world.surveys-1)">最近一次考察　<span>查看足迹 ↗</span></button>
    <h2>野生动物 · {{world.wild?.length||0}} / {{species.length}}</h2>
    <p>亮色为企鹅探索时见过的物种。仅移动镜头不会增加记录。</p>
    <p v-if="near.length" class="near">镜头中　{{near.join('　')}}</p>
    <select v-model="category" aria-label="物种分类" @change="selected=undefined">
      <option value="">全部分类</option>
      <option v-for="g in groups" :key="g">{{g}}</option>
    </select>
    <div v-if="selected" class="detail">
      <b>{{selected.name}} · {{selected.english}}</b>
      <p><i>{{selected.latin}}</i></p>
      <p>{{selected.home.join('、')}} · {{selected.hours}}间活动</p>
      <p>{{selected.diet}} · {{selected.food}} · {{selected.seasons}}</p>
      <p>{{selected.temper}} · 群体上限 {{selected.social}} · 活动半径 {{selected.range}} 格</p>
      <p v-if="counts">样区记录　GBIF {{counts[0]}} · iNaturalist {{counts[1]}}</p>
      <button @click="listen(selected)">试听模拟音效 · {{selected.sound}}</button>
    </div>
    <div class="names">
      <button v-for="a in choices" :key="a.latin" :class="{seen:props.world.wild?.includes(a.name),active:selected===a}" @click="selected=a">{{a.name}}</button>
    </div>
    <details>
      <summary>地图数据与署名</summary>
      <p v-for="credit in worldCredits" :key="credit">{{credit}}</p>
      <p>样区植物观察　{{earthLife.flora.join('、')}}</p>
      <p v-for="link in dataLinks" :key="link">{{link}}</p>
      <label>导入本地气候层<input type="file" accept=".json" @change="climateFile"></label>
      <p>{{status}}</p>
    </details>
  </section>
</template>

<style scoped>
section{font-size:12px;overflow-wrap:anywhere}
h2{font-size:14px;color:#88552e;margin:14px 0 6px}
button,select{border:0;border-radius:6px;padding:6px;color:#745238;background:#f0e2bd;font:inherit;cursor:pointer}
button:hover,button.active{background:#36654c;color:white}
.marin{width:100%;margin-bottom:4px;text-align:left}
.marin span{float:right}
.names{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;margin-top:8px}
.detail,.near{padding:8px;background:#f1e8c9;border-radius:7px}
.seen{background:#d3e6bb;color:#28523e}
p{margin:5px 0}
summary{cursor:pointer;font-weight:600}
details{margin-top:12px;user-select:text}
input{max-width:100%}
</style>
