import type {World} from './companionWorld'
import type {Network} from './worldCivilization'
import type {Run} from './worldLedger'
import {terrain,wet,xOf,yOf} from './worldMap'
import {lineMode,position,railGaugeOf} from './worldTransit'
import {X,Y,type Brush} from './worldScenery'

const ink='#302e40',ivory='#fff2cc',gold='#ffbf53',steel='#738595',red='#c44130',blue='#216074',glass='#91d5dc'
type Vehicle={r:Brush;line:Run;t:number;night:boolean;dy:number;era:number;gauge?:'steam'|'electric'|'maglev'}
function cabin({r,line,night}:Vehicle,x:number,y:number,n:number){
  for(let i=0;i<n;i++){
    const a=x+9*i
    r(a,y,9,11,ink);r(a+1,y+2,7,8,night?'#ffcb68':glass)
    r(a+2,y+2,4,2,ivory)
    if(i<line.riders.length){r(a+3,y+4,4,5,'#573b32');r(a+2,y+8,6,2,blue)}
  }
}
function parcel(r:Brush,x:number,y:number,mail:boolean){
  r(x,y,12,10,ink);r(x+1,y+1,10,8,mail?ivory:'#ce7743')
  r(x+5,y+1,2,8,mail?red:gold);r(x+1,y+4,10,2,mail?red:gold)
}
function roadVehicle(v:Vehicle,rail:boolean,trailer:boolean){
  const {r,line,dy,era,t,gauge}=v
  if(era<=2&&!rail){
    r(-18,-18,32,16,ink);r(-16,-16,28,12,'#c79d65');r(-14,-21,24,6,ivory)
    r(-13,-2,6,6,ink);r(5,-2,6,6,ink)
    if(!trailer){r(15,-12,9,9,'#8d5b37');r(21,-15,4,5,'#6a4227')}
    return
  }
  // Authentic Era 3 Steam Locomotive with smokestack, brass dome, cowcatcher & animated coal puffs!
  if(rail&&(gauge==='steam'||(!gauge&&era===3))){
    if(!trailer){
      r(-22,-18,44,18,ink);r(-20,-16,38,14,'#2d333b');r(-18,-26,14,12,ink);r(-16,-24,10,9,'#7c352c')
      r(-14,-22,6,5,v.night?'#ffcf68':glass)
      r(-2,-21,18,12,'#3c434d');r(3,-25,6,5,gold) // brass steam dome
      r(12,-32,6,14,ink);r(13,-31,4,12,'#262b33') // smokestack
      r(18,-8,6,7,red) // red cowcatcher
      for(const x of [-15,-4,7,14]){r(x,-3,7,7,ink);r(x+2,-1,3,3,red)}
      if(t){
        for(let j=0;j<3;j++){
          const s=(t/95+j*7)%20
          r(11-s*0.4,-35-s*0.7,6+j*2,5,'#8e8c9488')
        }
      }
    }else{
      r(-20,-19,40,19,ink);r(-18,-17,36,15,'#8c5438');r(-18,-21,36,4,'#4f3428')
      for(const x of [-14,8]){r(x,-3,6,6,ink);r(x+2,-1,2,2,steel)}
      if(line.contract)for(const x of [-14,-2,10])parcel(r,x,-15,false)
    }
    return
  }
  if(era>=5||gauge==='maglev'){
    const body=rail?'#e6f5ff':'#d4ebf7',trim=era===6?'#ff75f5':'#68ebff'
    r(-22,-18,44,16,ink);r(-20,-16,40,12,body);r(-18,-12,36,4,'#7ddcf0');r(-18,-3,36,2,trim)
    return
  }
  const color=era===4?(rail?'#2a84b8':'#3d9c7d'):rail?blue:'#dc6738',head=dy<0?-1:1
  if(dy){
    r(-12,-33,25,46,ink);r(-10,-31,21,41,color)
    r(-10,-28,21,28,ivory);r(-8,-26,17,24,steel)
    if(rail)for(let j=0;j<4;j++)r(-6,-22+j*4,13,2,blue)
    else r(-7,-23,15,9,'#acb3b4')
    cabin(v,-9,-10,2)
    for(const x of [-9,6])r(x,7,4,3,head<0?red:gold)
    r(-10,3,21,2,ivory)
    if(trailer&&line.contract)parcel(r,-6,-24,false)
    return
  }
  r(-22,-22,45,24,ink);r(-20,-20,41,19,color)
  r(-20,-23,39,4,ivory);r(-20,-7,41,3,ivory)
  cabin(v,-18,-19,4)
  for(const x of [-16,10]){
    r(x,-3,8,8,ink);r(x+2,-1,4,4,steel)
    if(rail)r(x-5,1,4,4,ink)
  }
  if(rail&&!trailer){
    for(let j=0;j<5;j++){r(-10+2*j,-24-j*2,4,2,ink);r(6-2*j,-24-j*2,4,2,ink)}
    r(-7,-34,15,2,steel);r(18,-18,6,15,blue)
  }else if(!rail){
    r(8,-19,5,18,ink);r(9,-17,3,12,glass);r(-15,-26,18,3,ink)
  }
  if(trailer&&line.contract)for(const x of [-17,-4,9])parcel(r,x,-16,false)
  r(18,-6,5,4,line.held?red:gold)
}
function ferry(v:Vehicle){
  const {r,t,line,era}=v
  for(let j=0;j<4;j++){
    const x=-44+(Math.floor(t/240)+j*7)%14
    r(x,-3+j*4,14,2,'#ddffffab')
  }
  if(era<=2){
    r(-24,-6,48,11,ink);r(-22,-4,44,7,'#945e36')
    r(-2,-38,3,34,'#6d4327');r(1,-36,16,22,ivory);r(-16,-32,14,18,'#f2dfb3')
    return
  }
  r(-28,-7,61,13,ink);r(-23,4,49,7,ink)
  r(-26,-5,56,6,era>=5?'#dceef7':blue);r(-22,2,47,6,era>=5?'#68ebff':red);r(-29,-7,62,3,ivory)
  r(-19,-23,38,16,ink);r(-17,-21,34,13,ivory)
  r(-12,-33,28,12,ink);r(-10,-31,24,10,ivory);r(-7,-29,18,5,blue)
  cabin(v,-13,-20,3)
  r(-19,-38,7,15,ink);r(-18,-35,5,6,red)
  r(1,-47,2,15,ink);r(3,-46,11,5,gold)
  for(const x of [-19,17]){r(x,-6,8,8,ivory);r(x+2,-4,4,4,red)}
  if(line.contract)parcel(r,-29,-16,false)
}
function airship({r,t,line,era}:Vehicle){
  r(-36,1,72,7,'#1a233944');r(-25,-2,50,11,'#23334737')
  if(era>=4){
    const col=era===6?'#eef7ff':era===5?'#d6eefc':'#c4d6e3',glow=era===6?'#ff75f5':'#68ebff'
    r(-26,-62,52,14,ink);r(-24,-60,48,10,col);r(-12,-66,24,6,'#7fd8f0')
    r(-32,-56,12,4,steel);r(20,-56,12,4,steel);r(-20,-49,40,2,glow)
    return
  }
  for(const d of [-1,1]){
    r(-41,-74+d*13,15,12,ink);r(-39,-72+d*13,12,8,red)
    for(let i=0;i<10;i++)r(14*d+i*d,-46-i*2,2,3,ink)
  }
  for(let j=-17;j<=17;j+=2){
    const w=Math.round(40*Math.sqrt(1-(j/18)**2))
    r(-w-2,-70+j,2*w+4,4,ink);r(-w,-70+j+1,2*w,3,j<-9?ivory:j<-2?gold:j<4?red:'#d5843a')
    for(const d of [-1,1])r(Math.floor(w*.62*d),-69+j,2,3,'#745538')
  }
  r(-18,-51,36,15,ink);r(-16,-49,32,11,blue)
  for(const x of [-13,-5,3,11])r(x,-48,5,6,glass)
  r(-24,-47,7,5,steel)
  const spin=3+Math.round(8*Math.abs(Math.sin(t/99)))
  r(-26,-45-spin,3,spin*2,ivory)
  if(line.contract)parcel(r,8,-40,false)
}
function model(v:Vehicle,trailer:boolean){
  const {line,r}=v
  if(line.mode===1)ferry(v)
  else if(line.mode===3)airship(v)
  else roadVehicle(v,line.mode===2,trailer)
  if(!trailer&&(line.mail.length||line.letters))parcel(r,-15,line.mode===3?-41:line.mode===1?-16:-31,true)
  if(line.held){
    const top=line.mode===3?-103:-55
    r(-7,top,14,14,ink);r(-5,top+2,10,10,gold);r(-3,top+6,6,2,red)
  }
}
export function fleet(r:Brush,w:World,map:Network,view:{t:number;night:boolean;visible:(p:number)=>boolean}){
  const {t,night,visible}=view
  for(const line of w.society.civic!.lines){
    if(line.foot)continue
    const era=Math.max(w.abyss?.towns[line.from]?.techEra??0,w.abyss?.towns[line.to]?.techEra??0)
    const gauge=line.mode===2?railGaugeOf(w,line.link):undefined
    for(const gap of line.mode===2?[4,2,0]:[0]){
      const {p,q,fraction,dx,dy,progress}=position(w,map,line,gap)
      if(!visible(p)||gap&&!progress)continue
      const x=X(p)+(X(q)-X(p))*fraction,y=Y(p)+(Y(q)-Y(p))*fraction
      const local:Brush=(u,v,a,b,c)=>r(x+(dx<0?-u-a:u),y+v,a,b,c)
      model({r:local,line,dy,t:line.held||w.time<line.depart?0:t,night,era,gauge},gap>0)
    }
  }
}
export function infrastructure(r:Brush,w:World,map:Network,visible:(p:number)=>boolean){
  const b=w.society.civic!
  const indices=new Set<number>(b.roads)
  for(const rl of w.civ?.railways??[])if(rl.builtPct>=100&&rl.hp>0)indices.add(rl.link)
  for(const index of indices){
    const path=w.events?.routes[index]??map.links[index].route
    const rail=lineMode(map,w.society,index,w.civ)===2
    const gauge=rail?railGaugeOf(w,index):undefined
    for(const [i,p] of path.entries()){
      if(!visible(p))continue
      const x=X(p),y=Y(p),prev=path[i-1]??p,next=path[i+1]??p
      const horizontal=xOf(next)!==xOf(prev)
      const draw:Brush=(u,v,a,d,c)=>horizontal?r(x+u,y+v,a,d,c):r(x+v,y+u,d,a,c)
      if(b.bridges.includes(index)&&wet(terrain(w.seed,p))){
        draw(-12,-13,24,26,ink)
        for(let j=-12;j<12;j+=6)draw(j,-10,5,20,'#d09458')
        for(const j of [-13,10]){draw(-12,j,24,2,gold);draw(-11,j-2,4,6,ink)}
      }
      if(rail){
        if(gauge==='maglev'){
          draw(-12,-8,24,16,'#354457')
          for(const a of [-5,4])draw(-12,a,24,2,'#68ebff')
        }else{
          const sleeper=gauge==='electric'?'#8a9299':'#654b43'
          for(let j=-12;j<12;j+=6)draw(j,-9,3,18,sleeper)
          for(const a of [-6,5]){draw(-12,a,24,3,ink);draw(-12,a,24,1,'#cad6d5')}
          if(gauge==='electric'&&i%6===0){r(x-1,y-20,2,14,steel);r(x-6,y-19,12,2,steel)}
          if(horizontal&&yOf(next)!==yOf(prev))for(const a of [-6,5])r(x+a,y-10,2,20,steel)
        }
      }else if(i%2===0)draw(-6,-1,12,2,ivory)
    }
  }
}
