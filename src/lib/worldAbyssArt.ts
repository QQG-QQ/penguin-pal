import type {World} from './companionWorld'
import type {Network} from './worldCivilization'
import {X,Y,type Brush} from './worldScenery'
import type {EvolutionTrait,MonsterClade,MonsterGroup,TechEra,TownDefense,UndergroundSite} from './worldAbyssData'

type Ctx=CanvasRenderingContext2D

export interface MonsterArtSpec {
  clade:MonsterClade
  tier:number
  traits:EvolutionTrait[]
  pop?:number
  tamed?:boolean
}

const ink='#241a29'

function px(r:Brush,cx:number,cy:number,s:number,x:number,y:number,w:number,h:number,c:string){
  r(Math.round(cx+x*s),Math.round(cy+y*s),Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s)),c)
}

export function drawMonster(ctx:Ctx,r:Brush,spec:MonsterArtSpec,x:number,y:number,t:number,baseScale=1){
  const tierScale=baseScale*(0.85+(Math.min(5,Math.max(1,spec.tier))-1)*0.18)
  const has=(tr:EvolutionTrait)=>spec.traits.includes(tr)
  const flyY=has('flight')?-6-Math.sin(t/160+x)*2.5:spec.clade==='spectral'?-3-Math.sin(t/260+x)*2:0
  const bob=Math.sin(t/280+x*0.2)*1.2
  const cy=y+flyY+bob

  ctx.save()
  ctx.fillStyle='rgba(26,18,32,0.34)'
  ctx.beginPath()
  ctx.ellipse(x,y+5*tierScale,7*tierScale,2.8*tierScale,0,0,Math.PI*2)
  ctx.fill()
  ctx.restore()

  if(has('flight')){
    const flap=Math.sin(t/110+x)*3.5
    px(r,x,cy,tierScale,-11,-5+flap,6,3,'#8a6d9c')
    px(r,x,cy,tierScale,5,-5+flap,6,3,'#8a6d9c')
    px(r,x,cy,tierScale,-10,-4+flap,4,2,'#c7b2dc')
    px(r,x,cy,tierScale,6,-4+flap,4,2,'#c7b2dc')
  }

  switch(spec.clade){
    case 'swarm':{
      const leg=Math.sin(t/90+x)>0?1:-1
      px(r,x,cy,tierScale,-6,-3,12,6,'#4d2638')
      px(r,x,cy,tierScale,-4,-4,8,4,'#7a3548')
      px(r,x,cy,tierScale,4,-3,4,4,'#381a28')
      px(r,x,cy,tierScale,6,-2,2,2,'#ff8e53')
      for(const lx of [-5,-1,3]){
        px(r,x,cy,tierScale,lx,3,2,3+leg,ink)
        px(r,x,cy,tierScale,lx,-5,1,2,'#623246')
      }
      if((spec.pop??1)>=18){
        px(r,x-9*tierScale,cy+2,tierScale*0.75,-4,-2,8,4,'#5c2b40')
        px(r,x+8*tierScale,cy+3,tierScale*0.7,-4,-2,8,4,'#6b3348')
      }
      break
    }
    case 'mineral':{
      px(r,x,cy,tierScale,-6,-6,12,10,'#464f61')
      px(r,x,cy,tierScale,-4,-9,3,5,'#64d8f2')
      px(r,x,cy,tierScale,1,-10,3,6,'#9e7bff')
      px(r,x,cy,tierScale,-5,-4,10,5,'#65728a')
      px(r,x,cy,tierScale,-2,-3,2,2,'#a6f6ff')
      px(r,x,cy,tierScale,2,-3,2,2,'#a6f6ff')
      px(r,x,cy,tierScale,-5,4,3,3,'#2f3645')
      px(r,x,cy,tierScale,2,4,3,3,'#2f3645')
      break
    }
    case 'fungal':{
      px(r,x,cy,tierScale,-3,-2,6,7,'#cbb6d9')
      px(r,x,cy,tierScale,-8,-7,16,6,'#643482')
      px(r,x,cy,tierScale,-6,-9,12,4,'#8f4bb0')
      px(r,x,cy,tierScale,-5,-7,3,2,'#70fff0')
      px(r,x,cy,tierScale,2,-8,3,2,'#ffa8eb')
      px(r,x,cy,tierScale,-1,-5,2,2,'#70fff0')
      const sway=Math.sin(t/220+x)*1.2
      px(r,x,cy,tierScale,-4+sway,4,2,3,'#503966')
      px(r,x,cy,tierScale,2-sway,4,2,3,'#503966')
      break
    }
    case 'behemoth':{
      const s=tierScale*1.28
      px(r,x,cy,s,-10,-5,20,9,'#3c2633')
      px(r,x,cy,s,-8,-8,14,5,'#692c34')
      for(let k=-6;k<=4;k+=4)px(r,x,cy,s,k,-10,2,3,'#ff742a')
      px(r,x,cy,s,7,-7,6,7,'#52242d')
      px(r,x,cy,s,10,-5,2,2,'#ffd154')
      px(r,x,cy,s,10,-1,3,2,'#f7e8d0')
      px(r,x,cy,s,-9,4,4,4,ink)
      px(r,x,cy,s,4,4,4,4,ink)
      break
    }
    case 'spectral':{
      ctx.save()
      ctx.globalAlpha=0.78
      px(r,x,cy,tierScale,-5,-7,10,9,'#384e8c')
      px(r,x,cy,tierScale,-4,-6,8,6,'#6ba5ff')
      px(r,x,cy,tierScale,-2,-4,2,2,'#e8ffff')
      px(r,x,cy,tierScale,1,-4,2,2,'#e8ffff')
      for(let k=-5;k<=3;k+=3)px(r,x,cy,tierScale,k,2,2,3+Math.sin(t/150+k),'#4d78cf')
      ctx.restore()
      break
    }
    case 'sapient':{
      px(r,x,cy,tierScale,-4,-10,8,5,'#353a52')
      px(r,x,cy,tierScale,-2,-8,2,2,'#82f4d8')
      px(r,x,cy,tierScale,1,-8,2,2,'#82f4d8')
      px(r,x,cy,tierScale,-5,-5,10,8,'#4d3b66')
      px(r,x,cy,tierScale,-3,-4,6,6,'#6f568f')
      px(r,x,cy,tierScale,-4,3,3,4,ink)
      px(r,x,cy,tierScale,1,3,3,4,ink)
      break
    }
  }

  if(has('carapace'))px(r,x,cy,tierScale,-5,-5,10,2,'#d4b46a')
  if(has('aquatic'))px(r,x,cy,tierScale,-8,-2,3,4,'#47c9e6')
  if(has('tool_use')){
    px(r,x,cy,tierScale,6,-9,2,13,'#9aa7b8')
    px(r,x,cy,tierScale,5,-11,4,3,'#79f2e6')
  }
  if(has('spore_cloud')){
    for(let i=0;i<3;i++){
      const ang=t/420+i*2.1
      px(r,x,cy,tierScale,Math.cos(ang)*9,Math.sin(ang)*5-3,2,2,i%2?'#7effea':'#f09dff')
    }
  }
  if(has('energy_flux')){
    ctx.save()
    ctx.strokeStyle=`rgba(120,232,255,${0.4+0.35*Math.sin(t/200)})`
    ctx.lineWidth=1.5
    ctx.beginPath();ctx.arc(x,cy-2*tierScale,9*tierScale,0,Math.PI*2);ctx.stroke()
    ctx.restore()
  }
  if(has('hive_mind')){
    px(r,x,cy,tierScale,-4,-13,8,2,'#ff6b6b')
    px(r,x,cy,tierScale,-2,-15,4,2,'#ffd166')
  }
  if(has('diplomatic')||spec.tamed){
    px(r,x,cy,tierScale,-2,-14,4,4,spec.tamed?'#ffe07d':'#7df7b2')
    px(r,x,cy,tierScale,-1,-13,2,2,'#ffffff')
  }
}

