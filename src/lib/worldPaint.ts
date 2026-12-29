import {companionArtwork} from './companionArtwork'
import {calendar,location,mature,neighborJob,type World} from './companionWorld'
import {cols,noise,plots,rows,sites,terrain,tile,water,xOf,yOf} from './worldMap'

const unit=24, width=cols*unit,height=rows*unit
const X=(p:number)=>xOf(p)*unit+12,Y=(p:number)=>yOf(p)*unit+12
type Ctx=CanvasRenderingContext2D
type Brush=(x:number,y:number,w:number,h:number,color:string|CanvasGradient)=>void
const ink='#50383b',wood='#a35d3c',light='#ffd582'
const seasons=[
  ['#99cd60','#8bbf55','#b4db73','#386e45','#468e48','#6bb14a','#a3d84f'],
  ['#83c565','#70b756','#abd869','#266548','#37875b','#58ab4c','#9bd649'],
  ['#d9b956','#c9a44f','#ecc96b','#873f3b','#bb5032','#e87c32','#ffc451'],
  ['#d8ebed','#c6dfe9','#f3faf4','#3d6376','#5994a0','#a4cfdb','#f1fbfa']
]
function brush(ctx:Ctx):Brush{
  return (x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),w,h)}
}
function oval(r:Brush,x:number,y:number,a:number,b:number,c:string){
  for(let n=-b;n<b;n+=2){
    const len=Math.round(a*Math.sqrt(1-((n+1)/b)**2)/2)*2
    r(x-len,y+n,len*2,2,c)
  }
}
function tree(r:Brush,p:number,tone:string[],n:number){
  const x=X(p),y=Y(p),h=n>.5?6:0
  oval(r,x+3,y+7,18,6,'#28533c55')
  r(x-5,y-11,11,19,ink);r(x-3,y-9,6,16,wood);r(x-2,y-3,2,8,'#cc8751')
  for(const [dx,dy,size] of [[-9,-12,11],[8,-11,12],[0,-22-h,14]]){
    oval(r,x+dx,y+dy,size+2,12,tone[3])
    oval(r,x+dx,y+dy-2,size,10,tone[4])
    oval(r,x+dx-2,y+dy-5,size-2,8,tone[5])
    oval(r,x+dx-4,y+dy-8,size-5,4,tone[6])
    r(x+dx+3,y+dy-8,4,2,tone[6])
  }
  if(n<.28)for(const [a,b] of [[3,-21],[-10,-10],[10,-7]]){
    r(x+a,y+b,4,5,'#c13f36');r(x+a,y+b,2,2,'#ffb450')
  }
}
function stone(r:Brush,x:number,y:number,s=1){
  r(x-7*s,y-3*s,14*s,7*s,'#565762');r(x-5*s,y-6*s,10*s,9*s,'#767682')
  r(x-6*s,y-3*s,8*s,5*s,'#9b9691');r(x-4*s,y-6*s,7*s,4*s,'#ccc3ad')
}
function ground(r:Brush,p:number,w:World,tone:string[]){
  const x=xOf(p),y=yOf(p),u=x*unit,v=y*unit,kind=terrain(w.seed,p),n=noise(w.seed,p)
  r(u,v,24,24,n<.25?tone[1]:tone[0])
  for(let j=0;j<7;j++){
    const a=u+Math.floor(noise(w.seed,p*23+j)*21),b=v+Math.floor(noise(w.seed,p*17+j)*22)
    r(a,b,3,2,j%2?tone[1]:tone[2])
    if(j===2&&n<.24){r(a,b,2,4,tone[4]);r(a-1,b-2,4,3,n<.1?'#ff7966':'#fff6b5')}
  }
  if(kind==='trail'){
    r(u,v,24,24,'#ebc883')
    for(const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0]]){
      if(terrain(w.seed,tile(x+dx,y+dy))==='trail')continue
      r(u+(dx>0?21:0),v+(dy>0?21:0),dx?3:24,dy?3:24,'#d0b465')
    }
    r(u+5+n*9,v+6,5,3,'#d6ad65');r(u+6,v+16*n,6,2,'#ffe0a0')
  }
  if(!water(x,y))return
  r(u,v,24,24,'#49b8c8')
  r(u+2,v+4+n*12,9,2,'#73d6d5')
  for(const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0]]){
    if(water(x+dx,y+dy))continue
    for(const [size,c] of [[7,'#70d7ca'],[4,'#b8ead5'],[2,'#a58650']] as const)
      r(u+(dx>0?24-size:0),v+(dy>0?24-size:0),dx?size:24,dy?size:24,c)
  }
  if(kind!=='ford')return
  if(!w.built.includes('bridge')){stone(r,u+6,v+12);stone(r,u+19,v+15);return}
  for(let j=0;j<3;j++){r(u+j*8,v-2,8,29,ink);r(u+j*8+1,v,7,25,'#cf8551');r(u+j*8+1,v,2,24,'#f4b36a')}
  for(const k of [-4,20]){r(u,v+k,24,5,wood);r(u,v+k,24,2,light);r(u+2,v+k-4,5,9,ink)}
}
function house(r:Brush,x:number,y:number,roof:string,loft=false){
  const h=loft?46:30
  oval(r,x+3,y+2,37,8,'#56382f45')
  r(x-29,y-h,58,h+4,ink);r(x-26,y-h,52,h,'#ffc986')
  for(let j=0;j<h;j+=6)r(x-26,y-j,52,2,'#da9054')
  for(const d of [-24,-8,8,24])r(x+d-2,y-h,4,h,wood)
  for(const d of [-17,17]){
    r(x+d-6,y-20,13,14,ink);r(x+d-4,y-18,9,10,'#fff09d')
    r(x+d,y-18,2,10,wood);r(x+d-4,y-14,9,2,wood);r(x+d-7,y-6,15,3,wood)
    if(loft){r(x+d-6,y-36,13,12,ink);r(x+d-4,y-34,9,8,'#95d8d4')}
  }
  r(x-7,y-20,15,22,ink);r(x-5,y-18,11,19,'#865039');r(x+2,y-10,2,3,light)
  r(x-10,y+1,20,5,wood);r(x-9,y+1,18,2,'#ffbd74')
  if(loft){r(x-30,y-23,60,4,ink);for(let i=-27;i<=27;i+=6)r(x+i,y-29,3,8,wood)}
  r(x+13,y-h-23,10,19,ink);r(x+15,y-h-21,6,16,'#cf774a')
  r(x+11,y-h-24,14,5,ink)
  for(let j=0;j<5;j++){
    const b=34-j*4
    r(x-b-2,y-h+3-5*j,2*b+4,8,ink);r(x-b,y-h+3-5*j,2*b,5,roof)
    r(x-b,y-h+3-5*j,2*b,2,'#ffffff45')
    for(let a=-b+4;a<b;a+=8)r(x+a,y-h+5-5*j,2,3,'#59223755')
  }
  r(x-19,y-h-18,38,4,ink);r(x-17,y-h-18,34,2,light)
}
function farmyard(r:Brush,w:World){
  const x=X(w.home),y=Y(w.home)-10
  if(w.built.includes('house'))house(r,x,y,['#c74f38','#498b94','#8b6093'][w.renovations%3],w.built.includes('loft'))
  else{
    r(x-23,y,46,4,ink)
    for(let i=0;i<15;i++){
      r(x-23+i,y-2*i,46-i*2,2,ink);r(x-21+i,y-2*i,42-i*2,2,'#f9b94c')
      if(i<11)r(x-8+i*.7,y-2*i,17-i*1.4,2,'#854330')
    }
    r(x-1,y-41,2,13,ink);r(x+1,y-41,10,7,'#e85b48')
  }
  if(w.decor.includes('蓝色信箱')){r(x+35,y,3,12,wood);r(x+30,y-6,14,10,'#3a7e9d');r(x+33,y-3,8,2,ink)}
  if(w.decor.includes('长椅')){r(x-43,y+9,21,4,ink);r(x-42,y+4,19,7,wood)}
  if(w.decor.includes('花窗'))for(const a of [-18,17])r(x+a-6,y-8,12,4,'#ef6281')
  if(w.decor.includes('盆栽')){r(x+23,y,8,8,wood);oval(r,x+27,y-2,7,6,'#409357')}
  if(w.decor.includes('彩旗'))for(let i=0;i<6;i++)r(x-24+i*9,y-33,6,7,i%2?light:'#69d7ca')
  if(w.decor.includes('矮篱笆'))fence(r,x-36,y+20,6)
  for(const [i,p] of plots.entries()){
    const b=w.beds[i],a=X(p),v=Y(p)
    r(a-12,v-12,24,24,'#a46842');r(a-10,v-10,20,20,b.planted?'#855339':'#bf7a48')
    for(const d of [-7,0,7])r(a-8,v+d,16,2,'#6d423750')
    if(!b.planted)continue
    r(a-1,v-6,3,10,'#417046');oval(r,a-3,v-6,5,4,'#65b83f');oval(r,a+4,v-9,5,4,'#8ad347')
    if(mature(w,i)){oval(r,a,v,7,6,['#ef5660','#e74735','#ff942d','#f5f5e0'][b.kind]);r(a-3,v-3,3,2,light)}
  }
}
function fence(r:Brush,x:number,y:number,n:number){
  r(x,y,n*12,6,'#834930');r(x,y,n*12,2,'#f8c078')
  for(let i=0;i<=n;i++){r(x+i*12,y-4,4,14,wood);r(x+i*12,y-5,4,3,light)}
}
function landmarks(r:Brush,w:World){
  const at=(p:number)=>[X(p),Y(p)]
  const [mx,my]=at(sites.mine)
  for(let j=0;j<3;j++)for(let i=0;i<5;i++)stone(r,mx-52+i*26,my-53+j*13,2)
  r(mx-20,my-40,40,32,ink);r(mx-15,my-36,30,27,'#382e3f')
  for(const dx of [-19,15]){r(mx+dx,my-40,5,33,wood);r(mx+dx,my-25,5,4,light)}
  r(mx-23,my-42,46,6,wood);r(mx-21,my-42,42,2,light)
  for(let i=0;i<4;i++)r(mx-9,my-10+i*5,18,3,wood)
  for(const dx of [-6,6])r(mx+dx,my-10,2,20,ink)
  house(r,X(sites.visit),Y(sites.visit)-10,'#498797')
  const [fx,fy]=at(sites.fish)
  for(let j=0;j<5;j++){r(fx-6,fy-11+5*j,42,5,wood);r(fx-5,fy-11+5*j,41,3,'#e2a565')}
  if(w.built.includes('pier')){
    for(const d of [-6,28])r(fx+d,fy-29,4,35,ink)
    for(let i=0;i<6;i++)r(fx-13+3*i,fy-28-3*i,54-6*i,4,i%2?'#ac4941':'#d45d42')
  }
  const [tx,ty]=at(sites.trade)
  r(tx-22,ty-32,44,21,ink);r(tx-22,ty-18,44,9,wood)
  for(let i=0;i<8;i++){r(tx-28+i*7,ty-39,7,14,i%2?'#f2674d':'#fff1ba');r(tx-21+i*5,ty-22,4,5,i%2?'#a1dc40':'#ffb649')}
  const [ax,ay]=at(sites.feed)
  fence(r,ax-20,ay+17,6)
  if(w.built.includes('coop'))house(r,ax+10,ay-16,'#b96742')
  if(w.built.includes('barn'))house(r,ax+74,ay-16,'#b4423d')
  if(w.built.includes('beacon')){
    const x=X(sites.beacon)+12,y=Y(sites.beacon)-8
    for(let i=0;i<4;i++){
      r(x-16+i*2,y-i*11-11,32-4*i,12,ink)
      r(x-14+i*2,y-i*11-11,28-4*i,11,i%2?'#e46344':'#ffedb3')
    }
    r(x-14,y-62,28,19,ink);r(x-10,y-59,20,12,'#fff97e')
    r(x-17,y-65,34,5,wood);r(x-11,y-70,22,5,'#d75a38');r(x-6,y-74,12,4,ink)
    r(x-4,y-11,8,12,ink)
  }
  const [cx,cy]=at(sites.cook)
  for(let j=0;j<6;j++)stone(r,cx+Math.sin(j)*11,cy+Math.cos(j)*6)
  r(cx-5,cy-9,11,12,'#eb642f');r(cx-2,cy-14,5,16,'#ffd041')
  const [rx,ry]=at(sites.explore)
  for(const d of [-15,14]){r(rx+d,ry-29,9,28,'#828979');stone(r,rx+d+4,ry-27);stone(r,rx+d+4,ry)}
  r(rx-20,ry-36,46,6,'#a5ac94')
  r(X(sites.craft)-12,Y(sites.craft)-12,24,12,wood);stone(r,X(sites.craft),Y(sites.craft)-13)
}

