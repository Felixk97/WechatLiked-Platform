import {VISION_REQUIRED,VISION_OPTIONAL} from '../sample-tally/vision-core.mjs';
import {streamSHA256} from '../sample-tally/stream-sha256.mjs';
const DB='lc-vision-download-checkpoint-v1',STORE='software',KEY='completed',TTL=7*86400000,MIB=1048576;
export const DOWNLOAD_LOCK='lc-vision-public-download-v1';
export function checkpointStore(idb=globalThis.indexedDB){
 async function op(mode,fn){if(!idb)throw Error('Checkpoint storage unavailable.');const db=await new Promise((resolve,reject)=>{const r=idb.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onerror=()=>reject(Error('Checkpoint storage unavailable.'));r.onblocked=()=>reject(Error('Checkpoint storage blocked.'));r.onsuccess=()=>resolve(r.result);});try{return await new Promise((resolve,reject)=>{let value;const tx=db.transaction(STORE,mode);tx.oncomplete=()=>resolve(value);tx.onerror=tx.onabort=()=>reject(Error('Checkpoint storage failed.'));const r=fn(tx.objectStore(STORE));r.onsuccess=()=>value=r.result;});}finally{db.close();}}
 return {load:()=>op('readonly',s=>s.get(KEY)),save:record=>op('readwrite',s=>s.put(record,KEY)),clear:()=>op('readwrite',s=>{s.delete('partial');return s.delete(KEY)}),loadPartial:()=>op('readonly',s=>s.get('partial')),savePartial:record=>op('readwrite',s=>s.put(record,'partial')),clearPartial:()=>op('readwrite',s=>s.delete('partial'))};
}
export function checkpointInfo(record,now=Date.now()){
 if(!record||!Number.isFinite(record.updated)||now<record.updated||now-record.updated>=TTL||!/^[a-f0-9]{40}$/.test(record.revision)||!Array.isArray(record.entries)||!record.entries.length||record.entries.length>VISION_REQUIRED.length+VISION_OPTIONAL.length)return null;
 let bytes=0;const seen=new Set();for(const e of record.entries){if(!e||![...VISION_REQUIRED,...VISION_OPTIONAL].includes(e.path)||seen.has(e.path)||!(e.file instanceof Blob)||!e.file.size||e.file.size>(e.path.endsWith('.onnx')?600:20)*MIB||!/^[a-f0-9]{64}$/.test(e.sha256))return null;seen.add(e.path);bytes+=e.file.size;}return bytes<=900*MIB?{count:seen.size,bytes,revision:record.revision}:null;
}
export async function recoverCheckpoint(store,{revision,paths,signal,report=()=>{},now=Date.now()}={}){
 if(!store)return [];let record;try{record=await store.load();}catch{report({phase:'checkpoint-unavailable'});return [];}
 signal?.throwIfAborted();if(!record)return [];
 if(!checkpointInfo(record,now)||record.revision!==revision||record.entries.some((e,i)=>e.path!==paths[i])){try{await store.clear();}catch{}report({phase:'checkpoint-reset'});return [];}
 const good=[];for(const e of record.entries){signal?.throwIfAborted();report({phase:'checkpoint-verify',path:e.path});if(await streamSHA256(e.file,{signal})!==e.sha256){try{await store.clear();}catch{}report({phase:'checkpoint-reset'});return [];}if(e.path.endsWith('.json')){try{JSON.parse(await e.file.text());}catch{try{await store.clear();}catch{}return [];}}good.push(e);}return good;
}
export async function persistCheckpoint(store,revision,entries,{signal,report=()=>{}}={}){if(!store)return false;signal?.throwIfAborted();try{const next={revision,updated:Date.now(),entries};if(!checkpointInfo(next))throw Error('Invalid checkpoint.');await store.save(next);return true;}catch{report({phase:'checkpoint-unavailable'});return false;}}