function drawSite(ctx:Ctx,r:Brush,site:UndergroundSite,groups:MonsterGroup[],t:number){
  const x=X(site.p),y=Y(site.p)
  const active=groups.filter(g=>g.siteId===site.id&&g.pop>0)
  const pulse=0.5+0.5*Math.sin(t/340+site.id)
  if(site.surface){
    const rim=site.spore>25?'#6a3885':site.habitat==='volcanic'?'#9c3222':'#54333a'
    const core=active.length?(site.spore>25?'#34174a':'#220d17'):'#463d4a'
    ctx.save()
    ctx.fillStyle=rim
    ctx.beginPath();ctx.ellipse(x,y,14,7,0,0,Math.PI*2);ctx.fill()
    ctx.fillStyle=core
    ctx.beginPath();ctx.ellipse(x,y,9,4.5,0,0,Math.PI*2);ctx.fill()
    if(active.length){
      ctx.strokeStyle=`rgba(218,62,62,${0.35+pulse*0.45})`
      ctx.lineWidth=1.8
      ctx.beginPath();ctx.ellipse(x,y,16+pulse*2,9+pulse,0,0,Math.PI*2);ctx.stroke()
    }
    ctx.restore()
    if(active.length){
      const lead=active.slice().sort((a,b)=>b.pop-a.pop)[0]
      drawMonster(ctx,r,lead,x,y-4,t,0.95)
      if(active.length>1)drawMonster(ctx,r,active[1],x+14,y+2,t,0.75)
    }
  }else if(site.discovered){
    const depthColors=['#8c62a8','#754d96','#5d3880','#46266b','#301654']
    const col=depthColors[Math.min(4,Math.max(0,site.depth-1))]
    r(x-7,y-2,14,4,col);r(x-4,y-4,8,8,ink);r(x-2,y-2,4,4,active.length?'#c57dff':'#6a6375')
    if(active.length){
      drawMonster(ctx,r,active[0],x+12,y-2,t,0.7)
    }
  }
  if(site.shelterPop>0){
    r(x-16,y+4,10,6,'#8d603d');r(x-15,y+2,8,3,'#d9aa68')
    r(x-6,y+7,4,4,'#ff8c32');r(x-5,y+6,2,2,'#fff08a')
  }
}

