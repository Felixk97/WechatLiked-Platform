import {parseVisionRows} from './vision-core.mjs';
export const MAX_VISION_PHOTOS=5;
// One worker and one fictional test per batch. No partial results are published.
export function runPhotoVision(files,{file=null,rotation=0,photos=null,signal,report=()=>{},workerFactory=()=>new Worker(new URL('./vision-worker.mjs',import.meta.url),{type:'module'})}={}){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(Error('Vision cancelled.'));return;}
  const queue=photos??(file?[{file,rotation}]:[]);
  if(!Array.isArray(queue)||queue.length>MAX_VISION_PHOTOS||queue.some(p=>!p?.file||![0,90,180,270].includes(p.rotation))){reject(Error('Select up to five valid photos.'));return;}
  let worker,timer,done=false,prepared=false,index=0;const rows=[];
  const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);worker?.terminate();error?reject(error):resolve(result);};
  const abort=()=>finish(Error('Vision cancelled.'));
  const limit=()=>{clearTimeout(timer);timer=setTimeout(()=>finish(Error('Local vision timed out. Use OCR or a faster device.')),prepared?180000:360000);};
  const send=()=>{limit();const p=queue[index];report(`Recognising photo ${index+1} of ${queue.length}…`);worker.postMessage({type:'read',file:p.file,rotation:p.rotation});};
  try{worker=workerFactory();signal?.addEventListener('abort',abort,{once:true});worker.onerror=()=>finish(Error('Local vision worker unavailable.'));worker.onmessageerror=()=>finish(Error('Local vision result unavailable.'));worker.onmessage=({data})=>{if(done)return;try{if(data.type==='progress'){report((prepared&&queue.length>1?`Photo ${index+1}/${queue.length}: `:'')+String(data.text).slice(0,150));return;}if(data.type==='error')return finish(Error(String(data.text)));if(data.type==='ready'&&!prepared){prepared=true;if(!queue.length)return finish(null,{tested:true});send();return;}if(data.type==='result'&&prepared&&index<queue.length){const page=parseVisionRows(JSON.stringify(data.rows.map(r=>({name:r.n,barcode:r.b}))));rows.push(...page);if(rows.length>1000||rows.map(r=>r.n+'\t'+r.b).join('\n').length>200000)throw Error('Combined recognition exceeds review limits.');index++;if(index===queue.length)return finish(null,{tested:true,rows});send();return;}finish(Error('Unexpected local vision response.'));}catch(e){finish(Error(e.message==='Combined recognition exceeds review limits.'?e.message:'Invalid local vision output.'));}};limit();worker.postMessage({type:'prepare',files});}catch{finish(Error('Cannot start local vision worker.'));}
 });
}
