"""Isolated Chromium DOM fixture using actual Studio modules; no network/vendor libraries.
Tests independent Word pictures and working worksheet duplication. Not production library verification.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,re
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
    import base64
    b=p.chromium.launch(headless=True,executable_path=__import__('browser_runtime').chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
    page,errors=load(b,'excel');page.get_by_role('button',name='New',exact=True).click()
    for addr,value in [('A2','00123'),('B2','5'),('C2','=B2*2')]:
        cell=page.get_by_label(addr,exact=True);cell.fill(value);cell.press('Enter')
    page.get_by_label('A2',exact=True).click();page.get_by_role('button',name='Bold',exact=True).click()
    page.get_by_role('button',name='Duplicate sheet',exact=True).click();assert page.get_by_role('button',name='Sheet1 Copy',exact=True).get_attribute('aria-current')=='true'
    assert page.get_by_label('C2',exact=True).inner_text()=='10';assert page.get_by_label('A2',exact=True).inner_text()=='00123';assert page.get_by_label('A2',exact=True).evaluate('e=>e.style.fontWeight')=='bold'
    cell=page.get_by_label('B2',exact=True);cell.fill('7');cell.press('Enter');assert page.get_by_label('C2',exact=True).inner_text()=='14'
    page.get_by_role('button',name='Sheet1',exact=True).click();assert page.get_by_label('C2',exact=True).inner_text()=='10';assert not errors,errors;page.close()
    page,errors=load(b,'word');page.locator('#title').fill('Title');page.locator('#body').fill('Text');page.get_by_text('Insert picture',exact=True).click();page.locator('#auto-clean').uncheck()
    png=base64.b64decode(page.evaluate("()=>{let c=document.createElement('canvas');c.width=100;c.height=50;return c.toDataURL().split(',')[1]}"))
    def upload():page.get_by_label('Word picture',exact=True).set_input_files({'name':'local.png','mimeType':'image/png','buffer':png})
    upload();page.get_by_role('img',name='Inserted document picture').wait_for();page.get_by_label('Picture placement').select_option('before-text');page.get_by_label('Picture alignment').select_option('left');page.get_by_label('Add instead of replace picture').check();upload();page.wait_for_function("document.querySelectorAll('.word-inserted-picture').length===2");page.get_by_label('Picture placement').select_option('after-table');page.get_by_label('Picture alignment').select_option('right');page.wait_for_timeout(250)
    assert page.locator('#paper').evaluate("e=>[...e.children].map(x=>x.tagName)")==['H1','CANVAS','DIV','CANVAS']
    page.get_by_label('Select inserted picture').select_option('0');assert page.get_by_label('Picture alignment').input_value()=='left';assert page.get_by_label('Picture placement').input_value()=='before-text';page.get_by_role('button',name='Download DOCX').click();page.wait_for_function("testZip?.['word/document.xml']?.includes('rIdPicture2')")
    assert page.evaluate("()=>!!testZip['word/media/picture.png']&&!!testZip['word/media/picture2.png']&&testZip['word/_rels/document.xml.rels'].includes('Id=\"rIdPicture2\"')")
    page.get_by_role('button',name='Remove picture',exact=True).click();assert page.locator('#paper .word-inserted-picture').count()==1;assert page.get_by_label('Picture alignment').input_value()=='right';assert not errors,errors;page.close();b.close();print('PASS: duplicate worksheet isolation and multi-picture preview, settings, serialized DOCX parts, removal')