function drawWeaponEffect(ctx:Ctx,era:TechEra,x:number,y:number,tx:number,ty:number,t:number){
  const prog=(t/520+x*0.01)%1
  const pxCur=x+(tx-x)*prog,pyCur=y+(ty-y)*prog
  ctx.save()
  if(era<=1){
    ctx.strokeStyle='#f5deb3';ctx.lineWidth=1.5
    ctx.beginPath();ctx.moveTo(pxCur-3,pyCur-2);ctx.lineTo(pxCur+3,pyCur+2);ctx.stroke()
  }else if(era===2){
    ctx.fillStyle='#ff9a3c'
    ctx.beginPath();ctx.arc(pxCur,pyCur,2.8,0,Math.PI*2);ctx.fill()
    ctx.fillStyle='rgba(235,235,235,0.55)'
    ctx.beginPath();ctx.arc(x+(tx-x)*0.15,y+(ty-y)*0.15,4,0,Math.PI*2);ctx.fill()
  }else if(era===3){
    ctx.strokeStyle='#ffe37d';ctx.lineWidth=2
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(pxCur,pyCur);ctx.stroke()
  }else if(era===4){
    ctx.strokeStyle='rgba(92,242,255,0.85)';ctx.lineWidth=1.5
    ctx.beginPath();ctx.moveTo(x,y-14);ctx.lineTo(tx,ty);ctx.stroke()
  }else if(era===5){
    ctx.strokeStyle='rgba(116,196,255,0.92)';ctx.lineWidth=3
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(tx,ty);ctx.stroke()
  }else{
    ctx.strokeStyle='rgba(154,255,244,0.9)';ctx.lineWidth=4
    ctx.beginPath();ctx.moveTo(tx,ty-65);ctx.lineTo(tx,ty);ctx.stroke()
    ctx.fillStyle='rgba(210,255,252,0.65)'
    ctx.beginPath();ctx.arc(tx,ty,7,0,Math.PI*2);ctx.fill()
  }
  ctx.restore()
}

