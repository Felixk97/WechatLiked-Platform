// Local image evidence only. Never assign a detected code to a patient automatically.
export const PHOTO_ROTATIONS=Object.freeze([0,90,180,270]);
export function paintRotated(canvas,image,width,height,rotation,maxSide=3000){
 if(!PHOTO_ROTATIONS.includes(rotation)||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0||width*height>60e6)throw Error('Invalid photo or rotation.');
 const scale=Math.min(1,maxSide/Math.max(width,height)),w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
 canvas.width=rotation%180?h:w;canvas.height=rotation%180?w:h;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(rotation*Math.PI/180);ctx.drawImage(image,-w/2,-h/2,w,h);
}
// Conservative orientation heuristic. OCR confidence is not a calibrated probability.
export function suggestPhotoRotation(trials){
 if(!Array.isArray(trials)||trials.length!==4||new Set(trials.map(x=>x.rotation)).size!==4||trials.some(x=>!PHOTO_ROTATIONS.includes(x.rotation)))return null;
 const scores=trials.map(({rotation,text,confidence})=>{
  const letters=(String(text??'').match(/\p{L}/gu)||[]).length;
  const labels=(String(text??'').match(/\b(?:full\s+name|patient\s+name|name|barcode|nama)\b|姓名|条码|條碼/giu)||[]).length;
  return {rotation,letters,confidence,score:Number.isFinite(confidence)&&confidence>=0&&confidence<=100?confidence*Math.min(1,letters/30)+Math.min(12,labels*4):0};
 }).sort((a,b)=>b.score-a.score);
 const [best,next]=scores;return best.letters>=12&&best.confidence>=55&&best.score-next.score>=12?best.rotation:null;
}
export const STICKER_FORMATS=Object.freeze(['code_128','code_39','code_93','ean_13','ean_8','upc_a','upc_e','itf','codabar']);
export function stickerCandidates(results,formats=STICKER_FORMATS){
 if(!Array.isArray(results))throw Error('Invalid barcode detection result.');
 const seen=new Set(),out=[];
 for(const item of results){const value=item?.rawValue,format=item?.format;if(!formats.includes(format)||typeof value!=='string'||!value||value.length>200||! /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(value)||seen.has(value))continue;seen.add(value);out.push(value);if(out.length>100)throw Error('Too many barcode candidates. Crop the photo first.');}
 return out;
}
export async function detectPhotoStickers(file,rotation,{signal,Detector=globalThis.BarcodeDetector,decode=globalThis.createImageBitmap,makeCanvas=()=>document.createElement('canvas')}={}){
 if(!Detector?.getSupportedFormats)throw Error('Photo barcode detection is unavailable on this browser. Continue with OCR or vision and manual verification.');
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>15e6)throw Error('Choose a valid photo.');
 let bitmap,canvas,timer,stopped=false,abort;
 const active=()=>{if(stopped||signal?.aborted)throw Error('Barcode detection cancelled.');};
 const cancel=new Promise((_,reject)=>{abort=()=>{stopped=true;reject(Error('Barcode detection cancelled.'));};signal?.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>{stopped=true;reject(Error('Barcode detection timed out.'));},30000);});cancel.catch(()=>{});
 try{active();const formats=(await Promise.race([Detector.getSupportedFormats(),cancel])).filter(f=>STICKER_FORMATS.includes(f));active();if(!formats.length)throw Error('No supported linear barcode formats on this browser.');
 const decoded=Promise.resolve(decode(file)).then(b=>{if(stopped||signal?.aborted){b.close();throw Error('Barcode detection cancelled.');}return b;});bitmap=await Promise.race([decoded,cancel]);active();canvas=makeCanvas();paintRotated(canvas,bitmap,bitmap.width,bitmap.height,rotation);const result=await Promise.race([new Detector({formats}).detect(canvas),cancel]);active();return stickerCandidates(result,formats);
 }finally{stopped=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);bitmap?.close();if(canvas)canvas.width=canvas.height=1;}
}

// Crop percentages refer to the displayed, rotated photo. Keep the original intact.
export function recognitionCrop(margins={}){
 const out={};for(const k of ['top','right','bottom','left']){const n=margins[k]??0;if(!Number.isInteger(n)||n<0||n>85)throw Error('Crop margins must be whole percentages from 0 to 85.');out[k]=n;}
 if(out.left+out.right>90||out.top+out.bottom>90)throw Error('Keep at least 10% of the photo in each direction.');return out;
}
export function cropGeometry(width,height,rotation,margins,maxSide=3000){
 if(!PHOTO_ROTATIONS.includes(rotation)||!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width*height>60e6||!Number.isInteger(maxSide)||maxSide<1||maxSide>3000)throw Error('Invalid photo geometry.');
 const m=recognitionCrop(margins),rw=rotation%180?height:width,rh=rotation%180?width:height;
 const x=Math.floor(rw*m.left/100),y=Math.floor(rh*m.top/100),w=Math.ceil(rw*(100-m.right)/100)-x,h=Math.ceil(rh*(100-m.bottom)/100)-y,scale=Math.min(1,maxSide/Math.max(w,h));
 return {rw,rh,x,y,w,h,scale,width:Math.max(1,Math.round(w*scale)),height:Math.max(1,Math.round(h*scale))};
}
export async function prepareRecognitionPhoto(page,{signal,decode=globalThis.createImageBitmap,makeCanvas=()=>document.createElement('canvas')}={}){
 const active=()=>{if(signal?.aborted)throw Error('Recognition cancelled.');};active();const {file,rotation}=page,m=recognitionCrop(page.crop);
 if(!Object.values(m).some(Boolean))return {file,rotation};
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>15e6)throw Error('Choose a valid photo.');
 let bitmap,canvas,timer,stopped=false,abort;
 const cancel=new Promise((_,reject)=>{abort=()=>{stopped=true;reject(Error('Recognition cancelled.'));};signal?.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>{stopped=true;reject(Error('Recognition crop timed out.'));},30000);});cancel.catch(()=>{});
 try{const decoded=Promise.resolve(decode(file)).then(b=>{if(stopped||signal?.aborted){b.close();throw Error('Recognition cancelled.');}return b;});bitmap=await Promise.race([decoded,cancel]);active();const g=cropGeometry(bitmap.width,bitmap.height,rotation,m);canvas=makeCanvas();canvas.width=g.width;canvas.height=g.height;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,g.width,g.height);ctx.scale(g.width/g.w,g.height/g.h);ctx.translate(g.rw/2-g.x,g.rh/2-g.y);ctx.rotate(rotation*Math.PI/180);ctx.drawImage(bitmap,-bitmap.width/2,-bitmap.height/2);const blob=await Promise.race([new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Crop encoding failed.')),'image/jpeg',0.95)),cancel]);active();if(blob.size>15e6)throw Error('Recognition crop is too large.');return {file:new File([blob],'recognition-region.jpg',{type:'image/jpeg'}),rotation:0};}finally{stopped=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);bitmap?.close();if(canvas)canvas.width=canvas.height=1;}
}
