// Minimal MP4 writer: one regular (non fragmented) file whose index sits at the start,
// so galleries and social apps see the full length. Also converts MediaRecorder's fragmented MP4.
export type Sample={data:Uint8Array;duration:number;cts:number;key:boolean};
export type Track={video:boolean;timescale:number;stsd:Uint8Array;width:number;height:number;samples:Sample[]};

type Part=number[]|Uint8Array;
const u32=(...v:number[])=>v.flatMap(n=>[(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255]);
const u16=(...v:number[])=>v.flatMap(n=>[(n>>>8)&255,n&255]);
const str=(s:string)=>Array.from(s,c=>c.charCodeAt(0));
const zeros=(n:number)=>new Array<number>(n).fill(0);
function join(parts:Part[]){const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){out.set(p,at);at+=p.length}return out}
export function box(type:string,...parts:Part[]):Uint8Array{const body=join(parts);return join([u32(body.length+8),str(type),body])}
const full=(type:string,version:number,flags:number,...parts:Part[])=>box(type,u32(version*0x1000000+flags),...parts);
const matrix=u32(0x10000,0,0,0,0x10000,0,0,0,0x40000000);

export function videoEntry(width:number,height:number,avcC:Uint8Array){
  return full('stsd',0,0,u32(1),box('avc1',zeros(6),u16(1),zeros(16),u16(width,height),u32(0x480000,0x480000,0),u16(1),zeros(32),u16(24,0xffff),box('avcC',avcC)));
}
export function audioEntry(codec:'aac'|'opus',channels:number,rate:number,config?:Uint8Array){
  const head=[...zeros(6),...u16(1),...zeros(8),...u16(channels,16,0,0),...u32(rate*0x10000)];
  if(codec==='opus'){const skip=config&&config.length>11?config[10]+config[11]*256:312;return full('stsd',0,0,u32(1),box('Opus',head,box('dOps',[0,channels],u16(skip),u32(rate),u16(0),[0])))}
  const asc=config&&config.length?config:new Uint8Array([0x11,0x90]);
  const tag=(id:number,body:number[])=>[id,body.length,...body];
  const esds=tag(3,[0,0,0,...tag(4,[0x40,0x15,0,0,0,...u32(160000,160000),...tag(5,Array.from(asc))]),...tag(6,[2])]);
  return full('stsd',0,0,u32(1),box('mp4a',head,full('esds',0,0,esds)));
}
function runs(values:number[]){const out:[number,number][]=[];for(const v of values){const last=out[out.length-1];if(last&&last[1]===v)last[0]++;else out.push([1,v])}return out}

export function buildMp4(input:Track[]):Blob{
  const tracks=input.filter(t=>t.samples.length);
  if(!tracks.length)throw new Error('empty recording');
  // Interleave half-second chunks so playback never has to jump around the file.
  const chunks:{track:number;time:number;samples:Sample[]}[]=[];
  tracks.forEach((t,i)=>{let time=0,current:(typeof chunks)[number]|null=null;for(const s of t.samples){const at=time/t.timescale;if(!current||at-current.time>=.5){current={track:i,time:at,samples:[]};chunks.push(current)}current.samples.push(s);time+=s.duration}});
  chunks.sort((a,b)=>a.time-b.time||a.track-b.track);
  const seconds=tracks.map(t=>t.samples.reduce((n,s)=>n+s.duration,0)/t.timescale);
  const ftyp=box('ftyp',str('isom'),u32(512),str('isomiso2avc1mp41'));
  const bytes=chunks.reduce((n,c)=>n+c.samples.reduce((m,s)=>m+s.data.length,0),0);
  const moov=(base:number)=>{
    const offsets=tracks.map(()=>[] as number[]),counts=tracks.map(()=>[] as number[]);let at=base;
    for(const c of chunks){offsets[c.track].push(at);counts[c.track].push(c.samples.length);for(const s of c.samples)at+=s.data.length}
    const traks=tracks.map((t,i)=>{
      const duration=t.samples.reduce((n,s)=>n+s.duration,0),table=(pairs:[number,number][])=>[u32(pairs.length),...pairs.map(p=>u32(p[0],p[1]))];
      const stsc:number[]=[];let entries=0,previous=-1;counts[i].forEach((n,k)=>{if(n!==previous){stsc.push(...u32(k+1,n,1));entries++;previous=n}});
      const keys=t.samples.flatMap((s,k)=>s.key?[k+1]:[]);
      const stbl=box('stbl',t.stsd,
        full('stts',0,0,...table(runs(t.samples.map(s=>s.duration)))),
        ...(t.samples.some(s=>s.cts)?[full('ctts',1,0,...table(runs(t.samples.map(s=>s.cts))))]:[]),
        ...(t.video&&keys.length&&keys.length<t.samples.length?[full('stss',0,0,u32(keys.length,...keys))]:[]),
        full('stsc',0,0,u32(entries),stsc),
        full('stsz',0,0,u32(0,t.samples.length),join(t.samples.map(s=>u32(s.data.length)))),
        full('stco',0,0,u32(offsets[i].length),join(offsets[i].map(o=>u32(o)))));
      return box('trak',
        full('tkhd',0,7,u32(0,0,i+1,0,Math.round(seconds[i]*1000)),zeros(8),u16(0,0,t.video?0:0x100,0),matrix,u32(t.width*0x10000,t.height*0x10000)),
        box('mdia',
          full('mdhd',0,0,u32(0,0,t.timescale,duration),u16(0x55c4,0)),
          full('hdlr',0,0,u32(0),str(t.video?'vide':'soun'),zeros(12),[0]),
          box('minf',t.video?full('vmhd',0,1,zeros(8)):full('smhd',0,0,zeros(4)),box('dinf',full('dref',0,0,u32(1),full('url ',0,1))),stbl)));
    });
    return box('moov',full('mvhd',0,0,u32(0,0,1000,Math.round(Math.max(...seconds)*1000),0x10000),u16(0x100),zeros(10),matrix,zeros(24),u32(tracks.length+1)),...traks);
  };
  const start=ftyp.length+moov(0).length+8;
  const data=chunks.flatMap(c=>c.samples.map(s=>s.data));
  return new Blob([ftyp,moov(start),new Uint8Array([...u32(bytes+8),...str('mdat')]),...data] as BlobPart[],{type:'video/mp4'});
}

