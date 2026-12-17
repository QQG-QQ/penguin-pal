import frames from '../../penguin/scenes/frames.json'
import type { MediaClip, MediaPack, MediaSegment } from './companionMedia'
import {sceneIds} from './companionScenes'

const assets=import.meta.glob('../../penguin/scenes/*.{webm,webp}',{eager:true,query:'?url',import:'default'}) as Record<string,string>
const part=(name:string):MediaSegment=>{
  const n=frames[name as keyof typeof frames]
  const url='../../penguin/scenes/'+name
  const atlas=assets[url+'.webp']
  // 24 fps alpha VP9, with one WebP tile per six frames for software fallback.
  return {video:assets[url+'.webm'],atlas,poster:'0',frames:Array.from({length:Math.ceil(n/6)},(_,i)=>String(i)),
    frameMs:250,durationMs:Math.round(n*1000/24)}
}
const singles:MediaClip[]=[...sceneIds,'hide'].map(id=>({id,slot:'perform',weight:1,loop:false,...part(id)}))
const phases:MediaClip[]=['float','laptop','glass','badge'].map(id=>({
  id:id+'-loop',slot:'perform',weight:1,loop:true,
  enter:part(id+'-in'),...part(id+'-loop'),exit:part(id+'-out')
}))
export const scenePack:MediaPack={schema:1,id:'scenes',name:'企鹅小剧场',clips:[...singles,...phases]}
