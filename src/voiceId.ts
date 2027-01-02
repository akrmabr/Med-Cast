// Tells two known voices apart in one mixed microphone signal. Each person first talks alone for a few
// seconds; after that every short slice of sound is compared with the two voices. Nothing leaves the phone.
const SIZE=2048,BANDS=26,COEFFS=13,WINDOW=14;

function spectrum(re:Float64Array){
  const n=re.length,im=new Float64Array(n);
  for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){const t=re[i];re[i]=re[j];re[j]=t}}
  for(let len=2;len<=n;len<<=1){
    const angle=-2*Math.PI/len;
    for(let k=0;k<len/2;k++){
      const c=Math.cos(angle*k),s=Math.sin(angle*k);
      for(let i=k;i<n;i+=len){const j=i+len/2,x=re[j]*c-im[j]*s,y=re[j]*s+im[j]*c;re[j]=re[i]-x;im[j]=im[i]-y;re[i]+=x;im[i]+=y}
    }
  }
  const power=new Float64Array(n/2);for(let i=0;i<n/2;i++)power[i]=re[i]*re[i]+im[i]*im[i];
  return power;
}

// The pitch of the voice in Hz, or 0 when the slice is not a voiced sound.
function pitch(x:Float32Array,rate:number){
  const step=Math.max(1,Math.round(rate/12000)),r=rate/step,n=Math.floor(x.length/step),d=new Float32Array(n);
  for(let i=0;i<n;i++){let sum=0;for(let k=0;k<step;k++)sum+=x[i*step+k];d[i]=sum/step}
  const min=Math.floor(r/350),max=Math.min(n>>1,Math.ceil(r/70)),scores=new Float32Array(max+1);let best=0;
  for(let lag=min;lag<=max;lag++){
    let ab=0,aa=0,bb=0;for(let i=0;i+lag<n;i++){ab+=d[i]*d[i+lag];aa+=d[i]*d[i];bb+=d[i+lag]*d[i+lag]}
    scores[lag]=ab/(Math.sqrt(aa*bb)||1);if(scores[lag]>best)best=scores[lag];
  }
  if(best<.5)return 0;
  // The first strong peak, so that twice the real period is not taken for it.
  for(let lag=min+1;lag<max;lag++)if(scores[lag]>=best*.9&&scores[lag]>=scores[lag-1]&&scores[lag]>=scores[lag+1])return r/lag;
  return 0;
}

// The sound of one slice as a short list of numbers, or null for silence and noise.
export function voiceFeatures(samples:Float32Array,rate:number):number[]|null{
  if(samples.length<SIZE)return null;
  const x=samples.subarray(samples.length-SIZE);let energy=0;for(const v of x)energy+=v*v;
  if(Math.sqrt(energy/SIZE)<.012)return null;
  const f0=pitch(x,rate);if(!f0)return null;
  const frame=new Float64Array(SIZE);
  for(let i=0;i<SIZE;i++)frame[i]=(x[i]-(i?.95*x[i-1]:0))*(.54-.46*Math.cos(2*Math.PI*i/(SIZE-1)));
  const power=spectrum(frame),mel=(f:number)=>2595*Math.log10(1+f/700),hz=(m:number)=>700*(10**(m/2595)-1);
  const low=mel(100),high=mel(Math.min(7000,rate/2)),edges=Array.from({length:BANDS+2},(_,i)=>hz(low+(high-low)*i/(BANDS+1))*SIZE/rate);
  const bands=Array.from({length:BANDS},(_,b)=>{
    const [a,m,c]=[edges[b],edges[b+1],edges[b+2]];let sum=0;
    for(let k=Math.ceil(a);k<=c&&k<power.length;k++)sum+=power[k]*(k<m?(k-a)/(m-a||1):(c-k)/(c-m||1));
    return Math.log(sum+1e-9);
  });
  const out=Array.from({length:COEFFS},(_,c)=>bands.reduce((s,v,b)=>s+v*Math.cos(Math.PI*(c+1)*(b+.5)/BANDS),0));
  out.push(Math.log2(f0)*8);
  return out;
}

export type Voices={weights:number[];middle:number[]};
export function learnVoices(first:number[][],second:number[][]):Voices{
  const size=first[0].length,mean=(set:number[][])=>Array.from({length:size},(_,i)=>set.reduce((s,f)=>s+f[i],0)/set.length);
  const a=mean(first),b=mean(second),cov=Array.from({length:size},()=>new Array<number>(size).fill(0));
  for(const [set,m] of [[first,a],[second,b]] as const)for(const f of set)for(let i=0;i<size;i++)for(let j=0;j<size;j++)cov[i][j]+=(f[i]-m[i])*(f[j]-m[j]);
  const count=first.length+second.length;
  // A little shrinking towards the simple case keeps short recordings from misleading the result.
  for(let i=0;i<size;i++)for(let j=0;j<size;j++)cov[i][j]=cov[i][j]/count*(i===j?1:.8)+(i===j?.5:0);
  const m=cov.map((row,i)=>[...row,a[i]-b[i]]);
  for(let i=0;i<size;i++)for(let k=i+1;k<size;k++){const f=m[k][i]/m[i][i];for(let j=i;j<=size;j++)m[k][j]-=f*m[i][j]}
  const weights=new Array<number>(size).fill(0);
  for(let i=size-1;i>=0;i--){let v=m[i][size];for(let j=i+1;j<size;j++)v-=m[i][j]*weights[j];weights[i]=v/m[i][i]}
  return{weights,middle:a.map((v,i)=>(v+b[i])/2)};
}
const score=(voices:Voices,f:number[])=>Math.max(-6,Math.min(6,f.reduce((s,v,i)=>s+voices.weights[i]*(v-voices.middle[i]),0)));

// Follows who is talking: 0 for the first voice, 1 for the second.
export class Follower{
  private recent:number[]=[];private quiet=0;who:0|1=0;
  constructor(private voices:Voices){}
  add(features:number[]|null):0|1{
    if(!features){if(++this.quiet===6)this.recent=[];return this.who}
    this.quiet=0;this.recent.push(score(this.voices,features));if(this.recent.length>WINDOW)this.recent.shift();
    if(this.recent.length>=4){const m=this.recent.reduce((s,v)=>s+v,0)/this.recent.length;if(m>.4)this.who=0;else if(m<-.4)this.who=1}
    return this.who;
  }
}

// How often the two voices are told apart, learning from part of the recordings and testing on the rest.
export function voiceQuality(first:number[][],second:number[][]){
  let right=0,total=0;
  for(let block=0;block<4;block++){
    const held=(set:number[][])=>set.slice(Math.floor(set.length*block/4),Math.floor(set.length*(block+1)/4));
    const rest=(set:number[][])=>set.filter((_,i)=>i<Math.floor(set.length*block/4)||i>=Math.floor(set.length*(block+1)/4));
    const voices=learnVoices(rest(first),rest(second));
    [held(first),held(second)].forEach((set,who)=>set.forEach((_,i)=>{
      const part=set.slice(Math.max(0,i-WINDOW+1),i+1),m=part.reduce((s,f)=>s+score(voices,f),0)/part.length;
      right+=(m>0)===(who===0)?1:0;total++;
    }));
  }
  return total?Math.round(right/total*100):0;
}