type Box={type:string;start:number;body:number;end:number};
function boxes(v:DataView,from:number,to:number){
  const list:Box[]=[];
  for(let at=from;at+8<=to;){
    let size=v.getUint32(at),body=at+8;
    if(size===1){size=v.getUint32(at+8)*0x100000000+v.getUint32(at+12);body=at+16}else if(size===0)size=to-at;
    if(size<body-at||at+size>to)break;
    list.push({type:String.fromCharCode(v.getUint8(at+4),v.getUint8(at+5),v.getUint8(at+6),v.getUint8(at+7)),start:at,body,end:at+size});at+=size;
  }
  return list;
}
export async function toStandardMp4(blob:Blob):Promise<Blob>{
  const tracks=await readFragmented(blob);
  return tracks?buildMp4(tracks):blob;
}
// The tracks of a MediaRecorder MP4, or null when the file is not one.
export async function readFragmented(blob:Blob):Promise<Track[]|null>{
  if(!blob.type.includes('mp4'))return null;
  const bytes=new Uint8Array(await blob.arrayBuffer()),v=new DataView(bytes.buffer),top=boxes(v,0,bytes.length);
  if(!top.some(b=>b.type==='moof'))return null;
  const child=(b:Box,type:string)=>boxes(v,b.body,b.end).find(x=>x.type===type);
  const moov=top.find(b=>b.type==='moov');if(!moov)return null;
  type Read=Track&{id:number;time:number;defaults:number[]};
  const tracks:Read[]=boxes(v,moov.body,moov.end).filter(b=>b.type==='trak').map(trak=>{
    const tkhd=child(trak,'tkhd')!,mdia=child(trak,'mdia')!,mdhd=child(mdia,'mdhd')!,hdlr=child(mdia,'hdlr')!,stsd=child(child(child(mdia,'minf')!,'stbl')!,'stsd')!;
    const long=v.getUint8(tkhd.body)===1,video=v.getUint32(hdlr.body+8)===0x76696465;
    return{id:v.getUint32(tkhd.body+(long?20:12)),video,timescale:v.getUint32(mdhd.body+(v.getUint8(mdhd.body)===1?20:12)),stsd:bytes.slice(stsd.start,stsd.end),width:v.getUint32(tkhd.end-8)>>>16,height:v.getUint32(tkhd.end-4)>>>16,samples:[],time:0,defaults:[0,0,0]};
  });
  const mvex=child(moov,'mvex');
  if(mvex)for(const trex of boxes(v,mvex.body,mvex.end).filter(b=>b.type==='trex')){const t=tracks.find(x=>x.id===v.getUint32(trex.body+4));if(t)t.defaults=[v.getUint32(trex.body+12),v.getUint32(trex.body+16),v.getUint32(trex.body+20)]}
  for(const moof of top.filter(b=>b.type==='moof')){
    let previousEnd=moof.start;
    for(const traf of boxes(v,moof.body,moof.end).filter(b=>b.type==='traf')){
      const tfhd=child(traf,'tfhd')!,flags=v.getUint32(tfhd.body)&0xffffff,t=tracks.find(x=>x.id===v.getUint32(tfhd.body+4));if(!t)continue;
      let at=tfhd.body+8,base=flags&0x20000?moof.start:previousEnd,[duration,size,sampleFlags]=t.defaults;
      if(flags&1){base=v.getUint32(at)*0x100000000+v.getUint32(at+4);at+=8}
      if(flags&2)at+=4;
      if(flags&8){duration=v.getUint32(at);at+=4}
      if(flags&16){size=v.getUint32(at);at+=4}
      if(flags&32)sampleFlags=v.getUint32(at);
      const tfdt=child(traf,'tfdt');
      if(tfdt){const time=v.getUint8(tfdt.body)===1?v.getUint32(tfdt.body+4)*0x100000000+v.getUint32(tfdt.body+8):v.getUint32(tfdt.body+4);const last=t.samples[t.samples.length-1];if(last&&time>t.time){last.duration+=time-t.time;t.time=time}else if(!last)t.time=time}
      let data=base;
      for(const trun of boxes(v,traf.body,traf.end).filter(b=>b.type==='trun')){
        const f=v.getUint32(trun.body)&0xffffff,count=v.getUint32(trun.body+4);let p=trun.body+8,first:number|null=null;
        if(f&1){data=base+v.getInt32(p);p+=4}
        if(f&4){first=v.getUint32(p);p+=4}
        for(let i=0;i<count;i++){
          let d=duration,s=size,sf=i===0&&first!==null?first:sampleFlags,cts=0;
          if(f&0x100){d=v.getUint32(p);p+=4}
          if(f&0x200){s=v.getUint32(p);p+=4}
          if(f&0x400){sf=v.getUint32(p);p+=4}
          if(f&0x800){cts=v.getInt32(p);p+=4}
          if(data+s>bytes.length)break;
          t.samples.push({data:bytes.subarray(data,data+s),duration:d,cts,key:!(sf&0x10000)});data+=s;t.time+=d;
        }
      }
      previousEnd=data;
    }
  }
  return tracks;
}
