import type {World} from './companionWorld'
import type {Network} from './worldCivilization'
import {X,Y,type Brush} from './worldScenery'
import type {TechEra} from './worldAbyssData'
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
      r(x-16,y-16,20,18,'#6c5754');r(x-14,y-18,16,3,steel)
      r(x+6,y-28,6,30,'#7c3d35');r(x+6,y-24,6,3,cream);r(x+6,y-16,6,3,cream)
      if(fac.active){
        for(let j=0;j<3;j++){
          const s=(t/95+j*8)%22
          r(x+7+s*0.25,y-32-s,6,5,'#4e495299')
        }
      }
      break
    }
    case 'hydro_dam':
      r(x-18,y-16,36,18,'#9ea8b0');r(x-16,y-14,32,4,'#cfd8df')
      for(let i=-10;i<=8;i+=6)r(x+i,y-10,4,12,((Math.floor(t/140)+i)%2)?'#68c7e8':'#c9f6ff')
      break
    case 'solar_farm':
      for(let i=-14;i<=6;i+=10){
        r(x+i,y-10,9,10,ink);r(x+i+1,y-9,7,8,'#245a9e')
        r(x+i+2,y-8,3,2,night?'#416fa8':'#9ae9ff')
      }
      break
    case 'tidal_plant':
      r(x-16,y-10,32,12,'#507a8e');r(x-14,y-12,28,3,'#9be6f5')
      r(x-10+Math.round(Math.sin(t/220)*4),y+1,20,3,'#79ecff')
      break
    case 'geothermal':
      r(x-14,y-14,12,16,'#8d98a1');r(x+2,y-18,12,20,'#778691')
      for(let j=0;j<2;j++){
        const s=(t/100+j*9)%18
        r(x+5,y-22-s,7,5,'#eaf8ffaa')
      }
      break
    case 'nuclear_plant':{
      for(const dx of [-11,5]){
        r(x+dx,y-22,12,24,'#c2ccd4');r(x+dx+2,y-24,8,4,'#e4edf2')
        if(fac.active){const s=(t/120+dx)%18;r(x+dx+2,y-28-s,8,5,'#f4fbffaa')}
      }
      r(x-4,y-12,8,12,'#7b8b99')
      break
    }
    case 'battery_station':
      r(x-15,y-11,30,13,'#3e4d5c');r(x-13,y-9,26,9,'#dce8f0')
      r(x-10,y-6,Math.round(20*(0.4+0.6*Math.abs(Math.sin(t/600)))),3,'#46e08c')
      break
    case 'fusion_plant':
    case 'crystal_reactor':{
      const glow=fac.kind==='crystal_reactor'?'#b97aff':cyan
      r(x-14,y-16,28,18,'#d6e6f2');r(x-10,y-22,20,8,'#8ea4b8')
      ctx.save();ctx.strokeStyle=glow;ctx.lineWidth=2
      ctx.beginPath();ctx.arc(x,y-11,8+Math.sin(t/220)*2,0,Math.PI*2);ctx.stroke()
      ctx.restore()
      r(x-4,y-15,8,8,glow)
      break
    }
    case 'orbital_receiver':
    case 'antimatter_core':{
      const glow=fac.kind==='antimatter_core'?'#ff80ec':cyan
      r(x-16,y-10,32,12,'#dbe8f5');r(x-10,y-18,20,10,'#5d7694')
      ctx.save();ctx.fillStyle=fac.kind==='antimatter_core'?'rgba(255,128,236,0.28)':'rgba(104,235,255,0.25)'
      ctx.fillRect(x-3,y-62,6,46)
      ctx.strokeStyle=glow;ctx.lineWidth=1.5
      ctx.beginPath();ctx.ellipse(x,y-18,14,5,0,0,Math.PI*2);ctx.stroke()
      ctx.restore()
      break
    }
  }
  if(fac.hp<100)drawBar(r,x,y-30,22,fac.hp/100,fac.hp>50?gold:crimson)
}

