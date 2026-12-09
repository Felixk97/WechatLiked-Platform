// Cache only complete model weights, never images, masks, credentials or inference results.
export const RESTORE_CACHE='lifecare-nafnet-weights-v1';
export const RESTORE_URL='https://huggingface.co/opencv/deblurring_nafnet/resolve/main/deblurring_nafnet_2025may.onnx';
import {MODELS} from './local-core.mjs';
const repositories=new Set([...Object.values(MODELS).map(x=>x.id),'Xenova/sam-vit-base','opencv/deblurring_nafnet']);
export function isModelWeightURL(value){try{const u=new URL(value);const p=u.pathname.split('/');return u.origin==='https://huggingface.co'&&!u.search&&!u.hash&&!u.username&&!u.password&&repositories.has(p.slice(1,3).join('/'))&&p[3]==='resolve'&&/^[A-Za-z0-9._-]+$/.test(p[4])&&p.length>=6&&p.slice(5).every(x=>/^[A-Za-z0-9._-]+$/.test(x)&&x!=='.'&&x!=='..')&&/\.onnx(?:_data(?:_\d+)?)?$/.test(p.at(-1));}catch{return false;}}
const MAX=256*1024*1024, TTL=30*86400000, PART_TTL=86400000, CHECKPOINT=32*1024*1024;
// Partial data lives under a separate key; it can never be returned as usable weights.
export const PARTIAL_KEY=RESTORE_URL+'?lifecare-partial-v1';
function joinChunks(chunks,size){if(chunks.length===1&&chunks[0].byteLength===size&&chunks[0].byteOffset===0&&chunks[0].buffer.byteLength===size)return chunks[0];const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return bytes;}
const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
// Validate declared length before allocating; reject short/oversized cached streams.
export async function readCachedModel(response,expected,maxBytes){
 let reader;
 try{
  if(!Number.isSafeInteger(expected)||expected<1||expected>maxBytes)throw Error('Invalid cached model size');
  reader=response.body?.getReader();if(!reader)throw Error('Cached model stream unavailable');
  const bytes=new Uint8Array(expected);let offset=0;
  for(;;){const {done,value}=await reader.read();if(done)break;if(value.byteLength>expected-offset)throw Error('Cached model size mismatch');bytes.set(value,offset);offset+=value.byteLength;}
  if(offset!==expected)throw Error('Cached model size mismatch');return bytes.buffer;
 }finally{if(reader){try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}else if(response.body&&!response.body.locked){try{void response.body.cancel().catch(()=>{});}catch{}}}
}
export async function cachedRestoreModel(options={}){const url=options.url??RESTORE_URL;if(!isModelWeightURL(url))throw Error("Unsupported model weight URL");const locks=options.locks??globalThis.navigator?.locks;const run=()=>downloadModel(options);return locks?.request?locks.request("lifecare-model:"+url,{mode:"exclusive"},run):run();}
async function downloadModel({storage=globalThis.caches,fetcher=fetch,progress=()=>{},clock=Date.now,url=RESTORE_URL,maxBytes=MAX}={}){
 if(!isModelWeightURL(url))throw Error("Unsupported model weight URL");
 const partialKey=url+"?lifecare-partial-v1";
 let cache;try{cache=await storage?.open(RESTORE_CACHE);const hit=await cache?.match(url);if(hit){const age=clock()-Number(hit.headers.get('x-lc-cached-at'));if(age>=0&&age<TTL){let data;try{data=await readCachedModel(hit,Number(hit.headers.get('x-lc-model-size')),maxBytes)}catch{}if(data&&hit.headers.get('x-lc-model-sha256')===await digest(data)){progress('Using cached model weights…');try{await cache.delete(partialKey)}catch{}return data;}}if(hit.body&&!hit.body.locked&&!hit.bodyUsed){try{void hit.body.cancel().catch(()=>{})}catch{}}await cache.delete(url);}}catch{cache=null;}
 let chunks=[],size=0,total=0,etag='',resumable=false,saved=0;
 const discardPartial=async()=>{saved=0;try{await cache?.delete(partialKey)}catch{}};
 const checkpoint=async()=>{if(!cache||!resumable||!size||size>=total)return;try{const bytes=joinChunks(chunks,size);await cache.put(partialKey,new Response(bytes,{headers:{'content-type':'application/octet-stream','x-lc-cached-at':String(clock()),'x-lc-model-size':String(size),'x-lc-model-total':String(total),'x-lc-model-etag':etag,'x-lc-model-sha256':await digest(bytes)}}));saved=size;}catch{}};
 try{const partial=await cache?.match(partialKey);if(partial){const h=partial.headers,age=clock()-Number(h.get('x-lc-cached-at')),n=Number(h.get('x-lc-model-size')),t=Number(h.get('x-lc-model-total')),tag=h.get('x-lc-model-etag')||'';
  if(age>=0&&age<PART_TTL&&Number.isInteger(n)&&Number.isInteger(t)&&n>0&&n<t&&t<=maxBytes&&/^"[^"\r\n]+"$/.test(tag)){const data=await readCachedModel(partial,n,maxBytes);if(data.byteLength===n&&await digest(data)===h.get('x-lc-model-sha256')){chunks=[new Uint8Array(data)];size=n;total=t;etag=tag;resumable=true;saved=n;progress('Resuming saved model download…');}}
  if(!resumable){if(partial.body&&!partial.body.locked&&!partial.bodyUsed){try{void partial.body.cancel().catch(()=>{})}catch{}}await discardPartial();}}}
 catch{await discardPartial();}
 for(let attempt=0;attempt<3;attempt++){
  const resume=resumable&&size>0&&size<total;
  if(!resume){chunks=[];size=0;total=0;etag='';resumable=false;await discardPartial();}
  let r,reader;
  try{
   r=await fetcher(url,{credentials:'omit',referrerPolicy:'no-referrer',...(resume?{headers:{Range:`bytes=${size}-`,'If-Range':etag}}:{})});
   if(resume&&r.status===416){resumable=false;void r.body?.cancel().catch(()=>{});throw Error('Network error: saved range no longer available');}
   if(!r.ok)throw Error('HTTP '+r.status+' downloading restoration model');
   const len=Number(r.headers.get('content-length'))||0,encoding=r.headers.get('content-encoding');
   if(resume&&r.status===206){const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get('content-range')||'');if(!match||Number(match[1])!==size||Number(match[2])!==total-1||Number(match[3])!==total||r.headers.get('etag')!==etag||encoding&&encoding!=='identity'){resumable=false;void r.body?.cancel().catch(()=>{});throw Error('Network error: invalid partial model response');}}
   else if(r.status===200){await discardPartial();chunks=[];size=0;total=encoding&&encoding!=='identity'?0:len;etag=r.headers.get('etag')||'';resumable=total>0&&/^"[^"\r\n]+"$/.test(etag)&&(!encoding||encoding==='identity');}
   else{resumable=false;void r.body?.cancel().catch(()=>{});throw Error('Network error: unexpected model response');}
   if(total>maxBytes||len>maxBytes)throw Error('Restoration model exceeds device download limit');
   reader=r.body?.getReader();if(!reader)throw Error('Model download stream unavailable');
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes||total&&size>total){void reader.cancel().catch(()=>{});throw Error('Restoration model exceeds device download limit');}chunks.push(value);if(resumable&&size-saved>=Math.max(CHECKPOINT,saved)&&size<total)await checkpoint();progress(total?`Downloading model weights: ${Math.min(100,Math.round(size/total*100))}%`:`Downloading model weights: ${(size/1048576).toFixed(1)} MB`);}
   if(!size||(total&&size!==total))throw Error('Network error: incomplete model download');
   break;
  }catch(e){if(resumable&&size<total&&size>saved)await checkpoint();else if(!resumable||size>=total)await discardPartial();if(attempt===2||!/network|fetch|terminated|connection|timed out|HTTP (429|502|503|504)/i.test(String(e.message)))throw e;progress(resumable&&size? 'Download interrupted; attempting to resume…':'Download interrupted; restarting safely…');}
  finally{if(reader){try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}else if(r?.body&&!r.body.locked){try{void r.body.cancel().catch(()=>{});}catch{}}}
 }
 const bytes=joinChunks(chunks,size);chunks=[];
 // Cache write is best effort: browser quota or private mode must not break processing.
 try{await cache?.put(url,new Response(bytes,{headers:{'content-type':'application/octet-stream','x-lc-cached-at':String(clock()),'x-lc-model-size':String(bytes.byteLength),'x-lc-model-sha256':await digest(bytes)}}));}catch{}
 await discardPartial();
 return bytes.buffer;
}
export async function clearRestoreCache(storage=globalThis.caches){if(!storage)throw Error('Browser cache storage unavailable');return storage.delete(RESTORE_CACHE);}

