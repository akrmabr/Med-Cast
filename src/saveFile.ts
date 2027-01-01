// Saving works two ways: a normal download in the browser, and native file writing inside the Android app,
// where the browser's download link does nothing.
import {Capacitor,registerPlugin} from '@capacitor/core';

/* eslint-disable @typescript-eslint/no-explicit-any */
const Filesystem=registerPlugin<any>('Filesystem'),Share=registerPlugin<any>('Share');
const CHUNK=768*1024;

function toast(text:string,action?:{label:string;run:()=>void}){
  document.getElementById('mc-toast')?.remove();
  const box=document.createElement('div');box.id='mc-toast';box.setAttribute('role','status');
  const line=document.createElement('span');line.textContent=text;box.appendChild(line);
  if(action){const button=document.createElement('button');button.textContent=action.label;button.onclick=action.run;box.appendChild(button)}
  const close=document.createElement('button');close.textContent='×';close.setAttribute('aria-label','إغلاق');close.onclick=()=>box.remove();box.appendChild(close);
  document.body.appendChild(box);
}
const base64=(blob:Blob)=>new Promise<string>((done,fail)=>{const reader=new FileReader();reader.onload=()=>done(String(reader.result).split('base64,')[1]||'');reader.onerror=()=>fail(reader.error);reader.readAsDataURL(blob)});

// Written in small pieces so that a long video does not exhaust the phone's memory.
async function write(blob:Blob,path:string,directory:string){
  await Filesystem.writeFile({path,directory,data:await base64(blob.slice(0,CHUNK)),recursive:true});
  for(let at=CHUNK;at<blob.size;at+=CHUNK){
    await Filesystem.appendFile({path,directory,data:await base64(blob.slice(at,at+CHUNK))});
    toast(`جارٍ الحفظ… ${Math.min(99,Math.round(at/blob.size*100))}%`);
  }
  return (await Filesystem.getUri({path,directory})).uri as string;
}
let saving=false;
export async function saveFile(blob:Blob,name:string){
  if(!Capacitor.isNativePlatform()){
    const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),60_000);
    return;
  }
  if(!Capacitor.isPluginAvailable('Filesystem')){toast('الحفظ يحتاج النسخة الجديدة من تطبيق APK. ثبّتها ثم أعد المحاولة.');return}
  if(saving){toast('انتظر حتى ينتهي حفظ الملف الحالي.');return}
  saving=true;
  try{
    const path='MEDCAST/'+name.replace(/[\\/:*?"<>|]+/g,'-');
    toast('جارٍ الحفظ…');
    let uri:string,where='في مجلد المستندات (Documents/MEDCAST)';
    try{uri=await write(blob,path,'DOCUMENTS')}
    catch{uri=await write(blob,path,'CACHE');where='مؤقتاً. اضغط «مشاركة» واحفظه في المكان الذي تريد'}
    toast(`تم الحفظ ${where}`,Capacitor.isPluginAvailable('Share')?{label:'مشاركة',run:()=>void Share.share({title:name,files:[uri]}).catch(()=>{})}:undefined);
  }catch(error){toast('تعذر الحفظ: '+(error instanceof Error?error.message:'تحقق من مساحة الهاتف'))}
  finally{saving=false}
}
