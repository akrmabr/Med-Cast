import { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';

type TokenResponse = { serverUrl: string; token: string; room: string; identity: string; expiresAt: number };
type Props = { episode: string; onRemoteAudio: (id: string, track: MediaStreamTrack | null) => void };

export default function LiveKitRoomPanel({ episode, onRemoteAudio }: Props) {
  const [password,setPassword]=useState('');
  const [roomName,setRoomName]=useState('medcast-live-room');
  const [displayName,setDisplayName]=useState('مضيف MED CAST');
  const [status,setStatus]=useState('أدخل كلمة مرور الاستوديو للاتصال بغرفة البث.');
  const [connected,setConnected]=useState(false);
  const [busy,setBusy]=useState(false);
  const [micOn,setMicOn]=useState(false);
  const [participants,setParticipants]=useState(0);
  const [error,setError]=useState('');
  const roomRef=useRef<Room|null>(null);
  const audioRef=useRef<HTMLDivElement|null>(null);

  useEffect(()=>()=>{const room=roomRef.current;roomRef.current=null;if(room)void room.disconnect();},[]);

  const connect=async()=>{
    if(busy||connected)return;
    setBusy(true);setError('');
    try{
      const safeRoom=roomName.trim();
      const safeName=displayName.trim();
      if(!/^[a-zA-Z0-9_-]{3,64}$/.test(safeRoom))throw new Error('اسم الغرفة يجب أن يكون 3–64 حرفاً إنجليزياً أو رقماً أو _ أو -');
      if(!safeName)throw new Error('اكتب اسم المشارك.');
      const identity='guest_'+Math.random().toString(36).slice(2,10);
      setStatus('جارٍ فحص مفاتيح LiveKit واتصال الخادم…');
      const diagnosticResponse=await fetch('/api/livekit/token',{method:'POST',headers:{'content-type':'application/json','x-medcast-studio-password':password},body:JSON.stringify({diagnostic:true})});
      const diagnosticData=await diagnosticResponse.json() as {diagnostic?:string;message?:string};
      if(!diagnosticResponse.ok||diagnosticData.diagnostic!=='passed')throw new Error(diagnosticData.message||'فشل فحص بيانات LiveKit.');
      setStatus('المفاتيح مقبولة من LiveKit. جارٍ إصدار رمز دخول الغرفة…');
      const response=await fetch('/api/livekit/token',{method:'POST',headers:{'content-type':'application/json','x-medcast-studio-password':password},body:JSON.stringify({room:safeRoom,identity,name:safeName})});
      const data=await response.json() as TokenResponse & {error?:string;message?:string};
      if(!response.ok)throw new Error(data.message||data.error||'تعذر إصدار رمز الاتصال. تحقق من كلمة مرور الاستوديو وإعدادات الخادم.');
      const room=new Room({adaptiveStream:true,dynacast:true});
      roomRef.current=room;
      room.on(RoomEvent.ParticipantConnected,()=>setParticipants(room.remoteParticipants.size));
      room.on(RoomEvent.ParticipantDisconnected,()=>setParticipants(room.remoteParticipants.size));
      room.on(RoomEvent.TrackSubscribed,(track,publication,participant)=>{
        if(track.kind===Track.Kind.Audio&&audioRef.current){
          const element=track.attach();
          element.autoplay=true;
          element.dataset.participant=participant.identity;
          audioRef.current.appendChild(element);
          onRemoteAudio(publication.trackSid,track.mediaStreamTrack);
        }
      });
      room.on(RoomEvent.TrackUnsubscribed,(track,publication)=>{onRemoteAudio(publication.trackSid,null);track.detach().forEach(el=>el.remove());});
      room.on(RoomEvent.Disconnected,()=>{setConnected(false);setMicOn(false);setParticipants(0);setStatus('انقطع الاتصال بالغرفة.');});
      await room.connect(data.serverUrl,data.token);
      setConnected(true);
      setParticipants(room.remoteParticipants.size);
      setStatus('تم الاتصال بالغرفة. فعّل الميكروفون عندما تكون مستعداً.');
    }catch(e){setError(e instanceof Error?e.message:'حدث خطأ غير متوقع');setStatus('تعذر الاتصال');if(roomRef.current){await roomRef.current.disconnect();roomRef.current=null;}}
    finally{setBusy(false);}
  };

  const toggleMic=async()=>{
    const room=roomRef.current;if(!room)return;
    setBusy(true);setError('');
    try{await room.localParticipant.setMicrophoneEnabled(!micOn);setMicOn(!micOn);setStatus(!micOn?'الميكروفون يعمل داخل الغرفة.':'تم إيقاف الميكروفون.');}
    catch(e){setError(e instanceof Error?e.message:'تعذر تشغيل الميكروفون.');}
    finally{setBusy(false);}
  };

  const disconnect=async()=>{
    const room=roomRef.current;roomRef.current=null;
    if(room)await room.disconnect();
    setConnected(false);setMicOn(false);setParticipants(0);setStatus('تم إنهاء الاتصال بالغرفة.');
  };

  return <section style={{marginTop:18,padding:16,border:'1px solid rgba(110,210,190,.22)',borderRadius:16,background:'rgba(8,24,36,.72)',color:'#e8f4f3'}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
      <div><b style={{fontSize:16}}>اتصال الاستوديو المباشر · LiveKit</b><p style={{margin:'5px 0 0',fontSize:12,color:'#9db7bb'}}>غرفة WebRTC خاصة بالصوت والضيوف · {episode}</p></div>
      <span style={{fontSize:11,color:connected?'#55d6a4':'#b7c7ca'}}>{connected?'● متصل بالغرفة':'○ غير متصل'}</span>
    </div>
    {!connected?<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:10,marginTop:14}}>
      <label style={{display:'grid',gap:6,fontSize:12}}>كلمة مرور الاستوديو أو الضيف<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="كلمة المرور التي أعددتها في Vercel" style={fieldStyle}/></label>
      <label style={{display:'grid',gap:6,fontSize:12}}>اسم الغرفة<input value={roomName} onChange={e=>setRoomName(e.target.value)} style={fieldStyle}/></label>
      <label style={{display:'grid',gap:6,fontSize:12}}>اسمك داخل الغرفة<input value={displayName} onChange={e=>setDisplayName(e.target.value)} style={fieldStyle}/></label>
    </div>:<div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center',marginTop:14}}>
      <span style={pillStyle}>المشاركون الآخرون: {participants}</span>
      <span style={pillStyle}>الميكروفون: {micOn?'مفتوح':'مغلق'}</span>
    </div>}
    <div style={{display:'flex',gap:9,flexWrap:'wrap',marginTop:14}}>
      {!connected?<button disabled={busy||!password.trim()} onClick={()=>void connect()} style={actionStyle}>{busy?'جارٍ الاتصال…':'اتصال بغرفة الاستوديو'}</button>:<><button disabled={busy} onClick={()=>void toggleMic()} style={actionStyle}>{micOn?'إيقاف الميكروفون':'تشغيل الميكروفون'}</button><button disabled={busy} onClick={()=>void disconnect()} style={secondaryStyle}>مغادرة الغرفة</button></>}
    </div>
    <p role="status" style={{fontSize:12,color:'#a9c2c4',margin:'12px 0 0'}}>{status}</p>
    {error&&<p role="alert" style={{fontSize:12,color:'#ff9e9e',margin:'8px 0 0'}}>{error}</p>}
    <div ref={audioRef} style={{display:'none'}}/>
    <small style={{display:'block',marginTop:12,color:'#829da3',lineHeight:1.7}}>تُستخدم كلمة المرور لإصدار رمز مؤقت من الخادم ولا تُحفظ في المتصفح. اتصال الغرفة لا يعني بدء بث TikTok أو Facebook أو YouTube؛ يحتاج البث الخارجي إلى إعداد RTMP/Egress منفصل.</small>
  </section>;
}

const fieldStyle:React.CSSProperties={width:'100%',boxSizing:'border-box',padding:'11px 12px',borderRadius:9,border:'1px solid #35515b',background:'#0d202b',color:'#edf8f5',outline:'none'};
const actionStyle:React.CSSProperties={padding:'11px 16px',border:0,borderRadius:9,background:'#24a98a',color:'#06251f',fontWeight:700,cursor:'pointer'};
const secondaryStyle:React.CSSProperties={padding:'11px 16px',border:'1px solid #54717a',borderRadius:9,background:'transparent',color:'#eaf4f2',cursor:'pointer'};
const pillStyle:React.CSSProperties={padding:'7px 10px',borderRadius:20,background:'#163b3a',fontSize:12};
