import type {Brush} from './worldScenery'

export type Front={r:Brush;kind:string;level:number;night:boolean;t:number;variant:number}
const ink='#3d3441',ivory='#fff1cc',brick='#ac4d38',gold='#ffc65c',gray='#647487',steel='#94a7ac'
const stone='#bda584',slate='#46576d',oak='#935037',clay='#d6864e',pine='#2d6959',jade='#47988d',leaf='#8fbc56',water='#58bace'
function kit({r,t,night}:Front){
  function block(x:number,y:number,w:number,h:number,color:string){
    r(x,y,w,h,ink);r(x+2,y+2,w-4,h-4,color)
    r(x+2,y+2,w-4,1,'#fffad180');r(x+w-5,y+3,3,h-5,'#43273540')
  }
  function oval(x:number,y:number,w:number,h:number,c:string){
    for(let j=-h;j<h;j+=2){
      const d=Math.round(w*Math.sqrt(1-((j+1)/h)**2))
      r(x-d,y+j,2*d,2,c)
    }
  }
  function roof(x:number,y:number,w:number,h:number,c:string){
    for(let i=0;i<h;i+=2){
      const a=Math.round(w*(1-i/h))
      r(x-a-2,y-i-3,2*a+4,5,ink);r(x-a,y-i-2,2*a,3,c)
      r(x-a,y-i-2,a,1,'#fff2ae77')
    }
    r(x-w,y,2*w,2,ink)
  }
  function panes(x:number,y:number,n:number,h=11){
    for(let i=0;i<n;i++){
      const u=x+i*11
      block(u,y,10,h,night?'#ffdc72':'#5896ab');r(u+2,y+2,6,3,night?ivory:'#b0e3e6')
    }
  }
  function gate(x:number,y:number,w:number,h:number,c:string){
    block(x,y,w,h,c)
    for(let i=4;i<w-2;i+=4)r(x+i,y+3,1,h-5,'#43243677')
    r(x+2,y+4,w-4,2,'#ffdb8966');r(x+w-5,y+h-8,2,2,gold)
  }
  function steam(x:number,y:number){
    for(let j=0;j<4;j++)r(x+Math.sin(t/750+j)*4-j,y-j*6,5+j*2,6+j,'#f8f6dc99')
  }
  function clock(x:number,y:number){
    oval(x,y,10,10,ink);oval(x,y,8,8,ivory)
    r(x-1,y-6,2,7,ink);r(x,y,5,2,ink)
  }
  function tree(x:number,y:number){
    r(x-2,y-25,5,25,oak);oval(x,y-23,11,12,pine);oval(x-2,y-27,9,10,'#529b58')
    oval(x-4,y-31,6,5,leaf)
  }
  function crates(x:number,y:number,n:number){
    for(let j=0;j<n;j++){
      const a=x+j*11
      block(a,y,12,12,clay);r(a+4,y+1,3,9,gold)
    }
  }
  function sail(x:number,y:number){
    r(x-20,y-4,42,7,ink);r(x-17,y+2,32,5,oak);r(x-18,y-2,38,3,gold)
    r(x-4,y-37,3,34,ink);r(x-1,y-37,12,5,brick)
    for(let i=0;i<8;i++){r(x,y-30+i*3,3+2*i,3,ivory);r(x-i-7,y-23+i*2,2+i,2,'#edb675')}
  }
  return {block,oval,roof,panes,gate,steam,clock,tree,crates,sail}
}
type Kit=ReturnType<typeof kit>
function publicHall({r,kind,level,t}:Front,k:Kit){
  const {block,oval,roof,panes,gate,clock}=k,h=38+level*7
  switch(kind){
    case '城镇陵园':{
      // Serene memorial cemetery with low stone wall, cypress trees, archway & memorial steles
      r(-34,-34,68,36,'#5b7c54')
      r(-35,-36,70,4,'#8d9196');r(-35,0,70,4,'#8d9196')
      r(-35,-36,4,40,'#8d9196');r(31,-36,4,40,'#8d9196')
      // Stone entrance gate at bottom center
      block(-10,-12,20,14,'#9da3a8');r(-6,-8,12,10,'#455943')
      // Cypress trees on left & right
      for(const tx of [-27,27]){
        r(tx-2,-16,4,14,oak);oval(tx,-24,6,11,'#244c3e');oval(tx,-28,4,8,'#356955')
      }
      // Rows of clean memorial steles
      for(const sy of [-28,-18])for(const sx of [-18,-7,7,18]){
        r(sx-3,sy,6,8,'#7c828a');r(sx-2,sy-1,4,7,'#cfd4d9');r(sx-1,sy+1,2,3,'#9aa1a8')
      }
      break
    }
    case '木屋':{
      block(-22,-26,44,28,'#e8b878');roof(0,-26,26,16,brick)
      r(11,-44,7,16,brick);gate(-6,-15,12,17,oak);panes(-18,-17,1);panes(9,-17,1)
      break
    }
    case '河畔凉亭':{
      for(const x of [-15,12])r(x,-25,3,27,ink)
      r(-18,-4,36,5,'#b87c49')
      roof(0,-25,21,13,brick)
      break
    }
    case '山顶灯塔':{
      for(let i=0;i<5;i++){
        const w=14-i*2
        r(-w,-10-i*10,w*2,10,ink);r(-w+2,-10-i*10,w*2-4,9,i%2?'#df563c':ivory)
      }
      block(-9,-64,18,12,'#fff482');roof(0,-64,12,9,brick)
      gate(-4,-12,8,12,oak)
      break
    }
    case '河畔水车':{
      block(-24,-24,32,26,clay);roof(-8,-24,18,13,oak);gate(-18,-15,11,17,oak)
      r(6,-3,20,5,water)
      oval(14,-13,11,11,ink);oval(14,-13,8,8,oak)
      for(let j=0;j<4;j++){
        const a=j*Math.PI/2+t/1400
        r(13+Math.cos(a)*8,-14+Math.sin(a)*8,3,3,gold)
      }
      break
    }
    case '医院':
      block(-32,-33,64,35,'#c4dbdb');block(-20,-h-10,40,h+12,ivory)
      for(let j=0;j<level+1;j++)panes(-16,-h-4+j*13,3)
      for(const x of [-30,21]){block(x,-29,10,27,jade);r(x+4,-28,2,24,'#cdeee3')}
      block(-12,-18,24,20,water);r(-1,-16,2,16,ivory)
      block(-16,-22,32,7,pine);block(-10,-h-24,20,20,ivory)
      r(-2,-h-21,5,14,'#1b877e');r(-7,-h-16,15,5,'#1b877e')
      break
    case '消防站':
      block(9,-h-7,21,h+8,brick);block(6,-h-9,27,14,ivory);panes(9,-h-8,2)
      r(18,-h-17,4,9,ink);r(17,-h-18,6,5,gold)
      block(-32,-35,56,37,'#b74635');r(-31,-32,54,4,ivory)
      for(const x of [-28,-4]){
        block(x,-25,22,26,'#752f31');block(x+1,-16,20,17,'#e55737')
        r(x+4,-12,14,5,'#b0e6e8');r(x+3,-4,16,2,gold)
      }
      break
    case '巡防所':
      block(-13,-h,29,h+2,'#b6a190');block(-18,-h-5,39,20,gray);panes(-15,-h,3)
      for(let j=0;j<4;j++)block(-18+j*11,-h-11,7,10,stone)
      block(-29,-21,19,23,stone);roof(-19,-20,11,8,gray)
      gate(-6,-20,13,22,oak);r(22,-37,3,40,ink)
      for(let i=0;i<4;i++)r(22,-36+i*8,3,5,ivory)
      break
    case '图书馆':case '河畔书屋':{
      const library=kind==='图书馆'
      if(library){
        oval(0,-35,23,24,ink);oval(0,-37,20,20,jade);r(-2,-63,4,25,gold)
        block(-31,-38,62,40,'#ba7050');block(-33,-42,66,8,ivory)
      }else{
        block(-27,-31,54,33,clay);roof(-1,-31,30,17,pine)
        r(-31,-3,62,6,oak);r(-30,3,60,3,water)
      }
      for(const x of [-25,9])for(let j=0;j<2;j++){
        block(x,-26+j*12,17,13,oak)
        for(let i=0;i<4;i++)r(x+2+i*3,-23+j*12,2,7,[gold,jade,ivory,brick][(i+j)%4])
      }
      gate(-7,-18,14,20,oak);block(-11,-35,22,14,ivory);r(-1,-33,2,10,oak)
      break
    }
    case '剧院':
      block(-30,-35,60,36,'#72365d');block(-23,-45,46,30,'#9e4264');block(-13,-55,26,30,'#b75c78')
      for(const x of [-21,-15,13,19])r(x,-41,3,37,gold)
      block(-12,-25,24,27,'#531f39');r(-9,-23,6,22,'#d84655');r(4,-23,6,22,'#d84655')
      block(-31,-33,62,12,'#f7bd65')
      for(let i=0;i<10;i++)r(-28+i*6,-30,3,5,ivory)
      for(const x of [-7,1]){r(x,-49,7,9,ivory);r(x+2,-46,3,2,ink)}
      break
    case '车站':
      oval(0,-22,30,24,ink);oval(0,-22,27,22,'#739ba5')
      block(-31,-27,62,28,gray);r(-33,-2,66,4,ink)
      for(const x of [-24,4]){
        block(x,-23,21,23,jade);panes(x+1,-22,2);r(x+2,-7,17,3,gold)
        for(const a of [0,14])r(x+a,-1,5,5,ink)
      }
      block(-34,-31,68,7,brick);clock(0,-42)
      break
    case '钟楼':case '榆灯钟塔':
      block(-16,-h-15,32,h+15,kind==='钟楼'?'#c59366':brick)
      block(-19,-h-17,38,9,ivory);roof(0,-h-16,20,24,pine);clock(0,-h+4)
      for(const x of [-10,5])block(x,-h+17,7,13,slate)
      gate(-7,-13,14,16,oak);block(-18,-2,36,6,stone)
      if(kind==='榆灯钟塔')for(const x of [-22,16]){r(x,-29,8,3,ink);block(x,-26,8,13,gold)}
      break
    case '科研站':case '极光台':case '珊瑚保育站':{
      const polar=kind==='极光台'
      block(-30,-26,60,28,polar?'#636f9d':'#83a6aa')
      oval(-5,-28,24,22,ink);oval(-5,-28,21,20,polar?'#b1ccee':'#bce5dd')
      r(-8,-49,7,23,slate);block(-31,-29,56,7,gray);panes(-27,-18,3)
      gate(10,-19,14,21,jade)
      if(kind==='珊瑚保育站'){
        block(-29,-21,33,22,water)
        for(let j=0;j<4;j++){r(-25+j*7,-11,4,10,'#ed8b76');r(-25+j*7,-13,7,4,'#ffb597')}
      }else if(polar){
        for(let j=0;j<10;j++)r(1+j*2,-39-j*2,10,9,slate)
        block(16,-62,15,13,'#8ee8e1')
      }else{
        r(23,-61,2,38,ink)
        for(let j=0;j<4;j++)r(11+j*3,-53+j*4,23-j*6,4,ivory)
        r(21,-63,6,5,brick)
      }
      break
    }
    default:return false
  }
  return true
}
function shops({r,kind,level}:Front,{block,roof,panes,gate,oval,steam,crates}:Kit){
  switch(kind){
    case '邮局':
      block(-29,-33,58,35,'#f6dfb6');roof(0,-33,32,13,pine)
      gate(-7,-18,14,20,pine);panes(-24,-18,1);panes(13,-18,1)
      block(-13,-41,26,17,ivory)
      for(let j=0;j<5;j++)for(const d of [-1,1])r(d*(9-2*j)-1,-38+j*2,3,2,brick)
      block(19,-16,12,19,brick);r(21,-12,8,3,ink)
      break
    case '菜市场':case '鱼市':{
      const fish=kind==='鱼市'
      for(const x of [-29,25])r(x,-33,4,36,oak)
      roof(0,-31,31,16,fish?'#317fa2':'#5b8c49')
      for(let j=0;j<9;j++)r(j*7-31,-31,7,9,j%2?ivory:fish?water:leaf)
      block(-32,-12,64,14,oak)
      for(const x of [-23,-7,9,22]){
        oval(x,-12,7,4,fish?'#aad6d4':x%3?'#ef7a40':leaf)
        if(fish)r(x-7,-14,3,5,slate)
      }
      if(fish){
        oval(1,-44,12,6,ivory);r(-14,-50,7,12,water);r(6,-46,3,3,ink)
      }else crates(-28,-5,2)
      break
    }
    case '面包店':case '街角面包坊':
      block(-27,-32,54,34,'#ecb574');block(13,-54,10,28,brick)
      roof(-5,-31,26,18,kind==='面包店'?brick:oak)
      gate(-22,-21,14,23,oak);block(-4,-20,27,18,slate)
      for(let j=0;j<5;j++){r(-5+j*6,-23,6,8,j%2?ivory:gold);oval(-1+j*5,-7,4,3,gold)}
      oval(-6,-36,15,7,ink);oval(-6,-37,13,5,gold)
      for(let j=0;j<3;j++)r(-14+j*6,-41,3,5,ivory)
      if(kind==='街角面包坊'){block(13,-14,19,17,brick);oval(22,-5,7,5,ink);r(18,-6,8,5,gold)}
      break
    case '餐厅':
      block(-29,-32,58,34,brick);roof(0,-30,32,15,slate)
      gate(-8,-21,16,23,oak)
      for(const x of [-23,14]){block(x,-26,10,17,'#ee5536');r(x+2,-21,6,5,gold)}
      oval(0,-35,14,6,ivory);r(-9,-35,19,4,brick)
      for(const x of [-19,19]){r(x-2,-5,4,8,oak);oval(x,-6,11,5,'#fff2ba')}
      break
    case '客栈':case '商队驿站':case '海岛别院':{
      const inn=kind==='客栈',c=inn?'#9a544b':kind==='海岛别院'?jade:'#d58d56'
      const h=inn?45+level*5:33
      block(-28,-h,56,h+2,'#edc28b')
      for(const x of [-14,14])roof(x,-h,17,17,c)
      panes(-22,-h+5,4)
      for(let i=0;i<9;i++)r(-25+i*6,-h+14,3,8,oak)
      block(-32,-h+19,64,7,c);gate(-8,-20,16,22,oak)
      for(const x of [-27,20])block(x,-22,8,13,gold)
      if(!inn)for(let i=0;i<8;i++)r(-31+i*8,-23,8,10,i%2?ivory:c)
      break
    }
    case '浴场':
      block(-29,-32,46,27,'#c99266');roof(-6,-30,24,12,slate)
      gate(-19,-23,13,18,oak);block(13,-42,11,36,stone)
      oval(9,-8,24,12,slate);oval(9,-10,21,8,water)
      steam(3,-17);steam(18,-19);break
    default:return false
  }
  return true
}
function utilities({r,kind,level,t}:Front,k:Kit){
  const {block,panes,roof,gate,oval,crates,steam,sail}=k
  switch(kind){
    case '粮仓':case '牛棚':case '鸡舍':{
      if(kind==='鸡舍'){
        // Compact micro coop proportional to real size
        block(-14,-17,28,18,clay);roof(0,-17,17,9,brick)
        gate(-5,-11,10,12,oak)
        for(let j=0;j<3;j++)r(8+j*3,-5+j*2,5,2,oak)
        break
      }
      const barn=kind==='牛棚',w=20
      block(-w-7,-29,2*w,30,barn?'#af4030':clay);roof(-7,-28,w+2,18,barn?gray:brick)
      gate(-17,-21,20,23,oak)
      for(let j=0;j<8;j++)for(const d of [-1,1])r(-8+d*j,-19+j*2,3,3,ivory)
      if(barn){
        block(9,-29,23,31,'#a94330');roof(20,-29,12,16,slate)
        panes(15,-23,1);r(-25,-29,53,3,ivory);oval(20,-6,9,6,gold)
      }else{
        block(11,-45,19,47,'#d4b87a');roof(20,-44,11,10,slate)
        for(let j=0;j<5;j++)r(12,-38+8*j,17,2,slate)
      }
      if(kind==='粮仓')crates(-32,-9,2)
      break
    }
    case '货栈':
      block(-31,-32,62,33,gray);roof(-1,-32,33,12,oak)
      for(const x of [-26,2]){
        gate(x,-23,24,24,slate);r(x+2,-20,20,4,steel)
      }
      crates(-30,-9,3);crates(-24,-20,2);crates(17,-12,1);break
    case '电力站':
      block(-31,-28,41,29,gray);panes(-27,-23,3)
      for(const d of [-1,1])for(let i=0;i<12;i++)r(19+d*i,-48+i*4,3,6,slate)
      for(let i=0;i<3;i++){
        r(6,-47+i*11,28,4,ink);r(9,-50+i*11,4,6,steel);r(27,-50+i*11,4,6,steel)
      }
      block(-20,-17,18,18,gold)
      for(let j=0;j<6;j++)r(-12-j%3,-14+j*2,5,2,ink)
      break
    case '排水站':
      block(-28,-27,40,29,jade);panes(-24,-22,3)
      for(const x of [-21,-6,9]){
        block(x,-11,12,16,steel);oval(x+6,0,6,5,slate);r(x+3,0,6,5,water)
      }
      block(13,-35,16,32,steel);oval(21,-33,8,5,water);break
    case '船坞':case '帆船码头':
      for(let j=0;j<5;j++)r(-31,-17+j*4,62,3,clay)
      if(kind==='船坞'){
        block(-26,-50,9,51,clay);block(-30,-52,49,7,gold)
        r(11,-46,2,17,ink);r(10,-31,6,4,ink)
        for(let j=0;j<7;j++)r(-18+j*3,-29-j*3,4,4,oak)
        block(-8,-21,25,13,jade);r(-14,-9,42,6,brick)
      }else{sail(2,-3);r(-27,-36,3,36,oak);r(-24,-35,12,7,brick)}
      break
    case '林间木工坊':
      k.tree(-22,-18);k.tree(21,-12);block(-16,-27,34,29,clay);roof(0,-28,19,19,oak)
      gate(-10,-19,19,20,ink);r(-30,-8,56,8,oak);r(-28,-7,54,2,clay)
      oval(26,-4,6,6,ivory);oval(26,-4,3,3,clay);break
    case '木工坊':
      block(-28,-29,45,31,clay);roof(-7,-29,25,17,pine)
      gate(-23,-21,19,23,oak);oval(10,-20,13,13,steel);oval(10,-20,4,4,slate)
      for(let j=0;j<9;j++){const a=t/430+j*.698;r(9+12*Math.cos(a),-21+12*Math.sin(a),4,4,steel)}
      for(const [x,y] of [[6,-4],[16,-4],[26,-4],[11,-12],[21,-12]]){oval(x,y,6,6,oak);oval(x,y,4,4,ivory)}
      break
    case '磨坊':
      block(-31,-32,45,34,clay);roof(-9,-32,23,19,brick);gate(-23,-21,14,22,oak)
      r(-4,-2,38,6,water);oval(13,-16,19,19,ink);oval(13,-16,16,16,oak);oval(13,-16,12,12,slate)
      for(let j=0;j<8;j++)for(let d=1;d<17;d+=2){
        const a=j*Math.PI/4+t/2100
        r(11+d*Math.sin(a),-18+d*Math.cos(a),4,4,d>14?gold:clay)
      }
      oval(13,-16,5,5,ink)
      break
    case '谷物风车':
      for(let j=0;j<12;j++)r(-11-j,-49+j*4,22+j*2,5,j%2?'#e3c998':ivory)
      roof(0,-46,18,13,pine);gate(-6,-16,12,18,oak)
      for(let i=0;i<4;i++)for(let d=0;d<31;d+=2){
        const a=t/2200+i*Math.PI/2+.45
        r(d*Math.cos(a)-2,-43+d*Math.sin(a),d>11?6:3,4,d>11?ivory:oak)
      }
      oval(1,-41,4,4,oak)
      break
    case '冶炼坊':
      block(-24,-46,12,25,brick);steam(-20,-51);block(-27,-30,45,32,stone);roof(-6,-30,24,9,slate)
      oval(-11,-11,10,11,ink);r(-18,-12,14,11,brick);r(-15,-8,8,6,gold)
      block(6,-9,22,10,oak);r(12,-16,9,8,slate);r(5,-19,24,6,ink);break
    case '冶炼厂':case '熏鱼屋':
      for(let j=0;j<(kind==='冶炼厂'?2:1);j++){
        const x=-24+j*13
        block(x,-53-j*8,10,42,brick);r(x,-47-j*8,10,4,ivory);steam(x,-60-j*8)
      }
      block(-30,-26,60,28,kind==='熏鱼屋'?oak:gray)
      for(let i=0;i<3;i++)roof(-20+i*20,-26,11,9,slate)
      if(kind==='熏鱼屋')for(let i=0;i<5;i++){r(-22+i*10,-22,1,8,ink);oval(-22+i*10,-10,3,7,gold)}
      else{block(-22,-19,26,20,ink);r(-19,-14,20,12,brick);r(-17,-9,16,6,gold);crates(7,-8,level>1?2:1)}
      break
    default:return false
  }
  return true
}
function rural({r,kind,t}:Front,k:Kit){
  const {block,tree,roof,gate,panes,oval,steam}=k
  switch(kind){
    case '蜂房':
      for(const x of [-22,0,22]){
        block(x-9,-23,18,23,gold);roof(x,-24,10,8,oak)
        for(let j=0;j<3;j++)r(x-8,-18+j*6,16,2,oak)
        r(x-3,-6,6,5,ink);r(x+Math.sin(t/450+x)*6,-39,5,4,gold)
      }
      break
    case '树顶小屋':
      block(-7,-45,14,47,oak);tree(-17,-18);tree(16,-20);tree(0,-30)
      block(-16,-49,33,28,clay);roof(0,-49,20,14,brick)
      panes(-11,-41,2);block(-25,-25,50,7,oak)
      for(let j=0;j<5;j++)r(1,-18+j*4,13,2,clay)
      break
    case '蘑菇棚':
      for(const x of [-16,15,1]){
        const h=x===1?38:19
        block(x-8,-h,16,h,ivory);oval(x,-h,17,12,x===1?'#a24861':brick)
        r(x-7,-h-5,5,5,ivory);r(x+3,-h+1,6,5,ivory)
      }
      gate(-5,-16,12,18,oak);break
    case '药草屋':case '芦苇工坊':case '渔网坊':
      block(-28,-30,48,30,clay);roof(-4,-29,26,18,kind==='药草屋'?pine:kind==='芦苇工坊'?'#ba9849':jade)
      gate(-21,-21,14,22,oak)
      if(kind==='渔网坊'){
        for(let i=0;i<7;i++){r(i*5,-29,1,28,ivory);r(0,-28+i*4,31,1,ivory)}
        for(const x of [0,30])r(x,-34,2,36,oak)
      }else for(let i=0;i<5;i++){
        const h=kind==='药草屋'?13:30
        r(-2+i*7,-h,4,h,leaf);oval(i*7,-h,3,5,kind==='药草屋'?'#bd6593':gold)
      }
      break
    case '萤火亭':case '观鸟栈台':
      for(const x of [-19,15])r(x,-37,5,40,oak)
      block(-24,-15,48,8,clay);roof(0,-36,26,15,kind==='萤火亭'?jade:oak)
      if(kind==='萤火亭')for(let j=0;j<10;j++)r(-26+j*6,-28+Math.sin(j+t/660)*10,3,3,gold)
      else for(let j=0;j<6;j++)r(-2+j*3,-24-j*3,6,5,slate)
      break
    case '莲池':case '梯田水渠':
      for(let i=0;i<4;i++){
        const w=14+i*6
        if(kind==='莲池'){
          oval(0,-16,32,15,water);break
        }
        r(-w,-33+i*9,w*2,10,oak);r(-w,-35+i*9,w*2,7,leaf);r(-w,-30+i*9,w*2,3,water)
      }
      if(kind==='莲池')for(const x of [-20,-7,12,19]){
        const y=x%2?-21:-10
        oval(x,y,8,4,pine);oval(x,y-4,5,4,'#fa93bb');r(x-1,y-6,3,3,gold)
      }
      break
    case '四季温室':
      block(-30,-29,60,30,'#97d7be')
      for(let j=0;j<7;j++)r(-30+j*4,-29-j*2,60-j*8,3,j%2?'#82bbc5':ivory)
      for(let j=0;j<6;j++){r(-29+j*11,-28,2,28,ivory);oval(-22+j*9,-8,4,7,pine)}
      gate(-6,-17,13,18,jade);break
    case '椰林果园':case '绿洲水井':
      for(const x of [-18,18]){
        block(x-3,-36,7,38,oak)
        for(let j=-2;j<=2;j++)oval(x+j*6,-39+j*j*2,6,4,j%2?leaf:pine)
        oval(x-4,-30,4,5,oak);oval(x+4,-30,4,5,oak)
      }
      if(kind==='绿洲水井'){block(-12,-17,24,17,stone);oval(0,-16,12,5,water)}
      else k.crates(-13,-9,2)
      break
    case '陶窑':
      oval(0,-18,20,18,brick);block(-7,-48,14,24,brick);steam(-4,-55)
      block(-21,-20,42,23,brick);oval(0,-8,9,10,ink);r(-6,-11,12,10,gold)
      for(const x of [-25,25]){oval(x,-6,6,8,clay);r(x-3,-15,6,4,oak)}
      break
    default:return false
  }
  return true
}
function frontier({r,kind,t}:Front,{block,oval,roof,panes,gate,crates}:Kit){
  switch(kind){
    case '矿车站':case '碎石机':
      for(let j=0;j<8;j++)r(j*8-29,-11,4,15,oak)
      for(const y of [-9,0])r(-32,y,64,3,slate)
      if(kind==='矿车站'){
        block(-25,-38,50,28,ink);roof(0,-37,29,13,oak)
        for(const x of [-15,10]){
          block(x-8,-16,19,13,steel);oval(x,-16,8,4,stone)
          for(const d of [-4,4])oval(x+d,-3,4,4,ink)
        }
      }else{
        block(-19,-32,38,24,gray)
        for(let j=0;j<6;j++)r(-24+j*2,-46+j*3,48-j*4,3,j%2?gold:clay)
        for(const x of [-8,9]){oval(x,-21,8,8,ink);oval(x,-21,5,5,steel)}
      }
      break
    case '雪山营地':case '冰屋':
      if(kind==='冰屋'){
        oval(0,-19,30,19,'#a6dfee')
        for(let j=0;j<4;j++)r(-14-j*4,-29+j*7,28+j*8,3,ivory)
        r(-31,-9,62,11,'#b3e9f4');oval(4,-8,13,11,ivory);oval(4,-6,9,8,slate)
      }else{
        roof(0,-1,32,34,'#d07543');roof(0,0,12,19,ink)
        r(-1,-50,2,18,ink);r(1,-48,12,7,brick);crates(-30,-4,2)
      }
      break
    case '遗迹档案馆':
      for(let j=0;j<4;j++)block(-31+j*5,-12-j*10,62-j*10,14,j%2?stone:clay)
      gate(-7,-21,14,23,slate);panes(-11,-38,2);r(-16,-46,32,5,gold);break
    case '化石馆':
      block(-29,-34,58,36,stone);roof(0,-33,32,16,slate)
      for(const x of [-27,-18,14,23])block(x,-33,7,35,ivory)
      gate(-10,-20,20,21,oak)
      oval(0,-34,12,8,ink);oval(0,-35,10,6,ivory);r(-6,-36,6,5,ink);r(2,-34,10,2,ink)
      break
    case '观星仪':
      block(-16,-13,32,15,stone);block(-5,-36,10,26,gold)
      for(let j=0;j<64;j++){
        const a=j*Math.PI/32+t/3780
        r(26*Math.cos(a),-34+18*Math.sin(a),3,3,gold);r(18*Math.sin(a),-34+24*Math.cos(a)-6*Math.sin(a),3,3,jade)
      }
      oval(0,-33,9,9,water);break
    default:return false
  }
  return true
}
function justice({r,kind,level,night}:Front,{block,gate,panes,roof,oval}:Kit){
  const h=37+level*6
  switch(kind){
    case '法院':
      block(-28,-h,56,h,stone)
      block(-19,-h+7,38,h-11,'#68535a')
      gate(-9,-24,18,20,oak)
      for(const x of [-25,-16,10,19]){
        block(x,-h+4,8,h-7,ivory)
        r(x+2,-h+6,2,h-12,'#fffbe6')
        for(const y of [-h+4,-10])r(x-1,y,10,4,ivory)
      }
      for(let j=0;j<3;j++)block(-27-j*3,-7+j*4,54+j*6,6,j===1?stone:ivory)
      roof(0,-h+2,31,19,slate);block(-33,-h+1,66,6,ivory)
      r(-1,-h-16,3,14,gold);r(-10,-h-11,21,2,gold)
      for(const x of [-9,9]){
        r(x,-h-10,1,5,ivory);r(x-4,-h-5,9,2,gold);r(x-2,-h-3,5,2,gold)
      }
      break
    case '律师事务所':
      block(-24,-h,49,h+2,'#984c3f')
      for(let j=0;j<8;j++)r(-22+j%2*3,-h+5+j*5,40,1,'#ffc29a62')
      block(-29,-h-5,58,8,pine);block(-26,-h-9,52,6,jade)
      panes(-20,-h+5,4);gate(6,-23,14,25,oak)
      block(-29,-23,31,25,oak);panes(-25,-19,2,16)
      roof(-13,-23,17,8,pine)
      r(20,-33,15,3,ink);block(22,-29,13,18,'#722d40')
      for(let j=0;j<6;j++)r(25+j,-16-j*2,3,3,gold)
      r(-25,0,22,3,stone)
      break
    case '警察局':
      block(-31,-32,62,34,'#dbe3dc');block(-30,-34,60,9,slate)
      block(-16,-h-3,32,h+5,'#325075')
      for(const d of [-28,18])panes(d,-21,1)
      block(-19,-h-6,38,7,steel);r(10,-h-18,2,14,ink)
      for(const y of [-12,-16])r(7,y-h,8,2,ink)
      for(let j=0;j<6;j++)r(-9+j,-h+4+j*2,18-j*2,3,gold)
      r(-1,-h+5,3,7,slate);r(-4,-h+7,9,2,slate)
      block(-10,-20,20,22,night?gold:water);r(-1,-19,2,21,ink)
      block(-17,-24,34,7,slate)
      for(const d of [-14,8])r(d,-22,6,3,d<0?'#fd6556':'#6fe7fc')
      break
    case '应急中心':
      block(-31,-32,61,34,'#e9a554')
      block(-31,-39,37,9,ivory);block(-30,-26,34,28,'#563b40')
      block(5,-h,26,h+2,'#ce513a');block(2,-h-4,32,21,ivory)
      r(15,-h,6,13,brick);r(11,-h+4,14,5,brick)
      panes(8,-h+18,2);gate(11,-16,14,18,oak)
      block(-28,-19,29,20,ivory);r(-25,-16,23,7,water);r(-26,-7,25,3,brick)
      for(const d of [-25,-7])r(d,-2,5,6,ink)
      r(-19,-22,11,4,brick);r(-17,-22,4,3,gold)
      break
    case '环境监管局':
      block(-30,-24,60,26,pine);block(-29,-h+3,30,h,jade)
      roof(-14,-h+2,17,13,pine)
      oval(12,-25,20,20,ink);oval(12,-25,18,18,'#75c9bb')
      for(const x of [3,11,20])r(x,-40,2,18,'#e1f9cd')
      r(-4,-32,33,2,ivory);block(-5,-26,36,7,ivory)
      panes(4,-15,2);gate(-22,-20,15,22,oak)
      r(-15,-h+9,3,12,ivory)
      for(const d of [-1,1])oval(-14+d*5,-h+10+d*2,6,4,leaf)
      block(24,-11,10,14,water)
      break
    default:return false
  }
  return true
}
function finance({r,kind,level,night}:Front,{block,panes,oval}:Kit){
  const h=41+level*6
  switch(kind){
    case '银行':
      block(-28,-39,56,40,'#cdb58e');block(-31,-42,62,7,ivory)
      for(const d of [-25,15]){
        block(d,-31,11,33,slate)
        for(let j=0;j<3;j++)r(d+3,-28+j*9,5,5,night?gold:water)
      }
      block(-14,-h-3,28,h+6,'#eadac1');block(-17,-h-6,34,7,'#98764b')
      oval(0,-h+12,12,12,ink);oval(0,-h+12,10,10,'#d69239');oval(-1,-h+11,7,8,gold)
      r(-3,-h+8,6,7,'#996135');r(-2,-h+9,4,4,ink)
      block(-10,-22,20,22,slate);r(-1,-20,2,19,gold)
      for(const x of [-7,5])r(x,-18,2,11,'#92c8c9')
      block(-18,-3,36,7,stone)
      break
    case '金融监管局':
      for(const x of [-27,5]){
        const y=x<0?-h-8:-h+3
        block(x,y,23,2-y,'#28485c');block(x-2,y-4,27,8,steel)
        for(let i=0;i<level+2;i++)for(let j=0;j<3;j++)
          r(x+3+j*6,y+7+i*8,5,6,night&&(i+j)%3?gold:'#79b5bd')
      }
      block(-31,-21,62,23,'#bbc6cb');block(-10,-17,20,19,slate)
      block(-17,-h+17,34,10,steel)
      oval(0,-h+17,9,10,ink);oval(0,-h+17,7,8,ivory)
      for(let i=0;i<5;i++)r(-4+i*2,-h+18-Math.abs(i-1)*2,3,3,pine)
      r(0,-16,2,15,steel)
      break
    case '证券交易所':
      block(-27,-h,54,h+2,slate)
      for(let i=0;i<4;i++){
        const y=-h-2+i*3
        block(-30+i*14,y,17,18,'#558790');r(-27+i*14,y+3,4,11,'#9fdcd8')
      }
      block(-33,-37,66,21,'#192938')
      for(let j=0;j<12;j++){
        const y=-27+(j*7%5)-Math.floor(j/2)
        r(-28+j*5,y-4,1,10,steel);r(-29+j*5,y-1,3,6,j%3?'#66d3a1':'#f0855d')
      }
      panes(-22,-15,4,15);r(-1,-13,2,15,ivory)
      r(-30,0,60,4,stone);r(-26,-40,51,3,gold)
      break
    default:return false
  }
  return true
}
function industry({r,kind,level,t,night}:Front,{block,panes,gate,roof}:Kit){
  const h=32+level*4
  switch(kind){
    case '通信站':
      for(let i=0;i<10;i++){
        for(const side of [-1,1])r(-11+side*(10-i),-24-i*5,3,6,ink)
        if(!(i%2))r(-20+i,-24-i*5,21-i*2,3,brick)
      }
      r(-13,-70,6,5,night&&Math.sin(t/430)>0?gold:brick)
      block(-29,-25,58,27,ivory);block(-32,-28,64,7,jade)
      r(13,-47,4,22,slate)
      for(let j=0;j<9;j++){r(3+j*3,-50+j*2,4,6,ink);r(4+j*3,-51+j*2,3,4,'#c9e1da')}
      r(19,-52,3,12,ink);r(17,-55,7,5,gold)
      gate(-8,-18,15,20,slate);panes(-22,-18,1);panes(12,-18,1)
      break
    case '回收站':
      block(-28,-h,31,h+2,'#78a685');roof(-13,-h+2,18,10,pine)
      block(-22,-h+4,18,17,ivory)
      for(let i=0;i<3;i++){
        const a=i*2*Math.PI/3
        r(-16+4*Math.sin(a),-h+10-4*Math.cos(a),6,5,pine)
      }
      gate(-21,-16,15,19,pine)
      for(let j=0;j<6;j++)block(1+j*4,-18-j*4,9,9,gray)
      for(let j=0;j<3;j++)block(1+j*11,-12,11,15,[jade,water,gold][j])
      break
    case '装配厂':
      block(-31,-h,62,h+2,'#b46244')
      for(let j=0;j<3;j++){
        for(let k=0;k<6;k++)r(-31+j*20+k*3,-h-2*k,4,2*k+2,slate)
        r(-17+j*20,-h-7,3,9,'#a1c6cb')
      }
      panes(-27,-h+4,5,9);block(-31,-22,62,7,gray)
      gate(-24,-16,14,19,slate);block(-5,-15,33,18,'#402c3f')
      for(let j=0;j<4;j++)r(-2+j*7,-7,5,7,steel)
      for(let j=0;j<2;j++)block(-3+(j*13+Math.floor(t/400))%22,-13,8,8,gold)
      break
    default:return false
  }
  return true
}
function depot({r,kind,level,night}:Front,{block,panes,oval,gate,roof,crates}:Kit){
  const h=32+level*4
  switch(kind){
    case '物流中心':
      block(-31,-34,62,36,steel);block(-33,-39,66,8,slate)
      block(-26,-h-10,29,18,slate);panes(-22,-h-7,2)
      for(const d of [-27,1]){
        block(d,-29,26,30,ink)
        for(let j=0;j<3;j++)r(d+2,-27+j*4,22,3,'#a5b1b0')
        r(d+8,-35,9,3,gold)
      }
      crates(3,-10,2)
      block(-31,-15,21,17,'#d68134');block(-12,-11,12,13,ivory);r(-10,-9,8,5,water)
      for(const d of [-27,-9])oval(d,1,4,4,ink)
      break
    case '农场':
      block(-28,-42,15,42,'#dfb472');oval(-21,-42,8,7,slate)
      for(const y of [-37,-27,-17])r(-26,y,10,2,ivory)
      block(-13,-31,42,32,'#bd5137');roof(8,-30,24,19,slate)
      gate(-1,-20,18,22,oak);panes(3,-38,1)
      for(let i=0;i<9;i++)for(const x of [1,14])r(x+(x===1?i:-i)*1.5,-17+i*2,2,2,ivory)
      for(const x of [-32,-20]){block(x,-11,13,13,gold);r(x+5,-10,2,11,oak)}
      break
    case '驿路客栈':
      block(-23,-35,48,37,'#edc789');roof(0,-34,29,18,'#863f37')
      panes(-17,-31,3);gate(-6,-17,14,20,oak)
      block(-32,-22,64,7,pine);r(-24,-16,3,18,oak);r(23,-16,3,18,oak)
      for(const x of [-19,13])block(x,-16,8,12,night?gold:brick)
      r(22,-57,2,22,ink);r(24,-56,10,7,brick)
      break
    default:return false
  }
  return true
}
export function specialBuilding(f:Front){
  const k=kit(f)
  return justice(f,k)||finance(f,k)||industry(f,k)||depot(f,k)||publicHall(f,k)||shops(f,k)||utilities(f,k)||rural(f,k)||frontier(f,k)
}
