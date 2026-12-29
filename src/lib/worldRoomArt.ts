import {cropArt} from './worldFarmArt'
import type {Brush} from './worldScenery'
import type {ObjectKind} from './worldInteriors'

const dark='#352b35',brass='#ebac55',cream='#fff0c4',timber='#955337',azure='#82cbd4'
const themes={
  home:['#ae6246','#d59359','#ce8350','#b55043'],
  lodging:['#613f50','#bc7950','#c68755','#7e354a'],
  kitchen:['#6d8774','#e8c38b','#bc815f','#974332'],
  school:['#46796c','#d29757','#cb8649','#486b60'],
  library:['#5f4241','#ac6846','#bb7a51','#385e5b'],
  office:['#43637a','#9eafb1','#a7baba','#325972'],
  care:['#599595','#d1e5d7','#b6d6d0','#378883'],
  dining:['#943e39','#eec791','#b57453','#753038'],
  market:['#9b5d38','#d09c6b','#c38959','#bd5739'],
  factory:['#515567','#918587','#887c80','#f3b847'],
  craft:['#684539','#ba8051','#b67a4a','#654133'],
  station:['#2c5364','#b4b7aa','#a9ada8','#387386'],
  barn:['#815137','#c4954f','#b88447','#905d35'],
  greenhouse:['#447864','#84a564','#749256','#366045'],
  bath:['#547794','#94d1cc','#82bfbc','#42617c'],
  stage:['#793554','#924b3c','#9c5741','#702541'],
  night:['#283955','#505775','#45516b','#273654'],
  civic:['#604443','#ceab78','#dabb8b','#793744'],
  storage:['#755742','#977558','#a48160','#574336']
}
type Theme=keyof typeof themes
const byRoom:Record<string,Theme>={}
function rooms(theme:Theme,names:string){
  for(const name of names.split('、'))byRoom[name]=theme
}
rooms('home','客厅、卧室、营帐、避风室、后台')
rooms('lodging','大堂、客房、会谈室、调解室、法律援助')
rooms('kitchen','厨房、后厨、烘焙间、营地、烟熏架')
rooms('school','教室、自习室、教师办公室')
rooms('library','阅览室、档案室、标本厅、遗址展厅、石刻室')
rooms('office','接待室、接待大厅、业务部、调度室、研究室、观察室、办公室、值班室、岗哨、广播室、行情大厅、金融监管、稽核室、警务接待、应急服务、配载室、控制室')
rooms('care','门诊、病房、留观室、急救站、实验室、环境监管、水质实验室、冷库')
rooms('dining','餐厅、面包柜')
rooms('market','鲜鱼摊、果蔬摊、草药铺、营业厅、样品库、成品架')
rooms('factory','破碎间、冶炼间、机修间、消防车库、配电间、泵房、检修间、机房、接单处、装配线、回收点、分拣线')
rooms('craft','作业间、窑房、加工间、修船台、工具间、塔底')
rooms('station','候车厅、出发区、售船票处、候船区、邮务厅、分拣间、发货大厅、分拨区、收货区')
rooms('barn','饲养间、饲料间、谷仓、干燥间、农舍')
rooms('greenhouse','种植区、育苗室、观景台、井台、屋顶、瞭望台')
rooms('bath','温泉、更衣间、冰窖')
rooms('stage','观众席')
rooms('night','星图室、观星台')
rooms('civic','法院、审判室、旁听席、服务大厅、保管室')
rooms('storage','储藏间、仓库、料库、材料仓、证物室、船材库')
function flooring(r:Brush,theme:Theme){
  const [wall,a,b,accent]=themes[theme]
  const planks=['home','library','lodging','barn','craft','market','school','stage','storage'].includes(theme)
  r(25,19,430,302,dark);r(31,25,418,288,wall)
  for(let y=4;y<=12;y++)for(let x=2;x<=17;x++){
    const u=x*24,v=y*24
    r(u,v,24,24,(planks?(x+2*y)%3:(x+y)%2)?a:b)
    r(u,v+23,24,1,'#48202d38')
    if(!planks||(x+y)%3===0)r(u,v,1,24,'#45203230')
    if(planks)r(u+4,v+5+(x+y)%8,9,2,'#67343228')
  }
  if(['home','lodging','library','civic','stage'].includes(theme)){
    const wide=theme==='home'||theme==='library',x=wide?133:199,y=wide?161:103
    r(x,y,480-2*x,292-y,dark);r(x+3,y+3,474-2*x,286-y,accent)
    for(const d of [9,12]){
      for(const u of [x+d,478-x-d])r(u,y+d,2,292-y-2*d,brass)
      for(const v of [y+d,290-d])r(x+d,v,480-2*x-2*d,2,brass)
    }
    for(let j=-4;j<=4;j++)r(221+4*Math.abs(j),219+j*4,38-8*Math.abs(j),4,Math.abs(j)===2?cream:brass)
  }else if(theme==='factory'||theme==='station'){
    for(const y of [115,273])for(let x=52;x<425;x+=16)r(x,y,12,6,theme==='station'?brass:x%32===4?dark:brass)
  }else if(theme==='care'){
    r(228,101,24,198,accent);r(48,215,384,10,accent)
    for(const y of [127,243]){r(236,y,8,22,cream);r(229,y+7,22,8,cream)}
  }else if(theme==='greenhouse'){
    for(const x of [206,248])for(let y=109;y<300;y+=28)r(x,y,38,24,'#d8be87')
  }
  r(48,100,384,10,'#261d3026')
}
function panel(r:Brush,x:number,theme:Theme,kind:string){
  r(x,32,76,59,dark);r(x+4,36,68,51,themes[theme][3])
  if(theme==='home'||theme==='lodging'||theme==='greenhouse'||theme==='night'||theme==='bath'){
    const sky=theme==='night'?'#19294e':kind==='冰屋'?'#d2f4ff':azure
    r(x+5,37,66,49,sky)
    if(theme==='night'){
      for(let i=0;i<13;i++)r(x+10+i*5,42+i*17%39,i%3?2:4,2,cream)
    }else{
      r(x+11,44,13,13,cream);r(x+5,73,66,13,'#458383')
      for(let j=-3;j<=3;j++)r(x+40+j*4,56+Math.abs(j)*5,5,26-Math.abs(j)*5,'#486e68')
      for(let j=0;j<3;j++)r(x+10+j*18,76+j%2*4,12,2,cream)
    }
    r(x+36,34,4,54,dark);r(x+4,62,68,3,dark)
    if(theme==='home'||theme==='lodging')for(const d of [2,59]){
      r(x+d,34,15,54,themes[theme][3]);r(x+d+3,36,4,49,'#ffffff40');r(x+d,66,15,5,brass)
    }
  }else if(theme==='factory'||theme==='craft'){
    for(let j=0;j<4;j++){
      const u=x+11+16*j
      r(u,45,5,33,j%2?brass:cream);r(u-4,43,14,8,dark);r(u-3,43,12,5,'#a2b8c2')
      if(j%2)r(u-2,67,10,12,'#c15433')
    }
  }else if(theme==='office'||theme==='station'||theme==='school'){
    r(x+5,37,66,49,theme==='school'?'#2d574b':'#203e55')
    for(let i=0;i<5;i++){
      r(x+11,42+i*9,5,4,brass)
      r(x+22,42+i*9,19+i%3*5,3,cream);r(x+54,42+i*9,10,4,i%3?azure:'#ef6753')
    }
  }else if(theme==='stage'){
    for(let i=0;i<6;i++)r(x+4+i*11,36,9,52,i%2?'#b63e48':'#963144')
    r(x+4,66,68,5,brass)
  }else if(theme==='civic'){
    for(let i=0;i<4;i++){r(x+10+i*16,46,9,33,cream);r(x+8+i*16,43,13,5,brass)}
    r(x+6,79,64,4,brass)
  }else displayRack(r,x+38,90,theme==='care'?'药柜':theme==='kitchen'?'储物柜':theme==='storage'?'包裹架':'货架',kind)
}
function displayRack(r:Brush,x:number,y:number,item:ObjectKind,kind:string){
  r(x-37,y-58,74,61,dark);r(x-34,y-55,68,55,item==='药柜'?'#418580':timber)
  for(let j=0;j<3;j++){
    const v=y-40+18*j
    r(x-31,v-13,62,13,'#312332ad');r(x-32,v,64,2,brass)
    for(let i=0;i<4;i++){
      const u=x-29+15*i,c=['#ca5a41',brass,azure,'#84b549'][(i+j)%4]
      if(item==='药柜'||item==='储物柜'){
        r(u+3,v-12,6,3,c);r(u+1,v-9,10,9,cream);r(u+1,v-6,10,3,c)
      }else if(item==='包裹架'||item==='资料柜'){
        r(u,v-12,13,12,item==='资料柜'?'#88a3a5':'#bd723b');r(u+4,v-11,5,item==='资料柜'?3:10,cream)
      }else if(kind.includes('面包')){
        r(u,v-7,13,7,'#db8339');r(u+2,v-10,9,6,brass);r(u+4,v-9,2,4,cream);r(u+8,v-9,2,4,cream)
      }else if(kind==='鱼市'||kind==='渔网坊'||kind==='熏鱼屋'){
        r(u,v-9,10,6,azure);r(u+10,v-11,3,10,azure);r(u+2,v-8,2,2,dark)
      }else{
        r(u,v-8,12,8,c);r(u+2,v-10,8,3,c);r(u+3,v-11,4,2,'#bede78')
      }
    }
  }
}
export function roomBackdrop(r:Brush,kind:string,room:string){
  const theme=room==='营业厅'&&kind==='银行'?'civic':byRoom[room]??'storage'
  flooring(r,theme)
  if(theme!=='library')for(const x of [68,331])panel(r,x,theme,kind)
  if(theme==='greenhouse'||theme==='market'||theme==='barn'){
    for(const x of [72,408])for(const y of [154,212,270]){
      planter(r,x,y,kind,theme)
    }
  }
  if(theme==='stage')for(const x of [48,386]){
    for(let i=0;i<5;i++)r(x+i*9,100,10,88-i%2*9,i%2?'#d94842':'#a53135')
    r(x,151,46,6,brass)
  }
  return theme
}
function planter(r:Brush,x:number,y:number,kind:string,theme:Theme){
  r(x-17,y-19,34,27,dark);r(x-14,y-16,28,22,timber);r(x-13,y-15,26,12,'#654137')
  if(kind==='莲池'){
    r(x-14,y-25,28,31,'#458fa1');r(x-11,y-17,19,11,'#91bb46')
    for(const d of [-5,0,5])r(x+d,y-22+Math.abs(d),5,12,'#ffa3ac')
  }else if(kind==='椰林果园'||kind==='绿洲水井'){
    r(x-2,y-48,5,40,timber)
    for(let i=-3;i<=3;i++)r(x+i*6-3,y-53+i*i,7,13,i%2?'#6baa46':'#3d834d')
    r(x-7,y-39,7,9,brass);r(x+2,y-41,8,7,brass)
  }else{
    const crop=kind==='蘑菇棚'?'香菇':theme==='barn'?'小麦':theme==='greenhouse'?'向日葵':x===72?'南瓜':'白菜'
    cropArt(r,x,y-10,crop,1)
  }
}

