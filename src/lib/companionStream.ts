import {createFile,MP4BoxBuffer,DataStream} from 'mp4box'

export type Track={bytes:string;codec:string;start:number;end:number;total:number}
export type Segment={video:Track;audio?:Track;subtitles:string[];subtitleStatus:string}
function demux(t:Track){
  const file=createFile(true)
  const bytes=Uint8Array.from(atob(t.bytes),c=>c.charCodeAt(0))
  file.appendBuffer(MP4BoxBuffer.fromArrayBuffer(bytes.buffer,0))
  file.flush()
  const track=file.getInfo().tracks[0]
  if(!track)throw Error('视频轨道无效')
  const raw=file.getTrackSamplesInfo(track.id)
  if(!raw.length||raw.length>6000)throw Error('分段样本数量异常')
  const samples=raw.map((_,i)=>file.getTrackSample(track.id,i))
  if(samples.some(s=>!s?.data?.length))throw Error('分段数据缺失')
  const len=samples.reduce((sum,s)=>sum+s.duration*1000/s.timescale,0)
  if(!Number.isFinite(len)||Math.abs(len-(t.end-t.start))>250)throw Error('分段时长不符')
  return samples
}

export async function keyframes(t:Track,limit:number,active:()=>boolean){
  const samples=demux(t)
  const description=samples[0].description
  const config=(description as {avcC?:{write:(stream:DataStream)=>void}}).avcC
  if(!config)throw Error('缺少 AVC 解码参数')
  const stream=new DataStream()
  config.write(stream)
  const n=Math.min(limit,samples.length),cols=Math.ceil(Math.sqrt(n)),w=320
  const small=document.createElement('canvas'),canvas=document.createElement('canvas')
  small.width=16;small.height=12
  const ctx=canvas.getContext('2d')!,mini=small.getContext('2d',{willReadFrequently:true})!
  const best=new Array(n).fill(-1)
  let last:Uint8ClampedArray|undefined,seen=0,h=0,change=0,error=''
  const decoder=new VideoDecoder({error:e=>{error=e.message},output:frame=>{
    try{
      if(!seen){
        h=Math.max(1,Math.min(570,Math.round(w*frame.displayHeight/frame.displayWidth)))
        canvas.width=cols*w;canvas.height=Math.ceil(n/cols)*h
      }
      mini.drawImage(frame,0,0,16,12)
      const pixels=mini.getImageData(0,0,16,12).data
      let diff=0
      if(last)for(let j=1;j<pixels.length;j+=4)diff+=Math.abs(pixels[j]-last[j])
      last=pixels
      diff/=192
      change+=diff
      const bin=Math.floor(seen*n/samples.length)
      const score=seen===0||seen===samples.length-1?Infinity:diff
      if(score>best[bin]){
        best[bin]=score
        ctx.drawImage(frame,bin%cols*w,Math.floor(bin/cols)*h,w,h)
      }
      seen++
    }catch(e){error=String(e)}finally{frame.close()}
  }})
  try{
    decoder.configure({codec:t.codec,description:stream.buffer.slice(8)})
    for(const sample of samples){
      while(decoder.decodeQueueSize>12){
        if(error||!active())throw Error(error||'暂停解码')
        await new Promise(r=>setTimeout(r,4))
      }
      if(!active())throw Error('暂停解码')
      decoder.decode(new EncodedVideoChunk({type:sample.is_sync?'key':'delta',timestamp:Math.round(sample.cts*1e6/sample.timescale),data:sample.data!}))
    }
    await decoder.flush()
    if(error||seen!==samples.length||best.includes(-1))throw Error(error||'未完整解码该段')
    return {image:canvas.toDataURL('image/jpeg',.84).split(',')[1],frames:n,decoded:seen,pace:change/seen>5?'轻快':'舒缓'}
  }finally{if(decoder.state!=='closed')decoder.close()}
}

// Reassemble local AAC-LC access units with ADTS headers and resample for Windows dictation.
export async function speechInput(t:Track,start:number,end:number){
  const samples=demux(t)
  const description=samples[0].description
  if(!('samplerate' in description)||!('channel_count' in description)||typeof description.samplerate!=='number'||typeof description.channel_count!=='number')throw Error('音轨参数缺失')
  const {samplerate,channel_count}=description
  const rate=[96000,88200,64000,48000,44100,32000,24000,22050,16000,12000,11025,8000].indexOf(samplerate||0)
  const ch=channel_count||0
  if(t.codec!=='mp4a.40.2'||rate<0||ch<1||ch>2)throw Error('音轨格式暂不支持')
  const aac=new Uint8Array(samples.reduce((n,s)=>n+7+s.data!.length,0))
  let i=0
  for(const s of samples){
    const len=s.data!.length+7
    if(len>8191)throw Error('音频帧过大')
    aac.set([255,241,64|(rate<<2)|(ch>>2),(ch<<6)|(len>>11),len>>3,(len<<5)|31,252],i)
    aac.set(s.data!,i+7);i+=len
  }
  const ctx=new OfflineAudioContext(1,Math.ceil((end-start)*16),16000)
  const source=ctx.createBufferSource()
  source.buffer=await ctx.decodeAudioData(aac.buffer)
  source.connect(ctx.destination)
  source.start(0,Math.max(0,(start-t.start)/1000))
  const data=(await ctx.startRendering()).getChannelData(0)
  const pcm=new Int16Array(data.length)
  for(let j=0;j<data.length;j++)pcm[j]=Math.round(Math.max(-1,Math.min(1,data[j]))*32767)
  const bytes=new Uint8Array(pcm.buffer)
  let binary=''
  for(let j=0;j<bytes.length;j+=8192)binary+=String.fromCharCode(...bytes.subarray(j,j+8192))
  return btoa(binary)
}
