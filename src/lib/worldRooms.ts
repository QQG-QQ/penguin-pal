import {arrivalTime} from './worldJourney'
import type {World} from './companionWorld'
import {accessReason,activeStay,roomVisitors,placeById} from './worldPlaces'
import {backDoor,cellX,cellY,designFor,entrance,habitats,indoorRoute,interior,objects,roomAt,side,stride,type Furniture,type Interior,type Place} from './worldInteriors'
import {neighbors} from './worldRegions'
import {noise,yOf} from './worldMap'
import {uniform} from './worldScenery'
import {serviceDisplay} from './worldExchange'
import {denAnimal} from './worldFauna'
import {calendar,daylight} from './worldCalendar'
import {roomBackdrop,roomFixture} from './worldRoomArt'

type Ctx=CanvasRenderingContext2D
export type RoomCamera={place:string;room:number}
const width=480,height=336
const px=(p:number)=>cellX(p)*24+12,py=(p:number)=>cellY(p)*24+12
const routes=new WeakMap<Interior,Map<number,number[]>>()
function move(map:Interior,at:number,entry:number,seconds:number){
  let saved=routes.get(map)
  if(!saved)routes.set(map,saved=new Map())
  const key=at*2+entry
  let route=saved.get(key)
  if(!route){
    route=indoorRoute(map,entry?backDoor:entrance,at)
    saved.set(key,route)
  }
  const step=Math.max(0,seconds)*3.5,i=Math.min(route.length-1,Math.floor(step))
  const a=route[i]??entrance,b=route[i+1]??a,k=roomAt(a)===roomAt(b)?step-i:0
  return {room:roomAt(a),x:px(a)+(px(b)-px(a))*k,y:py(a)+(py(b)-py(a))*k,walking:i<route.length-1}
}
export function roomView(w:World,camera?:RoomCamera){
  const active=activeStay(w),place=camera?placeById(w,camera.place):active?.place
  if(!place||camera&&accessReason(w,place,undefined,true))return
  const state=w.spaces?.places[place.id],map=interior(place,state)
  const start=arrivalTime(w.job)
  const seconds=Math.min(w.time-start,w.job.end-w.time)/(1000*(w.job.march?1:w.clock?.rate??1))
  const talking=w.job.act==='visit'
  const people=talking&&active?.place.id===place.id?visitorPositions(w,place,map):undefined
  let at=active?.item.at??entrance
  if(people&&active){
    const host=people.find(v=>v.a.key===w.job.visitKey)?.at??at
    const free=(p:number)=>map.cells.has(p)&&roomAt(p)===active.item.room&&!people.some(v=>v.at===p)
    at=[host+1,host-1,host-side,host+side,host-side+1,host-side-1,host+side+1,host+side-1].find(free)??at
  }
  const pet=active?.place.id===place.id?move(map,at,active.stay.entry,seconds):undefined
  const room=camera?.room??pet?.room??0,area=map.areas[room]
  if(!area||camera&&area.staff||camera&&habitats[place.kind]&&room>0&&!((state?.seen??0)&(1<<room)))return
  const here=pet?.room===room?pet:undefined
  const activity=here&&active?(here.walking?'走动':talking?'交谈':objects[active.item.kind].verb):''
  const env=habitats[place.kind]
  const climate=env?Math.round(env.temperature+area.z*.7)+'℃ · 光照 '+Math.max(2,env.light+area.z*6)+'%':''
  const name=[place.name,area.floor,area.name,climate,activity].filter(Boolean).join(' · ')
  return {place,state,map,room,name,pet:here,people,frame:here&&!here.walking&&active?(talking?'wave-0':objects[active.item.kind].animation):undefined}
}
export function roomName(w:World){return roomView(w)?.name??''}
type View=NonNullable<ReturnType<typeof roomView>>
function brush(ctx:Ctx){
  return (x:number,y:number,a:number,b:number,c:string|CanvasGradient)=>{
    ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),a,b)
  }
}
type Draw=ReturnType<typeof brush>
const ink='#372838',light='#ffdb88',wood='#995534'
function lamp(ctx:Ctx,x:number,y:number,size:number){
  const r=brush(ctx),g=ctx.createRadialGradient(x,y,0,x,y,size)
  g.addColorStop(0,'#ffe7a3b0');g.addColorStop(1,'#ffac4b00')
  ctx.fillStyle=g;ctx.fillRect(x-size,y-size,size*2,size*2)
  r(x-6,y-11,12,20,ink);r(x-4,y-8,8,13,'#fbb454');r(x-2,y-6,4,9,'#fff9b1')
}
function shelving(r:Draw,x:number,y:number,seed:number){
  r(x,y,74,62,ink);r(x+3,y+4,68,55,wood)
  for(let j=0;j<3;j++){
    r(x+6,y+6+j*17,62,14,'#4e3235')
    for(let i=0;i<6;i++){
      const h=6+Math.floor(noise(seed+i,j)*7),u=x+9+i*10,v=y+j*17+20-h
      r(u,v,7,h,['#ffc46c','#8cbb93','#dd6d5c','#74a0c1'][(i+j)%4]);r(u,v+2,7,2,'#ffedaa')
    }
  }
}

