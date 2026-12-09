// Revision-pinned public software only. A partial Blob is never usable model data.
import {streamSHA256} from '../sample-tally/stream-sha256.mjs';
const strong=t=>typeof t==='string'&&/^"[^"\r\n]+"$/.test(t), TTL=7*86400000, STEP=8*1048576;
export async function recoverPartial(store,{revision,path,cap,signal}){
 if(!store?.loadPartial)return null;
 try{const p=await store.loadPartial();if(!p)return null;
 if(p.revision===revision&&p.path===path&&Number.isFinite(p.updated)&&Date.now()>=p.updated&&Date.now()-p.updated<TTL&&p.blob instanceof Blob&&p.blob.size>0&&Number.isSafeInteger(p.total)&&p.total>p.blob.size&&p.total<=cap&&strong(p.etag)&&await streamSHA256(p.blob,{signal})===p.sha256)return p;
 await store.clearPartial();}catch{signal?.throwIfAborted();}return null;
}
export async function downloadRangeFile({get,url,revision,path,cap,signal,store,report=()=>{},allowedHost}){
 let p=await recoverPartial(store,{revision,path,cap,signal});let chunks=p?[p.blob]:[],size=p?.blob.size??0,total=p?.total??0,etag=p?.etag??'',saved=size;
 const reset=async()=>{chunks=[];size=0;total=0;etag='';saved=0;try{await store?.clearPartial?.();}catch{}};
 const persist=async()=>{if(!store?.savePartial||!strong(etag)||!total||size<=saved||size>=total)return;try{const blob=new Blob(chunks),sha256=await streamSHA256(blob);await store.savePartial({revision,path,total,etag,blob,sha256,updated:Date.now()});saved=size;}catch{}};
 for(let attempt=0;attempt<3;attempt++){
  let reader,response,resume=false;try{signal?.throwIfAborted();resume=size>0&&strong(etag)&&total>size;
   if(!resume&&size)await reset();
   response=await get(url,resume?{Range:`bytes=${size}-`,'If-Range':etag}:undefined);
   if(response.type==='opaque'||!allowedHost(response.url))throw Error('Model download unavailable or unexpected host.');
   const h=response.headers,len=Number(h.get('content-length')),encoding=h.get('content-encoding');
   if(response.status===206&&resume){const m=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(h.get('content-range')||'');if(!m||Number(m[1])!==size||Number(m[2])!==total-1||Number(m[3])!==total||h.get('etag')!==etag||encoding&&encoding!=='identity'||len&&len!==total-size){await reset();const e=Error('Invalid partial model response.');e.retryable=true;throw e;}}
   else if(response.status===200){await reset();if(len>cap)throw Error('Model file exceeds allowed size.');const tag=h.get('etag');if(strong(tag)&&Number.isSafeInteger(len)&&len>0&&(!encoding||encoding==='identity')){etag=tag;total=len;}else if(len>0&&(encoding==='identity'||(!encoding&&response.type!=='cors')))total=len;}
   else if(response.status===416&&resume){await reset();const e=Error('Saved range unavailable.');e.retryable=true;throw e;}
   else{const e=Error(response.status===206?'Unexpected partial model response.':'Model download unavailable.');e.retryable=[429,502,503,504].includes(response.status);throw e;}
   reader=response.body?.getReader();if(!reader)throw Error('Streaming downloads unavailable in this browser.');
   while(true){signal?.throwIfAborted();const {done,value}=await reader.read();if(done)break;if(size+value.byteLength>cap||total&&size+value.byteLength>total){await reset();throw Error('Model file exceeds allowed size.');}chunks.push(value);size+=value.byteLength;report({bytes:size,expected:total||null});if(size-saved>=Math.max(STEP,saved))await persist();}
   signal?.throwIfAborted();if(!size||total&&size!==total){const e=Error('Incomplete model file.');e.retryable=true;throw e;}
   const blob=new Blob(chunks);try{await store?.clearPartial?.();}catch{}return blob;
  }catch(e){await persist();signal?.throwIfAborted();if(resume&&!response&&e instanceof TypeError&&attempt<2){/* CORS/If-Range may be unsupported. Try a full request; retain disk checkpoint until a response arrives. */chunks=[];size=0;total=0;etag='';saved=0;}if(attempt===2||!(e instanceof TypeError||e.retryable))throw e;report({retry:attempt+2,bytes:size});}
  finally{if(reader){await reader.cancel().catch(()=>{});reader.releaseLock();}else await response?.body?.cancel().catch(()=>{});}
 }
}
