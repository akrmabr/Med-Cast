import { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { shrinkImage, STAGE_TOPIC, LEVEL_TOPIC, type Stage } from './guestSync';
import { HOST_TOPIC, UP_TOPIC, decode, encode, safePhoto, thumbnail, type RoomConfig } from './audience';
import { addFloater, setSpeakers, clearFaces } from './floaters';

type TokenResponse = { serverUrl: string; token: string; error?: string; message?: string };
export type RemoteGuest = { identity: string; name: string };
type Props = {
  episode: string;
  stage: Stage;
  levels: number[];
  onRemoteAudio: (identity: string, id: string, track: MediaStreamTrack | null) => void;
  onGuests: (guests: RemoteGuest[]) => void;
  getHostTrack: () => Promise<MediaStreamTrack | null>;
  onGuestPhoto: (identity: string, image: string) => void;
};
type Person = { identity: string; name: string; photo: string; pending: string; hand: boolean; speaking: boolean };
type Options = { audience: boolean; react: boolean; hand: boolean; photos: boolean; approve: boolean; guestPhoto: boolean };
// Everything extra is off until the host switches it on.
const OFF: Options = { audience: false, react: true, hand: true, photos: true, approve: true, guestPhoto: false };
const OPTIONS_KEY = 'medcast-room-options';
const loadOptions = (): Options => { try { return { ...OFF, ...JSON.parse(localStorage.getItem(OPTIONS_KEY) || '{}') }; } catch { return OFF; } };
const LABELS: [keyof Options, string][] = [['react', 'زر التفاعل للجمهور'], ['hand', 'رفع اليد والمشاركة بالصوت'], ['photos', 'صور الجمهور'], ['approve', 'لا تظهر صورة إلا بعد موافقتي']];

const random = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), n => 'abcdefghijkmnpqrstuvwxyz23456789'[n % 32]).join('');
const ROOM_KEY = 'medcast-guest-room';
const micProblem = (e: unknown) => {
  const text = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return /NotAllowed|Permission|denied/i.test(text)
    ? 'الميكروفون ممنوع. إن كنت تستعمل تطبيق APK فثبّت نسخته الجديدة، ثم اسمح بالميكروفون عند السؤال واضغط «تشغيل ميكروفوني».'
    : 'تعذر تشغيل الميكروفون: ' + text;
};
const loadRoom = () => { try { return localStorage.getItem(ROOM_KEY) || 'medcast-' + random(); } catch { return 'medcast-' + random(); } };

