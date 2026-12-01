// Build from the published ExcelJS source, never its prebuilt dist bundle.
import browserify from 'browserify';
import {createRequire} from 'node:module';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url);
const root=process.cwd(),target=resolve(root,'public/studio/vendor/exceljs.js');
const excel=dirname(require.resolve('exceljs/package.json'));
const entry=resolve(excel,'lib/exceljs.bare.js');
const lock=JSON.parse(await readFile('package-lock.json','utf8')).packages;
if(lock['node_modules/exceljs']?.version!=='4.4.0')throw Error('Unexpected ExcelJS release');
const files=new Set();
const bundler=browserify(entry,{standalone:'ExcelJS',debug:false});
bundler.on('file',p=>files.add(resolve(p)));
const bytes=await new Promise((ok,no)=>bundler.bundle((e,b)=>e?no(e):ok(b)));
const versions=new Map(),inventory=[];
for(const file of [...files].sort()){
 const rel=relative(root,file).split(sep).join('/');
 if(rel.startsWith('../')||rel.includes('/exceljs/dist/'))throw Error('Unapproved ExcelJS browser input: '+rel);
 let dir=dirname(file),pkg;
 while(dir.startsWith(root+sep)){
  try{const v=JSON.parse(await readFile(resolve(dir,'package.json'),'utf8'));if(v.name&&v.version){pkg=v;break}}catch{}
  const parent=dirname(dir);if(parent===dir)break;dir=parent;
 }
 if(!pkg)throw Error('Untracked browser input: '+rel);
 const key=relative(root,dir).split(sep).join('/');
 if(lock[key]?.version!==pkg.version)throw Error('Browser input version differs from lock: '+key);
 versions.set(key,{name:pkg.name,version:pkg.version,integrity:lock[key].integrity||null});
 inventory.push({path:rel,sha256:createHash('sha256').update(await readFile(file)).digest('hex')});
}
const uuid=[...versions.values()].filter(v=>v.name==='uuid');
if(!uuid.length||uuid.some(v=>v.version!=='11.1.1'))throw Error('Expected actual patched UUID browser inputs');
const digest=createHash('sha256').update(bytes).digest('hex');
await mkdir(dirname(target),{recursive:true});
await writeFile(target,bytes);
await mkdir('build-reports',{recursive:true});
await writeFile('build-reports/exceljs-bundle.json',JSON.stringify({scope:'Actual Browserify source inputs; lock versions and file hashes, not independent security certification',entry:relative(root,entry),sha256:digest,bytes:bytes.length,uuid,packages:[...versions.values()],files:inventory},null,2)+'\n');
console.log('ExcelJS source bundle:',bytes.length,'bytes; UUID',uuid.map(v=>v.version).join(','),'; SHA-256',digest);
