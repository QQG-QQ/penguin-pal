import type {World} from './companionWorld'
import type {Network} from './worldCivilization'
import {X,Y,type Brush} from './worldScenery'
import {cladeOrder,type TechEra} from './worldAbyssData'
import {drawMonster} from './worldAbyssArt'
import {fieldPose} from './worldField'
import type {AgroZone,CivState,EnergyFacility,FieldUnit,GangHideout,LiveBattle,PrisonState} from './worldCivData'

type Ctx=CanvasRenderingContext2D
const ink='#2a2030',steel='#6c7c8d',cream='#fff2ce',gold='#ffcf5c',cyan='#68ebff',crimson='#df463b'

function drawBar(r:Brush,x:number,y:number,w:number,pct:number,color:string){
  r(x-Math.floor(w/2)-1,y-1,w+2,4,ink)
  r(x-Math.floor(w/2),y,Math.max(1,Math.round(w*Math.max(0,Math.min(1,pct)))),2,color)
}

function drawEnergyFacility(ctx:Ctx,r:Brush,fac:EnergyFacility,t:number,night:boolean){
  const x=X(fac.p),y=Y(fac.p),spin=t/260
  r(x-16,y-2,32,8,'#241c2444')
  switch(fac.kind){
    case 'woodyard':
      r(x-14,y-10,28,12,'#8d5c38');r(x-12,y-13,24,5,'#b97c4a')
      for(let i=-10;i<=8;i+=6)r(x+i,y-7,4,6,'#6a3f24')
      break
    case 'charcoal_kiln':
      r(x-11,y-14,22,16,'#635654');r(x-8,y-18,16,6,'#4d4342');r(x-3,y-6,6,8,'#ff7f3a')
      if(fac.active){const s=(t/110)%14;r(x-2+Math.sin(t/220)*2,y-22-s,5,4,'#78707899')}
      break
    case 'waterwheel':{
      r(x-14,y-12,14,14,'#9e6840');r(x-15,y-15,16,4,'#6d452c')
      const wx=x+6,wy=y-5
      ctx.save();ctx.strokeStyle='#5a3925';ctx.lineWidth=2
      ctx.beginPath();ctx.arc(wx,wy,8,0,Math.PI*2);ctx.stroke()
      for(let k=0;k<4;k++){
        const a=spin+k*Math.PI/2
        ctx.beginPath();ctx.moveTo(wx-Math.cos(a)*8,wy-Math.sin(a)*8);ctx.lineTo(wx+Math.cos(a)*8,wy+Math.sin(a)*8);ctx.stroke()
      }
      ctx.restore()
      r(x+1,y+2,11,3,'#9ee9ff')
      break
    }
    case 'windmill':
    case 'wind_farm':{
      const modern=fac.kind==='wind_farm'
      r(x-4,y-26,8,28,modern?'#e8f1f5':'#b58f65')
      r(x-6,y-2,12,4,modern?steel:'#785c42')
      const cx=x,cy=y-25,blades=modern?3:4,len=modern?15:12
      ctx.save();ctx.strokeStyle=modern?'#f7fbff':'#f4dfba';ctx.lineWidth=modern?2:3
      for(let k=0;k<blades;k++){
        const a=spin*(modern?1.4:0.8)+(k*Math.PI*2)/blades
        ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(cx+Math.cos(a)*len,cy+Math.sin(a)*len);ctx.stroke()
      }
      ctx.restore()
      r(cx-2,cy-2,4,4,modern?cyan:ink)
      break
    }
    case 'coal_shallow':
    case 'coal_deep':
    case 'uranium_mine':{
      const col=fac.kind==='uranium_mine'?'#7df56c':fac.kind==='coal_deep'?'#424959':'#5a4a42'
      r(x-13,y-5,26,8,'#2c272d');r(x-8,y-22,3,22,col);r(x+5,y-22,3,22,col)
      r(x-10,y-24,20,4,col);r(x-2,y-20+(Math.sin(t/200)*4),4,6,gold)
      if(fac.kind==='uranium_mine')r(x-2,y-27,4,3,'#7dff6a')
      break
    }
    case 'oil_rig':{
      const nod=Math.round(Math.sin(t/260)*4)
      r(x-14,y-8,10,10,'#3b424d');r(x-13,y-10,8,3,steel)
      r(x+2,y-20,4,22,'#2f343d');r(x-6,y-19+nod,18,3,'#d96c35')
      r(x+9,y-18+nod,3,16-nod,'#22262e')
      break
    }
    case 'refinery':
    case 'thermal_plant':{
      r(x-28,y-24,36,26,ink);r(x-26,y-23,32,24,'#6c5754');r(x-26,y-26,32,4,steel)
      r(x+10,y-42,10,44,ink);r(x+11,y-41,8,42,'#7c3d35');r(x+11,y-35,8,3,cream);r(x+11,y-24,8,3,cream)
      if(fac.kind==='refinery'){r(x-20,y-36,12,12,'#b8c4cc');r(x-16,y-44,4,8,'#ff8a30')}
      if(fac.active){
        for(let j=0;j<3;j++){
          const s=(t/95+j*8)%26
          r(x+12+s*0.25,y-46-s,8,6,'#4e495299')
        }
      }
      break
    }
    case 'hydro_dam':
      r(x-34,y-26,68,28,ink);r(x-32,y-25,64,26,'#9ea8b0');r(x-32,y-25,64,5,'#cfd8df')
      for(let i=-22;i<=18;i+=10)r(x+i,y-18,6,20,((Math.floor(t/140)+i)%2)?'#68c7e8':'#c9f6ff')
      break
    case 'solar_farm':
      for(let row=0;row<2;row++)for(let i=-28;i<=16;i+=14){
        const py=y-22+row*12
        r(x+i,py,12,10,ink);r(x+i+1,py+1,10,8,'#245a9e')
        r(x+i+2,py+2,6,2,night?'#416fa8':'#9ae9ff')
      }
      break
    case 'tidal_plant':
      r(x-28,y-16,56,18,ink);r(x-26,y-15,52,16,'#507a8e');r(x-24,y-17,48,3,'#9be6f5')
      r(x-18+Math.round(Math.sin(t/220)*6),y+2,36,4,'#79ecff')
      break
    case 'geothermal':
      r(x-24,y-22,22,24,ink);r(x-22,y-21,18,22,'#8d98a1')
      r(x+2,y-30,22,32,ink);r(x+4,y-29,18,30,'#778691')
      for(let j=0;j<2;j++){
        const s=(t/100+j*9)%22
        r(x+8,y-34-s,10,6,'#eaf8ffaa')
      }
      break
    case 'nuclear_plant':{
      for(const dx of [-24,8]){
        r(x+dx,y-38,18,40,ink);r(x+dx+2,y-37,14,38,'#c2ccd4');r(x+dx+3,y-40,12,4,'#e4edf2')
        if(fac.active){const s=(t/120+dx)%22;r(x+dx+3,y-45-s,11,6,'#f4fbffaa')}
      }
      r(x-8,y-22,16,24,ink);r(x-6,y-21,12,22,'#7b8b99')
      break
    }
    case 'battery_station':
      r(x-24,y-16,48,18,ink);r(x-22,y-15,44,16,'#3e4d5c');r(x-19,y-12,38,10,'#dce8f0')
      r(x-16,y-9,Math.round(32*(0.4+0.6*Math.abs(Math.sin(t/600)))),4,'#46e08c')
      break
    case 'fusion_plant':
    case 'crystal_reactor':{
      const glow=fac.kind==='crystal_reactor'?'#b97aff':cyan
      r(x-28,y-26,56,28,ink);r(x-26,y-25,52,26,'#d6e6f2');r(x-18,y-36,36,12,'#8ea4b8')
      ctx.save();ctx.strokeStyle=glow;ctx.lineWidth=2.5
      ctx.beginPath();ctx.arc(x,y-18,12+Math.sin(t/220)*2.5,0,Math.PI*2);ctx.stroke()
      ctx.restore()
      r(x-6,y-24,12,12,glow)
      break
    }
    case 'orbital_receiver':
    case 'antimatter_core':{
      const glow=fac.kind==='antimatter_core'?'#ff80ec':cyan
      r(x-30,y-18,60,20,ink);r(x-28,y-17,56,18,'#dbe8f5');r(x-16,y-30,32,14,'#5d7694')
      ctx.save();ctx.fillStyle=fac.kind==='antimatter_core'?'rgba(255,128,236,0.32)':'rgba(104,235,255,0.28)'
      ctx.fillRect(x-4,y-82,8,56)
      ctx.strokeStyle=glow;ctx.lineWidth=2
      ctx.beginPath();ctx.ellipse(x,y-30,22,7,0,0,Math.PI*2);ctx.stroke()
      ctx.restore()
      break
    }
  }
  if(fac.hp<100)drawBar(r,x,y-30,22,fac.hp/100,fac.hp>50?gold:crimson)
}

