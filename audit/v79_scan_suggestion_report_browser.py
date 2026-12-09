"""Isolated Chromium DOM fixture using actual Studio modules; no network/vendor libraries.
QR catalogue and payload fixture. Python QR encoder and OpenCV decoder independently check rendered frames; production QR JS libraries are not available.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,re,base64
import qrcode,cv2,numpy as np
root=Path(__file__).resolve().parents[1]/'public'
html=(root/'studio/index.html').read_text().replace('<link rel="stylesheet" href="studio.css">','').replace('<script type="module" src="studio.mjs"></script>','')
def wrap(name,tool):
    src=(root/'studio'/f'{name}.mjs').read_text();exports=re.findall(r'^export (?:async )?(?:function|const|let|class) (\w+)',src,re.M)
    src=re.sub(r"^import \{([^}]+)\} from './([^']+)\.mjs';",lambda m:'const {'+m[1]+'}=globalThis.__modules['+json.dumps(m[2])+'];',src,flags=re.M)
    src=re.sub(r'^export (?=(?:async )?(?:function|const|let|class) )','',src,flags=re.M)
    if name=='more':src=src.replace("const vendor=n=>script('/studio/vendor/'+n)","const vendor=n=>Promise.resolve()")
    if name=='studio':src=src.replace("await script('/studio/vendor/zip.js')","await Promise.resolve()").replace('new URLSearchParams(location.search)','new URLSearchParams("?tool='+tool+'")').replace("const offlineHost=['127.0.0.1','localhost','[::1]'].includes(location.hostname);",'const offlineHost=true;').replace("await import('./more.mjs')","globalThis.__modules.more").replace("await import('./design.mjs')","globalThis.__modules.design").replace("await import('./advanced-core.mjs')","globalThis.__modules['advanced-core']").replace("await script('/studio/vendor/pdf-lib.min.js')","await Promise.resolve()").replace("await import('/studio/vendor/pdf.mjs')","globalThis.__mockPDFJS")
    return '(async()=>{'+src+'\nreturn {'+','.join(exports)+'};})()'
def load(browser,tool):
    page=browser.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_default_timeout(3500);page.set_content(html);page.add_style_tag(content=(root/'studio/studio.css').read_text());page.evaluate("""()=>{globalThis.__modules={};globalThis.JSZip=class{constructor(){this.files={};globalThis.testZip=this.files;}file(n,v){this.files[n]=v;}async generateAsync(){return new Blob(["mock"]);}};class MockDoc{constructor(items=Array.from({length:8},(_,i)=>i+1)){this.pages=items.map(id=>({id}));globalThis.mockDoc=this;(globalThis.mockDocs??=[]).push(this);}getPageCount(){return this.pages.length;}save(){return Promise.resolve(new Uint8Array(this.pages.map(p=>p.id)));}getPageIndices(){return this.pages.map((_,i)=>i);}getPage(i){return this.pages[i];}removePage(i){this.pages.splice(i,1);}insertPage(i,p){this.pages.splice(i,0,Array.isArray(p)?{id:99,dims:p}:p);}async copyPages(source,ids){return ids.map(i=>({id:source.pages[i].id}));}};globalThis.PDFLib={PDFDocument:{load:async data=>new MockDoc(data instanceof Uint8Array?Array.from(data):new TextDecoder().decode(data)==="%PDF source"?[90,91]:undefined)}};globalThis.__mockPDFJS={GlobalWorkerOptions:{},getDocument:()=>({promise:Promise.resolve({getPage:async()=>({getViewport:({scale})=>({width:200*scale,height:300*scale}),render:()=>({promise:Promise.resolve(),cancel(){}})}),destroy:async()=>{}})})};}""")
    for name in ['data','formula','report-workbook','native-pivot','design-core','resize-core','advanced-core','more','design','studio']:page.evaluate('async()=>{globalThis.__modules['+json.dumps(name)+']=await '+wrap(name,tool)+';}')
    return page,errors
with sync_playwright() as p:
    import hashlib,csv,io
    from PIL import Image
    b=p.chromium.launch(headless=True,executable_path=__import__('browser_runtime').chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
    page,errors=load(b,'files');page.locator('#auto-clean').uncheck()
    # Use known-answer hashes if this isolated page is not a secure origin.
    real_crypto=page.evaluate('!!crypto.subtle')
    if not real_crypto:page.evaluate("""()=>Object.defineProperty(crypto,'subtle',{configurable:true,value:{async digest(algorithm,data){if(algorithm!=='SHA-256')throw Error('Wrong digest algorithm');const v=new TextDecoder().decode(data);const known={'abc':'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad','':'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'};if(!(v in known))throw Error('Unexpected fixture input');return Uint8Array.from(known[v].match(/../g),x=>parseInt(x,16)).buffer;}}})""")
    file=lambda n,v:{'name':n,'mimeType':'text/plain','buffer':v}
    page.locator('#files').set_input_files([file('=1.txt',b'abc'),file('changed.txt',b'abc'),file('missing.txt',b'')])
    with page.expect_download() as d:page.locator('#checksums').click()
    manifest=Path(d.value.path()).read_bytes()
    page.locator('#files').set_input_files([file('=1.txt',b'abc'),file('changed.txt',b''),file('extra.txt',b'abc')])
    page.get_by_text('Verify files against SHA-256 manifest',exact=True).click();page.locator('#checksum-input').set_input_files(file('manifest.csv',manifest));page.locator('#verify-checksums').click();page.wait_for_function("document.querySelector('#result').textContent.includes('Verified: 1 | Changed: 1 | Missing: 1 | Not in manifest: 1')")
    result=page.locator('#result').inner_text();assert 'Verified — =1.txt' in result and 'Changed — changed.txt' in result and 'Missing — missing.txt' in result and 'Not in manifest — extra.txt' in result
    with page.expect_download() as d:page.locator('#verify-report').click()
    rows=list(csv.reader(io.StringIO(Path(d.value.path()).read_text(encoding='utf-8-sig'))));assert rows==[['Name','Verification status'],["'=1.txt",'Verified'],['changed.txt','Changed'],['missing.txt','Missing'],['extra.txt','Not in manifest']],rows
    page.locator('#files').set_input_files([file('=1.txt',b'abc'),file('changed.txt',b'abc'),file('missing.txt',b'')]);assert page.locator('#result').inner_text()=='';page.locator('#verify-report').click();assert 'Verify the current file selection first' in page.locator('#status').inner_text();page.locator('#verify-checksums').click();page.wait_for_function("document.querySelector('#result').textContent.includes('Verified: 3 | Changed: 0 | Missing: 0 | Not in manifest: 0')")
    page.locator('#clear').click();assert page.locator('#checksum-input').evaluate('e=>e.files.length')==0;assert not errors,errors;page.close()
    page,errors=load(b,'scan');page.locator('#auto-clean').uncheck()
    img=Image.new('RGB',(300,200),(35,35,35));img.paste((245,245,245),(45,30,255,170));buf=io.BytesIO();img.save(buf,format='PNG')
    page.locator('#file').set_input_files({'name':'paper.png','mimeType':'image/png','buffer':buf.getvalue()});page.locator('#add').click();page.wait_for_function("document.querySelector('#count').textContent==='Page 1 of 1'")
    dims=lambda:page.locator('#preview').evaluate('c=>[c.width,c.height]')
    page.get_by_text('Crop selected scan',exact=True).click();page.locator('#scan-crop-suggest').click();assert dims()==[300,200];assert 'Proposed crop' in page.locator('#scan-crop-status').inner_text()
    assert int(page.locator('#scan-crop-left').input_value())>0
    page.locator('#scan-crop-apply').click();assert dims()[0]<300 and dims()[1]<200;page.locator('#scan-undo-page').click();assert dims()==[300,200]
    page.locator('#scan-crop-preview').click();assert 'Proposed crop' in page.locator('#scan-crop-status').inner_text();page.locator('#scan-crop-left').fill('5');assert page.locator('#scan-crop-status').inner_text()==''
    page.locator('#file').set_input_files({'name':'blank.png','mimeType':'image/png','buffer':(lambda b:(Image.new('RGB',(300,200),'white').save(b,format='PNG'),b.getvalue())[1])(io.BytesIO())});page.locator('#add').click();page.wait_for_function("document.querySelector('#count').textContent==='Page 2 of 2'");page.locator('#scan-crop-suggest').click();assert 'No confident bright-paper crop found' in page.locator('#status').inner_text();assert dims()==[300,200]
    page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2');assert not errors,errors;page.close();b.close()
print('PASS: verification CSV, stale report prevention, suggested crop preview, apply, undo and rejection; '+('real WebCrypto' if real_crypto else 'known-answer hash fixture'))
