"""Actual browser storage/lock test via intercepted synthetic HTTPS origin. No real model downloads."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import json
root=Path(__file__).resolve().parents[1]/'public'
with sync_playwright() as p:
    b=p.chromium.launch(headless=True,executable_path=__import__('browser_runtime').chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
    c=b.new_context(viewport={'width':390,'height':844});page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    def route(r):
        from urllib.parse import urlparse
        u=urlparse(r.request.url);f=root/u.path.lstrip('/')
        if u.hostname!='lc-checkpoint.test' or not f.is_file():return r.abort()
        r.fulfill(status=200,content_type='text/html' if f.suffix=='.html' else 'text/css' if f.suffix=='.css' else 'text/javascript',body=f.read_bytes())
    c.route('**/*',route)
    page.goto('https://lc-checkpoint.test/local-model-setup/index.html',wait_until='domcontentloaded',timeout=10000)
    expect(page.locator('#checkpoint-state')).to_contain_text('No saved download progress',timeout=5000)
    expect(page.locator('#retain-progress')).not_to_be_checked()
    page.evaluate('''async()=>{const {checkpointStore}=await import('/local-model-setup/checkpoint.mjs');const {streamSHA256}=await import('/sample-tally/stream-sha256.mjs');const file=new Blob(['{}']);await checkpointStore().save({revision:'a'.repeat(40),updated:Date.now(),entries:[{path:'config.json',file,sha256:await streamSHA256(file)}]});}''')
    page.reload(wait_until='domcontentloaded');expect(page.locator('#checkpoint-state')).to_contain_text('1 completed software files',timeout=5000)
    page.on('dialog',lambda d:d.accept());page.locator('#discard-progress').click();expect(page.locator('#checkpoint-state')).to_contain_text('No saved download progress');assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');assert not errors,errors
    b.close();print('PASS: actual IndexedDB completed-file checkpoint survives reload; explicit discard and mobile controls.')