function drawAgroZone(ctx:Ctx,r:Brush,z:AgroZone,t:number,season:number){
  const x=X(z.p),y=Y(z.p)
  if(z.kind==='farm_belt'){
    // Broad irrigated agricultural belt (76x42px) proportional to real farmland
    const cropCol=season===3?'#d7e8ee':season===2?'#e0b44c':'#78b84a'
    r(x-38,y-22,76,42,'#8d5b37')
    for(let dy=-18;dy<=12;dy+=6){
      r(x-35,y+dy,70,4,'#6b4328')
      r(x-34,y+dy-1,68,2,cropCol)
    }
    r(x-38,y+16,76,4,'#58b8d6')
    r(x-34,y-30,16,12,'#b55d3b');r(x-35,y-32,18,4,'#703827')
  }else if(z.kind==='pasture'){
    // Wide fenced ranch (76x42px) with barn & grazing herd
    r(x-38,y-22,76,42,'#7eb153')
    r(x-38,y-22,76,3,'#9c6b42');r(x-38,y+18,76,3,'#9c6b42')
    r(x-38,y-22,3,42,'#9c6b42');r(x+35,y-22,3,42,'#9c6b42')
    r(x-34,y-32,22,16,'#b34c3a');r(x-36,y-35,26,4,'#7a3126');r(x-26,y-24,6,8,'#4f2d24')
    for(let i=0;i<Math.min(5,Math.ceil((z.livestock??16)/5));i++){
      const ax=x-14+(i%3)*18+Math.round(Math.sin(t/500+i*2+z.id)*4)
      const ay=y-8+Math.floor(i/3)*14
      r(ax-4,ay-2,8,5,i%2?'#f7f3e8':'#8a5c3c');r(ax+3,ay-4,3,3,ink)
    }
  }else if(z.kind==='greenhouse'){
    for(const dx of [-28,4]){
      r(x+dx,y-24,24,26,ink);r(x+dx+2,y-22,20,22,'#a9e8f0')
      r(x+dx+3,y-15,18,5,'#60b858');r(x+dx+3,y-7,18,5,'#7dd465')
      r(x+dx+2,y-22,20,3,'#ebffff')
    }
  }else if(z.kind==='vertical_farm'){
    r(x-22,y-54,44,56,ink);r(x-20,y-52,40,52,'#8ccfe0')
    for(let dy=-46;dy<=-6;dy+=10){
      r(x-18,y+dy,36,4,'#58d66b');r(x-18,y+dy-2,36,2,'#f28cff')
    }
  }else if(z.kind==='processing_park'){
    r(x-30,y-26,38,28,ink);r(x-28,y-25,34,26,'#917c6e');r(x-28,y-29,34,5,'#57636e')
    r(x+12,y-36,16,38,ink);r(x+14,y-35,12,36,'#c7d0d6');r(x+14,y-38,12,4,steel)
    const s=(t/120)%18;r(x-18,y-34-s,7,5,'#77757f88')
  }else{
    r(x-28,y-22,56,24,ink);r(x-26,y-21,52,22,'#dceaf2')
    for(const dx of [-16,2]){
      ctx.save();ctx.fillStyle='#55e0d4';ctx.beginPath();ctx.arc(x+dx+7,y-14,9,0,Math.PI*2);ctx.fill();ctx.restore()
    }
  }
  if(z.hp<100)drawBar(r,x,y-36,32,z.hp/100,gold)
}

