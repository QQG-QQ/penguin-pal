import {cols,lift,sightAt,sites} from './worldMap'
import {naturalCave} from './worldCaves'
import type {Brush} from './worldScenery'
import type {Cell} from './worldNature'
import {tint} from './worldWilderness'

const caves=[sites.mine,...sightAt.keys()]
export function caveLayer(r:Brush,visible:(p:number,radius:number,height:number)=>boolean,t:number){
  for(const p of caves)if(visible(p,7,10))naturalCave(r,p,t)
}
export function hillside(base:string,p:number,c:Cell,season:number){
  if(c.height<3)return base
  const slope=Math.hypot(lift(p+1)-lift(p-1),lift(p+cols)-lift(p-cols))
  const exposure=Math.min(1,(c.height-3)*.07+slope*.018)*(1-c.cover*.6)
  const bedrock=c.moisture<.32?'#b47750':c.temperature<5?'#718294':'#978977'
  const snow=Math.max(0,((season===3?4:0)-c.temperature)/6)
  const frost=Math.min(1,snow)*Math.max(.16,1-Math.max(0,slope-7)*.046)
  return tint(tint(base,bedrock,exposure),season===3?'#e1eff6':'#cedfe9',frost)
}