function landscape(ctx:Ctx,w:World){
  const r=brush(ctx),tone=seasons[calendar(w).season]
  for(let p=0;p<cols*rows;p++)ground(r,p,w,tone)
  for(let p=0;p<cols*rows;p++){
    const t=terrain(w.seed,p)
    if(t==='tree')tree(r,p,tone,noise(w.seed+11,p))
    if(t==='rock')stone(r,X(p),Y(p),2)
  }
  fence(r,X(plots[0])-13,Y(plots[0])-17,8)
  fence(r,X(plots[8])-13,Y(plots[8])+14,8)
  farmyard(r,w)
  landmarks(r,w)
  if(w.village>=4)for(const x of [6,13,18,25]){
    const a=x*24+14
    r(a,277,4,21,ink);r(a-3,271,10,12,ink);r(a-1,273,6,8,light)
  }
  if(w.village>=12)house(r,165,97,'#438279',true)
  if(w.village>=24){
    house(r,639,230,'#d48d3e',true)
    oval(r,639,190,13,12,ink);oval(r,639,190,10,10,'#fff0ad')
    r(638,183,2,8,ink);r(638,190,6,2,ink)
  }
  if(calendar(w).festival)for(let i=0;i<20;i++)r(323+i*10,121+Math.sin(i*.8)*4,7,8,i%2?light:'#ef6162')
}
function residents(r:Brush,w:World,t:number){
  for(let i=0;i<2;i++){
    const job=neighborJob(w,i)
    if(job==='休息')continue
    const p=({'摆摊':sites.trade,'采果':sites.forage,'制作家具':sites.craft,'采石':sites.mine,
      '伐木':sites.wood,'修路':sites.bridge,'巡林':sites.explore,'种花':sites.farm} as Record<string,number>)[job]??sites.visit
    const x=X(p)+16+Math.sin(t/3100+i)*11,y=Y(p)+7+Math.cos(t/1700+i)*3
    oval(r,x,y,9,4,'#36374255')
    r(x-6,y-11,12,11,i?'#cc6650':'#3c7791')
    r(x-7,y-22,14,12,'#ffbf86');r(x-9,y-24,18,6,i?'#70413c':'#eea243')
    r(x-4,y-16,2,3,ink);r(x+3,y-16,2,3,ink)
  }
  if(w.built.includes('coop'))for(let i=0;i<3;i++){
    const x=400+i*13+Math.sin(t/1100+i)*5,y=280+Math.cos(t/900+i)*4
    r(x-5,y-2,10,7,'#fff8d4');r(x+2,y-6,5,7,'#fff8d4');r(x+2,y-8,3,3,'#d55440');r(x+6,y-3,3,2,light)
  }
  if(w.built.includes('barn')){
    const x=461+Math.sin(t/1400)*6
    r(x,270,21,14,'#fff8d4');r(x+3,270,9,8,ink);r(x-4,267,9,12,wood)
    r(x+1,282,4,5,ink);r(x+16,282,4,5,ink)
  }
  if(w.village>=12)for(let i=0;i<4;i++){
    const a=i*Math.PI/2+t/1800
    for(let d=0;d<30;d+=2)r(163+d*Math.sin(a),42+d*Math.cos(a),d>12?6:3,4,d>12?'#fff2be':wood)
  }
  for(let j=0;j<30;j++){
    const v=(j*97+Math.floor(t/100))%height,u=480+j*39%150
    if(water(Math.floor(u/unit),Math.floor(v/unit))&&Math.floor(v/unit)!==12)r(u,v,5+j%7,2,'#dbfff1a0')
  }
}
function tool(ctx:Ctx,w:World,x:number,y:number,t:number){
  const a=w.job.act,r=brush(ctx),s=Math.sin(t/210)
  if(a==='fish'){
    r(x+51,y+3*s,5,5,'#ef4c39')
    ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.beginPath()
    ctx.moveTo(x+9,y-16);ctx.lineTo(x+31,y-34+s*2);ctx.lineTo(x+53,y+3*s);ctx.stroke()
  }else if(['wood','build','mine','craft','farm'].includes(a)){
    ctx.save();ctx.translate(x+11,y-16);ctx.rotate(1+s*.85)
    r(-2,-20,4,24,wood);r(-7,-22,15,6,'#435661');r(-7,-22,15,2,'#f8eee0')
    ctx.restore()
    if(s>.6)r(x+26,y-7,5,4,'#fff2ad')
  }else if(a==='sleep'){
    ctx.fillStyle='#fff7dc';ctx.font='bold 13px monospace';ctx.fillText('z Z',x+12,y-32+s*3)
  }
}
function sky(ctx:Ctx,w:World,t:number){
  const {hour,sky,rise,set}=calendar(w),r=brush(ctx)
  const night=Math.max(0,Math.min(1,Math.max(rise-hour,hour-set)+.5))
  if(Math.min(Math.abs(hour-rise),Math.abs(hour-set))<.75)r(0,0,width,height,'#ff902e23')
  if(night>0){
    r(0,0,width,height,'rgba(29,29,84,'+(night*.59)+')')
    for(const p of [w.home,sites.visit,sites.cook,sites.trade]){
      const x=X(p),y=Y(p)-15,g=ctx.createRadialGradient(x,y,1,x,y,53)
      g.addColorStop(0,'rgba(255,196,80,'+night*.67+')');g.addColorStop(1,'#ffbf5a00')
      r(x-53,y-53,106,106,g)
    }
  }
  if(sky===4)r(0,0,width,height,'#d3e3ed77')
  if([1,2,5,6].includes(sky))r(0,0,width,height,sky>=5?'#34457844':'#3a588722')
  if(sky===1||sky===3||sky===5)for(let i=0;i<125;i++){
    const snow=sky===3
    r((i*73+Math.sin(t/1200+i)*7)%width,(i*173+t/(snow?22:3))%height,2,snow?3:9,'#ffffffa6')
  }
}
export interface Camera {zoom:number;follow:boolean;x:number;y:number}
export function painter(canvas:HTMLCanvasElement){
  const ctx=canvas.getContext('2d')!,base=document.createElement('canvas')
  base.width=width;base.height=height
  const images=new Map<string,HTMLImageElement>()
  let revision=''
  return (world:World,camera:Camera,still:boolean)=>{
    const w={...world,time:Math.min(world.job.end,world.time+Math.max(0,Date.now()-world.stamp))}
    const {from,to,fraction,walking}=location(w),t=still?0:w.time
    const x=X(from)+(X(to)-X(from))*fraction,y=Y(from)+(Y(to)-Y(from))*fraction
    const key=[w.seed,calendar(w).day,w.renovations,w.built.length,w.harvest,w.beds.map((b,i)=>mature(w,i)?-1:b.planted).join()].join('/')
    if(revision!==key){landscape(base.getContext('2d')!,w);revision=key}
    const cw=canvas.clientWidth,ch=canvas.clientHeight
    if(!cw||!ch)return
    if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch}
    const scale=Math.max(cw/width,ch/height)*camera.zoom
    const clamp=(p:number,limit:number)=>Math.max(limit/2,Math.min(1-limit/2,p))
    camera.x=clamp(camera.follow?x/width:camera.x,cw/(scale*width))
    camera.y=clamp(camera.follow?y/height:camera.y,ch/(scale*height))
    ctx.setTransform(scale,0,0,scale,Math.round(cw/2-camera.x*width*scale),Math.round(ch/2-camera.y*height*scale))
    ctx.imageSmoothingEnabled=false
    ctx.drawImage(base,0,0)
    const r=brush(ctx)
    residents(r,w,t)
    const frame=sprite(w,walking,xOf(from)>xOf(to),t)
    if(!images.has(frame)){
      const img=new Image()
      img.src=companionArtwork(frame).src;images.set(frame,img)
    }
    const img=images.get(frame)!
    oval(r,x,y+3,15,5,'#30382f60')
    if(img.naturalWidth){
      ctx.imageSmoothingEnabled=true
      ctx.drawImage(img,x-24,y-41,48,48)
      ctx.imageSmoothingEnabled=false
    }
    if(!walking)tool(ctx,w,x,y,t)
    sky(ctx,w,t)
    const dy=Math.round(Math.sin(t/350)*2)
    for(let j=0;j<4;j++)r(x-6+j*2,y-51+j*2+dy,12-j*4,2,'#fff9d5')
  }
}
function sprite(w:World,walking:boolean,left:boolean,t:number){
  const frame=Math.floor(t/150)
  if(walking)return 'walk-'+(left?'left':'right')+'-'+frame%4
  switch(w.job.act){
    case 'sleep':return 'sleep'
    case 'rest':return 'rest'
    case 'cook':return frame%5?'eat-hold':'eat-bite'
    case 'visit':case 'trade':return 'wave-'+frame%6
    case 'fish':return 'look-right'
    case 'explore':case 'forage':return frame%9<5?'look-right':'look-left'
    default:return frame%5<3?'working':'think'
  }
}
