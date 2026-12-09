"""V67 stress checks: synthetic loopback only, no deployment or hosted database."""
import concurrent.futures, json, os, pathlib, re, signal, socket, subprocess, sys, time, urllib.request, uuid
ROOT=pathlib.Path.cwd()
sys.path.insert(0,str(ROOT/'audit'))
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent))
BASE='http://127.0.0.1:8766'
REPORT=ROOT/'stress-verification-report.json'
report={'productionApproved':False,'scope':'Synthetic fixtures; no hosted Supabase or deployment.','checks':{}}
def save():REPORT.write_text(json.dumps(report,indent=2)+'\n')
def safe(s):return re.sub(r'(https?://[^\s?]+)\?[^\s"\x27]+',r'\1?[redacted]',s)
def record(name,fn):
    start=time.monotonic()
    try:row={'status':'PASS','details':fn()}
    except Exception as e:
        import traceback
        row={'status':'FAIL','error':safe(str(e))[-5000:],'trace':safe(traceback.format_exc())[-6000:]}
    row['seconds']=round(time.monotonic()-start,2)
    report['checks'][name]=row;save();print(name+': '+row['status'],flush=True)
def task(args,timeout=240,env=None):
    r=subprocess.run(args,cwd=ROOT,capture_output=True,text=True,timeout=timeout,env=env)
    tail=safe(r.stdout+'\n'+r.stderr).splitlines()[-60:]
    if r.returncode:raise RuntimeError('\n'.join(tail))
    return {'tail':tail}
def advisories():
    findings={}
    for name,args in [('npm',['npm','audit','--json']),('python',[sys.executable,'-m','pip_audit','-r','offline/requirements-tested.txt','--format','json'])]:
        try:
            r=subprocess.run(args,capture_output=True,text=True,timeout=240);d=json.loads(r.stdout)
            if name=='npm':
                if 'error' in d or 'metadata' not in d:raise ValueError('Audit unavailable')
                items=[{'package':k,'severity':v.get('severity'),'direct':v.get('isDirect'),'range':v.get('range'),'fixAvailable':v.get('fixAvailable')} for k,v in d.get('vulnerabilities',{}).items()]
            else:
                items=[{'package':x['name'],'version':x['version'],'id':v['id'],'fixVersions':v.get('fix_versions',[])} for x in d['dependencies'] for v in x.get('vulns',[])]
            findings[name]={'status':'FINDINGS' if items else 'PASS' if r.returncode==0 else 'BLOCKED','items':items}
        except Exception as e:findings[name]={'status':'BLOCKED','reason':type(e).__name__}
    report['dependencyAdvisories']=findings;save()
    if any(x['status']!='PASS' for x in findings.values()):raise RuntimeError('Advisories found or audit unavailable; inspect dependencyAdvisories.')
    return findings
