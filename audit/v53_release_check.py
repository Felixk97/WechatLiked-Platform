"""Run reproducible local checks without real data or production deployment. No external services by default."""
import argparse,json,pathlib,subprocess,sys,shutil,tomllib,re,os,signal,time
root=pathlib.Path(__file__).resolve().parents[1]
def run(command,timeout=120):
    """Bound each check, retaining diagnostic output and terminating its process group."""
    started=time.monotonic()
    try:
        child=subprocess.Popen(command,cwd=root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                               text=True,errors='replace',start_new_session=(os.name=='posix'))
    except OSError as e:
        return {'status':'BLOCKED','reason':str(e),'seconds':round(time.monotonic()-started,3)}
    def stop():
        try:
            if os.name=='posix':os.killpg(child.pid,signal.SIGKILL)
            else:child.kill()
        except ProcessLookupError:pass
    try:
        output,_=child.communicate(timeout=timeout)
        result={'status':'PASS' if child.returncode==0 else 'FAIL','exit':child.returncode}
    except subprocess.TimeoutExpired:
        stop()
        output,_=child.communicate(timeout=10)
        result={'status':'BLOCKED','reason':f'Timed out after {timeout} seconds','exit':child.returncode}
    except BaseException:
        stop();child.wait();raise
    return {**result,'seconds':round(time.monotonic()-started,3),'tail':output.splitlines()[-80:]}
def source_check():
    try:
        release=json.loads((root/'public/release.json').read_text())['version']
        assert (root/'public/release-notice.mjs').read_text().find(f'RELEASE={release};')>=0
        assert re.search(r"const SHELL='lifecare-shell-v"+str(release)+r"'",(root/'public/sw.js').read_text()),'platform shell version'
        # Sample Tally cache uses an independent version and build digest.
        tally=(root/'public/sample-tally/sw.js').read_text()
        for marker,prefix in (('CACHE','shell'),('OCR_CACHE','ocr')):
            assert re.search(r"const "+marker+r"='lc-tally-"+prefix+r"-(?:ui[0-9]+|[a-f0-9]{24})-v79';",tally),f'Tally {marker}'
        assert f'V{release} · Development preview' in (root/'public/index.html').read_text(),'homepage version'
        assert f'· V{release}' in (root/'public/image-local/index.html').read_text(),'image AI version'
        tomllib.loads((root/'netlify.toml').read_text())
        manifest=json.loads((root/'package.json').read_text());lock=json.loads((root/'package-lock.json').read_text())['packages']['']
        for field in ('dependencies','optionalDependencies','devDependencies','engines'):
            assert manifest.get(field,{})==lock.get(field,{}),field
        files=[p for p in root.rglob('*') if p.suffix in ('.js','.mjs') and not any(k in p.relative_to(root).parts for k in ('node_modules','vendor','restore-vendor','__pycache__','.venv','.git'))]
        for file in files:
            r=run(['node','--check',str(file)],30)
            if r['status']!='PASS':return {'status':'FAIL','file':str(file.relative_to(root)),'detail':r}
        return {'status':'PASS','version':release,'syntaxFiles':len(files)}
    except (AssertionError,ValueError,KeyError,OSError) as e:return {'status':'FAIL','reason':str(e) or type(e).__name__}
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--build',action='store_true',help='Attempt build with already installed dependencies');p.add_argument('--browser',action='store_true',help='Attempt local source browser checks');a=p.parse_args()
    results={'source':source_check(),'node':run(['npm','test']),'python':run([sys.executable,'-m','unittest','discover','-s','tests','-p','*_test.py'])}
    results['build']=run(['npm','run','build'],300) if a.build else {'status':'NOT RUN','reason':'Run npm ci first, then --build'}
    results['browser']=run([sys.executable,'audit/v52_source_browser.py'],180) if a.browser else {'status':'NOT RUN','reason':'Requires local Playwright browsers'}
    for name in ['live_database','live_auth','live_restore','scheduler_installation','physical_devices','retention_approval','commercial_licensing','production_security_approval']:results[name]={'status':'EXTERNAL GATE — NOT VERIFIED'}
    results['productionApproved']=False
    print(json.dumps(results,indent=2));return 0 if all(results[k]['status']=='PASS' for k in ('source','node','python')) and not any(results[k]['status'] in ('FAIL','BLOCKED') for k in ('build','browser')) else 1
if __name__=='__main__':raise SystemExit(main())
