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
    page.evaluate("""()=>{const mk=(address,text)=>({address,text,value:text});const a=mk('A2','00123');a.isMerged=true;a.master=a;const alias={...a,address:'B2',master:a};const data=[[mk('A1','Name'),mk('B1','ID'),mk('C1','Status')],[a,alias,mk('C2','Pending')],[mk('A3',''),mk('B3',''),mk('C3','')]];const sheet={name:'Sheet1',rowCount:3,columnCount:3,model:{merges:['A2:B2']},getColumn(){return {width:15}},eachRow(o,cb){data.forEach((cells,i)=>cb({getCell(j){return cells[j-1]},eachCell(o,cb){cells.forEach((c,j)=>cb(c,j+1))}},i+1));}};globalThis.ExcelJS={Workbook:class{constructor(){this.worksheets=[sheet];this.xlsx={load:async()=>{},writeBuffer:async()=>new Uint8Array([80,75,3,4])};}addWorksheet(){const cells=new Map(),s={row:0,addRow(r){s.row++;r.forEach((value,i)=>cells.set(s.row+':'+(i+1),{value}));},getCell(r,c){return cells.get(r+':'+c);},getColumn(){return {};},mergeCells(...a){(globalThis.exportMerges??=[]).push(a)}};globalThis.exportCells=cells;return s;}}}}""")
    page.locator('#a').set_input_files({'name':'merged.xlsx','mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':b'mock'})
    page.get_by_label('A2',exact=True).wait_for();assert page.get_by_label('A2',exact=True).inner_text()=='00123';assert page.get_by_label('B2',exact=True).inner_text()==''
    page.get_by_text('Merged-cell export layout',exact=True).click();assert page.get_by_role('button',name='Unmerge A2:B2',exact=True).count()==1
    page.get_by_role('button',name='Go to A2',exact=True).click();assert page.get_by_label('A2',exact=True).evaluate('(e)=>e===document.activeElement')
    page.get_by_text('Range formatting',exact=True).click();page.get_by_label('Formatting range').fill('A2:B3')
    with page.expect_download() as d:page.get_by_role('button',name='Export selected range XLSX').click()
    assert d.value.suggested_filename=='lifecare-selected-range.xlsx';assert page.evaluate('JSON.stringify(exportMerges)')=='[[1,1,1,2]]';assert page.evaluate("exportCells.get('1:1').value==='00123' && exportCells.get('1:2').value==='' ")
    assert not errors,errors;page.close();b.close();print('PASS: native merge metadata import, alias preservation, anchor navigation and translated range export using mock ExcelJS')