// Only these AI model caches, not offline software or clinical workspaces.
export const MODEL_CACHES=Object.freeze([RESTORE_CACHE,'transformers-cache']);
export async function modelCacheSummary(storage=globalThis.caches){if(!storage)throw Error('Browser cache unavailable');const names=await storage.keys();return Promise.all(MODEL_CACHES.filter(n=>names.includes(n)).map(async name=>({name,entries:(await (await storage.open(name)).keys()).length})));}
export async function clearAllModelCaches(storage=globalThis.caches){if(!storage)throw Error('Browser cache unavailable');const names=await storage.keys();return (await Promise.all(MODEL_CACHES.filter(n=>names.includes(n)).map(n=>storage.delete(n)))).filter(Boolean).length;}

export async function inspectModelStorage({storage=globalThis.caches,estimate=()=>globalThis.navigator?.storage?.estimate?.(),clock=Date.now}={}){
 if(!storage)throw Error('Browser cache unavailable');
 const names=await storage.keys(),models=[];
 for(const name of MODEL_CACHES.filter(n=>names.includes(n))){
  const cache=await storage.open(name),keys=await cache.keys();let bytes=0,unknown=0,partial=0,expired=0;
  for(const key of keys){
   const response=await cache.match(key);if(!response){unknown++;continue;}
   const url=typeof key==='string'?key:key.url,isPartial=name===RESTORE_CACHE&&url.endsWith("?lifecare-partial-v1");
   if(isPartial)partial++;
   const h=response.headers,raw=name===RESTORE_CACHE?h.get('x-lc-model-size'):h.get('content-length'),size=Number(raw);
   if(raw!==null&&Number.isSafeInteger(size)&&size>=0)bytes+=size;else unknown++;
   if(name===RESTORE_CACHE){const timestamp=Number(h.get('x-lc-cached-at')),age=clock()-timestamp;if(!timestamp||age<0||age>=(isPartial?PART_TTL:TTL))expired++;}
  }
  models.push({name,entries:keys.length,knownBytes:bytes,unknown,partial,expired});
 }
 let usage=null,quota=null;try{const e=await estimate();if(Number.isFinite(e?.usage)&&e.usage>=0)usage=e.usage;if(Number.isFinite(e?.quota)&&e.quota>0)quota=e.quota;}catch{}
 return {models,usage,quota,lowSpace:usage!==null&&quota!==null&&quota-usage<512*1024*1024};
}

