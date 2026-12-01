"""Extended synthetic verification. No deployment, live database, secrets, or patient images."""
import argparse, json, os, pathlib, re, shutil, socket, subprocess, sys, time, urllib.request
ROOT=pathlib.Path.cwd()
MODELS={
    'portrait':'Xenova/modnet',
    'general':'onnx-community/ormbg-ONNX',
    'upscale':'Xenova/swin2SR-classical-sr-x2-64',
    'upscale4':'Xenova/swin2SR-classical-sr-x4-64',
    'photo':'onnx-community/swin2SR-realworld-sr-x4-64-bsrgan-psnr-ONNX',
    'sam':'Xenova/sam-vit-base',
    'deblur':'opencv/deblurring_nafnet',
}
PERMISSIVE={'apache-2.0','mit','bsd-2-clause','bsd-3-clause'}
def prepare():
    p=ROOT/'audit/postgres_isolated.py'
    s=p.read_text()
    marker="        print('PASS: 20,000 synthetic participant rows; simultaneous competing event CAS; two unique receipts.')"
    if s.count(marker)!=1:raise RuntimeError('Unexpected database runner source')
    extension="""
        # Exercise a full logical backup and restore into a separate disposable
        # database inside the same isolated container. Never connect to Supabase.
        dump=docker('exec',name,'pg_dump','-U','postgres','-d','postgres','--no-owner',timeout=120)
        if not dump:raise RuntimeError('Empty backup')
        docker('exec',name,'createdb','-U','postgres','lifecare_restore_test')
        docker('exec','-i',name,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','lifecare_restore_test',sql=dump,timeout=120)
        def restored(sql):
            return docker('exec','-i',name,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','lifecare_restore_test',sql=sql)
        for table,expected in [('tally_rel_people',20000),('tally_rel_receipts',2)]:
            q=f"select count(*)||':'||md5(string_agg(to_jsonb(t)::text,',' order by to_jsonb(t)::text)) from lifecare_private.{table} t;"
            before=psql(q);after=restored(q)
            if before!=after or not after.startswith(str(expected)+':'):raise RuntimeError('Restore data mismatch: '+table)
        permission="select has_function_privilege('anon','public.lifecare_tally_event_read_v52(text,text)','EXECUTE'),has_function_privilege('service_role','public.lifecare_tally_event_read_v52(text,text)','EXECUTE');"
        if restored(permission)!='f|t' or restored(permission)!=psql(permission):raise RuntimeError('Restore privilege mismatch')
        print('PASS: isolated PostgreSQL backup restored 20,000 participant rows and two receipts, with exact row fingerprints and RPC privileges.',flush=True)
"""
    p.write_text(s.replace(marker,marker+extension,1))
    shutil.copyfile(pathlib.Path(__file__).resolve(),ROOT/'audit/extended_model_verification.py')
    pathlib.Path('CI_VERIFIED_BASELINE.md').write_text(
        '# V67 verification source\n\nBase archive SHA-256 f968f07eafc7706105d61b786e189b40d3576be38facf5fe492c741f87d597d4.\n'
        'Baseline CI corrections verified by GitHub run 46604030419, commit 98d04605d91d862c7fd191781839d2c6eedea681.\n'
        'Extended backup/restore and model tests are not considered passed unless supported by the accompanying run report.\n'
        'Netlify builds remain disabled; no production approval or commercial model licensing approval is implied.\n')
    shutil.make_archive(str(ROOT.parent/'lifecare-v67-corrected-source'),'zip',ROOT)
    print('Corrected source archive created before dependency installation.')
def metadata(repo):
    req=urllib.request.Request('https://huggingface.co/api/models/'+repo,headers={'User-Agent':'LifeCare-synthetic-verification/1.0'})
    with urllib.request.urlopen(req,timeout=30) as resp:
        d=json.load(resp)
    if d.get('id',d.get('modelId'))!=repo or d.get('private') or d.get('gated') not in (None,False):
        raise RuntimeError('Model is not confirmed public and ungated')
    sha=d.get('sha','')
    if not re.fullmatch('[a-f0-9]{40}',sha):raise RuntimeError('Missing model revision')
    card=d.get('cardData') or {}
    licenses={v.lower() for v in [card.get('license')] if isinstance(v,str)}
    licenses.update(t.split(':',1)[1].lower() for t in d.get('tags',[]) if isinstance(t,str) and t.startswith('license:'))
    paths=[x.get('rfilename','') for x in d.get('siblings',[]) if isinstance(x,dict)]
    return {'revision':sha,'declaredLicenses':sorted(licenses),'weights':[p for p in paths if p.endswith('.onnx') and re.fullmatch(r'[A-Za-z0-9_./-]+',p) and '..' not in p.split('/')]}
