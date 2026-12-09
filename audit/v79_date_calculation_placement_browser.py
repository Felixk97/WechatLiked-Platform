"""Isolated Chromium DOM fixture using actual Studio modules; no network/vendor libraries.
Tests date calculations, Word picture placement, and PDF selection order. Not production library verification.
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
    def write(addr,value):
        cell=page.get_by_label(addr,exact=True);cell.fill(value);cell.press('Enter')
    write('A2','2026-12-04');write('B2','2026-12-09');write('C2','=DAYS(B2,A2)');write('D2','=A2+7')
    assert '#ERROR:' in page.get_by_label('C2',exact=True).inner_text()
    for addr in ['A2','B2','D2']:
        page.get_by_label(addr,exact=True).click();page.get_by_label('Export number format').select_option('dd/mm/yyyy')
    page.get_by_label('E2',exact=True).click()
    assert page.get_by_label('C2',exact=True).inner_text()=='5'
    assert page.get_by_label('D2',exact=True).inner_text()=='11/12/2026'
    page.get_by_label('A2',exact=True).click();page.get_by_label('Export number format').select_option('');page.get_by_label('E2',exact=True).click();assert '#ERROR:' in page.get_by_label('C2',exact=True).inner_text();page.get_by_role('button',name='Undo',exact=True).click();assert page.get_by_label('C2',exact=True).inner_text()=='5';assert not errors,errors;page.close()
    page,errors=load(b,'word');page.locator('#title').fill('TitleExample');page.locator('#body').fill('BodyExample');page.locator('#word-table').evaluate("e=>{e.value='TableExample,Value\\nRow,2';e.dispatchEvent(new Event('input',{bubbles:true}));}")
    page.get_by_text('Insert picture',exact=True).click();png=page.evaluate("()=>{let c=document.createElement('canvas');c.width=100;c.height=50;return c.toDataURL().split(',')[1]}");page.get_by_label('Word picture').set_input_files({'name':'local.png','mimeType':'image/png','buffer':base64.b64decode(png)});page.get_by_role('img',name='Inserted document picture').wait_for();page.locator('#auto-clean').uncheck()
    for place in ['before-text','before-table','after-table']:
        page.get_by_label('Picture placement').select_option(place);page.wait_for_timeout(250)
        children=page.locator('#paper').evaluate("e=>[...e.children].map(x=>x.tagName)")
        assert children=={'before-text':['H1','CANVAS','DIV','TABLE'],'before-table':['H1','DIV','CANVAS','TABLE'],'after-table':['H1','DIV','TABLE','CANVAS']}[place],children
        page.evaluate('globalThis.testZip=null');page.get_by_role('button',name='Download DOCX').click();page.wait_for_function("globalThis.testZip?.['word/document.xml']?.includes('rIdPicture')")
        order=page.evaluate("()=>{const x=testZip['word/document.xml'];return [x.indexOf('TitleExample'),x.indexOf('BodyExample'),x.indexOf('<w:tbl>'),x.indexOf('<w:drawing>')]}")
        assert min(order)>=0,order
        t,body,table,image=order;assert t<image and (image<body<table if place=='before-text' else body<image<table if place=='before-table' else body<table<image),order
    assert not errors,errors;page.close()
    page,errors=load(b,'pdf');page.locator('#pdf-editor-section > summary').click();page.locator('#pdf').set_input_files({'name':'fixture.pdf','mimeType':'application/pdf','buffer':b'%PDF mock'});page.get_by_text('Page thumbnails & arrangement',exact=True).click();page.get_by_role('checkbox',name='Select page 7',exact=True).wait_for();field=page.get_by_label('Page selection',exact=True);[page.get_by_role('checkbox',name='Select page '+str(n),exact=True).check() for n in [7,2,4]];assert field.input_value()=='7,2,4';page.get_by_role('button',name='Reverse selected page order',exact=True).click();assert field.input_value()=='4,2,7';page.get_by_role('button',name='Sort selected page order',exact=True).click();assert field.input_value()=='2,4,7';assert not errors,errors;page.close();b.close();print('PASS: date formula live recalculation, format removal and undo; Word picture position preview and serialized DOCX XML; simulated PDF selection order')
