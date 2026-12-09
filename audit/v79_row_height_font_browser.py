"""Isolated Chromium DOM fixture using actual Studio modules; no network/vendor libraries.
Tests non-destructive XLSX merge layout. Not production library verification.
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
    b=p.chromium.launch(headless=True,executable_path=__import__('browser_runtime').chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
    page,errors=load(b,'excel');page.locator('#auto-clean').uncheck();page.on('dialog',lambda d:d.accept())
    page.get_by_role('button',name='New',exact=True).click()
    page.get_by_text('Row height',exact=True).click()
    page.get_by_label('First row',exact=True).fill('2');page.get_by_label('Last row',exact=True).fill('3');page.get_by_label('Height (pt)',exact=True).fill('48')
    page.get_by_role('button',name='Apply row height',exact=True).click()
    r=page.locator('tr[data-sheet-row="1"]');assert r.evaluate('e=>e.style.height')=='48pt';assert r.bounding_box()['height']>=63
    page.get_by_role('button',name='Undo',exact=True).click();assert r.evaluate('e=>e.style.height')==''
    page.get_by_role('button',name='Redo',exact=True).click();assert r.evaluate('e=>e.style.height')=='48pt'
    page.get_by_role('button',name='Duplicate sheet',exact=True).click();assert r.evaluate('e=>e.style.height')=='48pt'
    page.get_by_role('button',name='Reset row height',exact=True).click();assert r.evaluate('e=>e.style.height')==''
    page.get_by_role('button',name='Sheet1',exact=True).click();assert r.evaluate('e=>e.style.height')=='48pt'
    a=page.get_by_label('A2',exact=True);a.fill('00123');a.press('Enter');a.click()
    page.get_by_label('Cell font family',exact=True).select_option('Times New Roman');assert a.evaluate('e=>e.style.fontFamily').replace('"','')=='Times New Roman'
    page.get_by_role('button',name='Strikethrough',exact=True).click();assert 'line-through' in a.evaluate('e=>e.style.textDecoration')
    page.get_by_role('button',name='Underline',exact=True).click();assert 'underline' in a.evaluate('e=>e.style.textDecoration') and 'line-through' in a.evaluate('e=>e.style.textDecoration')
    assert a.inner_text()=='00123'
    page.get_by_role('button',name='Undo',exact=True).click();assert 'underline' not in a.evaluate('e=>e.style.textDecoration') and 'line-through' in a.evaluate('e=>e.style.textDecoration')
    assert not errors,errors;page.close();b.close();print('PASS: row height rendering, undo/redo, copy, independent sheets, font and strike controls')
