// Teaser intro engine: the picture is a pure function of time, so preview and export always match.
export type Guest={name:string;specialty:string;line:string;photo:string};
export type Look={palette:string;motion:'punch'|'rise'|'cinema'|'glitch';background:'ecg'|'particles'|'rays'|'rings';transition:'flash'|'wipe'|'zoom'|'fade';sound:'pulse'|'tech'|'calm'|'news'|'piano'|'drive'|'none'};
export type IntroConfig={look:Look;brand:string;brandLatin:string;tagline:string;hook1:string;hook2:string;point1:string;point2:string;point3:string;guestKicker:string;guests:Guest[];topicKicker:string;topic:string;dateLabel:string;date:string;time:string;platform:string;cta:string;footer:string;
  show:{hook:boolean;brand:boolean;points:boolean;guests:boolean;topic:boolean;date:boolean};speed:number;fxVolume:number;musicVolume:number};
// Seconds kept after the last scene so the final chord can fade out.
export const W=720,H=1280,TAIL=.6,FONT='MedCairo, Cairo, Tajawal, Arial';
export const PALETTE:Record<string,{label:string;bg:string;bg2:string;accent:string;hot:string;text:string;soft:string}>={
  neon:{label:'نبض فيروزي',bg:'#04101c',bg2:'#0a2e3a',accent:'#2df0cf',hot:'#ff4d6d',text:'#ffffff',soft:'#bfd8e0'},
  navy:{label:'كحلي الملصق',bg:'#0a2543',bg2:'#163a68',accent:'#2dd4c4',hot:'#ffffff',text:'#ffffff',soft:'#d3dfef'},
  gold:{label:'أسود وذهبي',bg:'#0b0b0e',bg2:'#2a2214',accent:'#f2c14e',hot:'#fff0c2',text:'#ffffff',soft:'#d9d2c0'},
  wine:{label:'أحمر عاجل',bg:'#1c040a',bg2:'#55101f',accent:'#ff5a67',hot:'#ffd166',text:'#ffffff',soft:'#f1ccd2'},
  emerald:{label:'أخضر وذهبي',bg:'#05221c',bg2:'#0f5142',accent:'#f2c66d',hot:'#7dffcf',text:'#ffffff',soft:'#d6e9e1'},
  plum:{label:'بنفسجي ومرجاني',bg:'#170b2e',bg2:'#46257a',accent:'#ff8f7d',hot:'#8ee3ff',text:'#ffffff',soft:'#e2d9f3'}
};
export const THEMES:{name:string;look:Look}[]=[
  {name:'النبض',look:{palette:'neon',motion:'punch',background:'ecg',transition:'flash',sound:'pulse'}},
  {name:'السينمائي',look:{palette:'gold',motion:'cinema',background:'rays',transition:'fade',sound:'calm'}},
  {name:'الملصق',look:{palette:'navy',motion:'rise',background:'rings',transition:'wipe',sound:'tech'}},
  {name:'عاجل',look:{palette:'wine',motion:'glitch',background:'particles',transition:'zoom',sound:'news'}}
];
export type Scene={kind:'hook'|'brand'|'points'|'guest'|'topic'|'date';start:number;length:number;guest?:number};
export function timeline(c:IntroConfig){
  const list:Scene[]=[];let at=0;
  const add=(kind:Scene['kind'],seconds:number,guest?:number)=>{const length=seconds/c.speed;list.push({kind,start:at,length,guest});at+=length};
  if(c.show.hook&&(c.hook1||c.hook2))add('hook',3);
  if(c.show.brand)add('brand',2.6);
  if(c.show.points&&(c.point1||c.point2||c.point3))add('points',4);
  if(c.show.guests)c.guests.forEach((g,i)=>{if(g.name||g.photo)add('guest',3.2,i)});
  if(c.show.topic&&c.topic)add('topic',3.2);
  if(c.show.date)add('date',4.2);
  return {list,total:at};
}
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const out=(v:number)=>1-Math.pow(1-clamp(v),3);
const smooth=(v:number)=>{const x=clamp(v);return x*x*(3-2*x)};
const settle=(v:number)=>{const x=clamp(v)-1;return 1+2*x*x*x+x*x};
function box(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number){ctx.beginPath();ctx.roundRect(x,y,w,h,r)}
function wrap(ctx:CanvasRenderingContext2D,text:string,max:number){
  if(text.includes('|'))return text.split('|').map(s=>s.trim()).filter(Boolean);
  const lines:string[]=[];let line='';
  for(const word of text.trim().split(/\s+/)){const next=line?line+' '+word:word;if(line&&ctx.measureText(next).width>max){lines.push(line);line=word}else line=next}
  if(line)lines.push(line);return lines.slice(0,4);
}
// One ECG beat repeated across the width.
function beat(x:number){const p=((x%260)+260)%260;if(p<90)return 0;if(p<105)return -14*Math.sin((p-90)/15*Math.PI);if(p<118)return 0;if(p<126)return 18*(p-118)/8;if(p<138)return 18-128*(p-126)/12;if(p<150)return -110+150*(p-138)/12;if(p<160)return 40-40*(p-150)/10;if(p<190)return 0;if(p<215)return -22*Math.sin((p-190)/25*Math.PI);return 0}
function background(ctx:CanvasRenderingContext2D,t:number,c:IntroConfig){
  const p=PALETTE[c.look.palette]||PALETTE.neon;
  ctx.fillStyle=p.bg;ctx.fillRect(0,0,W,H);
  const glow=ctx.createRadialGradient(W/2+Math.sin(t*.5)*120,520+Math.cos(t*.4)*80,40,W/2,560,820);glow.addColorStop(0,p.bg2);glow.addColorStop(1,p.bg);ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);
  ctx.save();ctx.strokeStyle=p.accent;ctx.fillStyle=p.accent;
  if(c.look.background==='ecg'){
    ctx.globalAlpha=.07;ctx.lineWidth=1;for(let x=0;x<=W;x+=60){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke()}for(let y=0;y<=H;y+=60){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke()}
    [[1118,1,.85],[190,-1,.22]].forEach(([y,dir,alpha])=>{const head=((t*330)%(W+300));for(let x=0;x<W;x+=4){const age=(head-(dir>0?x:W-x)+(W+300))%(W+300);ctx.globalAlpha=alpha*Math.max(.08,1-age/620);ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(x,y+beat(x)*.8);ctx.lineTo(x+4,y+beat(x+4)*.8);ctx.stroke()}});
  }else if(c.look.background==='particles'){
    for(let k=0;k<90;k++){const x=(k*137.5)%W+Math.sin(t+k)*26,y=H-((t*(30+k%7*14)+k*211)%(H+60));ctx.globalAlpha=.12+(k%5)*.09;ctx.beginPath();ctx.arc(x,y,1.5+k%5,0,Math.PI*2);ctx.fill()}
  }else if(c.look.background==='rays'){
    ctx.translate(W/2,-80);for(let k=0;k<9;k++){const a=Math.PI/2+(k-4)*.21+Math.sin(t*.35+k)*.07;ctx.globalAlpha=.045+.025*Math.sin(t*.9+k*2);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(Math.cos(a-.045)*1600,Math.sin(a-.045)*1600);ctx.lineTo(Math.cos(a+.045)*1600,Math.sin(a+.045)*1600);ctx.fill()}
  }else{
    for(let k=0;k<7;k++){const r=((t*55+k*130)%910)+40;ctx.globalAlpha=.22*(1-r/950);ctx.lineWidth=3;ctx.beginPath();ctx.arc(W/2,600,r,0,Math.PI*2);ctx.stroke()}
  }
  ctx.restore();
}
function text(ctx:CanvasRenderingContext2D,value:string,x:number,y:number,size:number,color:string,weight=900,max=W-70){
  ctx.font=`${weight} ${size}px ${FONT}`;ctx.fillStyle=color;ctx.textAlign='center';ctx.direction=/[\u0600-\u06FF]/.test(value)?'rtl':'ltr';ctx.fillText(value,x,y,max);
}
// Draws one element with the chosen motion style. local = seconds since the scene began.
function animate(ctx:CanvasRenderingContext2D,c:IntroConfig,local:number,delay:number,cx:number,cy:number,paint:()=>void){
  const k=clamp((local-delay)/.8);if(k<=0)return;ctx.save();ctx.globalAlpha=smooth(k*1.5);
  if(c.look.motion==='punch'){const s=1+(1-settle(k))*.42;ctx.translate(cx,cy);ctx.scale(s,s);ctx.translate(-cx,-cy)}
  else if(c.look.motion==='rise'){ctx.translate(0,(1-out(k))*70)}
  else if(c.look.motion==='cinema'){const s=.96+.05*clamp((local-delay)/4);ctx.globalAlpha=smooth((local-delay)/1.1);ctx.translate(cx,cy);ctx.scale(s,s);ctx.translate(-cx,-cy)}
  else{ctx.translate((1-out(k))*90,0)}
  paint();
  // Digital style: coloured echoes that close in on the text once, without trembling.
  if(c.look.motion==='glitch'&&k<1){const spread=(1-out(k))*26;ctx.globalAlpha=.3*(1-k);ctx.globalCompositeOperation='screen';ctx.translate(spread,0);paint();ctx.translate(-spread*2,0);paint()}
  ctx.restore();
}
function lines(ctx:CanvasRenderingContext2D,c:IntroConfig,local:number,delay:number,value:string,y:number,size:number,color:string,gap=1.35){
  ctx.font=`900 ${size}px ${FONT}`;const parts=wrap(ctx,value,W-90);
  parts.forEach((part,i)=>animate(ctx,c,local,delay+i*.16,W/2,y+i*size*gap,()=>text(ctx,part,W/2,y+i*size*gap,size,color)));
  return parts.length*size*gap;
}
function pill(ctx:CanvasRenderingContext2D,value:string,y:number,size:number,fill:string,color:string){
  if(!value)return;ctx.font=`800 ${size}px ${FONT}`;const w=Math.min(W-70,ctx.measureText(value).width+70);ctx.fillStyle=fill;box(ctx,(W-w)/2,y,w,size*2.1,size*1.05);ctx.fill();text(ctx,value,W/2,y+size*1.42,size,color,800,w-30);
}
export function drawIntro(ctx:CanvasRenderingContext2D,time:number,c:IntroConfig,images:Map<string,HTMLImageElement>){
  const p=PALETTE[c.look.palette]||PALETTE.neon,{list,total}=timeline(c);
  ctx.save();ctx.globalAlpha=1;background(ctx,time,c);
  const scene=list.find(s=>time<s.start+s.length)||list[list.length-1];
  if(!scene){text(ctx,'أضف محتوى المقدمة',W/2,H/2,40,p.text);ctx.restore();return}
  const local=time-scene.start;
  ctx.save();
  // Camera: a steady, gentle push in.
  const push=1+.03*smooth(local/scene.length);
  ctx.translate(W/2,H/2);ctx.scale(push,push);ctx.translate(-W/2,-H/2);
  if(scene.kind==='hook'){
    const used=lines(ctx,c,local,0,c.hook1,500,68,p.text);
    lines(ctx,c,local,.85,c.hook2,500+used+40,76,p.accent);
  }else if(scene.kind==='brand'){
    ctx.strokeStyle=p.accent;ctx.lineWidth=9;ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath();const end=out(local/.9)*520;for(let x=0;x<=end;x+=4){const y=430+beat(x-20)*1.15;if(x)ctx.lineTo(100+x,y);else ctx.moveTo(100+x,y)}ctx.stroke();
    animate(ctx,c,local,.35,W/2,620,()=>text(ctx,c.brand,W/2,645,128,p.text));
    animate(ctx,c,local,.6,W/2,720,()=>{ctx.save();ctx.font=`800 38px ${FONT}`;ctx.letterSpacing='14px';text(ctx,c.brandLatin,W/2,732,38,p.accent,800);ctx.restore()});
    animate(ctx,c,local,.95,W/2,830,()=>pill(ctx,c.tagline,800,32,p.accent,p.bg));
  }else if(scene.kind==='points'){
    [c.point1,c.point2,c.point3].filter(Boolean).forEach((point,i)=>{const y=390+i*210;animate(ctx,c,local,i*.75,W/2,y+75,()=>{ctx.fillStyle='rgba(255,255,255,.08)';box(ctx,50,y,W-100,160,34);ctx.fill();ctx.fillStyle=p.accent;box(ctx,W-74,y+34,12,92,6);ctx.fill();ctx.font=`900 46px ${FONT}`;const parts=wrap(ctx,point,W-190).slice(0,2);parts.forEach((part,j)=>text(ctx,part,W/2-8,y+(parts.length>1?68:98)+j*60,parts.length>1?40:46,p.text,900,W-180))})});
  }else if(scene.kind==='guest'){
    const g=c.guests[scene.guest!]||{name:'',specialty:'',line:'',photo:''},cy=505,r=235;
    animate(ctx,c,local,0,W/2,180,()=>pill(ctx,c.guestKicker,155,32,p.accent,p.bg));
    animate(ctx,c,local,.1,W/2,cy,()=>{
      ctx.save();ctx.beginPath();ctx.arc(W/2,cy,r,0,Math.PI*2);ctx.clip();
      const img=images.get(g.photo);
      if(img&&img.complete&&img.naturalWidth){const zoom=1.02+.09*clamp(local/scene.length),side=Math.min(img.naturalWidth,img.naturalHeight),d=r*2*zoom;ctx.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)*.3,side,side,W/2-d/2,cy-d/2,d,d)}
      else{ctx.fillStyle=p.bg2;ctx.fillRect(W/2-r,cy-r,r*2,r*2);text(ctx,g.name.trim().charAt(0)||'؟',W/2,cy+60,170,p.accent)}
      ctx.restore();
      ctx.strokeStyle=p.accent;ctx.lineWidth=10;ctx.beginPath();ctx.arc(W/2,cy,r+6,-Math.PI/2,-Math.PI/2+Math.PI*2*out(local/.9));ctx.stroke();
      ctx.lineWidth=3;ctx.setLineDash([46,30]);ctx.lineDashOffset=-time*70;ctx.beginPath();ctx.arc(W/2,cy,r+32,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
    });
    let y=850;y+=lines(ctx,c,local,.45,g.name,y,60,p.text,1.25);
    animate(ctx,c,local,.75,W/2,y,()=>pill(ctx,g.specialty,y-30,30,'rgba(255,255,255,.12)',p.accent));
    lines(ctx,c,local,1.15,g.line,y+96,32,p.soft,1.45);
  }else if(scene.kind==='topic'){
    animate(ctx,c,local,0,W/2,370,()=>pill(ctx,c.topicKicker,330,34,p.accent,p.bg));
    const used=lines(ctx,c,local,.25,c.topic,560,82,p.text);
    animate(ctx,c,local,.9,W/2,560+used,()=>{ctx.fillStyle=p.accent;const w=260*out((local-.9)/.6);box(ctx,(W-w)/2,540+used,w,12,6);ctx.fill()});
  }else{
    animate(ctx,c,local,0,W/2,250,()=>text(ctx,c.brand,W/2,280,74,p.text));
    let y=360;if(c.topic&&c.show.topic)y+=lines(ctx,c,local,.15,c.topic,y,40,p.accent,1.4);
    if(c.dateLabel||c.date||c.time)animate(ctx,c,local,.45,W/2,610,()=>{ctx.fillStyle='#ffffff';box(ctx,70,500,W-140,250,36);ctx.fill();text(ctx,c.dateLabel,W/2,562,32,p.bg,700,W-190);text(ctx,c.date,W/2,645,60,p.bg,900,W-180);text(ctx,c.time,W/2,716,42,p.bg,800,W-180)});
    animate(ctx,c,local,.8,W/2,830,()=>text(ctx,c.platform,W/2,840,42,p.soft,800));
    animate(ctx,c,local,1.1,W/2,950,()=>{const s=1+.022*Math.sin(local*3.6);ctx.translate(W/2,950);ctx.scale(s,s);ctx.translate(-W/2,-950);pill(ctx,c.cta,910,38,p.accent,p.bg)});
  }
  ctx.restore();
  // Identity stays on every scene.
  if(scene.kind!=='brand'&&scene.kind!=='date'){ctx.globalAlpha=.9;text(ctx,`${c.brand}  •  ${c.brandLatin}`,W/2,88,26,p.soft,800)}
  if(c.footer)text(ctx,c.footer,W/2,1224,23,p.soft,700);
  if(c.look.motion==='cinema'){ctx.fillStyle='#000';ctx.fillRect(0,0,W,46);ctx.fillRect(0,H-30,W,30)}
  // One continuous movement across each cut: it closes before the scene ends and opens after.
  const after=scene.start>0&&local<.34,before=scene!==list[list.length-1]&&scene.length-local<.26;
  if(after||before){
    const cut=after?-local/.34:(scene.length-local)/.26,cover=1-smooth(Math.abs(cut));
    if(c.look.transition==='flash'){ctx.globalAlpha=cover*.7;ctx.fillStyle=p.accent;ctx.fillRect(0,0,W,H)}
    else if(c.look.transition==='wipe'){const x=Math.sign(cut)*(1-cover)*W*1.25;ctx.globalAlpha=1;ctx.fillStyle=p.accent;ctx.fillRect(x-30,0,W+60,H);ctx.fillStyle=p.bg;ctx.fillRect(x,0,W,H)}
    else if(c.look.transition==='zoom'){ctx.globalAlpha=cover;ctx.fillStyle=p.bg;ctx.fillRect(0,0,W,H);ctx.strokeStyle=p.accent;ctx.lineWidth=60*cover;ctx.beginPath();ctx.arc(W/2,H/2,(after?1-cover*.5:cover*.5)*780,0,Math.PI*2);ctx.stroke()}
    else{ctx.globalAlpha=cover;ctx.fillStyle=p.bg;ctx.fillRect(0,0,W,H)}
  }
  ctx.globalAlpha=1;ctx.fillStyle=p.accent;ctx.fillRect(0,H-8,W*clamp(time/total),8);
  ctx.restore();
}
// When each element appears inside its scene, so every one can have its own soft click.
function cues(c:IntroConfig,s:Scene){
  const g=c.guests[s.guest!];
  const delays=s.kind==='hook'?[c.hook1?0:-1,c.hook2?.85:-1]:s.kind==='brand'?[.35,.6,.95]:s.kind==='points'?[c.point1,c.point2,c.point3].filter(Boolean).map((_,i)=>i*.75)
    :s.kind==='guest'?[.1,.45,g?.specialty?.75:-1,g?.line?1.15:-1]:s.kind==='topic'?[0,.25]:[0,.45,.8,1.1];
  return delays.filter(d=>d>=0&&d<s.length-.2).map(d=>s.start+d);
}
// All sounds are synthesised here, so the teaser carries no third-party audio.
// Three separate layers: background music, effects that follow the picture, and the recorded voice.
export function buildSound(audio:BaseAudioContext,destination:AudioNode,c:IntroConfig,startAt:number,music:AudioBuffer|null,voice:AudioBuffer|null){
  const {list,total}=timeline(c),style=c.look.sound,end=startAt+total+TAIL;
  const limiter=audio.createDynamicsCompressor();limiter.threshold.value=-6;limiter.knee.value=4;limiter.ratio.value=12;limiter.attack.value=.003;limiter.release.value=.2;limiter.connect(destination);
  const bed=audio.createGain(),duck=audio.createGain(),fx=audio.createGain();
  const level=c.musicVolume/100*(voice?.45:1);
  bed.gain.setValueAtTime(level,startAt);bed.gain.setValueAtTime(level,end-1.2);bed.gain.linearRampToValueAtTime(0,end);bed.connect(duck);duck.connect(limiter);
  fx.gain.value=c.fxVolume/100;fx.connect(limiter);
  if(voice){const s=audio.createBufferSource();s.buffer=voice;s.connect(limiter);s.start(startAt);s.stop(end)}
  if(!list.length)return;
  const marks=list.flatMap(s=>cues(c,s)),hits=[...new Set([...list.map(s=>s.start),...marks])].sort((a,b)=>a-b);
  // The music steps back whenever an effect plays.
  if(c.fxVolume>0){duck.gain.setValueAtTime(1,startAt);hits.forEach((t,i)=>{const at=startAt+t;duck.gain.setTargetAtTime(.32,Math.max(startAt,at-.06),.025);const next=i+1<hits.length?startAt+hits[i+1]-.06:end;if(at+.28<next)duck.gain.setTargetAtTime(1,at+.28,.14)})}
  const tone=(into:AudioNode,at:number,from:number,to:number,length:number,peak:number,type:OscillatorType='sine')=>{const o=audio.createOscillator(),g=audio.createGain(),t=startAt+at;o.type=type;o.frequency.setValueAtTime(from,t);o.frequency.exponentialRampToValueAtTime(Math.max(20,to),t+length);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(peak,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+length);o.connect(g);g.connect(into);o.start(t);o.stop(t+length+.05)};
  const noise=audio.createBuffer(1,audio.sampleRate,audio.sampleRate),data=noise.getChannelData(0);let seed=7;for(let i=0;i<data.length;i++){seed=(seed*16807)%2147483647;data[i]=seed/1073741823-1}
  const sweep=(into:AudioNode,at:number,length:number,from:number,to:number,peak:number,rise:boolean)=>{const s=audio.createBufferSource(),f=audio.createBiquadFilter(),g=audio.createGain(),t=startAt+Math.max(0,at);s.buffer=noise;s.loop=true;f.type='bandpass';f.Q.value=1.2;f.frequency.setValueAtTime(from,t);f.frequency.exponentialRampToValueAtTime(to,t+length);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(peak,t+length*(rise?.95:.5));g.gain.exponentialRampToValueAtTime(.0001,t+length);s.connect(f);f.connect(g);g.connect(into);s.start(t);s.stop(t+length+.05)};

  // Effects: whoosh over each cut, a deep hit on arrival, a click for each element.
  list.forEach((s,i)=>{if(i)sweep(fx,s.start-.26,.55,350,4200,.6,false);tone(fx,s.start,140,42,.55,.55);if(s.kind==='guest'){tone(fx,s.start+.45,660,660,.5,.16,'triangle');tone(fx,s.start+.55,990,990,.6,.12,'triangle')}});
  marks.forEach(t=>{tone(fx,t+.04,520,1250,.13,.3);sweep(fx,t,.16,1800,5200,.22,false)});
  const last=list[list.length-1];if(last.start>2)sweep(fx,last.start-1.6,1.5,250,6000,.28,true);
  [523,659,784,1047].forEach((f,i)=>tone(fx,last.start+.15+i*.09,f,f,1.6,.1,'triangle'));

  if(music){const s=audio.createBufferSource();s.buffer=music;s.loop=true;s.connect(bed);s.start(startAt);s.stop(end);return}
  if(style==='none')return;
  const step=style==='pulse'?.82:style==='news'?.25:style==='tech'?.2:style==='piano'?.4:style==='drive'?.25:2;
  for(let i=0,t=0;t<total;i++,t=i*step){
    if(style==='pulse'){tone(bed,t,78,42,.16,.75);tone(bed,t+.22,66,38,.18,.5)}
    else if(style==='news'){tone(bed,t,i%4===0?120:900,i%4===0?45:600,i%4===0?.2:.04,i%4===0?.55:.07,i%4===0?'sine':'square');if(i%8===4)sweep(bed,t,.12,2500,2000,.2,false)}
    else if(style==='tech'){const n=[220,330,440,330,262,392,523,392][i%8];tone(bed,t,n,n,.18,.1,'square');if(i%4===0)tone(bed,t,95,45,.18,.5)}
    else if(style==='piano'){const n=[[262,330,392,523],[220,262,330,440],[175,220,262,349],[196,247,294,392]][Math.floor(i/8)%4][[0,1,2,3,2,1,2,1][i%8]];tone(bed,t,n,n,1.1,.28);tone(bed,t,n*2,n*2,.5,.06)}
    else if(style==='drive'){if(i%2===0)tone(bed,t,120,45,.2,.65);else sweep(bed,t,.07,7000,9000,.18,false);const n=[110,110,131,98][Math.floor(i/8)%4];tone(bed,t,n,n,.2,.14,'sawtooth')}
    else{[[220,262,330],[175,220,262],[196,247,294]][i%3].forEach(f=>tone(bed,t,f,f,2.3,.2,'triangle'))}
  }
}
