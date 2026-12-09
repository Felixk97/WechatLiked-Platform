"""One synthetic acceptance run. No Netlify deploy, real credentials, real data or email sends.
Installs dependencies only when --install is supplied; --database uses isolated Docker.
"""
import argparse, json, os, pathlib, shutil, signal, socket, subprocess, sys, time, urllib.request, tempfile
from v53_release_check import source_check, run, root

def write_report(report,results,finished=False,scope='full'):
    """Publish complete JSON atomically so interrupted jobs retain the latest result."""
    report=pathlib.Path(report);report.parent.mkdir(parents=True,exist_ok=True)
    counts={}
    for value in results.values():counts[value['status']]=counts.get(value['status'],0)+1
    payload={'checks':results,'productionApproved':False,'finished':finished,'scope':scope,'counts':counts}
    with tempfile.NamedTemporaryFile(mode='w',encoding='utf-8',dir=report.parent,delete=False) as handle:
        temporary=pathlib.Path(handle.name)
        json.dump(payload,handle,indent=2);handle.write('\n')
    try:os.replace(temporary,report)
    finally:temporary.unlink(missing_ok=True)

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--install',action='store_true');p.add_argument('--database',action='store_true');p.add_argument('--ai-models',action='store_true',help='Explicitly permit seven large public AI model downloads for synthetic inference tests');p.add_argument('--report',default='verification-report.json');p.add_argument('--source-only',action='store_true',help='Run source and regression checks without npm dependencies without attempting npm installation or browser/database integration');p.add_argument('--source-browser-only',action='store_true',help='Run independent source layout and encrypted recovery browser tests without a build');a=p.parse_args()
    if a.source_only and (a.install or a.database or a.ai_models):p.error('--source-only cannot be combined with --install, --database or --ai-models')
    if a.source_browser_only and (a.source_only or a.install or a.database or a.ai_models):p.error('--source-browser-only is a standalone scope')
    results={};report=pathlib.Path(a.report).resolve();scope='source-browser-only' if a.source_browser_only else ('source-only' if a.source_only else 'full')
    write_report(report,results,scope=scope)
    def record(name,value):
        results[name]=value;print(name+': '+value['status'],flush=True);write_report(report,results,scope=scope)
    def task(name,args,timeout=300):
        r=run(args,timeout);record(name,r);return r['status']=='PASS'
    def blocked(name,reason):record(name,{'status':'BLOCKED','reason':reason})
    py=sys.executable
    if a.source_browser_only:
        task('source_browser_layout',[py,'audit/v52_source_browser.py'],360)
        task('workspace_recovery_browser',[py,'audit/v126_recovery_browser.py'],180)
        record('production_runtime',{'status':'EXTERNAL — NOT VERIFIED','reason':'Source browser checks only; no production assets built'})
        write_report(report,results,finished=True,scope=scope)
        return 0 if all(v['status']=='PASS' or v['status'].startswith('EXTERNAL') for v in results.values()) else 1
    record('source',source_check());task('javascript',['npm','test']);task('python',[py,'-m','unittest','discover','-s','tests','-p','*_test.py'])
    if a.source_only:
        record('production_runtime',{'status':'EXTERNAL — NOT VERIFIED','reason':'Source-only scope; full production build and runtime not attempted'})
        write_report(report,results,finished=True,scope=scope)
        return 0 if all(v['status']=='PASS' or v['status'].startswith('EXTERNAL') for v in results.values()) else 1
    if a.install:
        task('npm_registry_probe',['npm','ping','--fetch-retries=0','--fetch-timeout=15000'],25)
        installed=task('npm_install',['npm','ci','--no-audit','--no-fund','--fetch-retries=2','--fetch-timeout=30000'],900)
        # A failed registry probe is diagnostic, not a release gate if locked install succeeds.
        if installed and results['npm_registry_probe']['status']!='PASS':
            record('npm_registry_probe',{**results['npm_registry_probe'],'status':'EXTERNAL — DIAGNOSTIC','reason':'Registry ping failed but locked npm installation succeeded'})
    else:installed=True
    distribution_ready=installed and task('transformers_browser_distribution',[py,'audit/ci_transformers_distribution.py'],300)
    built=distribution_ready and task('build',['npm','run','build'],600)
    if not installed:
        blocked('transformers_browser_distribution','Dependency installation failed')
        blocked('build','Dependency installation failed')
    elif not distribution_ready:blocked('build','Locked browser runtime preparation failed')
    if built:
        required=['public/studio/vendor/exceljs.js','public/studio/vendor/ocr-core.js','public/offline/studios-offline.zip','public/offline/pdf-offline.html','public/image-local/vendor/transformers.min.js','public/image-local/restore-vendor/ort.wasm.min.mjs','public/image-local/restore-vendor/ort-wasm-simd-threaded.mjs','public/image-local/restore-vendor/ort-wasm-simd-threaded.wasm']
        locked=json.loads((root/'package-lock.json').read_text())['packages']
        if locked['node_modules/@huggingface/transformers']['version'].startswith('4.'):
            required.extend('public/image-local/vendor/'+f for f in ('ort-wasm-simd-threaded.asyncify.mjs','ort-wasm-simd-threaded.asyncify.wasm'))
        absent=[f for f in required if not (root/f).is_file() or not (root/f).stat().st_size];record('build_assets',{'status':'FAIL' if absent else 'PASS','missing':absent})
        task('exceljs_real_runtime',[py,'audit/exceljs_browser_test.py'],360)
        task('pdf_real_runtime',[py,'audit/v113_pdf_runtime.py'],360)
        task('browser_layout_both_engines',[py,'audit/v52_source_browser.py'],360) # CI and wrapper set strict flag below
        # Run full synthetic workflows through the existing loopback staging server.
        busy=False
        for port in (8766,8768):
            with socket.socket() as s:
                s.settimeout(.5);busy|=s.connect_ex(('127.0.0.1',port))==0
        if busy:blocked('browser_workflows','Loopback staging ports already occupied; no existing server reused')
        else:
            staging_log=report.parent/'verification-staging.log'
            with staging_log.open('w',encoding='utf-8') as log:
                child=subprocess.Popen([py,'audit/tally_local.py'],cwd=root,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
            try:
                ready=False
                for _ in range(100):
                    if child.poll() is not None:break
                    try:
                        with urllib.request.urlopen('http://127.0.0.1:8766/api/apps',timeout=1) as r:ready=json.load(r).get('syntheticTally') is True
                    except (OSError,ValueError):pass
                    if ready:break
                    time.sleep(.2)
                if not ready:record('browser_workflows',{'status':'BLOCKED','reason':'Synthetic staging failed to start','tail':staging_log.read_text(errors='replace').splitlines()[-40:]})
                else:
                    task('tally_http',[py,'audit/tally_access_http.py']);task('tally_load',[py,'audit/tally_stress.py','--staff','50','--people','5000']);task('tally_browser',[py,'audit/tally_browser.py'],360);task('privacy_browser',[py,'audit/privacy_browser.py','http://127.0.0.1:8766','--local-staging','--languages'],1200)
                    task('ui_regression',[py,'audit/ui_regression.py'],360)
                    # These existing Word fixtures require the actual built application.
                    old_base=os.environ.get('LIFECARE_TEST_URL');os.environ['LIFECARE_TEST_URL']='http://127.0.0.1:8766'
                    try:
                        for version,script in ((119,'v119_overnight_word_browser.py'),(120,'v120_overnight_word_pictures_browser.py'),(121,'v121_word_crash_recovery_browser.py'),(122,'v122_word_native_contents_browser.py')):
                            task('word_browser_v'+str(version),[py,'audit/'+script],180)
                    finally:
                        if old_base is None:os.environ.pop('LIFECARE_TEST_URL',None)
                        else:os.environ['LIFECARE_TEST_URL']=old_base
                    if a.ai_models:
                        for model in ('portrait','general','upscale','upscale4','photo','sam','deblur'):
                            task('ai_'+model,[py,'audit/ai_browser.py','--model',model],2000)
            finally:
                try:os.killpg(child.pid,signal.SIGTERM)
                except ProcessLookupError:pass
                try:child.wait(timeout=5)
                except subprocess.TimeoutExpired:os.killpg(child.pid,signal.SIGKILL);child.wait()
    else:
        for name in ('build_assets','exceljs_real_runtime','pdf_real_runtime','browser_layout_both_engines','browser_workflows'):blocked(name,'Successful full build required')
    if a.database and shutil.which('docker'):task('postgres_isolated',[py,'audit/postgres_isolated.py'],1200)
    elif a.database:blocked('postgres_isolated','Docker is unavailable')
    else:blocked('postgres_isolated','Use --database with Docker to run the 18 SQL scripts')
    if a.ai_models:
        models=['ai_'+m for m in ('portrait','general','upscale','upscale4','photo','sam','deblur')]
        for model in models:
            if model not in results:blocked(model,'Built synthetic staging required')
    else:record('real_model_inference',{'status':'EXTERNAL — NOT VERIFIED','reason':'Opt in with --ai-models after licensing approval'})
    for name in ('hosted_supabase_and_auth','microsoft_excel_interaction','real_email_delivery','live_backup_restore_and_schedule','physical_devices','clinical_retention_and_licensing','production_security_and_deployment'):
        record(name,{'status':'EXTERNAL — NOT VERIFIED'})
    write_report(report,results,finished=True,scope=scope)
    return 0 if all(v['status']=='PASS' or v['status'].startswith('EXTERNAL') for v in results.values()) else 1
if __name__=='__main__':
    os.environ['LC_REQUIRE_BOTH_BROWSERS']='1'
    raise SystemExit(main())