function drawPrison(ctx:Ctx,r:Brush,pr:PrisonState,t:number,night:boolean){
  const x=X(pr.p),y=Y(pr.p)
  r(x-30,y-2,60,10,'#201a2455')
  if(pr.era===0){
    r(x-22,y-18,44,20,'#7c5638')
    for(let dx=-20;dx<=20;dx+=5)r(x+dx,y-22,2,24,'#523724')
  }else if(pr.era<=2){
    r(x-26,y-26,52,28,ink);r(x-24,y-25,48,26,'#6e727a')
    r(x-28,y-32,12,34,'#585c63');r(x+16,y-32,12,34,'#585c63')
    for(const wx of [-10,4]){r(x+wx,y-19,7,9,ink);r(x+wx+3,y-19,1,9,'#9fa6b0')}
    if(night){r(x-24,y-35,4,4,'#ffaa3b');r(x+20,y-35,4,4,'#ffaa3b')}
  }else if(pr.era===3){
    r(x-28,y-28,56,30,ink);r(x-26,y-27,52,28,'#9c4d41');r(x-28,y-30,56,3,'#b8c2cc')
    r(x+18,y-44,10,46,'#6a737d');r(x-8,y-16,16,12,ink)
    if(night){
      ctx.save();ctx.fillStyle='rgba(255,244,170,0.22)'
      ctx.beginPath();ctx.moveTo(x+23,y-42);ctx.lineTo(x+23+Math.sin(t/500)*34,y+12);ctx.lineTo(x+7+Math.sin(t/500)*34,y+12);ctx.closePath();ctx.fill();ctx.restore()
    }
  }else if(pr.era===4){
    r(x-30,y-30,60,32,ink);r(x-28,y-29,56,30,'#a8b3bd');r(x-26,y-32,52,4,steel)
    for(let i=-20;i<=16;i+=9)r(x+i,y-21,6,8,pr.powerLost?'#40383e':night?'#a4ebff':'#53748a')
    r(x-30,y-34,60,3,pr.powerLost?(Math.floor(t/200)%2?crimson:'#552020'):cyan)
  }else{
    r(x-22,y-44,44,46,ink);r(x-20,y-42,40,42,'#e2eef7');r(x-14,y-36,28,32,'#6084a6')
    ctx.save();ctx.strokeStyle=pr.powerLost?'rgba(255,80,80,0.75)':'rgba(104,235,255,0.65)';ctx.lineWidth=2.5
    ctx.strokeRect(x-26,y-46,52,48);ctx.restore()
  }
  if(pr.inmates+pr.lifeInmates>0){
    r(x-14,y-48,28,8,ink);r(x-13,y-47,26,6,pr.powerLost?crimson:'#46596e')
  }
}