function seating(r:Brush,x:number,y:number,k:ObjectKind,kind:string){
  const cloth=kind==='医院'||kind==='应急中心'?'#4595a8':kind==='客栈'?'#8d4a78':'#b64d46'
  if(k==='床'){
    r(x-28,y-61,56,67,dark);r(x-25,y-57,50,60,timber);r(x-23,y-49,46,48,'#f4ddc1')
    r(x-17,y-46,34,12,'#fffbef');r(x-25,y-31,50,30,cloth);r(x-25,y-31,50,5,cream)
    for(const d of [-20,-5,10])r(x+d,y-19,9,9,'#ffffff38')
    r(x+30,y-24,22,27,dark);r(x+32,y-21,18,20,timber);r(x+39,y-38,4,15,brass);r(x+33,y-46,16,12,cream)
  }else if(k==='沙发'){
    r(x-44,y-40,88,42,dark);r(x-41,y-37,82,36,'#35625f')
    for(const d of [-34,-11,12]){r(x+d,y-35,21,18,'#619884');r(x+d,y-15,21,12,'#91b894')}
    for(const d of [-43,35])r(x+d,y-22,8,20,'#71a98b')
    r(x-31,y-27,13,13,brass);r(x+17,y-24,14,12,cream)
  }else{
    const a=k==='椅子'?15:kind==='法院'||kind==='公所'?31:46
    for(const u of [x-a,x+a-4])r(u,y-36,5,40,dark)
    for(const d of [-34,-25,-13]){r(x-a-2,y+d,2*a+4,9,dark);r(x-a,y+d,2*a,6,timber);r(x-a,y+d,2*a,2,brass)}
  }
}
function equipment(r:Brush,x:number,y:number,k:ObjectKind){
  if(k==='邮筒'||k==='售票机'){
    const mail=k==='邮筒'
    r(x-20,y-56,40,59,dark);r(x-17,y-53,34,52,mail?'#d14b36':'#39728c')
    r(x-22,y-58,44,6,dark);r(x-13,y-45,26,17,mail?cream:azure)
    if(mail)for(let i=0;i<5;i++)for(const d of [-1,1])r(x+d*i*3-2,y-36-i*2,4,2,timber)
    else for(let i=0;i<6;i++)r(x-11+i%3*6,y-25+5*Math.floor(i/3),4,3,brass)
    r(x-11,y-13,22,5,dark)
  }else if(k==='站台'||k==='舞台'){
    const stage=k==='舞台'
    r(x-97,y-29,194,36,dark);r(x-94,y-26,188,29,stage?timber:'#66778a')
    for(let i=0;i<12;i++)r(x-91+i*15,y-13,12,5,brass)
    if(stage){
      r(x-2,y-57,4,38,dark);r(x-7,y-61,14,9,dark);r(x-11,y-22,22,4,dark)
      for(const d of [-77,55]){r(x+d,y-49,22,30,dark);r(x+d+5,y-35,12,11,'#575465')}
    }else for(const d of [-86,79]){r(x+d,y-60,6,36,dark);r(x+d-8,y-65,21,11,'#46889c')}
  }else if(k==='粮箱'||k==='育苗床'||k==='食槽'){
    r(x-41,y-35,82,38,dark);r(x-38,y-32,76,31,timber);r(x-36,y-31,72,20,'#502d2b')
    for(const d of [-24,0,24]){
      if(k==='育苗床')cropArt(r,x+d,y-22,d===0?'番茄':'小葱',.72)
      else if(k==='粮箱')cropArt(r,x+d,y-22,'小麦',1)
      else for(let j=0;j<3;j++)r(x+d-9+j*6,y-27+j%2*4,6,9,brass)
    }
    r(x-40,y-12,80,4,brass)
  }else if(k==='工具箱'){
    r(x-12,y-41,24,14,dark);r(x-8,y-37,16,8,brass)
    r(x-28,y-30,56,33,dark);r(x-25,y-27,50,27,'#bc4735');r(x-28,y-18,56,3,dark)
    for(const d of [-17,11])r(x+d,y-21,6,10,cream)
  }else if(k==='仪表'){
    r(x-33,y-48,66,50,dark);r(x-30,y-45,60,44,'#4d6570')
    for(const d of [-24,-6,12]){
      r(x+d,y-39,14,14,cream);r(x+d+6,y-34,3,9,'#b4382a')
      for(let j=0;j<3;j++)r(x+d+j*5,y-15,4,5,j===1?brass:azure)
    }
  }else return false
  return true
}
function tables(r:Brush,x:number,y:number,k:ObjectKind){
  if(k==='餐桌'){
    for(const u of [-48,39]){r(x+u,y-31,10,34,dark);r(x+u,y-28,9,22,timber)}
    r(x-40,y-39,80,43,dark);r(x-37,y-36,74,37,cream)
    for(let i=0;i<6;i++)r(x-36+i*13,y-36,7,36,'#cc554460')
    for(const d of [-24,12]){r(x+d,y-27,15,15,'#fff9e4');r(x+d+3,y-24,9,8,'#c7653d')}
    r(x-3,y-42,8,25,'#437963')
  }else if(k==='诊台'){
    r(x-50,y-26,90,28,dark);r(x-47,y-23,84,22,cream);r(x-27,y-23,64,21,azure)
    r(x+35,y-58,5,56,dark);r(x+16,y-57,40,26,dark)
    for(let i=0;i<10;i++)r(x+20+i*3,y-45-(i===4?8:0),3,i===4?14:3,'#71ffb4')
  }else if(k==='讲台'||k==='前台'||k==='收银台'||k==='柜台'){
    const w=k==='讲台'?21:42
    r(x-w,y-35,2*w,38,dark);r(x-w+3,y-32,2*w-6,31,timber)
    r(x-w-4,y-37,2*w+8,6,brass);r(x-w+7,y-24,2*w-14,15,'#693935')
    if(k==='收银台'){
      r(x-10,y-57,38,21,dark);r(x-6,y-53,30,8,azure);r(x-36,y-46,18,9,cream)
    }else if(k==='前台'){
      r(x-24,y-47,13,10,brass);r(x-20,y-50,5,4,cream);r(x+4,y-43,27,7,cream)
    }else {r(x-13,y-44,26,10,cream);r(x,y-44,2,9,timber)}
  }else if(k==='菜单'){
    for(const d of [-15,12])r(x+d,y-54,5,57,timber)
    r(x-23,y-54,46,45,dark);r(x-20,y-51,40,39,'#34554b')
    for(let i=0;i<4;i++){r(x-15,y-46+i*9,17,3,cream);r(x+9,y-46+i*9,6,3,brass)}
  }else return false
  return true
}
export function roomFixture(r:Brush,x:number,y:number,k:ObjectKind,kind:string){
  if(k==='床'||k==='椅子'||k==='沙发'||k==='长椅')seating(r,x,y,k,kind)
  else if(k==='货架'||k==='资料柜'||k==='包裹架'||k==='储物柜'||k==='药柜')displayRack(r,x,y,k,kind)
  else if(k==='衣柜'){
    r(x-31,y-65,62,68,dark)
    for(const d of [-28,1]){
      r(x+d,y-61,27,61,timber);r(x+d+4,y-56,19,49,'#bc7442');r(x+d+11,y-32,5,5,brass)
    }
  }else return tables(r,x,y,k)||equipment(r,x,y,k)
  return true
}
