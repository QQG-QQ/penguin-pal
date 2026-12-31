import {noise} from './worldMap'
import {X,Y,type Brush} from './worldScenery'
import {cityLots,type City,type District} from './worldTown'
import {buildingEraOf} from './worldCivData'

import type {Region} from './worldLedger'
import {specialBuilding,type Front} from './worldArchitecture'
const ink='#453443',stone='#ac9380',birch='#ffdb92',cream='#fff1c7',slate='#476173'
function windows(f:Front,h:number){
  const {r,level,night,variant}=f
  for(let y=18;y<h;y+=17)for(const x of [-20,-9,3,14]){
    if(y===18&&(x===-9||x===3))continue
    r(x-1,-y-1,9,12,ink)
    const lit=night&&(x+y+variant)%3!==0
    r(x,-y,7,9,lit?'#ffd26c':'#6999a4')
    r(x+1,-y,5,3,lit?cream:'#c3e6dc')
    r(x+3,-y,1,9,slate);r(x-2,-y+10,11,2,level>1?cream:stone)
  }
}
function canopy({r,level,night}:Front){
  const roof='#568757'
  r(-29,-23,58,12,ink)
  for(let j=0;j<9;j++){
    r(-27+j*6,-22,6,9,j%2?cream:roof)
    r(-27+j*6,-15,6,4,j%2?'#d6b384':'#943e36')
  }
  for(const x of [-24,12]){
    r(x,-5,14,7,ink);r(x+1,-4,12,5,'#aa6542')
    for(let i=0;i<3;i++)r(x+2+i*4,-8,3,5,i===0?'#f08b51':'#8fb555')
  }
  r(23,-31,10,3,ink);r(28,-28,5,10,night?'#ffdc70':'#cc5839')
  if(level>1){r(-21,-30,42,4,ink);for(let j=0;j<7;j++)r(j*6-20,-36,2,7,ink)}
}
function civicRoof(f:Front,h:number){
  const {r,level}=f
  const color='#437779'
  r(-31,-h-5,62,8,ink);r(-29,-h-4,58,5,color)
  for(let i=0;i<7;i++){
    const w=27-i*4
    r(-w,-h-7-i*2,2*w,3,ink);r(-w+2,-h-6-i*2,2*w-4,2,color)
  }
  r(-12,-h-42,24,36,ink);r(-10,-h-40,20,31,'#f2d095')
  r(-14,-h-44,28,5,ink);r(-13,-h-43,26,2,birch)
  for(let i=0;i<6;i++){r(-12+2*i,-h-46-3*i,25-4*i,4,ink);r(-10+2*i,-h-45-3*i,21-4*i,3,'#528584')}
  r(0,-h-74,2,12,ink);r(2,-h-73,12,6,'#df5240')
  r(-8,-h-36,16,16,ink);r(-6,-h-34,12,12,cream)
  r(-1,-h-33,2,6,ink);r(0,-h-29,5,2,ink)
  for(const x of [-24,-13,9,20]){r(x,-h,5,h,cream);r(x-2,-4,9,5,stone)}
  r(-25,0,50,3,stone);r(-28,3,56,2,level>1?cream:ink)
}
function square({r,kind,level,t}:Front){
  if(kind==='公园'){
    r(-30,-46,60,48,'#79ac69')
    r(-4,-46,8,48,'#edd295');r(-30,-23,60,8,'#edd295')
    for(const x of [-21,20]){
      r(x-2,-30,4,10,ink);r(x-8,-39,16,12,'#37604b');r(x-6,-44,12,12,'#65a45b')
      r(x-5,-42,6,3,'#b0d367');r(x-7,-7,14,5,'#84502e')
    }
  }
  if(kind==='水塔'){
    for(const d of [-10,7])r(d,-44,4,45,slate)
    for(let i=0;i<4;i++)r(-10,-25+i*7,20,2,slate)
    r(-16,-56,32,29,ink);r(-14,-54,28,25,'#6ca9b3');r(-14,-43,28,3,cream)
    r(-18,-58,36,5,slate);return
  }
  r(-12,-18,24,10,slate);r(-10,-20,20,8,'#9ca59d');r(-8,-19,16,5,'#68bfd3')
  if(kind==='水井'){
    for(const x of [-11,8])r(x,-35,3,20,ink)
    r(-14,-38,28,6,'#a85638');r(-10,-41,20,5,'#dc8c51')
  }else for(let i=-1;i<=1;i++)r(i*3,-26-level*2+Math.sin(t/480+i)*3,2,10+level*2,'#def9ff')
}
function cottage({r,variant,level}:Front,h:number){
  const roof=['#c1593b','#507c7d','#bc7045','#427481','#975059'][variant%5]
  const high=variant%3!==1
  const offset=variant%2?9:-11
  r(offset-3,-h-28,8,22,ink);r(offset-2,-h-27,5,16,'#bc7057')
  r(offset-4,-h-30,10,4,ink);r(offset-3,-h-29,8,2,cream)
  for(let j=0;j<7;j++){
    const w=30-j*(high?2:1)
    r(-w,-h-j*3,2*w,5,ink);r(-w+2,-h-j*3,2*w-4,3,roof)
    for(let k=4+j%2*3;k<2*w-2;k+=7)r(k-w,-h-j*3,2,2,'#ffd28e73')
  }
  r(-18,-h-19,36,3,ink);r(-17,-h-19,34,1,birch)
  const x=high?-offset:0
  for(let j=0;j<9;j++){
    const w=13-j
    r(x-w,-h+3-j*2,2*w,3,ink);r(x-w+3,-h+4-j*2,2*w-6,3,cream)
  }
  r(x-5,-h-6,10,11,ink);r(x-3,-h-4,6,7,'#9ac4bb')
  if(level>1)for(const a of [-23,10]){r(a,-21,13,4,ink);r(a,-23,13,3,'#72a852')}
  for(const a of [-28,12]){
    r(a,0,17,5,'#466b43');r(a+1,-2,15,4,'#7dab4d')
    for(let j=2;j<=14;j+=6)r(a+j,-3,3,3,variant%2?'#ffb652':'#ffe1b1')
  }
}
function eraStructure(f:Front,era:number){
  const {r,kind,level,night,t,variant}=f
  if(era===0){
    const h=19+level*6
    r(-22,-h,44,h+2,ink);r(-20,-h,40,h,'#a37b52')
    for(let x=-18;x<=16;x+=11)r(x,-h,3,h,'#6b472b')
    for(let j=0;j<6;j++){
      const w=26-j*4
      r(-w,-h-j*3,w*2,4,ink);r(-w+2,-h-j*3,w*2-4,2,j%2?'#c79a4c':'#dfb862')
    }
    r(-5,-14,10,15,ink);r(-4,-13,8,13,'#4a3223')
    return true
  }
  if(era===3&&/红砖公寓|机械厂|化肥厂|食品加工厂|兵工厂|炼油厂|发电站|重工冶炼厂/.test(kind)){
    const h=34+level*14,industrial=!/公寓/.test(kind)
    r(-27,-h,54,h+2,ink);r(-25,-h,50,h,industrial?'#7f5951':'#a35143')
    for(let y=12;y<h;y+=12)for(let x=-20;x<=14;x+=11){
      r(x,-y,7,8,ink);r(x+1,-y+1,5,6,night&&(x+y+variant)%3?'#ffcf68':'#6e8f9e')
    }
    if(industrial){
      for(let x=-24;x<20;x+=16){r(x,-h-8,14,8,'#4f5b66');r(x,-h-10,10,3,'#88b5c4')}
      r(14,-h-26,7,28,'#544042');r(14,-h-20,7,3,cream)
      const s=(t/105)%16;r(15+s*0.2,-h-30-s,6,5,'#57535c88')
    }else{
      r(-27,-h-4,54,5,'#56626e');r(-25,-h-3,50,2,stone)
    }
    return true
  }
  if(era===4&&/现代高层|自动化工厂|电子晶圆厂|冷链物流|科研中心|无人机港|智能温室群|光伏电站阵|精密合金厂/.test(kind)){
    const h=44+level*16
    r(-25,-h,50,h+2,ink);r(-23,-h,46,h,'#51738f')
    for(let y=10;y<h-4;y+=10)for(let x=-19;x<=13;x+=10){
      r(x,-y,7,7,night&&(x+y+variant)%2?'#9ef2ff':'#7cc2db')
      r(x,-y,7,2,'#d9f7ff')
    }
    r(-24,-h-4,48,5,'#374c5e');r(-16,-h-9,14,5,'#235a9c');r(12,-h-22,2,18,slate);r(11,-h-24,4,3,night?'#ff5252':'#7af0ff')
    return true
  }
  if(era===5&&/生态塔楼|机甲工坊|垂直农塔|医疗舱中心|量子实验室|聚变电站|晶核反应堆|纳米制造厂|细胞蛋白工厂/.test(kind)){
    const h=52+level*16
    r(-23,-h,46,h+2,'#36495c');r(-21,-h+2,42,h-2,'#e3f1f8')
    for(let y=12;y<h-4;y+=12){
      r(-17,-y,34,4,'#60d9f0')
      r(-19,-y+4,5,5,'#57b85e');r(14,-y+4,5,5,'#57b85e')
    }
    r(-18,-h-7,36,8,'#b8d8e8');r(-10,-h-13,20,6,'#73f2ff')
    return true
  }
  if(era===6&&/穹顶社区|自主机械工厂|轨道发射港|行星防卫中枢|反物质能源核|轨道船坞|生态补给库|行星医疗中枢/.test(kind)){
    const h=46+level*14
    r(-26,-h,52,h+2,'#2c3b52');r(-24,-h+2,48,h-2,'#d8ebfa')
    for(let j=0;j<5;j++){
      const w=26-j*4
      r(-w,-h-j*4,w*2,4,j%2?'#78ecff':'#c4f6ff')
    }
    r(-22,-h+10,44,3,'#78ecff');r(-22,-h+26,44,3,'#ff82ef')
    r(-2,-h-34,4,22,'#8df2ff')
    return true
  }
  return false
}
function building(f:Front){
  const {r,kind,level,variant}=f
  r(-26,-5,57,10,'#402c3552')
  if(['公园','水井','水塔'].includes(kind))return square(f)
  const era=buildingEraOf(kind)
  if(eraStructure(f,era))return
  if(specialBuilding(f))return
  const h=24+17*(level-1)
  r(-27,-18,57,23,'#7754353f')
  r(-9,1,18,11,'#c2aa84');r(-8,3,16,2,cream)
  if(kind==='民居'){
    for(const x of [-31,29]){
      r(x,-32,3,37,'#825542')
      for(let j=0;j<4;j++)r(x-1,-32+j*10,5,5,'#deb479')
    }
  }
  r(-26,-h,52,h+2,ink);r(-24,-h,48,h,kind==='诊所'?'#f3ece0':kind==='民居'?['#edc68e','#ffe6bb','#c2d6b9'][variant%3]:level>1?'#ecc390':'#dea871')
  for(let i=0;i<h;i+=17)r(-24,-i,48,2,'#785145')
  r(-24,-h,4,h,'#825d50');r(20,-h,4,h,'#825d50')
  windows(f,h)
  r(-7,-19,14,20,ink);r(-5,-17,10,16,'#905038');r(2,-9,2,3,birch)
  if(kind==='民居')return cottage(f,h)
  if(kind==='公所')return civicRoof(f,h)
  const roof=kind==='诊所'?'#508d9a':['#a34d42','#75848e','#408173','#b66b38'][variant%4]
  for(let j=0;j<5;j++){
    const w=30-j*3
    r(-w,-h-4*j,2*w,6,ink);r(-w+1,-h-4*j,2*w-2,4,roof);r(-w+1,-h-4*j,2*w-2,1,'#ffd49d99')
  }
  if(kind==='诊所'){
    r(-9,-h-16,18,18,cream);r(-6,-h-9,12,4,'#348674');r(-2,-h-13,4,12,'#348674')
  }else if(kind==='杂货铺')canopy(f)
}
export function projectModel(r:Brush,p:number,kind:string,t:number,night:boolean){
  const x=X(p),y=Y(p)-11
  const draw:Brush=(u,v,w,h,c)=>r(x+u,y+v,w,h,c)
  building({r:draw,kind,t,night,level:1,variant:Math.floor(noise(p,19)*16)})
}
function school({r,level,night}:Front){
  r(-82,-114,164,118,ink);r(-80,-111,160,111,'#8cb560')
  r(-12,-91,24,91,'#f2d49a')
  r(-77,-102,154,51,ink);r(-74,-100,148,46,'#f6d398')
  for(let j=0;j<2;j++){
    r(-74,-78+j*23,148,3,'#c5784d')
    for(let i=-4;i<=4;i++){
      if(!i)continue
      const x=i*16-6,y=-95+j*22
      r(x,y,13,15,ink);r(x+1,y+2,11,11,night?'#ffdf86':'#6db1bf')
      r(x+6,y+1,1,13,cream);r(x+1,y+2,11,3,'#daf6ed')
    }
  }
  for(let j=0;j<5;j++){
    r(-81+j*3,-103-j*3,162-j*6,5,ink)
    r(-79+j*3,-103-j*3,158-j*6,3,j%2?'#b7493a':'#dd6c46')
  }
  r(-15,-112,30,60,ink);r(-12,-110,24,55,cream)
  r(-9,-73,18,21,ink);r(-7,-71,14,18,'#487184');r(-1,-71,2,18,birch)
  r(-10,-106,20,20,'#8b392c');r(-8,-104,16,16,cream)
  r(-1,-102,2,8,ink);r(0,-96,6,2,ink)
  r(-2,-138,3,26,ink);r(1,-137,22,12,'#df4836');r(3,-135,4,4,birch)
  for(const [a,c] of [[0,'#b9593e'],[3,'#ffe9c4'],[4,'#c46a45'],[7,'#ffeac0'],[8,'#609a59']] as const){
    r(17+a,-45+a,57-a*2,36-a*2,c)
    r(14+a,-41+a,63-a*2,28-a*2,c)
  }
  r(45,-36,1,19,cream)
  for(const d of [23,63]){r(d,-32,5,10,cream);r(d+1,-31,3,8,'#619458')}
  r(-45,-46,2,39,ink);r(-43,-46,17,10,'#d84132')
  for(let j=0;j<level+1;j++){
    const u=-72+j*14
    r(u,-18,5,11,'#945e3e');r(u-5,-31,15,16,'#416749');r(u-3,-35,11,15,'#7fb352')
  }
  for(const x of [-80,18]){
    r(x,-8,62,8,ink);r(x,-7,62,4,'#e2ae80')
    for(let i=0;i<8;i++)r(x+i*8,-14,2,12,ink)
  }
  for(const x of [-21,14]){r(x,-22,8,24,ink);r(x+1,-21,6,20,'#c87049');r(x-1,-23,10,4,cream)}
}
function company({r,night,level}:Front){
  const h=67+level*12
  r(-58,-87,116,92,'#928e82');r(-56,-83,112,84,'#c2c3b4')
  r(-53,-h,76,h-6,ink);r(-50,-h+3,70,h-11,'#326879')
  r(23,-h+23,30,h-29,ink);r(25,-h+25,25,h-33,'#307782')
  for(let j=0;j<level+2;j++){
    const y=-h+6+j*13
    for(let i=0;i<(j<2?6:8);i++){
      const x=i*12-49
      r(x,y,10,10,night&&(i+j)%3?'#f7cf77':'#71b9c9');r(x,y,10,3,'#d1ebdb')
      r(x+1,y+5,4,4,'#abd7d8')
    }
  }
  r(-54,-h-2,79,6,slate);r(-52,-h-2,75,3,cream)
  r(-37,-h-11,26,10,ink);r(-35,-h-9,22,6,stone)
  r(6,-h-22,2,22,ink);r(5,-h-24,4,4,'#e55d4a')
  for(const x of [-52,-30,18,49])r(x,-h+(x===49?23:4),4,h-(x===49?31:12),cream)
  r(-17,-29,34,23,ink);r(-14,-27,28,20,'#87c8ce');r(-1,-28,2,21,ink)
  r(-20,-7,40,4,slate);r(-24,-3,48,3,cream)
  for(const x of [-50,30]){
    r(x,-9,18,9,'#34614a');r(x+2,-13,14,9,'#88ae53')
  }
}
function institution(ctx:CanvasRenderingContext2D|undefined,f:Front,p:number,wide:boolean){
  const campus=f.kind==='学校',scale=wide?1:campus?.415:.58
  const draw:Brush=(x,y,w,h,c)=>f.r(x*scale,y*scale,Math.max(w*scale,1),Math.max(h*scale,1),c)
  if(campus)school({...f,r:draw})
  else if(f.kind==='航运公司')company({...f,r:draw})
  else{
    const h=52+12*f.level
    draw(-49,-h,98,h,ink);draw(-46,-h+2,92,h-5,'#dda260')
    for(let j=0;j<3;j++)draw(-34+5*j,-h-4-j*4,68-10*j,5,slate)
    for(let j=0;j<f.level+1;j++)for(let i=0;i<6;i++){
      draw(i*14-41,-h+5+j*12,10,10,ink);draw(i*14-39,-h+6+j*12,6,7,'#b0dae0')
    }
    draw(-16,-28,32,28,ink);draw(-13,-25,26,24,'#6c9a9c')
    for(const x of [-46,-24,18,40])draw(x,-29,6,28,cream)
    draw(-53,-30,106,6,slate)
  }
  const y=(campus?-22:-39)*scale,width=campus?44:62
  f.r(-width/2-2,y-9,width+4,19,ink);f.r(-width/2,y-7,width,15,campus?'#973e32':'#174f69')
  if(!ctx)return
  ctx.save()
  ctx.font='bold 12px "Microsoft YaHei", sans-serif';ctx.fillStyle=cream;ctx.textAlign='center'
  ctx.fillText(campus?'学 校':f.kind,X(p),Y(p)-11+y+5)
  ctx.restore()
}
export function hitsBuilding(site:{p:number;level:number;kind:string},wide:boolean,x:number,y:number){
  const {kind,p,level}=site
  let hit=false
  const r:Brush=(u,v,w,h)=>{if(x>=u&&x<u+w&&y>=v&&y<v+h)hit=true}
  const front={r,kind,level,t:0,night:false,variant:Math.floor(noise(p,19)*16)}
  if(kind==='学校'||kind.endsWith('公司'))institution(undefined,front,p,wide)
  else building(front)
  return hit
}
function scaffold(r:Brush,h:number,progress:number){
  for(const x of [-29,-10,9,27])r(x,-h,3,h+2,'#775134')
  for(let y=8;y<h;y+=13){r(-31,-y,62,4,'#945f38');r(-31,-y,62,1,birch)}
  r(-18,-h-7,36,5,ink);r(-17,-h-6,Math.round(34*progress/100),3,'#ffce56')
  for(let j=0;j<6;j++)r(-31+j*10,-3,9,5,j%2?'#fff3bd':'#c86b30')
}
export function overgrown(r:Brush,p:number,green:number){
  const x=X(p),y=Y(p)
  r(x-8,y-16,16,11,ink);r(x-7,y-14,14,7,'#a35d3c')
  for(let a=0;a<green/4;a++)r(x-22+a*7%42,y-9-a*17%37,5,9,a%2?'#629246':'#80a54a')
}
function drawTownRuin(r:Brush,x:number,y:number,hp:number,t:number){
  if(hp===0){
    r(x-20,y-10,40,12,'#362c28aa')
    r(x-16,y-14,13,9,'#6d6159');r(x+2,y-12,12,8,'#594f49');r(x-6,y-18,11,7,'#7d7168')
    const puff=(t/95)%16
    r(x-3+Math.sin(t/280)*3,y-20-puff,6,5,'#5e555988')
    return
  }
  r(x-16,y-42,32,4,'#2b1f1c')
  r(x-15,y-41,Math.max(2,Math.round(30*hp/100)),2,hp>50?'#e6b34a':'#d9534f')
  r(x-9,y-16,3,9,'#2b1f1c99');r(x+6,y-20,2,8,'#2b1f1c99')
}
export function buildings(r:Brush,plan:District,city:City,view:{ctx:CanvasRenderingContext2D;night:boolean;t:number;region?:Region;hour?:number;festival?:boolean;dry?:boolean}){
  const {ctx,region}=view
  const active=cityLots(plan,city).filter(lot=>!lot.removed)
  if(city.site===city.levels.length){
    active.push({...plan.parcels[city.site],index:city.site,level:0,hp:100,removed:false,primary:true})
    for(const a of plan.annexes)if(a.parent===city.site)active.push({...a,index:a.parent,level:0,hp:100,removed:false,primary:false})
  }
  for(const {p,kind,index,level,wide,hp} of active.sort((a,b)=>Y(a.p)-Y(b.p))){
    const x=X(p),y=Y(p)-11
    if(hp===0&&level>0){drawTownRuin(r,x,y+11,0,view.t);continue}
    const draw:Brush=(u,v,w,h,c)=>r(x+u,y+v,w,h,c)
    const variant=Math.floor(noise(p,19)*16)
    const closed=!!region&&index>=city.levels.length-region.vacant&&level>0
    const night=view.night&&!closed&&region?.upkeep?.power!==false
    const t=closed||kind==='装配厂'&&region?.order!==3?0:view.t
    const front={r:draw,kind,level,variant,night,t}
    if(level&&(kind==='学校'||kind.endsWith('公司')))institution(ctx,front,p,!!wide)
    else if(level)building(front)
    if(hp<100&&level>0)drawTownRuin(r,x,y+11,hp,view.t)
    if(closed){overgrown(r,p,region!.green);continue}
    if(level&&kind==='民居'&&view.hour!==undefined){
      if([7,12,18].includes(Math.floor(view.hour)))for(let j=0;j<3;j++){
        const h=(view.t/110+j*7+variant)%21
        draw(10+h*.3,-38-h,5+h*.2,5,'#fff5e888')
      }
      if(view.dry&&!night&&variant%3===2){
        draw(-28,-8,21,1,ink);draw(-26,-7,6,7,'#d7eceb');draw(-18,-7,7,6,'#f0bd6f')
      }
    }
    if(level&&view.festival){draw(-13,-16,5,7,'#d43622');draw(-12,-9,3,2,'#ffdc77')}
    if(level&&(region?.upkeep?.houses??0)>variant*6+10){
      draw(9,-9,1,4,'#533536');draw(8,-6,1,3,'#533536');draw(9,-4,1,4,'#533536')
    }
    if(city.site===index)scaffold(draw,30+level*17,city.progress)
    if(wide)continue
    if(variant%3===0){
      draw(-30,-17,2,22,ink);draw(-32,-21,6,7,ink);draw(-31,-20,4,5,night?'#ffde72':cream)
    }else if(variant%3===1){
      draw(-30,-16,4,20,'#83513c');draw(-36,-24,16,14,'#27634f')
      draw(-34,-28,13,13,'#5b9654');draw(-32,-28,7,5,'#9fc355')
    }else{
      draw(-30,1,17,4,ink);draw(-30,-2,17,4,'#bc7643')
    }
  }
}