function drawAgroZone(ctx:Ctx,r:Brush,z:AgroZone,t:number,season:number){
  const x=X(z.p),y=Y(z.p)
  if(z.kind==='farm_belt'){
    const cropCol=season===3?'#d7e8ee':season===2?'#e0b44c':'#78b84a'
    r(x-20,y-12,40,22,'#8d5b37')
    for(let dy=-9;dy<=6;dy+=5){
      r(x-18,y+dy,36,3,'#6b4328')
      r(x-17,y+dy-1,34,2,cropCol)
    }
    r(x-20,y+8,40,3,'#58b8d6')
  }else if(z.kind==='pasture'){
    r(x-20,y-12,40,22,'#7eb153')
    r(x-20,y-12,40,2,'#9c6b42');r(x-20,y+9,40,2,'#9c6b42')
    r(x-20,y-12,2,22,'#9c6b42');r(x+18,y-12,2,22,'#9c6b42')
    r(x-18,y-16,13,9,'#b34c3a');r(x-19,y-18,15,3,'#7a3126')
    for(let i=0;i<3;i++){
      const ax=x-4+i*9+Math.round(Math.sin(t/500+i*2+z.id)*3)
      const ay=y-3+(i%2)*6
      r(ax-3,ay-2,6,4,i%2?'#f7f3e8':'#8a5c3c');r(ax+2,ay-3,2,2,ink)
    }
  }else if(z.kind==='greenhouse'){
    for(const dx of [-14,2]){
      r(x+dx,y-16,14,18,ink);r(x+dx+1,y-15,12,16,'#a9e8f0')
      r(x+dx+2,y-10,10,4,'#60b858');r(x+dx+2,y-4,10,4,'#7dd465')
      r(x+dx+1,y-15,12,2,'#ebffff')
    }
  }else if(z.kind==='vertical_farm'){
    r(x-12,y-34,24,36,'#dcebf2');r(x-10,y-32,20,32,'#8ccfe0')
    for(let dy=-28;dy<=-4;dy+=8){
      r(x-9,y+dy,18,3,'#58d66b');r(x-9,y+dy-2,18,1,'#f28cff')
    }
  }else if(z.kind==='processing_park'){
    r(x-18,y-16,24,18,'#917c6e');r(x-18,y-19,24,4,'#57636e')
    r(x+8,y-22,9,24,'#c7d0d6');r(x+8,y-24,9,3,steel)
    const s=(t/120)%14;r(x-12,y-24-s,5,4,'#77757f88')
  }else{
    r(x-16,y-14,32,16,'#dceaf2')
    for(const dx of [-10,2]){
      ctx.save();ctx.fillStyle='#55e0d4';ctx.beginPath();ctx.arc(x+dx+4,y-10,6,0,Math.PI*2);ctx.fill();ctx.restore()
    }
  }
  if(z.hp<100)drawBar(r,x,y-24,24,z.hp/100,gold)
}

