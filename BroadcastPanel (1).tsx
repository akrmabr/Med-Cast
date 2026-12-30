import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';

const PROGRAM = 'medcast-program';
const NAMES: Record<string,string> = { tiktok:'TikTok LIVE', facebook:'Facebook Live', youtube:'YouTube Live' };
const HINTS: Record<string,string> = {
  tiktok:'من TikTok LIVE Producer، إن كان حسابك يتيح مفتاح بث',
  facebook:'من Live Producer ← برنامج البث', youtube:'من YouTube Studio ← بث مباشر' };
const STATES: Record<string,string> = { disconnected:'غير متصل', connecting:'جارٍ الاتصال', live:'يُرسل', reconnecting:'إعادة الاتصال', failed:'فشل', stopping:'جارٍ الإيقاف', stopped:'متوقف' };
type Status = { egressId?:string; state:string; destinations:{platform:string|null;state:string}[] };
type Props = { selected:string[]; canvasRef:RefObject<HTMLCanvasElement|null>; getProgramAudio:()=>Promise<MediaStream> };

export default function BroadcastPanel({ selected, canvasRef, getProgramAudio }: Props) {
  const [password,setPassword]=useState('');
  const [targets,setTargets]=useState<Record<string,{url:string;key:string}>>({});
  const [status,setStatus]=useState<Status>({state:'disconnected',destinations:[]});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [since,setSince]=useState(0);
  const [confirmed,setConfirmed]=useState<string[]>([]);
  const [now,setNow]=useState(Date.now());
  const room=useRef<Room|null>(null);
  const publishedAudioTrack=useRef<MediaStreamTrack|null>(null);
  const egressId=useRef<string|undefined>(undefined);
  const preview=useRef<HTMLVideoElement|null>(null);
  const active=['connecting','live','reconnecting','stopping'].includes(status.state);

  const post=async(url:string,body:object)=>{
    const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json','x-medcast-studio-password':password},body:JSON.stringify(body)});
    const data=await r.json();
    if(!r.ok)throw new Error(data.error||'تعذر الطلب');
    return data;
  };
  const release=()=>{const r=room.current;room.current=null;if(r){r.localParticipant.videoTrackPublications.forEach(p=>p.track?.mediaStreamTrack.stop());void r.disconnect(false);}publishedAudioTrack.current?.stop();publishedAudioTrack.current=null;setSince(0);setConfirmed([]);};
  const apply=(next:Status)=>{
    egressId.current=next.egressId||egressId.current;setStatus(next);
    if(next.state==='live')setSince(s=>s||Date.now());
    if(['stopped','failed'].includes(next.state))release();
  };
  const refresh=async()=>{try{apply(await post('/api/live/broadcast',{action:'status',egressId:egressId.current}));setError('');}catch(e){setError((e as Error).message);}};

  useEffect(()=>()=>release(),[]);
  useEffect(()=>{if(!active)return;const a=setInterval(()=>void refresh(),5000),b=setInterval(()=>setNow(Date.now()),1000);
    const lock=(navigator as any).wakeLock?.request('screen').catch(()=>null);
    return()=>{clearInterval(a);clearInterval(b);void lock?.then((l:any)=>l?.release());};},[active,password]);
  useEffect(()=>{const v=preview.current,c=canvasRef.current;if(!v||!c)return;const s=c.captureStream(15);v.srcObject=s;return()=>s.getTracks().forEach(t=>t.stop());},[canvasRef]);

  const start=async()=>{
    setBusy(true);setError('');
    try{
      const urls=selected.map(p=>{const t=targets[p];if(!t?.url.trim()||!t.key.trim())throw new Error('أدخل رابط الخادم ومفتاح البث لـ '+NAMES[p]);return t.url.trim().replace(/\/$/,'')+'/'+t.key.trim();});
      const current=await post('/api/live/broadcast',{action:'status'}) as Status;
      if(['connecting','live','stopping'].includes(current.state)){apply(current);throw new Error('يوجد بث نشط بالفعل.');}
      const audio=(await getProgramAudio()).getAudioTracks()[0];
      const video=canvasRef.current?.captureStream(30).getVideoTracks()[0];
      if(video?.readyState!=='live'||audio?.readyState!=='live')throw new Error('مخرج الاستوديو غير جاهز (صورة أو صوت).');
      const {serverUrl,token}=await post('/api/livekit/token',{room:PROGRAM,identity:PROGRAM,name:'MED CAST Program'});
      const r=new Room({stopLocalTrackOnUnpublish:false});room.current=r;
      r.on(RoomEvent.Reconnecting,()=>setError('انقطع الاتصال، جارٍ إعادة المحاولة…'));
      r.on(RoomEvent.Reconnected,()=>setError(''));
      r.on(RoomEvent.Disconnected,()=>{if(room.current===r)setError('انقطع اتصال الاستوديو. اضغط «إيقاف البث» ثم ابدأ من جديد.');});
      await r.connect(serverUrl,token);
      await r.localParticipant.publishTrack(video,{source:Track.Source.Camera,simulcast:false,videoEncoding:{maxBitrate:3_000_000,maxFramerate:30}});
      publishedAudioTrack.current=audio.clone();
      await r.localParticipant.publishTrack(publishedAudioTrack.current,{source:Track.Source.Microphone,dtx:false,audioPreset:{maxBitrate:128_000}});
      apply(await post('/api/live/broadcast',{action:'start',urls}));
    }catch(e){release();setError((e as Error).message);}
    finally{setBusy(false);}
  };
  const stop=async()=>{
    if(!window.confirm('هل تريد إنهاء البث المباشر على جميع المنصات؟'))return;
    setBusy(true);
    try{await post('/api/live/broadcast',{action:'stop'});release();setStatus({state:'stopped',destinations:[]});setError('');}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  };

  const stateOf=(p:string)=>status.destinations.find(d=>d.platform===p)?.state||'disconnected';
  const seconds=since?Math.max(0,Math.floor((now-since)/1000)):0;
  return <section dir="rtl" style={box}>
    <b>البث المباشر من مخرج الاستوديو</b>
    <video ref={preview} autoPlay muted playsInline style={{width:'100%',maxWidth:260,aspectRatio:'9 / 16',justifySelf:'center',borderRadius:10,background:'#000'}}/>
    <label style={col}>كلمة مرور الاستوديو<input type="password" value={password} onChange={e=>setPassword(e.target.value)} style={field}/></label>
    {selected.map(p=><div key={p} style={col}>
      <b>{NAMES[p]}: {stateOf(p)==='live'&&confirmed.includes(p)?'مباشر (أكدتَه يدوياً)':STATES[stateOf(p)]}</b>
      {stateOf(p)==='live'&&!confirmed.includes(p)&&<button type="button" style={button} onClick={()=>setConfirmed(c=>[...c,p])}>رأيت البث على المنصة</button>}
      <small>{HINTS[p]}</small>
      {(['url','key'] as const).map(f=><input key={f} dir="ltr" type={f==='key'?'password':'url'} autoComplete="off" disabled={active}
        placeholder={f==='url'?'Server URL (rtmp:// / rtmps://)':'Stream key'} style={field}
        value={targets[p]?.[f]||''} onChange={e=>{const value=e.target.value;setTargets(t=>({...t,[p]:{...(t[p]||{url:'',key:''}),[f]:value}}));}}/>)}
    </div>)}
    <div role="status">الحالة: {STATES[status.state]}{since?` · ${new Date(seconds*1000).toISOString().slice(11,19)}`:''}</div>
    {error&&<div role="alert" style={{color:'#ff9e9e'}}>{error}</div>}
    {!active&&<button type="button" style={button} disabled={busy||!password||!selected.length} onClick={()=>void start()}>{busy?'جارٍ البدء…':'بدء البث المباشر'}</button>}
    <button type="button" style={{...button,background:'#d9534f'}} disabled={busy||!password} onClick={()=>void stop()}>إيقاف البث</button>
    <button type="button" style={{...button,background:'#35515b',color:'#fff'}} disabled={busy||!password} onClick={()=>void refresh()}>تحقق من الحالة</button>
    <small>صِل الميكروفونات قبل البدء، وأبقِ هذه الشاشة ظاهرة طوال البث. مفاتيح البث لا تُحفظ.</small>
  </section>;
}
const box:CSSProperties={display:'grid',gap:10,marginTop:18,padding:16,borderRadius:16,border:'1px solid #35515b',background:'#081824',color:'#e8f4f3',fontSize:13};
const col:CSSProperties={display:'grid',gap:6};
const field:CSSProperties={width:'100%',boxSizing:'border-box',padding:11,borderRadius:9,border:'1px solid #35515b',background:'#0d202b',color:'#edf8f5'};
const button:CSSProperties={padding:13,border:0,borderRadius:9,background:'#24a98a',color:'#06251f',fontWeight:700};
