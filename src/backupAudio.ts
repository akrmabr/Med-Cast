// A second copy of the sound, taken straight from the microphones and the guests' lines without passing
// through the studio mixer. If the mixer goes silent on the phone, the video's sound is rebuilt from this copy.
import {readFragmented,buildMp4,audioEntry,type Sample} from './mp4';

export type Part={blob:Blob;offset:number};
export type MixSample={at:number;silent:boolean};
const RATE=48000,STEP=.5;

export class Backup{
  private list:{recorder:MediaRecorder;chunks:Blob[];offset:number}[]=[];
  private tracks=new Set<string>();
  private paused=false;
  add(track:MediaStreamTrack,offset:number){
    if(track.readyState!=='live'||this.tracks.has(track.id))return;
    try{
      const recorder=new MediaRecorder(new MediaStream([track]),{audioBitsPerSecond:96000}),chunks:Blob[]=[];
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      recorder.start(1000);if(this.paused)recorder.pause();
      this.tracks.add(track.id);this.list.push({recorder,chunks,offset:Math.max(0,offset)});
    }catch{/* this phone cannot record the track on its own */}
  }
  pause(){this.paused=true;this.list.forEach(x=>{if(x.recorder.state==='recording')x.recorder.pause()})}
  resume(){this.paused=false;this.list.forEach(x=>{if(x.recorder.state==='paused')x.recorder.resume()})}
  async stop():Promise<Part[]>{
    await Promise.all(this.list.map(x=>new Promise<void>(done=>{
      if(x.recorder.state==='inactive'){done();return}
      x.recorder.addEventListener('stop',()=>done(),{once:true});x.recorder.stop();window.setTimeout(done,4000);
    })));
    return this.list.filter(x=>x.chunks.length).map(x=>({blob:new Blob(x.chunks,{type:x.recorder.mimeType}),offset:x.offset}));
  }
}

async function mixParts(parts:Part[]){
  const decoder=new OfflineAudioContext(1,1,RATE),sounds:{data:Float32Array;start:number}[]=[];
  for(const part of parts){
    try{const audio=await decoder.decodeAudioData(await part.blob.arrayBuffer());sounds.push({data:audio.getChannelData(0),start:Math.round(part.offset*RATE)})}
    catch{/* a damaged part is left out */}
  }
  const mix=new Float32Array(sounds.reduce((n,s)=>Math.max(n,s.start+s.data.length),0));
  for(const s of sounds)for(let i=0;i<s.data.length;i++)mix[s.start+i]+=s.data[i];
  for(let i=0;i<mix.length;i++)if(mix[i]>1)mix[i]=1;else if(mix[i]<-1)mix[i]=-1;
  return mix;
}
const loud=(mix:Float32Array,at:number)=>{
  const from=Math.max(0,Math.round((at-STEP)*RATE)),to=Math.min(mix.length,Math.round(at*RATE));let sum=0;
  for(let i=from;i<to;i+=8)sum+=mix[i]*mix[i];
  return to>from&&Math.sqrt(sum/((to-from)/8))>.015;
};
function wav(mix:Float32Array){
  const view=new DataView(new ArrayBuffer(44+mix.length*2)),text=(at:number,s:string)=>{for(let i=0;i<s.length;i++)view.setUint8(at+i,s.charCodeAt(i))};
  text(0,'RIFF');view.setUint32(4,36+mix.length*2,true);text(8,'WAVEfmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,RATE,true);view.setUint32(28,RATE*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);text(36,'data');view.setUint32(40,mix.length*2,true);
  for(let i=0;i<mix.length;i++)view.setInt16(44+i*2,mix[i]*32767,true);
  return new Blob([view],{type:'audio/wav'});
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const web=globalThis as any;
async function encode(mix:Float32Array){
  if(!web.AudioEncoder)return null;
  for(const [codec,name] of [['mp4a.40.2','aac'],['opus','opus']] as const){
    const config={codec,sampleRate:RATE,numberOfChannels:1,bitrate:128_000};
    try{if(!(await web.AudioEncoder.isConfigSupported(config)).supported)continue}catch{continue}
    const samples:Sample[]=[];let description:Uint8Array|undefined,failure:unknown=null;
    const encoder=new web.AudioEncoder({error:(e:unknown)=>{failure=e},output:(chunk:any,meta:any)=>{
      const extra=meta?.decoderConfig?.description;if(extra)description=new Uint8Array(ArrayBuffer.isView(extra)?extra.buffer.slice(extra.byteOffset,extra.byteOffset+extra.byteLength):extra.slice(0));
      const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
      samples.push({data,duration:Math.round((chunk.duration??(name==='aac'?1024e6/RATE:20000))*RATE/1e6),cts:0,key:true});
    }});
    encoder.configure(config);
    for(let at=0;at<mix.length;at+=4800){
      const slice=mix.slice(at,at+4800),data=new web.AudioData({format:'f32-planar',sampleRate:RATE,numberOfFrames:slice.length,numberOfChannels:1,timestamp:Math.round(at/RATE*1e6),data:slice});
      encoder.encode(data);data.close();
      if(at%480000===0)await new Promise(done=>setTimeout(done,0));
    }
    await encoder.flush();encoder.close();
    if(failure||!samples.length)return null;
    return{samples,name,description};
  }
  return null;
}

// Returns null when the video's own sound is fine. Otherwise the repaired video,
// or, if this phone cannot rebuild it, the saved sound as a separate file.
export async function repairSound(raw:Blob,parts:Part[],log:MixSample[]):Promise<{video?:Blob;sound?:Blob}|null>{
  if(!parts.length||!log.some(s=>s.silent))return null;
  const mix=await mixParts(parts);
  // Three seconds or more in which the microphones had sound and the video did not.
  if(log.filter(s=>s.silent&&loud(mix,s.at)).length<6)return null;
  try{
    if(raw.type.includes('mp4')){
      const video=(await readFragmented(raw))?.filter(t=>t.video),audio=video?.length?await encode(mix):null;
      if(video?.length&&audio)return{video:buildMp4([...video,{video:false,timescale:RATE,width:0,height:0,stsd:audioEntry(audio.name,1,RATE,audio.description),samples:audio.samples}])};
    }
  }catch(e){console.warn('sound repair failed',e)}
  return{sound:wav(mix)};
}