function drawGangHideout(r:Brush,g:GangHideout,t:number){
  if(!g.discovered||g.members<=0)return
  const x=X(g.p),y=Y(g.p)
  r(x-15,y-2,30,7,'#1d131a55')
  if(g.era<=2){
    r(x-14,y-12,14,14,'#593836');r(x+1,y-10,12,12,'#4a3731')
    r(x-16,y-14,18,3,'#382224');r(x-2,y-4,4,4,'#ff8a3d')
    const s=(t/105)%12;r(x-1,y-10-s,4,4,'#4d444d88')
  }else if(g.era<=4){
    r(x-15,y-15,30,17,'#49444d');r(x-14,y-17,28,3,'#2f2a33')
    r(x-9,y-11,18,4,Math.floor(t/300)%2?'#ff3e6c':'#ffaa3b')
  }else{
    r(x-15,y-16,30,18,'#2c273d');r(x-13,y-14,26,14,'#3c3259')
    r(x-10,y-12,20,2,'#ff4dff');r(x-6,y-6,12,2,cyan)
  }
  r(x-1,y-25,2,10,ink);r(x+1,y-25,8,5,crimson)
  if(g.hp<100)drawBar(r,x,y-29,22,g.hp/100,crimson)
}

function drawEnergyLinks(ctx:Ctx,r:Brush,civ:CivState,map:Network,visible:(p:number)=>boolean,t:number){
  for(const e of civ.energyLinks){
    const route=map.links[e.link]?.route
    if(!route?.length)continue
    ctx.save()
    ctx.strokeStyle=e.broken?'#7d2922':e.kind==='power'?'#ffd45e':'#596773'
    ctx.lineWidth=e.kind==='power'?1.6:2.4
    if(e.broken)ctx.setLineDash([4,4])
    let started=false
    ctx.beginPath()
    for(let i=0;i<route.length;i+=4){
      const p=route[i]
      if(!visible(p))continue
      const x=X(p),y=Y(p)-(e.kind==='power'?16:2)
      if(!started){ctx.moveTo(x,y);started=true}else ctx.lineTo(x,y)
    }
    ctx.stroke()
    ctx.restore()
    for(let i=0;i<route.length;i+=12){
      const p=route[i]
      if(!visible(p))continue
      const x=X(p),y=Y(p)
      if(e.kind==='power'){
        r(x-2,y-18,4,19,steel);r(x-6,y-16,12,2,steel)
        if(!e.broken&&e.flow>0&&((Math.floor(t/180)+i)%3===0))r(x-1,y-17,3,3,cyan)
        if(e.broken&&((Math.floor(t/160)+i)%2===0))r(x-2,y-18,4,4,crimson)
      }else{
        r(x-3,y-4,6,5,'#45515c');r(x-2,y-5,4,2,e.broken?crimson:'#c28b40')
      }
    }
  }
}

type Facing='side'|'front'|'back'
type MarchArt={kind:FieldUnit['kind'];face:Facing;step:number;era:TechEra}
const coats={
  patrol:['#225399','#5598e4'],army:['#475543','#97ac64'],adventurer:['#26675c','#4eb590'],
  caravan:['#9b502d','#eca34a'],refugee:['#764468','#bc81a2'],bandit:['#652838','#d64635']
}

