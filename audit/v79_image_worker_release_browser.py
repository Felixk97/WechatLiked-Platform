"""Actual DOM/canvas with simulated model inference; no weights or network."""
from pathlib import Path
import re
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]/'public/image-local'
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=__import__('browser_runtime').chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':390,'height':844}); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
    html=re.sub(r'<script[^>]*>.*?</script>|<link[^>]*>','',(root/'advanced.html').read_text(),flags=re.S)
    page.set_content(html); page.add_style_tag(content=(root/'local.css').read_text())
    worker=(root/'worker-client.mjs').read_text().replace('export ','').replace('new Worker(new URL(\'./inference-worker.mjs\',import.meta.url),{type:\'module\'})','new MockWorker()')
    core=(root/'selection-core.mjs').read_text().replace('export ','')
    app=re.sub(r'^import .*?;\n','',(root/'advanced.mjs').read_text(),flags=re.M)
    mock='''window.prepares=0;window.terminations=0;window.fetch=async()=>({ok:true,json:async()=>({settings:{toolsBrowserAI:true,privacyMode:'standard'}})});class MockWorker{postMessage(m){if(m.action==='prepare')window.prepares++;setTimeout(()=>this.onmessage({data:{id:m.id,kind:'result',value:m.action==='prepare'?true:{data:new Uint8ClampedArray(m.payload.img.data),width:m.payload.img.width,height:m.payload.img.height}}}),50)}terminate(){window.terminations++}}'''
    page.evaluate('()=>{'+mock+worker+core+app+'}'); page.locator('#mode').select_option('deblur');expect(page.locator('#prepare')).to_be_enabled();page.locator('#prepare').click();expect(page.locator('#release-model')).to_be_enabled()
    # Create a fictional image in the actual browser and attach it to the input.
    page.evaluate('''async()=>{const c=document.createElement('canvas');c.width=16;c.height=12;c.getContext('2d').fillRect(0,0,16,12);const blob=await new Promise(r=>c.toBlob(r));const t=new DataTransfer();t.items.add(new File([blob],'fictional.png',{type:'image/png'}));const f=document.querySelector('#file');f.files=t.files;f.dispatchEvent(new Event('change'));}''')
    expect(page.locator('#run')).to_be_enabled();page.locator('#run').click();expect(page.locator('#download')).to_be_enabled();before=page.locator('#result').evaluate('c=>c.toDataURL()');page.locator('#release-model').click();expect(page.locator('#status')).to_contain_text('Model released');expect(page.locator('#release-model')).to_be_disabled();expect(page.locator('#download')).to_be_enabled();assert page.locator('#result').evaluate('c=>c.toDataURL()')==before;assert page.evaluate('window.terminations')==1;page.locator('#run').click();expect(page.locator('#download')).to_be_enabled();assert page.evaluate('window.prepares')==2;assert not errors,errors;browser.close()
print('PASS: manual release preserves actual canvas result and download control; next Process re-prepares worker. Simulated inference.')
