// What the host shares with guests so their screen shows the same studio stage.
export type StagePerson={id:number;name:string;role:string;image:string;muted:boolean;active:boolean};
export type Stage={title:string;scene:Record<string,unknown>;platforms:string[];people:StagePerson[];recording:boolean;light?:boolean};
export const STAGE_TOPIC='mc-stage',LEVEL_TOPIC='mc-levels';

// Pictures are made small before sending, so a slow connection still receives them.
const cache=new Map<string,Promise<string>>();
export function shrinkImage(src:string,max:number){
  if(!src)return Promise.resolve('');
  const key=max+src;let job=cache.get(key);
  if(!job){
    job=(async()=>{const img=new Image();img.src=src;await img.decode();const k=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*k));canvas.height=Math.max(1,Math.round(img.naturalHeight*k));const ctx=canvas.getContext('2d')!;ctx.fillStyle='#10294b';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/jpeg',.8)})().catch(()=>'');
    cache.set(key,job);
  }
  return job;
}
