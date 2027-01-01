<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref,shallowRef,watch} from 'vue'
import {Backpack,BookOpen,Cloud,CloudFog,CloudLightning,CloudRain,Compass,Eye,Flame,Heart,House,LocateFixed,Map as MapIcon,Maximize,Minimize,Minus,Moon,Plus,Snowflake,Sun,Star,Users,X} from '@lucide/vue'
import {actions,calendar,crops,destination,fish,items,location,mature,neighbors,nextSite,projects,seasons,skies,timeLabel,wishes} from '../lib/companionWorld'
import {daylight,rains} from '../lib/worldCalendar'
import {journeyInfo} from '../lib/worldJourney'
import {flora,microclimate} from '../lib/worldBiosphere'
import {cropArt} from '../lib/worldFarmArt'
import {X as tileX,Y as tileY} from '../lib/worldScenery'
import {channelName,localBirthday,type Snapshot} from '../lib/worldLife'
import {speeds,clockModes,type ClockMode} from '../lib/worldClock'
import {flight,surveyPoint} from '../lib/worldSurvey'
import {inMarin,marin} from '../lib/worldEarth'
import {inside,environment} from '../lib/worldNature'
import CivilWorld from './CivilWorld.vue'
import WorldAbyss from './WorldAbyss.vue'
import WorldCiv from './WorldCiv.vue'
import {known,square} from '../lib/worldKnowledge'
import WorldEvents from './WorldEvents.vue'
import WorldGuide from './WorldGuide.vue'
import {painter,type Camera} from '../lib/worldPaint'
import {detailZoom,featureAt,maxZoom,panorama,placeAt,scaleFor,worldHeight,worldPoint,worldWidth,zoomAt,type MapFeature} from '../lib/worldCamera'
import {cols,fields,plots,regionOf,regions,rows,tile,xOf,yOf} from '../lib/worldMap'
import {occupiedRoom,roomView,type RoomCamera} from '../lib/worldRooms'
import {accessReason,spaces} from '../lib/worldPlaces'
import {habitats,interior,objects,type Place} from '../lib/worldInteriors'
import {civilization,zones} from '../lib/worldCivilization'
import {ledgerPartyName,summarizeLedger} from '../lib/worldLedger'
import {currentEvents,resident} from '../lib/worldSociety'
import {citySummary} from '../lib/worldTown'
import {censusByAge,personName} from '../lib/worldPopulation'
import {rules} from '../lib/worldClimate'
import {atlasHeight,atlasNorth,atlasPainter,atlasWest,atlasWidth,atlasX,atlasY,inAtlas,zoneColors} from '../lib/worldAtlas'
import {describeLivestock,livestockCapacity,mountTrait} from '../lib/worldAnimals'
import {allPetBuilds,customPlotMature,demolishedPetLandmarks,expansionRegionName} from '../lib/worldExpansion'
import {farmDuration} from '../lib/worldExchange'
import {describeScar} from '../lib/worldTerrain'
import {describeTectonicMod} from '../lib/worldTectonics'
import {companionArtwork} from '../lib/companionArtwork'

