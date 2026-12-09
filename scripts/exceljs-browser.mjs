// Build ExcelJS from its published source, with the existing locked esbuild engine.
// Use only the locked browser shims actually needed by ExcelJS; exclude the full crypto-browserify dependency graph.
import {build} from 'esbuild';
import {createRequire,builtinModules} from 'node:module';
import {readFile,writeFile,mkdir,unlink} from 'node:fs/promises';
import {resolve,dirname,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url);
const root=process.cwd(),target=resolve(root,'public/studio/vendor/exceljs.js');
const excel=dirname(require.resolve('exceljs/package.json'));
const entry=resolve(excel,'lib/exceljs.bare.js');
const lock=JSON.parse(await readFile('package-lock.json','utf8')).packages;
if(lock['node_modules/exceljs']?.version!=='4.4.0')throw Error('Unexpected ExcelJS release');
const shims={
 buffer:require.resolve('buffer/'),
 events:require.resolve('events/'),
 stream:require.resolve('stream-browserify'),
 string_decoder:require.resolve('string_decoder/'),
 util:require.resolve('util/'),
 _process:require.resolve('process/browser.js'),
};
const deniedPackages=new Set(['browserify','crypto-browserify','browserify-sign','create-ecdh','elliptic']);
for(const key of Object.keys(lock)){
 if(deniedPackages.has(key.split('/').at(-1)))throw Error('Unwanted dependency still present in lock: '+key);
}
const nodeModules=new Set(builtinModules.map(s=>s.replace(/^node:/,'')));
// Separate injection modules to avoid circular initialization through timer,
// process and buffer shims. setImmediate is a task, not a promise microtask.
const timer=resolve(root,'scripts/.exceljs-browser-timers.mjs');
const buffer=resolve(root,'scripts/.exceljs-browser-buffer.mjs');
const processFile=resolve(root,'scripts/.exceljs-browser-process.mjs');
const cryptoFile=resolve(root,'scripts/.exceljs-browser-crypto.mjs');
const unavailable=resolve(root,'scripts/.exceljs-browser-unavailable.mjs');
const generated=new Map([
 [cryptoFile,`
// ExcelJS Encryptor requires only createHash, getHashes and randomBytes.
// Use the same create-hash browser implementation previously used through
// crypto-browserify, without its unrelated signing and elliptic-curve code.
import hash from 'create-hash/browser.js';
import {Buffer} from 'buffer';
const algorithms=['sha1','sha224','sha256','sha384','sha512'];
export function getHashes(){return algorithms.slice();}
export function createHash(algorithm){
 const normalized=String(algorithm).toLowerCase();
 if(!algorithms.includes(normalized))throw new Error('Unsupported worksheet hash algorithm');
 return hash(normalized);
}
export function randomBytes(size){
 if(!Number.isSafeInteger(size)||size<0||size>65536)throw new RangeError('Invalid random byte count');
 if(!globalThis.crypto?.getRandomValues)throw new Error('Secure browser randomness unavailable');
 return Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(size)));
}
`],
 [unavailable,'// Filesystem access is unavailable in browser. ExcelJS uses in-memory workbook APIs.\nexport {};\n'],
 [timer,`
// Explicit browser adapter: no global mutation, eval or dependency on Node.
export function setImmediate(fn,...args){if(typeof fn!=='function')throw new TypeError('Callback must be a function');return globalThis.setTimeout(fn,0,...args);}
export function clearImmediate(id){globalThis.clearTimeout(id);}
class Timeout {
 constructor(id,cancel){this.id=id;this.cancel=cancel;}
 close(){this.cancel(this.id);}
 ref(){return this;}
 unref(){return this;}
 hasRef(){return false;}
}
export function setTimeout(fn,ms,...args){return new Timeout(globalThis.setTimeout(fn,ms,...args),id=>globalThis.clearTimeout(id));}
export function setInterval(fn,ms,...args){return new Timeout(globalThis.setInterval(fn,ms,...args),id=>globalThis.clearInterval(id));}
export function clearTimeout(t){if(t instanceof Timeout)t.close();else globalThis.clearTimeout(t);}
export function clearInterval(t){if(t instanceof Timeout)t.close();else globalThis.clearInterval(t);}
export function enroll(item,ms){globalThis.clearTimeout(item._idleTimeoutId);item._idleTimeout=ms;}
export function unenroll(item){globalThis.clearTimeout(item._idleTimeoutId);item._idleTimeout=-1;}
export function active(item){globalThis.clearTimeout(item._idleTimeoutId);if(item._idleTimeout>=0)item._idleTimeoutId=globalThis.setTimeout(()=>{if(item._onTimeout)item._onTimeout();},item._idleTimeout);}
export const _unrefActive=active;
`],
 [buffer,'import {Buffer} from "buffer";export {Buffer};\n'],
 [processFile,'import process from "process";export {process};\n'],
]);
for(const [file,content] of generated)await writeFile(file,content);
try{
 const result=await build({
   absWorkingDir:root,entryPoints:[entry],bundle:true,platform:'browser',format:'iife',
   globalName:'ExcelJS',target:['es2020'],minify:true,metafile:true,write:false,
   outfile:target,inject:[timer,buffer,processFile],define:{global:'globalThis','process.env.NODE_ENV':'"production"'},
   logLevel:'silent',
   plugins:[{name:'locked-node-browser-shims',setup(b){
     b.onResolve({filter:/^(node:)?[A-Za-z_][A-Za-z0-9_/-]*$/},args=>{
       const id=args.path.replace(/^node:/,'');
       if(id==='process')return {path:shims._process};
       if(id==='crypto')return {path:cryptoFile};
       if(id==='fs')return {path:unavailable};
       if(id==='timers'||id==='setimmediate')return {path:timer};
       // JSZip's browser field points to a prebuilt bundle containing its own
       // old timer polyfill. Use its locked source instead; direct free timer
       // references receive the same adapter through esbuild injection.
       if(id==='jszip'){
         if(!args.importer)return {errors:[{text:'Missing JSZip importer'}]};
         const pkg=createRequire(args.importer).resolve('jszip/package.json');
         return {path:resolve(dirname(pkg),'lib/index.js')};
       }
       if(!nodeModules.has(id)&&!args.path.startsWith('node:'))return;
       if(!shims[id])return {errors:[{text:'No locked browser shim for '+id}]};
       return {path:shims[id]};
     });
   }}]
 });
 const versions=new Map(),inventory=[];
 for(const [file,info] of Object.entries(result.metafile.inputs).sort(([a],[b])=>a.localeCompare(b))){
   const full=resolve(root,file),rel=relative(root,full).split(sep).join('/');
   if(generated.has(full)){
     inventory.push({path:rel,generated:true,sha256:createHash('sha256').update(generated.get(full)).digest('hex')});continue;
   }
   if(rel.startsWith('../')||rel.includes('/exceljs/dist/')||rel.includes('/jszip/dist/')||rel.includes('/timers-browserify/')||rel.includes('/setimmediate/'))throw Error('Unapproved ExcelJS browser input: '+rel);
   let dir=dirname(full),pkg;
   while(dir.startsWith(root+sep)){
     try{const v=JSON.parse(await readFile(resolve(dir,'package.json'),'utf8'));if(v.name&&v.version){pkg=v;break}}catch{}
     const parent=dirname(dir);if(parent===dir)break;dir=parent;
   }
   if(!pkg)throw Error('Untracked browser input: '+rel);
   if(deniedPackages.has(pkg.name))throw Error('Unapproved cryptography dependency in bundle: '+pkg.name);
   const key=relative(root,dir).split(sep).join('/');
   if(lock[key]?.version!==pkg.version)throw Error('Browser input version differs from lock: '+key);
   versions.set(key,{name:pkg.name,version:pkg.version,integrity:lock[key].integrity||null});
   inventory.push({path:rel,sha256:createHash('sha256').update(await readFile(full)).digest('hex')});
 }
 const uuid=[...versions.values()].filter(v=>v.name==='uuid');
 if(!uuid.length||uuid.some(v=>v.version!=='11.1.1'))throw Error('Expected actual patched UUID browser inputs');
 const output=Object.values(result.metafile.outputs).find(x=>x.entryPoint);
 if(!output||!Object.keys(output.inputs).some(p=>/\/uuid\//.test(p)&&output.inputs[p].bytesInOutput>0))throw Error('Patched UUID code missing from output');
 const bytes=result.outputFiles.find(x=>x.path===target)?.contents;
 if(!bytes?.length)throw Error('Missing ExcelJS output');
 const digest=createHash('sha256').update(bytes).digest('hex');
 await mkdir(dirname(target),{recursive:true});
 await writeFile(target,bytes);
 await mkdir('build-reports',{recursive:true});
 await writeFile('build-reports/exceljs-bundle.json',JSON.stringify({scope:'Actual esbuild input inventory using minimal locked browser shims and native secure randomness; not independent certification',entry:relative(root,entry),sha256:digest,bytes:bytes.length,uuid,packages:[...versions.values()],files:inventory},null,2)+'\n');
 console.log('ExcelJS source bundle:',bytes.length,'bytes; UUID',uuid.map(v=>v.version).join(','),'; SHA-256',digest);
}catch(e){
 // Never dump esbuild or Browserify internal object graphs into the CI log.
 console.error('ExcelJS browser build failed: '+String(e.message||e).slice(0,4000));
 for(const detail of (e.errors||[]).slice(0,8))console.error(String(detail.text).slice(0,500),detail.location?.file||'',detail.location?.line||'');
 throw new Error('ExcelJS source bundle verification failed');
}finally{for(const file of generated.keys())await unlink(file).catch(()=>{});}
