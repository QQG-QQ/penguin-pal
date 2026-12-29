import {regionOf,sightAt,sites} from './worldMap'
import {X,Y,type Brush} from './worldScenery'

type Paint=(x:number,y:number,width:number,height:number,color:string)=>void
const dark='#181528',bark='#553439',oak='#ab6a3f',light='#ffd47d'
// Scanline edges keep the large silhouettes aligned to the same two-pixel grid as the sprite work.
function shape(r:Paint,color:string,points:number[]){
  const ys=points.filter((_,j)=>j%2)
  const end=Math.max(...ys)
  for(let y=Math.min(...ys);y<end;y+=2){
    const cuts:number[]=[]
    for(let j=0;j<points.length;j+=2){
      const k=(j+2)%points.length,a=points[j+1],b=points[k+1]
      if((a>y)===(b>y))continue
      const x=points[j]+(points[k]-points[j])*(y-a)/(b-a)
      cuts.push(Math.round(x/2)*2)
    }
    cuts.sort((a,b)=>a-b)
    for(let i=0;i<cuts.length;i+=2)r(cuts[i],y,cuts[i+1]-cuts[i],2,color)
  }
}
function oval(r:Paint,x:number,y:number,w:number,h:number,c:string){
  for(let j=-h;j<h;j+=2){
    const a=Math.round(w*Math.sqrt(1-((j+1)/h)**2))
    r(x-a,y+j,a*2,2,c)
  }
}
function vine(r:Paint,x:number,y:number,h:number){
  for(let i=0;i<h;i+=5){
    const a=x+Math.round(Math.sin(i*.15)*3)
    r(a,y+i,3,6,'#203a32');r(a+(i%2?-4:2),y+i,5,4,i%2?'#62933d':'#a6c949')
  }
}
function rootHall(r:Paint){
  shape(r,'#332438',[-99,0,-70,-75,-17,-138,61,-112,95,0])
  for(const d of [-1,1]){
    const log:Paint=(x,y,w,h,c)=>r(d<0?-x-w:x,y,w,h,c)
    shape(log,bark,[-18,-169,49,-151,53,-81,75,-41,124,-7,133,5,43,-1,31,-63,-18,-81])
    shape(log,oak,[5,-155,34,-138,38,-77,57,-37,101,-5,64,-13,41,-52,23,-69])
    shape(log,'#e09e55',[23,-120,32,-106,30,-89,15,-73,35,-105,43,-56,34,-92])
    shape(log,'#7b472f',[33,-87,33,-29,16,1,40,-16,51,-51])
    for(let i=0;i<7;i++){
      const x=12+i*13,y=-146+Math.sin(i*1.9)*14+i*3
      oval(log,x,y,36,26,'#174438');oval(log,x,y-7,33,23,'#39704a')
      oval(log,x-6,y-17,24,13,'#73ad4a');oval(log,x-11,y-21,12,6,'#b2d95c')
    }
    vine(log,65,-115,54);vine(log,26,-97,30)
  }
  shape(r,dark,[-37,-3,-26,-42,-6,-65,16,-46,30,-16,26,-3])
  for(let j=0;j<5;j++)r(-23-j*4,j*5-9,45+j*8,4,'#847354')
}
function fungus(r:Paint,t:number){
  shape(r,'#341d47',[-90,0,-71,-71,-42,-89,0,-71,52,-103,85,-24,75,0])
  shape(r,'#131630',[-57,0,-42,-49,-12,-64,18,-39,56,-72,44,0])
  for(const [x,y,a] of [[-81,3,35],[66,7,27],[-49,10,12],[95,3,15],[32,4,10],[-21,-3,6]]){
    const c=x<0?'#67fff3':'#ffa6ed'
    r(x-a*.29,y-a*1.9,a*.58,a*2,'#b492d1')
    r(x-a*.18,y-a*1.9,a*.24,a*1.9,'#fae6d8')
    oval(r,x,y-a*1.8,a,a*.57,'#5c3276');oval(r,x,y-a*2,a,a*.56,c)
    oval(r,x,y-a*2.1,a*.92,a*.54,x<0?'#3891bd':'#af4f96')
    oval(r,x-a*.28,y-a*2.22,a*.36,a*.19,c)
  }
  for(let j=0;j<21;j++)r(Math.sin(4*j+t/3300)*92,-24-Math.cos(j*3+t/1300)*26,3,3,j%2?'#83fff1':'#ffd6ff')
}
function iceFissure(r:Paint){
  shape(r,'#286499',[-116,0,-94,-71,-79,-104,-46,-90,-22,-118,41,-98,90,-78,117,0])
  shape(r,'#65bcdc',[-105,0,-79,-110,-48,-99,-9,-126,8,-114,-20,-41,-6,-12])
  shape(r,'#8fdff0',[24,-116,81,-93,114,-4,46,1,41,-48])
  shape(r,'#0d244f',[-46,2,-13,-52,-28,-75,14,-122,5,-83,30,-64,18,-34,46,0])
  shape(r,'#f7ffff',[-118,-32,-82,-114,-49,-109,-13,-134,16,-122,-31,-83,-41,-66,-70,-89])
  shape(r,'#defaff',[24,-118,89,-95,121,-16,73,-54,54,-86,44,-82])
  for(const [x,y,h] of [[-73,-84,58],[-60,-81,27],[-49,-79,43],[-32,-81,21],[43,-87,42],[66,-75,55],[84,-47,29]]){
    shape(r,'#50aacd',[x-8,y,x+7,y,x+2,y+h+5])
    shape(r,'#f3ffff',[x-7,y,x+2,y,x,y+h])
  }
  shape(r,'#6cb6da',[-14,-10,20,-14,51,1,12,9,33,18,-34,33,-5,14,-40,7])
  shape(r,'#ccf6ff',[-16,-8,3,-7,-19,5,12,11,-39,7])
}
function volcanic(r:Paint,t:number){
  shape(r,'#3b2634',[-110,0,-96,-49,-68,-106,-44,-82,-26,-125,41,-80,56,-94,118,0])
  shape(r,'#a22e25',[-66,0,-33,-94,6,-105,50,-68,67,-4])
  shape(r,'#ff7422',[-54,-1,-20,-83,17,-79,25,-46,49,-6])
  shape(r,'#241424',[-48,-1,-14,-77,12,-64,21,-39,38,-4])
  for(const d of [-1,1])for(let i=0;i<4;i++){
    const x=d*(57+i*16),h=91-i*18+Math.sin(i*3)*14
    r(x-9,-h,19,h+3,d>0?'#332433':'#4d2c36');r(x-9,-h,6,h,'#8b4236')
    r(x-10,-h,21,5,'#cb6242')
  }
  shape(r,'#e74420',[-38,-12,34,-16,58,0,24,6,82,25,28,29,-11,6,-61,0])
  shape(r,'#ffb322',[-17,-10,26,-11,8,0,64,22,30,18,-2,1,-48,-4])
  for(let j=0;j<16;j++)r(Math.cos(j*57)*49,-(j*41+t/38)%84,3,4,light)
}
function slot(r:Paint){
  for(const d of [-1,1]){
    const side:Paint=(x,y,w,h,c)=>r(d<0?-x-w:x,y,w,h,c)
    for(let j=0;j<10;j++){
      const u=18+Math.round(12*Math.sin(.7*j+d*2)),len=100-j*5
      side(u,-11*j-11,len,13,['#893b35','#c75c33','#db7f42'][j%3])
      side(u,-11*j-11,len,3,'#ffb858');side(u,-11*j-9,10,9,'#813233')
    }
  }
  shape(r,'#391f30',[-29,-6,1,-46,-9,-74,12,-116,9,-83,26,-44,8,1])
  shape(r,'#ffd388',[-10,-8,20,-5,36,4,-10,10,-28,22,-53,23,3,0])
}
function sinkhole(r:Paint){
  for(let j=0;j<6;j++){
    oval(r,0,-22-j*2,104-j*12,51-j*6,['#5d4644','#edc38a','#ae754e','#936347','#624044',dark][j])
  }
  for(let i=0;i<6;i++){
    const x=-80+9*i,y=-34-i*6
    r(x,y,6,20,'#6e5351');r(x+2,y-3,5,21,'#fff0c5')
    r(x+6,y-6,11,6,'#fff0c5')
  }
  for(let j=0;j<9;j++){
    r(37,-4-j*5,4,5,oak);r(62,-4-j*5,4,5,oak)
    if(j%2)r(36,-4-j*5,31,4,light)
  }
}
function marshCave(r:Paint,t:number){
  shape(r,'#59786b',[-128,-6,-109,-58,-37,-65,-7,-94,91,-82,132,0])
  shape(r,'#263e51',[-111,-2,-72,-46,5,-59,46,-50,61,-29,92,0])
  shape(r,'#102339',[-72,1,-44,-27,15,-48,41,-23,58,1])
  shape(r,'#89b958',[-128,-32,-110,-60,-54,-76,-34,-74,-9,-96,73,-94,94,-69,40,-79,-26,-58])
  oval(r,0,-2,108,18,'#528e85');oval(r,15,19,72,17,'#528e85')
  for(let j=0;j<14;j++)r(64*Math.sin(j*5+t/1100),-10+j*3,14,2,'#b5fff0')
  for(let j=0;j<16;j++){
    const x=Math.sin(j*2)*21+(j%2?85:-85),h=25+Math.sin(j*4)*13
    r(x,-h,3,h+3,'#7da94a');r(x-1,-h-8,5,14,'#814532')
  }
  for(let j=0;j<6;j++)vine(r,j*23-52,-68,18+5*j)
}
function tideArch(r:Paint,t:number){
  oval(r,0,8,115,23,'#318aad')
  shape(r,'#2a3b53',[-115,4,-83,-104,-36,-138,-9,-113,48,-108,85,-70,107,7])
  shape(r,'#52677b',[-119,1,-82,-105,-34,-141,-13,-115,57,-110,109,3,62,-4,34,-72,-43,-60,-55,0])
  shape(r,'#a2b2b1',[-119,-2,-84,-113,-39,-147,-8,-122,59,-110,77,-76,33,-92,-38,-93,-82,-44])
  shape(r,'#eaeee2',[-102,-77,-83,-116,-39,-147,-6,-121,60,-111,-44,-114])
  shape(r,'#142437',[-56,5,-36,-49,-6,-73,25,-64,43,-11,53,3])
  shape(r,'#348db0',[-56,-3,-9,-34,41,-12,71,26,34,55,-61,42])
  for(let j=0;j<7;j++){
    const x=14*Math.sin(j*4+t/1600)-42,y=-8+j*9
    r(x,y,69,3,'#b1e7f3');r(x+18,y+3,27,3,'#f2fcff')
  }
}
function coralHole(r:Paint,t:number){
  for(const [w,h,c] of [[108,46,'#528584'],[101,40,'#73dfc7'],[83,33,'#2a9eb2'],[59,24,'#195378'],[40,16,'#132d55']] as const)
    oval(r,0,0,w,h,c)
  for(let j=0;j<17;j++){
    const x=Math.cos(j*2)*93,y=Math.sin(j*2)*32,h=24+Math.cos(j*3)*13
    const c=j%3?'#fa705c':'#ffc476'
    r(x,y-h,7,h+2,c);r(x-6,y-h+8,17,5,c);r(x-8,y-h,5,12,c);r(x+9,y-h+3,4,9,c)
    r(x,y-h,7,4,'#ffe6c5')
  }
  for(let j=0;j<8;j++)oval(r,Math.cos(j*4)*28,-(j*9+t/66)%56,3,3,'#c4fffa')
}
function chalkShelter(r:Paint){
  shape(r,'#604639',[-117,0,-85,-62,-52,-68,-52,-90,116,-69,80,0])
  shape(r,'#efd6a0',[-116,0,-86,-68,-58,-73,-54,-86,109,-76,89,-53,-49,-46,-71,-5])
  shape(r,'#fff3cb',[-82,-48,-65,-83,-34,-99,105,-77,74,-67,-22,-64])
  shape(r,'#82ab46',[-90,-64,-58,-90,16,-108,112,-82,78,-72,32,-82,-17,-74])
  shape(r,dark,[-62,2,-42,-39,3,-49,64,-34,51,-16,75,3])
  for(const x of [-72,46,76]){
    r(x,-54,16,55,'#af8759');r(x,-54,10,51,'#ffe5af')
    for(const y of [-49,-40,-16])r(x,y,14,3,'#dfac72')
  }
  for(let i=0;i<14;i++){
    const x=i*12-65,y=-85-Math.sin(i*.25)*13
    r(x,y-6,3,13,'#56873e');r(x-3,y-8,9,6,i%2?'#fff5ce':'#f9a82e')
  }
}
function belfry(r:Paint){
  for(const d of [-1,1]){
    const x=d*53
    r(x-17,-94,34,91,'#433444');r(x-13,-91,24,86,'#a35e40')
    for(let j=0;j<9;j++)r(x-13,-j*10-10,22,3,'#d58a54')
  }
  r(-84,-94,168,18,bark);r(-80,-91,160,8,oak)
  r(-34,-79,68,70,dark);r(-3,-84,6,23,'#d6b872')
  for(let j=0;j<6;j++)r(-10-j*2,-66+j*4,20+j*4,5,j%2?'#e5a44a':'#ffe395')
  r(-23,-42,46,5,light);r(-4,-37,8,7,oak)
  for(let j=0;j<4;j++)r(-39-j*6,-13+j*6,78+12*j,5,'#ceac80')
}
function hillside(r:Paint){
  for(const [a,b,c] of [[96,60,'#354c36'],[90,59,'#578341'],[84,53,'#99be59'],[71,45,'#c0d76b']] as const)
    oval(r,0,-16,a,b,c)
  shape(r,'#53443f',[-66,6,-24,-48,10,-58,52,-31,60,2])
  shape(r,dark,[-53,5,-15,-40,6,-43,36,-21,23,3])
  for(let j=0;j<12;j++){
    const x=j*13-72,y=-43-Math.sin(j*.28)*24
    vine(r,x,y,15+j%4*6)
  }
}
export function naturalCave(brush:Brush,p:number,t:number){
  const area=regionOf(p),x=X(p),y=Y(p)-6
  const r:Paint=(u,v,a,b,c)=>brush(x+u,y+v,a,b,c)
  if(sightAt.get(p)?.kind==='mine'){
    switch(area){
      case 0:hillside(r);break
      case 9:chalkShelter(r);break
      case 1:belfry(r);break
      case 2:rootHall(r);break
      case 3:fungus(r,t);break
      case 4:marshCave(r,t);break
      case 10:tideArch(r,t);break
      case 11:coralHole(r,t);break
      case 5:volcanic(r,t);break
      case 6:iceFissure(r);break
      case 7:slot(r);break
      case 8:sinkhole(r);break
    }
    return true
  }
  if(p===sites.mine){
    shape(r,'#433543',[-44,0,-36,-43,8,-65,51,-31,42,0])
    shape(r,dark,[-25,0,-11,-35,8,-44,25,-8,23,0])
  }else return false
  return true
}
