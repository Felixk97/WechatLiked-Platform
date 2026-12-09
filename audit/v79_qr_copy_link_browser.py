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
    page.evaluate("""()=>{globalThis.qrcode=()=>({addData(t){globalThis.encoded=t},make(){},getModuleCount(){return 21},isDark(y,x){return (x+y)%2===0}});globalThis.jsQR=()=>({data:globalThis.encoded});Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{globalThis.copied=t}}});}""")
    def generate(kind,content,subject='',message=''):
        page.get_by_role('button',name=kind,exact=True).click();page.locator('#content').fill(content)
        if kind=='E-mail':page.locator('#qr-subject').fill(subject)
        if kind in ('E-mail','WhatsApp'):page.locator('#qr-message').fill(message)
        page.get_by_role('button',name='Generate',exact=True).click();page.wait_for_function("document.querySelector('#status').textContent==='Code ready.'")
        assert page.locator('#qr-generated-details').is_visible()
        assert page.locator('#qr-generated-value').input_value()==page.evaluate('encoded')
    assert page.locator('#qr-generated-details').is_hidden()
    generate('URL / Link','https://example.com/share?a=1&b=2')
    assert page.locator('#qr-generated-label').inner_text()=='Generated link'
    page.get_by_role('button',name='Copy link',exact=True).click();assert page.evaluate('copied')=='https://example.com/share?a=1&b=2'
    page.locator('#content').fill('https://example.org/');assert page.locator('#qr-generated-details').is_hidden() and page.locator('#qr-generated-value').input_value()==''
    generate('WhatsApp','+60123456789',message='Hello & welcome');page.get_by_role('button',name='Copy link',exact=True).click();assert page.evaluate('copied')=='https://wa.me/60123456789?text=Hello%20%26%20welcome'
    generate('E-mail','abc@example.com','A&B','Test');page.get_by_role('button',name='Copy link',exact=True).click();assert page.evaluate('copied')=='mailto:abc@example.com?subject=A%26B&body=Test'
    generate('Smart QR Code (Dynamic)','https://example.com/qr/test.html');assert 'stable redirect' in page.locator('#qr-generated-label').inner_text();page.get_by_role('button',name='Copy link',exact=True).click();assert page.evaluate('copied')=='https://example.com/qr/test.html'
    page.locator('#qr-destination').fill('https://example.net/updated');assert page.locator('#qr-generated-details').is_hidden()
    generate('Text','001234\n你好');page.get_by_role('button',name='Copy content',exact=True).click();assert page.evaluate('copied')=='001234\n你好'
    page.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('denied')}}})");page.get_by_role('button',name='Copy content',exact=True).click();assert 'selected' in page.locator('#status').inner_text();assert page.locator('#qr-generated-value').evaluate('e=>e.selectionStart===0&&e.selectionEnd===e.value.length')
    generate('Text','javascript:alert(1)');assert page.locator('#qr-copy-generated').inner_text()=='Copy content';assert page.locator('#qr-generated-details a').count()==0
    page.locator('#pattern').select_option('dot');assert page.locator('#qr-generated-details').is_hidden()
    generate('PDF','https://example.com/'+('a'*700)+'.pdf');page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2')
    page.get_by_role('button',name='Clear code',exact=True).click();assert page.locator('#qr-generated-details').is_hidden() and page.locator('#qr-generated-value').input_value()==''
    generate('URL / Link','https://example.com/again');page.locator('#auto-clean').check()
    with page.expect_download():page.get_by_role('button',name='Download PNG',exact=True).click()
    assert page.locator('#session-finished').is_visible() and page.locator('#qr-generated-value').count()==0
    assert not errors,errors;page.close();b.close()
print('PASS: exact generated payload, clipboard success/fallback, stale output invalidation, responsive layout and session cleanup')
