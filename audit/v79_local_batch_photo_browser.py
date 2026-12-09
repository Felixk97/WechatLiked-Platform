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
    if name=='more':src=src.replace("const vendor=n=>script('/studio/vendor/'+n)","const vendor=n=>Promise.resolve()").replace("await import('./advanced-core.mjs')","globalThis.__modules['advanced-core']").replace("await import('./advanced-pdf.mjs')","globalThis.__modules['advanced-pdf']").replace("h.recognizeScanPhoto(page,language,h.sessionActive)","globalThis.__recognizeFixture(page,language,h.sessionActive)").replace("h.recognizeScanPhoto(p,language,active)","globalThis.__recognizeFixture(p,language,active)")
    if name=='studio':src=src.replace("await script('/studio/vendor/zip.js')","await Promise.resolve()").replace('new URLSearchParams(location.search)','new URLSearchParams("?tool='+tool+'")').replace("const offlineHost=['127.0.0.1','localhost','[::1]'].includes(location.hostname);",'const offlineHost=true;').replace("await import('./more.mjs')","globalThis.__modules.more").replace("await import('./design.mjs')","globalThis.__modules.design").replace("await import('./advanced-core.mjs')","globalThis.__modules['advanced-core']").replace("await script('/studio/vendor/pdf-lib.min.js')","await Promise.resolve()").replace("await import('/studio/vendor/pdf.mjs')","globalThis.__mockPDFJS")
    return '(async()=>{'+src+'\nreturn {'+','.join(exports)+'};})()'
def load(browser,tool):
    page=browser.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_default_timeout(3500);page.set_content(html);page.add_style_tag(content=(root/'studio/studio.css').read_text());page.evaluate("""()=>{globalThis.__modules={};globalThis.JSZip=class{constructor(){this.files={};globalThis.testZip=this.files;}file(n,v){this.files[n]=v;}async generateAsync(){return new Blob(["mock"]);}};class MockDoc{constructor(items=Array.from({length:8},(_,i)=>i+1)){this.pages=items.map(id=>({id}));globalThis.mockDoc=this;(globalThis.mockDocs??=[]).push(this);}getPageCount(){return this.pages.length;}save(){return Promise.resolve(new Uint8Array(this.pages.map(p=>p.id)));}getPageIndices(){return this.pages.map((_,i)=>i);}getPage(i){return this.pages[i];}removePage(i){this.pages.splice(i,1);}insertPage(i,p){this.pages.splice(i,0,Array.isArray(p)?{id:99,dims:p}:p);}async copyPages(source,ids){return ids.map(i=>({id:source.pages[i].id}));}};globalThis.PDFLib={PDFDocument:{load:async data=>new MockDoc(data instanceof Uint8Array?Array.from(data):new TextDecoder().decode(data)==="%PDF source"?[90,91]:undefined)}};globalThis.__mockPDFJS={GlobalWorkerOptions:{},getDocument:()=>({promise:Promise.resolve({getPage:async()=>({getViewport:({scale})=>({width:200*scale,height:300*scale}),render:()=>({promise:Promise.resolve(),cancel(){}})}),destroy:async()=>{}})})};}""")
    for name in ['data','formula','report-workbook','native-pivot','design-core','resize-core','advanced-core','advanced-pdf','more','design','studio']:page.evaluate('async()=>{globalThis.__modules['+json.dumps(name)+']=await '+wrap(name,tool)+';}')
    return page,errors
with sync_playwright() as p:
    import io
    from PIL import Image
    b=p.chromium.launch(headless=True,executable_path=__import__('browser_runtime').chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
    page,errors=load(b,'scan');page.locator('#auto-clean').uncheck()
    page.on('dialog',lambda d:d.accept())
    page.evaluate(r"""()=>{globalThis.__recognizeFixture=async(c,lang,active)=>{if(!active()||c.width<1||lang!=='eng')throw Error('Unexpected recognition input');return 'ID  Amount\n00123  10.5\n00124  20';};globalThis.ExcelJS={Workbook:class{constructor(){this.rows=[];this.cells={};this.xlsx={writeBuffer:async()=>new TextEncoder().encode(JSON.stringify({rows:this.rows,cells:this.cells}))};}addWorksheet(){return {addRow:r=>this.rows.push(r),getRow:()=>({}),getCell:(r,c)=>{const self=this;return {set value(v){self.cells[r+':'+c]=v;}}}};}}};}""")
    im=Image.new('RGB',(160,120),'white');buf=io.BytesIO();im.save(buf,format='PNG');page.locator('#file').set_input_files({'name':'page.png','mimeType':'image/png','buffer':buf.getvalue()});page.locator('#add').click();page.wait_for_function("document.querySelector('#count').textContent==='Page 1 of 1'")
    page.locator('#scan-ai-recognize').evaluate("e=>e.closest('details').open=true");page.locator('#scan-ai-recognize').click();page.wait_for_function("document.querySelector('#scan-ai-text').value.includes('00123')")
    page.locator('#scan-ai-table').click();assert page.locator('#scan-ai-tsv').input_value()=='ID\tAmount\n00123\t10.5\n00124\t20'
    page.locator('#scan-ai-operation').select_option('sum');page.locator('#scan-ai-calculate').click();assert '30.5' in page.locator('#scan-ai-result').inner_text()
    with page.expect_download() as d:page.locator('#scan-ai-xlsx').click()
    out=json.loads(Path(d.value.path()).read_text());assert out['rows'][1]==['00123',10.5];assert out['cells']['5:2']=={'formula':'SUM(B2:B3)','result':30.5}
    with page.expect_download():page.locator('#scan-ai-word').click()
    assert '00123' in page.evaluate("globalThis.testZip['word/document.xml']")
    page.locator('#scan-ai-operation').select_option('max');page.locator('#scan-ai-calculate').click();assert '20' in page.locator('#scan-ai-result').inner_text()
    page.locator('#file').set_input_files({'name':'page2.png','mimeType':'image/png','buffer':buf.getvalue()});page.locator('#add').click();page.wait_for_function("document.querySelector('#count').textContent==='Page 2 of 2'")
    page.locator('#scan-ai-recognize-all').click();page.wait_for_function("document.querySelector('#scan-ai-text').value.includes('[[PAGE BREAK]]')");assert page.locator('#scan-ai-text').input_value().count('00123')==2
    page.locator('#scan-ai-table').click();assert 'one page at a time' in page.locator('#status').inner_text()
    with page.expect_download():page.locator('#scan-ai-word').click()
    assert page.evaluate("globalThis.testZip['word/document.xml']").count('w:type=\"page\"')==1
    page.locator('#clear').click();assert page.locator('#scan-ai-text').input_value()=='';assert page.locator('#scan-ai-tsv').input_value()==''
    assert not errors,errors;b.close();print('PASS: photo recognition fixture, MIN/MAX calculation, live formula export, batch DOCX page breaks, table guard and clearing')
