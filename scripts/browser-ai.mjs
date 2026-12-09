import {access,cp,mkdir,rm,readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
// Independently package optional runtimes; never leave stale or partial assets.
export async function packageBrowserAI(root=process.cwd(),log=console){
 const source=join(root,'node_modules/@huggingface/transformers/dist'), target=join(root,'public/image-local/vendor');
 const restore=join(root,'public/image-local/restore-vendor'), ort=join(root,'node_modules/onnxruntime-web/dist');
 const required=['ort.wasm.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm'];
 await Promise.all([rm(target,{recursive:true,force:true}),rm(restore,{recursive:true,force:true})]);
 const exists=async p=>{try{await access(p);return true}catch(e){if(e.code==='ENOENT')return false;throw e}};
 const result={transformers:false,restoration:false};
 let lock=null;
 try{lock=JSON.parse(await readFile(join(root,'package-lock.json'),'utf8')).packages;}catch(e){if(e.code!=='ENOENT')throw e;}
 const tf=lock?.['node_modules/@huggingface/transformers'];
 const ortKey='node_modules/@huggingface/transformers/node_modules/onnxruntime-web';
 const matching=lock?.[ortKey];
 const modern=tf?.version?.startsWith('4.');
 const companions=['ort-wasm-simd-threaded.asyncify.mjs','ort-wasm-simd-threaded.asyncify.wasm'];
 async function copyMatchingWasm(){
  if(!modern)return;
  if(!matching||matching.version!==tf.dependencies?.['onnxruntime-web'])throw Error('Missing exact Transformers ONNX runtime in lockfile; do not substitute restoration runtime');
  const dist=join(root,ortKey,'dist');
  if(!(await Promise.all(companions.map(f=>exists(join(dist,f))))).every(Boolean))throw Error('Incomplete matching ONNX asyncify runtime; run audit/ci_transformers_distribution.py after npm ci');
  for(const f of await readdir(dist)){if(/^ort-wasm-[A-Za-z0-9._-]+\.(mjs|wasm)$/.test(f))await cp(join(dist,f),join(target,f));}
  log.log('Packaged matching Transformers ONNX WASM runtime '+matching.version);
 }
 const browserFile=await exists(join(source,'transformers.min.js'))?'transformers.min.js':'transformers.web.min.js';
 if(await exists(join(source,browserFile))){
  try{await mkdir(target,{recursive:true});await cp(source,target,{recursive:true,filter:p=>!p.endsWith('.map')});if(browserFile!=='transformers.min.js')await cp(join(source,browserFile),join(target,'transformers.min.js'));await copyMatchingWasm();result.transformers=true;log.log('Browser AI runtime copied.');}
  catch(e){await rm(target,{recursive:true,force:true});throw e;}
 }else log.warn('Optional Transformers runtime unavailable.');
 if((await Promise.all(required.map(f=>exists(join(ort,f))))).every(Boolean)){
  try{await mkdir(restore,{recursive:true});for(const f of required)await cp(join(ort,f),join(restore,f));result.restoration=true;log.log('Restoration runtime copied.');}
  catch(e){await rm(restore,{recursive:true,force:true});throw e;}
 }else log.warn('Optional restoration runtime incomplete or unavailable.');
 return result;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await packageBrowserAI();
