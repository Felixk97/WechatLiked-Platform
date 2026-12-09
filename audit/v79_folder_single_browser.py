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
    page.evaluate("""()=>{globalThis.JSZip=class{constructor(){this.files={};globalThis.outputFiles=this.files;}file(n,v){if(arguments.length===1)return this.files[n];this.files[n]=v;return this;}async generateAsync(){const r={};for(const [n,v] of Object.entries(this.files))r[n]=await v.text();return new Blob([JSON.stringify(r)]);}static async loadAsync(){const z=new this();for(const [name,text,size] of [['a/report.txt','first',5],['b/REPORT.txt','second',6],['big.bin','too large',20000001],['c/unknown.bin','',0]]){z.files[name]={name,_data:{uncompressedSize:size},internalStream(){let handlers={},paused=false;return {on(k,f){handlers[k]=f;return this;},pause(){paused=true;},resume(){if(name==='c/unknown.bin'){handlers.data(new Uint8Array(20000001));}else handlers.data(new TextEncoder().encode(text));if(!paused)handlers.end();}};}};}return z;}};}""")
    page.locator('#archive').set_input_files({'name':'test.zip','mimeType':'application/zip','buffer':b'mock'});page.locator('#inspect').click();page.wait_for_function("document.querySelector('#entry').options.length===4")
    assert page.locator('#entry').evaluate('e=>[...e.selectedOptions].map(o=>o.value)')==['a/report.txt']
    with page.expect_download() as d:page.locator('#unzip').click()
    assert d.value.suggested_filename=='report.txt' and Path(d.value.path()).read_text()=='first'
    page.locator('#entry').select_option(['a/report.txt','b/REPORT.txt'])
    with page.expect_download() as d:page.locator('#unzip-batch').click()
    assert json.loads(Path(d.value.path()).read_text())=={'report.txt':'first','REPORT (2).txt':'second'}
    assert 'b/REPORT.txt → REPORT (2).txt' in page.locator('#result').inner_text()
    page.locator('#archive-folders').check()
    with page.expect_download() as d:page.locator('#unzip-batch').click()
    assert json.loads(Path(d.value.path()).read_text())=={'a/report.txt':'first','b/REPORT.txt':'second'}
    page.locator('#archive-folders').uncheck()
    page.locator('#entry').select_option(['big.bin']);page.locator('#unzip-batch').click();page.wait_for_function("document.querySelector('#status').textContent.includes('exceeds the size limit')")
    page.locator('#entry').select_option(['c/unknown.bin']);page.locator('#unzip-batch').click();page.wait_for_function("document.querySelector('#status').textContent.includes('exceeds the size limit')")
    page.locator('#archive-all').click();assert page.locator('#entry').evaluate('e=>e.selectedOptions.length')==4
    page.locator('#archive').set_input_files({'name':'new.zip','mimeType':'application/zip','buffer':b'new'});assert page.locator('#entry').evaluate('e=>e.options.length')==0
    assert not errors,errors;page.close()
    page,errors=load(b,'scan');page.locator('#auto-clean').uncheck()
    img=Image.new('RGB',(120,80),'red');img.paste('blue',(60,0,120,80));buf=io.BytesIO();img.save(buf,format='PNG')
    page.locator('#file').set_input_files({'name':'scan.png','mimeType':'image/png','buffer':buf.getvalue()});page.locator('#add').click();page.wait_for_function("document.querySelector('#count').textContent==='Page 1 of 1'")
    dims=lambda:page.locator('#preview').evaluate('c=>[c.width,c.height]')
    sample=lambda x,y:page.locator('#preview').evaluate('(c,p)=>Array.from(c.getContext("2d").getImageData(p[0],p[1],1,1).data)',[x,y])
    page.get_by_text('Crop selected scan',exact=True).click();page.locator('#scan-crop-left').fill('25');page.locator('#scan-crop-bottom').fill('25');page.locator('#scan-crop-apply').click();assert dims()==[90,60];assert sample(10,10)[:3]==[255,0,0] and sample(50,10)[:3]==[0,0,255]
    page.locator('#scan-undo-page').click();assert dims()==[120,80]
    page.locator('#scan-rotate-right').click();assert dims()==[80,120];page.locator('#scan-crop-apply').click();assert dims()==[60,90];page.locator('#scan-undo-page').click();assert dims()==[80,120]
    page.locator('#scan-crop-left').fill('46');page.locator('#scan-crop-apply').click();assert dims()==[80,120];assert '0–45%' in page.locator('#status').inner_text()
    page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2');assert not errors,errors;page.close();b.close()
print('PASS: archive selection, flattened names, size rejection, scan crop/rotation/undo and mobile width (mock ZIP library).')
