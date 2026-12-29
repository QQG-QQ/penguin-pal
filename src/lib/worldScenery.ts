import {biome,cols,lift,noise,terrain,xOf,yOf,type Terrain} from './worldMap'
export type Brush=(x:number,y:number,w:number,h:number,color:string|CanvasGradient)=>void
const unit=24
export const X=(p:number)=>xOf(p)*unit+12,Y=(p:number)=>yOf(p)*unit+12-lift(p)
const bark='#593832',leaf='#477146',gold='#ffc66a'
// Use a wide baseline for hillshade so tile boundaries don't look like stairs.
export function slopeLight(dx:number,dy:number){
  return Math.max(-.41,Math.min(.32,(dx*.8+dy*.58)/84))
}
export function mountainLight(p:number){
  const x=xOf(p),span=Math.min(7,x,cols-1-x)
  const dx=lift(p+span)-lift(p-span),dy=lift(p+7*cols)-lift(p-7*cols)
  const close=x>1&&x<cols-2?lift(p+2)-lift(p-2):0
  const near=slopeLight(close,lift(p+2*cols)-lift(p-2*cols))
  const shade=slopeLight(dx*.48,dy*.48)
  return near+Math.min(1,lift(p)/80)*(shade*.66-near*.22)
}
export function ledge(r:Brush,p:number,base:string){
  const x=X(p)-12,y=Y(p)-12,h=lift(p)-lift(p+cols)
  if(h>0)r(x,y+24,24,h,base)
  const light=mountainLight(p)
  if(Math.abs(light)<.01)return
  r(x,y,24,24+Math.max(0,h),(light>0?'rgba(255,244,192,':'rgba(38,42,69,')+Math.abs(light)+')')
}
function flowers(r:Brush,x:number,y:number,n:number,color:string){
  for(let j=0;j<4;j++){
    const u=x-9+j*5,v=y+Math.sin(j*4+n*10)*5
    r(u,v,2,6,leaf);r(u-2,v-1,6,3,color);r(u,v-3,2,6,color);r(u,v,2,2,'#ffda6b')
  }
}
function shrub(r:Brush,x:number,y:number,n:number){
  r(x-10,y+5,22,4,'#222f434a')
  for(const [dx,h] of [[-10,8],[1,11],[-5,15]]){
    r(x+dx,y-h+7,10,h,'#305846');r(x+dx+1,y-h+5,8,h-2,'#649142')
    r(x+dx+2,y-h+5,5,3,'#a7c755')
    if(n<.5)r(x+dx+4,y-h+9,4,4,'#ed604d')
  }
}
function meadow(r:Brush,x:number,y:number,n:number){
  for(let j=0;j<5;j++){
    const u=x-9+4*j,h=7+Math.floor(Math.abs(Math.sin(n*6+j))*8)
    r(u,y+8-h,2,h,'#977a38');r(u-1,y+3-h,4,8,'#e6ac40');r(u-1,y+2-h,3,4,'#ffe693')
  }
}
function crystal(r:Brush,x:number,y:number,c:string){
  for(const [dx,h] of [[-6,13],[6,10],[0,21]]){
    r(x+dx-3,y-h,7,h,'#44445e');r(x+dx-2,y-h,5,h-2,c);r(x+dx-1,y-h-3,3,h-3,'#fffbd4')
  }
}
function waystone(r:Brush,x:number,y:number){
  r(x-4,y-19,9,27,bark);r(x-2,y-15,4,22,'#ab774c')
  r(x-9,y-22,19,5,bark);r(x-6,y-18,13,10,'#ef8e3f');r(x-4,y-17,8,7,'#fff2a1')
  r(x-6,y-26,12,5,'#44656a');r(x-3,y-29,6,4,bark)
}
export function undergrowth(r:Brush,p:number,seed:number,kind:Terrain,season:number){
  const x=X(p),y=Y(p),area=biome(p),n=noise(seed+511,p)
  if(kind==='water'){
    if(n<.10&&area===4){r(x-7,y-3,15,6,'#297b68');r(x-6,y-4,12,4,'#8aba53');r(x-3,y-7,5,5,'#f8a1ae')}
    else if(n<.012){r(x-6,y,10,3,'#256e8370');r(x+4,y-2,3,7,'#256e8370')}
    return
  }
  if(kind!=='grass')return
  const verge=terrain(seed,p+1)==='trail'||terrain(seed,p-1)==='trail'
  const cluster=Math.sin(x*.011+y*.004)+Math.cos(y*.012)+Math.sin((y-x)*.0065)
  if(verge&&n<.055)waystone(r,x,y)
  else if(area===9&&cluster>.9)meadow(r,x,y,n)
  else if(area===7&&n<.15){
    for(let a=0;a<4;a++)r(x-10+a*3,y-a*2,20-a*4,2,a%2?'#ffda97':'#cb914d')
  }else if([5,6,8].includes(area)&&n<.075)crystal(r,x,y,area===6?'#8ce7ff':area===8?'#b48de9':'#ef8043')
  else if(area===4&&n<.32||area===10&&n<.08)meadow(r,x,y,n)
  else if(n<.11&&area!==7&&area!==6)shrub(r,x,y,n)
  else if(n<.20&&area===2){
    r(x-10,y,22,8,bark);r(x-10,y+1,21,4,'#aa6949');r(x+5,y+1,5,6,gold);r(x-3,y-4,3,6,bark)
  }else if(n<.34&&cluster>1.0)flowers(r,x,y,n,['#ff7b70','#fff5bf','#ef9173','#ba9ce3'][season])
  else if(n<.48){
    for(let j=-1;j<=1;j++){
      const u=x+j*4
      r(u,y+Math.abs(j)*2,2,5,'#36523c70');r(u+j*2,y-2+Math.abs(j)*2,2,3,'#36523c70')
    }
  }
}

