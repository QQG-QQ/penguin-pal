import {square} from './worldKnowledge'
import {position} from './worldTransit'
import {footPosition} from './worldJourney'
import {marin} from './worldEarth'
import {color,environment} from './worldNature'
import {flight} from './worldSurvey'
import {civilization,locality,wilderness} from './worldCivilization'
import {blendColor,cols,rows,regions,sea,seaDepth,terrain,wet,xOf,yOf} from './worldMap'
import {mountainLight,X,Y} from './worldScenery'
import {tint} from './worldWilderness'
import {cityTile} from './worldTown'
import {location,type World} from './companionWorld'

export const atlasWest=marin.x-16,atlasWidth=cols-atlasWest
export const atlasX=(x:number)=>100*(x-atlasWest)/atlasWidth+'%'
export const zoneColors=['#293749','#57996c','#829996','#f2d585','#ed9452','#b63941']
export function settlementChart(w:World){
  const map=document.createElement('canvas'),net=civilization(w.seed)
  map.width=atlasWidth;map.height=rows
  const c=map.getContext('2d')!
  c.translate(-atlasWest,0)
  for(let y=0;y<rows;y++)for(let x=atlasWest;x<cols;x++){
    const cell=environment(w.seed,x,y)
    const zone=x<0?wilderness(cell):locality(net,w.society.counts,cell).zone
    c.fillStyle=zoneColors[zone];c.fillRect(x,y,1,1)
    if(cell.kind==='water'){c.fillStyle='#1c5a9777';c.fillRect(x,y,1,1)}
  }
  for(const e of net.links){
    c.beginPath()
    for(const p of e.route)c.lineTo(xOf(p)+.5,yOf(p)+.5)
    c.setLineDash(e.sea?[3,2]:[])
    c.strokeStyle=e.sea?'#9cfcff':'#ffeabe';c.lineWidth=.86;c.stroke()
  }
  c.strokeStyle='#fff6b1';c.setLineDash([5,3])
  c.strokeRect(marin.x,marin.y,marin.width,marin.height)
  return map
}
function chart(seed:number){
  const map=document.createElement('canvas')
  map.width=atlasWidth;map.height=rows
  const c=map.getContext('2d')!,tints=regions.map(r=>r.tint)
  c.translate(-atlasWest,0)
  for(let y=0;y<rows;y++)for(let x=atlasWest;x<0;x++){
    const cell=environment(seed,x,y)
    const edge=y*cols
    const base=sea(0,y)?'#68b9c9':blendColor(edge,tints)
    c.fillStyle=tint(base,color[cell.habitat],Math.min(1,-x/32));c.fillRect(x,y,1,1)
    if(cell.kind==='water'){
      c.fillStyle='rgba(22,57,115,'+cell.depth*.78+')';c.fillRect(x,y,1,1)
    }
    if(cell.height){c.fillStyle='rgba(31,46,55,'+cell.height*.027+')';c.fillRect(x,y,1,1)}
  }
  const net=civilization(seed)
  for(let p=0;p<cols*rows;p++){
    const x=xOf(p),y=yOf(p),land=terrain(seed,p)
    if(wet(land)){
      c.fillStyle='#68b9c9'
      c.fillRect(x,y,1,1)
      if(sea(x,y)){
        c.fillStyle='rgba(22,57,115,'+seaDepth(x,y)*.78+')'
        c.fillRect(x,y,1,1)
      }
      if(land==='ferry'&&y%5<3){c.fillStyle='#ffe8ba';c.fillRect(x,y,1,1)}
    }else{
      c.fillStyle=net.roads.has(p)||land==='trail'?'#faeab8':blendColor(p,tints)
      c.fillRect(x,y,1,1)
      const slope=mountainLight(p)
      if(land==='mountain'||Math.abs(slope)>.04){
        c.fillStyle=land==='mountain'?'#8792ae':(slope<0?'rgba(36,45,75,':'rgba(255,246,212,')+Math.abs(slope)+')'
        c.fillRect(x,y,1,1)
      }else if(land==='grove'||land==='scree'){
        c.fillStyle=land==='grove'?'#18433066':'#533b5359';c.fillRect(x,y,1,1)
      }
    }
  }
  for(const p of net.lanes){
    if(xOf(p)%5<3){c.fillStyle='#fff6c3';c.fillRect(xOf(p),yOf(p),2,1)}
  }
  c.strokeStyle='#fff6b1';c.lineWidth=1.5;c.setLineDash([5,3])
  c.strokeRect(marin.x,marin.y,marin.width,marin.height)
  return map
}
function streetMap(w:World,base:HTMLCanvasElement){
  const sheet=document.createElement('canvas'),net=civilization(w.seed)
  sheet.width=atlasWidth*3;sheet.height=rows*3
  const ctx=sheet.getContext('2d')!
  ctx.drawImage(base,0,0,sheet.width,sheet.height)
  ctx.setTransform(1/8,0,0,1/8,-atlasWest*3,0)
  for(const [town,district] of net.layout.districts.entries()){
    for(const [p,field] of district.arable){
      if(field>=w.society.counts[town].farms)continue
      ctx.fillStyle='#af8653';ctx.fillRect(X(p)-12,Y(p)-12,24,24)
      ctx.fillStyle='#d8bb69';ctx.fillRect(X(p)-8,Y(p)-12,6,24)
    }
  }
  for(const [p,lot] of net.layout.land){
    if(!lot.street||!cityTile(net.layout,w.society.counts,p,w.built))continue
    ctx.fillStyle=lot.paving==='main'?'#cfb794':lot.paving==='plaza'?'#f5dca6':'#e9cd9d'
    ctx.fillRect(X(p)-12,Y(p)-12,24,25)
  }
  return sheet
}
function drawTrip(ctx:CanvasRenderingContext2D,w:World){
  const net=civilization(w.seed),line=w.society.civic?.lines.find(l=>l.id===w.job.ride)
  const road=w.job.route
  function path(route:number[],reached:number){
    if(route.length<2)return
    ctx.beginPath()
    for(const p of route)ctx.lineTo(xOf(p)+.5,yOf(p)+.5)
    ctx.strokeStyle='#53322d';ctx.lineWidth=2.4;ctx.stroke()
    ctx.strokeStyle='#fff6b1';ctx.lineWidth=1.15;ctx.stroke()
    ctx.beginPath()
    for(let i=0;i<=reached&&i<route.length;i++)ctx.lineTo(xOf(route[i])+.5,yOf(route[i])+.5)
    ctx.strokeStyle='#6affcb';ctx.stroke()
  }
  path(road,footPosition(w).i)
  if(!line)return
  const link=net.links[line.link],route=line.track??link.route
  if(line.mode===3){
    path([net.towns[line.from].p,position(w,net,line).p,net.towns[line.to].p],1)
  }else path(line.from===link.a?route:route.slice().reverse(),position(w,net,line).progress)
}
export function atlasPainter(){
  let seed=-1,base:HTMLCanvasElement,people:HTMLCanvasElement|undefined,census=''
  let streets:HTMLCanvasElement|undefined,revision=''
  function terrainMap(next:number){
    if(next!==seed){base=chart(next);seed=next;people=undefined;streets=undefined}
    return base
  }
  function draw(canvas:HTMLCanvasElement,w:World,density=false,personal=false){
    terrainMap(w.seed)
    if(density){
      const key=w.society.counts.map(c=>c.people).join()
      if(!people||key!==census){people=settlementChart(w);census=key}
    }
    const ctx=canvas.getContext('2d')!,s=canvas.width/atlasWidth
    ctx.setTransform(s,0,0,s,0,0)
    ctx.imageSmoothingEnabled=false
    ctx.drawImage(density&&people?people:base,0,0)
    ctx.translate(-atlasWest,0)
    ctx.lineJoin='round'
    drawTrip(ctx,w)
    if(!density)for(const [i,r] of regions.entries()){
      ctx.fillStyle=w.lands[i].visits?'#ffe7a6':'#37494c'
      ctx.fillRect(r.x-1.5,r.y-1.5,3,3)
    }
    for(const [i,t] of civilization(w.seed).towns.entries()){
      const radius=Math.max(2,Math.sqrt(w.society.counts[i].people)*.31)
      ctx.beginPath();ctx.arc(xOf(t.p),yOf(t.p),radius,0,Math.PI*2)
      ctx.fillStyle=t.harbor?'#78ecff':'#ffcd60';ctx.fill()
      ctx.strokeStyle='#573b31';ctx.lineWidth=1;ctx.stroke()
    }
    const civic=w.society.civic
    if(civic)for(const line of civic.lines){
      const {p}=position(w,civilization(w.seed),line)
      ctx.fillStyle='#f9f3df';ctx.fillRect(xOf(p)-1,yOf(p)-1,3,3)
    }
    if(personal){
      const seen=new Set(civic?.knowledge.cells)
      ctx.fillStyle='#253843'
      for(let y=0;y<rows;y+=16)for(let x=Math.floor(atlasWest/16)*16;x<cols;x+=16)
        if(!seen.has(square(x,y)))ctx.fillRect(x,y,16.2,16.2)
    }
    const p=location(w).from,air=flight(w)
    ctx.beginPath();ctx.arc((air?.x??xOf(p))+.5,(air?.y??yOf(p))+.5,canvas.width<500?10:5,0,Math.PI*2)
    ctx.fillStyle='#f0523e';ctx.fill();ctx.strokeStyle='#fffce5';ctx.lineWidth=1.6;ctx.stroke()
  }
  draw.terrain=(w:World)=>{
    const base=terrainMap(w.seed)
    const key=[...w.built,...w.society.counts.map(c=>[c.city?.levels.length,c.city?.site,c.farms])].join('/')
    if(!streets||revision!==key){streets=streetMap(w,base);revision=key}
    return streets
  }
  return draw
}
