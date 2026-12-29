export const cols=34, rows=23
export const tile=(x:number,y:number)=>y*cols+x
export const xOf=(p:number)=>p%cols, yOf=(p:number)=>Math.floor(p/cols)
export const sites={
  farm:tile(10,12),fish:tile(19,16),mine:tile(28,6),wood:tile(5,8),
  forage:tile(5,16),cook:tile(13,16),feed:tile(16,11),craft:tile(8,8),
  explore:tile(30,18),visit:tile(17,6),trade:tile(26,12),rest:tile(12,7),
  decorate:tile(13,8),bridge:tile(20,12),beacon:tile(29,10)
}
export const plots=Array.from({length:12},(_,i)=>tile(8+i%4,11+Math.floor(i/4)))
export const cottages=[tile(11,7),tile(7,18),tile(27,17)]
const clearings=new Set([...Object.values(sites),...cottages,...plots])
export function noise(seed:number,p:number){
  let v=Math.imul(seed^p,0x9e3779b1)
  v=Math.imul(v^(v>>>16),0x45d9f3b)
  return ((v^(v>>>16))>>>0)/4294967296
}
export function bank(y:number){return y<5?23:y<10?22:y<15?21:y<19?20:19}
export function water(x:number,y:number){
  return x>=bank(y)&&x<=bank(y)+((y>=15&&y<=18)?4:2)
}
export function terrain(seed:number,p:number){
  const x=xOf(p),y=yOf(p)
  if(p<0||p>=cols*rows)return 'rock'
  if(water(x,y))return y===12?'ford':'water'
  if(y===0||x===0||x===cols-1||y===rows-1)return 'tree'
  if(y<=4&&x>24)return 'rock'
  if(cottages.some(c=>y===yOf(c)-1&&Math.abs(x-xOf(c))<2)||
    y===5&&(Math.abs(x-17)<2||Math.abs(x-28)<2)||y===11&&x===26)return 'wall'
  if(y===12||x===13&&y>=7&&y<=16||y===8&&x>=5&&x<=17||x===27&&y>5&&y<=17||
    y===16&&x>=5&&x<20||x===17&&y>=6&&y<=12)return 'trail'
  if(clearings.has(p))return 'grass'
  if(x<4||y<3||y>19||x>30||x<7&&y>=4&&y<8){
    if(noise(seed,p)<.67)return 'tree'
  }
  return 'grass'
}
export function path(seed:number,from:number,to:number){
  if(from===to)return [from]
  const parent=new Int16Array(cols*rows).fill(-1),queue=[from]
  parent[from]=from
  for(let i=0;i<queue.length;i++){
    const p=queue[i]
    for(const n of [p+1,p-1,p+cols,p-cols]){
      if(parent[n]!==-1||!['grass','trail','ford'].includes(terrain(seed,n)))continue
      parent[n]=p
      if(n===to){
        const route=[n]
        while(route[0]!==from)route.unshift(parent[route[0]])
        return route
      }
      queue.push(n)
    }
  }
  return []
}
