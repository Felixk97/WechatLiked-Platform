import {streamSHA256,HASH_CHUNK} from './stream-sha256.mjs';
import {modelFiles,VISION_MODEL,VISION_DTYPE} from './vision-core.mjs';
// This store contains software weights only. No photo, recognition, event or login data.
const DB='lc-tally-vision-weights-v1', STORE='models', KEY=`${VISION_MODEL}:${VISION_DTYPE}`;
export function validateCacheEntries(entries){
 if(!Array.isArray(entries)||entries.length>20)throw Error('Invalid model cache.');
 const info=modelFiles(entries.map(e=>{
  if(!e||typeof e.path!=='string'||!(e.file instanceof Blob))throw Error('Invalid cached model file.');
  return {webkitRelativePath:'Model/'+e.path,size:e.file.size};
 }));
 if(info.files.length!==entries.length)throw Error('Unexpected model cache files.');
 const map=new Map(entries.map(e=>[e.path,e.file]));
 return {files:info.files.map(e=>({path:e.path,file:map.get(e.path)})),total:info.total};
}
async function open(){return new Promise((resolve,reject)=>{
 if(!globalThis.indexedDB)return reject(Error('Device model storage is unavailable.'));
 const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>req.result.createObjectStore(STORE);
 req.onerror=()=>reject(Error('Device model storage is unavailable.'));req.onblocked=()=>reject(Error('Close other Sample Tally tabs and retry.'));req.onsuccess=()=>resolve(req.result);
 });}
async function transact(mode,action){const db=await open();try{return await new Promise((resolve,reject)=>{
 let result;const tx=db.transaction(STORE,mode);tx.oncomplete=()=>resolve(result);tx.onabort=tx.onerror=()=>reject(Error('Model storage operation failed. Check available device storage.'));try{const req=action(tx.objectStore(STORE));req.onsuccess=()=>{result=req.result};}catch(e){tx.abort();reject(e);}
 });}finally{db.close();}}
export function modelProvenance(revision=null){if(revision===null)return {source:'local folder or legacy cache',revision:null};if(typeof revision!=='string'||! /^[a-f0-9]{40}$/.test(revision))throw Error('Invalid model revision.');return {source:'public download',revision};}
export async function saveVisionCache(entries,revision=null,checksums=null){const {files,total}=validateCacheEntries(entries);const provenance=modelProvenance(revision);await transact('readwrite',s=>s.put({files,revision:provenance.revision,checksums:validateModelChecksums(files,checksums)},KEY));return total;}
export async function loadVisionCache(){const record=await transact('readonly',s=>s.get(KEY));return record?{...validateCacheEntries(record.files),...modelProvenance(record.revision??null),checksums:validateModelChecksums(record.files,record.checksums??null)}:null;}
export async function removeVisionCache(){await transact('readwrite',s=>s.delete(KEY));}

// Local baseline, not a publisher signature. One file in memory at a time.
export function validateModelChecksums(files,checksums){
 if(checksums===null)return null;
 if(!Array.isArray(checksums)||checksums.length!==files.length)throw Error('Invalid model checksum manifest.');
 const expected=new Map(files.map(f=>[f.path,f.file.size])),seen=new Set();
 for(const c of checksums){if(!c||!expected.has(c.path)||seen.has(c.path)||c.size!==expected.get(c.path)||typeof c.sha256!=='string'||!/^[a-f0-9]{64}$/.test(c.sha256))throw Error('Invalid model checksum manifest.');seen.add(c.path);}
 return checksums.map(({path,size,sha256})=>({path,size,sha256}));
}
export async function hashModelFiles(entries,{signal,report=()=>{}}={}){
 if(!globalThis.crypto?.subtle)throw Error('SHA-256 requires a secure browser context.');
 const {files}=validateCacheEntries(entries),out=[];
 for(const [i,{path,file}] of files.entries()){signal?.throwIfAborted();report({path,index:i+1,count:files.length});const sha256=file.size>HASH_CHUNK?await streamSHA256(file,{signal,progress:(bytes,total)=>report({path,index:i+1,count:files.length,bytes,total})}):Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');signal?.throwIfAborted();out.push({path,size:file.size,sha256});}
 return out;
}
export async function verifyModelChecksums(cached,options={}){
 if(!cached?.checksums)return {status:'no-baseline',mismatches:[]};
 const expected=validateModelChecksums(cached.files,cached.checksums),actual=await hashModelFiles(cached.files,options),map=new Map(expected.map(c=>[c.path,c.sha256]));const mismatches=actual.filter(c=>map.get(c.path)!==c.sha256).map(c=>c.path);
 return {status:mismatches.length?'mismatch':'match',mismatches};
}

// Verify the exact immutable Blob snapshot that will be passed to the inference worker.
// Legacy caches can still be used after a clear warning and the existing fictional test.
export async function verifiedVisionSnapshot(cached,options={}){
 if(!cached)throw Error('No saved model. Choose a model folder and test it first.');
 options.signal?.throwIfAborted();
 const {files,total}=validateCacheEntries(cached.files),provenance=modelProvenance(cached.revision??null),checksums=validateModelChecksums(files,cached.checksums??null);
 const snapshot={files,total,...provenance,checksums};
 const result=await verifyModelChecksums(snapshot,options);
 options.signal?.throwIfAborted();
 if(result.status==='mismatch')throw Error('Saved model checksum mismatch: '+result.mismatches.join(', ')+'. Replace the saved model before using vision.');
 return {...snapshot,integrity:result.status};
}
// Preserve original download provenance and baseline for unchanged verified snapshots.
// Folder/legacy saves get a new local baseline, never a fabricated public revision.
export async function modelSaveRecord(entries,previous=null,options={}){
 const {files,total}=validateCacheEntries(entries);
 options.signal?.throwIfAborted();
 if(previous&&previous.files===entries&&previous.integrity==='match'){
  const verified=await verifiedVisionSnapshot(previous,options);
  return {files:verified.files,total:verified.total,revision:verified.revision,checksums:verified.checksums};
 }
 const checksums=await hashModelFiles(files,options);
 return {files,total,revision:null,checksums};
}

// Test the same software store in one atomic transaction, without touching saved weights.
// A failed transaction rolls back the probe; no patient input or persistent probe is retained.
export async function probeVisionStorage(){
 if(!globalThis.crypto?.subtle)throw Error('Secure browser context required.');
 const db=await open();try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),key='__lc_software_storage_probe__',expected='LifeCare local software storage probe';
  let retrieved=null;tx.oncomplete=()=>{if(!retrieved){reject(Error('Storage probe failed.'));return;}retrieved.text().then(text=>text===expected?resolve(true):reject(Error('Storage probe content mismatch.')),reject);};tx.onabort=tx.onerror=()=>reject(Error('Storage probe failed.'));
  const put=store.put(new Blob([expected]),key);put.onsuccess=()=>{const get=store.get(key);get.onsuccess=()=>{if(!(get.result instanceof Blob)||get.result.size!==expected.length){tx.abort();return;}retrieved=get.result;store.delete(key);};};
 });}finally{db.close();}
}
