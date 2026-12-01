"""Package Transformers' matching nested ONNX Runtime, not the separate NAFNet runtime."""
import pathlib
def apply(root):
    def edit(name,old,new):
        p=root/name;s=p.read_text()
        if s.count(old)!=1:raise RuntimeError('Unexpected source in '+name+': '+old[:80])
        p.write_text(s.replace(old,new,1))
    edit('scripts/browser-ai.mjs','import {access,cp,mkdir,rm}', 'import {access,cp,mkdir,rm,readFile,readdir}')
    edit('scripts/browser-ai.mjs'," const result={transformers:false,restoration:false};", """ const result={transformers:false,restoration:false};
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
  for(const f of await readdir(dist)){if(/^ort-wasm-[A-Za-z0-9._-]+\\.(mjs|wasm)$/.test(f))await cp(join(dist,f),join(target,f));}
  log.log('Packaged matching Transformers ONNX WASM runtime '+matching.version);
 }""")
    edit('scripts/browser-ai.mjs',"if(browserFile!=='transformers.min.js')await cp(join(source,browserFile),join(target,'transformers.min.js'));result.transformers=true;", "if(browserFile!=='transformers.min.js')await cp(join(source,browserFile),join(target,'transformers.min.js'));await copyMatchingWasm();result.transformers=true;")
    helper=root/'audit/ci_transformers_distribution.py'
    helper.write_text(helper.read_text()+"""
# Transformers 4.x expects the asyncify pair from its own exact locked dependency.
# NAFNet deliberately retains the separate root onnxruntime-web 1.22.0.
import tarfile, re
packages=json.loads((root/'package-lock.json').read_text())['packages']
tf=packages['node_modules/@huggingface/transformers']
if tf['version'].startswith('4.'):
    key='node_modules/@huggingface/transformers/node_modules/onnxruntime-web'
    ort=packages[key]
    if ort['version']!=tf['dependencies']['onnxruntime-web']:raise RuntimeError('Transformers/ONNX runtime version mismatch')
    dest=root/key/'dist'
    required=['ort-wasm-simd-threaded.asyncify.mjs','ort-wasm-simd-threaded.asyncify.wasm']
    # Verify the exact tarball even when optional native Node dependencies failed.
    # Extract only browser wasm companions; no native code or lifecycle scripts.
    with tempfile.TemporaryDirectory() as tmp:
        result=subprocess.check_output(['npm','pack','--ignore-scripts','--json','--pack-destination',tmp,'onnxruntime-web@'+ort['version']],cwd=root,text=True)
        tar=pathlib.Path(tmp)/json.loads(result)[0]['filename']
        actual='sha512-'+base64.b64encode(hashlib.sha512(tar.read_bytes()).digest()).decode()
        if actual!=ort['integrity']:raise RuntimeError('Locked ONNX tarball integrity mismatch')
        with tarfile.open(tar,'r:gz') as archive:
            files={m.name.rsplit('/',1)[1]:m for m in archive.getmembers() if m.isfile() and re.fullmatch(r'package/dist/ort-wasm-[A-Za-z0-9._-]+\\\\.(mjs|wasm)',m.name)}
            if not all(f in files for f in required):raise RuntimeError('Locked ONNX distribution lacks asyncify companions: '+str(sorted(files)))
            dest.mkdir(parents=True,exist_ok=True)
            for name,member in files.items():
                with archive.extractfile(member) as data, (dest/name).open('wb') as out:
                    import shutil
                    shutil.copyfileobj(data,out)
    print('Verified exact Transformers ONNX runtime '+ort['version']+'; asyncify companions present')
""")
    edit('audit/complete_verification.py',"        absent=[f for f in required if not (root/f).is_file() or not (root/f).stat().st_size];", """        locked=json.loads((root/'package-lock.json').read_text())['packages']
        if locked['node_modules/@huggingface/transformers']['version'].startswith('4.'):
            required.extend('public/image-local/vendor/'+f for f in ('ort-wasm-simd-threaded.asyncify.mjs','ort-wasm-simd-threaded.asyncify.wasm'))
        absent=[f for f in required if not (root/f).is_file() or not (root/f).stat().st_size];""")
    p=root/'tests/v67-ai-build.test.mjs'
    if not p.exists():
        paths=list((root/'tests').glob('v67*.test.mjs'))
        paths=[x for x in paths if 'packageBrowserAI' in x.read_text()]
        if len(paths)!=1:raise RuntimeError('Cannot locate existing AI packaging tests')
        p=paths[0]
    p.write_text(p.read_text()+"""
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
""")