function marcher(r:Brush,x:number,y:number,art:MarchArt,riding=false){
  const {kind,face,step}=art
  if(kind==='monster_raid')return
  const [coat,trim]=coats[kind],side=face==='side',back=face==='back'
  const swing=riding?0:Math.round(step*2),skin='#ffc997'
  if(!riding){
    r(x-5,y,10,2,'#20182d55')
    for(const d of [-1,1]){
      const foot=x+2*d-1+(side?swing*d:0)
      const lift=step*d>.3?1:0
      r(foot,y-4-lift,2,4,ink);r(foot,y-1-lift,3,2,ink)
      r(foot,y-4-lift,2,2,coat)
    }
  }
  y-=Math.round(Math.abs(step))
  r(x-4,y-11,9,8,ink);r(x-3,y-10,7,5,coat);r(x-3,y-10,7,2,trim)
  if(!back){
    r(x,y-10,1,5,ink);r(x+1,y-5,2,1,gold)
    if(kind==='patrol'){r(x+2,y-9,2,2,gold);r(x+2,y-7,1,1,cream)}
  }
  const arm=x-4+swing
  r(arm-1,y-9,4,5,ink);r(arm,y-9,2,3,coat);r(arm,y-6,2,1,trim);r(arm,y-5,2,1,skin)
  r(x+4-swing,y-9,2,4,coat);r(x+4-swing,y-6,2,2,skin)
  r(x-4,y-17,9,6,ink);r(x-3,y-16,7,5,'#743d2f')
  if(!back){
    const cheek=x+(side?-1:-3)
    r(cheek,y-15,side?6:7,4,skin);r(x+3,y-14,1,2,ink)
    if(!side)r(x-2,y-14,1,2,ink)
    r(x+(side?1:-2),y-12,2,1,'#e99478')
  }
  headwear(r,x,y,art)
}

function headwear(r:Brush,x:number,y:number,art:MarchArt){
  const {kind,face,era}=art,side=face==='side',back=face==='back'
  if(kind==='monster_raid')return
  const [coat,trim]=coats[kind]
  if(kind==='patrol'||kind==='army'){
    const cap=kind==='patrol'
    r(x-4,y-19,9,4,ink);r(x-5,y-18,11,3,ink)
    r(x-4,y-18,9,2,coat);r(x-3,y-19,7,2,trim)
    if(cap){
      r(x-4,y-16,9,1,era<2?gold:'#b2dcff')
      if(!back){r(x+(side?1:-3),y-15,6,1,ink);r(x+(side?2:0),y-18,2,2,gold)}
      r(x-5,y-7,2,5,ink);r(x-5,y-8,1,1,steel)
    }else{
      r(x-5,y-16,11,1,'#677346');r(x-5,y-10,2,9,'#6b4126')
      r(x-5,y-14,2,6,steel)
    }
  }else if(kind==='bandit'){
    r(x-5,y-18,10,3,coat);r(x-4,y-18,8,1,trim);r(x-7,y-16,3,2,trim)
    r(x-3,y-12,8,3,ink);r(x-2,y-11,6,1,trim)
  }else if(kind==='adventurer'||kind==='caravan'){
    r(x-3,y-19,7,4,'#986136');r(x-2,y-19,5,2,'#e5aa52')
    r(x-6,y-16,13,2,ink);r(x-5,y-16,11,1,kind==='caravan'?gold:'#df9241')
    if(kind==='adventurer'){r(x-4,y-20,1,4,cream);r(x-5,y-21,2,2,crimson);r(x+5,y-11,1,12,'#723724')}
  }else{
    r(x-4,y-18,9,3,trim);r(x-5,y-17,2,7,coat);r(x-4,y-11,9,2,'#f4c884')
  }
  if((side||back)&&(kind==='refugee'||kind==='caravan'||kind==='adventurer')){
    const pack=x-(side?7:3)
    r(pack,y-10,6,7,ink);r(pack+1,y-9,4,5,'#bb6c39')
    r(pack,y-11,6,2,'#f4d491');r(pack+2,y-11,1,5,'#80533a')
  }
}

function mounted(r:Brush,art:MarchArt){
  const {face,step,kind}=art,side=face==='side',swing=Math.round(step*2)
  const chestnut='#af6039',mane='#492937'
  r(-10,0,21,3,'#20182d55')
  for(const d of [-1,1]){
    const leg=d*(side?6:3)-1,hoof=leg+(side?d*swing:0),lift=step*d>.3?2:0
    r(leg,-7,3,4,chestnut);r(hoof,-5-lift,3,5,mane);r(hoof,-3-lift,3,2,cream);r(hoof,-1-lift,3,2,ink)
  }
  const width=side?8:6
  r(-width,-12,2*width+1,7,mane);r(1-width,-13,2*width-1,7,chestnut)
  r(-width+1,-12,2*width-2,2,'#df9356')
  if(side){r(-10,-12,3,7,mane);r(-11,-8+swing,2,6,mane)}
  if(face==='back')r(-1,-10,3,9,mane)
  r(-5,-14,10,7,ink);r(-4,-13,8,5,kind==='patrol'?'#2561ad':'#b44735');r(-3,-9,6,1,gold)
  marcher(r,-1,-9,art,true)
  if(face==='back')return
  const head=side?8:0,top=side?-19:-15
  r(head-3,top+3,6,9,mane);r(head-2,top+3,5,8,chestnut)
  r(head-2,top-2,2,4,mane);r(head+2,top-2,2,4,mane)
  r(head-3,top,8,6,mane);r(head-2,top+1,6,5,chestnut)
  r(head+2,top+2,1,2,ink);r(head,top+1,1,5,cream)
  if(!side)r(head-2,top+2,1,2,ink)
  const nose=head+(side?2:-2)
  r(nose,top+4,6,4,mane);r(nose+1,top+5,4,2,'#e4b185');r(nose+4,top+5,1,1,ink)
  r(nose,top+4,6,1,crimson)
}