function drawTownDefenses(ctx:Ctx,r:Brush,td:TownDefense,tp:number,t:number,attacker?:MonsterGroup){
  const x=X(tp),y=Y(tp)
  const era=td.techEra
  const pulse=0.5+0.5*Math.sin(t/300+td.town)

  if(td.fallen){
    ctx.save()
    ctx.strokeStyle='rgba(105,68,118,0.75)';ctx.lineWidth=2;ctx.setLineDash([4,4])
    ctx.beginPath();ctx.arc(x,y,24,0,Math.PI*2);ctx.stroke()
    ctx.restore()
    r(x-16,y-22,4,14,'#3c2b40');r(x-12,y-22,9,6,'#7d294a')
    r(x+8,y-10-(Math.floor(t/120)%12),5,5,'rgba(64,56,68,0.55)')
    return
  }

  const showDef=td.underSiege||td.alert>=25||td.truceWith>0||td.wall>=45||td.fort>0
  if(!showDef)return

  if(era===6&&(td.underSiege||td.alert>=25)){
    ctx.save()
    ctx.fillStyle=`rgba(110,240,255,${0.09+pulse*0.06})`
    ctx.strokeStyle=`rgba(130,248,255,${0.48+pulse*0.25})`
    ctx.lineWidth=1.8
    ctx.beginPath();ctx.arc(x,y+4,34,0,Math.PI*2);ctx.fill();ctx.stroke()
    ctx.restore()
  }

  const barColor=td.underSiege?'#c95a3d':era>=4?'#598ca8':era>=2?'#7c848f':era===1?'#9e9788':'#8a5d3b'
  const capColor=td.underSiege?'#ffaa64':era>=4?'#9de8f5':era>=2?'#b5bcc6':era===1?'#cfc6b2':'#b88354'
  if(td.wall>=45||td.underSiege||td.alert>=25){
    for(const side of [-1,1]){
      const bx=x+side*24-10,by=y+18
      r(bx,by,20,5,ink);r(bx+1,by+1,18,3,barColor)
      for(let k=0;k<18;k+=6)r(bx+1+k,by-2,4,3,capColor)
    }
  }

  const tx=x-38,ty=y+4
  if(era===0){
    r(tx,ty-8,4,14,'#7a4d2c');r(tx+8,ty-6,4,12,'#7a4d2c');r(tx-1,ty-3,14,3,'#9e683b')
    r(tx+1,ty-11,3,3,'#ff9b3d')
  }else if(era===1){
    r(tx,ty-10,12,16,'#8d8f96');r(tx-1,ty-13,4,4,'#b4b7be');r(tx+9,ty-13,4,4,'#b4b7be')
    r(tx+4,ty-6,4,5,'#353942')
  }else if(era===2){
    r(tx-2,ty-8,16,13,'#6b707a');r(tx+2,ty-12,8,5,'#4b5059')
    r(tx+10,ty-11,8,3,'#252930')
  }else if(era===3){
    r(tx-2,ty-7,16,12,'#5e6970');r(tx+2,ty-11,10,5,'#7f8c94')
    const ang=t/1800+td.town,vx=x+Math.cos(ang)*34,vy=y+10+Math.sin(ang)*14
    r(vx-5,vy-3,10,6,'#4d5d47');r(vx-3,vy-5,6,3,'#6b7d63');r(vx+3,vy-4,5,2,'#262c25')
  }else if(era===4){
    r(tx+2,ty-6,8,12,'#5c6c7d');r(tx-1,ty-11,14,5,'#98b2c7')
    const rot=Math.sin(t/260)*4
    r(tx+4+rot,ty-15,4,4,'#6bf2ff')
    for(let d=0;d<2;d++){
      const ang=t/650+d*Math.PI+td.town,dx=x+Math.cos(ang)*34,dy=y-12+Math.sin(ang)*14
      r(dx-4,dy-1,8,2,'#d4ecff');r(dx-1,dy-3,2,5,'#4688c2');r(dx,dy+1,2,2,'#59ffea')
    }
  }else if(era===5){
    r(tx,ty-10,12,15,'#425b78');r(tx+3,ty-14,6,5,'#64e8ff');r(tx+9,ty-13,7,2,'#a4f7ff')
    const mx=x+34,my=y+4+Math.sin(t/260)*1.5
    r(mx-4,my-8,8,9,'#58799e');r(mx-2,my-11,4,3,'#88f5ff');r(mx-3,my+1,2,5,'#314259');r(mx+1,my+1,2,5,'#314259')
  }else{
    r(tx+1,ty-16,10,22,'#54789c');r(tx+3,ty-22,6,7,'#a6ffff')
    r(tx-1,ty-10,14,3,'#7de8ff')
  }

  if(td.truceWith>0){
    r(x+28,y-8,2,14,'#d9c498');r(x+30,y-8,8,5,'#66db9c');r(x+30,y-3,8,3,'#fff7d6')
  }

  if(td.underSiege&&attacker){
    const ax=x+36,ay=y+16
    drawMonster(ctx,r,attacker,ax,ay,t,0.95)
    drawWeaponEffect(ctx,era,tx+8,ty-8,ax,ay,t)
  }
}

