import {livingHabitat} from './worldCivilization'
import {calendar} from './worldCalendar'
import {suitable,type Encounter} from './worldEcology'
import type {Sample} from './worldNature'
import type {Species} from './worldSpecies'
import type {World} from './companionWorld'
import type {Brush} from './worldScenery'
const hide={deer:'#bc6730',fox:'#dc521b',hare:'#ead2ab',goat:'#a47e60',panda:'#f7f6e7',boar:'#654035',
  horse:'#9f5a36',camel:'#d5a66c',bear:'#6b442d',otter:'#74523b'}
const ink='#392d37',cream='#fff5d6'
function paws(r:Brush,s:keyof typeof hide,t:number,name=''){
  const small=s==='hare'||s==='otter',color=name==='雪豹'?'#d8dadd':name==='灰狼'?'#7c838a':name==='田园犬'?'#d79647':
    name==='小熊猫'?'#c74d2c':name==='羊驼'?'#f3ebd8':name==='牦牛'?'#423532':name==='刺猬'?'#6d5646':hide[s]
  const stride=Math.round(2*Math.sin(t))
  for(const d of [-1,1]){
    const u=d*8+d*stride
    r(u,-8,4,10,ink);r(u+1,-8,3,7,color)
  }
  r(-12,-16,26,13,ink);r(-10,-17,21,12,color)
  r(-6,-8,14,3,s==='boar'?'#a17c58':cream)
  r(5,-22,14,14,ink);r(6,-22,12,12,color)
  r(11,-15,10,5,s==='boar'?'#ffb49c':cream);r(18,-15,4,3,ink);r(14,-19,3,3,ink)
  if(s==='horse'){
    r(4,-28,5,10,'#3f2820');r(-18,-15,8,9,'#3f2820');r(6,-27,4,5,color)
  }else if(s==='camel'){
    if(name==='羊驼'){r(6,-31,7,11,color);r(8,-35,3,5,color);r(12,-35,3,5,color)}
    else{r(-8,-23,8,7,color);r(0,-23,8,7,color);r(6,-28,6,8,color)}
  }else if(s==='bear'){
    r(-13,-19,28,15,color);r(5,-25,5,5,color);r(13,-25,5,5,color)
    if(name==='牦牛'){r(4,-28,4,4,cream);r(14,-28,4,4,cream)}
  }else if(s==='otter'){
    r(-22,-11,12,4,color);r(7,-23,4,4,color)
  }else if(s==='fox'||small){
    for(const x of [5,13]){r(x,small?-34:-30,5,10,color);r(x+1,small?-32:-28,3,7,'#e69381')}
    r(-20,-16,10,8,small?cream:color);r(-23,-19,6,6,name==='小熊猫'?'#3b2824':cream)
    if(name==='刺猬')for(let j=-9;j<=6;j+=4)r(j,-19,2,4,ink)
  }else if(s==='deer'||s==='goat'){
    for(const x of [5,13]){
      r(x,-32,3,11,ink);r(x-4,-34,6,4,ink)
      if(s==='deer')r(x+2,-30,5,3,ink)
    }
    if(s==='deer')for(const x of [-8,-2,4])r(x,-15,3,3,cream)
    else r(14,-10,3,5,cream)
  }else if(s==='panda'){
    for(const x of [-11,-5,1]){r(x,-21,8,15,'#e5caa7');r(x-1,-20,8,11,x===1?ink:'#fffae8')}
    r(8,-26,6,6,ink);r(10,-22,9,12,ink);r(14,-19,2,3,cream)
  }else {r(-12,-19,17,3,ink);r(18,-12,3,5,cream);r(6,-25,6,4,ink)}
}
function shore(r:Brush,s:Species['sprite'],t:number,name=''){
  const rise=Math.round(Math.sin(t)*2)
  if(s==='dolphin'){
    r(-18,-10+rise,10,6,'#5b84a6');r(-12,-14+rise,26,11,'#6d9bc0')
    r(-4,-19+rise,6,6,'#557ea0');r(12,-11+rise,9,5,'#89b8d8');r(12,-13+rise,3,3,ink)
    r(-8,-6+rise,18,4,'#d9eef7')
  }else if(s==='duck'||s==='crane'){
    const long=s==='crane',h=long?32:20,pink=name==='大红鹳'
    r(-12,-13,24,11,pink?'#f69eb0':'#e1e2d5');r(-9,-12,17,8,pink?'#eb6f8c':long?'#c2c2c6':'#945036')
    r(-14,-14,7,7,ink);r(5,-h,5,h-8,pink?'#f8b3c2':cream)
    r(6,-h-5,11,11,pink?'#f69eb0':long?cream:'#24605a');r(12,-h-2,3,3,ink)
    r(16,-h+1,long?13:7,3,pink?ink:'#ffad42')
    if(long){r(7,-h-7,8,3,pink?'#f69eb0':'#dc4930');for(const x of [-6,3])r(x,-3,2,10,pink?'#e5728c':ink)}
  }else if(s==='crab'){
    for(const d of [-1,1]){
      r(12*d-4,-12+rise,8,7,'#e24a32');r(10*d-2,-6,4,6,ink)
      r(d*5-1,-15,3,6,ink)
    }
    r(-9,-11,18,10,'#c33321');r(-8,-10,16,6,'#ff7244')
  }else{
    const turtle=s==='turtle'
    r(-15,-9,24,11,turtle?'#27513a':ink)
    r(-12,-14,21,13,turtle?'#54945b':'#abbac7')
    r(-8,-16,11,5,turtle?'#aace66':'#d5dacf')
    r(7,-14,12,11,turtle?'#79b553':cream);r(14,-12,3,3,ink)
    for(const x of [-10,3])r(x,-4,5,8+rise,turtle?'#38643b':ink)
  }
}
function small(r:Brush,a:Pick<Species,'name'|'diet'|'sprite'>,t:number){
  const flap=Math.round(Math.sin(t)*5),s=a.sprite
  const c=a.name==='萤火虫'?'#d9ff63':a.name==='金雕'?'#7b532f':s==='parrot'?'#e3483b':s==='bee'?'#ffd34a':
    s==='bat'?ink:s==='butterfly'?(a.name==='帝王蝶'?'#ed8537':'#5392fa'):'#f6fbfd'
  if(['bee','butterfly','bird','bat','parrot'].includes(s)){
    const size=s==='bee'?7:12
    for(const d of [-1,1]){
      r(d*size-6,-14+flap,14,9,ink);r(d*size-4,-15+flap,10,8,s==='parrot'?'#2f83d4':c)
      if(s==='butterfly')r(d*size-4,-6-flap,8,8,c)
    }
    r(-8,-11,20,10,ink);r(-6,-10,14,7,c)
    if(s==='bird'||s==='parrot')r(11,-9,a.name==='巨嘴鸟'?14:6,4,'#ffa62d')
    else r(-3,-11,4,10,a.name==='萤火虫'?'#fff69e':ink)
    r(7,-10,3,3,s==='bat'?cream:ink)
  }else if(s==='fish'||s==='shrimp'){
    r(-19,-14+flap,8,12,'#ffe296');r(-14,-11,28,11,ink)
    r(-11,-13,21,12,a.name==='锦鲤'?'#f7f4ec':a.diet==='滤食'?'#96cee5':'#f6914b')
    r(4,-12,4,10,a.name==='锦鲤'?'#e24a30':cream);r(9,-10,3,3,ink)
    if(s==='shrimp')r(13,-16,13,2,cream)
  }else if(s==='snail'||s==='octopus'){
    r(-13,-6,28,7,'#f6cf77');r(-10,-17,19,14,ink)
    r(-9,-18,17,13,s==='snail'?'#bf7741':'#d35b68');r(-5,-15,10,6,'#ffc18d')
    if(s==='octopus')for(let i=-2;i<=2;i++)r(i*6,-6,4,8+Math.abs(flap), '#ec7d78')
    else {r(9,-12,3,9,cream);r(9,-14,4,4,ink)}
  }else{
    r(-13,-9,26,9,ink);r(-11,-11,22,9,'#8fc854')
    r(4,-16,10,9,'#b8df62');r(9,-15,4,4,ink)
    if(s==='lizard')r(-27,-9+flap/2,18,5,'#5e9847')
    for(const d of [-8,6])r(d,-4,6,6,'#527938')
  }
}
export function denAnimal(r:Brush,name:string,t:number){
  if(name.endsWith('蟹'))return shore(r,'crab',t/180)
  if(name==='牛'||name==='松鼠'){
    paws(r,name==='牛'?'goat':'hare',t/240)
    if(name==='松鼠'){r(-19,-25,9,15,'#aa613b');r(-21,-28,14,8,'#e49556')}
    return
  }
  const sprite=name.endsWith('蝠')?'bat':name.endsWith('鱼')?'fish':name==='蜜蜂'?'bee':
    name==='壁虎'||name==='洞螈'?'lizard':'bird'
  small(r,{name,sprite,diet:'杂食'},t/130)
}
function draw(r:Brush,g:Encounter,t:number,i:number){
  const {a,action,swims,moving,mirror}=g,s=a.sprite
  const phase=moving?t/84+i:0
  const young=g.young&&i===g.size
  const size=a.size*(young?.4+g.age*.004:1)*(.9+.2*(young?g.childTrait:g.trait))
  const hop=moving&&(s==='hare'||s==='frog')?7*Math.abs(Math.sin(phase)):action==='跃水'?13*Math.max(0,Math.sin(t/260+i)):0
  const fly=action==='飞行'||action==='迁徙'||action==='荧光飞舞'||s==='bat'||s==='butterfly'||s==='bee'
  const x=g.x*24+12,y=g.y*24+12-g.height*10
  if(swims)r(x-15,y,30,3,'#b0eef1')
  else r(x-11,y,22,4,'#33283f4a')
  if(!i&&(action==='筑巢'||g.young&&a.group==='鸟类'))for(let j=-2;j<=2;j++)r(g.c.x*24+12+j*6,g.c.y*24+8-g.c.height*10-Math.abs(j)*2,8,6,'#b07739')
  if(moving&&!swims&&!fly)for(let j=1;j<=3;j++)r(x+(mirror?1:-1)*j*6,y+j%2*3,3,2,'#50382966')
  const v=y-hop-(fly?24+Math.sin(t/235+i)*5:0)+(action==='挖洞'?7:0)
  if(action==='荧光飞舞'){
    const pulse=.28+.24*Math.sin(t/180+i*1.7)
    r(x-7,v-10,14,14,`rgba(225,255,105,${pulse.toFixed(2)})`)
    r(x-3,v-6,6,6,'#f6ff96')
  }
  const white=a.name==='北极狐'||a.name==='北极兔'
  const pen:Brush=(u,b,w,h,c)=>r(x+(mirror?-u-w:u)*size,v+b*size*(action==='睡觉'?.56:1),
    Math.ceil(w*size),Math.ceil(h*size),white&&(c===hide.fox||c===hide.hare)?cream:c)
  if(s in hide)paws(pen,s as keyof typeof hide,phase,a.name)
  else if(['duck','crane','turtle','crab','seal','dolphin'].includes(s))shore(pen,s,phase,a.name)
  else small(pen,a,action==='睡觉'?0:t/115+i)
  if(i)return
  if(action==='睡觉'||action==='冬眠'){pen(9,-28,7,2,cream);pen(12,-26,3,4,cream);pen(9,-22,7,2,cream)}
  if(action==='求偶'){pen(5,-40,9,5,'#ff6373');pen(7,-35,5,3,'#ff6373')}
  if(action==='觅食'&&g.plants>.3&&!swims)pen(15,-4,5,6,'#b7e657')
  if(action==='跃水'&&hop<4){r(x-16,y-2,6,3,'#e7fbff');r(x+11,y-3,6,3,'#e7fbff')}
  if(action==='河边捕鱼'){
    const splash=Math.round(Math.sin(t/160)*3)
    r(x+10,y-4-Math.abs(splash),7,3,'#c5f0ff');r(x+14,y-8-Math.abs(splash),5,3,'#f5c06b')
  }
  if(action==='夜嚎'){
    const wave=Math.round(Math.sin(t/220)*2)
    pen(16,-30+wave,3,6,'#d8ebff');pen(21,-33+wave,3,10,'#a9cff5')
  }
  if(action==='涉水栖息'){r(x-16,y+1,32,2,'#c7f3f799');r(x-10,y+4,20,2,'#c7f3f766')}
}
export function wildlife(seed:number,read:Sample){
  const nearby=livingHabitat(seed,read)
  return (r:Brush,w:World,bounds:number[],t:number)=>{
    const {season}=calendar(w)
    const groups=nearby(w,bounds.map(n=>n/24))
    for(const g of groups){
      draw(r,g,t,0)
      let members=g.size+Number(g.young)-1
      for(const [dx,dy] of [[-1,1],[1,1],[1,-1],[-1,-1],[0,2],[0,-2]]){
        if(!members)break
        const x=g.x+dx,y=g.y+dy,next=read(Math.round(x),Math.round(y))
        if(!suitable(g.a,next,season)||next.kind!==g.c.kind||Math.abs(g.height-next.height)>1)continue
        draw(r,{...g,x,y,height:next.height},t,members--)
      }
    }
    return groups
  }
}
