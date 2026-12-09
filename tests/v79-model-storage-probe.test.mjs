import test from 'node:test';
import assert from 'node:assert/strict';
import {probeVisionStorage} from '../public/sample-tally/vision-cache.mjs';
// Simulated transaction events; actual browser persistence is covered by a separate local browser script.
function fakeStore({corrupt=false,abort=false}={}){
 const data=new Map([['existing-model','unchanged']]);let closed=false;
 const db={close(){closed=true;},transaction(){const tx={abort(){queueMicrotask(()=>tx.onabort());},objectStore(){return {
 put(blob,key){const req={};queueMicrotask(()=>{if(abort){tx.onabort();return;}data.set(key,blob);req.onsuccess();});return req;},
 get(key){const req={};queueMicrotask(()=>{const blob=data.get(key);req.result=corrupt?new Blob(['x'.repeat(blob.size)]):blob;req.onsuccess();});return req;},
 delete(key){data.delete(key);queueMicrotask(()=>tx.oncomplete());}
 };}};return tx;}};
 return {data,get closed(){return closed;},indexedDB:{open(){const req={result:db};queueMicrotask(()=>req.onsuccess());return req;}}};
}
for(const [name,opts,success] of [['round trip',{},true],['same-length content corruption',{corrupt:true},false],['transaction abort',{abort:true},false]])test(`software storage probe: ${name}`,async()=>{const fake=fakeStore(opts);const old=globalThis.indexedDB;globalThis.indexedDB=fake.indexedDB;try{if(success)assert.equal(await probeVisionStorage(),true);else await assert.rejects(probeVisionStorage());assert.deepEqual([...fake.data],[['existing-model','unchanged']]);assert.equal(fake.closed,true);}finally{if(old===undefined)delete globalThis.indexedDB;else globalThis.indexedDB=old;}});