// Explicit cleanup, limited to the two known restoration keys. Never delete offline tools.
export async function pruneExpiredRestoreModels({storage=globalThis.caches,clock=Date.now}={}){
 if(!storage)throw Error('Browser cache unavailable');
 if(!(await storage.keys()).includes(RESTORE_CACHE))return 0;
 const cache=await storage.open(RESTORE_CACHE);let removed=0;
 for(const key of [...new Set([RESTORE_URL,PARTIAL_KEY,...(cache.keys?await cache.keys():[]).map(k=>typeof k==='string'?k:k.url).filter(k=>isModelWeightURL(k.replace(/\?lifecare-partial-v1$/,'')))])]){const hit=await cache.match(key);if(!hit)continue;const stamp=Number(hit.headers.get('x-lc-cached-at'));if(Number.isSafeInteger(stamp)&&stamp>0&&clock()-stamp>=(key.endsWith("?lifecare-partial-v1")?PART_TTL:TTL)){if(await cache.delete(key))removed++;}}
 return removed;
}

// Transformers.js 3.8 custom Cache API: remote model weights use the validated
// checkpoint downloader; small configuration files keep the normal cache.
export function resumableTransformerCache({storage=globalThis.caches,fetcher=fetch,progress=()=>{}}={}){
 const inflight=new Map();
 return {async match(key){
  if(isModelWeightURL(key)){
   if(!inflight.has(key))inflight.set(key,cachedRestoreModel({storage,fetcher,progress,url:key,maxBytes:512*1024*1024}).finally(()=>inflight.delete(key)));
   try{const data=await inflight.get(key);return new Response(data,{headers:{'content-length':String(data.byteLength),'content-type':'application/octet-stream'}})}catch(e){if(/HTTP (404|403)/.test(e.message))return undefined;throw e;}
  }
  try{return await (await storage?.open('transformers-cache'))?.match(key)}catch{return undefined;}
 },async put(key,response){if(isModelWeightURL(key))return;try{await (await storage?.open('transformers-cache'))?.put(key,response)}catch{}}};
}
