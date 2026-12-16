import type {Terminal,IMarker,IDecoration,IBufferLine} from '@xterm/xterm'

const tokens=/\b(?:(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}|(?:\d{1,3}\.){3}\d{1,3}|(?:not\s+connected|disconnected|errors?|failed|failure|fatal|panic|invalid|denied|timeout|down)|(?:warnings?|warn|disconnect|retry)|(?:ok|connected|success|ready|running|enabled|up))\b/gi
function color(token:string){
  if(token.includes(':')||token.includes('-'))return '#ff63ed'
  if(token.includes('.'))return '#74baff'
  if(/^(warn|disconnect$|retry)/i.test(token))return '#ffd45e'
  if(/^(ok|connected|success|ready|running|enabled|up)$/i.test(token))return '#53e4b2'
  return '#ff7474'
}
function spans(line:IBufferLine){
  const text=line.translateToString(true)
  const matches=Array.from(text.matchAll(tokens))
  if(!matches.length)return []
  // UTF-16 offsets differ from terminal columns for wide and combining characters.
  const col:number[]=[]
  for(let i=0;i<line.length&&col.length<text.length;i++){
    const cell=line.getCell(i)
    if(!cell?.getWidth())continue
    for(let n=0;n<(cell.getChars().length||1);n++)col.push(i)
  }
  return matches.flatMap(m=>{
    const start=col[m.index!],end=col[m.index!+m[0].length-1]
    if(start===undefined||end===undefined)return []
    for(let i=start;i<=end;i++)if(!line.getCell(i)?.isFgDefault())return []
    return [{x:start,width:end-start+1,foregroundColor:color(m[0])}]
  })
}
export function terminalColors(term:Terminal,initial:boolean){
  let enabled=initial,frame=0
  type Row={marker:IMarker;items:IDecoration[];signature:string}
  let rows:Row[]=[]
  const remove=(row:Row)=>{row.items.forEach(i=>i.dispose());row.marker.dispose()}
  function paint(){
    frame=0
    const buf=term.buffer.active
    const previous=new Map(rows.map(r=>[r.marker.line,r]))
    for(const r of rows)if(previous.get(r.marker.line)!==r)remove(r)
    rows=[]
    if(enabled&&buf.type==='normal'){
      for(let i=buf.viewportY;i<buf.viewportY+term.rows;i++){
        const line=buf.getLine(i)
        if(!line)continue
        const ranges=spans(line)
        if(!ranges.length)continue
        const signature=JSON.stringify(ranges)
        const old=previous.get(i)
        if(old&&old.signature===signature){
          rows.push(old);previous.delete(i);continue
        }
        const marker=term.registerMarker(i-buf.baseY-buf.cursorY)
        if(!marker)continue
        const items=ranges.map(r=>term.registerDecoration({marker,...r})).filter((d):d is IDecoration=>!!d)
        rows.push({marker,items,signature})
      }
    }
    previous.forEach(remove)
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(paint)}
  const listeners=[term.onWriteParsed(schedule),term.onScroll(schedule),term.onResize(schedule),term.buffer.onBufferChange(schedule)]
  return {
    set(value:boolean){enabled=value;schedule()},
    dispose(){cancelAnimationFrame(frame);listeners.forEach(l=>l.dispose());rows.forEach(remove)}
  }
}
