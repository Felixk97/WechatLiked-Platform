import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,access,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join,dirname} from 'node:path';
import {packageBrowserAI} from '../scripts/browser-ai.mjs';
const silent={log(){},warn(){}};
const ort='node_modules/onnxruntime-web/dist/',trans='node_modules/@huggingface/transformers/dist/',out='public/image-local/';
const files=['ort.wasm.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm'];
async function fixture(t){const root=await mkdtemp(join(tmpdir(),'lc-ai-build-'));t.after(()=>rm(root,{recursive:true,force:true}));return {root,put:async p=>{const full=join(root,p);await mkdir(dirname(full),{recursive:true});await writeFile(full,p)},exists:async p=>access(join(root,p)).then(()=>true,()=>false)}}
test('restoration is packaged independently of missing Transformers runtime',async t=>{const f=await fixture(t);for(const file of files)await f.put(ort+file);assert.deepEqual(await packageBrowserAI(f.root,silent),{transformers:false,restoration:true});assert.equal(await readFile(join(f.root,out+'restore-vendor/'+files[2]),'utf8'),ort+files[2]);});
test('partial optional runtime and stale previous builds cannot be published',async t=>{const f=await fixture(t);await f.put(out+'vendor/stale.js');await f.put(out+'restore-vendor/stale.wasm');await f.put(ort+files[0]);assert.deepEqual(await packageBrowserAI(f.root,silent),{transformers:false,restoration:false});assert.equal(await f.exists(out+'vendor'),false);assert.equal(await f.exists(out+'restore-vendor'),false);});
test('complete runtimes both copied and sourcemaps omitted',async t=>{const f=await fixture(t);for(const file of files)await f.put(ort+file);await f.put(trans+'transformers.min.js');await f.put(trans+'transformers.min.js.map');assert.deepEqual(await packageBrowserAI(f.root,silent),{transformers:true,restoration:true});assert.equal(await f.exists(out+'vendor/transformers.min.js'),true);assert.equal(await f.exists(out+'vendor/transformers.min.js.map'),false);});

test('Transformers 4 uses its exact nested asyncify pair; NAFNet keeps root runtime',async t=>{
 const f=await fixture(t);
 const key='node_modules/@huggingface/transformers/node_modules/onnxruntime-web';
 const version='1.31.0-dev.20260914-8d85527a0';
 await writeFile(join(f.root,'package-lock.json'),JSON.stringify({packages:{'node_modules/@huggingface/transformers':{version:'4.3.2',dependencies:{'onnxruntime-web':version}},[key]:{version}}}));
 await f.put(trans+'transformers.web.min.js');
 for(const file of files)await f.put(ort+file);
 const pair=['ort-wasm-simd-threaded.asyncify.mjs','ort-wasm-simd-threaded.asyncify.wasm'];
 await f.put(key+'/dist/'+pair[0]);
 await assert.rejects(packageBrowserAI(f.root,silent),/Incomplete matching ONNX/);
 assert.equal(await f.exists(out+'vendor'),false);
 await f.put(key+'/dist/'+pair[1]);
 assert.deepEqual(await packageBrowserAI(f.root,silent),{transformers:true,restoration:true});
 for(const file of pair)assert.equal(await readFile(join(f.root,out+'vendor/'+file),'utf8'),key+'/dist/'+file);
 assert.equal(await readFile(join(f.root,out+'restore-vendor/'+files[2]),'utf8'),ort+files[2]);
});