function vehicle(r:Brush,u:FieldUnit,art:MarchArt,t:number){
  const {face,step}=art,side=face==='side',back=face==='back'
  const police=u.kind==='patrol',army=u.kind==='army',van=u.kind==='caravan'||u.kind==='refugee'
  const paint=police?'#24559d':army?'#536542':u.kind==='bandit'?'#83343a':van?'#ad602e':'#317166'
  const roof=police?'#edf7ff':army?'#93a572':van?'#f6c270':'#545369'
  const a=side?12:8
  r(-a-1,0,2*a+2,3,'#20182d55')
  r(-a,-9,2*a+1,9,ink);r(1-a,-10,2*a-1,9,paint)
  r(-a+1,-6,2*a-1,2,police?cream:roof)
  const cab=side&&van?3:-6,span=side&&van?7:13
  r(cab-1,-14,span+2,6,ink);r(cab,-15,span,2,roof)
  r(cab,-13,span,4,'#37617c');r(cab,-13,span-1,2,'#9ad9ec');r(cab+1,-12,2,2,cream)
  if(side){
    r(cab+Math.floor(span/2),-13,1,5,ink)
    r(-a,-7,2,2,crimson);r(a-2,-8,3,2,cream)
    if(police){r(-1,-8,3,3,gold);r(0,-5,1,1,gold)}
    if(van){
      r(-11,-16,13,9,ink);r(-10,-15,11,7,roof)
      for(const x of [-8,-3])r(x,-15,1,7,paint)
    }
  }else{
    r(-6,-9,13,3,back&&van?roof:paint);r(-3,-5,7,2,ink)
    for(const d of [-1,1])r(d*6-1,-5,3,2,back?crimson:cream)
    r(-6,-2,13,1,steel)
  }
  for(const d of [-1,1]){
    const wheel=d*(a-4)
    r(wheel-2,-3,5,5,ink);r(wheel-3,-2,7,3,ink);r(wheel-1,-2,3,3,steel)
    r(wheel+Math.round(step),-1,1,1,cream)
  }
  if(police){
    const flash=Math.floor(t/230)%2
    r(-4,-18,9,3,ink);r(-3,-17,3,2,flash?crimson:'#ff987a');r(1,-17,3,2,flash?cyan:'#3463cc')
  }else if(army){
    r(-4,-18,8,5,paint);r(-3,-19,6,2,roof);r(3,-17,side?11:3,2,ink)
  }
}

function scout(r:Brush,t:number,riding:boolean){
  const h=Math.round(Math.sin(t/290)*2)-(riding?36:28),flap=Math.floor(t/70)%2
  r(-6,h,13,2,ink);r(-3,h-1,7,5,ink);r(-2,h,5,2,cream);r(0,h+2,1,1,cyan)
  for(const d of [-1,1]){
    r(d*6-1,h-2,3,4,steel);r(d*6-3+flap,h-3,7-flap*2,1,ink)
  }
}

function drawFieldUnit(scene:{ctx:Ctx;r:Brush;w:World;t:number},u:FieldUnit,pose:ReturnType<typeof fieldPose>){
  const {ctx,r,w,t}=scene,{a,b,f,moving}=pose
  const ax=X(a),ay=Y(a),dx=X(b)-ax,dy=Y(b)-ay
  const x=Math.round(ax+dx*f),y=Math.round(ay+dy*f)
  if(u.kind==='monster_raid'){
    const group=w.abyss?.groups.find(g=>g.id===u.targetId)
    const clade=cladeOrder.find(c=>c===u.clade)??'behemoth'
    drawMonster(ctx,r,group??{clade,tier:1,traits:[],pop:u.armed},x,y-4,moving?t:0)
    return
  }
  const local:Brush=(px,py,width,height,color)=>r(x+(dx<0?1-px-width:px),y+py,width,height,color)
  const step=moving&&t?Math.sin(t/110+u.id):0
  const art:MarchArt={kind:u.kind,face:dx?'side':dy<0?'back':'front',step,era:u.era}
  const transport=u.vehicles>0&&u.fuel>0
  if(transport){
    if(u.era<=2)mounted(local,art)
    else vehicle(local,u,art,t)
  }else{
    const n=Math.max(1,Math.min(u.kind==='patrol'||u.kind==='army'?3:2,u.armed))
    if(n>=2)marcher(local,n===3?-11:-6,-4,{...art,step:-step})
    if(n===3)marcher(local,11,-4,art)
    marcher(local,n===2?6:0,n>1?3:0,art)
  }
  if(u.drone&&transport)scout(local,t,u.era<=2)
  if(u.prisoners){
    local(12,-19,7,1,ink)
    for(const at of [11,16]){
      local(at,-20,4,4,ink);local(at+1,-19,2,2,gold)
    }
  }
}

