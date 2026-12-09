"""Real Chromium IndexedDB + WebCrypto, synthetic software blobs only; no model inference."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parents[1]/'public'
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    extensions_map={**SimpleHTTPRequestHandler.extensions_map,'.mjs':'text/javascript'}
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,executable_path=__import__('browser_runtime').chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
        page=browser.new_page(viewport={'width':390,'height':844});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
        page.goto(f'http://127.0.0.1:{server.server_port}/local-model-setup/')
        expect(page.locator('#model-state')).to_contain_text('No saved vision model')
        page.evaluate('''async()=>{const c=await import('/sample-tally/vision-cache.mjs'),v=await import('/sample-tally/vision-core.mjs');const files=v.VISION_REQUIRED.map(path=>({path,file:new Blob(['abc'])}));const checksums=await c.hashModelFiles(files);await c.saveVisionCache(files,'a'.repeat(40),checksums);}''')
        page.reload();expect(page.locator('#probe-storage')).to_be_enabled();page.locator('#probe-storage').click();expect(page.locator('#probe-result')).to_contain_text('cleanup passed');assert page.evaluate('''async()=>{const c=await import('/sample-tally/vision-cache.mjs');return (await c.loadVisionCache()).revision==='a'.repeat(40)}''');expect(page.locator('#verify-model')).to_be_enabled();page.locator('#verify-model').click();expect(page.locator('#checksum-state')).to_contain_text('All saved files match')
        page.evaluate('''async()=>{const c=await import('/sample-tally/vision-cache.mjs');const saved=await c.loadVisionCache();saved.files[0].file=new Blob(['xyz']);await c.saveVisionCache(saved.files,saved.revision,saved.checksums);}''')
        page.locator('#verify-model').click();expect(page.locator('#checksum-state')).to_contain_text('Checksum mismatch');expect(page.locator('#checksum-state')).to_contain_text('Do not use this model')
        page.evaluate('''async()=>{const c=await import('/sample-tally/vision-cache.mjs');const saved=await c.loadVisionCache();await c.saveVisionCache(saved.files);}''')
        page.locator('#refresh-model').click();expect(page.locator('#checksum-state')).to_contain_text('No checksum baseline');expect(page.locator('#verify-model')).to_be_disabled()
        page.locator('#remove-model').click();expect(page.locator('#model-state')).to_contain_text('No saved vision model');assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors;browser.close()
        print('PASS: real IndexedDB save/reload, WebCrypto comparison, same-size corruption, legacy state, removal, mobile layout; synthetic blobs.')
finally: server.shutdown();server.server_close()
