// Builds the intro frame by frame instead of filming the screen, so a slow phone only takes longer:
// every frame is present and the file has the full length.
import {drawIntro,buildSound,timeline,W,H,TAIL,type IntroConfig} from './introEngine';
import {buildMp4,videoEntry,audioEntry,type Sample} from './mp4';

const FPS=30,RATE=48000;
// WebCodecs is read through globalThis so the build does not depend on the TypeScript version knowing it.
/* eslint-disable @typescript-eslint/no-explicit-any */
const web=globalThis as any;
type Picked={config:any;scale:number};
async function pickVideo():Promise<Picked|null>{
  for(const [scale,codec,bitrate] of [[1.5,'avc1.4d0028',9_000_000],[1.5,'avc1.640028',9_000_000],[1,'avc1.4d001f',6_000_000],[1,'avc1.42001f',6_000_000]] as [number,string,number][]){
    const config={codec,width:W*scale,height:H*scale,bitrate,framerate:FPS,avc:{format:'avc'}};
    try{if((await web.VideoEncoder.isConfigSupported(config)).supported)return{config,scale}}catch{/* try the next one */}
  }
  return null;
}
async function pickAudio(){
  for(const [codec,name] of [['mp4a.40.2','aac'],['opus','opus']] as const){
    const config={codec,sampleRate:RATE,numberOfChannels:2,bitrate:160_000};
    try{if((await web.AudioEncoder.isConfigSupported(config)).supported)return{config,name}}catch{/* try the next one */}
  }
  return null;
}
export async function canExport(){
  return !!web.VideoEncoder&&!!web.AudioEncoder&&!!(await pickVideo())&&!!(await pickAudio());
}
export async function renderSound(c:IntroConfig,music:AudioBuffer|null,voice:AudioBuffer|null){
  const audio=new OfflineAudioContext(2,Math.ceil((timeline(c).total+TAIL)*RATE),RATE);
  buildSound(audio,audio.destination,c,0,music,voice);
  return audio.startRendering();
}
const bytes=(data:any)=>ArrayBuffer.isView(data)?new Uint8Array(data.buffer,data.byteOffset,data.byteLength).slice():new Uint8Array(data).slice();
// Waits for the encoder to catch up. The timer covers browsers without the dequeue event.
const drain=(encoder:any)=>new Promise<void>(done=>{const go=()=>{clearTimeout(timer);encoder.removeEventListener('dequeue',go);done()},timer=setTimeout(go,50);encoder.addEventListener('dequeue',go)});

export async function exportIntro(c:IntroConfig,images:Map<string,HTMLImageElement>,music:AudioBuffer|null,voice:AudioBuffer|null,progress:(done:number)=>void,cancelled:()=>boolean):Promise<Blob|null>{
  const video=await pickVideo(),sound=await pickAudio();
  if(!video||!sound)throw new Error('unsupported');
  await document.fonts?.load('900 80px MedCairo','ميد كاست').catch(()=>{});
  await Promise.all([...images.values()].map(i=>i.decode().catch(()=>{})));
  const mix=await renderSound(c,music,voice);
  const {width,height}=video.config,canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:false})!;ctx.setTransform(video.scale,0,0,video.scale,0,0);
  let failure:unknown=null;
  const pictures:{data:Uint8Array;time:number;key:boolean}[]=[];let avcC:Uint8Array|null=null;
  const videoEncoder=new web.VideoEncoder({error:(e:unknown)=>{failure=e},output:(chunk:any,meta:any)=>{
    const description=meta?.decoderConfig?.description;if(description)avcC=bytes(description);
    const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);pictures.push({data,time:chunk.timestamp,key:chunk.type==='key'});
  }});
  const samples:Sample[]=[];let audioConfig:Uint8Array|undefined;
  const audioEncoder=new web.AudioEncoder({error:(e:unknown)=>{failure=e},output:(chunk:any,meta:any)=>{
    const description=meta?.decoderConfig?.description;if(description)audioConfig=bytes(description);
    const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
    samples.push({data,duration:Math.round((chunk.duration??(sound.name==='aac'?1024e6/RATE:20000))*RATE/1e6),cts:0,key:true});
  }});
  try{
    videoEncoder.configure(video.config);audioEncoder.configure(sound.config);
    const left=mix.getChannelData(0),right=mix.getChannelData(1);
    for(let at=0;at<mix.length;at+=4800){
      const frames=Math.min(4800,mix.length-at),planes=new Float32Array(frames*2);planes.set(left.subarray(at,at+frames),0);planes.set(right.subarray(at,at+frames),frames);
      const data=new web.AudioData({format:'f32-planar',sampleRate:RATE,numberOfFrames:frames,numberOfChannels:2,timestamp:Math.round(at/RATE*1e6),data:planes});
      audioEncoder.encode(data);data.close();
    }
    const total=Math.ceil((timeline(c).total+TAIL)*FPS);
    for(let i=0;i<total;i++){
      if(cancelled())return null;
      if(failure)throw failure;
      drawIntro(ctx,i/FPS,c,images);
      const frame=new web.VideoFrame(canvas,{timestamp:Math.round(i*1e6/FPS),duration:Math.round(1e6/FPS)});
      videoEncoder.encode(frame,{keyFrame:i%60===0});frame.close();
      while(videoEncoder.encodeQueueSize>6&&!failure)await drain(videoEncoder);
      if(i%10===0){progress(i/total);await new Promise(r=>setTimeout(r,0))}
    }
    await videoEncoder.flush();await audioEncoder.flush();
    if(failure)throw failure;
    if(!avcC||pictures.length!==total||!samples.length)throw new Error('encoder returned an incomplete video');
    const order=pictures.map(p=>p.time).sort((a,b)=>a-b),ticks=(us:number)=>Math.round(us*FPS/1e6)*(90000/FPS);
    progress(1);
    return buildMp4([
      {video:true,timescale:90000,width:width,height:height,stsd:videoEntry(width,height,avcC),samples:pictures.map((p,i)=>({data:p.data,key:p.key,duration:90000/FPS,cts:ticks(p.time)-ticks(order[i])}))},
      {video:false,timescale:RATE,width:0,height:0,stsd:audioEntry(sound.name,2,RATE,audioConfig),samples}
    ]);
  }finally{
    if(videoEncoder.state!=='closed')videoEncoder.close();
    if(audioEncoder.state!=='closed')audioEncoder.close();
  }
}
