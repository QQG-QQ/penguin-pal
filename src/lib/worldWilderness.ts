import {cols,noise,rows,tile} from './worldMap'
import {color,coordinate,margin,type Cell,type Sample} from './worldNature'
import {smooth,unitInterval} from './worldClimate'
import type {Brush} from './worldScenery'
import {inMarin,marin} from './worldEarth'
import {earthWater} from './earthWater'
import {earthLife} from './earthLife'

export function tint(base:string,shade:string,mix:number){
  if(mix<=0)return base
  if(mix>=1)return shade
  const a=parseInt(base.slice(1),16),b=parseInt(shade.slice(1),16)
  const part=(shift:number)=>Math.round(((a>>shift)&255)*(1-mix)+((b>>shift)&255)*mix)
  return '#'+((part(16)<<16)|(part(8)<<8)|part(0)).toString(16).padStart(6,'0')
}
type EdgeColor=(p:number)=>string[]
export function wildFloor(r:Brush,c:Cell,read:Sample,palette:EdgeColor,season:number){
  const {x,y,kind,habitat,height,temperature}=c,u=x*24,v=y*24-height*10
  const p=tile(Math.max(0,Math.min(cols-1,x)),Math.max(0,Math.min(rows-1,y)))
  const n=noise(746,coordinate(x,y)),wet=kind==='water'
  const winter=season===3&&temperature<8
  const shade=winter?'#d9edee':color[habitat]
  const tones=palette(p)
  const strength=temperature<0?.45:tones[0]==='#d8ebed'?0:.18
  const base=wet?tones[7]:tint(tones[n<.25?1:0],color[habitat],strength)
  const blend=smooth(unitInterval(margin(x,y)/36))
  const floor=tint(base,shade,blend)
  r(u,v,24,24,floor)
  if(wet&&c.depth)r(u,v,24,24,'rgba(15,54,116,'+c.depth*(.79-.15*blend)+')')
  if(!wet&&n<.4)r(u,v,24,24,'#503f3614')
  for(let j=0;j<5;j++){
    const m=noise(j,coordinate(x,y))
    r(u+m*18,v+1+(n*74+j*5)%20,wet?6:3,2,j%2?'#fffcdf51':'#1b434a27')
  }
  const drop=10*(height-read(x,y+1).height)
  if(drop>0){
    r(u,v+24,24,drop,tint(floor,'#33354c',.25))
    for(let i=0;i<drop;i+=10){
      r(u,v+24+i,23,8,tint(floor,'#373751',.16))
      r(u+2+n*7,v+24+i,13,3,tint(floor,'#fff1c2',.14))
    }
  }
  if(habitat==='瀑布')r(u+3,v+3,17,22+Math.max(0,drop),'#d1f9fb')
}
export function streams(ctx:CanvasRenderingContext2D,read:Sample,x:number,y:number){
  if(x+16<marin.x||x>marin.x+marin.width||y+24<marin.y||y>marin.y+marin.height)return
  ctx.beginPath()
  for(const line of earthWater.streams){
    let start=true
    for(const [u,v] of line){
      const a=marin.x+u/4,b=marin.y+v/4
      if(!inMarin(a,b)||a<x-5||a>x+21||b<y-5||b>y+30){start=true;continue}
      const h=read(Math.floor(a),Math.floor(b)).height
      if(start)ctx.moveTo(a*24,b*24-10*h)
      else ctx.lineTo(a*24,b*24-10*h)
      start=false
    }
  }
  ctx.lineJoin='round';ctx.lineCap='round'
  ctx.strokeStyle='#426f6b';ctx.lineWidth=7;ctx.stroke()
  ctx.strokeStyle='#72c5c8';ctx.lineWidth=4;ctx.stroke()
}
export function vegetation(r:Brush,c:Cell,n:number){
  const {habitat,x,y,height}=c,u=x*24+12,v=y*24+12-height*10
  if(habitat==='珊瑚礁'&&n<.28){
    for(const d of [-1,1]){
      const m=n<.11?'#fb8779':'#eda2bd'
      r(u-2,v-4,5,12,m);r(u+d*4-4,v-1,8,3,m);r(u+d*7-1,v-6,3,7,m)
      r(u+d*7-1,v-7,3,3,'#ffe7b7')
    }
  }
  if(habitat==='竹林'&&c.kind==='tree'){
    for(const d of [-7,0,7]){
      const h=27+Math.round(n*13+Math.cos(d)*9)
      r(u+d,v-h,5,h+4,'#296249')
      for(let i=0;i<h;i+=8){r(u+d+1,v-h+i,3,6,'#a9c85c');r(u+d-4,v-h+i,6,3,'#388852')}
      r(u+d+3,v-h+3,10,4,'#61a440');r(u+d-5,v-h,6,4,'#a1ce57')
    }
    return true
  }
  if(c.kind==='grass'&&n<.08&&c.cover>.35){
    r(u-4,v,8,3,'#488551');r(u,v-5,2,6,'#35814b')
    r(u-2,v-7,6,5,n<.04?'#ffd471':'#f6a1b1')
  }
  return false
}
export function wildTree(r:Brush,c:Cell,n:number){
  const {x,y,height,habitat}=c,u=x*24+12,v=y*24+12-height*10
  if(vegetation(r,c,n)||c.kind!=='tree')return
  const tall=habitat==='针叶林'||inMarin(x,y)&&n<.48&&earthLife.flora.includes('Sequoia sempervirens')
  const humid=habitat==='热带雨林'
  r(u-9,v+1,25,4,'#17392e46');r(u-4,v-22,8,26,'#6c4339');r(u-3,v-19,3,20,'#b86e41')
  const layers=tall?6:4
  for(let i=0;i<layers;i++){
    const w=tall?16-i*2:Math.round(16-(i-1.5)**2*3+n*4)
    const k=v-15-i*6-n*7
    r(u-w,k,w*2,10,tall?'#204c45':humid?'#16635a':'#29603d')
    r(u-w+2,k,w*2-4,7,tall?'#287457':humid?'#238c5a':'#4a9147')
    r(u-w+2,k,w+1,3,tall?'#69aa66':humid?'#76bc52':'#9aca57')
  }
}
export function balloon(r:Brush,x:number,y:number){
  for(let i=-26;i<29;i+=3){
    const w=Math.max(7,Math.floor(28*Math.sqrt(Math.max(0,1-(i/29)**2))))
    r(x-w,y-90+i,w*2,4,'#803e34');r(x-w+2,y-90+i,w*2-4,3,'#df5c39')
    r(x-w*.55,y-90+i,w*1.1,3,'#ffc358');r(x-w*.25,y-90+i,w*.5,3,'#fff1a8')
  }
  for(const d of [-1,1])r(x+d*14,y-67,2,70,'#67412d')
  r(x-19,y-5,38,16,'#854931');r(x-17,y-4,34,12,'#d78a3f')
}