export function cascade(r:Brush,x:number,y:number,t:number){
  r(x-56,y-8,116,14,'#2a7889')
  r(x-52,y-10,111,12,'#62ced6')
  for(let i=0;i<5;i++){
    const a=x-39+i*16
    r(a,y-94,17,89,'#3c94b2');r(a,y-95,14,86,'#89ebed');r(a,y-96,6,86,'#d8ffff')
    for(let j=0;j<3;j++)r(a+5,y-93+((t/27+i*33+j*24)%72),7,12,'#f2ffff')
    const v=y-9+Math.floor(Math.sin(t/240+i)*3)
    r(a-6,v,25,8,'#efffff');r(a-2,v-4,15,6,'#efffff');r(a-3,v+5,17,3,'#a0ecff')
  }
  for(const d of [-1,1]){
    shrub(r,x+d*50,y-13,.6);shrub(r,x+d*45,y-85,.6)
    r(x+d*53,y-66,3,30,leaf)
    for(let j=0;j<4;j++)r(x+d*53-4,y-67+j*7,8,5,'#85b24a')
  }
}
export function garden(r:Brush,x:number,y:number,area:number){
  for(let i=0;i<5;i++){
    const v=y-56+i*12
    r(x-87,v,174,11,'#a56445');r(x-87,v,174,2,'#cd8656')
    for(let j=0;j<7;j++)flowers(r,x-72+j*24,v,noise(i,j),['#f48a73','#ffdd74','#f4b9df','#fff0c1','#ba9de8'][(area+i)%5])
  }
}
export function sanctuary(r:Brush,x:number,y:number,ruin:boolean){
  for(let i=0;i<4;i++){
    r(x-74+i*4,y-i*6,148-i*8,7,'#665667');r(x-74+i*4,y-i*6,148-i*8,4,'#c1b7a1')
  }
  for(const [dx,h] of [[-52,64],[-30,38],[30,55],[52,64]]){
    const a=x+dx,b=y-18-(ruin?h:64)
    r(a-8,b,16,y-b-16,'#534859');r(a-6,b,11,y-b-18,'#aba499');r(a-5,b,4,y-b-18,'#ddd2af')
    for(const v of [b,y-25]){r(a-11,v,22,8,'#756573');r(a-11,v,22,4,'#f0dda7')}
  }
  if(!ruin){
    for(let j=0;j<7;j++){
      r(x-68+j*9,y-86-j*5,136-j*18,6,'#594359')
      r(x-68+j*9,y-86-j*5,136-j*18,3,'#f2cf8d')
    }
  }
  crystal(r,x,y-26,'#68e7ec')
  for(const d of [-1,1])shrub(r,x+d*62,y-8,.7)
}
export function stall(r:Brush,x:number,y:number,color:string){
  r(x-32,y-38,65,38,bark);r(x-29,y-37,59,33,'#a15e3a')
  for(let i=0;i<9;i++){
    const u=x-36+i*8
    r(u,y-53,8,24,i%2?'#fff0c1':color)
    r(u+1,y-30,6,4,i%2?'#fff0c1':color)
    r(u+3,y-19,6,6,['#f56943','#a7cc4b','#f5bd4d'][i%3])
  }
  r(x-33,y-13,67,6,bark);r(x-33,y-14,67,3,gold)
}
export function animal(r:Brush,x:number,y:number,i:number,t:number){
  const fur=['#d6733c','#fff1cc','#b47c44','#e6d5b6'][i%4]
  const rise=Math.max(0,Math.sin(t/480+i*17))*3
  r(x-9,y+2,21,5,'#26353242')
  for(const d of [-6,6])r(x+d,y-2-rise,3,7,bark)
  y-=rise
  r(x-8,y-9,16,10,bark);r(x-7,y-9,15,8,fur)
  r(x+3,y-15,12,11,fur);r(x+8,y-11,2,3,'#2b273f');r(x+13,y-9,4,3,bark)
  for(const d of [3,10])r(x+d,y-(i%4===1?22:18),3,8,fur)
  if(i%4===0){r(x-15,y-9,9,6,fur);r(x-17,y-12,5,6,'#fff0cb')}
  if(i%4===2)for(const d of [3,11]){r(x+d,y-23,2,9,bark);r(x+d-2,y-20,6,2,bark)}
}
export function uniform(r:Brush,x:number,y:number,role:string){
  const navy='#26364d',white='#fff2cf'
  const coat=(color:string)=>{r(x-7,y-12,14,10,color);r(x-1,y-12,2,8,white)}
  switch(role){
    case '法官':case '律师':
      coat(role==='法官'?'#452e45':navy)
      r(x-4,y-12,8,3,white);r(x-1,y-10,3,5,role==='法官'?'#b74139':'#6085ac')
      if(role==='律师'){r(x+6,y-7,8,8,bark);r(x+8,y-5,4,1,gold)}
      else{r(x-7,y-12,2,9,gold);r(x+5,y-12,2,9,gold)}
      break
    case '警察':case '车站职员':case '船长':
      coat(navy);r(x-9,y-27,18,6,role==='船长'?white:navy)
      r(x-7,y-22,15,2,navy);r(x-1,y-26,3,3,gold)
      r(x+3,y-11,3,3,role==='警察'?gold:white)
      break
    case '救援员':case '工人':case '矿工':
      coat(role==='救援员'?'#ce5135':'#4d7881')
      r(x-7,y-28,14,6,gold);r(x-9,y-24,18,3,'#ef913a')
      r(x-6,y-8,12,2,white)
      if(role==='矿工')r(x-2,y-27,5,5,white)
      break
    case '环保员':case '护林员':case '农户':
      coat('#518453');r(x-11,y-23,22,3,bark);r(x-6,y-28,12,5,role==='农户'?gold:'#7aa149')
      r(x+4,y-13,2,11,bark);r(x+5,y-9,5,6,'#cb8956')
      break
    case '金融监管员':case '银行职员':case '行政员':case '调解员':
      coat(role==='银行职员'?'#346466':'#515578');r(x-2,y-12,4,4,gold)
      r(x+4,y-10,7,9,bark);r(x+5,y-9,5,6,white)
      break
    case '医生':case '科研员':
      coat(white);r(x-1,y-11,2,9,navy)
      if(role==='医生'){r(x-7,y-27,14,5,white);r(x-1,y-27,2,5,'#cf553c');r(x-3,y-25,6,2,'#cf553c')}
      else for(const d of [-6,1]){r(x+d,y-19,6,4,navy);r(x+d+1,y-18,3,2,'#c7ecf4')}
  }
}
