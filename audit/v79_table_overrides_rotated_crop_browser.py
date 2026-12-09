"""Isolated Chromium DOM fixture using actual Studio modules; no network/vendor libraries.
Tests individual Word table options and visual PDF crop mapping. Not production library verification.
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
    page=browser.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_default_timeout(3500);page.set_content(html);page.add_style_tag(content=(root/'studio/studio.css').read_text());page.evaluate("""()=>{globalThis.__modules={};globalThis.JSZip=class{constructor(){this.files={};globalThis.testZip=this.files;}file(n,v){this.files[n]=v;}async generateAsync(){return new Blob(["mock"]);}};class MockDoc{constructor(items=Array.from({length:8},(_,i)=>i+1)){this.pages=items.map(id=>({id}));globalThis.mockDoc=this;(globalThis.mockDocs??=[]).push(this);}getPageCount(){return this.pages.length;}save(){return Promise.resolve(new Uint8Array(this.pages.map(p=>p.id)));}getPageIndices(){return this.pages.map((_,i)=>i);}getPage(i){const p=this.pages[i];p.getRotation=()=>({angle:p.rotation??0});p.getCropBox=()=>p.box||{x:0,y:0,width:200,height:300};p.setCropBox=(x,y,width,height)=>{p.box={x,y,width,height}};return p;}removePage(i){this.pages.splice(i,1);}insertPage(i,p){this.pages.splice(i,0,Array.isArray(p)?{id:99,dims:p}:p);}async copyPages(source,ids){return ids.map(i=>({id:source.pages[i].id}));}};MockDoc.prototype.addPage=function(p){this.pages.push(p)};globalThis.PDFLib={PDFDocument:{create:async()=>new MockDoc([]),load:async data=>new MockDoc(data instanceof Uint8Array?Array.from(data):new TextDecoder().decode(data)==="%PDF source"?[90,91]:undefined)}};globalThis.__mockPDFJS={GlobalWorkerOptions:{},getDocument:()=>({promise:Promise.resolve({getPage:async()=>({getViewport:({scale})=>({width:200*scale,height:300*scale}),render:()=>({promise:Promise.resolve(),cancel(){}})}),destroy:async()=>{}})})};}""")
    for name in ['data','formula','report-workbook','native-pivot','design-core','resize-core','advanced-core','more','design','studio']:page.evaluate('async()=>{globalThis.__modules['+json.dumps(name)+']=await '+wrap(name,tool)+';}')
    return page,errors
with sync_playwright() as p:
    b=p.chromium.launch(headless=True,executable_path=__import__('browser_runtime').chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
    page,errors=load(b,'excel');page.locator('#auto-clean').uncheck();page.on('dialog',lambda d:d.accept())
    page.evaluate("""()=>{const rows=[['Name','Amount'],['A','200'],['B','10']],make=(name,threshold)=>{const data=rows.map((row,r)=>row.map((text,c)=>({address:String.fromCharCode(65+c)+(r+1),text,value:text})));const rule=__modules['report-workbook'].workingNativeConditionalRule(rows,new Map(),{address:'B2:B3',rule:'gt',target:threshold,fill:'#d4edda'});return {name,rowCount:3,columnCount:2,model:{merges:[]},conditionalFormattings:[rule,{ref:'A2:A3',rules:[{type:'colorScale'}]}],getColumn(){return {width:15}},eachRow(o,cb){data.forEach((cells,i)=>cb({getCell(j){return cells[j-1]},eachCell(o,cb){cells.forEach((c,j)=>cb(c,j+1))}},i+1));}};};const sheets=[make('First','100'),make('Second','300')];globalThis.ExcelJS={Workbook:class{constructor(){this.worksheets=sheets;this.calcProperties={};this.xlsx={load:async()=>{},writeBuffer:async()=>new Uint8Array([80,75])};}addWorksheet(name){return {addRow(){},getCell(){return{}},getColumn(){return{}},addConditionalFormatting(rule){(globalThis.importedExports??=[]).push({name,rule});}}}}}}""")
    page.locator('#a').set_input_files({'name':'rules.xlsx','mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':b'mock'})
    page.get_by_label('B2',exact=True).wait_for();assert page.get_by_label('B2',exact=True).evaluate('e=>e.style.backgroundColor')=='rgb(212, 237, 218)';assert '2 recognised conditional rules retained; 2 unsupported rules omitted' in page.locator('#status').inner_text()
    page.get_by_role('button',name='Second',exact=True).click();assert page.get_by_label('B2',exact=True).evaluate('e=>e.style.backgroundColor')!='rgb(212, 237, 218)'
    page.get_by_role('button',name='Save formulas',exact=True).click();page.wait_for_function('globalThis.importedExports?.length===2');assert 'B2>300' in page.evaluate('importedExports[1].rule.rules[0].formulae[0]');assert not errors,errors;page.close()
    page,errors=load(b,'word');page.locator('#auto-clean').uncheck();page.on('dialog',lambda d:d.accept());page.get_by_text('Optional table',exact=True).click()
    page.locator('#word-table').fill('First,Status\n001,Done');page.locator('#word-table-style').select_option('blue');page.locator('#word-repeat-table-header').check()
    choice=page.get_by_label('Choose document table');choice.select_option('1');page.locator('#word-table-2').fill('Second,Status\n002,Pending')
    page.locator('#word-table-appearance-override').select_option('minimal');page.locator('#word-table-repeat-override').select_option('no');page.locator('#word-table-keep-override').select_option('yes')
    assert page.locator('#paper table').count()==2
    assert page.locator('#paper table').nth(0).locator('thead').count()==1
    assert page.locator('#paper table').nth(1).locator('thead').count()==0
    assert page.locator('#paper table').nth(1).locator('tr').first.evaluate('e=>e.style.breakInside')=='avoid'
    assert page.locator('#paper table').nth(0).locator('th').first.evaluate('e=>e.style.backgroundColor')=='rgb(220, 234, 247)'
    choice.select_option('0');assert page.locator('#word-table-appearance-override').input_value()=='inherit';choice.select_option('1');assert page.locator('#word-table-appearance-override').input_value()=='minimal'
    page.get_by_role('button',name='Download DOCX',exact=True).click();page.wait_for_function("globalThis.testZip?.['word/document.xml']?.includes('Second')")
    xml=page.evaluate("testZip['word/document.xml']");tables=re.findall(r'<w:tbl>.*?</w:tbl>',xml,re.S);assert len(tables)==2
    assert 'w:fill="DCEAF7"' in tables[0] and '<w:tblHeader/>' in tables[0] and '<w:cantSplit/>' not in tables[0]
    assert '<w:insideV w:val="nil"' in tables[1] and '<w:tblHeader/>' not in tables[1] and '<w:cantSplit/>' in tables[1]
    page.locator('#body').fill('Introduction\n[[TABLE 2]]\nConclusion');page.locator('#word-inline-tables').check();page.get_by_role('button',name='Preview',exact=True).click()
    assert 'Second' in page.locator('#paper table').first.inner_text();assert page.locator('#paper table').first.locator('thead').count()==0
    page.get_by_role('button',name='Download DOCX',exact=True).click();page.wait_for_function("globalThis.testZip?.['word/document.xml']?.includes('Conclusion')")
    tables=re.findall(r'<w:tbl>.*?</w:tbl>',page.evaluate("testZip['word/document.xml']"),re.S);assert 'Second' in tables[0] and '<w:cantSplit/>' in tables[0];assert 'First' in tables[1] and '<w:tblHeader/>' in tables[1]
    assert not errors,errors;page.close()
    page,errors=load(b,'pdf');page.locator('#pdf-editor-section > summary').click();page.locator('#auto-clean').uncheck();page.on('dialog',lambda d:d.accept());page.locator('#pdf').set_input_files({'name':'fixture.pdf','mimeType':'application/pdf','buffer':b'%PDF source'});page.wait_for_function("document.querySelector('#page-info').textContent.includes('of 2')")
    page.evaluate('mockDoc.pages[1].rotation=90');page.get_by_text('Work with multiple pages',exact=True).click();page.locator('#pdf-page-range').fill('1,2');page.locator('#crop-left').fill('10');page.locator('#crop-top').fill('20');page.get_by_role('button',name='Download cropped copy',exact=True).click();page.wait_for_function('mockDoc.pages[1].box?.width===180')
    assert page.evaluate('mockDoc.pages[0].box')=={'x':10,'y':0,'width':190,'height':280}
    assert page.evaluate('mockDoc.pages[1].box')=={'x':20,'y':10,'width':180,'height':290}
    assert page.evaluate('mockDocs[0].pages.every(p=>!p.box)');assert not errors,errors;page.close();b.close()
    print('PASS: recognised Excel conditional-rule import and re-export; independent Word table settings; mixed-rotation crop')
