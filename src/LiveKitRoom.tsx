import { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { shrinkImage, STAGE_TOPIC, LEVEL_TOPIC, type Stage } from './guestSync';

type TokenResponse = { serverUrl: string; token: string; error?: string; message?: string };
export type RemoteGuest = { identity: string; name: string };
type Props = {
  episode: string;
  stage: Stage;
  levels: number[];
  onRemoteAudio: (identity: string, id: string, track: MediaStreamTrack | null) => void;
  onGuests: (guests: RemoteGuest[]) => void;
  getHostTrack: () => Promise<MediaStreamTrack | null>;
};

const random = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), n => 'abcdefghijkmnpqrstuvwxyz23456789'[n % 32]).join('');
const ROOM_KEY = 'medcast-guest-room';
const micProblem = (e: unknown) => {
  const text = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return /NotAllowed|Permission|denied/i.test(text)
    ? 'الميكروفون ممنوع. افتح إعدادات الهاتف ← التطبيقات ← المتصفح (أو ميد كاست) ← الأذونات ← الميكروفون ← سماح، ثم اضغط «تشغيل ميكروفوني».'
    : 'تعذر تشغيل الميكروفون: ' + text;
};
const loadRoom = () => { try { return localStorage.getItem(ROOM_KEY) || 'medcast-' + random(); } catch { return 'medcast-' + random(); } };