function drawLiveBattle(ctx:Ctx,r:Brush,b:LiveBattle,t:number){
  const x=X(b.p),y=Y(b.p)
  const phase=(t/140+b.id)%1
  const pulse=0.5+0.5*Math.sin(t/130+b.id)
  ctx.save()
  if(b.era<=1){
    ctx.strokeStyle='#f5dfa8';ctx.lineWidth=1.6
    for(let i=0;i<3;i++){
      const p=((t/220+i*0.33)%1)
      const ax=x-24+p*48,ay=y-8-Math.sin(p*Math.PI)*18
      ctx.beginPath();ctx.moveTo(ax-4,ay+1);ctx.lineTo(ax+4,ay-1);ctx.stroke()
    }
    r(x-3+Math.sin(t/80)*6,y-10,5,5,gold)
  }else if(b.era===2){
    const bx=x-22+phase*44,by=y-10-Math.sin(phase*Math.PI)*14
    r(bx-2,by-2,4,4,'#ff9638')
    ctx.fillStyle='rgba(220,220,225,0.45)';ctx.beginPath();ctx.arc(x-16,y-8,6+pulse*4,0,Math.PI*2);ctx.fill()
    ctx.fillStyle='rgba(255,120,40,0.55)';ctx.beginPath();ctx.arc(x+14,y-8,5+pulse*5,0,Math.PI*2);ctx.fill()
  }else if(b.era===3){
    ctx.strokeStyle='#ffe26a';ctx.lineWidth=2
    for(let i=0;i<3;i++){
      const px=x-24+((t/120+i*0.33)%1)*48
      ctx.beginPath();ctx.moveTo(px,y-10+i*3);ctx.lineTo(px+8,y-10+i*3);ctx.stroke()
    }
    ctx.fillStyle='rgba(255,95,35,0.6)';ctx.beginPath();ctx.arc(x+12,y-9,7+pulse*6,0,Math.PI*2);ctx.fill()
    ctx.fillStyle='rgba(55,50,58,0.45)';ctx.beginPath();ctx.arc(x+10,y-18-pulse*6,7,0,Math.PI*2);ctx.fill()
  }else if(b.era===4){
    ctx.strokeStyle='rgba(88,240,165,0.5)';ctx.lineWidth=1.4
    ctx.beginPath();ctx.arc(x,y-8,18*phase+4,0,Math.PI*2);ctx.stroke()
    const dx=x-18+phase*36,dy=y-26+phase*16
    r(dx-3,dy-2,6,3,cyan)
    ctx.strokeStyle='#ff8a47';ctx.beginPath();ctx.moveTo(dx,dy);ctx.lineTo(x+10,y-6);ctx.stroke()
  }else{
    ctx.strokeStyle=b.era===6?'#ff75f5':cyan;ctx.lineWidth=2.5
    ctx.beginPath();ctx.moveTo(x-24,y-12);ctx.lineTo(x+22,y-9);ctx.stroke()
    ctx.strokeStyle='rgba(104,235,255,0.75)';ctx.lineWidth=2
    ctx.beginPath();ctx.arc(x+16,y-10,11+pulse*3,0,Math.PI*2);ctx.stroke()
    if(b.era===6&&pulse>0.55){
      ctx.fillStyle='rgba(130,240,255,0.35)';ctx.fillRect(x-5,y-84,10,78)
    }
  }
  ctx.restore()
  drawBar(r,x,y-36,28,b.attHp/Math.max(1,b.attMax),crimson)
  drawBar(r,x,y-31,28,b.defHp/Math.max(1,b.defMax),'#4ac2ff')
}

