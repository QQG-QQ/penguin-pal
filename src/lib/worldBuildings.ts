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
  // Era 0: distinct micro/small primitive structures matching each building name
  if(era===0){
    switch(kind){
      case '茅草屋':{
        const h=16+level*3
        r(-16,-h,32,h+2,ink);r(-14,-h,28,h,'#a37b52')
        for(let j=0;j<5;j++){const w=20-j*3;r(-w,-h-j*3,w*2,4,ink);r(-w+2,-h-j*3,w*2-4,2,j%2?'#c79a4c':'#e3bd68')}
        r(-4,-11,8,12,ink);r(-3,-10,6,10,'#4a3223')
        return true
      }
      case '木棚':{
        for(const x of [-15,12])r(x,-20,3,22,'#6b472b')
        r(-18,-23,36,5,ink);r(-17,-22,34,3,'#b67d46')
        for(let j=0;j<3;j++)r(-11+j*8,-8,7,8,'#8c5832')
        return true
      }
      case '石器棚':{
        for(const x of [-15,12])r(x,-19,4,21,'#6d6a6e')
        r(-18,-22,36,5,ink);r(-17,-21,34,3,'#9e9384')
        r(-9,-9,10,9,'#7e828c');r(-7,-11,6,4,'#c7c3b8');r(4,-7,7,7,'#5c606b')
        return true
      }
      case '篝火作坊':{
        for(const x of [-18,14])r(x,-20,3,22,'#6b472b')
        r(-20,-22,40,4,'#a86d3f')
        for(const dx of [-7,0,7])r(dx-2,-4,5,5,'#6b6669')
        const fl=Math.round(Math.sin(t/120)*2)
        r(-4,-13-fl,8,10+fl,'#e85a24');r(-2,-11-fl,4,7+fl,'#ffd55c')
        r(8,-12,8,12,'#855332');r(9,-15,6,3,'#b8b0a6')
        return true
      }
      case '土窖':{
        for(let j=0;j<5;j++){const w=19-j*3;r(-w,-4-j*3,w*2,4,j>2?'#698f46':'#7b5f42')}
        r(-6,-11,12,12,ink);r(-5,-10,10,10,'#5d3b27');r(-2,-6,4,2,'#d4a65a')
        return true
      }
      case '巫医草棚':{
        r(-15,-18,30,20,ink);r(-13,-17,26,18,'#947858')
        for(let j=0;j<5;j++){const w=19-j*3;r(-w,-18-j*3,w*2,4,'#4d7845')}
        r(-4,-11,8,12,'#3c2b22')
        r(15,-27,3,29,'#6d4429');r(12,-25,9,3,'#df5c40');r(13,-20,7,3,'#52c4a8')
        r(-12,-14,4,7,'#5da84e');r(8,-14,4,7,'#b55d96')
        return true
      }
      case '木栅哨岗':{
        for(let x=-18;x<=16;x+=5){r(x,-14,4,16,'#6e472b');r(x+1,-16,2,3,'#a97648')}
        r(-7,-32,14,20,ink);r(-6,-31,12,18,'#9e6a3d')
        r(-10,-34,20,4,'#6d4429');r(-2,-38,4,5,'#ff9438')
        return true
      }
      case '木笼拘留营':{
        r(-18,-18,36,20,ink);r(-16,-16,32,16,'#4d3b2f')
        for(let x=-14;x<=14;x+=4)r(x,-17,2,18,'#a37648')
        r(-19,-20,38,4,'#6e472b');r(-3,-9,6,5,'#7f8c96')
        return true
      }
      default:return false
    }
  }
  // Era 1 & Era 2 bespoke models matching building names & size tiers
  if(era===1||era===2){
    switch(kind){
      case '砖木民居':{
        const h=24+level*10
        r(-23,-h,46,h+2,ink);r(-21,-h,42,h,'#efe4cc')
        for(const x of [-21,-7,7,18])r(x,-h,3,h,'#6d4834')
        r(-21,-Math.floor(h/2),42,2,'#6d4834')
        for(let j=0;j<5;j++){const w=26-j*3;r(-w,-h-j*3,w*2,4,ink);r(-w+2,-h-j*3,w*2-4,2,'#506470')}
        r(-5,-14,10,15,ink);r(-4,-13,8,13,'#8a4e32')
        for(const x of [-16,9])r(x,-14,6,8,night?'#ffd26c':'#6999a4')
        return true
      }
      case '铁匠铺':{
        r(-24,-24,48,26,ink);r(-22,-23,44,24,'#7a6b65')
        r(11,-42,9,22,ink);r(12,-41,7,20,'#5c4340')
        const s=(t/105)%14;r(13+s*0.2,-46-s,6,5,'#5e596099')
        for(let j=0;j<4;j++){const w=27-j*3;r(-w,-24-j*3,w*2,4,'#454b54')}
        r(-16,-15,15,16,ink);r(-14,-13,11,13,'#c94022');r(-12,-9,7,7,'#ffbe42')
        r(4,-9,12,5,'#3f4652');r(6,-4,8,5,'#5c6370')
        return true
      }
      case '集市':{
        for(const [dx,col] of [[-19,'#d4523a'],[1,'#3e8699']] as const){
          for(const p of [dx,dx+16])r(p,-22,3,24,'#7b4d31')
          r(dx-2,-26,22,7,ink)
          for(let j=0;j<5;j++)r(dx-1+j*4,-25,4,5,j%2?cream:col)
          r(dx,-9,19,10,'#9e613b')
          for(let j=0;j<4;j++)r(dx+2+j*4,-12,3,4,j%2?'#f29b42':'#7fb352')
        }
        return true
      }
      case '私塾':{
        r(-24,-24,48,26,ink);r(-22,-23,44,24,'#ede3cb')
        for(let j=0;j<5;j++){const w=28-j*3;r(-w,-24-j*3,w*2,4,ink);r(-w+1,-24-j*3,w*2-2,2,'#3c5664')}
        r(-8,-23,16,6,'#5b3228');r(-6,-21,12,2,'#ffd87a')
        r(-6,-14,12,15,ink);r(-5,-13,10,13,'#7a442d')
        for(const x of [-18,11])r(x,-15,7,8,night?'#ffd26c':'#78a9b5')
        return true
      }
      case '石砌监牢':case '砖石监牢':{
        const big=kind==='砖石监牢',w=big?27:22,h=big?28:22
        r(-w,-h,w*2,h+2,ink);r(-w+2,-h+2,w*2-4,h-2,big?'#6e6a73':'#7f858c')
        for(let x=-w;x<w-2;x+=8)r(x,-h-4,6,5,'#555a63')
        for(const wx of [-12,6]){
          r(wx,-h+8,7,8,ink);r(wx+2,-h+8,1,8,'#b5bcc4');r(wx+4,-h+8,1,8,'#b5bcc4')
        }
        r(-6,-13,12,14,ink);r(-5,-12,10,12,'#3d434d')
        for(let x=-4;x<=4;x+=3)r(x,-12,1,12,'#9aa3ad')
        return true
      }
      case '砖瓦联排楼':{
        const h=32+level*11
        r(-29,-h,58,h+2,ink);r(-27,-h,54,h,'#c67a5c')
        r(-1,-h,2,h,'#6b3b30')
        for(let j=0;j<5;j++){const w=32-j*3;r(-w,-h-j*3,w*2,4,ink);r(-w+2,-h-j*3,w*2-4,2,'#5b3f44')}
        for(let y=16;y<h;y+=14)for(const x of [-22,-11,4,15]){
          r(x,-y,7,9,ink);r(x+1,-y+1,5,7,night&&(x+y+variant)%3?'#ffd26c':'#6c9eab')
        }
        for(const dx of [-15,10]){r(dx,-12,8,13,ink);r(dx+1,-11,6,11,'#6d3f2b')}
        return true
      }
      case '砖窑':{
        r(-24,-22,48,24,ink);r(-22,-21,44,22,'#a64f3a')
        r(-8,-44,14,24,ink);r(-6,-43,10,22,'#873c2d')
        const s=(t/100)%16;r(-4+s*0.2,-48-s,6,5,'#645b6188')
        r(-7,-13,14,14,ink);r(-5,-11,10,11,'#e85a24');r(-3,-8,6,6,'#ffd55c')
        for(let j=0;j<3;j++)r(14,-6-j*4,10,3,'#c45d42')
        return true
      }
      case '火药工坊':{
        r(-26,-26,52,28,ink);r(-24,-25,48,26,'#676870')
        r(-28,-29,56,5,'#454952')
        r(16,-40,2,14,ink);r(18,-40,10,6,'#d93b2e')
        r(-8,-16,16,17,ink);r(-6,-14,12,14,'#3c3e45')
        for(const bx of [-21,12]){r(bx,-9,8,10,'#7d4a2d');r(bx,-6,8,2,'#2a2a2e')}
        return true
      }
      case '商行':{
        const h=34+level*9
        r(-29,-h,58,h+2,ink);r(-27,-h,54,h,'#e6c387')
        r(-31,-h-4,62,6,ink);r(-29,-h-3,58,4,'#3c6778')
        r(-15,-h-10,30,8,'#7c352c');r(-11,-h-7,22,2,'#ffd86b')
        for(let y=18;y<h;y+=14)for(const x of [-21,-9,5,17]){
          r(x,-y,7,9,ink);r(x+1,-y+1,5,7,night?'#ffd26c':'#6999a4')
        }
        r(-10,-16,20,17,ink);r(-8,-14,16,14,'#7a462f')
        return true
      }
      case '书院':{
        const h=34+level*9
        r(-30,-h,60,h+2,ink);r(-28,-h,56,h,'#efe4cc')
        for(let j=0;j<5;j++){const w=34-j*3;r(-w,-h-j*3,w*2,4,ink);r(-w+2,-h-j*3,w*2-4,2,'#2f5b61')}
        r(-11,-h+4,22,6,'#522e24');r(-8,-h+6,16,2,'#ffd86b')
        for(const x of [-22,-11,6,17])r(x,-20,7,10,night?'#ffd26c':'#6fa6b0')
        r(-7,-15,14,16,ink);r(-6,-14,12,14,'#703e28')
        return true
      }
      case '兵营':{
        const h=28+level*7
        r(-30,-h,60,h+2,ink);r(-28,-h,56,h,'#7b787d')
        for(let x=-30;x<=24;x+=10)r(x,-h-5,7,6,'#56545c')
        r(-2,-h-22,2,18,ink);r(0,-h-21,14,8,'#c93830');r(3,-h-19,4,4,'#ffd86b')
        r(-10,-17,20,18,ink);r(-8,-15,16,15,'#4c362c')
        for(const sx of [-22,15]){r(sx,-16,6,9,ink);r(sx+1,-15,4,7,night?'#ffbe55':'#515a66')}
        return true
      }
      default:return false
    }
  }
  // Era 3: distinct industrial buildings with larger factory proportions
  if(era===3){
    const h=38+level*12
    switch(kind){
      case '红砖公寓':{
        r(-30,-h,60,h+2,ink);r(-28,-h,56,h,'#a84f40')
        r(-31,-h-4,62,5,'#4e5863')
        for(let y=12;y<h-2;y+=12)for(const x of [-22,-11,2,13]){
          r(x,-y,8,8,ink);r(x+1,-y+1,6,6,night&&(x+y+variant)%3?'#ffcf68':'#6e8f9e')
          r(x-1,-y+8,10,2,'#3c444d')
        }
        r(-7,-14,14,15,ink);r(-6,-13,12,13,'#5c352d')
        return true
      }
      case '红砖监狱':{
        r(-32,-26,64,28,ink);r(-30,-25,60,26,'#9c4a3e')
        r(-32,-28,64,3,'#b8c2cc')
        r(18,-44,12,46,ink);r(20,-42,8,42,'#6a737d')
        r(21,-40,6,6,night?'#ffeb8a':'#4e5a66')
        for(const wx of [-22,-10,2]){r(wx,-18,7,8,ink);r(wx+3,-18,1,8,'#c0c8d0')}
        r(-8,-12,14,13,ink);r(-6,-11,10,11,'#3a3e47')
        return true
      }
      case '机械厂':{
        r(-33,-32,66,34,ink);r(-31,-31,62,32,'#825951')
        for(let x=-31;x<24;x+=18){r(x,-40,16,9,'#4b5661');r(x+2,-41,11,3,'#92c4d4')}
        r(22,-54,7,26,'#544042');r(22,-47,7,3,cream)
        const s=(t/105)%16;r(23+s*0.2,-58-s,6,5,'#57535c88')
        r(-10,-24,14,14,'#3c4652');r(-7,-21,8,8,'#d6a952');r(-5,-19,4,4,'#3c4652')
        r(-25,-14,12,15,ink);r(10,-16,16,17,'#47535e')
        return true
      }
      case '重工冶炼厂':{
        r(-34,-34,68,36,ink);r(-32,-33,64,34,'#59535a')
        for(const cx of [-22,18]){
          r(cx,-60,9,30,ink);r(cx+1,-59,7,28,'#6d3d35');r(cx+1,-52,7,3,cream)
          const s=(t/95+cx)%18;r(cx+1+s*0.2,-64-s,7,5,'#4c464f99')
        }
        r(-12,-46,24,46,'#424854');r(-8,-16,16,15,'#d94624');r(-5,-12,10,9,'#ffd252')
        return true
      }
      case '化肥厂':{
        r(-32,-28,42,30,ink);r(-30,-27,38,28,'#7c8a85')
        for(const tx of [12,24]){r(tx,-40,10,42,ink);r(tx+1,-39,8,40,'#b5c2bd');r(tx+1,-32,8,3,'#5c9e64')}
        r(-14,-34,28,3,'#55626b');r(-22,-46,6,20,'#5d5052')
        r(-24,-14,14,15,'#3f4b4a')
        return true
      }
      case '食品加工厂':{
        r(-32,-30,44,32,ink);r(-30,-29,40,30,'#d4a66a')
        r(14,-44,18,46,ink);r(16,-43,14,44,'#d9d2c1');r(16,-35,14,3,'#588a4f')
        r(-26,-22,32,7,'#5c7885');r(-24,-11,26,12,'#4d3b2d')
        return true
      }
      case '炼油厂':{
        r(-32,-24,38,26,ink);r(-30,-23,34,24,'#606873')
        r(-14,-52,10,32,ink);r(-12,-51,6,30,'#9faab5')
        r(10,-28,22,28,ink);r(12,-26,18,24,'#cfd6dc');r(12,-17,18,3,'#d95f36')
        r(24,-54,4,30,'#454b54');r(23,-58,6,5,'#ff8a2b')
        return true
      }
      case '发电站':{
        r(-32,-32,44,34,ink);r(-30,-31,40,32,'#6c7682')
        r(-24,-22,28,10,night?'#ffd26c':'#78a7b8')
        r(-6,-20,12,12,'#f2c14e')
        for(const d of [-1,1])for(let i=0;i<10;i++)r(22+d*i*0.9,-48+i*4,3,5,'#4b5766')
        r(13,-42,18,3,'#3c4754');r(13,-32,18,3,'#3c4754')
        return true
      }
      case '兵工厂':{
        r(-34,-34,68,36,ink);r(-32,-33,64,34,'#4f5761')
        r(-34,-37,68,5,'#353b42')
        r(-9,-28,18,16,'#7a312c');r(-5,-25,10,10,'#d9b154')
        for(const x of [-26,16])r(x,-22,9,10,night?'#ffcf68':'#6e8394')
        r(-12,-12,24,13,ink);r(-10,-11,20,11,'#2c3138')
        return true
      }
      default:return false
    }
  }
  // Era 4: distinct modern buildings (60-76px wide, high-contrast functional silhouettes)
  if(era===4){
    const h=48+level*15
    switch(kind){
      case '现代高层':{
        r(-28,-h,56,h+2,ink);r(-26,-h,52,h,'#4d7394')
        for(let y=10;y<h-4;y+=10)for(let x=-21;x<=15;x+=10){
          r(x,-y,7,7,night&&(x+y+variant)%2?'#9ef2ff':'#7cc2db')
          r(x,-y,7,2,'#dcf8ff')
        }
        r(-26,-h-4,52,5,'#354b5e');r(14,-h-22,2,18,slate);r(13,-h-24,4,3,night?'#ff5252':'#7af0ff')
        return true
      }
      case '现代矫正中心':{
        r(-34,-32,68,34,ink);r(-32,-31,64,32,'#9aa7b3')
        for(let x=-26;x<=20;x+=11)r(x,-22,7,8,night?'#9feaff':'#4c697d')
        r(-34,-35,68,3,'#58e0ff');r(20,-48,10,16,'#627280');r(22,-51,6,4,'#ff5447')
        return true
      }
      case '光伏电站阵':{
        r(-36,-10,72,12,'#53606b')
        for(let row=0;row<2;row++)for(let col=-32;col<=16;col+=16){
          const py=-26+row*12
          r(col,py,14,10,ink);r(col+1,py+1,12,8,'#1d559c')
          r(col+2,py+2,10,2,night?'#3d6ea8':'#8ce6ff');r(col+6,py+1,1,8,'#8ce6ff88')
        }
        r(24,-24,12,24,ink);r(25,-23,10,22,'#d5e3ed');r(27,-19,6,4,'#48e08a')
        return true
      }
      case '智能温室群':{
        for(const dx of [-32,2]){
          r(dx,-28,30,30,ink);r(dx+2,-26,26,26,'#9ee4ed')
          r(dx+4,-32,22,6,'#c9f7ff');r(dx+8,-35,14,4,'#e8ffff')
          for(let y=-20;y<=-6;y+=7){r(dx+4,y,22,4,'#52b858');r(dx+4,y-2,22,2,'#8be878')}
        }
        return true
      }
      case '无人机港':{
        r(-36,-16,72,18,ink);r(-34,-15,68,16,'#4d5d6e')
        r(-28,-12,38,10,'#32404f')
        r(-18,-11,4,8,'#ffd866');r(-6,-11,4,8,'#ffd866');r(-14,-8,8,2,'#ffd866')
        r(14,-40,18,40,ink);r(16,-38,14,36,'#d8e7f2');r(18,-34,10,8,'#60d8f0')
        const hover=Math.round(Math.sin(t/180)*3)
        r(-16,-24+hover,14,3,'#25303b');r(-19,-26+hover,6,2,'#7cf0ff');r(-5,-26+hover,6,2,'#7cf0ff')
        return true
      }
      case '科研中心':{
        r(-34,-34,68,36,ink);r(-32,-33,64,34,'#dde9f2')
        for(let j=0;j<5;j++){const w=22-j*3;r(-w-8,-34-j*3,w*2,4,'#8ecbe0')}
        r(16,-54,3,22,slate);r(10,-52,15,4,'#b8d8e8');r(16,-56,4,3,'#58e0ff')
        for(let x=-26;x<=20;x+=12)r(x,-22,8,10,night?'#9ef2ff':'#5c9eb8')
        return true
      }
      case '冷链物流':{
        r(-36,-30,72,32,ink);r(-34,-29,68,30,'#dfeef5')
        r(-34,-29,68,6,'#3f8ec4')
        for(const dx of [-26,-4,18]){r(dx,-18,16,19,'#314354');r(dx+2,-16,12,4,'#9feaff')}
        r(-20,-36,16,7,'#78c8e8');r(6,-36,16,7,'#78c8e8')
        return true
      }
      case '电子晶圆厂':{
        r(-36,-34,72,36,ink);r(-34,-33,68,34,'#cfe3f0')
        r(-34,-24,68,4,'#2b78c4')
        r(-12,-28,24,18,'#1c324a');r(-8,-24,16,10,'#4be3c2');r(-4,-21,8,4,'#ffd866')
        for(let x=-28;x<=22;x+=10)r(x,-39,6,6,'#7c93a6')
        return true
      }
      case '自动化工厂':case '精密合金厂':{
        const alloy=kind==='精密合金厂'
        r(-36,-34,72,36,ink);r(-34,-33,68,34,alloy?'#6c7a87':'#7c92a6')
        for(let x=-32;x<=18;x+=18){r(x,-42,16,9,'#3c4e5e');r(x+2,-43,12,3,'#78e4ff')}
        r(-26,-16,52,5,alloy?'#ff9848':'#5ee6b5')
        r(-10,-12,20,13,'#2f3c47')
        return true
      }
      default:return false
    }
  }
  // Era 5: near-future mega structures (64-82px wide)
  if(era===5){
    const h=56+level*15
    switch(kind){
      case '生态塔楼':{
        r(-30,-h,60,h+2,'#34495c');r(-28,-h+2,56,h-2,'#e5f4fa')
        for(let y=12;y<h-6;y+=14){
          r(-24,-y,48,4,'#5cd8f0')
          r(-26,-y+4,8,6,'#4cb859');r(18,-y+4,8,6,'#4cb859')
        }
        r(-20,-h-8,40,9,'#63c76b');r(-12,-h-14,24,7,'#9beeff')
        return true
      }
      case '垂直农塔':{
        r(-26,-h-6,52,h+8,'#304b5e');r(-24,-h-4,48,h+4,'#9fe0f0')
        for(let y=10;y<h;y+=10){
          r(-21,-y,42,4,'#47cc64');r(-21,-y-2,42,2,'#f28cff')
        }
        r(-16,-h-12,32,8,'#d6f6ff')
        return true
      }
      case '聚变电站':case '晶核反应堆':{
        const crystal=kind==='晶核反应堆',glow=crystal?'#c47aff':'#5ceeff'
        r(-38,-28,76,30,ink);r(-36,-27,72,28,'#d2e4f0')
        r(-22,-44,44,20,'#5d7a94')
        const pulse=Math.round(Math.sin(t/220)*2)
        r(-14-pulse,-40-pulse,28+pulse*2,12+pulse*2,glow)
        r(-8,-37,16,6,'#ffffff')
        if(crystal){r(-6,-56,12,14,'#a05ce6');r(-3,-60,6,8,'#e5b8ff')}
        return true
      }
      case '机甲工坊':{
        r(-38,-44,76,46,ink);r(-36,-43,72,44,'#526478')
        r(-22,-36,44,36,'#232f3d')
        r(-10,-32,20,10,'#9ab8cc');r(-14,-22,28,12,'#7898b0');r(-12,-10,8,10,'#5c7890');r(4,-10,8,10,'#5c7890')
        r(-6,-29,12,3,'#5ef2ff')
        r(-36,-48,72,5,'#d99b38')
        return true
      }
      case '医疗舱中心':{
        r(-34,-42,68,44,ink);r(-32,-41,64,42,'#edf7fc')
        r(-6,-36,12,24,'#38c9b8');r(-12,-30,24,12,'#38c9b8')
        for(const x of [-26,18])r(x,-18,8,14,'#7ee8f7')
        r(-18,-48,36,7,'#b5e8f2')
        return true
      }
      case '量子实验室':{
        r(-34,-34,68,36,ink);r(-32,-33,64,34,'#d9e9f5')
        for(let j=0;j<5;j++){const w=22-j*3;r(-w,-36-j*4,w*2,5,j%2?'#5ceeff':'#b8f4ff')}
        r(-4,-60,8,24,'#60e0ffaa');r(-8,-46,16,4,'#ff82ef')
        return true
      }
      case '隔离矫正塔':{
        r(-24,-54,48,56,ink);r(-22,-53,44,54,'#5b6c7d')
        for(let y=14;y<50;y+=12)r(-16,-y,32,4,'#8aa2b8')
        r(-26,-44,52,3,'#ff5252');r(-26,-24,52,3,'#5ceeff')
        return true
      }
      case '纳米制造厂':case '细胞蛋白工厂':{
        const bio=kind==='细胞蛋白工厂'
        r(-36,-36,72,38,ink);r(-34,-35,68,36,'#dcebf5')
        for(let x=-26;x<=18;x+=14){
          r(x,-30,10,24,'#31485c');r(x+2,-28,6,20,bio?'#4ee6a8':'#8a7dff')
        }
        return true
      }
      default:return false
    }
  }
  // Era 6: interstellar structures proportioned cleanly to avoid clipping neighboring streets
  if(era===6){
    switch(kind){
      case '穹顶社区':{
        r(-34,-20,68,22,'#2c3b52')
        for(let j=0;j<9;j++){const w=34-j*3;r(-w,-20-j*4,w*2,5,j%2?'#88efff':'#ccf8ff')}
        for(let x=-22;x<=16;x+=12){r(x,-22,8,14,'#e3f6ff');r(x+2,-19,4,6,'#59d478')}
        r(-30,-10,60,3,'#78ecff')
        return true
      }
      case '轨道发射港':{
        r(-34,-16,68,18,'#2c3b52');r(-32,-15,64,15,'#5e768f')
        for(let y=16;y<72;y+=10)r(-22,-y,9,8,'#8da6bf')
        const lift=Math.round(Math.sin(t/700)*2)
        r(-4,-72+lift,14,58,'#eff8ff');r(0,-84+lift,6,14,'#78ecff');r(-9,-26+lift,5,14,'#d9543f');r(10,-26+lift,5,14,'#d9543f')
        r(-2,-14,10,6,t%800<400?'#ffae42':'#78ecff')
        return true
      }
      case '轨道船坞':{
        r(-36,-18,72,20,'#2c3b52');r(-34,-44,7,44,'#6d88a3');r(27,-44,7,44,'#6d88a3')
        r(-34,-48,68,6,'#8fb3cf')
        r(-22,-32,44,14,'#e6f4ff');r(-28,-28,9,6,'#78ecff');r(19,-28,9,6,'#ff82ef')
        return true
      }
      case '反物质能源核':{
        r(-38,-22,76,24,'#263447');r(-34,-20,68,20,'#cedfed')
        r(-30,-42,60,4,'#78ecff');r(-22,-54,44,4,'#ff82ef')
        r(-8,-46,16,16,'#ff66e6');r(-4,-42,8,8,'#ffffff')
        r(-3,-74,6,30,'#ff82ef88')
        return true
      }
      case '行星防卫中枢':{
        r(-40,-34,80,36,'#28374a');r(-38,-33,76,34,'#5d738a')
        r(-22,-48,44,18,'#9cb7cf');r(-4,-68,8,24,'#d4ecff');r(-18,-56,36,4,'#78ecff')
        r(-36,-16,72,4,'#ff7466')
        return true
      }
      case '行星医疗中枢':{
        r(-38,-40,76,42,'#2c3f54');r(-36,-39,72,40,'#edf9ff')
        for(let j=0;j<5;j++){const w=28-j*4;r(-w,-40-j*3,w*2,4,'#a8f0ff')}
        r(-5,-34,10,24,'#2ee6b8');r(-12,-27,24,10,'#2ee6b8')
        return true
      }
      case '自主机械工厂':case '生态补给库':{
        const eco=kind==='生态补给库'
        r(-38,-36,76,38,'#2c3b52');r(-36,-35,72,36,'#d8ebfa')
        r(-32,-26,64,5,eco?'#5ce693':'#78ecff');r(-32,-14,64,5,eco?'#78ecff':'#ff82ef')
        for(const x of [-24,0,24])r(x-6,-44,12,10,'#8fb5d4')
        return true
      }
      case '力场拘留塔':{
        r(-28,-56,56,58,'#1d2736');r(-24,-54,48,54,'#3c4e66')
        r(-32,-58,64,3,'#78ecff');r(-32,-38,64,3,'#ff5e78');r(-32,-18,64,3,'#78ecff')
        return true
      }
      default:return false
    }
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
function institution(ctx:CanvasRenderingContext2D|undefined,f:Front,p:number,wide:boolean,era=1){
  const campus=f.kind==='学校',scale=wide?1:campus?.415:.58
  const draw:Brush=(x,y,w,h,c)=>f.r(x*scale,y*scale,Math.max(w*scale,1),Math.max(h*scale,1),c)
  const label=campus?(era===0?'部族学堂':era<=2?'书 院':era>=5?'未来学园':'学 校')
    :f.kind==='航运公司'?(era===0?'木筏渡棚':era<=2?'船帮货栈':era===3?'蒸汽港务':era>=5?'星港枢纽':'航运公司')
    :(era===0?'易货木棚':era<=2?'古镇商行':era===3?'红砖商行':era>=5?'智联商厦':f.kind)
  if(era===0){
    // Era 0 Primitive: warm timber & straw tribal longhouse / palisade academy (consistent campus yard footprint for wide school!)
    if(campus){
      draw(-82,-114,164,118,ink);draw(-80,-111,160,111,'#84a658')
      draw(-12,-88,24,88,'#c9a675')
      draw(-72,-96,144,44,'#59422f');draw(-68,-92,136,38,'#9e7850')
      for(let x=-60;x<=60;x+=20)draw(x,-92,4,38,'#6d492c')
      for(let j=0;j<6;j++){
        const w=78-j*6
        draw(-w,-98-j*4,w*2,6,ink);draw(-w+2,-98-j*4,w*2-4,4,j%2?'#c79a4c':'#e3bd68')
      }
      draw(-14,-74,28,24,ink);draw(-12,-72,24,22,'#4c3322')
      for(const x of [-66,56]){draw(x,-42,3,36,'#6b4429');draw(x-3,-44,9,6,'#df6838')}
      for(const x of [-80,18]){draw(x,-8,62,8,ink);draw(x,-7,62,4,'#b08252')}
    }else{
      const hw=46,hh=38
      draw(-hw-4,-hh,hw*2+8,hh+4,'#59422f')
      draw(-hw,-hh+4,hw*2,hh-4,'#9e7850')
      for(let x=-hw+6;x<=hw-8;x+=18)draw(x,-hh+4,4,hh-4,'#6d492c')
      for(let j=0;j<6;j++){
        const w=hw+8-j*7
        draw(-w,-hh-j*4,w*2,6,ink);draw(-w+2,-hh-j*4,w*2-4,4,j%2?'#c79a4c':'#e3bd68')
      }
      draw(-12,-24,24,24,ink);draw(-10,-22,20,22,'#4c3322')
      draw(-hw-10,-32,3,34,'#6b4429');draw(-hw-13,-34,9,6,'#df6838')
      draw(hw+7,-32,3,34,'#6b4429');draw(hw+4,-34,9,6,'#f0b34a')
    }
  }else if(era<=2){
    // Era 1-2 Historic: timber-and-stone courtyard academy / merchant hall with dark-tile eaves
    if(campus){
      draw(-82,-114,164,118,ink);draw(-80,-111,160,111,'#8aa862')
      draw(-12,-90,24,90,'#d9c59e')
      draw(-74,-100,148,48,'#857869');draw(-70,-96,140,42,'#e6cea0')
      for(let x=-64;x<=64;x+=18)draw(x,-96,5,42,'#8a4734')
      for(let i=-3;i<=3;i++)if(i)draw(i*18-6,-84,12,14,f.night?'#ffd77a':'#5b737c')
      for(let j=0;j<5;j++){
        const w=80-j*5
        draw(-w,-102-j*4,w*2,5,ink);draw(-w+2,-102-j*4,w*2-4,3,j%2?'#445361':'#5d7182')
      }
      draw(-14,-74,28,24,ink);draw(-12,-72,24,22,'#7d3e2d')
      draw(-2,-130,3,16,ink);draw(1,-129,14,8,'#c74132')
      for(const x of [-80,18]){draw(x,-8,62,8,ink);draw(x,-7,62,4,'#c2b299')}
    }else{
      const hw=48,hh=44
      draw(-hw-4,-hh-4,hw*2+8,hh+8,'#857869');draw(-hw,-hh,hw*2,hh,'#e6cea0')
      for(let x=-hw+4;x<=hw-8;x+=18)draw(x,-hh,5,hh,'#8a4734')
      for(let i=-2;i<=2;i++)if(i)draw(i*20-6,-hh+14,12,14,f.night?'#ffd77a':'#5b737c')
      for(let j=0;j<5;j++){
        const w=hw+10-j*6
        draw(-w,-hh-4-j*4,w*2,5,ink);draw(-w+2,-hh-4-j*4,w*2-4,3,j%2?'#445361':'#5d7182')
      }
      draw(-14,-28,28,28,ink);draw(-12,-26,24,26,'#7d3e2d')
      draw(-2,-hh-36,3,16,ink);draw(1,-hh-35,14,8,'#38728a')
    }
  }else if(era===3){
    // Era 3 Industrial: red-brick & stone steam-era academy or port office with brick chimney
    if(campus){
      draw(-82,-114,164,118,ink);draw(-80,-111,160,111,'#7d9666')
      draw(-76,-104,152,52,ink);draw(-73,-101,146,47,'#b5563e')
      for(let y=-94;y<-60;y+=16)for(let x=-64;x<62;x+=16){
        draw(x,y,10,11,ink);draw(x+1,y+1,8,9,f.night?'#ffde85':'#79a7b8')
      }
      draw(-80,-108,160,7,slate);draw(-78,-107,156,3,stone)
      draw(58,-128,10,22,ink);draw(60,-126,6,20,'#6e3d32')
      draw(-14,-74,28,24,ink);draw(-12,-72,24,22,'#4d3830')
    }else{
      const hw=52,hh=56+f.level*8
      draw(-hw,-hh,hw*2,hh+2,ink);draw(-hw+3,-hh+3,hw*2-6,hh-3,'#8f4a3c')
      for(let y=-hh+12;y<-16;y+=16)for(let x=-hw+10;x<hw-14;x+=16){
        draw(x,y,10,11,ink);draw(x+1,y+1,8,9,f.night?'#ffde85':'#79a7b8')
      }
      draw(-hw-4,-hh-4,hw*2+8,7,slate);draw(-hw-2,-hh-3,hw*2+4,3,stone)
      draw(hw-18,-hh-24,10,22,ink);draw(hw-16,-hh-22,6,20,'#6e3d32')
      draw(-14,-28,28,28,ink);draw(-12,-26,24,26,'#4d3830')
    }
  }else if(era>=5){
    // Era 5-6 Future/Interstellar: sleek metallic eco-spire / academy with glowing cyan/gold energy rim
    const accent=era===6?'#ffe078':'#68ffe2'
    if(campus){
      draw(-82,-114,164,118,ink);draw(-80,-111,160,111,'#4d8078')
      draw(-76,-108,152,58,'#1e2e40');draw(-73,-105,146,52,era===6?'#223c58':'#2c4e66')
      for(let y=-98;y<-62;y+=14){
        draw(-66,y,132,8,f.night?'#90f2ff':'#5cd2e8')
        draw(-66,y,132,2,'#d9fbff')
      }
      draw(-80,-111,160,5,accent)
      draw(-18,-124,36,14,'#1c2d42');draw(-15,-122,30,10,accent)
      draw(-2,-142,4,18,'#d0e6f5');draw(-4,-146,8,6,accent)
      draw(-16,-74,32,24,'#182738');draw(-13,-72,26,22,'#7df0ff')
    }else{
      const hw=54,hh=76+f.level*12+(era===6?14:0)
      draw(-hw-2,-hh,hw*2+4,hh+2,'#1e2e40');draw(-hw+1,-hh+3,hw*2-2,hh-3,era===6?'#223c58':'#2c4e66')
      for(let y=-hh+10;y<-20;y+=14){
        draw(-hw+6,y,hw*2-12,8,f.night?'#90f2ff':'#5cd2e8')
        draw(-hw+6,y,hw*2-12,2,'#d9fbff')
      }
      draw(-hw-4,-hh-3,hw*2+8,5,accent)
      draw(-16,-hh-16,32,14,'#1c2d42');draw(-13,-hh-14,26,10,accent)
      draw(-2,-hh-34,4,20,'#d0e6f5');draw(-4,-hh-38,8,6,accent)
      draw(-16,-26,32,26,'#182738');draw(-13,-24,26,24,'#7df0ff')
    }
  }else if(campus)school({...f,r:draw})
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
  const y=(campus?-22:-39)*scale,width=campus?52:64
  f.r(-width/2-2,y-9,width+4,19,ink);f.r(-width/2,y-7,width,15,era>=5?'#195e78':era===0?'#6e472b':campus?'#973e32':'#174f69')
  if(!ctx)return
  ctx.save()
  ctx.font='bold 12px "Microsoft YaHei", sans-serif';ctx.fillStyle=cream;ctx.textAlign='center'
  ctx.fillText(label,X(p),Y(p)-11+y+5)
  ctx.restore()
}
function primitiveCivicFront(f:Front){
  const {r,kind,level,t}=f
  const h=18+level*4
  r(-20,-h,40,h+2,ink);r(-18,-h+1,36,h,'#a17b54')
  for(const x of [-16,13])r(x,-h+1,3,h,'#6d472b')
  for(let j=0;j<5;j++){const w=23-j*3;r(-w,-h-j*3,w*2,4,ink);r(-w+2,-h-j*3,w*2-4,2,j%2?'#c89c4e':'#e2be6c')}
  r(-5,-12,10,13,ink);r(-4,-11,8,11,'#4d3323')
  // Subtle kind-specific primitive prop (banner/hearth/awning)
  if(kind==='公所'||kind==='邮局'||kind==='银行'){
    r(18,-h-12,2,h+14,'#6d472b');r(20,-h-11,9,5,'#d95838')
  }else if(kind==='菜市场'||kind==='鱼市'||kind==='杂货铺'){
    r(-22,-13,44,5,ink);for(let j=0;j<7;j++)r(-20+j*6,-12,6,3,j%2?'#e7d3a3':'#6d9150')
  }else if(kind==='客栈'||kind==='面包店'||kind==='餐厅'){
    const puff=(t/130)%12
    r(8,-h-10-puff,4,4,'#fff4dc88')
  }
}
function townFront(f:Front,era:number,running:boolean){
  const {r,kind,night,t}=f
  const isEraSpecific=buildingEraOf(kind)!==1||['民居','茅草屋','木棚','石器棚','篝火作坊','土窖','巫医草棚','木栅哨岗','木笼拘留营'].includes(kind)
  // Era 0 Primitive: non-ladder civic buildings render as timber-and-thatch tribal halls instead of modern offices!
  if(era===0&&!isEraSpecific&&kind!=='水井'&&kind!=='公园'&&kind!=='水塔'&&kind!=='城镇陵园'){
    return primitiveCivicFront(f)
  }
  if(era<3||!['船坞','磨坊','装配厂','木工坊','机械厂','重工冶炼厂','冶炼厂'].includes(kind)){
    building(f)
    // Era 5-6 sleek rooftop energy trim & holographic beacon for non-ladder core civic buildings
    if(era>=5&&!isEraSpecific&&kind!=='公园'&&kind!=='城镇陵园'){
      const topY=-(24+f.level*13)
      const glow=era===6?'#ffe17a':'#68ffe2'
      r(-24,topY-4,48,3,glow)
      r(-2,topY-14,4,10,'#9ec0d4');r(-3,topY-16,6,3,glow)
    }else if(era===3&&!isEraSpecific&&kind!=='公园'&&kind!=='水井'&&kind!=='城镇陵园'){
      const topY=-(24+f.level*13)
      r(14,topY-12,5,12,'#6e4135');r(13,topY-14,7,3,'#414952')
    }
    return
  }
  if(kind==='磨坊'){
    // A powered grain mill has silos, an elevator and a sawtooth roof instead of a waterwheel.
    r(-30,-60,11,44,ink);r(-28,-58,7,42,'#894936')
    for(const y of [-57,-49])r(-28,y,7,3,'#dfbda2')
    for(const x of [5,18]){
      r(x,-46,13,47,ink);r(x+1,-45,11,43,'#9ba3a3');r(x+3,-45,3,43,'#dce0cd')
      r(x+2,-49,9,3,ink);r(x+4,-51,5,3,ink)
      for(const y of [-41,-30])r(x,y,13,2,'#596473')
    }
    r(-33,-30,40,32,ink);r(-31,-28,36,28,'#a6513c')
    for(const x of [-32,-13]){
      for(let j=0;j<5;j++)r(x+j*3,-32-j*2,18-j*3,3+j*2,'#434654')
      r(x+10,-36,6,5,'#a4c8ce')
      for(let k=0;k<3;k++)r(x+2+k*5,-25,4,7,night&&running?'#ffe493':'#7394a0')
    }
    r(-23,-14,17,16,ink);r(-21,-12,13,12,'#634133')
    for(const y of [-10,-6])r(-21,y,13,1,'#c78348')
    if(running)for(let j=0;j<3;j++){
      const d=(t/120+j*6)%18
      r(-28+d*.36,-63-d,5+d*.3,5,'#958c8588')
    }
  }else building({...f,t:running?t:0})
  // Drive wheel and status light share the same geometry for painting and picking.
  r(13,-23,18,24,ink);r(15,-21,14,20,'#52626a')
  r(17,-18,10,10,'#d89746');r(19,-16,6,6,ink)
  for(let j=0;j<4;j++){
    const a=(running?t/350:0)+j*Math.PI/2
    r(21+Math.round(Math.cos(a)*5),-14+Math.round(Math.sin(a)*5),2,2,cream)
  }
  r(19,-6,6,3,running?'#92e9ac':'#a24c3f')
}
export function hitsBuilding(site:{p:number;level:number;kind:string},wide:boolean,x:number,y:number,era=0){
  const {kind,p,level}=site
  let hit=false
  const r:Brush=(u,v,w,h)=>{if(x>=u&&x<u+w&&y>=v&&y<v+h)hit=true}
  const front={r,kind,level,t:0,night:false,variant:Math.floor(noise(p,19)*16)}
  if(kind==='学校'||kind.endsWith('公司'))institution(undefined,front,p,wide,era)
  else townFront(front,era,false)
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
export function buildings(r:Brush,plan:District,city:City,view:{ctx:CanvasRenderingContext2D;night:boolean;t:number;era?:number;region?:Region;hour?:number;festival?:boolean;dry?:boolean}){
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
    const closed=!!region&&index<plan.parcels.length&&index>=city.levels.length-region.vacant&&level>0
    const powered=!closed&&region?.upkeep?.power!==false
    const night=view.night&&powered
    const t=closed||kind==='装配厂'&&region?.order!==3?0:view.t
    const industrial=(view.era??0)>=3
    const running=powered&&!!region?.companies[1]?.staff&&!region.companies[1].closed
    const front={r:draw,kind,level,variant,night,t}
    if(level&&(kind==='学校'||kind.endsWith('公司')))institution(ctx,front,p,!!wide,view.era??0)
    else if(level)townFront(front,view.era??0,running)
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
    if(industrial&&level&&variant%3===0){
      draw(-32,-32,3,37,'#343a40');draw(-34,-31,12,2,'#414951')
      draw(-24,-30,2,5,ink);draw(-28,-26,9,8,ink)
      draw(-27,-25,7,6,night?'#ffdf89':'#899ca0')
      if(night)draw(-31,-16,15,19,'#ffcd5928')
    }else if(variant%3===0){
      draw(-30,-17,2,22,ink);draw(-32,-21,6,7,ink);draw(-31,-20,4,5,night?'#ffde72':cream)
    }else if(variant%3===1){
      draw(-30,-16,4,20,'#83513c');draw(-36,-24,16,14,'#27634f')
      draw(-34,-28,13,13,'#5b9654');draw(-32,-28,7,5,'#9fc355')
    }else{
      draw(-30,1,17,4,ink);draw(-30,-2,17,4,'#bc7643')
    }
  }
}