export default function LiveKitRoomPanel({ episode, stage, levels, onRemoteAudio, onGuests, getHostTrack }: Props) {
  const [password,setPassword]=useState('');
  const [roomName,setRoomName]=useState(loadRoom);
  const [displayName,setDisplayName]=useState('مضيف MED CAST');
  const [status,setStatus]=useState('اكتب كلمة مرور الاستوديو ثم ابدأ الغرفة.');
  const [connected,setConnected]=useState(false);
  const [busy,setBusy]=useState(false);
  const [micOn,setMicOn]=useState(false);
  const [guests,setGuests]=useState<RemoteGuest[]>([]);
  const [link,setLink]=useState('');
  const [error,setError]=useState('');
  const roomRef=useRef<Room|null>(null);
  const audioRef=useRef<HTMLDivElement|null>(null);
  const micRef=useRef<MediaStreamTrack|null>(null);
  const live=useRef({stage,levels,onRemoteAudio,onGuests});
  live.current={stage,levels,onRemoteAudio,onGuests};

  useEffect(()=>{try{localStorage.setItem(ROOM_KEY,roomName)}catch{/* storage unavailable */}},[roomName]);
  useEffect(()=>()=>{const room=roomRef.current;roomRef.current=null;micRef.current?.stop();if(room)void room.disconnect();},[]);

  // Sends the studio stage (names, pictures, design) to guests.
  // A light update has no pictures; the guest keeps the ones already received.
  const sendStage=async(light=false)=>{
    const room=roomRef.current;if(!room||!room.remoteParticipants.size)return;
    const current=live.current.stage;
    const people=await Promise.all(current.people.map(async p=>({...p,image:light?'':await shrinkImage(p.image,480)})));
    const scene={...current.scene,backgroundImage:light?'':await shrinkImage(String(current.scene.backgroundImage||''),900)};
    try{await room.localParticipant.sendText(JSON.stringify({...current,people,scene,light}),{topic:STAGE_TOPIC});}
    catch(e){console.warn('stage not sent',e);setError('تعذر إرسال الاستديو للضيف: '+(e instanceof Error?e.message:'خطأ غير معروف'));}
  };
  const stageKey=JSON.stringify(stage);
  useEffect(()=>{if(!connected)return;const timer=window.setTimeout(()=>void sendStage(),500);return()=>window.clearTimeout(timer);},[stageKey,connected]);
  // A guest who has only just arrived can miss a message, so the stage is repeated.
  useEffect(()=>{if(!connected)return;const timer=window.setInterval(()=>void sendStage(true),3000);return()=>window.clearInterval(timer);},[connected]);
  useEffect(()=>{
    if(!connected)return;
    const timer=window.setInterval(()=>{
      const room=roomRef.current;if(!room||!room.remoteParticipants.size)return;
      void room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(live.current.levels)),{reliable:false,topic:LEVEL_TOPIC}).catch(()=>{});
    },120);
    return()=>window.clearInterval(timer);
  },[connected]);

  const refreshGuests=(room:Room)=>{
    const list=[...room.remoteParticipants.values()].map(p=>({identity:p.identity,name:p.name||'ضيف'}));
    setGuests(list);live.current.onGuests(list);
  };
  const post=async(body:object)=>{
    const response=await fetch('/api/livekit/token',{method:'POST',headers:{'content-type':'application/json','x-medcast-studio-password':password},body:JSON.stringify(body)});
    const data=await response.json().catch(()=>({})) as Record<string,string>;
    return {response,data};
  };
  const release=()=>{micRef.current?.stop();micRef.current=null;audioRef.current?.replaceChildren();setConnected(false);setMicOn(false);setLink('');setGuests([]);live.current.onGuests([]);};

  const publishMic=async(room:Room)=>{
    // Reuse the studio microphone when it is connected, so the phone opens it only once.
    const track=await getHostTrack().catch(()=>null);
    if(track){micRef.current=track;await room.localParticipant.publishTrack(track,{source:Track.Source.Microphone});}
    else await room.localParticipant.setMicrophoneEnabled(true,{echoCancellation:true,noiseSuppression:true});
    setMicOn(true);
  };

  const connect=async()=>{
    if(busy||connected)return;
    setBusy(true);setError('');
    try{
      const safeRoom=roomName.trim(),safeName=displayName.trim();
      if(!/^[a-zA-Z0-9_-]{3,64}$/.test(safeRoom))throw new Error('اسم الغرفة يجب أن يكون 3–64 حرفاً إنجليزياً أو رقماً أو _ أو -');
      if(!safeName)throw new Error('اكتب اسم المشارك.');
      setStatus('جارٍ الاتصال بالغرفة…');
      let {response,data}=await post({room:safeRoom,identity:'host_'+random(),name:safeName});
      // The optional guest password can still join, as before, without host powers.
      if(response.status===403)({response,data}=await post({room:safeRoom,identity:'guest_'+random(),name:safeName}));
      if(!response.ok)throw new Error(response.status===401?'كلمة المرور غير صحيحة.':data.message||data.error||'تعذر إصدار رمز الاتصال.');
      const {serverUrl,token}=data as unknown as TokenResponse;
      const room=new Room({adaptiveStream:true,dynacast:true});
      roomRef.current=room;
      room.on(RoomEvent.ParticipantConnected,p=>{refreshGuests(room);[800,4000,10000].forEach(delay=>window.setTimeout(()=>void sendStage(),delay));});
      room.on(RoomEvent.ParticipantDisconnected,()=>refreshGuests(room));
      room.on(RoomEvent.TrackSubscribed,(track,publication,participant)=>{
        if(track.kind!==Track.Kind.Audio||!audioRef.current)return;
        const element=track.attach();element.autoplay=true;audioRef.current.appendChild(element);
        // The guest needs a studio slot before their audio is wired to it.
        refreshGuests(room);
        live.current.onRemoteAudio(participant.identity,publication.trackSid,track.mediaStreamTrack);
      });
      room.on(RoomEvent.TrackUnsubscribed,(track,publication,participant)=>{live.current.onRemoteAudio(participant.identity,publication.trackSid,null);track.detach().forEach(el=>el.remove());});
      room.on(RoomEvent.Disconnected,()=>{if(roomRef.current!==room)return;roomRef.current=null;release();setStatus('انقطع الاتصال بالغرفة. ابدأها من جديد، ويبقى رابط الضيف صالحاً.');});
      await room.connect(serverUrl,token);
      await room.startAudio().catch(()=>{});
      setConnected(true);refreshGuests(room);
      const invite=await post({invite:true,room:safeRoom});
      if(invite.response.ok&&invite.data.invite)setLink(`${location.origin}${location.pathname}#join=${invite.data.invite}`);
      try{await publishMic(room);setStatus('الغرفة جاهزة وميكروفونك مفتوح.');}
      catch(e){setStatus('الغرفة جاهزة، لكن ميكروفونك لم يعمل.');setError(micProblem(e));}
      if(!invite.response.ok||!invite.data.invite)setError('لم يُنشأ رابط الدعوة. ارفع ملف api/livekit/token.js الجديد، واستعمل كلمة مرور الاستوديو لا كلمة الضيف.');
    }catch(e){setError(e instanceof Error?e.message:'حدث خطأ غير متوقع');setStatus('تعذر الاتصال');const room=roomRef.current;roomRef.current=null;if(room)await room.disconnect();release();}
    finally{setBusy(false);}
  };

  const toggleMic=async()=>{
    const room=roomRef.current;if(!room)return;
    setBusy(true);setError('');
    try{
      if(micRef.current){micRef.current.enabled=!micOn;setMicOn(!micOn);}
      else if(!micOn)await publishMic(room);
      else{await room.localParticipant.setMicrophoneEnabled(false);setMicOn(false);}
    }catch(e){setError(micProblem(e));}
    finally{setBusy(false);}
  };
  const disconnect=async()=>{const room=roomRef.current;roomRef.current=null;release();setStatus('تم إنهاء الغرفة.');if(room)await room.disconnect();};
  const copy=async()=>{try{await navigator.clipboard.writeText(link);setStatus('نُسخ الرابط. أرسله للضيف.')}catch{setStatus('اضغط مطولاً على الرابط لنسخه.')}};
  const share=()=>{const text=`دعوة لتسجيل حلقة «${episode}» في ميد كاست.\nافتح الرابط في متصفح Chrome، والبس سماعة:\n${link}`;
    if(typeof navigator.share==='function')void navigator.share({text}).catch(()=>{});
    else window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener')};

  return <section className="guestroom">
    <div className="guestroom-head">
      <div><b>غرفة التسجيل أونلاين</b><p>أرسل رابطاً لضيفك، يدخل منه ويرى الاستديو فقط.</p></div>
      <span className={connected?'guestroom-state on':'guestroom-state'}>{connected?'● متصل':'○ غير متصل'}</span>
    </div>
    {!connected?<>
      <label>كلمة مرور الاستوديو<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <label>اسمك داخل الغرفة<input value={displayName} maxLength={40} onChange={e=>setDisplayName(e.target.value)}/></label>
      <details><summary>خيارات الغرفة</summary>
        <label>اسم الغرفة<input dir="ltr" value={roomName} onChange={e=>setRoomName(e.target.value)}/></label>
        <button className="secondary" type="button" onClick={()=>setRoomName('medcast-'+random())}>غرفة جديدة برابط جديد</button>
      </details>
      <button className="record" disabled={busy||!password.trim()} onClick={()=>void connect()}>{busy?'جارٍ الاتصال…':'ابدأ الغرفة'}</button>
    </>:<>
      {link&&<div className="guestlink">
        <b>رابط الضيف (صالح ٦ ساعات)</b>
        <input readOnly dir="ltr" value={link} onFocus={e=>e.target.select()}/>
        <div className="guestroom-actions"><button className="record" onClick={share}>إرسال الرابط</button><button className="secondary" onClick={()=>void copy()}>نسخ</button></div>
      </div>}
      <div className="guestlist">{guests.length?guests.map(g=><span key={g.identity}>● {g.name}</span>):<em>لم يدخل أحد بعد.</em>}</div>
      <div className="guestroom-actions"><button className="secondary" disabled={busy} onClick={()=>void toggleMic()}>{micOn?'كتم ميكروفوني':'تشغيل ميكروفوني'}</button><button className="stop" onClick={()=>void disconnect()}>إنهاء الغرفة</button></div>
    </>}
    <p role="status">{status}</p>
    {error&&<p role="alert">{error}</p>}
    <div ref={audioRef} hidden/>
    <small>البسوا سماعات لمنع الصدى. التسجيل يتم على هاتفك من قسم «مشهد الحلقة» أو «الميكروفونات». الغرفة لا تعني بثاً على TikTok.</small>
  </section>;
}
