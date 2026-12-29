import type {Brush} from './worldScenery'

const ink='#423444',stem='#386341',sun='#f9bf39',ivory='#fff1c5'
const produce:Record<string,string>={草莓:'#f74b54',番茄:'#df412d',南瓜:'#ef8124',香瓜:'#e8be51',
  蓝莓:'#6279e1',西瓜:'#428151',茄子:'#784691',青椒:'#6aac45',苦瓜:'#8dbb47',黄瓜:'#598a41',紫甘蓝:'#975297'}
function grains(r:Brush,name:string,h:number,ripe:boolean){
  for(const d of [-6,0,6]){
    const y=-h+(d?3:0)
    r(d,y,2,h+5,stem)
    if(name.endsWith('玉米')){
      r(d-3,y+5,3,8,'#9aba42');r(d+2,y+2,3,7,'#6ba441')
      if(ripe){r(d-2,y+2,4,7,sun);r(d-1,y+2,1,5,ivory)}
    }else{
      for(let j=0;j<5;j++)r(d+(j%2?1:-2),y+j*2,3,3,ripe?j%2?sun:'#ffe987':'#94bb44')
      r(d,y-2,1,4,ripe?'#fff5be':stem)
    }
  }
}
function blossom(r:Brush,name:string,h:number,ripe:boolean){
  const color=name==='亚麻'?'#98b9ff':name==='棉花'?ivory:name==='苜蓿'?'#d0a1ee':sun
  for(const d of [-6,0,6]){
    const y=-h+(d?4:0)
    r(d,y,2,h+4,stem);r(d-3,y+6,4,3,'#76b247')
    if(!ripe)continue
    r(d-2,y-1,6,6,color);r(d-3,y,8,3,color);r(d,y+1,2,2,name==='向日葵'?'#815239':ivory)
  }
}
export function cropArt(r:Brush,x:number,y:number,name:string,growth:number){
  const local:Brush=(u,v,a,b,c)=>r(x+u,y+v,a,b,c)
  const h=5+Math.floor(Math.min(1,growth)*12),ripe=growth>=1
  if(growth<.22){
    local(-1,0,2,5,stem);local(-4,-2,4,4,'#87be46');local(0,-4,4,4,'#bada55')
  }else if(['小麦','玉米','甜玉米','高粱','荞麦','燕麦'].includes(name))grains(local,name,h,ripe)
  else if(['亚麻','油菜','苜蓿','向日葵','棉花'].includes(name))blossom(local,name,h,growth>.7)
  else if(name==='香菇'){
    for(const dx of [-5,5,1]){
      const dy=dx===1?-h+2:-h+9
      local(dx-2,dy,4,7,ivory);local(dx-5,dy-4,10,5,'#6d3d31');local(dx-3,dy-6,6,4,'#ab6450')
      if(ripe)local(dx-3,dy-4,3,2,ivory)
    }
  }else{
    local(-1,-h+4,3,h,stem)
    for(let j=0;j<3;j++)for(const d of [-1,1]){
      const a=d*(3+j)-3,b=-h+2+j*4
      local(a,b,7,5,stem);local(a,b-1,6,4,name==='薄荷'?'#52ba8c':j%2?'#80bc42':'#a6cc48')
    }
    if(!ripe)return
    if(name==='萝卜'||name==='胡萝卜'){
      for(let j=0;j<4;j++)local(-5+j,-3+2*j,11-j*2,3,name==='萝卜'?ivory:'#f79027')
    }else if(name==='草莓'||name==='蓝莓'||name==='番茄'){
      for(const d of [-6,0,5]){
        local(d-2,d?-6:0,6,5,produce[name]);local(d-1,d?-5:1,2,2,ivory)
        if(name==='草莓')local(d,d?-1:5,2,1,'#c3354f')
      }
    }else if(name==='薄荷')local(-2,-h,5,5,'#d3aeef')
    else{
      local(-7,-5,15,9,produce[name]??'#7dac44');local(-5,-7,11,13,produce[name]??'#9dd252')
      for(const d of [-4,1,5])local(d,-5,1,9,'#40242559')
      local(-4,-5,3,2,ivory)
    }
  }
}
export function produceStand(r:Brush,x:number,y:number,units:number){
  r(x-21,y-20,42,21,ink);r(x-19,y-17,38,14,'#935035')
  r(x-21,y-10,42,8,'#d18b47');r(x-22,y-11,44,2,ivory)
  for(const d of [-20,18])r(x+d,y-29,3,31,ink)
  for(let i=0;i<8;i++)r(x-24+i*6,y-32,6,12,i%2?'#278582':'#ffebad')
  r(x-8,y-39,16,19,ink);r(x-6,y-35,12,13,ivory)
  for(const d of [-4,2])r(x+d,y-33,2,3,ink)
  r(x-3,y-29,6,3,sun)
  for(let j=0;j<units;j++)r(x-16+j%6*6,y-16-5*Math.floor(j/6),5,5,j%2?'#f87a42':'#aacc4b')
  if(!units)r(x-15,y-18,30,5,'#6e5442')
}