def clean_log(s):
    return re.sub(r'(https?://[^\s?]+)\?[^\s"\x27]+',r'\1?[redacted]',s)
def models():
    report={'scope':'Generated artwork only; public model metadata and real Chromium inference. No commercial approval, clinical data, or accuracy certification.','models':{},'productionApproved':False}
    path=ROOT/'extended-model-report.json'
    def save():path.write_text(json.dumps(report,indent=2)+'\n')
    save()
    with socket.socket() as probe:
        if probe.connect_ex(('127.0.0.1',8766))==0:raise RuntimeError('Existing loopback server; refuse to reuse')
    server=subprocess.Popen([sys.executable,'audit/local_staging.py','--enable-ai'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for _ in range(80):
            if server.poll() is not None:raise RuntimeError('Synthetic server exited')
            try:
                with urllib.request.urlopen('http://127.0.0.1:8766/api/apps',timeout=1) as resp:
                    if json.load(resp).get('settings',{}).get('toolsBrowserAI') is True:break
            except (OSError,ValueError):pass
            time.sleep(.25)
        else:raise RuntimeError('Synthetic AI server unavailable')
        for mode,repo in MODELS.items():
            row={'repository':repo,'metadata':'PENDING','range':'NOT RUN','inference':'NOT RUN'}
            report['models'][mode]=row;save()
            try:
                meta=metadata(repo);row.update(meta);row['metadata']='PASS'
            except Exception as e:
                row['metadata']='BLOCKED';row['reason']=type(e).__name__;save();print(mode+': model metadata blocked',flush=True);continue
            licenses=set(meta['declaredLicenses'])
            if not licenses or not licenses.issubset(PERMISSIVE):
                row['inference']='BLOCKED';row['reason']='Explicit permissive model repository license not confirmed; no weights downloaded';save();print(mode+': license review required',flush=True);continue
            if mode=='deblur': candidates=[p for p in meta['weights'] if p=='deblurring_nafnet_2025may.onnx']
            elif mode=='sam':candidates=[p for p in meta['weights'] if p.endswith('_quantized.onnx')]
            else:candidates=[p for p in meta['weights'] if p=='onnx/model.onnx']
            row['rangeChecks']={}
            for weight in candidates[:4]:
                url='https://huggingface.co/'+repo+'/resolve/'+meta['revision']+'/'+weight
                try:
                    result=subprocess.run(['node','audit/model_range_probe.mjs',url],cwd=ROOT,capture_output=True,text=True,timeout=40)
                    row['rangeChecks'][weight]=json.loads(result.stdout) if result.returncode==0 else {'state':'probe-failed'}
                except (ValueError,subprocess.TimeoutExpired):row['rangeChecks'][weight]={'state':'probe-failed'}
            row['range']='PASS' if candidates and all(v.get('state')=='range-verified' for v in row['rangeChecks'].values()) else 'NOT CONFIRMED'
            save()
            start=time.monotonic()
            try:
                result=subprocess.run([sys.executable,'audit/ai_browser.py','--model',mode,'--timeout','360'],cwd=ROOT,capture_output=True,text=True,timeout=900)
                row['inference']='PASS' if result.returncode==0 else 'FAIL'
                log=clean_log(result.stdout+'\n'+result.stderr)
                row['logTail']=log.splitlines()[-45:]
                print(mode+': '+row['inference']+'\n'+'\n'.join(row['logTail']),flush=True)
            except subprocess.TimeoutExpired:
                row['inference']='FAIL';row['reason']='Inference test timed out'
            row['elapsedSeconds']=round(time.monotonic()-start,2)
            try:
                row['revisionAfter']=metadata(repo)['revision']
                if row['revisionAfter']!=meta['revision']:
                    row['inference']='FAIL';row['reason']='Model main revision changed during test'
            except Exception:row['revisionAfter']='UNVERIFIED'
            save()
    finally:
        server.terminate()
        try:server.wait(timeout=10)
        except subprocess.TimeoutExpired:server.kill();server.wait()
    passed=sum(r['inference']=='PASS' for r in report['models'].values())
    print(f'Real model smoke tests passed: {passed}/{len(MODELS)}. Blocked or failed models are not counted.',flush=True)
    return 0 if passed==len(MODELS) and all(r['range']=='PASS' and r.get('revisionAfter')==r.get('revision') for r in report['models'].values()) else 1
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('stage',choices=['prepare','models']);a=p.parse_args()
    if a.stage=='prepare':prepare()
    else:raise SystemExit(models())
