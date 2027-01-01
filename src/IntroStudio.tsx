import {useEffect,useRef,useState} from 'react';
import {drawIntro,buildSound,timeline,PALETTE,THEMES,W,H,TAIL,type IntroConfig,type Look,type Guest} from './introEngine';
import {canExport,exportIntro} from './exportVideo';
import {toStandardMp4} from './mp4';
import {saveFile} from './saveFile';

const emptyGuest:Guest={name:'',specialty:'',line:'',photo:''};
const base={brand:'ميد كاست',brandLatin:'MED CAST',tagline:'بودكاست طبي بالعربي',footer:'للتثقيف الصحي ولا يغني عن استشارة الطبيب',speed:1,fxVolume:80,musicVolume:30};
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
  const [state,setState]=useState<'idle'|'preview'|'voice'|'making'>('idle');
  const [message,setMessage]=useState('');
  const [voice,setVoice]=useState<Blob|null>(null);
  const [progress,setProgress]=useState(0);
  const [music,setMusic]=useState<File|null>(null);
  const [video,setVideo]=useState<{url:string;name:string;file:Blob}|null>(null);
  const canvasRef=useRef<HTMLCanvasElement>(null),images=useRef(new Map<string,HTMLImageElement>()),live=useRef(config),clock=useRef<(()=>number)|null>(null),stopRef=useRef<((keep:boolean)=>void)|null>(null),busy=useRef(false),cancel=useRef(false);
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
      // No need to animate the preview while its section is closed.
      if(clock.current||!ctx.canvas.closest('.view-off'))drawIntro(ctx,Math.max(0,t),c,images.current);raf=requestAnimationFrame(loop);
    };
    loop();return()=>cancelAnimationFrame(raf);
  },[]);
  useEffect(()=>()=>{cancel.current=true;stopRef.current?.(false)},[]);

  const decode=async(source:Blob|null)=>{if(!source)return null;const audio=new AudioContext();try{return await audio.decodeAudioData(await source.arrayBuffer())}finally{void audio.close()}};
  function deliver(blob:Blob){
    const extension=blob.type.includes('mp4')?'mp4':'webm';
    setVideo(old=>{if(old)URL.revokeObjectURL(old.url);return{url:URL.createObjectURL(blob),name:`MEDCAST-intro-${Date.now()}.${extension}`,file:blob}});
    setMessage(extension==='mp4'?`المقدمة جاهزة كاملة (${Math.round(total+TAIL)} ثانية). شاهدها ثم احفظها.`:'المقدمة جاهزة بصيغة WebM. إن رفضها TikTok فحوّلها إلى MP4.');
  }
  // Preview with sound, or a silent preview while the voice-over is recorded.
  async function play(withVoice:boolean){
    if(busy.current)return;
    if(!total){setMessage('أضف محتوى للمقدمة أولاً.');return}
    busy.current=true;
    let audio:AudioContext|null=null,mic:MediaStream|null=null,recorder:MediaRecorder|null=null,timer=0,keep=true;
    const cleanup=()=>{window.clearTimeout(timer);clock.current=null;stopRef.current=null;mic?.getTracks().forEach(t=>t.stop());void audio?.close();audio=null;busy.current=false;setState('idle')};
    try{
      if(withVoice){
        // Music is not played here, so the microphone only hears you.
        mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
        const parts:Blob[]=[];recorder=new MediaRecorder(mic);
        recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
        recorder.onstop=()=>{if(keep&&parts.length){setVoice(new Blob(parts,{type:recorder!.mimeType}));setMessage('حُفظ تعليقك. اضغط «أنتج الفيديو» ليُضاف إليه.')}else setMessage('أُلغي تسجيل التعليق.');cleanup()};
        await new Promise<void>(ready=>{recorder!.onstart=()=>ready();recorder!.start()});
        const begin=performance.now();clock.current=()=>(performance.now()-begin)/1000;
      }else{
        audio=new AudioContext();await audio.resume();
        const [track,spoken]=await Promise.all([decode(music),decode(voice)]),context=audio,begin=context.currentTime+.25;
        buildSound(context,context.destination,config,begin,track,spoken);
        clock.current=()=>context.currentTime-begin;
      }
      const finish=(save:boolean)=>{keep=save;if(!recorder)cleanup();else if(recorder.state!=='inactive')recorder.stop()};
      stopRef.current=finish;timer=window.setTimeout(()=>finish(true),(total+TAIL)*1000);
      setState(withVoice?'voice':'preview');setMessage(withVoice?'تكلّم الآن مع المشاهد التي تراها.':'معاينة بالصوت');
    }catch{cleanup();setMessage(withVoice?'تعذر تشغيل الميكروفون. تحقق من الإذن.':'تعذر تشغيل الصوت. تحقق من ملف الموسيقى.')}
  }
  // Fallback for browsers that cannot build video files: film the preview in real time.
  async function film(track:AudioBuffer|null,spoken:AudioBuffer|null){
    const canvas=canvasRef.current!;if(!window.MediaRecorder||!canvas.captureStream)throw new Error('no recorder');
    const context=new AudioContext();await context.resume();
    const dest=context.createMediaStreamDestination(),begin=context.currentTime+.3;
    buildSound(context,dest,config,begin,track,spoken);clock.current=()=>context.currentTime-begin;
    const stream=new MediaStream([...canvas.captureStream(30).getVideoTracks(),...dest.stream.getAudioTracks()]);
    const mime=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
    const recorder=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:6_000_000,audioBitsPerSecond:160_000}),chunks:Blob[]=[];
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    const done=new Promise<void>(resolve=>{recorder.onstop=()=>resolve()});
    recorder.start();
    const timer=window.setTimeout(()=>{if(recorder.state!=='inactive')recorder.stop()},(total+TAIL+.3)*1000);
    stopRef.current=()=>{cancel.current=true;if(recorder.state!=='inactive')recorder.stop()};
    await done;window.clearTimeout(timer);stream.getTracks().forEach(t=>t.stop());void context.close();clock.current=null;stopRef.current=null;
    if(cancel.current||!chunks.length)return null;
    const blob=new Blob(chunks,{type:recorder.mimeType||'video/webm'});
    return toStandardMp4(blob).catch(()=>blob);
  }
  async function make(){
    if(busy.current)return;
    if(!total){setMessage('أضف محتوى للمقدمة أولاً.');return}
    busy.current=true;cancel.current=false;setProgress(0);setState('making');stopRef.current=()=>{cancel.current=true};
    try{
      const [track,spoken]=await Promise.all([decode(music),decode(voice)]);
      let blob:Blob|null=null,built=false;
      if(await canExport()){
        setMessage('جارٍ إنتاج الفيديو. أبقِ هذه الصفحة مفتوحة.');
        try{blob=await exportIntro(config,images.current,track,spoken,setProgress,()=>cancel.current);built=true}catch(error){console.warn('export failed, filming instead',error)}
      }
      if(!built&&!cancel.current){setMessage('جارٍ التسجيل. أبقِ الشاشة مفتوحة.');blob=await film(track,spoken)}
      if(blob&&!cancel.current)deliver(blob);else setMessage('أُلغي الإنتاج.');
    }catch{setMessage('تعذر إنتاج الفيديو. تحقق من ملف الموسيقى أو جرّب متصفح Chrome محدثاً.')}
    finally{clock.current=null;stopRef.current=null;busy.current=false;setState('idle')}
  }
  async function share(){
    if(!video)return;
    try{await navigator.share({files:[new File([video.file],video.name,{type:video.file.type})]})}
    catch(error){if((error as Error).name!=='AbortError')setMessage('المشاركة غير متاحة هنا. استخدم زر حفظ الفيديو.')}
  }

  const field=(label:string,key:'brand'|'brandLatin'|'tagline'|'hook1'|'hook2'|'point1'|'point2'|'point3'|'guestKicker'|'topicKicker'|'topic'|'dateLabel'|'date'|'time'|'platform'|'cta'|'footer')=>
    <label>{label}<input type="text" maxLength={90} value={config[key]} onChange={e=>patch({[key]:e.target.value})}/></label>;
  const toggle=(label:string,key:keyof IntroConfig['show'])=><label className="introcheck"><input type="checkbox" checked={config.show[key]} onChange={e=>patch({show:{...config.show,[key]:e.target.checked}})}/> {label}</label>;
  const pick=<K extends keyof Look>(label:string,key:K,options:[string,string][])=>
    <label>{label}<select value={config.look[key]} onChange={e=>patchLook({[key]:e.target.value} as Partial<Look>)}>{options.map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>;
  const locked=state==='making'||state==='voice';

  return <section className="introstudio" id="intro-studio">
    <h3>استوديو المقدمة التشويقية</h3>
    <p>مقدمة قصيرة منفصلة عن تسجيل الحلقة، لإعلان الضيف أو البرنامج قبل الموعد. المدة الحالية {Math.round(total)} ثانية.</p>
    <div className="introgrid">
      <div className="introstage">
        <canvas ref={canvasRef} width={W} height={H}/>
        <div className="introactions">
          {state==='idle'?<><button className="export" onClick={()=>void play(false)}>معاينة بالصوت</button><button className="visualrecord" onClick={()=>void make()}>أنتج الفيديو</button></>:<button className="visualstop" onClick={()=>stopRef.current?.(false)}>إلغاء</button>}
        </div>
        {state==='making'&&<progress max={1} value={progress}/>}
        {message&&<p role="status">{message}</p>}
        {video&&<div className="introresult"><video src={video.url} controls playsInline/><div className="introactions"><button className="export" onClick={()=>void saveFile(video.file,video.name)}>حفظ الفيديو</button>{typeof navigator.share==='function'&&<button className="export" onClick={()=>void share()}>مشاركة</button>}</div></div>}
      </div>
      <fieldset className="introform" disabled={locked}>
        <div className="introactions"><button className="export" onClick={()=>setConfig(old=>({...GUEST,look:old.look}))}>قالب إعلان ضيف</button><button className="export" onClick={()=>setConfig(old=>({...PROMO,look:old.look}))}>قالب إعلان البرنامج</button></div>
        <details open><summary>الثيم والحركة</summary>
          <div className="introchips">{[...THEMES,...saved].map((t,i)=><button key={i+t.name} className={JSON.stringify(t.look)===JSON.stringify(config.look)?'on':''} onClick={()=>patch({look:{...t.look}})}>{t.name}</button>)}</div>
          {pick('الألوان','palette',Object.entries(PALETTE).map(([k,v])=>[k,v.label]))}
          {pick('حركة النصوص','motion',[['punch','ضربة قوية'],['rise','صعود ناعم'],['cinema','سينمائي'],['glitch','تشويش رقمي']])}
          {pick('الخلفية','background',[['ecg','تخطيط القلب'],['particles','جزيئات'],['rays','أشعة'],['rings','موجات دائرية']])}
          {pick('الانتقال','transition',[['flash','ومضة'],['wipe','مسح'],['zoom','حلقة متمددة'],['fade','تلاشي']])}
          <label>السرعة<input type="range" min="0.7" max="1.4" step="0.05" value={config.speed} onChange={e=>patch({speed:Number(e.target.value)})}/></label>
        </details>
        <details open><summary>الصوت</summary>
          {pick('الموسيقى الخلفية','sound',[['none','بدون موسيقى (المؤثرات فقط)'],['piano','بيانو هادئ'],['calm','أوتار سينمائية'],['pulse','نبض القلب'],['tech','إيقاع تقني'],['drive','حماسي'],['news','عاجل']])}
          <label>صوت الموسيقى الخلفية<input type="range" min="0" max="100" value={config.musicVolume} onChange={e=>patch({musicVolume:Number(e.target.value)})}/></label>
          <label>صوت المؤثرات وحركة النصوص<input type="range" min="0" max="100" value={config.fxVolume} onChange={e=>patch({fxVolume:Number(e.target.value)})}/></label>
          <label>أو موسيقى من جهازك (تحل محل الموسيقى المختارة)<input type="file" accept="audio/*" onChange={e=>setMusic(e.target.files?.[0]||null)}/></label>
          <div className="introactions"><button className="export" disabled={state!=='idle'} onClick={()=>void play(true)}>{voice?'أعد تسجيل تعليقي':'سجّل تعليقي الصوتي'}</button>{voice&&<button className="export" onClick={()=>setVoice(null)}>حذف التعليق</button>}</div>
        </details>
        <details><summary>حفظ الثيم</summary>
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