const snapshot=shallowRef<Snapshot>(),canvas=ref<HTMLCanvasElement>()
const world=computed(()=>snapshot.value?.world)
const date=computed(()=>{
  const w=world.value
  return w&&calendar(disconnected.value?{...w,weather:undefined}:w)
})
const clockLabels={foreground:'观看时',background:'后台运行',offline:'退出程序后'}
const birthday=ref(localBirthday()??''),birthdayError=ref('')
const today=computed(()=>new Date(date.value?.real??0))
const celebration=computed(()=>{
  const cur=date.value
  if(!cur)return ''
  if(cur.simulated)return cur.worldFestival
  const d=today.value,md=[d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
  return [cur.realFestival,birthday.value===md?'生日快乐':''].filter(Boolean).join(' · ')
})
function updateBirthday(e:Event){
  try{
    const value=localBirthday((e.target as HTMLInputElement).value.trim())
    if(value===undefined){birthdayError.value='请填写有效月日，如 06-18';return}
    birthday.value=value
    birthdayError.value=''
  }catch{birthdayError.value='本机暂时无法保存生日'}
}
const farm=computed(()=>{
  const w=world.value
  if(!w)return
  const baseCleared=w.beds.filter(b=>!b.untilled).length
  const extra=w.customPlots?.length??0
  const ruined=w.customPlots?.filter(b=>b.ruined).length??0
  const duration=farmDuration(w,0)
  const planted=w.beds.filter(b=>b.planted).length+(w.customPlots?.filter(b=>!b.ruined&&b.planted).length??0)
  const ready=w.beds.filter((_,i)=>mature(w,i)).length+(w.customPlots?.filter(b=>customPlotMature(w,b,duration)).length??0)
  return {baseCleared,extra,ruined,cleared:baseCleared+extra-ruined,planted,ready}
})
const petBuilds=computed(()=>world.value?allPetBuilds(world.value,projects):[])
const removedPetBuilds=computed(()=>world.value?demolishedPetLandmarks(world.value,projects):[])
const petLedger=computed(()=>{
  const entries=world.value?.society.civic?.entries
  if(!entries||!net.value)return undefined
  const summary=summarizeLedger(entries,key=>key==='pet')
  return {
    ...summary,
    rows:summary.rows.slice(0,24).map(r=>({...r,partyName:ledgerPartyName(net.value!,r.party,personName)}))
  }
})
const vCrop={mounted(canvas:HTMLCanvasElement,{value}:{value:string}){
  const ctx=canvas.getContext('2d')!
  cropArt((x,y,a,b,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,a,b)},12,18,value,1)
}}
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
const tabs=[{title:'日记',icon:BookOpen},{title:'背包',icon:Backpack},{title:'家园',icon:House},{title:'图鉴',icon:Compass},{title:'纪事',icon:Users},{title:'行程',icon:Compass},{title:'深渊',icon:Flame},{title:'文明',icon:MapIcon}]
const journey=computed(()=>world.value?journeyInfo(world.value):undefined)
const formatDistance=(metres:number)=>metres<1000?Math.round(metres)+' 米':(metres/1000).toFixed(1)+' 公里'
const tab=ref(0),follow=ref(true),zoom=ref(1.15),disconnected=ref(false)
const camera:Camera={zoom:zoom.value,follow:true,x:.5,y:.5}
const overview=ref(false),immersive=ref(false),viewed=ref(0),mini=ref<HTMLCanvasElement>(),atlas=ref<HTMLCanvasElement>()
const position=computed(()=>world.value?location(world.value).from:0)
const area=computed(()=>regionOf(position.value))
const target=computed(()=>world.value?regionOf(destination(world.value)):0)
const observation=ref<RoomCamera>()
const watching=computed(()=>world.value&&observation.value?roomView(world.value,observation.value):undefined)
const directory=computed(()=>world.value?spaces(world.value):[])
const hover=shallowRef<Place>(),hoverFeature=shallowRef<MapFeature>(),message=ref('')
function restriction(place:Place){return world.value?accessReason(world.value,place,undefined,true):''}
function inspect(place:Place,room?:number,keepView=false){
  if(!world.value)return
  if(!keepView)lookAtTile(place.p)
  const reason=restriction(place)
  hover.value=undefined
  if(reason){message.value=place.name+' · '+reason;return}
  const areas=interior(place).areas
  const selected=room??(place.kind==='民居'?occupiedRoom(world.value,place):undefined)??areas.findIndex(a=>!a.staff)
  if(selected<0||areas[selected]?.staff)return
  follow.value=false
  message.value=''
  observation.value={place:place.id,room:selected}
}
function outside(){
  observation.value=undefined
  camera.inside=undefined
  hover.value=undefined
  hoverFeature.value=undefined
  message.value=''
}
const showInterior=ref(false)
function inspectLot(i:number,p:number){
  if(!showInterior.value){
    lookAtTile(p)
    camera.y-=1.5/rows
    zoom.value=Math.max(1.65,zoom.value)
    return
  }
  const place=directory.value.find(a=>a.town===i&&a.p===p)
  if(place)inspect(place)
  else lookAtTile(p)
}
const activeRoom=computed(()=>follow.value&&world.value?roomView(world.value):watching.value)
const scene=computed(()=>{
  const view=activeRoom.value
  if(!view||!world.value)return ''
  if(watching.value&&view.place.kind==='民居')return view.name+' · 私宅旁观'
  const closed=watching.value&&accessReason(world.value,view.place)
  return view.name+(closed?' · '+closed:'')
})
watch(watching,(view,previous)=>{
  if(!view&&previous&&observation.value){
    outside()
    message.value=previous.place.name+' · '+(restriction(previous.place)||'暂不可旁观')
  }
})
const focalX=ref(0),focalY=ref(0)
const local=computed(()=>{
  const w=world.value,d=date.value,v=activeRoom.value
  if(!w||!d)return
  const x=v?xOf(v.place.p):focalX.value,y=v?yOf(v.place.p):focalY.value
  const c=environment(w.seed,x,y,camera.climate),light=daylight(d,y)
  const air=microclimate(c,d.hour,d.season,d.sky),natural=v&&habitats[v.place.kind]
  const region=inside(x,y)?regionOf(tile(x,y)):-1
  if(!region&&d.weather)air.temperature=d.weather.temperature
  const basin=w.society.civic?.basins?.[region]
  const grid=v&&w.society.civic?.regions[v.place.town]?.upkeep
  const power=grid?.power!==false
  const temperature=natural?Math.round(natural.temperature+v!.map.areas[v!.room].z*.7):
    v?Math.round((air.temperature+(power?42:20))/(power?3:2)):air.temperature
  const humidity=natural?.humidity??(v?Math.round((air.humidity+50)/2):air.humidity)
  const coastal=/海|珊瑚|岛屿/.test(c.habitat)||region>=10
  const machinery=v&&/厂|工坊|机房/.test(v.place.kind)&&power&&w.society.civic?.regions[v.place.town]?.order!==-1
  const sound=v?natural?.sound??(machinery?'机器声':'室内风声'):
    coastal?'海浪':c.kind==='water'||rains(d.sky)?'水流':
    c.cover<.18||temperature<3?'风声':light.night?'虫鸣':'鸟鸣'
  return {c,basin,sound,temperature,humidity}
})
const ambience=computed(()=>snapshot.value?.frozen?undefined:local.value?.sound)
const soundOn=ref(false)
let sound:AudioContext|undefined
function stopSound(){
  if(sound)void sound.close()
  sound=undefined
  soundOn.value=false
}
function toggleSound(){
  if(sound||!ambience.value){stopSound();return}
  const audio=sound=new AudioContext(),buffer=audio.createBuffer(1,audio.sampleRate*4,audio.sampleRate)
  const samples=buffer.getChannelData(0),tone=ambience.value
  const rate=tone==='滴水'||tone==='气泡'?3:tone==='海浪'?.25:tone==='机器声'?12:1
  for(let i=0;i<samples.length;i++){
    const t=i/audio.sampleRate,pulse=Math.sin(t*rate*Math.PI)**2
    const chirp=t%2.0,wing=chirp%.19
    if(tone==='鸟鸣'&&chirp<.57)samples[i]=.08*Math.sin(wing*(13700+9200*wing))*Math.sin(wing/.19*Math.PI)**2
    else if(tone==='虫鸣')samples[i]=.02*Math.sin(t*26800)*Math.sin(t*87)**2*pulse
    else samples[i]=(Math.random()-.5)*(.04+.14*pulse)
  }
  const source=audio.createBufferSource(),filter=audio.createBiquadFilter()
  filter.type='bandpass'
  filter.frequency.value=({海浪:320,气泡:930,风声:210,冰裂:1650,滴水:1250,水流:700,瀑布:485,树叶沙沙:1970,鸟鸣:2400,虫鸣:4200,机器声:105,室内风声:140} as Record<string,number>)[tone]??260
  source.buffer=buffer;source.loop=true
  source.connect(filter);filter.connect(audio.destination)
  source.start();soundOn.value=true
}
watch(overview,stopSound)
watch(ambience,()=>{if(sound){stopSound();if(ambience.value)toggleSound()}})
function footstep(){
  const audio=sound,c=local.value?.c
  if(!audio||!c||!world.value||!follow.value||activeRoom.value||snapshot.value?.still||snapshot.value?.frozen||disconnected.value||
    !location(world.value).walking||flightView.value||world.value.job.ride)return
  const buffer=audio.createBuffer(1,Math.floor(audio.sampleRate*.09),audio.sampleRate)
  const samples=buffer.getChannelData(0),node=audio.createBufferSource(),filter=audio.createBiquadFilter()
  filter.frequency.value=c.kind==='grass'?1700:c.kind==='ford'?950:460
  for(let i=0;i<samples.length;i++)samples[i]=(Math.random()-.5)*.25*(1-i/samples.length)**3
  node.buffer=buffer;node.connect(filter);filter.connect(audio.destination);node.start()
}
const terrainName=ref(''),near=shallowRef<string[]>([])
const flightView=computed(()=>follow.value&&world.value&&flight(world.value))
const placeName=computed(()=>terrainName.value||regions[follow.value&&!flightView.value?area.value:viewed.value].name)
const coast={x:marin.x+marin.width/2,y:marin.y+marin.height/2}
function survey(n?:number){
  const p=n===undefined?coast:surveyPoint(n)
  outside()
  zoom.value=Math.max(1,zoom.value)
  follow.value=false;overview.value=false
  camera.x=(p.x+.5)/cols;camera.y=(p.y+.5)/rows
  describe()
}
function describe(){
  const x=Math.floor(camera.x*cols),y=Math.floor(camera.y*rows),w=world.value
  if(x!==focalX.value||y!==focalY.value){
    focalX.value=x;focalY.value=y
    footstep()
  }
  terrainName.value=''
  if(inside(x,y))viewed.value=regionOf(tile(x,y))
  else if(w){
    const place=environment(w.seed,x,y,camera.climate)
    terrainName.value=(inMarin(x,y)?'马林海岸':inAtlas(x,y)?'远方':'远方外海')+' · '+place.habitat+(inAtlas(x,y)?'':' · 超出地图范围')
  }
}
function lookAtAtlas(e:MouseEvent){
  const el=atlas.value
  if(!el)return
  const box=el.getBoundingClientRect()
  const x=atlasWest+(e.clientX-box.left)/box.width*atlasWidth
  const y=atlasNorth+(e.clientY-box.top)/box.height*atlasHeight
  outside()
  zoom.value=Math.max(1,zoom.value)
  follow.value=false;overview.value=false
  camera.x=x/cols;camera.y=y/rows
  describe()
}
const explored=computed(()=>world.value?.lands.filter(l=>l.visits).length??0)
const density=ref(false),personal=ref(true)
const net=computed(()=>world.value&&civilization(world.value.seed))
const people=computed(()=>world.value?neighbors.map((_,id)=>resident(world.value!,id)).filter(r=>r.alive):[])
const acquaintances=computed(()=>people.value.filter(a=>(world.value?.friends[a.id]??0)>0)
  .sort((a,b)=>(world.value!.friends[b.id]??0)-(world.value!.friends[a.id]??0)))
