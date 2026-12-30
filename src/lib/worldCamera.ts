import type {World} from './companionWorld'
import {atlasHeight,atlasNorth,atlasWest,atlasWidth} from './worldAtlas'
import {hitsBuilding} from './worldBuildings'
import {civilization} from './worldCivilization'
import {habitats,type Place} from './worldInteriors'
import {cols,rows} from './worldMap'
import {spaces} from './worldPlaces'
import {X,Y} from './worldScenery'

type Viewport=Pick<HTMLCanvasElement,'clientWidth'|'clientHeight'>
type Point={x:number;y:number}
type Frame=Point&{zoom:number}
export const unit=24,worldWidth=cols*unit,worldHeight=rows*unit
export const panorama={x:(atlasWest+atlasWidth/2)/cols,y:(atlasNorth+atlasHeight/2)/rows,zoom:0}
export const detailZoom=.65,maxZoom=2.5

// Zero keeps the atlas fitted when the window, sidebar or fullscreen state changes.
export function scaleFor(canvas:Viewport,zoom:number){
  const {clientWidth:w,clientHeight:h}=canvas
  if(!zoom)return Math.max(1/atlasWidth,Math.min((w-28)/atlasWidth,(h-202)/atlasHeight))/unit
  return Math.max(.8,Math.min(w/600,h/456))*zoom
}
export function projection(canvas:Viewport,cam:Frame){
  const scale=scaleFor(canvas,cam.zoom)
  return {scale,dx:Math.round(canvas.clientWidth/2-cam.x*worldWidth*scale),
    dy:Math.round(canvas.clientHeight/2-cam.y*worldHeight*scale)}
}
export function worldPoint(canvas:Viewport,cam:Frame,at:Point){
  const {scale,dx,dy}=projection(canvas,cam)
  return {x:(at.x-dx)/scale,y:(at.y-dy)/scale}
}
export function zoomAt(canvas:Viewport,cam:Frame,factor:number,at?:Point):Frame{
  const normal=scaleFor(canvas,1),minimum=scaleFor(canvas,0)/normal
  const zoom=Math.min(maxZoom,(cam.zoom||minimum)*factor)
  if(zoom<=minimum*1.001)return {...panorama}
  if(!at||zoom===cam.zoom)return {x:cam.x,y:cam.y,zoom}
  const point=worldPoint(canvas,cam,at)
  return {zoom,x:(point.x-(at.x-canvas.clientWidth/2)/(normal*zoom))/worldWidth,
    y:(point.y-(at.y-canvas.clientHeight/2)/(normal*zoom))/worldHeight}
}

function hit(w:World,place:Place,x:number,y:number){
  const {id,kind,town,p}=place
  if(id.startsWith('q')){
    const large=w.society.counts[town]?.people>=70
    return (Math.abs(x)<20&&y>=0&&y<=(large?124:68))||
      large&&(Math.abs(x)<=62&&y>=100&&y<=124||x>=-16&&x<=42&&y>=-32&&y<=22)
  }
  if(kind==='集市'&&id!=='m0'){
    if(Math.abs(x)<=12&&y<=2&&y>=-24)return true
    const {square,radius}=civilization(w.seed).layout.districts[town]
    return radius<2?Math.abs(x+18)<=36&&y>=-56&&y<=2:
      Math.abs(x+X(p)-X(square))<=60&&Math.abs(y+Y(p)-Y(square)+12)<=20
  }
  if(Math.abs(x)>86||y>7||y< -170)return false
  if(id==='beacon')return Math.abs(x-12)<=18&&y>=-83
  if(id==='pier')return x>=-14&&x<=41&&y>=-45
  if(id==='fire'||id==='forge')return Math.abs(x)<=18&&y>=-23
  if(id==='ruin'||habitats[kind])return Math.abs(x)<=25&&y>=-44
  if(id==='home'||id==='friend')return kind==='帐篷'?Math.abs(x)<=24&&y>=-51:Math.abs(x)<=36&&y>=(place.level>1?-80:-64)
  if(id==='pet_stall'||id==='m0')return Math.abs(x)<=28&&y>=-42
  if(Math.abs(x)<=12&&y>=-17)return true
  const wide=(kind==='学校'||kind.endsWith('公司'))&&civilization(w.seed).layout.districts[town]?.parcels.some(a=>a.p===p&&a.wide)
  return hitsBuilding(place,!!wide,x,y+11)
}
export function placeAt(w:World,point:Point){
  let result:Place|undefined
  for(const place of spaces(w)){
    const x=point.x-X(place.p)
    if(Math.abs(x)>120)continue
    const y=point.y-Y(place.p)
    if(!hit(w,place,x,y))continue
    if(place.id==='pet_stall')return place
    if(result&&!habitats[result.kind]&&habitats[place.kind])continue
    if(!result||habitats[result.kind]||Y(place.p)>=Y(result.p))result=place
  }
  return result
}
