import pathlib, json, hashlib, base64, tempfile, subprocess
root=pathlib.Path(__file__).resolve().parents[1]
dist=root/'node_modules/@huggingface/transformers/dist'
if any((dist/f).is_file() for f in ('transformers.min.js','transformers.web.min.js')):
    print('Locked browser distribution already installed')
else:
    lock=json.loads((root/'package-lock.json').read_text())['packages']['node_modules/@huggingface/transformers']
    with tempfile.TemporaryDirectory() as tmp:
        output=subprocess.check_output(['npm','pack','--ignore-scripts','--json','--pack-destination',tmp,lock['resolved']],cwd=root,text=True)
        tar=pathlib.Path(tmp)/json.loads(output)[0]['filename']
        actual='sha512-'+base64.b64encode(hashlib.sha512(tar.read_bytes()).digest()).decode()
        if actual!=lock['integrity']: raise RuntimeError('Locked tarball integrity mismatch')
        dist.parent.mkdir(parents=True,exist_ok=True)
        subprocess.run(['tar','-xzf',str(tar),'-C',str(dist.parent),'--strip-components=1','package/dist'],check=True)
    if not any((dist/f).is_file() for f in ('transformers.min.js','transformers.web.min.js')): raise RuntimeError('Browser bundle unavailable')
    print('Verified locked browser distribution extracted')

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
        result=subprocess.check_output(['npm','pack','--ignore-scripts','--json','--pack-destination',tmp,ort['resolved']],cwd=root,text=True)
        tar=pathlib.Path(tmp)/json.loads(result)[0]['filename']
        actual='sha512-'+base64.b64encode(hashlib.sha512(tar.read_bytes()).digest()).decode()
        if actual!=ort['integrity']:raise RuntimeError('Locked ONNX tarball integrity mismatch')
        with tarfile.open(tar,'r:gz') as archive:
            files={m.name.rsplit('/',1)[1]:m for m in archive.getmembers() if m.isfile() and re.fullmatch(r'package/dist/ort-wasm-[A-Za-z0-9._-]+[.](mjs|wasm)',m.name)}
            if not all(f in files for f in required):raise RuntimeError('Locked ONNX distribution lacks asyncify companions: '+str(sorted(files)))
            dest.mkdir(parents=True,exist_ok=True)
            for name,member in files.items():
                with archive.extractfile(member) as data, (dest/name).open('wb') as out:
                    import shutil
                    shutil.copyfileobj(data,out)
    print('Verified exact Transformers ONNX runtime '+ort['version']+'; asyncify companions present')
