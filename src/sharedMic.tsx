// One microphone input shared by the host and one guest sitting together (for example two wireless
// transmitters on a single receiver). The sound is recorded as it is; this only decides whose circle lights up.
import {useEffect,useRef,useState} from 'react';
import {voiceFeatures,learnVoices,voiceQuality,Follower} from './voiceId';

export type SharedMode='off'|'auto'|'host'|'guest';
const SECONDS=10;

export function useSharedMic(show:(level:number,who:0|1)=>void){
  const [mode,setModeState]=useState<SharedMode>('off'),[learning,setLearning]=useState<0|1|null>(null),[left,setLeft]=useState(0);
  const [done,setDone]=useState<[boolean,boolean]>([false,false]),[quality,setQuality]=useState<number|null>(null),[speaking,setSpeaking]=useState<0|1|null>(null),[message,setMessage]=useState('');
  const modeRef=useRef<SharedMode>('off'),analyser=useRef<AnalyserNode|null>(null),samples=useRef<[number[][],number[][]]>([[],[]]);
  const collecting=useRef<0|1|null>(null),follower=useRef<Follower|null>(null),last=useRef({features:0,show:0}),timer=useRef(0),shown=useRef(show);
  shown.current=show;
  const setMode=(next:SharedMode)=>{modeRef.current=next;setModeState(next);if(next==='off')setSpeaking(null)};
  // Called when the host's microphone is connected.
  const attach=(ctx:AudioContext,source:AudioNode)=>{const node=ctx.createAnalyser();node.fftSize=2048;source.connect(node);analyser.current=node};
  const connected=()=>!!analyser.current&&analyser.current.context.state!=='closed';
  // Called on every screen frame with the host microphone's level. Returns false when sharing is off.
  const tick=(level:number)=>{
    if(modeRef.current==='off'&&collecting.current===null)return false;
    const now=performance.now(),node=analyser.current;
    if(node&&now-last.current.features>=50&&(collecting.current!==null||modeRef.current==='auto')){
      last.current.features=now;
      const data=new Float32Array(node.fftSize);node.getFloatTimeDomainData(data);
      const features=voiceFeatures(data,node.context.sampleRate);
      if(collecting.current!==null){if(features)samples.current[collecting.current].push(features)}
      else follower.current?.add(features);
    }
    if(now-last.current.show>=90){
      last.current.show=now;
      const who:0|1=collecting.current??(modeRef.current==='guest'?1:modeRef.current==='auto'?follower.current?.who??0:0);
      shown.current(level,who);setSpeaking(level>8?who:null);
    }
    return true;
  };
  const learn=(who:0|1)=>{
    if(!connected()){setMessage('وصّل ميكروفون قناة المضيف أولاً.');return}
    samples.current[who]=[];collecting.current=who;follower.current=null;setLearning(who);setLeft(SECONDS);setQuality(null);
    setDone(old=>who===0?[false,old[1]]:[old[0],false]);
    setMessage(who===0?'المضيف وحده يتكلم الآن بصوته العادي…':'الضيف وحده يتكلم الآن بصوته العادي…');
    window.clearInterval(timer.current);let seconds=SECONDS;
    timer.current=window.setInterval(()=>{
      setLeft(--seconds);if(seconds>0)return;
      window.clearInterval(timer.current);collecting.current=null;setLearning(null);
      const [first,second]=samples.current,mine=samples.current[who];
      if(mine.length<50){mine.length=0;setMessage('لم أسمع كلاماً كافياً. قرّب المايك وتكلم دون توقف ثم أعد.');return}
      setDone([first.length>=50,second.length>=50]);
      if(first.length>=50&&second.length>=50){
        follower.current=new Follower(learnVoices(first,second));
        setQuality(voiceQuality(first,second));setMode('auto');
        setMessage('جاهز. تكلما بالتناوب وتأكدا أن الاسم الصحيح يظهر.');
      }else setMessage(who===0?'تم حفظ صوت المضيف. الآن دور الضيف.':'تم حفظ صوت الضيف. الآن دور المضيف.');
    },1000);
  };
  useEffect(()=>()=>window.clearInterval(timer.current),[]);
  return{mode,setMode,learning,left,done,quality,speaking,message,setMessage,attach,tick,learn};
}
export type SharedMic=ReturnType<typeof useSharedMic>;

export function SharedMicButtons({shared,names}:{shared:SharedMic;names:[string,string]}){
  if(shared.mode==='off')return null;
  const ready=shared.done[0]&&shared.done[1];
  return <div className="whotalks" role="group" aria-label="من يتكلم">
    <button type="button" className={shared.mode==='auto'?'on':''} disabled={!ready} onClick={()=>shared.setMode('auto')}>تلقائي</button>
    {([['host',0],['guest',1]] as const).map(([mode,who])=><button type="button" key={mode} className={(shared.mode===mode?'on ':'')+(shared.speaking===who?'live':'')} onClick={()=>shared.setMode(mode)}>{names[who]}{shared.speaking===who?' 🎙':''}</button>)}
  </div>;
}

export function SharedMicCard({shared,names,onToggle}:{shared:SharedMic;names:[string,string];onToggle:(on:boolean)=>void}){
  const on=shared.mode!=='off';
  return <div className="sharedmic">
    <label className="sharedswitch"><input type="checkbox" checked={on} onChange={e=>onToggle(e.target.checked)}/><span><b>مايك واحد لشخصين</b><small>مايكان على مستقبِل واحد: المضيف والضيف في نفس المكان</small></span></label>
    {on&&<>
      <p>١. وصّل ميكروفون <b>قناة المضيف فقط</b>. ٢. يسجل كل واحد صوته {SECONDS} ثوانٍ وهو يتكلم وحده.</p>
      <div className="whotalks">{([0,1] as const).map(who=><button type="button" key={who} disabled={shared.learning!==null} onClick={()=>shared.learn(who)}>{shared.learning===who?`${names[who]}… ${shared.left}`:`${shared.done[who]?'✅ ':''}صوت ${names[who]}`}</button>)}</div>
      {shared.message&&<p role="status">{shared.message}</p>}
      {shared.quality!==null&&<p className={shared.quality>=85?'good':'weak'}>{shared.quality>=85?`تمييز الصوتين جيد (${shared.quality}%)`:`تمييز الصوتين ضعيف (${shared.quality}%). أعد التسجيل في مكان هادئ، أو استعمل الأزرار.`}</p>}
      <b className="whotitle">من تضيء دائرته:</b>
      <SharedMicButtons shared={shared} names={names}/>
    </>}
  </div>;
}
