// Messages between the host and the room, and the rules for what the host accepts from others.
export const HOST_TOPIC='mc-host',UP_TOPIC='mc-up';
export type RoomConfig={t:'config';react:boolean;hand:boolean;photos:boolean;guestPhoto:boolean;speakers:{name:string;photo:string}[]};
export const safePhoto=(value:unknown)=>typeof value==='string'&&value.length<14500&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value)?value:'';
export const encode=(data:object)=>new TextEncoder().encode(JSON.stringify(data));
export function decode(bytes:Uint8Array):Record<string,unknown>|null{
  if(bytes.length>16000)return null;
  try{const value=JSON.parse(new TextDecoder().decode(bytes));return value&&typeof value==='object'?value:null}catch{return null}
}
// A square picture small enough to travel in one message.
export async function thumbnail(file:Blob,sizes:number[]=[240,180,128,96]){
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    const side=Math.min(img.naturalWidth,img.naturalHeight),canvas=document.createElement('canvas');
    for(const size of sizes){
      canvas.width=canvas.height=size;
      canvas.getContext('2d')!.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,size,size);
      const data=canvas.toDataURL('image/jpeg',.72);if(data.length<14000)return data;
    }
    return '';
  }finally{URL.revokeObjectURL(url)}
}
