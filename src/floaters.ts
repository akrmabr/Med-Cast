// Small faces drawn over the studio scene: audience reactions float up, and people allowed to speak stay in a corner.
// Being part of the canvas, they also appear in the recording and on guests' screens.
export type Face={name:string;photo:string};
const floating:(Face&{born:number;lane:number})[]=[],images=new Map<string,HTMLImageElement>();
let speakers:Face[]=[],lane=0;
export function addFloater(face:Face){if(floating.length>=10)floating.shift();floating.push({...face,born:performance.now(),lane:lane++%3})}
export function setSpeakers(faces:Face[]){speakers=faces}
export const speakerCount=()=>speakers.length;
export function clearFaces(){floating.length=0;speakers=[]}
function face(ctx:CanvasRenderingContext2D,f:Face,x:number,y:number,r:number){
  let img=f.photo?images.get(f.photo):undefined;
  if(f.photo&&!img){img=new Image();img.src=f.photo;if(images.size>200)images.clear();images.set(f.photo,img)}
  ctx.save();ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle='#0f8f80';ctx.fill();ctx.clip();
  if(img?.complete&&img.naturalWidth){const k=Math.max(r*2/img.width,r*2/img.height);ctx.drawImage(img,x-img.width*k/2,y-img.height*k/2,img.width*k,img.height*k)}
  else{ctx.fillStyle='#fff';ctx.font=`800 ${r}px MedCairo, Cairo, Arial`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(f.name.trim().charAt(0),x,y+2)}
  ctx.restore();
  ctx.save();ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.lineWidth=3;ctx.strokeStyle='#fff';ctx.stroke();
  ctx.font='700 18px MedCairo, Cairo, Arial';ctx.textAlign='center';ctx.textBaseline='top';ctx.direction='rtl';
  ctx.shadowColor='#000c';ctx.shadowBlur=6;ctx.fillStyle='#fff';ctx.fillText(f.name.slice(0,16),x,y+r+4);ctx.restore();
}
export function drawFaces(ctx:CanvasRenderingContext2D,now:number){
  for(let i=floating.length-1;i>=0;i--)if(now-floating[i].born>5000)floating.splice(i,1);
  floating.forEach(f=>{
    const p=Math.max(0,(now-f.born)/5000),x=(f.lane%2?720-66-(f.lane>>1)*80:66)+Math.sin(p*7+f.lane)*12;
    ctx.save();ctx.globalAlpha=Math.min(1,p*6,(1-p)*3);face(ctx,f,x,1060-p*480,34+Math.min(1,p*5)*6);ctx.restore();
  });
  // Everyone allowed to speak, centred in the bottom strip: one row of large faces, or two of smaller ones.
  const shown=speakers.slice(0,14),perRow=7,rows=Math.ceil(shown.length/perRow),r=rows>1?27:38,gap=98;
  shown.forEach((f,i)=>{
    const row=Math.floor(i/perRow),inRow=Math.min(perRow,shown.length-row*perRow),x=360+((inRow-1)/2-(i%perRow))*gap;
    face(ctx,f,x,(rows>1?1135:1175)+row*84,r);
  });
}