function drawPrison(ctx:Ctx,r:Brush,pr:PrisonState,t:number,night:boolean){
  const x=X(pr.p),y=Y(pr.p)
  r(x-18,y-2,36,8,'#201a2455')
  if(pr.era===0){
    r(x-14,y-14,28,16,'#7c5638')
    for(let dx=-12;dx<=12;dx+=4)r(x+dx,y-17,2,19,'#523724')
  }else if(pr.era<=2){
    r(x-16,y-20,32,22,'#6e727a');r(x-18,y-24,8,26,'#585c63');r(x+10,y-24,8,26,'#585c63')
    for(const wx of [-6,3]){r(x+wx,y-15,5,7,ink);r(x+wx+2,y-15,1,7,'#9fa6b0')}
    if(night){r(x-15,y-26,3,3,'#ffaa3b');r(x+13,y-26,3,3,'#ffaa3b')}
  }else if(pr.era===3){
    r(x-18,y-20,36,22,'#9c4d41');r(x-18,y-22,36,2,'#b8c2cc')
    r(x+11,y-30,6,32,'#6a737d');r(x-5,y-14,10,8,ink)
    if(night){
      ctx.save();ctx.fillStyle='rgba(255,244,170,0.22)'
      ctx.beginPath();ctx.moveTo(x+14,y-28);ctx.lineTo(x+14+Math.sin(t/500)*28,y+10);ctx.lineTo(x+2+Math.sin(t/500)*28,y+10);ctx.closePath();ctx.fill();ctx.restore()
    }
  }else if(pr.era===4){
    r(x-18,y-22,36,24,'#a8b3bd');r(x-16,y-24,32,3,steel)
    for(let i=-12;i<=10;i+=6)r(x+i,y-16,4,6,pr.powerLost?'#40383e':night?'#a4ebff':'#53748a')
    r(x-18,y-26,36,2,pr.powerLost?(Math.floor(t/200)%2?crimson:'#552020'):cyan)
  }else{
    r(x-14,y-30,28,32,'#e2eef7');r(x-10,y-26,20,24,'#6084a6')
    ctx.save();ctx.strokeStyle=pr.powerLost?'rgba(255,80,80,0.75)':'rgba(104,235,255,0.65)';ctx.lineWidth=2
    ctx.strokeRect(x-18,y-32,36,34);ctx.restore()
  }
  if(pr.inmates+pr.lifeInmates>0){
    r(x-10,y-35,20,7,ink);r(x-9,y-34,18,5,pr.powerLost?crimson:'#46596e')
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

function drawFieldUnit(ctx:Ctx,r:Brush,u:FieldUnit,t:number){
  const x=X(u.p),y=Y(u.p),bob=Math.sin(t/150+u.id)*1.5
  const banner=u.faction==='monster'?'#8a2be2':u.faction==='gang'?crimson:u.kind==='patrol'?'#2b7fff':u.kind==='caravan'?'#e5a93b':u.kind==='refugee'?'#58b878':'#3298db'
  r(x-10,y+3,20,5,'#1d152244')

  if(u.kind==='monster_raid'){
    r(x-8,y-7+bob,16,9,'#582148');r(x-5,y-10+bob,10,5,'#873568')
    r(x+4,y-7+bob,3,3,'#ff7744');r(x-9,y-4+bob,5,4,'#3f1733')
  }else if(u.kind==='army'){
    if(u.era<=2){
      for(const dx of [-6,0,6]){
        r(x+dx-2,y-8+bob,4,9,'#3c5678');r(x+dx-1,y-11+bob,3,3,'#d9c5a0')
        r(x+dx+2,y-13+bob,1,11,steel)
      }
      if(u.era===2){r(x-11,y-4,7,5,'#3d4550');r(x-13,y-5,5,2,ink)}
    }else if(u.era===3){
      r(x-11,y-8+bob,22,9,'#4b5c47');r(x-6,y-13+bob,11,6,'#5d7357');r(x+4,y-11+bob,9,2,'#2d382c')
      r(x-10,y+1,20,3,ink)
    }else if(u.era===4){
      r(x-10,y-7+bob,20,8,'#4e6478');r(x-5,y-11+bob,10,4,steel)
      const dy=Math.sin(t/120)*3
      r(x-9,y-20+dy,6,3,cyan);r(x+5,y-22-dy,6,3,cyan)
    }else{
      r(x-7,y-15+bob,14,11,'#d4e4f2');r(x-5,y-13+bob,10,3,cyan)
      r(x-7,y-4,4,7,'#5c728a');r(x+3,y-4,4,7,'#5c728a')
      r(x+7,y-12+bob,6,3,'#ff77d9')
    }
  }else if(u.kind==='caravan'){
    if(u.era<=2){
      r(x-11,y-9+bob,18,10,'#d4b483');r(x-9,y-12+bob,14,4,cream);r(x+8,y-7+bob,5,6,'#8d5b37')
      r(x-9,y+1,4,4,ink);r(x+2,y+1,4,4,ink)
    }else if(u.era<=4){
      r(x-12,y-9+bob,24,10,u.era===4?'#d4eef7':'#c97b38');r(x+6,y-7+bob,5,5,'#7ccbe0')
      r(x-9,y+1,4,4,ink);r(x+5,y+1,4,4,ink)
    }else{
      r(x-12,y-12+bob,24,8,'#e2f0fa');r(x-9,y-6+bob,18,2,cyan)
    }
  }else if(u.kind==='patrol'){
    if(u.era>=3){
      r(x-9,y-7+bob,18,8,'#2b4c7e');r(x-5,y-10+bob,10,4,cream)
      r(x-2,y-12+bob,4,2,Math.floor(t/180)%2?crimson:'#3da9ff')
    }else{
      r(x-5,y-10+bob,5,10,'#2e548a');r(x+1,y-10+bob,5,10,'#2e548a');r(x+6,y-9+bob,3,3,gold)
    }
  }else if(u.kind==='bandit'){
    if(u.era>=3&&u.vehicles>0){
      r(x-10,y-7+bob,20,8,'#423539');r(x+4,y-10+bob,5,4,crimson)
    }else{
      r(x-6,y-9+bob,5,9,'#3a252d');r(x+1,y-9+bob,5,9,'#4f2832');r(x-5,y-12+bob,10,3,crimson)
    }
  }else if(u.kind==='refugee'){
    r(x-10,y-7+bob,12,8,'#c8a678');r(x+3,y-9+bob,4,9,'#639165');r(x+8,y-8+bob,4,8,'#8574a8')
  }else{
    r(x-6,y-10+bob,5,10,'#7b4d32');r(x+1,y-10+bob,5,10,'#466f56');r(x+6,y-12+bob,2,9,gold)
  }

  r(x-1,y-22,2,10,ink);r(x+1,y-22,7,4,banner)
  if(u.prisoners&&u.prisoners>0)r(x+9,y-22,4,4,'#f0c446')
  drawBar(r,x,y-25,18,u.strength/Math.max(1,u.maxStrength),banner)
  if(u.state==='fighting'){
    ctx.save();ctx.strokeStyle='#ffcf5c';ctx.lineWidth=1.2
    ctx.beginPath();ctx.arc(x,y-6,13+Math.sin(t/120)*2,0,Math.PI*2);ctx.stroke();ctx.restore()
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
  for(const u of civ.units)if(visible(u.p))drawFieldUnit(ctx,r,u,t)
  for(const b of civ.battles)if(b.status==='active'&&visible(b.p))drawLiveBattle(ctx,r,b,t)
  drawButterflyChains(ctx,r,civ,visible,t)
}
