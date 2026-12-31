import { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track, type RemoteParticipant } from 'livekit-client';
import { VisualPreview } from './App';
import { STAGE_TOPIC, LEVEL_TOPIC, type Stage } from './guestSync';

type Phase='lobby'|'joining'|'room';
const isHost=(p?:RemoteParticipant)=>!!p&&p.identity.startsWith('host_');

// Light updates carry no pictures, so keep the ones that already arrived.
const merge=(old:Stage|null,next:Stage):Stage=>!next.light||!old?next:{...next,
  scene:{...next.scene,backgroundImage:old.scene.backgroundImage},
  people:next.people.map(p=>({...p,image:old.people.find(o=>o.id===p.id&&o.name===p.name)?.image||''}))};
// The only screen a guest sees: the studio stage, their microphone and a leave button.
export default function GuestStudio({ invite }: { invite: string }) {
  const [phase,setPhase]=useState<Phase>('lobby');
  const [name,setName]=useState('');
  const [micOn,setMicOn]=useState(true);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [stage,setStage]=useState<Stage|null>(null);
  const [levels,setLevels]=useState<number[]>([]);
  const [hostHere,setHostHere]=useState(false);
  const [blocked,setBlocked]=useState(false);
  const [test,setTest]=useState<number|null>(null);
  const roomRef=useRef<Room|null>(null),audioRef=useRef<HTMLDivElement>(null),canvasRef=useRef<HTMLCanvasElement>(null),stopTest=useRef<()=>void>(()=>{});

  useEffect(()=>()=>{stopTest.current();void roomRef.current?.disconnect();},[]);

  const testMic=async()=>{
    stopTest.current();setError('');
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true}),audio=new AudioContext(),analyser=audio.createAnalyser();
      await audio.resume();audio.createMediaStreamSource(stream).connect(analyser);
      const data=new Uint8Array(analyser.fftSize);
      const timer=window.setInterval(()=>{analyser.getByteTimeDomainData(data);let peak=0;for(const v of data)peak=Math.max(peak,Math.abs(v-128));setTest(Math.min(100,peak*2))},100);
      const end=window.setTimeout(()=>stopTest.current(),8000);
      stopTest.current=()=>{window.clearInterval(timer);window.clearTimeout(end);stream.getTracks().forEach(t=>t.stop());void audio.close();setTest(null);stopTest.current=()=>{}};
    }catch{setError('تعذر فتح الميكروفون. اسمح للمتصفح باستخدامه ثم أعد المحاولة.')}
  };

  const leave=async(message='')=>{const room=roomRef.current;roomRef.current=null;audioRef.current?.replaceChildren();setStage(null);setLevels([]);setHostHere(false);setPhase('lobby');setNotice(message);if(room)await room.disconnect();};

  const join=async()=>{
    if(!name.trim()){setError('اكتب اسمك أولاً.');return}
    stopTest.current();setError('');setNotice('');setPhase('joining');
    try{
      const identity='guest_'+Math.random().toString(36).slice(2,10);
      const response=await fetch('/api/livekit/token',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({join:invite,identity,name:name.trim()})});
      const data=await response.json().catch(()=>({})) as {serverUrl?:string;token?:string;error?:string};
      if(!response.ok||!data.token||!data.serverUrl)throw new Error(data.error&&/[\u0600-\u06FF]/.test(data.error)?data.error:'تعذر الدخول. اطلب من المضيف رابطاً جديداً.');
      const room=new Room({adaptiveStream:true,dynacast:true});roomRef.current=room;
      const hostCheck=()=>setHostHere([...room.remoteParticipants.values()].some(isHost));
      // Only the host's messages may change what this screen shows.
      room.registerTextStreamHandler(STAGE_TOPIC,(reader,from)=>{if(!from.identity.startsWith('host_'))return;void reader.readAll().then(text=>{const next=JSON.parse(text) as Stage;setStage(old=>merge(old,next))}).catch(()=>{})});
      room.on(RoomEvent.DataReceived,(payload,from,_kind,topic)=>{if(topic!==LEVEL_TOPIC||!isHost(from))return;try{setLevels(JSON.parse(new TextDecoder().decode(payload)) as number[])}catch{/* ignore a damaged packet */}});
      room.on(RoomEvent.ParticipantConnected,hostCheck);room.on(RoomEvent.ParticipantDisconnected,hostCheck);
      room.on(RoomEvent.TrackSubscribed,track=>{if(track.kind!==Track.Kind.Audio||!audioRef.current)return;const element=track.attach();element.autoplay=true;audioRef.current.appendChild(element)});
      room.on(RoomEvent.TrackUnsubscribed,track=>{track.detach().forEach(el=>el.remove())});
      room.on(RoomEvent.AudioPlaybackStatusChanged,()=>setBlocked(!room.canPlaybackAudio));
      room.on(RoomEvent.Disconnected,()=>{if(roomRef.current===room)void leave('انتهى الاتصال. يمكنك الدخول مرة أخرى.')});
      await room.connect(data.serverUrl,data.token);
      await room.startAudio().catch(()=>{});setBlocked(!room.canPlaybackAudio);
      setPhase('room');hostCheck();
      try{await room.localParticipant.setMicrophoneEnabled(true,{echoCancellation:true,noiseSuppression:true,autoGainControl:true});setMicOn(true)}
      catch{setMicOn(false);setError('دخلت الغرفة لكن الميكروفون لم يعمل. اسمح للمتصفح باستخدامه ثم اضغط تشغيل.')}
    }catch(e){await leave();setError(e instanceof Error&&e.message?e.message:'تعذر الاتصال. تحقق من الإنترنت.')}
  };

  const toggleMic=async()=>{
    const room=roomRef.current;if(!room)return;
    try{await room.localParticipant.setMicrophoneEnabled(!micOn,{echoCancellation:true,noiseSuppression:true});setMicOn(!micOn);setError('')}
    catch{setError('تعذر تشغيل الميكروفون. تحقق من الإذن.')}
  };

  // The audio players live outside both screens: the host's voice can arrive before the studio appears.
  const speakers=<div key="speakers" ref={audioRef} hidden/>;
  if(phase!=='room')return <><main className="guestpage">
    <div className="guestcard">
      <div className="guestmark">MED CAST</div>
      <h1>أنت مدعو لتسجيل حلقة</h1>
      <p>البس سماعة، واجلس في مكان هادئ.</p>
      <label>اسمك كما سيظهر في الحلقة<input value={name} maxLength={40} onChange={e=>setName(e.target.value)} placeholder="مثال: د. أحمد"/></label>
      <button className="secondary" onClick={()=>void testMic()}>جرّب الميكروفون</button>
      {test!==null&&<div className="guestmeter" role="meter" aria-label="مستوى صوتك" aria-valuenow={test}><i style={{width:`${test}%`}}/></div>}
      <button className="record" disabled={phase==='joining'} onClick={()=>void join()}>{phase==='joining'?'جارٍ الدخول…':'ادخل الاستديو'}</button>
      {notice&&<p role="status">{notice}</p>}
      {error&&<p role="alert">{error}</p>}
    </div>
  </main>{speakers}</>;

  const people=(stage?.people||[]).map((p,i)=>({...p,device:'',gain:72,solo:false,level:levels[i]||0,recording:false}));
  return <><main className="guestpage inroom">
    <div className="guesttop"><b>MED CAST</b>
      {stage?.recording?<span className="guestrec">● جارٍ التسجيل</span>:<span className="guestidle">{hostHere?'متصل بالمضيف':'بانتظار المضيف…'}</span>}</div>
    <div className="guestscreen">
      <canvas ref={canvasRef} width={720} height={1280}/>
      {stage?<VisualPreview people={people} title={stage.title} running={stage.recording} canvasRef={canvasRef} scene={stage.scene as never} platforms={stage.platforms}/>:<p>سيظهر الاستديو عندما يتصل المضيف.</p>}
    </div>
    {error&&<p role="alert">{error}</p>}
    <div className="guestbar">
      {blocked&&<button className="record" onClick={()=>void roomRef.current?.startAudio().then(()=>setBlocked(false))}>اضغط لسماع الصوت</button>}
      <button className={micOn?'secondary':'record'} onClick={()=>void toggleMic()}>{micOn?'كتم الميكروفون':'تشغيل الميكروفون'}</button>
      <button className="stop" onClick={()=>void leave('غادرت الاستديو.')}>مغادرة</button>
    </div>
  </main>{speakers}</>;
}
