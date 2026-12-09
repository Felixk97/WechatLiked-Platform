import {test} from 'node:test';import assert from 'node:assert/strict';
import {VISION_REQUIRED} from '../public/sample-tally/vision-core.mjs';import {validateCacheEntries,loadVisionCache} from '../public/sample-tally/vision-cache.mjs';
const files=()=>VISION_REQUIRED.map(path=>({path,file:new Blob(['model fixture'])}));
test('cache accepts only bounded allowlisted model blobs',()=>{const f=files();assert.equal(validateCacheEntries(f).files.length,f.length);assert.throws(()=>validateCacheEntries([...f,{path:'patient.jpg',file:new Blob(['image'])}]));assert.throws(()=>validateCacheEntries(f.slice(1)));assert.throws(()=>validateCacheEntries([...f,f[0]]));assert.throws(()=>validateCacheEntries(f.map(e=>({...e,file:{size:1}}))));});
test('unavailable browser storage reports controlled error',async()=>{if(!globalThis.indexedDB)await assert.rejects(loadVisionCache(),/storage is unavailable/);});
import {modelProvenance} from '../public/sample-tally/vision-cache.mjs';
test('download revision is strictly validated and legacy folder cache remains readable',()=>{assert.deepEqual(modelProvenance(),{source:'local folder or legacy cache',revision:null});assert.deepEqual(modelProvenance('a'.repeat(40)),{source:'public download',revision:'a'.repeat(40)});assert.throws(()=>modelProvenance('main'));assert.throws(()=>modelProvenance({revision:'a'.repeat(40)}));});
