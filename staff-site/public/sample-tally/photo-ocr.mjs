import {suggestFieldRegion,wordsFromBlocks} from './field-region.mjs';
import {PHOTO_LANGUAGES} from './photo-namelist.mjs';
import {paintRotated,PHOTO_ROTATIONS,suggestPhotoRotation} from './photo-evidence.mjs';
// Only same-origin, build-packaged OCR assets. No external recognition endpoints.
let loading;
function runtime(){if(globalThis.Tesseract?.createWorker)return Promise.resolve();return loading??=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/studio/vendor/tesseract.js';s.onload=()=>globalThis.Tesseract?.createWorker?resolve():reject(Error('Local OCR runtime unavailable.'));s.onerror=()=>reject(Error('Local OCR software unavailable. Open online after the production build.'));document.head.append(s);}).catch(e=>{loading=null;throw e;});}
export async function recognizeNamelistPhoto(file,language,{signal,report=()=>{},rotation=0,orientationOnly=false,regionOnly=false}={}){
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15e6||!file.size)throw Error('Choose a JPEG, PNG or WebP photo up to 15 MB.');
 if(!PHOTO_ROTATIONS.includes(rotation))throw Error('Invalid photo rotation.');
 if(!Object.hasOwn(PHOTO_LANGUAGES,language))throw Error('Unsupported OCR language.');
 const active=()=>{if(signal?.aborted)throw Error('Recognition cancelled.');};
 const langs=[];let worker,pending,canvas,image,url,timer,abortReject;
 const stopped=new Promise((_,reject)=>{abortReject=()=>reject(Error('Recognition cancelled.'));signal?.addEventListener('abort',abortReject,{once:true});});
 // Handle cancellation even while the runtime or language pack is loading.
 stopped.catch(()=>{});
 const bounded=(p,ms,message)=>Promise.race([p,stopped,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(timer));
 try{
  active();report('Preparing local OCR software…');await bounded(runtime(),60000,'OCR software loading timed out.');
  for(const code of PHOTO_LANGUAGES[language]){active();const module=await bounded(import('/studio/vendor/ocr-'+code+'.mjs'),60000,'OCR language loading timed out.');langs.push({code,data:module.default()});}
  active();url=URL.createObjectURL(file);image=new Image();image.src=url;await bounded(image.decode(),30000,'Photo loading timed out.');active();
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>60e6)throw Error('Invalid or oversized image. Use a smaller photo.');
  canvas=document.createElement('canvas');
  const paint=(angle,maxSide)=>paintRotated(canvas,image,image.naturalWidth,image.naturalHeight,angle,maxSide);
  // Tesseract 6 language objects carry local bytes; initialize with their codes, as in Scan Studio.
  const post=Worker.prototype.postMessage;let rejectInit;const failure=new Promise((_,reject)=>{rejectInit=reject;});
  Worker.prototype.postMessage=function(msg,...rest){if(msg?.action==='load'&&String(msg.payload?.options?.corePath).endsWith('/ocr-core.js'))pending=this;if(this===pending&&msg?.action==='initialize'&&Array.isArray(msg.payload?.langs))msg={...msg,payload:{...msg.payload,langs:msg.payload.langs.map(l=>typeof l==='string'?l:l.code)}};return post.call(this,msg,...rest);};
  try{worker=await bounded(Promise.race([failure,Tesseract.createWorker(langs,1,{workerPath:'/studio/vendor/ocr-worker.js',corePath:'/studio/vendor/ocr-core.js',workerBlobURL:true,cacheMethod:'none',errorHandler:()=>rejectInit(Error('OCR initialization failed.')),logger:m=>{if(!signal?.aborted&&Number.isFinite(m.progress))report(`OCR ${m.status}: ${Math.round(m.progress*100)}%`);}})]),60000,'OCR initialization timed out.');}finally{Worker.prototype.postMessage=post;}
  active();await bounded(worker.setParameters({preserve_interword_spaces:'1'}),15000,'OCR settings timed out.');if(orientationOnly){const trials=[];for(const angle of PHOTO_ROTATIONS){active();report(`Checking orientation ${angle}°…`);paint(angle,1400);const result=await bounded(worker.recognize(canvas),45000,'Orientation check timed out. Rotate manually.');trials.push({rotation:angle,text:result?.data?.text,confidence:result?.data?.confidence});}active();return suggestPhotoRotation(trials);}
  if(regionOnly){await bounded(worker.setParameters({tessedit_pageseg_mode:'11'}),15000,'Field OCR settings timed out.');paint(rotation,2200);const result=await bounded(worker.recognize(canvas,{}, {text:true,blocks:true}),120000,'Field detection timed out.');active();return suggestFieldRegion(wordsFromBlocks(result?.data?.blocks),canvas.width,canvas.height);}
  paint(rotation,3000);const result=await bounded(worker.recognize(canvas),120000,'Recognition timed out. Try a clearer photo.');active();const text=String(result?.data?.text||'');if(!text.trim())throw Error('No readable text found. Try a clearer photo.');if(text.length>200000)throw Error('Recognition exceeds the review limit. Split the photo.');return text;
 }finally{signal?.removeEventListener('abort',abortReject);clearTimeout(timer);if(worker)await worker.terminate().catch(()=>{});else if(pending)pending.terminate();if(canvas)canvas.width=canvas.height=1;if(image)image.src='';if(url)URL.revokeObjectURL(url);for(const l of langs)l.data.fill(0);}
}