export default function LiveKitRoomPanel({ episode, stage, levels, onRemoteAudio, onGuests, getHostTrack, onGuestPhoto }: Props) {
  const [password,setPassword]=useState('');
  const [roomName,setRoomName]=useState(loadRoom);
  const [displayName,setDisplayName]=useState('مضيف MED CAST');
  const [status,setStatus]=useState('اكتب كلمة مرور الاستوديو ثم ابدأ الغرفة.');
  const [connected,setConnected]=useState(false);
  const [blocked,setBlocked]=useState(false);
  const [busy,setBusy]=useState(false);
  const [micOn,setMicOn]=useState(false);
  const [guests,setGuests]=useState<RemoteGuest[]>([]);
  const [link,setLink]=useState('');
  const [error,setError]=useState('');
  const [watchLink,setWatchLink]=useState('');
  const [options,setOptions]=useState(loadOptions);
  const [listeners,setListeners]=useState<Person[]>([]);
  const people=useRef(new Map<string,Person>()),removed=useRef(new Set<string>()),lastReaction=useRef(new Map<string,number>());
  const passwordRef=useRef(password);passwordRef.current=password;
  const optionsRef=useRef(options);optionsRef.current=options;
  const roomRef=useRef<Room|null>(null);
  const audioRef=useRef<HTMLDivElement|null>(null);
  const micRef=useRef<MediaStreamTrack|null>(null);
  const live=useRef({stage,levels,onRemoteAudio,onGuests,onGuestPhoto});
  live.current={stage,levels,onRemoteAudio,onGuests,onGuestPhoto};

  useEffect(()=>{try{localStorage.setItem(ROOM_KEY,roomName)}catch{/* storage unavailable */}},[roomName]);
  useEffect(()=>()=>{const room=roomRef.current;roomRef.current=null;micRef.current?.stop();if(room)void room.disconnect();},[]);

  // Sends the studio stage (names, pictures, design) to guests.
  // A light update has no pictures; the guest keeps the ones already received.
  const sendStage=async(light=false,to?:string)=>{
    const room=roomRef.current;if(!room||!room.remoteParticipants.size)return;
    const current=live.current.stage;
    const people=await Promise.all(current.people.map(async p=>({...p,image:light?'':await shrinkImage(p.image,480)})));
    const scene={...current.scene,backgroundImage:light?'':await shrinkImage(String(current.scene.backgroundImage||''),900)};
    try{await room.localParticipant.sendText(JSON.stringify({...current,people,scene,light}),{topic:STAGE_TOPIC,...(to?{destinationIdentities:[to]}:{})});}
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

  const showListeners=()=>setListeners([...people.current.values()].map(p=>({...p})));
  const send=(data:object,to?:string[])=>{const room=roomRef.current;if(room?.remoteParticipants.size)void room.localParticipant.publishData(encode(data),{reliable:true,topic:HOST_TOPIC,...(to?{destinationIdentities:to}:{})}).catch(()=>{});};
  const sendConfig=()=>{
    const o=optionsRef.current,speakers=[...people.current.values()].filter(p=>p.speaking).slice(0,2).map(p=>({name:p.name,photo:p.photo}));
    setSpeakers(speakers);
    send({t:'config',react:o.audience&&o.react,hand:o.audience&&o.hand,photos:o.audience&&o.photos,guestPhoto:o.guestPhoto,speakers} satisfies RoomConfig);
  };
  const moderate=async(identity:string,action:'allow'|'mute'|'remove')=>{
    setError('');
    const response=await fetch('/api/livekit/token',{method:'POST',headers:{'content-type':'application/json','x-medcast-studio-password':passwordRef.current},body:JSON.stringify({moderate:action,identity,room:roomRef.current?.name||roomName.trim()})}).catch(()=>null);
    if(!response?.ok){setError('تعذر تنفيذ الأمر. تأكد من رفع ملف token.js الجديد.');return false;}
    const person=people.current.get(identity);
    if(person){person.hand=false;person.speaking=action==='allow';showListeners();sendConfig();}
    return true;
  };
  const remove=async(identity:string)=>{if(await moderate(identity,'remove'))removed.current.add(identity);};
  const refreshGuests=(room:Room)=>{
    const all=[...room.remoteParticipants.values()];
    // Someone removed earlier who opens the link again is removed again.
    all.filter(p=>removed.current.has(p.identity)).forEach(p=>void moderate(p.identity,'remove'));
    const list=all.filter(p=>!p.identity.startsWith('aud_')).map(p=>({identity:p.identity,name:p.name||'ضيف'}));
    setGuests(list);live.current.onGuests(list);
    const present=all.filter(p=>p.identity.startsWith('aud_'));
    for(const id of [...people.current.keys()])if(!present.some(p=>p.identity===id))people.current.delete(id);
    for(const p of present){
      if(!optionsRef.current.audience){if(!removed.current.has(p.identity))void moderate(p.identity,'remove');removed.current.add(p.identity);continue;}
      if(!people.current.has(p.identity))people.current.set(p.identity,{identity:p.identity,name:p.name||'مستمع',photo:'',pending:'',hand:false,speaking:false});
    }
    showListeners();setSpeakers([...people.current.values()].filter(p=>p.speaking).slice(0,2));
  };
  // Messages from the room are only requests: each is checked against what the host switched on.
  const receive=(payload:Uint8Array,from?:{identity:string;name?:string},topic?:string)=>{
    if(topic!==UP_TOPIC||!from)return;const message=decode(payload);if(!message)return;
    const o=optionsRef.current,person=people.current.get(from.identity);
    if(message.t==='profile'){
      const photo=safePhoto(message.photo);if(!photo)return;
      if(person&&o.audience&&o.photos){if(o.approve)person.pending=photo;else person.photo=photo;showListeners();}
      else if(from.identity.startsWith('guest_')&&o.guestPhoto)live.current.onGuestPhoto(from.identity,photo);
    }else if(message.t==='react'&&person&&o.audience&&o.react){
      const now=Date.now();if(now-(lastReaction.current.get(from.identity)||0)<2500)return;lastReaction.current.set(from.identity,now);
      const face={name:person.name,photo:person.photo};addFloater(face);send({t:'float',...face});
    }else if(message.t==='hand'&&person&&o.audience&&o.hand){person.hand=message.up===true;showListeners();}
  };
  useEffect(()=>{
    try{localStorage.setItem(OPTIONS_KEY,JSON.stringify(options))}catch{/* storage unavailable */}
    const room=roomRef.current;if(!room||!connected)return;
    if(!options.audience)for(const p of people.current.values())void remove(p.identity);
    else if(!options.hand)for(const p of people.current.values()){p.hand=false;if(p.speaking)void moderate(p.identity,'mute');}
    sendConfig();showListeners();
  },[options]);
  useEffect(()=>{if(!connected)return;const timer=window.setInterval(sendConfig,3000);return()=>window.clearInterval(timer);},[connected]);
  const post=async(body:object)=>{
    const response=await fetch('/api/livekit/token',{method:'POST',headers:{'content-type':'application/json','x-medcast-studio-password':password},body:JSON.stringify(body)});
    const data=await response.json().catch(()=>({})) as Record<string,string>;
    return {response,data};
  };
  const release=()=>{people.current.clear();clearFaces();setListeners([]);setWatchLink('');micRef.current?.stop();micRef.current=null;audioRef.current?.replaceChildren();setConnected(false);setMicOn(false);setLink('');setGuests([]);live.current.onGuests([]);};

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
      room.on(RoomEvent.ParticipantConnected,p=>{refreshGuests(room);[800,4000,10000].forEach(delay=>window.setTimeout(()=>{void sendStage(false,p.identity);sendConfig();},delay));});
      room.on(RoomEvent.ParticipantDisconnected,()=>{refreshGuests(room);sendConfig();});
      room.on(RoomEvent.DataReceived,(payload,participant,_kind,topic)=>receive(payload,participant,topic));
      room.on(RoomEvent.TrackSubscribed,(track,publication,participant)=>{
        if(track.kind!==Track.Kind.Audio||!audioRef.current)return;
        const element=track.attach();element.autoplay=true;audioRef.current.appendChild(element);
        // The guest needs a studio slot before their audio is wired to it.
        refreshGuests(room);
        live.current.onRemoteAudio(participant.identity,publication.trackSid,track.mediaStreamTrack);
      });
      room.on(RoomEvent.TrackUnsubscribed,(track,publication,participant)=>{live.current.onRemoteAudio(participant.identity,publication.trackSid,null);track.detach().forEach(el=>el.remove());});
      // Without this the browser may keep the guest silent on the host's phone.
      room.on(RoomEvent.AudioPlaybackStatusChanged,()=>setBlocked(!room.canPlaybackAudio));
      room.on(RoomEvent.Disconnected,()=>{if(roomRef.current!==room)return;roomRef.current=null;release();setStatus('انقطع الاتصال بالغرفة. ابدأها من جديد، ويبقى رابط الضيف صالحاً.');});
      await room.connect(serverUrl,token);
      await room.startAudio().catch(()=>{});setBlocked(!room.canPlaybackAudio);
      setConnected(true);refreshGuests(room);
      const invite=await post({invite:true,room:safeRoom});
      if(invite.response.ok&&invite.data.invite)setLink(`${location.origin}${location.pathname}#join=${invite.data.invite}`);
      if(invite.response.ok&&invite.data.watch)setWatchLink(`${location.origin}${location.pathname}#watch=${invite.data.watch}`);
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

  const copyWatch=async()=>{try{await navigator.clipboard.writeText(watchLink);setStatus('نُسخ رابط الجمهور.')}catch{setStatus('اضغط مطولاً على الرابط لنسخه.')}};
  const shareWatch=()=>{const text=`استمع معنا إلى تسجيل «${episode}» في ميد كاست:\n${watchLink}`;
    if(typeof navigator.share==='function')void navigator.share({text}).catch(()=>{});
    else window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener')};
  const pick=async(file:File|undefined,identity:string)=>{if(!file)return;const photo=await thumbnail(file,[480,360,240]).catch(()=>'');if(photo)onGuestPhoto(identity,photo);else setError('تعذر قراءة الصورة.');};
  const toggle=(key:keyof Options)=>setOptions(o=>({...o,[key]:!o[key]}));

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
      <div className="guestlist">{guests.length?guests.map(g=><div className="roomperson" key={g.identity}><span>● {g.name}</span>
        <label className="filebutton">صورته<input type="file" accept="image/*" onChange={e=>{void pick(e.target.files?.[0],g.identity);e.target.value=''}}/></label>
        <button className="stop" onClick={()=>void remove(g.identity)}>إزالة</button></div>):<em>لم يدخل أحد بعد.</em>}</div>
      <div className="guestroom-actions"><button className="secondary" disabled={busy} onClick={()=>void toggleMic()}>{micOn?'كتم ميكروفوني':'تشغيل ميكروفوني'}</button><button className="stop" onClick={()=>void disconnect()}>إنهاء الغرفة</button></div>
    </>}
    <details className="audiencebox"><summary>خيارات إضافية: الجمهور والصور</summary>
      <label className="optrow"><input type="checkbox" checked={options.guestPhoto} onChange={()=>toggle('guestPhoto')}/> اسمح للضيف بتغيير صورته</label>
      <label className="optrow"><input type="checkbox" checked={options.audience} onChange={()=>toggle('audience')}/> تشغيل رابط الجمهور</label>
      {options.audience&&LABELS.map(([key,label])=><label className="optrow sub" key={key}><input type="checkbox" checked={options[key]} onChange={()=>toggle(key)}/> {label}</label>)}
      {options.audience&&connected&&<>
        {watchLink?<div className="guestlink"><b>رابط الجمهور (استماع)</b><input readOnly dir="ltr" value={watchLink} onFocus={e=>e.target.select()}/>
          <div className="guestroom-actions"><button className="record" onClick={shareWatch}>إرسال للجمهور</button><button className="secondary" onClick={()=>void copyWatch()}>نسخ</button></div></div>
          :<p>لرابط الجمهور ارفع ملف token.js الجديد ثم ابدأ الغرفة من جديد.</p>}
        <b>الجمهور الآن: {listeners.length}</b>
        <div className="guestlist">{[...listeners].sort((a,b)=>Number(b.hand)-Number(a.hand)||Number(b.speaking)-Number(a.speaking)||Number(!!b.pending)-Number(!!a.pending)).map(p=><div className="roomperson" key={p.identity}>
          {(p.pending||p.photo)&&<img src={p.pending||p.photo} alt=""/>}<span>{p.hand?'✋ ':p.speaking?'🎙 ':''}{p.name}</span>
          {p.pending&&<><button className="secondary" onClick={()=>{const x=people.current.get(p.identity);if(x){x.photo=x.pending;x.pending='';showListeners();sendConfig();}}}>قبول الصورة</button><button className="secondary" onClick={()=>{const x=people.current.get(p.identity);if(x){x.pending='';showListeners();}}}>رفضها</button></>}
          {p.hand&&<button className="record" onClick={()=>void moderate(p.identity,'allow')}>اسمح له بالكلام</button>}
          {p.speaking&&<button className="secondary" onClick={()=>void moderate(p.identity,'mute')}>أوقف كلامه</button>}
          <button className="stop" onClick={()=>void remove(p.identity)}>إزالة</button></div>)}</div>
      </>}
    </details>
    {blocked&&connected&&<button className="record" onClick={()=>void roomRef.current?.startAudio().then(()=>setBlocked(false)).catch(()=>{})}>🔊 اضغط لسماع الضيف</button>}
    <p role="status">{status}</p>
    {error&&<p role="alert">{error}</p>}
    <div ref={audioRef} hidden/>
    <small>البسوا سماعات لمنع الصدى. التسجيل يتم على هاتفك من قسم «مشهد الحلقة» أو «الميكروفونات». الغرفة لا تعني بثاً على TikTok.</small>
  </section>;
}
