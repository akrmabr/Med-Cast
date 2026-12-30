import {useEffect,useRef,useState} from 'react';
import {drawIntro,scheduleSound,timeline,PALETTE,THEMES,W,H,type IntroConfig,type Look,type Guest} from './introEngine';

const emptyGuest:Guest={name:'',specialty:'',line:'',photo:''};
const base={brand:'ميد كاست',brandLatin:'MED CAST',tagline:'بودكاست طبي بالعربي',footer:'للتثقيف الصحي ولا يغني عن استشارة الطبيب',speed:1,fxVolume:70,musicVolume:35};
const GUEST:IntroConfig={...base,look:THEMES[0].look,hook1:'سؤال يشغل بالك…',hook2:'والإجابة عند ضيفنا',point1:'',point2:'',point3:'',guestKicker:'ضيف الحلقة',guests:[{...emptyGuest}],topicKicker:'موضوع الحلقة',topic:'',dateLabel:'موعدنا',date:'',time:'',platform:'بث مباشر على TikTok LIVE',cta:'تابعنا وفعّل التنبيه',show:{hook:true,brand:true,points:false,guests:true,topic:true,date:true}};
export const PROMO:IntroConfig={...base,look:THEMES[0].look,hook1:'كم معلومة طبية صدقتها…',hook2:'وطلعت غلط؟',point1:'أسئلة نتردد نسألها',point2:'ضيوف من قلب المهنة',point3:'إجابات بلغة بسيطة',guestKicker:'ضيفنا',guests:[],topicKicker:'',topic:'',dateLabel:'الحلقة القادمة',date:'قريباً',time:'',platform:'على TikTok',cta:'تابعنا الآن',show:{hook:true,brand:true,points:true,guests:false,topic:false,date:true}};
const KEY='medcast-intro-v1',THEME_KEY='medcast-intro-themes-v1';
function load<T>(key:string,fallback:T):T{try{const raw=localStorage.getItem(key);return raw?JSON.parse(raw) as T:fallback}catch{return fallback}}

