// Build ExcelJS from its published source, with the existing locked esbuild engine.
// Use Browserify's locked browser-compatible Node shims, not Browserify's parser.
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
const shims=require('browserify/lib/builtins.js');
const nodeModules=new Set(builtinModules.map(s=>s.replace(/^node:/,'')));
const inject=resolve(root,'scripts/.exceljs-browser-inject.mjs');
const generated='import {Buffer} from "buffer";import process from "process";import {setImmediate,clearImmediate} from "timers";export {Buffer,process,setImmediate,clearImmediate};\n';
await writeFile(inject,generated);
try{
 const result=await build({
   absWorkingDir:root,entryPoints:[entry],bundle:true,platform:'browser',format:'iife',
   globalName:'ExcelJS',target:['es2020'],minify:true,metafile:true,write:false,
   outfile:target,inject:[inject],define:{global:'globalThis','process.env.NODE_ENV':'"production"'},
   logLevel:'silent',
   plugins:[{name:'locked-node-browser-shims',setup(b){
     b.onResolve({filter:/^(node:)?[A-Za-z_][A-Za-z0-9_/-]*$/},args=>{
       const id=args.path.replace(/^node:/,'');
       if(id==='process')return {path:shims._process};
       if(!nodeModules.has(id)&&!args.path.startsWith('node:'))return;
       if(!shims[id])return {errors:[{text:'No locked browser shim for '+id}]};
       return {path:shims[id]};
     });
   }}]
 });
 const versions=new Map(),inventory=[];
 for(const [file,info] of Object.entries(result.metafile.inputs).sort(([a],[b])=>a.localeCompare(b))){
   const full=resolve(root,file),rel=relative(root,full).split(sep).join('/');
   if(full===inject){
     inventory.push({path:rel,generated:true,sha256:createHash('sha256').update(generated).digest('hex')});continue;
   }
   if(rel.startsWith('../')||rel.includes('/exceljs/dist/'))throw Error('Unapproved ExcelJS browser input: '+rel);
   let dir=dirname(full),pkg;
   while(dir.startsWith(root+sep)){
     try{const v=JSON.parse(await readFile(resolve(dir,'package.json'),'utf8'));if(v.name&&v.version){pkg=v;break}}catch{}
     const parent=dirname(dir);if(parent===dir)break;dir=parent;
   }
   if(!pkg)throw Error('Untracked browser input: '+rel);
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
 await writeFile('build-reports/exceljs-bundle.json',JSON.stringify({scope:'Actual esbuild input inventory using locked Browserify compatibility shims; not independent certification',entry:relative(root,entry),sha256:digest,bytes:bytes.length,uuid,packages:[...versions.values()],files:inventory},null,2)+'\n');
 console.log('ExcelJS source bundle:',bytes.length,'bytes; UUID',uuid.map(v=>v.version).join(','),'; SHA-256',digest);
}catch(e){
 // Never dump esbuild or Browserify internal object graphs into the CI log.
 console.error('ExcelJS browser build failed: '+String(e.message||e).slice(0,4000));
 for(const detail of (e.errors||[]).slice(0,8))console.error(String(detail.text).slice(0,500),detail.location?.file||'',detail.location?.line||'');
 throw new Error('ExcelJS source bundle verification failed');
}finally{await unlink(inject).catch(()=>{});}
