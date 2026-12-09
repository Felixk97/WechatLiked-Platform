"""Actual Studio DOM; ZIP library stub exercises bounded stream and output metadata, not real JSZip."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,re,base64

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
    import io
    from PIL import Image
    b=p.chromium.launch(headless=True,executable_path=__import__('browser_runtime').chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
    page,errors=load(b,'files');page.locator('#auto-clean').uncheck()
    page.evaluate("""()=>{globalThis.JSZip=class{constructor(){this.files={};}file(n,v){this.files[n]=v;return this;}async generateAsync(){const r={};for(const [n,v] of Object.entries(this.files))r[n]=await v.text();return new Blob([JSON.stringify(r)]);}static async loadAsync(bytes){const z=new this(),value=new TextDecoder().decode(bytes);const name='folder/report.txt';z.files[name]={name,_data:{uncompressedSize:value==='big'?20000001:value.length},internalStream(){let handlers={},paused=false;return {on(k,f){handlers[k]=f;return this;},pause(){paused=true;},resume(){handlers.data(new TextEncoder().encode(value));if(!paused)handlers.end();}};}};return z;}};}""")
    def file(name,value):return {'name':name,'mimeType':'application/zip','buffer':value}
    page.get_by_text('Combine multiple ZIP archives',exact=True).click()
    page.locator('#archives').set_input_files([file('a.zip',b'first'),file('b.zip',b'second')]);
    with page.expect_download() as d:page.locator('#unzip-multi').click()
    assert json.loads(Path(d.value.path()).read_text())=={'report.txt':'first','report (2).txt':'second'}
    assert 'b.zip / folder/report.txt → report (2).txt' in page.locator('#result').inner_text()
    page.locator('#multi-folders').check()
    with page.expect_download() as d:page.locator('#unzip-multi').click()
    assert json.loads(Path(d.value.path()).read_text())=={'01-a/folder/report.txt':'first','02-b/folder/report.txt':'second'}
    page.locator('#multi-folders').uncheck()
    page.locator('#archives').set_input_files([file('a.zip',b'first'),file('big.zip',b'big')]);page.locator('#unzip-multi').click();page.wait_for_function("document.querySelector('#status').textContent.includes('exceeds the size limit')")
    page.locator('#archives').set_input_files([file('a.zip',b'first')]);page.locator('#unzip-multi').click();page.wait_for_function("document.querySelector('#status').textContent.includes('Choose 2–10')")
    page.locator('#clear').click();assert page.locator('#archives').evaluate('e=>e.files.length')==0
    assert not errors,errors;page.close()
    page,errors=load(b,'scan');page.locator('#auto-clean').uncheck()
    def img(name,w,h,color):
        buf=io.BytesIO();Image.new('RGB',(w,h),color).save(buf,format='PNG');return {'name':name,'mimeType':'image/png','buffer':buf.getvalue()}
    page.locator('#file').set_input_files([img('first.png',120,80,'red'),img('second.png',90,110,'blue')]);page.locator('#add').click();page.wait_for_function("document.querySelector('#count').textContent==='Page 2 of 2'")
    dims=lambda:page.locator('#preview').evaluate('c=>[c.width,c.height]')
    assert dims()==[90,110];page.locator('#scanprev').click();assert dims()==[120,80]
    page.locator('#file').set_input_files([img('third.png',60,70,'green'),{'name':'broken.png','mimeType':'image/png','buffer':b'bad'}]);page.locator('#add').click();page.wait_for_function("!document.querySelector('#add').disabled")
    assert page.locator('#count').inner_text()=='Page 1 of 2',page.locator('#count').inner_text()
    page.locator('#file').set_input_files([img(str(i)+'.png',20,20,'red') for i in range(19)]);page.locator('#add').click();page.wait_for_function("document.querySelector('#status').textContent.includes('Maximum 20 pages')")
    assert page.locator('#count').inner_text()=='Page 1 of 2'
    page.locator('#file').set_input_files(img('third.png',60,70,'green'));page.locator('#add').click();page.wait_for_function("document.querySelector('#count').textContent==='Page 3 of 3'");assert dims()==[60,70]
    page.locator('#scan-rotate-right').click();assert dims()==[70,60];page.locator('#scan-undo-page').click();assert dims()==[60,70]
    # Independent history for pages; reordering must not change its ownership.
    page.locator('#scan-redo-page').click();assert dims()==[70,60]
    page.locator('#scan-rotate-right').click();assert dims()==[60,70]
    page.locator('#scan-undo-page').click();assert dims()==[70,60]
    page.locator('#scan-undo-page').click();assert dims()==[60,70]
    page.locator('#scanup').click();assert page.locator('#count').inner_text()=='Page 2 of 3'
    page.locator('#scan-redo-page').click();assert dims()==[70,60]
    page.locator('#scanprev').click();assert dims()==[120,80]
    page.locator('#scan-rotate-right').click();assert dims()==[80,120]
    page.locator('#scannext').click();assert dims()==[70,60]
    page.locator('#scan-undo-page').click();assert dims()==[60,70]
    page.locator('#scan-rotate-left').click();assert dims()==[70,60]
    assert '0 redo' in page.locator('#scan-history').inner_text()
    for _ in range(7):page.locator('#scan-rotate-right').click()
    assert '5 undo' in page.locator('#scan-history').inner_text()
    page.locator('#remove').click();assert 'No correction history' in page.locator('#scan-history').inner_text()
    page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2');assert not errors,errors;page.close();b.close()
print('PASS: multi-archive folder output, size limits, batch scans, independent multi-step undo/redo, reorder and history cap (mock ZIP library).')