def source_security():
    patterns={'private-key':r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----','github-token':r'\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b','supabase-secret':r'\bsb_secret_[A-Za-z0-9_-]{20,}\b','resend-key':r'\bre_[A-Za-z0-9]{8}_[A-Za-z0-9_-]{15,}\b','aws-key':r'\bAKIA[A-Z0-9]{16}\b','jwt-literal':r'\beyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b'}
    hits=[];count=0
    for folder in ('public','netlify','supabase','scripts','offline'):
        for p in (ROOT/folder).rglob('*'):
            if not p.is_file() or p.suffix not in ('.js','.mjs','.html','.py','.sql','.json','.toml','.css','.md','.env') or p.stat().st_size>2000000 or any(x in p.parts for x in ('vendor','restore-vendor','node_modules')):continue
            count+=1
            for i,line in enumerate(p.read_text(errors='replace').splitlines(),1):
                for label,pattern in patterns.items():
                    if re.search(pattern,line):hits.append({'file':str(p.relative_to(ROOT)),'line':i,'pattern':label})
    report['credentialPatternScan']={'files':count,'findings':hits,'scope':'Pattern screening only; never logs matched values.'};save()
    if hits:raise RuntimeError('Possible credential literals: inspect file and line only.')
    return {'files':count,'findings':0}
def load():
    from tally_access_http import call,ok,ADMIN
    events=[]
    for k in range(4):
        pic=ok(ADMIN,'issue-pic',{'name':f'Synthetic stress PIC {k}'})['token']
        people=[{'name':f'Synthetic {k}-{i:05d}','barcode':f'{i:08d}'} for i in range(5000)]
        e=ok(pic,'create',{'label':f'Stress event {k}','people':people,'op':str(uuid.uuid4())})['event']
        generation=ok(pic,'list',None,e)['generation']
        tokens=[ok(pic,'invite',{'name':f'Scanner {i}'},e)['token'] for i in range(25)]
        events.append((pic,e,generation,tokens))
    def scan(pair):
        k,i=pair;_,e,g,t=events[k]
        return k,ok(t[i%25],'scan',{'barcode':f'{i//2:08d}','generation':g,'op':str(uuid.uuid4())},e)['status']
    start=time.monotonic()
    with concurrent.futures.ThreadPoolExecutor(max_workers=100) as pool:out=list(pool.map(scan,[(k,i) for k in range(4) for i in range(50)]))
    for k,(pic,e,g,t) in enumerate(events):
        outcomes=[s for j,s in out if j==k];assert outcomes.count('ok')==25 and outcomes.count('dup')==25
        state=ok(pic,'list',None,e);assert len(state['people'])==5000 and len(state['got'])==25
        assert call(t[0],'list',None,events[(k+1)%4][1])[0]==403
    for pic,e,_,_ in events:ok(pic,'archive',{},e)
    return {'participants':20000,'events':4,'staff':100,'requests':200,'unique':100,'duplicates':100,'crossEventAccessDenied':True,'seconds':round(time.monotonic()-start,3),'backend':'in-memory synthetic, not Supabase'}
def pwa():
    source=(ROOT/'audit/tally_browser.py').read_text()
    needle="b.set_offline(False);expect(two.locator('#n')).to_have_text('2',timeout=30000);expect(one.locator('#n')).to_have_text('2',timeout=30000)"
    assert source.count(needle)==1
    extension="""two.wait_for_function("!!navigator.serviceWorker.controller",timeout=60000)
        invitation=one.locator('#inviteOutput').input_value()
        b.route('**/api/sample-tally/**',lambda route:route.abort())
        b.set_offline(False)
        sw=__import__('pathlib').Path('public/sample-tally/sw.js')
        original=sw.read_text()
        assert "lc-tally-shell-v70" in original
        sw.write_text(original.replace('lc-tally-shell-v70','lc-tally-shell-v70-stress-test',1))
        two.evaluate("async()=>{const r=await navigator.serviceWorker.getRegistration('/sample-tally/');await r.update()}")
        two.wait_for_function("async()=>!!(await navigator.serviceWorker.getRegistration('/sample-tally/')).waiting",timeout=60000)
        expect(two.locator('#tallyUpdate')).to_be_visible(timeout=20000)
        expect(two.locator('#of')).to_contain_text('1 waiting',timeout=15000)
        two.close()
        b.unroute('**/api/sample-tally/**')
        two=b.new_page();two.goto(invitation)
        expect(two.locator('#roleInfo')).to_have_text('Scanner staff',timeout=30000)
        two.locator('#bq').select_option(event)
        expect(two.locator('#n')).to_have_text('2',timeout=60000)
        expect(one.locator('#n')).to_have_text('2',timeout=60000)
        two.wait_for_function("async()=>{const ks=await caches.keys();return ks.includes('lc-tally-shell-v70-stress-test')&&!ks.includes('lc-tally-shell-v70')}",timeout=60000)
        assert two.evaluate("async()=>{for(const name of await caches.keys()){const cache=await caches.open(name);if((await cache.keys()).some(r=>r.url.includes('/api/sample-tally/')))return false;}return true;}")
        print('PASS: actual service worker update and queued scan recovery after restart; API not cached.',flush=True)"""
    sw=ROOT/'public/sample-tally/sw.js';original=sw.read_bytes();tmp=ROOT/'audit/_stress_pwa.py'
    try:
        tmp.write_text(source.replace(needle,extension,1))
        return task([sys.executable,str(tmp)],360)
    finally:sw.write_bytes(original);tmp.unlink(missing_ok=True)
def extra_layout():
    s=(ROOT/'audit/v52_source_browser.py').read_text();needle='for width in [320,390,768,1280]:'
    assert s.count(needle)==1
    tmp=ROOT/'audit/_stress_viewports.py'
    try:
        tmp.write_text(s.replace(needle,'for width in [360,414,600,1024]:',1))
        return task([sys.executable,str(tmp)],420,dict(os.environ,LC_REQUIRE_BOTH_BROWSERS='1'))
    finally:tmp.unlink(missing_ok=True)
def main():
    save();record('dependency_advisories',advisories);record('credential_pattern_scan',source_security)
    record('additional_browser_viewports',extra_layout)
    for port in (8766,8768):
        with socket.socket() as s:
            if s.connect_ex(('127.0.0.1',port))==0:raise RuntimeError('Loopback staging port already in use')
    server=subprocess.Popen([sys.executable,'audit/tally_local.py'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True)
    try:
        for _ in range(100):
            if server.poll() is not None:raise RuntimeError('Staging exited')
            try:
                with urllib.request.urlopen(BASE+'/api/apps',timeout=1) as r:
                    if json.load(r).get('syntheticTally') is True:break
            except (OSError,ValueError):pass
            time.sleep(.2)
        else:raise RuntimeError('Staging not ready')
        record('multi_event_scanning_stress',load)
        record('offline_scan_and_pwa_update',pwa)
        record('ai_cancel_retry_ui',lambda:task([sys.executable,'audit/ai_cancel_browser.py'],240))
        for mode,name,timeout in [('resume','real_model_interrupted_download',240),('large-ai','real_hd_4k_repeated_ai',900),('documents','large_and_malformed_documents',240),('keyboard','keyboard_focus',180)]:
            record(name,lambda m=mode,t=timeout:task([sys.executable,str(pathlib.Path(__file__).resolve().parent/'v67-stress-browser.py'),m],t))
    finally:
        try:os.killpg(server.pid,signal.SIGTERM)
        except ProcessLookupError:pass
        try:server.wait(timeout=10)
        except subprocess.TimeoutExpired:os.killpg(server.pid,signal.SIGKILL);server.wait()
    save();print(json.dumps(report,indent=2),flush=True)
    return 0 if all(x['status']=='PASS' for x in report['checks'].values()) else 1
def reporter_selftest():
    import tempfile
    global REPORT,report
    with tempfile.TemporaryDirectory() as directory:
        REPORT=pathlib.Path(directory)/'report.json'
        report={'checks':{}}
        def deliberate_failure():raise RuntimeError('synthetic reporter error')
        record('deliberate_failure',deliberate_failure)
        record('following_check',lambda:{'continued':True})
        result=json.loads(REPORT.read_text())['checks']
        assert result['deliberate_failure']['status']=='FAIL' and 'synthetic reporter error' in result['deliberate_failure']['error']
        assert result['following_check']['status']=='PASS'
    print('PASS: failure reporter preserves diagnostics and continues',flush=True)
if __name__=='__main__':
    if sys.argv[1:]==['--reporter-selftest']:reporter_selftest()
    else:raise SystemExit(main())