function caption(ctx:Ctx,text:string,x:number,y:number){
  ctx.font='bold 11px "Microsoft YaHei",sans-serif';ctx.textAlign='center'
  const w=ctx.measureText(text).width+12
  ctx.fillStyle='#152e39e8';ctx.fillRect(x-w/2,y-12,w,16)
  ctx.fillStyle='#fff2c7';ctx.fillText(text,x,y)
}
function publicDisplay(ctx:Ctx,v:View,w:World){
  const notice=serviceDisplay(w,v.place)
  if(!notice||v.room)return
  const r=brush(ctx),kind=v.place.kind
  r(173,28,134,66,ink);r(176,31,128,60,'#253f57')
  if(kind==='法院'||kind==='律师事务所'){
    r(238,36,4,28,light);r(219,40,43,3,light);r(227,62,26,4,light)
    for(const x of [220,260]){
      r(x,42,2,12,light);r(x-9,53,20,3,light);r(x-6,56,14,3,'#d5803b')
    }
  }else if(kind==='证券交易所'){
    const firms=w.society.civic!.regions[v.place.town].companies
    const top=Math.max(...firms.map(c=>c.value))
    for(const [i,co] of firms.entries()){
      const h=Math.round(25*co.value/top)
      r(184+i*19,65-h,14,h,co.profit<0?'#ff8764':'#78ddb3')
    }
  }else if(kind==='应急中心'||kind==='警察局'||kind==='物流中心'){
    for(let i=0;i<9;i++)for(let j=0;j<3;j++)r(187+i*12,39+j*9,10,7,(i+j)%3?'#5b8894':'#446473')
    r(191,50,94,2,light);r(238,38,2,28,light)
    for(const x of [209,238,271])r(x,48,5,5,'#ff724a')
  }else{
    ctx.fillStyle='#9fe3cb';ctx.font='bold 16px "Microsoft YaHei"';ctx.textAlign='center'
    ctx.fillText(kind,240,55)
  }
  ctx.fillStyle='#ffe5ac';ctx.font='bold 12px "Microsoft YaHei"';ctx.textAlign='center'
  ctx.fillText(notice,240,83,119)
}
function walls(ctx:Ctx,v:View,w:World){
  const r=brush(ctx),kind=v.place.kind
  const area=v.map.areas[v.room],theme=roomBackdrop(r,kind,area.name)
  r(28,95,425,5,ink);r(28,95,425,2,light)
  for(const x of [42,161,300,426]){r(x,25,11,72,ink);r(x+3,26,6,68,wood)}
  if(kind.endsWith('公司'))for(const x of [66,330]){
    r(x,33,75,55,ink);r(x+3,36,69,48,'#94d8e3');r(x+3,65,69,19,'#458799')
    for(let j=0;j<6;j++)r(x+5+j*11,71+j%3*4,8,2,light)
    r(x+36,35,4,50,ink)
  }else if(theme==='library')for(const x of [69,332])shelving(r,x,32,w.seed+v.place.p+x)
  r(183,31,112,57,ink);r(187,35,104,49,calendar(w).night?'#394575':'#94d5e1')
  r(237,35,5,50,wood);r(187,58,105,4,wood)
  if(theme==='school'||theme==='office'||theme==='station'||theme==='care'){
    r(178,28,122,66,ink);r(182,32,114,58,kind==='学校'?'#295d50':'#264c6c')
    ctx.fillStyle='#fff3bd';ctx.font='bold 14px "Microsoft YaHei"';ctx.textAlign='center'
    ctx.fillText(area.name==='教室'?'自然观察课':v.room?area.name:kind,239,54)
    for(let j=0;j<7;j++)r(198+j*13,78-j%3*3,8,2+j%3*3,'#8fcec4')
  }
  publicDisplay(ctx,v,w)
  r(227,300,52,21,ink);r(231,304,44,14,wood)
  for(const x of [157,310])lamp(ctx,x,60,58)
}
function grotto(ctx:Ctx,v:View,t:number){
  const r=brush(ctx),env=habitats[v.place.kind],ice=env.temperature<0,wet=env.humidity>86
  const stone=ice?'#76a9c6':wet?'#416770':env.light<35?'#514765':'#735a46'
  const top=ice?'#c1f7fe':wet?'#649091':'#9a816a'
  r(0,0,width,height,ice?'#233957':'#131e2a')
  for(let y=1;y<=13;y++)for(let x=1;x<=18;x++){
    const q=v.room*stride+y*20+x,n=noise(v.place.p,q),u=x*24,b=y*24
    if(v.map.cells.has(q)||v.map.items.some(a=>a.cell===q)){
      r(u,b,24,24,wet?'#326477':ice?'#77bdd7':'#604c4e')
      r(u+3,b+7+n*11,12,2,wet?'#79bec7':'#caa78568')
      continue
    }
    r(u,b,24,24,ink);r(u+1,b+1,22,18,stone);r(u+2,b,20,7,top)
    if(n>.74)r(u+7,b+2,5,11,ice?'#e6ffff':wet?'#87bf80':'#e7bf7c')
  }
  if(wet)for(let j=0;j<28;j++){
    const x=39+Math.floor(noise(v.place.p,j)*391),y=(t/90+j*37)%253
    r(x,y+33,3,5,'#aff9ff98')
  }
  r(0,0,width,height,'rgba(0,14,38,'+(100-Math.max(2,env.light+v.map.areas[v.room].z*6))/255+')')
  lamp(ctx,238,277,129)
}
function counter(r:Draw,x:number,y:number,kind:string){
  if(kind==='法院'){
    r(x-60,y-40,120,43,ink);r(x-57,y-37,114,36,'#733f35')
    for(const dx of [-54,-19,16]){r(x+dx,y-30,34,24,wood);r(x+dx+2,y-28,30,2,light)}
    r(x-63,y-43,126,7,ink);r(x-60,y-41,120,3,light)
    r(x-14,y-53,27,10,ink);r(x-12,y-51,23,6,light);r(x+22,y-50,7,7,wood);r(x+28,y-48,12,3,wood)
  }else if(kind==='银行'){
    r(x-48,y-61,96,63,ink);r(x-44,y-57,88,30,'#9fdfd9')
    for(const dx of [-22,0,22])r(x+dx,y-58,3,31,slate)
    r(x-45,y-23,90,23,'#926543');r(x-50,y-27,100,5,light);r(x-12,y-33,24,6,ink)

  }else if(kind==='警察局'||kind==='应急中心'||kind==='通信站'){
    const color=kind==='警察局'?slate:kind==='通信站'?'#368574':'#ba5437'
    r(x-47,y-28,94,29,ink);r(x-44,y-25,88,23,color)
    r(x-47,y-19,94,4,'#dbebd1');r(x-49,y-31,98,6,ink)
    for(const d of [-34,-9,16]){
      r(x+d,y-49,21,19,ink);r(x+d+2,y-47,17,13,'#5897a1')
      for(let i=0;i<3;i++)r(x+d+4,y-45+i*4,11-i*2,2,i===1?light:'#b6eadc')
    }
    r(x+39,y-43,6,14,slate);r(x+40,y-58,2,15,ink)
  }else if(kind==='金融监管局'||kind==='证券交易所'){
    r(x-36,y-25,72,26,ink);r(x-34,y-22,68,21,slate);r(x-38,y-27,76,4,light)
    r(x-30,y-58,60,31,ink);r(x-27,y-55,54,24,'#234352')
    for(let i=0;i<9;i++){
      const h=5+(i*7)%16
      r(x-24+i*6,y-32-h,4,h,i%3?'#60bc9b':'#e37052')
    }
  }else if(kind==='环境监管局'||kind==='农场'){
    r(x-36,y-27,72,28,ink);r(x-34,y-25,68,23,'#528369');r(x-38,y-28,76,4,light)
    for(const d of [-27,-8,10]){
      r(x+d,y-39,14,11,'#c7794c');r(x+d+6,y-56,2,18,'#38573c')
      r(x+d,y-54,7,7,'#aacd57');r(x+d+8,y-49,7,7,'#67ae52')
    }
  }else if(kind==='回收站'||kind==='装配厂'||kind==='物流中心'){
    r(x-40,y-19,80,21,ink);r(x-37,y-17,74,15,slate)
    for(let j=0;j<8;j++)r(x-34+j*9,y-14,5,9,'#a8b9bc')
    for(let j=0;j<3;j++){
      const u=x-34+24*j
      r(u,y-40,22,22,ink);r(u+2,y-38,18,18,kind==='回收站'?['#3c7867','#c86137',slate][j]:'#ba7847')
      r(u+9,y-38,4,18,light);r(u+3,y-32,17,3,light)
    }
  }else return false
  return true
}
function furnishing(ctx:Ctx,o:Furniture,v:View,t:number){
  const r=brush(ctx),x=px(o.cell),y=py(o.cell),k=o.kind
  if(k==='课桌'){
    r(x-17,y-3,34,14,ink);r(x-15,y-3,30,9,'#c38147');r(x-9,y-4,18,7,'#fff2d9')
    r(x,y-3,1,6,wood);return
  }
  r(x-25,y-2,51,8,'#24223455')
  if(k==='柜台'&&counter(r,x,y,v.place.kind))return
  if(roomFixture(r,x,y,k,v.place.kind)){
    if(k!=='讲台'&&y>150)caption(ctx,k,x,y-65)
    return
  }
  if(k==='书架'){
    shelving(r,x-37,y-60,v.place.p+o.cell)
  }else if(k==='岩层'||k==='观察点'||k==='栖木'||k==='水潭'){
    for(let j=0;j<6;j++){
      const h=8+Math.floor(noise(o.cell,j)*23)
      r(x-22+j*7,y-h,9,h,k==='岩层'?'#85d3d9':k==='水潭'?'#72ccdf':k==='栖木'?'#a28b44':'#5fa063')
    }
  }else if(k==='炉灶'||k==='熔炉'||k==='熏炉'){
    r(x-31,y-42,62,44,ink);r(x-27,y-38,54,34,'#7d7280');r(x-20,y-24,40,18,ink)
    for(let i=0;i<4;i++)r(x-16+i*8,y-18+Math.sin(t/200+i)*4,7,11,i%2?light:'#f37444')
  }else if(k==='工作台'){
    r(x-28,y-38,56,39,ink);r(x-26,y-36,52,33,wood)
    for(const d of [-18,-5,11]){r(x+d,y-33,4,19,light);r(x+d-4,y-34,12,6,slate)}
    r(x-31,y-11,62,6,ink);r(x-30,y-10,60,3,light)
  }else if(k==='磨盘'||k==='陶轮'||k==='碎石斗'){
    r(x-13,y-20,26,23,ink);r(x-25,y-32,50,18,slate);r(x-23,y-32,46,8,'#bac3b8')
    r(x+Math.cos(t/600)*19,y-40,4,12,wood)
  }else if(k==='鱼箱'||k==='浴池'||k==='水井'){
    r(x-32,y-27,64,30,ink);r(x-29,y-25,58,22,'#67c5d1')
    for(let j=0;j<5;j++)r(x-25+j*10,y-16,6,4,'#ffe7a9')
  }else{
    for(const a of [-24,20])r(x+a,y-17,5,18,ink)
    r(x-30,y-28,60,16,ink);r(x-28,y-26,56,10,'#d49658')
    if(k==='办公桌'){
      r(x-15,y-53,30,25,ink);r(x-12,y-50,24,17,'#71bdd5');r(x-9,y-47,15,4,'#c3fff5')
    }else if(k==='望远镜'||k==='显微镜'){
      for(let i=0;i<8;i++)r(x-15+i*4,y-37-i*3,6,10,slate)
    }else if(k==='镜子'){r(x-13,y-57,26,31,ink);r(x-10,y-54,20,25,'#a6d9e4')}
    else{r(x-18,y-32,16,9,'#fff7d5');r(x+6,y-33,10,11,'#e05448')}
  }
  if(k!=='办公桌'&&y>150)caption(ctx,k,x,y-65)
}
const slate='#375777'
function fauna(ctx:Ctx,v:View,t:number,w:World){
  const env=habitats[v.place.kind],species=env?.animal??({鸡舍:'鸡',牛棚:'牛',蜂房:'蜜蜂'} as Record<string,string>)[v.place.kind]
  if(!species||!v.state?.nest)return
  const r=brush(ctx),night=calendar(w).night,nocturnal=species.endsWith('蝠')
  const den=v.map.items.filter(a=>a.kind==='栖木'||a.kind==='食槽'||a.kind==='水潭')
  if(!den.length)return
  for(let i=0;i<Math.min(3,v.state.nest);i++){
    const item=den[i%den.length]
    const elapsed=(t/1000+noise(v.place.p,i)*120)%120
    const shelter=nocturnal!==night||env?.needs==='潜水'
    if(!shelter&&elapsed>=76)continue
    const point=move(v.map,item.at,0,shelter?120:Math.min(elapsed,76-elapsed))
    if(point.room!==v.room)continue
    const x=point.x+i*13-9+Math.sin(t/1320+i)*6,y=point.y+Math.cos(t/950+i)*3
    r(x-13,y-2,26,5,'#18243f65')
    denAnimal((u,b,width,height,c)=>r(x+u,y+b,width,height,c as string),species,t+i*480)
    if(!i)caption(ctx,species,x,y-36)
  }
}
export function visitorPositions(w:World,place:Place,map:Interior,focusKey?:number){
  let visitors=roomVisitors(w,place)
  if(!visitors.length)return []
  const publicRooms=map.areas.map((area,i)=>area.staff?-1:i).filter(i=>i>=0)
  const lobby=publicRooms[0]??0
  // For private residences, show a realistic household slice instead of cramming 15+ residents into one apartment.
  if(designFor(place.kind).gate==='私宅'){
    const cap=Math.max(4,publicRooms.length*2)
    if(visitors.length>cap){
      const day=calendar(w).day
      const mustKeep=(k:number)=>k===w.job.visitKey||k===focusKey||k<neighbors.length
      const pinned=visitors.filter(a=>mustKeep(a.key))
      const others=visitors.filter(a=>!mustKeep(a.key))
        .sort((x,y)=>noise(x.key*29+day,place.p)-noise(y.key*29+day,place.p))
      visitors=[...pinned,...others.slice(0,Math.max(0,cap-pinned.length))]
    }
  }
  const reserved=new Set(map.items.map(item=>item.at))
  const free=new Map<number,number[]>()
  for(const cell of map.cells){
    const y=cellY(cell),x=cellX(cell),room=roomAt(cell)
    if(y<6||y>=12||reserved.has(cell)||map.links.has(cell))continue
    if(room===0&&y>=11&&Math.abs(x-10)<=1)continue
    if(!free.has(room))free.set(room,[])
    free.get(room)!.push(cell)
  }
  const taken=new Set<number>()
  const takenByRoom=new Map<number,number[]>()
  const markTaken=(cell:number)=>{
    taken.add(cell)
    const room=roomAt(cell)
    let list=takenByRoom.get(room)
    if(!list)takenByRoom.set(room,list=[])
    list.push(cell)
  }
  const nearItemSpot=(item:Furniture)=>{
    const room=item.room,ix=cellX(item.at),iy=cellY(item.at)
    const offsets=[-1,1,-side,side,-2,2,-side-1,-side+1,side-1,side+1,-2*side,2*side]
    let best:number|undefined,bestDist=Infinity
    for(const d of offsets){
      const c=item.at+d
      if(roomAt(c)!==room||!map.cells.has(c)||taken.has(c)||reserved.has(c)||map.links.has(c))continue
      const y=cellY(c),x=cellX(c)
      if(y<5||y>=12||(room===0&&y>=11&&Math.abs(x-10)<=1))continue
      const dist=(x-ix)**2+(y-iy)**2
      if(dist<bestDist){bestDist=dist;best=c}
    }
    return best
  }
  const pickScatteredSpot=(room:number,key:number)=>{
    const pool=free.get(room)
    if(!pool?.length)return undefined
    const occ=takenByRoom.get(room)??[]
    let bestIdx=-1,bestScore=-Infinity
    for(let i=0;i<pool.length;i++){
      const c=pool[i]
      if(taken.has(c))continue
      const x=cellX(c),y=cellY(c)
      let minDist=99
      for(const o of occ){
        const d=Math.abs(x-cellX(o))+Math.abs(y-cellY(o))
        if(d<minDist)minDist=d
      }
      // Prefer spreading away from existing occupants and staying in natural room interior (y=7..10, x=4..15)
      const spread=occ.length?Math.min(minDist,5)*4:0
      const interiorBonus=(y>=7&&y<=10?3.5:0)+(x>=4&&x<=15?1.5:0)-(y===11?2.5:0)
      const score=spread+interiorBonus+noise(key*37+place.p,c)*2.5
      if(score>bestScore){bestScore=score;bestIdx=i}
    }
    if(bestIdx<0)return undefined
    const [picked]=pool.splice(bestIdx,1)
    return picked
  }
  return visitors.map(a=>{
    const item=a.object===undefined?undefined:map.items[a.object]
    const targetRoom=item?item.room:(a.room??lobby)
    const at=item&&!taken.has(item.at)
      ?item.at
      :(item?nearItemSpot(item):undefined)??pickScatteredSpot(targetRoom,a.key)??item?.at??entrance
    markTaken(at)
    return {a,at,pos:move(map,at,0,a.elapsed===120?120:a.elapsed/(w.clock?.rate??1))}
  })
}
export function occupiedRoom(w:World,place:Place,key?:number){
  const map=interior(place,w.spaces?.places[place.id])
  return visitorPositions(w,place,map,key).find(({a,pos})=>
    (key===undefined||a.key===key)&&!map.areas[pos.room].staff)?.pos.room
}
function crowd(ctx:Ctx,v:View,w:World,t:number){
  const r=brush(ctx)
  for(const {a,pos} of v.people??visitorPositions(w,v.place,v.map)){
    if(pos.room!==v.room)continue
    const x=pos.x
    const y=pos.y+Math.sin(t/690+a.key)*1.6
    if(y>308)continue
    r(x-6,y-16,12,12,a.age<18?'#4278a0':a.sick?'#7c9d94':['#b05b41','#4c6d53','#946384'][a.key%3])
    r(x-7,y-27,14,13,'#ffc493');r(x-8,y-28,16,6,a.age>=65?'#d1d8cf':['#583b3a','#683b32','#413446','#99603b'][a.key%4]);r(x+3,y-21,2,2,ink)
    if(a.age>=18&&!a.sick)uniform(r,x,y-3,a.role)
  }
}
export function paintRoom(ctx:Ctx,w:World,t:number,v:View){
  const {width:cw,height:ch}=ctx.canvas
  const s=Math.min(cw/width,ch/height)
  ctx.setTransform(1,0,0,1,0,0)
  ctx.fillStyle='#18212b';ctx.fillRect(0,0,cw,ch)
  ctx.setTransform(s,0,0,s,Math.round((cw-width*s)/2),Math.round((ch-height*s)/2))
  const env=habitats[v.place.kind]
  if(env)grotto(ctx,v,t)
  else walls(ctx,v,w)
  for(const o of v.map.items)if(o.room===v.room)furnishing(ctx,o,v,t)
  for(const [cell,links] of v.map.links){
    if(roomAt(cell)!==v.room)continue
    const next=v.map.areas[roomAt(links[0])]
    caption(ctx,'↗ '+next.name,px(cell),py(cell))
  }
  if(!v.room)caption(ctx,'出口',px(entrance),py(entrance)+7)
  if(!v.room&&v.place.doors.length>1)caption(ctx,'侧门',px(backDoor),py(backDoor)+6)
  fauna(ctx,v,t,w);crowd(ctx,v,w,t)
  if(!env&&daylight(calendar(w),yOf(v.place.p)).night){
    const cut=w.society.civic?.regions[v.place.town]?.upkeep?.power===false
    ctx.fillStyle=cut?'#101e4466':'#f5a24517'
    ctx.fillRect(0,0,width,height)
  }
  const status=env?env.temperature+'℃  ·  湿度 '+env.humidity+'%  ·  '+env.sound:
    v.place.name+'   ·   '+v.map.areas[v.room].name
  caption(ctx,status,240,19)
  return v.pet
}
