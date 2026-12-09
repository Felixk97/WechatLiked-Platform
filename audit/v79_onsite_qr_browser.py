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
    text='https://example.com/onsite/form';qr=qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_H,border=0);qr.add_data(text);qr.make(fit=True);matrix=qr.get_matrix()
    page.evaluate("""matrix=>{globalThis.qrcode=()=>({addData(t){globalThis.encoded=t},make(){},getModuleCount(){return matrix.length},isDark(y,x){return matrix[y][x]}});globalThis.jsQR=()=>({data:globalThis.encoded});Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{globalThis.copied=t}}});}""",matrix)
    assert page.locator('#qr-general-mode').get_attribute('aria-pressed')=='true';page.locator('#content').fill('general draft')
    page.get_by_role('button',name='Onsite Form QR (LifeCare Logo)',exact=True).click();assert page.locator('#qr-catalog').is_hidden() and page.locator('#qr-bulk-controls').is_hidden()
    page.get_by_role('button',name='Generate',exact=True).click();assert 'form title' in page.locator('#status').inner_text()
    page.locator('#qr-onsite-title').fill('Corporate Health Screening');page.locator('#qr-onsite-link').fill(text)
    for pattern in ['square','dot']:
        page.locator('#pattern').select_option(pattern)
        page.get_by_role('button',name='Generate',exact=True).click();page.wait_for_function("document.querySelector('#status').textContent==='Code ready.'")
        raw=base64.b64decode(page.locator('#result').evaluate("c=>c.toDataURL().split(',')[1]"));img=cv2.imdecode(np.frombuffer(raw,np.uint8),cv2.IMREAD_COLOR);assert img.shape[:2]==(1402,1122)
        decoded,_,_=cv2.QRCodeDetector().detectAndDecode(img[405:1090,225:898]);assert decoded==text,(pattern,decoded)
        whole,_,_=cv2.QRCodeDetector().detectAndDecode(img);print('Full-poster independent decode:',pattern,whole==text)
    page.locator('#pattern').select_option('square');page.locator('#qr-onsite-center').check();page.get_by_role('button',name='Generate',exact=True).click();page.wait_for_function("document.querySelector('#status').textContent==='Code ready.'")
    raw=base64.b64decode(page.locator('#result').evaluate("c=>c.toDataURL().split(',')[1]"));img=cv2.imdecode(np.frombuffer(raw,np.uint8),cv2.IMREAD_COLOR);decoded,_,_=cv2.QRCodeDetector().detectAndDecode(img[405:1090,225:898]);assert decoded==text,decoded
    page.get_by_role('button',name='Copy link',exact=True).click();assert page.evaluate('copied')==text
    with page.expect_download() as d:page.get_by_role('button',name='Download template PNG',exact=True).click()
    assert d.value.suggested_filename=='lifecare-onsite-form-qr.png'
    page.locator('#qr-onsite-title').fill('New title');assert page.locator('#qr-generated-details').is_hidden()
    page.get_by_role('button',name='General QR',exact=True).click();assert page.locator('#content').input_value()=='general draft' and page.locator('#qr-catalog').is_visible()
    page.get_by_role('button',name='Onsite Form QR (LifeCare Logo)',exact=True).click();page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2');assert not errors,errors
    page.get_by_role('button',name='Clear code',exact=True).click();assert page.locator('#qr-onsite-link').input_value()=='' and page.locator('#qr-onsite-title').input_value()==''
    page.close();b.close()
print('PASS: onsite mode, fixed artwork, actual QR matrix independently decoded, link copy, PNG download, stale output, draft separation, mobile layout')
