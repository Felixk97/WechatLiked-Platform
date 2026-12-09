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
    b=p.chromium.launch(headless=True,executable_path=__import__('browser_runtime').chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
    page,errors=load(b,'codes');page.locator('#auto-clean').uncheck()
    assert page.locator('.qr-type-card').count()==16
    page.locator('#qr-type-search').fill('PDF');assert page.locator('.qr-type-card:visible').count()==1
    page.get_by_role('button',name='PDF',exact=True).click();assert 'already hosted file' in page.locator('#qr-type-help').inner_text();page.locator('#qr-type-search').fill('')
    page.get_by_role('button',name='WhatsApp',exact=True).click();assert page.locator('#qr-contact-fields').is_visible() and page.locator('#qr-subject').is_hidden();page.locator('#content').fill('+60123456789');page.locator('#qr-message').fill('Hello & welcome')
    page.evaluate("""()=>{globalThis.qrcode=()=>({addData(t){globalThis.encoded=t},make(){},getModuleCount(){return 21},isDark(y,x){return (x+y)%2===0}});globalThis.jsQR=()=>({data:globalThis.encoded});}""")
    page.get_by_role('button',name='Generate',exact=True).click();page.wait_for_function("document.querySelector('#status').textContent==='Code ready.'");assert page.evaluate('encoded')=='https://wa.me/60123456789?text=Hello%20%26%20welcome'
    page.get_by_role('button',name='E-mail',exact=True).click();assert page.locator('#result').is_hidden();assert page.locator('#qr-subject').is_visible();page.locator('#content').fill('abc@example.com');page.locator('#qr-subject').fill('A&B');page.locator('#qr-message').fill('Test');page.get_by_role('button',name='Generate',exact=True).click();page.wait_for_function("document.querySelector('#status').textContent==='Code ready.'");assert page.evaluate('encoded')=='mailto:abc@example.com?subject=A%26B&body=Test'
    page.get_by_role('button',name='Smart QR Code (Dynamic)',exact=True).click();assert page.locator('#qr-smart-fields').is_visible();page.locator('#content').fill('https://example.com/qr/test.html');page.locator('#qr-destination').fill('https://example.net/a?x=1&y=2');
    with page.expect_download() as d:page.get_by_role('button',name='Download redirect page',exact=True).click()
    assert d.value.suggested_filename=='test.html';assert 'x=1&amp;y=2' in Path(d.value.path()).read_text()
    page.get_by_role('button',name='Generate',exact=True).click();page.wait_for_function("document.querySelector('#status').textContent==='Code ready.'");assert page.evaluate('encoded')=='https://example.com/qr/test.html'
    # Independent encoder/decoder test of the actual JS canvas renderer for a real QR matrix.
    text='https://example.com/screening';qr=qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_H,border=0);qr.add_data(text);qr.make(fit=True);matrix=qr.get_matrix()
    page.evaluate("""matrix=>{globalThis.qrcode=()=>({addData(t){globalThis.encoded=t},make(){},getModuleCount(){return matrix.length},isDark(y,x){return matrix[y][x]}});}""",matrix)
    page.get_by_role('button',name='Shaped QR Code',exact=True).click();page.locator('#content').fill(text)
    for shape in ['square','rounded','circle']:
        page.locator('#qr-shape').select_option(shape);page.get_by_role('button',name='Generate',exact=True).click();page.wait_for_function("document.querySelector('#status').textContent==='Code ready.'");raw=base64.b64decode(page.locator('#result').evaluate("c=>c.toDataURL().split(',')[1]"));img=cv2.imdecode(np.frombuffer(raw,np.uint8),cv2.IMREAD_COLOR);decoded,_,_=cv2.QRCodeDetector().detectAndDecode(img);assert decoded==text,(shape,decoded)
    page.get_by_role('button',name='Logo in QR Code',exact=True).click();page.get_by_role('button',name='Generate',exact=True).click();assert 'Choose a centred logo' in page.locator('#status').inner_text()
    page.locator('#type').select_option('CODE128');assert page.locator('#qr-catalog').is_hidden() and page.locator('#pattern').is_hidden();page.locator('#type').select_option('qr');assert page.locator('#qr-catalog').is_visible()
    page.get_by_role('button',name='Scan codes',exact=True).click();page.evaluate("document.querySelector('#decoded').value='001234'");page.get_by_role('button',name='Use in generator',exact=True).click();assert page.locator('#content').input_value()=='001234';assert page.locator('[data-kind=text]').get_attribute('aria-pressed')=='true';assert page.locator('#qr-smart-fields').is_hidden()
    page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2');page.locator('#qr-type-search').fill('no-such-type');assert page.locator('#qr-type-empty').is_visible();assert not errors,errors;page.close();b.close()
print('PASS: catalogue, typed payloads, redirect export, independent OpenCV QR frame decoding, scanner transfer and mobile layout')
