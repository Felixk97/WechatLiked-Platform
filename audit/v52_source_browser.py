"""Synthetic source browser checks, NOT full build / real devices. No external network."""
import pathlib,threading,json,os,fnmatch,tomllib
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
root=pathlib.Path(__file__).resolve().parents[1];rules=tomllib.loads((root/'netlify.toml').read_text())['headers']
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**k):super().__init__(*a,directory=str(root/'public'),**k)
    def log_message(self,*a):pass
    def end_headers(self):
        for r in rules:
            if fnmatch.fnmatchcase(urlsplit(self.path).path,r['for']):
                for k,v in r['values'].items():self.send_header(k,v)
        super().end_headers()
    def do_GET(self):
        if self.path=='/api/sample-tally/auth-mode':
            b=json.dumps({'requireMfa':True}).encode();self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(b);return
        if self.path.startswith('/api/apps'):
            b=json.dumps({'apps':[],'settings':{'toolsBrowserAI':True,'privacyMode':'standard'},'syntheticTally':True}).encode();self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b);return
        super().do_GET()
server=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start();base='http://127.0.0.1:'+str(server.server_port)
paths=[('/','h1'),('/sample-tally/index.html','#accountAccess'),('/image-local/index.html','#studio-mode'),('/ai/index.html','h1'),('/offline-tools/index.html','#prepare')]+[('/studio/index.html?tool='+t,'#work') for t in ['pdf','image','excel','word','codes','scan','files','design','text','calc']]
try:
 with sync_playwright() as p:
    engines=[('Chromium',p.chromium,{'executable_path':'/usr/bin/chromium','args':['--no-sandbox']})] if os.path.exists('/usr/bin/chromium') else []
    if not engines and os.path.exists(p.chromium.executable_path):engines.append(('Chromium',p.chromium,{}))
    if os.path.exists(p.webkit.executable_path):engines.append(('WebKit',p.webkit,{}))
    else:print('SKIP: WebKit executable unavailable')
    if os.environ.get('LC_REQUIRE_BOTH_BROWSERS')=='1' and {n for n,_,_ in engines}!={'Chromium','WebKit'}:raise RuntimeError('Complete verification requires Chromium and WebKit')
    if not engines:raise RuntimeError('No browser engine available; verification blocked')
    for name,engine,options in engines:
        browser=engine.launch(headless=True,**options);total=0
        for width in [320,390,768,1280]:
            context=browser.new_context(viewport={'width':width,'height':800},service_workers='block');context.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base) else route.abort())
            page=context.new_page()
            for path,selector in paths:
                response=page.goto(base+path,wait_until='domcontentloaded');assert response and response.ok,path
                page.locator(selector).wait_for(state='attached');page.wait_for_timeout(90)
                if 'studio/index' in path:
                    assert page.locator('#heading').inner_text()!='Studio',path
                    assert page.locator('#privacy-text').is_visible(),path
                    if path.endswith('tool=excel'):
                        assert not page.locator('#clear-session').is_visible(),path
                        page.locator('.excel-privacy > summary').click()
                    assert page.locator('#clear-session').is_visible(),path
                    if not path.endswith('tool=calc'):assert page.locator('#auto-clean').is_visible(),path
                    if path.endswith('tool=excel'):
                        page.locator('.excel-privacy > summary').click()
                        assert page.locator('#privacy-text').is_visible() and not page.locator('#clear-session').is_visible(),path
                if width<=390 and path.endswith('tool=excel'):
                    fmt=page.locator('.excel-secondary-format');assert not fmt.evaluate('e=>e.open')
                    fmt.locator('summary').click();assert fmt.locator('[aria-label="Cell font family"]').is_visible()
                    fmt.locator('summary').click();assert not fmt.locator('[aria-label="Cell font family"]').is_visible()
                if width<=390 and path.endswith('tool=word'):
                    assert page.locator('a[href="#word-preview-start"]').is_visible()
                    page.locator('a[href="#word-preview-start"]').click();assert page.evaluate('location.hash')=='#word-preview-start'
                if width<=390 and path.endswith('tool=design'):
                    assert not page.locator('.design-project-settings').evaluate('e=>e.open')
                    page.locator('.design-project-settings summary').click();assert page.locator('#d-width').is_visible()
                    page.locator('a[href="#design-canvas-view"]').click();assert page.evaluate('location.hash')=='#design-canvas-view'
                if width<=390 and path.endswith('tool=scan'):
                    assert not page.locator('.scan-page-actions').evaluate('e=>e.open')
                    page.locator('.scan-page-actions summary').click();assert page.locator('#scan-rotate-right').is_visible()
                    page.locator('a[href="#scan-page-view"]').click();assert page.evaluate('location.hash')=='#scan-page-view'
                if 'offline-tools/index' in path:
                    assert page.locator('#prepare').is_visible() and page.locator('#check').is_visible()
                    assert not page.locator('#remove').is_visible()
                    page.locator('.storage-options summary').click()
                    assert page.locator('#remove').is_visible() and page.locator('#remove-selected').is_visible()
                    page.locator('.storage-options summary').click()
                    assert not page.locator('#remove').is_visible()
                size=page.evaluate('({w:document.documentElement.scrollWidth,v:document.documentElement.clientWidth})')
                assert size['w']<=size['v']+2,(width,path,size)
                total+=1
            # actual MFA UI controls (no remote calls)
            page.goto(base+'/sample-tally/index.html');page.locator('#accountAccess summary').click();assert page.locator('#accountEmail').is_visible();assert page.locator('#accountPassword').get_attribute('type')=='password';assert not page.locator('#accountFactor').is_visible()
            # Current staff vault semantics: two same-code staff tabs own distinct
            # slots; exclusive access to an already-held individual slot remains enforced.
            # Distinct synthetic credential for each engine/viewport to avoid stale locks
            # from unrelated test contexts. Both competing pages still share this credential.
            scope=f"{(1 if name=='Chromium' else 2)*10000+width:064x}"
            print(f'{name} {width}: primary acquisition',flush=True)
            init="""async scope => {const {createVaultWriter}=await import('/sample-tally/vault-lock.mjs');const {chooseStaffVault}=await import('/sample-tally/vault-recovery.mjs'); window.testVaultWriter=createVaultWriter();return await chooseStaffVault(window.testVaultWriter,scope);}"""
            primary=page.evaluate(init,scope);assert primary==scope,(name,width,'primary slot')
            other=context.new_page();other.goto(base+'/sample-tally/index.html',wait_until='domcontentloaded')
            print(f'{name} {width}: alternate acquisition',flush=True)
            alternate=other.evaluate(init,scope);assert alternate.startswith(primary+'-') and len(alternate)==97,(name,width,'alternate slot')
            print(f'{name} {width}: active-lock exclusion',flush=True)
            denied=other.evaluate("async scope => {try {await window.testVaultWriter.acquire(scope); return false;} catch(e) {return e.code==='VAULT_BUSY';}}",scope)
            assert denied, (name,width,'Active individual vault was not protected')
            page.close()
            print(f'{name} {width}: closed-tab reacquisition',flush=True)
            # A lock-manager snapshot is not a guarantee that the next nonblocking
            # request succeeds. Require a real exclusive acquisition, not merely query().
            other.evaluate("""async scope => {const end=performance.now()+15000;let attempts=0;while(true){attempts++;try{await window.testVaultWriter.acquire(scope);if(!window.testVaultWriter.holds(scope))throw Error('Acquired lock was not held');return;}catch(e){if(e.code!=='VAULT_BUSY')throw e;if(performance.now()>=end)throw Error('Closed tab did not release exclusive lock after '+attempts+' attempts; '+JSON.stringify(await navigator.locks.query()));await new Promise(r=>setTimeout(r,100));}}}""",scope)
            print(f'PASS: {name} {width}: same-code isolation and closed-tab recovery',flush=True)
            context.close()
        browser.close();print(f'PASS: {name}: {total} page/viewport checks and MFA UI / same-code vault isolation checks')
finally:server.shutdown()