export function drawPetPersonalVehicle(r:Brush,vehicleId:string,x:number,y:number,left:boolean,t:number){
  const bob=Math.sin(t/120)*1.4,dir=left?-1:1
  r(x-13,y+6,26,5,'#201b2444')
  switch(vehicleId){
    case 'canoe':
      r(x-14,y-1+bob,28,7,'#945e36');r(x-11,y-3+bob,22,4,'#be844f')
      break
    case 'wagon':
      r(x-13,y-8+bob,26,11,'#a86c3d');r(x-10,y-13+bob,20,6,cream)
      r(x-10,y+3,5,5,ink);r(x+5,y+3,5,5,ink)
      break
    case 'bicycle':
      r(x-11,y+1,6,6,ink);r(x+5,y+1,6,6,ink);r(x-8,y-4,16,3,'#d94f3d')
      break
    case 'motorbike':
      r(x-12,y-4+bob,24,8,'#c74838');r(x-11,y+3,6,6,ink);r(x+5,y+3,6,6,ink);r(x+dir*9,y-6+bob,4,3,gold)
      break
    case 'ev_pickup':
      r(x-14,y-7+bob,28,11,'#3a82b8');r(x-6,y-11+bob,14,5,'#b9ecff')
      r(x-11,y+3,6,6,ink);r(x+5,y+3,6,6,ink);r(x+dir*12,y-4+bob,3,3,cyan)
      break
    case 'hoverbike':
      r(x-14,y-7+bob*1.4,28,7,'#e4f1fa');r(x-10,y+1+bob,20,2,cyan);r(x+dir*10,y-6+bob,4,3,'#ff77d9')
      break
    case 'shuttle':
      r(x-16,y-10+bob*1.5,32,10,'#ecf6ff');r(x-8,y-13+bob*1.5,16,4,'#7ae8ff')
      r(x-12,y+1+bob,24,3,cyan)
      break
  }
}

export function drawPetPersonalGear(r:Brush,gearEra:TechEra,x:number,y:number,left:boolean){
  if(gearEra===0)return
  const side=left?-15:13
  if(gearEra<=1){
    r(x+side,y-22,2,14,'#cfd8e3');r(x+side-2,y-12,6,2,gold)
  }else if(gearEra<=4){
    r(x+side-(left?6:0),y-16,9,3,'#3c4552');r(x+side+(left?-5:7),y-16,2,2,gearEra===4?cyan:gold)
  }else{
    r(x+side-(left?6:0),y-17,10,3,'#e6f4ff');r(x+side+(left?-7:8),y-17,4,3,gearEra===6?'#ff75f5':cyan)
  }
}

const chaosDomainColors:Record<string,string>={
  grid:'#63e6ff',supply:'#f2b857',market:'#ffd866',tech:'#5ef5b5',
  order:'#ff6b7a',route:'#b494ff',geo:'#ff8f5c',ecology:'#9ce870'
}

function drawButterflyChains(ctx:Ctx,r:Brush,civ:CivState,visible:(p:number)=>boolean,t:number){
  const ch=civ.chaos
  if(!ch?.chains.length)return
  for(const chain of ch.chains){
    const last=chain.steps[chain.steps.length-1]
    if(!last||!visible(last.p))continue
    const col=chaosDomainColors[last.domain]??'#ff70a6'
    const lx=X(last.p),ly=Y(last.p)-14
    const pulse=(t/900+chain.id*0.37)%1
    ctx.save()
    ctx.strokeStyle=col
    ctx.lineWidth=1.5
    ctx.globalAlpha=(1-pulse)*0.75
    ctx.beginPath()
    ctx.arc(lx,ly,8+pulse*22,0,Math.PI*2)
    ctx.stroke()
    if(chain.steps.length>=2){
      const prev=chain.steps[chain.steps.length-2]
      if(visible(prev.p)&&prev.p!==last.p){
        ctx.globalAlpha=0.45
        ctx.setLineDash([4,4])
        ctx.beginPath()
        ctx.moveTo(X(prev.p),Y(prev.p)-14)
        ctx.lineTo(lx,ly)
        ctx.stroke()
      }
    }
    ctx.restore()
    const flap=Math.sin(t/140+chain.id)>0?1:0
    r(lx-4,ly-3-flap,3,3,col);r(lx+1,ly-3-flap,3,3,col)
    r(lx-3,ly,2,2,col);r(lx+1,ly,2,2,col)
    r(lx-1,ly-3,2,5,ink)
  }
}

export function drawCivLayer(ctx:Ctx,r:Brush,w:World,map:Network,visible:(p:number)=>boolean,t:number,night:boolean,season:number){
  const civ=w.civ
  if(!civ)return
  drawEnergyLinks(ctx,r,civ,map,visible,t)
  for(const z of civ.zones)if(visible(z.p))drawAgroZone(ctx,r,z,t,season)
  for(const fac of civ.facilities)if(visible(fac.p))drawEnergyFacility(ctx,r,fac,t,night)
  for(const tc of civ.towns)if(visible(tc.gov.prison.p))drawPrison(ctx,r,tc.gov.prison,t,night)
  for(const g of civ.gangs)if(visible(g.p))drawGangHideout(r,g,t)
  const scene={ctx,r,w,t}
  for(const u of civ.units){
    const pose=fieldPose(map,u,w.time,w)
    if(visible(pose.f<.5?pose.a:pose.b))drawFieldUnit(scene,u,pose)
  }
  for(const b of civ.battles)if(b.status==='active'&&visible(b.p))drawLiveBattle(ctx,r,b,t)
  drawButterflyChains(ctx,r,civ,visible,t)
}