async function shrink(file:File){
  const url=URL.createObjectURL(file);
  try{const img=new Image();img.src=url;await img.decode();const k=Math.min(1,900/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.round(img.naturalWidth*k);canvas.height=Math.round(img.naturalHeight*k);const ctx=canvas.getContext('2d')!;ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/jpeg',.88)}
  finally{URL.revokeObjectURL(url)}
}

export default function IntroStudio(){
  const [config,setConfig]=useState<IntroConfig>(()=>({...GUEST,...load<Partial<IntroConfig>>(KEY,{})}));
  const [saved,setSaved]=useState<{name:string;look:Look}[]>(()=>load(THEME_KEY,[]));
  const [themeName,setThemeName]=useState('');
  const [state,setState]=useState<'idle'|'preview'|'recording'>('idle');
  const [message,setMessage]=useState('');
  const [voice,setVoice]=useState(false);
  const [music,setMusic]=useState<File|null>(null);
  const [video,setVideo]=useState<{url:string;name:string}|null>(null);
  const canvasRef=useRef<HTMLCanvasElement>(null),images=useRef(new Map<string,HTMLImageElement>()),live=useRef(config),clock=useRef<(()=>number)|null>(null),stopRef=useRef<((keep:boolean)=>void)|null>(null),busy=useRef(false);
  live.current=config;
  const patch=(value:Partial<IntroConfig>)=>setConfig(old=>({...old,...value}));
  const patchLook=(value:Partial<Look>)=>setConfig(old=>({...old,look:{...old.look,...value}}));
  const patchGuest=(index:number,value:Partial<Guest>)=>setConfig(old=>({...old,guests:old.guests.map((g,i)=>i===index?{...g,...value}:g)}));
  const {total}=timeline(config);

  useEffect(()=>{try{localStorage.setItem(KEY,JSON.stringify(config))}catch{setMessage('تعذر حفظ بيانات المقدمة: مساحة المتصفح ممتلئة.')}},[config]);
  useEffect(()=>{config.guests.forEach(g=>{if(g.photo&&!images.current.has(g.photo)){const img=new Image();img.src=g.photo;images.current.set(g.photo,img)}})},[config.guests]);
  useEffect(()=>{
    const ctx=canvasRef.current?.getContext('2d');if(!ctx)return;let raf=0;
    void document.fonts?.load('900 80px MedCairo','ميد كاست').catch(()=>{});
    const loop=()=>{
      const c=live.current,length=timeline(c).total||1,t=clock.current?Math.min(clock.current(),length-.001):((performance.now()/1000)%length);
      drawIntro(ctx,Math.max(0,t),c,images.current);raf=requestAnimationFrame(loop);
    };
    loop();return()=>cancelAnimationFrame(raf);
  },[]);
  useEffect(()=>()=>stopRef.current?.(false),[]);

  async function run(record:boolean){
    if(busy.current)return;
    const canvas=canvasRef.current;if(!canvas||!total){setMessage('أضف محتوى للمقدمة أولاً.');return}
    if(record&&(!window.MediaRecorder||!canvas.captureStream)){setMessage('هذا المتصفح لا يدعم تسجيل الفيديو.');return}
    busy.current=true;
    let audio:AudioContext|null=null,mic:MediaStream|null=null;
    try{
      audio=new AudioContext();await audio.resume();
      const bus=audio.createGain(),limit=audio.createDynamicsCompressor(),dest=audio.createMediaStreamDestination();
      bus.connect(limit);limit.connect(audio.destination);limit.connect(dest);
      let musicSource:AudioBufferSourceNode|null=null;
      if(music){const buffer=await audio.decodeAudioData(await music.arrayBuffer()),gain=audio.createGain();gain.gain.value=config.musicVolume/100*(record&&voice?.5:1);musicSource=audio.createBufferSource();musicSource.buffer=buffer;musicSource.loop=true;musicSource.connect(gain);gain.connect(bus)}
      // The microphone goes to the file only, never to the speaker, to avoid feedback.
      if(record&&voice){mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});audio.createMediaStreamSource(mic).connect(dest)}
      const begin=audio.currentTime+.25,context=audio;
      scheduleSound(audio,bus,config,begin);musicSource?.start(begin);
      clock.current=()=>context.currentTime-begin;
      let recorder:MediaRecorder|null=null,keep=true;const chunks:Blob[]=[];
      let finish=()=>{};
      const cleanup=()=>{window.clearTimeout(timer);clock.current=null;stopRef.current=null;mic?.getTracks().forEach(t=>t.stop());void context.close();busy.current=false;setState('idle')};
      if(record){
        const stream=new MediaStream([...canvas.captureStream(30).getVideoTracks(),...dest.stream.getAudioTracks()]);
        const mime=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
        recorder=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:6_000_000,audioBitsPerSecond:160_000});
        recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
        recorder.onstop=()=>{stream.getTracks().forEach(t=>t.stop());if(keep&&chunks.length){const type=recorder!.mimeType||'video/webm',blob=new Blob(chunks,{type});setVideo(old=>{if(old)URL.revokeObjectURL(old.url);return{url:URL.createObjectURL(blob),name:`MEDCAST-intro-${Date.now()}.${type.includes('mp4')?'mp4':'webm'}`}});setMessage(type.includes('mp4')?'المقدمة جاهزة. شاهدها ثم احفظها.':'المقدمة جاهزة بصيغة WebM. إن رفضها TikTok فحوّلها إلى MP4.')}cleanup()};
        recorder.start(1000);
        finish=()=>{if(recorder&&recorder.state!=='inactive')recorder.stop()};
      }else finish=()=>cleanup();
      stopRef.current=(save:boolean)=>{keep=save;finish()};
      const timer=window.setTimeout(()=>finish(),(total+.6)*1000);
      setState(record?'recording':'preview');setMessage(record?(voice?'تكلّم الآن: صوتك يُسجَّل مع المقدمة.':'جارٍ التسجيل. أبقِ الشاشة مفتوحة.'):'معاينة بالصوت');
    }catch{mic?.getTracks().forEach(t=>t.stop());void audio?.close();clock.current=null;busy.current=false;setState('idle');setMessage('تعذر تشغيل الصوت أو الميكروفون. تحقق من الإذن ومن ملف الموسيقى.')}
  }

  const field=(label:string,key:'brand'|'brandLatin'|'tagline'|'hook1'|'hook2'|'point1'|'point2'|'point3'|'guestKicker'|'topicKicker'|'topic'|'dateLabel'|'date'|'time'|'platform'|'cta'|'footer')=>
    <label>{label}<input type="text" maxLength={90} value={config[key]} onChange={e=>patch({[key]:e.target.value})}/></label>;
  const toggle=(label:string,key:keyof IntroConfig['show'])=><label className="introcheck"><input type="checkbox" checked={config.show[key]} onChange={e=>patch({show:{...config.show,[key]:e.target.checked}})}/> {label}</label>;
  const pick=<K extends keyof Look>(label:string,key:K,options:[string,string][])=>
    <label>{label}<select value={config.look[key]} onChange={e=>patchLook({[key]:e.target.value} as Partial<Look>)}>{options.map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>;
  const locked=state==='recording';

  return <section className="introstudio" id="intro-studio">
    <h3>استوديو المقدمة التشويقية</h3>
    <p>مقدمة قصيرة منفصلة عن تسجيل الحلقة، لإعلان الضيف أو البرنامج قبل الموعد. المدة الحالية {Math.round(total)} ثانية.</p>
    <div className="introgrid">
      <div className="introstage">
        <canvas ref={canvasRef} width={W} height={H}/>
        <div className="introactions">
          {state==='idle'?<><button className="export" onClick={()=>void run(false)}>معاينة بالصوت</button><button className="visualrecord" onClick={()=>void run(true)}>سجّل المقدمة</button></>:<button className="visualstop" onClick={()=>stopRef.current?.(false)}>إلغاء</button>}
        </div>
        {message&&<p role="status">{message}</p>}
        {video&&<div className="introresult"><video src={video.url} controls playsInline/><a className="export" href={video.url} download={video.name}>حفظ الفيديو</a></div>}
      </div>
      <fieldset className="introform" disabled={locked}>
        <div className="introactions"><button className="export" onClick={()=>setConfig(old=>({...GUEST,look:old.look}))}>قالب إعلان ضيف</button><button className="export" onClick={()=>setConfig(old=>({...PROMO,look:old.look}))}>قالب إعلان البرنامج</button></div>
        <details open><summary>الثيم والحركة</summary>
          <div className="introchips">{[...THEMES,...saved].map((t,i)=><button key={i+t.name} className={JSON.stringify(t.look)===JSON.stringify(config.look)?'on':''} onClick={()=>patch({look:{...t.look}})}>{t.name}</button>)}</div>
          {pick('الألوان','palette',Object.entries(PALETTE).map(([k,v])=>[k,v.label]))}
          {pick('حركة النصوص','motion',[['punch','ضربة قوية'],['rise','صعود ناعم'],['cinema','سينمائي'],['glitch','تشويش رقمي']])}
          {pick('الخلفية','background',[['ecg','تخطيط القلب'],['particles','جزيئات'],['rays','أشعة'],['rings','موجات دائرية']])}
          {pick('الانتقال','transition',[['flash','ومضة'],['wipe','مسح'],['zoom','حلقة متمددة'],['fade','تلاشي']])}
          {pick('المؤثرات الصوتية','sound',[['pulse','نبض القلب'],['tech','إيقاع تقني'],['calm','هادئ سينمائي'],['news','عاجل'],['none','بدون']])}
          <label>السرعة<input type="range" min="0.7" max="1.4" step="0.05" value={config.speed} onChange={e=>patch({speed:Number(e.target.value)})}/></label>
          <label>صوت المؤثرات<input type="range" min="0" max="100" value={config.fxVolume} onChange={e=>patch({fxVolume:Number(e.target.value)})}/></label>
          <label>موسيقى من جهازك (اختياري)<input type="file" accept="audio/*" onChange={e=>setMusic(e.target.files?.[0]||null)}/></label>
          <label>صوت الموسيقى<input type="range" min="0" max="100" value={config.musicVolume} onChange={e=>patch({musicVolume:Number(e.target.value)})}/></label>
          <label className="introcheck"><input type="checkbox" checked={voice} onChange={e=>setVoice(e.target.checked)}/> أسجل تعليقي الصوتي أثناء المقدمة</label>
          <label>احفظ هذا المزيج كثيم<input type="text" maxLength={24} placeholder="اسم الثيم" value={themeName} onChange={e=>setThemeName(e.target.value)}/></label>
          <div className="introactions">
            <button className="export" disabled={!themeName.trim()} onClick={()=>{const next=[...saved.filter(t=>t.name!==themeName.trim()),{name:themeName.trim(),look:{...config.look}}];setSaved(next);try{localStorage.setItem(THEME_KEY,JSON.stringify(next))}catch{setMessage('تعذر حفظ الثيم.')}setThemeName('')}}>حفظ الثيم</button>
            {saved.length>0&&<button className="export" onClick={()=>{if(!window.confirm('حذف كل الثيمات المحفوظة؟'))return;setSaved([]);try{localStorage.removeItem(THEME_KEY)}catch{/* storage unavailable */}}}>حذف المحفوظة</button>}
          </div>
        </details>
        <details><summary>التشويق والهوية</summary>{toggle('لقطة التشويق','hook')}{field('السطر الأول','hook1')}{field('السطر الثاني','hook2')}{toggle('شعار البرنامج','brand')}{field('اسم البرنامج','brand')}{field('الاسم بالإنجليزية','brandLatin')}{field('وصف البرنامج','tagline')}{toggle('نقاط البرنامج','points')}{field('النقطة الأولى','point1')}{field('النقطة الثانية','point2')}{field('النقطة الثالثة','point3')}</details>
        <details><summary>الضيوف</summary>{toggle('إظهار الضيوف','guests')}{field('العبارة فوق الصورة','guestKicker')}
          {config.guests.map((g,i)=><div className="introguest" key={i}>
            <label>اسم الضيف {i+1}<input type="text" maxLength={40} value={g.name} onChange={e=>patchGuest(i,{name:e.target.value})}/></label>
            <label>التخصص<input type="text" maxLength={50} value={g.specialty} onChange={e=>patchGuest(i,{specialty:e.target.value})}/></label>
            <label>جملة تشويقية<input type="text" maxLength={80} value={g.line} onChange={e=>patchGuest(i,{line:e.target.value})}/></label>
            <label>الصورة<input type="file" accept="image/*" onChange={e=>{const file=e.target.files?.[0];if(file)void shrink(file).then(photo=>patchGuest(i,{photo})).catch(()=>setMessage('تعذرت قراءة الصورة.'))}}/></label>
            <button className="export" onClick={()=>patch({guests:config.guests.filter((_,n)=>n!==i)})}>حذف الضيف</button>
          </div>)}
          {config.guests.length<4&&<button className="export" onClick={()=>patch({guests:[...config.guests,{...emptyGuest}],show:{...config.show,guests:true}})}>إضافة ضيف</button>}
        </details>
        <details><summary>الموضوع والموعد</summary>{toggle('لقطة الموضوع','topic')}{field('عبارة الموضوع','topicKicker')}{field('عنوان الحلقة','topic')}{toggle('لقطة الموعد','date')}{field('عبارة الموعد','dateLabel')}{field('التاريخ','date')}{field('الساعة','time')}{field('المنصة','platform')}{field('دعوة المتابعة','cta')}{field('العبارة السفلية','footer')}</details>
      </fieldset>
    </div>
  </section>;
}