export function drawAbyssLayer(ctx:Ctx,r:Brush,w:World,network:Network,visible:(p:number)=>boolean,t:number){
  const ab=w.abyss
  if(!ab)return
  for(const site of ab.sites){
    if((!site.surface&&!site.discovered&&site.shelterPop===0)||!visible(site.p))continue
    drawSite(ctx,r,site,ab.groups,t)
  }
  const siteMap=new Map(ab.sites.map(s=>[s.id,s]))
  for(const [i,td] of ab.towns.entries()){
    const tp=network.towns[i]?.p
    if(tp===undefined||!visible(tp))continue
    const attacker=td.underSiege
      ?ab.groups.find(g=>g.pop>0&&g.dormantUntil<=ab.day&&(siteMap.get(g.siteId)?.surface??false))
      :undefined
    drawTownDefenses(ctx,r,td,tp,t,attacker)
  }
  if(visible(w.home)&&(ab.pet.ranchDestroyed||ab.pet.ranchDefense>=20)){
    const hx=X(w.home),hy=Y(w.home)
    if(ab.pet.ranchDestroyed){
      r(hx+14,hy-16,12,4,'#4d302b');r(hx+16,hy-20,3,6,'#6e3b30')
      r(hx+20,hy-18,3,3,'#ff7f38')
    }else{
      const col=ab.pet.ranchDefense>=55?'#7a8796':'#8c623d'
      for(let k=-16;k<=16;k+=8)r(hx+k,hy+12,3,8,col)
      r(hx-16,hy+15,35,2,col)
      r(hx+18,hy+9,3,3,'#ffe484')
    }
  }
}

export function drawTamedMonsters(ctx:Ctx,r:Brush,w:World,x:number,y:number,t:number){
  const tamed=w.abyss?.pet.tamed
  if(!tamed?.length)return
  for(const [idx,tm] of tamed.slice(0,3).entries()){
    const ox=x+22+idx*16,oy=y+6+(idx%2?4:-2)
    drawMonster(ctx,r,{clade:tm.clade,tier:1,traits:tm.trait?[tm.trait]:[],tamed:true},ox,oy,t,0.72)
  }
}