function watchNeighbor(a:ReturnType<typeof resident>){
  const place=a.inside===undefined?undefined:directory.value.find(p=>p.p===a.inside)
  if(!place||!world.value||habitats[place.kind])return lookAtTile(a.p)
  inspect(place,occupiedRoom(world.value,place,a.key))
}
const towns=computed(()=>{
  const s=world.value?.society,map=net.value
  if(!s||!map)return []
  const ages=censusByAge(s)
  return map.towns.map((town,i)=>({...town,...ages[i],...s.counts[i],detail:citySummary(map.layout.districts[i],s.counts[i])}))
})
const memorials=computed(()=>world.value?.society.registry?.memorials.filter(m=>m[6]>0).slice().reverse()??[])
function lookAtTile(p:number){
  if(p===-1){survey(0);return}
  outside()
  zoom.value=Math.max(detailZoom,zoom.value)
  follow.value=false;overview.value=false
  camera.x=(xOf(p)+.5)/cols;camera.y=(yOf(p)+.5)/rows
  describe()
}
let customFarmCursor=0
function watchFarm(west:boolean){
  const beds=world.value!.beds
  const next=beds.findIndex((b,i)=>i>=plots.length&&b.untilled)
  lookAtTile(west?fields[next<0?beds.length-9:next+1]:plots[5])
  zoom.value=west?1.1:2
}
function watchCustomFarm(){
  const list=world.value?.customPlots
  if(!list?.length)return
  const item=list[customFarmCursor%list.length]
  customFarmCursor++
  lookAtTile(item.p)
  zoom.value=Math.max(1.8,zoom.value)
}
function locateBuild(p:number){
  lookAtTile(p)
  zoom.value=Math.max(1.8,zoom.value)
}
const weather=computed(()=>date.value?.sky??7)
const weatherSource=computed(()=>{
  const obs=date.value?.weather
  if(!obs)return ''
  if(date.value?.simulated)return '世界自然气候 · 随季节与昼夜变化'
  const cached=snapshot.value?.weatherStatus?'上次观测':'更新'
  return obs.city+' · IP 估算 · '+timeLabel(obs.at)+' '+cached
})
const weatherStatus=computed(()=>disconnected.value?'桌宠连接中断，天气已暂停':snapshot.value?.weatherStatus)
function lookAt(i:number){
  outside()
  zoom.value=Math.max(detailZoom,zoom.value)
  follow.value=false;overview.value=false;viewed.value=i;terrainName.value=''
  camera.x=(regions[i].x+.5)/cols;camera.y=(regions[i].y+.5)/rows
}
function toggleFollow(){
  outside()
  zoom.value=Math.max(1,zoom.value)
  if(follow.value)viewed.value=area.value
  follow.value=!follow.value
}
async function expand(){
  immersive.value=!immersive.value
  try{
    if(immersive.value)await document.documentElement.requestFullscreen()
    else if(document.fullscreenElement)await document.exitFullscreen()
  }catch{/* Keep the map visible across the full window when system fullscreen is unavailable. */}
}
function resized(){immersive.value=!!document.fullscreenElement}
function escape(e:KeyboardEvent){
  if(e.key!=='Escape')return
  if(overview.value)overview.value=false
  else if(observation.value)outside()
  else if(immersive.value&&!document.fullscreenElement)immersive.value=false
}
let drag:{x:number;y:number;id:number;moving:boolean}|undefined
function point(e:MouseEvent){
  const box=canvas.value!.getBoundingClientRect()
  return {x:e.clientX-box.left,y:e.clientY-box.top}
}
function pick(e:PointerEvent){
  if(!canvas.value||!world.value||activeRoom.value)return
  return placeAt(world.value,worldPoint(canvas.value,camera,point(e)))
}
function move(e:PointerEvent){
  if(!drag){
    hover.value=pick(e)
    hoverFeature.value=!hover.value&&canvas.value&&world.value&&!activeRoom.value&&zoom.value>=detailZoom
      ?featureAt(world.value,worldPoint(canvas.value,camera,point(e))):undefined
    return
  }
  if(!canvas.value||drag.id!==e.pointerId)return
  if(!drag.moving&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return
  drag.moving=true
  if(!zoom.value)return
  follow.value=false
  const size=scaleFor(canvas.value,zoom.value)
  camera.x-=(e.clientX-drag.x)/size/worldWidth
  camera.y-=(e.clientY-drag.y)/size/worldHeight
  drag.x=e.clientX;drag.y=e.clientY
}
function fit(){
  outside()
  follow.value=false
  Object.assign(camera,panorama)
  zoom.value=0
}
function scale(factor:number,e?:WheelEvent){
  if(!canvas.value||watching.value||overview.value)return
  const next=zoomAt(canvas.value,{...camera,zoom:zoom.value},factor,e&&!activeRoom.value?point(e):undefined)
  if(!next.zoom){fit();return}
  if(e&&!activeRoom.value||next.zoom<detailZoom)follow.value=false
  outside()
  Object.assign(camera,next)
  zoom.value=next.zoom
}
function start(e:PointerEvent){
  if(e.button||!e.isPrimary||activeRoom.value)return
  hover.value=undefined;hoverFeature.value=undefined;message.value=''
  canvas.value?.setPointerCapture(e.pointerId)
  drag={x:e.clientX,y:e.clientY,id:e.pointerId,moving:false}
}
function finish(e:PointerEvent){
  if(!drag||e.pointerId!==drag.id)return
  const click=!drag.moving&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5
  drag=undefined
  if(!click)return
  const place=pick(e)
  if(place)inspect(place,undefined,true)
  else if(world.value&&canvas.value&&zoom.value>=detailZoom){
    const w=world.value,p=worldPoint(canvas.value,camera,point(e))
    const i=fields.findIndex(q=>Math.abs(tileX(q)-p.x)<12&&Math.abs(tileY(q)-p.y)<12)
    const b=w.beds[i]
    const pb=petBuilds.value.find(item=>Math.abs(tileX(item.p)-p.x)<18&&Math.abs(tileY(item.p)-p.y)<18)
    const cp=w.customPlots?.find(item=>Math.abs(tileX(item.p)-p.x)<12&&Math.abs(tileY(item.p)-p.y)<12)
    const feat=featureAt(w,p)
    if(pb)message.value=pb.name+'（'+pb.level+'级 · '+pb.region+'）· '+(pb.hp===0?'已毁废墟':pb.hp<100?'受损 '+pb.hp+'%':'完好')
    else if(cp)message.value='自由农田（'+expansionRegionName(cp.p)+'）· '+(cp.ruined?'已毁坏，待翻整':!cp.planted?'已开垦，待播种':
      crops[cp.kind]+' · '+(customPlotMature(w,cp,farmDuration(w,0))?'已成熟':cp.watered<2?'待浇水':'生长中'))
    else if(b)message.value='田地 '+(i+1)+' · '+(b.untilled?'尚未开垦':!b.planted?'已开垦，待播种':
      crops[b.kind]+' · '+(mature(w,i)?'已成熟':b.watered<2?'待浇水':'生长中'))
    else if(feat)message.value=feat.label+(feat.detail?' · '+feat.detail:'')
    else if(w.tectonics?.mods.length){
      const hitGeo=w.tectonics.mods.find(m=>Math.abs(tileX(m[0])-p.x)<14&&Math.abs(tileY(m[0])-p.y)<14)
      if(hitGeo)message.value=describeTectonicMod(hitGeo,w.society.day)
      else if(w.scars?.length){
        const hit=w.scars.find(s=>Math.abs(tileX(s[0])-p.x)<14&&Math.abs(tileY(s[0])-p.y)<14)
        if(hit)message.value=describeScar(hit,w.time)
      }
    }
    else if(w.scars?.length){
      const hit=w.scars.find(s=>Math.abs(tileX(s[0])-p.x)<14&&Math.abs(tileY(s[0])-p.y)<14)
      if(hit)message.value=describeScar(hit,w.time)
    }
  }
}
const listener=new BroadcastChannel(channelName)
function setTime(field:ClockMode|'paused',value:number|boolean){
  if(!world.value||!snapshot.value?.canSuggest||disconnected.value)return
  listener.postMessage({seed:world.value.seed,kind:'clock',field,value})
}
function reportVisibility(){
  listener.postMessage(document.hidden?'hidden':'watch')
}
let frame=0,last=0,received=performance.now(),lastRequest=0
listener.onmessage=e=>{
  if(!e.data||typeof e.data.name!=='string')return
  snapshot.value=e.data
  received=performance.now()
  disconnected.value=false
}
onMounted(()=>{
  document.title='小世界 · PenguinPal'
  const drawMap=atlasPainter(),paint=painter(canvas.value!,drawMap)
  document.addEventListener('fullscreenchange',resized)
  window.addEventListener('keydown',escape)
  let mapAt=-Infinity
  function update(t:number){
    const far=zoom.value<detailZoom&&!watching.value&&!drag&&camera.zoom===zoom.value&&!camera.inside
    if(t-last>=(snapshot.value?.still||far?200:40)){
      disconnected.value=t-received>10000
      const interval=!snapshot.value?500:disconnected.value?3000:8000
      if(!document.hidden&&t-lastRequest>interval){reportVisibility();lastRequest=t}
      last=t
      camera.follow=follow.value;camera.zoom=zoom.value;camera.inside=watching.value?observation.value:undefined
      const w=world.value
      if(w&&!overview.value)paint(w,camera,!!snapshot.value?.still,disconnected.value||snapshot.value?.frozen,!snapshot.value?.canSuggest)
      if(w&&t-mapAt>250){
        if(!overview.value){
          describe()
          const seen=scene.value?[]:camera.sightings??[]
          near.value=[...new Set(seen.map(g=>g.a.name+' · '+g.action))].slice(0,6)
        }
        const focus=!follow.value&&zoom.value?{x:camera.x*cols,y:camera.y*rows}:undefined
        if(mini.value)drawMap(mini.value,w,false,personal.value,focus)
        if(atlas.value)drawMap(atlas.value,w,density.value,personal.value,focus)
        mapAt=t
      }
    }
    frame=requestAnimationFrame(update)
  }
  document.addEventListener('visibilitychange',reportVisibility)
  reportVisibility()
  frame=requestAnimationFrame(update)
})
onBeforeUnmount(()=>{
  stopSound()
  document.removeEventListener('visibilitychange',reportVisibility)
  listener.postMessage('hidden')
  cancelAnimationFrame(frame);listener.close()
  document.removeEventListener('fullscreenchange',resized)
  window.removeEventListener('keydown',escape)
})
</script>

<template>
  <main>
    <section class="map" aria-label="小世界地图">
      <canvas ref="canvas" :class="{target:!!(hover||hoverFeature)}" @wheel.prevent="scale($event.deltaY>0?1/1.28:1.28,$event)"
        @pointerdown="start" @pointermove="move" @pointerup="finish" @pointerleave="hover=undefined;hoverFeature=undefined"
        @pointercancel="drag=undefined" @lostpointercapture="drag=undefined" aria-label="拖动平移，滚轮缩放，点击建筑旁观内部"></canvas>
      <template v-if="world&&date">
        <header class="plaque">
          <div class="season">{{seasons[date.season]}}</div>
          <div><b>{{date.year}}年{{date.month}}月{{date.date}}日</b>
            <span>{{celebration||(!zoom?'风屿大陆与西岸':placeName)}}　{{timeLabel(world.time)}}</span></div>
          <div class="weather" :title="[date.simulated?'':'wttr.in',weatherSource,date.simulated?'':weatherStatus].filter(Boolean).join(' · ')">
            <component v-if="date.weather" :is="[date.night?Moon:Sun,CloudRain,Cloud,Snowflake,CloudFog,CloudLightning,Cloud][weather]" :size="20"/>
            {{skies[weather]}} {{date.weather?date.weather.temperature+'°C':''}}
          </div>
        </header>
        <div class="live"><Eye :size="15"/> {{disconnected?'连接中断':snapshot?.frozen?'已暂停':'旁观中'}}
          <button :aria-label="immersive?'退出全屏':'全屏观看'" @click="expand"><component :is="immersive?Minimize:Maximize" :size="16"/></button>
        </div>
        <div v-if="scene||message||hover||hoverFeature||!follow&&zoom||flightView" class="scene" role="status">
          {{scene||message||(hover?hover.name+' · '+(restriction(hover)||'点击旁观内部'):hoverFeature?hoverFeature.label+(hoverFeature.detail?' · '+hoverFeature.detail:''):(flightView?'热气球考察 · ':'自由镜头 · ')+placeName)}}
        </div>
        <button class="mini plaque" :class="{compact:!zoom}" aria-label="世界地图" @click="overview=true">
          <canvas ref="mini" width="400" height="272"></canvas>
          <span><MapIcon :size="15"/> 世界地图 · {{explored}}/{{regions.length}}</span>
        </button>
        <div class="controls plaque">
          <button v-if="ambience" :aria-pressed="soundOn" @click="toggleSound">{{soundOn?'静音':'听'+ambience}}</button>
          <template v-if="watching">
            <button @click="outside">回到室外</button>
            <select :value="watching.room" aria-label="旁观房间" @change="inspect(watching.place,Number(($event.target as HTMLSelectElement).value),true)">
              <option v-for="(a,i) in watching.map.areas" :key="i" :value="i"
                :disabled="a.staff||!!habitats[watching.place.kind]&&i>0&&!((watching.state?.seen??0)&(1<<i))">
                {{a.floor}} · {{a.name}}
              </option>
            </select>
          </template>
          <template v-else>
          <button aria-label="缩小" :disabled="!zoom" @click="scale(1/1.4)"><Minus :size="17"/></button>
          <span>{{zoom?Math.round(zoom*100)+'%':'全景'}}</span>
          <button aria-label="放大" :disabled="zoom>=maxZoom" @click="scale(1.4)"><Plus :size="17"/></button>
          <button title="缩放至完整大陆和马林海岸" aria-label="全大陆" :class="{selected:!zoom}" @click="fit">全大陆</button>
          </template>
          <button :class="{selected:follow}" :aria-pressed="follow" @click="toggleFollow"><LocateFixed :size="16"/> 跟随</button>
        </div>
        <section v-if="overview" class="atlas" aria-label="大陆总览">
          <div class="atlas-title"><Compass :size="20"/> 风屿大陆与西岸　{{explored}} / {{regions.length}}
            <button class="switch" :aria-pressed="personal" @click="personal=!personal">{{personal?'企鹅地图':'旁观全图'}}</button>
            <button class="switch" :aria-pressed="density" @click="density=!density">{{density?'自然地形':'人口分布'}}</button>
            <button aria-label="关闭地图" @click="overview=false"><X :size="20"/></button>
          </div>
          <div class="chart">
            <canvas ref="atlas" width="1600" height="1088" @click="lookAtAtlas"></canvas>
            <button v-if="!personal||world.society.civic?.knowledge.cells.includes(square(coast.x,coast.y))" class="marin-pin" :style="{left:atlasX(coast.x),top:atlasY(coast.y)}" @click="survey()">马林海岸</button>
            <template v-if="density">
              <button v-for="(town,i) in net?.towns" v-show="!personal||known(world,town.p)" :key="town.p" class="town"
                :style="{left:atlasX(xOf(town.p)),top:atlasY(yOf(town.p))}"
                :title="town.name+' · '+world.society.counts[i].people+' 人'"
                @click="lookAtTile(town.p)">{{i+1}}</button>
              <button v-for="(st,si) in world.society.civic?.settlements??[]" v-show="!personal||known(world,st.p)" :key="'st-'+st.p" class="town"
                :style="{left:atlasX(xOf(st.p)),top:atlasY(yOf(st.p))}"
                :title="(st.name??'驿路新村')+' · '+(st.people??st.homes*4)+' 人 · '+st.homes+' 栋'"
                @click="lookAtTile(st.p)">{{(net?.towns.length??0)+si+1}}</button>
            </template>
            <template v-else>
            <button v-for="(region,i) in regions" v-show="!personal||known(world,region.center)" :key="i" :class="{known:world.lands[i].visits,here:i===area}"
              :style="{left:atlasX(region.x),top:atlasY(region.y)}" :title="region.special+' · 仅移动镜头'"
              @click="lookAt(i)">{{region.name}}</button>
            </template>
          </div>
          <template v-if="density">
            <p class="legend"><span v-for="(name,i) in zones" :key="name"><i :style="{background:zoneColors[i]}"></i>{{name}}</span></p>
            <div class="towns">
              <button v-for="(town,i) in net?.towns" v-show="!personal||known(world,town.p)" :key="town.p" @click="lookAtTile(town.p)">
                {{i+1}}　{{town.name}}　{{world.society.counts[i].people}} 人
              </button>
              <button v-for="(st,si) in world.society.civic?.settlements??[]" v-show="!personal||known(world,st.p)" :key="'stl-'+st.p" @click="lookAtTile(st.p)">
                {{(net?.towns.length??0)+si+1}}　{{st.name??'驿路新村'}}　{{st.people??st.homes*4}} 人
              </button>
            </div>
          </template>
          <p v-else-if="personal">暗色区域还没有探索。切换旁观全图不会改变企鹅的见闻。</p>
          <p v-else>西侧虚线内为马林海岸，四周已绘出周边外海与岛屿。点击任意海域或地名可移镜查看；金点为聚落，蓝点为港口，红点是企鹅。</p>
        </section>
      </template>
      <p v-else class="waiting">{{snapshot?.notice||(disconnected?'等待桌宠主窗口连接…':'正在打开小世界…')}}</p>
    </section>
    <aside v-if="world&&snapshot&&date&&!immersive">
      <div class="profile">
        <img :src="companionArtwork('happy').src" alt=""/>
        <div><h1>{{snapshot.name}}的小世界</h1>
        <div class="meters"><Heart :size="14" fill="currentColor"/> 心情 {{Math.round(snapshot.mood)}} <i/> 体力 {{world.energy}}</div></div>
      </div>
      <p v-if="snapshot.notice" class="notice">{{snapshot.notice}}</p>
      <div v-if="weatherStatus" class="source" role="status">
        <span>{{weatherStatus}}</span>
      </div>
      <details v-if="world.clock" class="clock">
        <summary>时间流速　<b>{{world.clock.paused?'已暂停':world.clock.rate+'×'}}</b>
          <small>现实 {{timeLabel(date.real)}}</small></summary>
        <div class="clock-panel">
          <div>世界 {{date.month}}月{{date.date}}日 {{timeLabel(world.time)}}
            <button v-if="snapshot.canSuggest&&!disconnected" @click="setTime('paused',!world.clock.paused)">{{world.clock.paused?'继续':'暂停'}}</button>
          </div>
          <small>现实 {{today.getMonth()+1}}月{{today.getDate()}}日 {{timeLabel(date.real)}}<template v-if="weatherSource"> · {{weatherSource}}</template></small>
          <label v-for="key in clockModes" :key="key">{{clockLabels[key]}}
            <select :aria-label="clockLabels[key]+'倍率'" :disabled="!snapshot.canSuggest||disconnected"
              :value="world.clock[key]" @change="setTime(key,Number(($event.target as HTMLSelectElement).value))">
              <option v-for="rate in speeds" :key="rate" :value="rate">{{rate}}× · {{rate===1?'24 小时':1440/rate+' 分钟'}}一天</option>
            </select>
          </label>
          <small>{{snapshot.canSuggest?'切换倍率保留进度，1× 从当前时间继续。':'仅主设备可调整时间。'}}</small>
          <label>生日（仅本机）<input aria-label="生日月日" placeholder="月-日" maxlength="5" :value="birthday" @change="updateBirthday"/></label>
          <small role="alert" v-if="birthdayError">{{birthdayError}}</small>
        </div>
      </details>
      <section class="activity">
        <b v-if="journey?.away">{{journey.mode}} · {{journey.destination}}</b>
        <b v-else>{{follow&&activeRoom?activeRoom.name:flightView?'热气球考察':location(world).walking&&area!==target?'前往'+regions[target].name:actions[world.job.act]}}</b>
        <div class="progress"><i :style="{width:100*(world.time-world.job.start)/(world.job.end-world.job.start)+'%'}"/></div>
        <p>{{world.job.thought}}</p>
        <span><Star :size="14" fill="currentColor"/>今日心愿　{{wishes[world.wish]}}</span>
        <small v-if="world.aiOrder||world.aiPlan" class="plan">
          <template v-if="world.aiPlan?.goal"><b>记挂目标</b> · {{world.aiPlan.goal}}<br/></template>
          <b>{{world.aiOrder?'下一步打算':'AI 思路'}}</b> · {{world.aiOrder?.thought||world.aiPlan?.thought||''}}
          <template v-if="world.aiOrder">（{{world.aiOrder.act==='tame'?'寻访驯兽':world.aiOrder.act==='livestock'?'添养家畜':world.aiOrder.act==='event'?'回应见闻':actions[world.aiOrder.act]}}<template v-if="world.aiOrder.region!==undefined"> · {{regions[world.aiOrder.region]?.name}}</template><template v-else-if="world.aiOrder.exploreUnknown"> · 探索未知方向</template><template v-else-if="world.aiOrder.balloon"> · 热气球远航</template>）</template>
        </small>
      </section>
      <nav><button v-for="(t,i) in tabs" :key="t.title" :aria-pressed="tab===i" :class="{selected:tab===i}" @click="tab=i"><component :is="t.icon" :size="16"/>{{t.title}}</button></nav>
      <article :key="tab">
        <template v-if="tab===0">
          <div class="intent">
            <p v-if="journey?.away">预计抵达 {{journey.eta}} <button @click="tab=5">查看行程</button></p>
            <p v-else>预计 {{timeLabel(world.job.end)}} 结束{{world.energy<18?' · 需要恢复体力':goal?' · 筹备'+goal.title:''}}</p>
            <small>所有行动、路线、建设与应对均由 AI 自主决策执行，无需人工确认。</small>
          </div>
          <div v-for="(entry,i) in world.journal" :key="entry.at+'-'+i" class="entry">
            <small>{{entry.oldDay?'旧历程 · 第 '+entry.oldDay+' 天':new Date(entry.at).toLocaleDateString('zh-CN')+' · '+timeLabel(entry.at)}} <Star v-if="entry.important" :size="12" fill="currentColor"/></small>
            <p>{{entry.text}}</p>
          </div>
        </template>
        <template v-else-if="tab===1">
          <h2>随身物资</h2>
          <div class="bag"><div v-for="(name,key) in items" :key="key">{{name}} <b>{{world.bag[key]}}</b></div></div>
          <details v-if="petLedger" class="district" open>
            <summary>收入与支出 · 结余 {{world.bag.coin}} 贝币</summary>
            <div class="ledger-sum">
              <span class="in">近期收入 <b>+{{petLedger.income}}</b></span>
              <span class="out">近期支出 <b>-{{petLedger.expense}}</b></span>
              <span>净收支 <b>{{petLedger.net>=0?'+':''}}{{petLedger.net}}</b></span>
            </div>
            <div v-if="petLedger.items.length" class="ledger-cats">
              <div v-for="c in petLedger.items" :key="c.item" class="ledger-cat">
                <span>{{c.item}}</span>
                <span>
                  <b v-if="c.income" class="in">+{{c.income}}</b>
                  <b v-if="c.expense" class="out">-{{c.expense}}</b>
                </span>
              </div>
            </div>
            <div v-if="petLedger.rows.length" class="ledger-rows">
              <small v-for="(row,idx) in petLedger.rows.slice(0,12)" :key="idx" class="ledger-row">
                <span>第 {{row.day}} 天 · {{row.item}}（{{row.partyName}}）</span>
                <b :class="row.dir">{{row.dir==='in'?'+':'-'}}{{row.amount}}</b>
              </small>
            </div>
            <small v-else>近期暂无贝币收支记录。</small>
          </details>
          <h2>收藏 · {{world.collection.length}}</h2>
          <p>{{world.collection.join('、')||'还在寻找第一件藏品。'}}</p>
          <h2>探索足迹</h2>
          <p>矿洞 {{world.depth}} 层 · 工具 {{world.tool}} 级 · 收获 {{world.harvest}} 次</p>
        </template>
        <template v-else-if="tab===2">
          <template v-if="goal">
            <h2>正在筹备 · {{goal.title}}</h2>
            <div class="bag"><div v-for="s in goal.supplies" :key="s.item">{{s.item}} <b>{{Math.min(s.have,s.need)}} / {{s.need}}</b></div></div>
          </template>
          <h2>动物伙伴 · {{world.animals?.tamed.length??0}} 只 · 每日需果蔬 {{Math.ceil((world.animals?.livestock.length??0)/6)}} · 累计出栏 {{world.animals?.harvested??0}} · 鲜肉 {{world.animals?.meat??0}}</h2>
          <template v-if="world.animals?.tamed.length">
            <div v-for="t in world.animals.tamed" :key="t.id" class="entry">
              {{t.nick}} · {{t.name}}（{{t.role==='mount'?'坐骑'+(mountTrait(t.kind)?' · '+mountTrait(t.kind):''):'伙伴'}} · 亲密 {{t.bond}}{{t.role==='mount'&&world.animals.mount===t.id?' · 骑乘中':''}}）
            </div>
          </template>
          <p v-else class="hint">外出带些果蔬或鲜鱼，有机会结识坐骑与宠物。</p>
          <details class="district" :open="!!world.animals?.livestock.length">
            <summary>牧场家畜 · {{world.animals?.livestock.length??0}} / {{livestockCapacity(world)}} 只</summary>
            <template v-if="world.animals?.livestock.length">
              <small v-for="a in world.animals.livestock" :key="a.id">{{describeLivestock(a,world.time)}}</small>
            </template>
            <small v-else>建成鸡舍或牛棚后自动入栏，每日需投喂果蔬。</small>
            <small v-if="world.animals?.huntedCount">生态限猎补给 {{world.animals.huntedCount}} 次</small>
          </details>
          <h2>家园与农田</h2>
          <p>农田已垦 {{farm?.cleared}} 块（基础 {{farm?.baseCleared}}<template v-if="farm?.extra"> + 自由开垦 {{farm.extra}}</template>，已种 {{farm?.planted}}，成熟 {{farm?.ready}}<template v-if="farm?.ruined">，受损 {{farm.ruined}}</template> · 无上限）</p>
          <div class="facilities">
            <button @click="watchFarm(false)">查看菜园</button>
            <button v-if="world.beds.length>plots.length" @click="watchFarm(true)">查看西侧农田</button>
            <button v-if="world.customPlots?.length" @click="watchCustomFarm">定位自由农田（{{world.customPlots.length}}）</button>
          </div>
          <h2>桌宠建筑 · {{petBuilds.length}} 处（点击定位 · 无上限）</h2>
          <div v-if="petBuilds.length" class="facilities">
            <button v-for="b in petBuilds" :key="b.uid" :class="{damaged:b.hp<100}"
              :title="b.region+' · '+b.level+'级 · '+(b.hp===0?'已毁废墟':b.hp<100?'受损 '+b.hp+'%':'完好')+' · 点击定位'"
              @click="locateBuild(b.p)">
              {{b.name}}<template v-if="b.level>1"> · {{b.level}}级</template><template v-if="b.hp===0"> · 废墟</template><template v-else-if="b.hp<100"> · {{b.hp}}%</template>
            </button>
          </div>
          <p v-else class="hint">当前为小帐篷，建成后可点击任意建筑直达位置。</p>
          <details v-if="removedPetBuilds.length" class="sub">
            <summary>已拆除旧址（{{removedPetBuilds.length}} 处）</summary>
            <div class="facilities">
              <button v-for="b in removedPetBuilds" :key="b.uid" class="damaged" :title="b.region+' · 已拆除空地'" @click="locateBuild(b.p)">
                {{b.name}}（已拆除）
              </button>
            </div>
          </details>
          <p v-if="world.decor.length">布置：{{world.decor.join('、')}}</p>
          <p v-if="watching">{{watching.name}} · 到访 {{watching.state?.visits??0}} 次 · 物资 {{watching.state?.stock??0}}</p>
          <h2>聚落与工程 · {{world.society.counts.reduce((n,c)=>n+c.people,0)}} 人</h2>
          <div class="facilities lot-view" role="group" aria-label="选择建筑观察方式">
            <button :aria-pressed="!showInterior" @click="showInterior=false">看外观</button>
            <button :aria-pressed="showInterior" @click="showInterior=true">看内部</button>
          </div>
          <details v-for="(town,i) in towns" :key="town.p" class="district" :open="town.detail.workProgress>=0">
            <summary>{{town.name}} · {{town.people}}人<span v-if="town.detail.work" class="tag">{{town.detail.work}}</span></summary>
            <div class="work-box">
              <p><b>工程：</b>{{town.detail.work||'暂无在建'}}<small v-if="town.detail.work"> · {{town.detail.workNote}}</small></p>
              <div v-if="town.detail.workProgress>=0" class="progress"><i :style="{width:town.detail.workProgress+'%'}"/></div>
            </div>
            <button class="place" @click="lookAtTile(town.detail.square)">查看街区 ↗<small>{{town.event}} · 库存 {{town.stores}}<template v-if="town.sick"> · 患病 {{town.sick}}</template></small></button>
            <details class="sub">
              <summary>查看建筑（{{town.detail.buildings.length}} 处）</summary>
              <div class="facilities">
                <button v-for="b in town.detail.buildings" :key="b.p+'-'+(b.primary?'p':'a')"
                  :class="{damaged:b.removed||b.hp<100}"
                  :title="b.removed?'已拆除空地':b.hp===0?'已毁废墟':b.hp<100?'受损 '+b.hp+'%':'完好'"
                  @click="inspectLot(i,b.p)">
                  {{b.kind}}{{b.level>1?' · '+b.level+'级':''}}<template v-if="b.removed"> · 已拆</template><template v-else-if="b.hp===0"> · 废墟</template><template v-else-if="b.hp<100"> · {{b.hp}}%</template>
                </button>
              </div>
            </details>
          </details>
          <details class="district" :open="acquaintances.length>0&&acquaintances.length<=6">
            <summary>熟识邻居 · {{acquaintances.length}} 人</summary>
            <template v-if="acquaintances.length">
              <button v-for="a in acquaintances" :key="a.key" class="person" @click="watchNeighbor(a)">
                {{a.name}} · {{a.role}} · {{a.task}}<span v-if="a.sick">（生病）</span>
                <small>{{regions[regionOf(a.p)].name}} · 来往 {{world.friends[a.id]}} 次</small>
              </button>
            </template>
            <small v-else>暂未结识邻居，外出拜访后会显示在这里。</small>
          </details>
          <details class="district">
            <summary>城镇生活与产业</summary>
            <CivilWorld :world="world" @look="lookAtTile"/>
          </details>
          <details v-if="world.society.history.length" class="district"><summary>地方纪事 · {{world.society.history.length}}</summary>
            <p v-for="e in currentEvents(world)" :key="e.date">{{e.date}}　{{e.text}}</p>
          </details>
          <details v-if="memorials.length" class="district"><summary>居民纪念册 · {{memorials.length}} 位</summary>
            <p v-for="m in memorials" :key="m[0]" class="entry">
              {{personName(m[0])}} · 享年 {{Math.floor((m[5]-m[1])/rules.population.yearDays)}} 岁
              <small>生于{{net?.towns[m[2]].name}} · 来往 {{m[6]}} 次</small>
            </p>
          </details>
        </template>
        <template v-else-if="tab===5&&journey">
          <h2>当前位置 · {{regions[area].name}}</h2>
          <section class="roadbook">
            <b>{{journey.away?journey.mode+' → '+journey.destination:actions[world.job.act]}}</b>
            <template v-if="journey.away">
              <div v-if="journey.total" class="progress"><i :style="{width:100*journey.done/journey.total+'%'}"/></div>
              <p v-if="journey.total">已行 {{formatDistance(journey.done)}} · 余 {{formatDistance(journey.total-journey.done)}}</p>
              <p v-if="journey.ticket">{{journey.ticket}} · 票价 {{world.job.march?.paid??'—'}} 贝币</p>
              <p>预计抵达 {{journey.eta}}</p>
            </template>
            <p v-else>当前没有在途行程</p>
            <button @click="follow=true;outside()">跟随企鹅</button>
            <p v-if="world.job.resupply">{{world.job.thought}}</p>
          </section>
          <h2>随身补给</h2>
          <div class="bag">
            <span>口粮 {{world.pack?.food??0}} 份</span><span>饮水 {{world.pack?.water??0}} 份</span>
            <span>贝币 {{world.bag.coin}}</span><span>帐篷 {{world.pack?.tent??0}} 夜</span>
            <span v-if="world.pack?.pass">返程船票 1 张</span>
          </div>
          <details v-if="acquaintances.length" class="district">
            <summary>熟人动向 · {{acquaintances.length}} 人</summary>
            <button v-for="a in acquaintances" :key="a.key" class="person" @click="watchNeighbor(a)">
              {{a.name}} · {{a.task}}
              <small>现处 {{regions[regionOf(a.p)].name}} · 来往 {{world.friends[a.id]}} 次</small>
            </button>
          </details>
        </template>
        <WorldEvents v-else-if="tab===4" :world="world" :enabled="!!snapshot.canSuggest&&!disconnected"
          @look="lookAtTile" @send="listener.postMessage($event)"/>
        <WorldAbyss v-else-if="tab===6" :world="world" @look="lookAtTile"/>
        <WorldCiv v-else-if="tab===7" :world="world" @look="lookAtTile"/>
        <template v-else>
          <template v-if="local">
            <h2>镜头所在地 · {{activeRoom?.place.kind??local.c.habitat}}</h2>
            <p>{{local.temperature}} ℃ · 湿度 {{local.humidity}}%</p>
            <details v-if="local.basin"><summary>当地植被与生态</summary>
              <p>野生种群 {{local.basin.game??'—'}}</p>
              <div class="bag"><div v-for="(name,i) in flora" :key="name">{{name}}<b>{{local.basin.plants[i]}}</b></div></div>
            </details>
          </template>
          <details v-if="activeRoom" open><summary>当前房间设施</summary>
            <template v-for="(o,k) in objects" :key="k">
              <p v-if="activeRoom.map.items.some(a=>a.room===activeRoom?.room&&a.kind===k)">{{k}} · {{o.verb}}{{o.energy?' · 体力 +'+o.energy:''}}</p>
            </template>
          </details>
          <h2>地区 · {{explored}} / {{regions.length}}</h2>
          <button v-for="(region,i) in regions" :key="region.name" class="place" @click="lookAt(i)">
            <i :style="{background:region.tint}"></i>{{region.name}}<small>{{world.lands[i].visits?region.special:'未到访'}}</small>
          </button>
          <WorldGuide :world="world" :near="near" @look="survey"/>
          <template v-for="book in [{name:'鱼类',list:fish},{name:'作物',list:crops}]" :key="book.name">
            <h2>{{book.name}} · {{book.list.filter(s=>world?.collection.includes(s)).length}} / {{book.list.length}}</h2>
            <div class="catalog"><span v-for="s in book.list" :key="s" :class="{found:world.collection.includes(s)}">
              <canvas v-if="book.list===crops" v-crop="s" width="24" height="24" aria-hidden="true"></canvas>{{s}}
            </span></div>
          </template>
        </template>
      </article>
      <footer v-if="snapshot.storage&&snapshot.storage!=='本机存档'">{{snapshot.storage}}</footer>
    </aside>
  </main>
</template>

<style scoped>
main{display:flex;height:100%;background:#314c43;color:#493326;font:14px/1.55 "Microsoft YaHei UI",sans-serif;user-select:none}
.map{flex:1;position:relative;min-width:0;overflow:hidden}
canvas{display:block;width:100%;height:100%;cursor:grab;touch-action:none}
canvas:active{cursor:grabbing}
canvas.target{cursor:pointer}
.plaque{position:absolute;display:flex;align-items:center;border:3px solid #573624;background:#fff1c8;border-radius:12px;box-shadow:inset 0 0 0 3px #efc480,0 4px 0 #40271977}
header{left:18px;top:18px;gap:11px;padding:10px 14px 10px 10px}
.season{font:bold 26px/44px serif;color:#fff1c8;background:#397861;width:44px;text-align:center;border-radius:9px;border:2px solid #295341}
header span{display:block;font-size:12px}
.weather{display:grid;justify-items:center;font-size:11px;border-left:1px solid #ceaa72;padding-left:12px}
.live{position:absolute;right:17px;top:18px;display:flex;align-items:center;gap:6px;background:#183e34dd;color:#fff9df;padding:6px 11px;border-radius:18px;font-size:12px}
.controls{left:18px;bottom:18px;gap:3px;padding:6px;font:bold 13px monospace}
.live button{padding:3px 5px;color:white;border-left:1px solid #ffffff60}
.live button:hover{background:#ffffff36}
.scene{position:absolute;top:100px;left:20px;color:#fff2cc;padding:5px 12px;background:#302832db;border-radius:6px;pointer-events:none}
.mini{right:18px;bottom:18px;flex-direction:column;width:150px;padding:6px 6px 4px;gap:3px}
.mini canvas{height:auto;width:100%;border-radius:6px;cursor:zoom-in}
.mini.compact canvas{display:none}
.mini span,.atlas-title,.place{display:flex;align-items:center;gap:6px}
.atlas{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#162e32f7;color:#fce8b9;gap:12px}
.atlas-title{font-size:17px;font-weight:bold;width:92%}
.atlas-title button{margin-left:auto;background:#ffffff1f}
.atlas p{font-size:12px}
.chart{position:relative;width:min(94%, calc((100vh - 136px)*1.4706));aspect-ratio:25/17;border:4px solid #f7d597;border-radius:10px;overflow:hidden;box-shadow:0 8px 32px #0005}
.chart canvas{cursor:pointer;image-rendering:pixelated}
.chart button{position:absolute;transform:translate(-50%,-125%);padding:4px 8px;color:#fff8e4;background:#233236c9;font-size:clamp(10px,1.15vw,14px);white-space:nowrap;box-shadow:0 2px 0 #1b262865}
.atlas-title .switch{padding:4px 9px;color:#ffecba;border-radius:6px}
.atlas-title button+button{margin-left:8px}
.legend{display:flex;flex-wrap:wrap;justify-content:center;gap:6px}
.legend i{display:inline-block;width:10px;height:10px;margin-right:4px;border:1px solid #fff8}
.person{display:block;text-align:left;width:100%;padding:7px 3px;border-bottom:1px solid #e7d4af}
.person small,.entry small{display:block}
.district{border-bottom:1px solid #e7d4af;padding-bottom:6px}
.district summary{font-weight:600;color:#77462c}
.district summary .tag{float:right;font-size:11px;font-weight:600;color:#2c664d;background:#e4f0d8;padding:1px 6px;border-radius:10px}
.work-box{background:#f7ead0;border-radius:6px;padding:6px 8px;margin:6px 0}
.work-box p{margin:0;font-size:12px}
.work-box .progress{margin:5px 0 0}
.sub summary{font-size:12px;font-weight:500;color:#826746;margin:4px 0}
.hint{font-size:12px;color:#826746;margin:4px 0}
.district p{font-size:12px;margin:5px 0}
.controls select{max-width:142px;padding:5px;background:#24424a;color:#fff1c9;border:1px solid #f1dfbc55;border-radius:6px}
.facilities{display:flex;flex-wrap:wrap;gap:4px}
.facilities button{background:#f1dfbc;color:#684227;padding:3px 6px;border-radius:5px;font-size:12px}
.facilities button.damaged{background:#f3c6b8;color:#7a271a}
.ledger-sum{display:flex;gap:4px;margin:6px 0}
.ledger-sum span{flex:1;background:#f7ead0;border-radius:5px;padding:4px 6px;font-size:11px;color:#775639}
.ledger-sum b{display:block;font-size:13px}
.ledger-cats,.ledger-rows{display:grid;gap:3px;margin-top:5px}
.ledger-cat,.ledger-row{display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12px}
.ledger-cat{background:#f8eed8;border-radius:4px;padding:2px 6px}
.ledger-cat b+b{margin-left:6px}
.in{color:#2b6b45}
.out{color:#a83c2c}
summary{cursor:pointer;margin-top:10px}
.chart .town{transform:translate(-50%,-50%);width:18px;height:18px;border-radius:50%;background:#12333e;border:1px solid #ffdc8a;font-size:11px;padding:0}
.towns{width:94%;display:grid;grid-template-columns:repeat(auto-fit,minmax(117px,1fr));gap:4px}
.towns button{font-size:12px;background:#ffffff14;color:#ffedc5;padding:4px 0}
.atlas:has(.towns) .chart{max-width:calc((100vh - 218px)*1.4706)}
.chart .marin-pin{background:#165e67;color:#fff5cb}
.chart .known{background:#fff2ce;color:#503c2c}
.chart .here,.chart button:hover{background:#bf4b30;color:#fff}
.place{width:100%;font-weight:500}
.place i{width:12px;height:12px;border-radius:4px}
.place small{margin-left:auto}
.catalog{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;font-size:12px;text-align:center;color:#978970}
.catalog span{background:#f1e6cf;border-radius:6px;padding:6px 1px}
.catalog .found{background:#d3e6bb;color:#28523e}
.catalog canvas{width:48px;height:48px;margin:auto;image-rendering:pixelated;cursor:default;touch-action:auto}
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
.clock{position:relative;margin:7px 14px 0;font-size:13px;color:#644723}
.clock summary{background:#f3e3bf;border-radius:6px;padding:6px 9px;cursor:pointer}
.clock summary b{color:#276149}
.clock summary small,.clock-panel button{float:right}
.clock-panel{position:absolute;left:0;right:0;z-index:2;background:#fff6df;padding:12px;border:1px solid #cfac78;border-radius:6px;box-shadow:0 6px 18px #54341433;max-height:50vh;overflow:auto}
.clock-panel button{background:#356d57;color:#fff8d7;padding:4px 12px}
.clock-panel label{display:flex;align-items:center;justify-content:space-between;margin:9px 0;gap:3px}
.clock-panel select,.clock-panel input{font:inherit;color:inherit;border:1px solid #c7a675;border-radius:5px;padding:4px;background:#fffaf0}
.clock-panel input{width:68px;text-align:center}
.activity{padding:12px 20px}
.activity b{font-size:16px;color:#2d674e}
.progress{background:#e7cf9d;height:6px;margin:9px 0 12px;border-radius:3px;overflow:hidden}
.progress i{display:block;background:#68995a;height:100%}
.activity p{background:#f7e7c1;padding:10px 12px;border-radius:4px 10px 10px 10px}
.activity .plan{display:block;margin-top:8px;padding:6px 9px;border-radius:6px;background:#eef4e2;color:#335842;line-height:1.45}
.activity .plan b{font-size:12px;color:#24523b}
.activity span{margin-top:12px;color:#805126;font-size:13px}
.activity svg,.entry svg{color:#d28b28}
nav{display:flex;gap:2px;margin:0 10px;padding-bottom:10px;border-bottom:2px solid #d7b581}
nav button{flex:1;flex-direction:column;padding:5px 0;gap:3px;font-size:12px}
.roadbook{background:#f4e4bc;padding:12px;border-radius:8px}
.roadbook b{color:#2d674e}
.roadbook button{background:#356d57;color:#fff8d7;padding:4px 10px;margin-top:6px;border-radius:5px}
article{padding:0 20px 17px;overflow:auto;flex:1;scrollbar-width:thin;scrollbar-color:#d4b987 transparent}
.entry{border-bottom:1px dashed #dfc9a3;padding:11px 0}
small,footer,.muted{font-size:12px;color:#826746}
.muted{margin-top:14px}
h2{font-size:14px;color:#88552e;margin:14px 0 6px}
.bag{display:grid;grid-template-columns:1fr 1fr;gap:5px}
.intent{background:#f4e4bc;padding:8px;border-radius:8px;display:flex;align-items:center;flex-wrap:wrap;gap:5px}
.intent p,.intent small{width:100%;margin:0}
.intent select,.intent button{font:inherit;color:inherit;border:1px solid #c7a675;border-radius:5px;padding:4px;background:#fff6de;max-width:125px}
.intent button{background:#356d57;color:#fff8d7}
.lot-view button[aria-pressed=true]{background:#35645a;color:#fff5d9}
.bag div{display:flex;justify-content:space-between;padding:6px 10px;background:#f4e4bc;border-radius:5px}
footer{padding:10px 16px;text-align:center;border-top:1px solid #dbc090;background:#f6e4ba}
.notice{background:#ffe2ad;color:#8d3825;padding:8px 16px}
.source{color:#795732;padding:8px 18px 0;font-size:12px}
.source span{display:block;overflow-wrap:anywhere}
.source span[title]{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media(max-width:780px){header{left:9px;top:10px;gap:7px;padding:8px}.live{right:8px;top:10px}}
@media(max-height:570px){.profile{padding:8px 16px}.activity{padding:9px 16px}.activity p{padding:6px 8px}.profile img{width:42px;height:42px}}
@media(max-width:900px){.mini{right:10px;bottom:12px;width:120px}.mini span{font-size:11px}.controls{left:10px;bottom:12px}.scene{top:90px;left:10px}.chart button{padding:3px 5px}}
@media(max-width:780px){.controls button{padding:6px}.mini{width:auto}.mini canvas{display:none}.mini span{font-size:0;gap:0}.mini span svg{width:20px;height:20px}}
@media(max-height:550px){.activity .plan{display:none}.activity span{margin-top:5px}.activity .progress{margin:5px 0}.activity p{font-size:12px}.source{padding-top:4px}footer{padding:5px}.mini canvas{display:none}}
</style>
