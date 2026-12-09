"""Isolated Chromium DOM fixture using actual Studio modules; no network/vendor libraries.
Tests UI and CSV/working-sheet operations, not the production module loader or XLSX/PDF/DOCX exports.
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
    if name=='studio':src=src.replace('new URLSearchParams(location.search)','new URLSearchParams("?tool='+tool+'")').replace("const offlineHost=['127.0.0.1','localhost','[::1]'].includes(location.hostname);",'const offlineHost=true;').replace("await import('./more.mjs')","globalThis.__modules.more")
    return '(async()=>{'+src+'\nreturn {'+','.join(exports)+'};})()'
def load(browser,tool):
    page=browser.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_default_timeout(3500);page.set_content(html);page.add_style_tag(content=(root/'studio/studio.css').read_text());page.evaluate('globalThis.__modules={}')
    for name in ['data','formula','report-workbook','native-pivot','design-core','resize-core','more','studio']:page.evaluate('async()=>{globalThis.__modules['+json.dumps(name)+']=await '+wrap(name,tool)+';}')
    return page,errors
with sync_playwright() as p:
    opts={'headless':True};
    if Path('/usr/bin/chromium').exists():opts.update(executable_path=__import__('browser_runtime').chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
    b=p.chromium.launch(**opts)
    page,errors=load(b,'excel');page.get_by_role('button',name='New',exact=True).click()
    def edit(cell,value):
        loc=page.locator('[aria-label="'+cell+'"]');loc.fill(value);loc.press('Enter')
    edit('C2','100');edit('C3','200');edit('C4','=SUM(C2:C3)');assert page.locator('[aria-label="C4"]').inner_text()=='300';edit('C2','150');assert page.locator('[aria-label="C4"]').inner_text()=='350'
    page.get_by_role('button',name='Undo',exact=True).click();assert page.locator('[aria-label="C4"]').inner_text()=='300';page.get_by_role('button',name='Undo',exact=True).click();assert page.locator('[aria-label="C4"]').inner_text()=='';page.get_by_role('button',name='Redo',exact=True).click();assert page.locator('[aria-label="C4"]').inner_text()=='300';page.get_by_role('button',name='Redo',exact=True).click();assert page.locator('[aria-label="C4"]').inner_text()=='350'
    h=page.locator('[aria-label="Resize column C"]');before=h.locator('..').bounding_box()['width'];h.press('ArrowRight');after=h.locator('..').bounding_box()['width'];assert after>before,(before,after);assert not errors,errors;print('PASS: Excel live formula, multi-step undo/redo, actual keyboard column resizing')
    page.get_by_role('button',name='Formulas',exact=True).click();page.locator('#formula').fill('=BAD()');page.locator('#formula-run').click();assert page.locator('#formula-result').inner_text().startswith('Error:');page.get_by_role('button',name='Close tools panel').click();page.get_by_role('button',name='Clear',exact=True).click();page.locator('#a').set_input_files({'name':'sales.csv','mimeType':'text/csv','buffer':b'Company,Month,Sales,Quantity\nCompany A,Jan,100,2\nCompany A,Jan,200,3\nCompany A,Feb,150,4\nCompany B,Jan,200,4\nCompany B,Feb,100,4\nCompany B,Feb,250,5'});page.wait_for_function("document.querySelector('#count').textContent.includes('6 data rows')");page.get_by_role('button',name='PivotTables',exact=True).click();page.locator('#pivot-preview').click();assert '1000' in page.locator('.excel-pivot-preview').inner_text();page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2');assert not errors,errors;print('PASS: Excel error feedback, CSV import, pivot preview, narrow viewport');page.close()
    page,errors=load(b,'word');page.locator('#body').fill('Local document test');page.wait_for_function("document.querySelector('#paper').textContent.includes('Local document test')");assert '3 words' in page.locator('.word-count').inner_text();page.locator('#align').select_option('center');page.wait_for_function("document.querySelector('#paper').style.textAlign==='center'");page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2');assert not errors,errors;print('PASS: Word live preview, word count, alignment and narrow viewport');page.close()
    page,errors=load(b,'codes');assert page.locator('.scanner-card').is_hidden();page.get_by_role('button',name='Scan codes',exact=True).click();assert page.locator('.scanner-card').is_visible();page.get_by_role('button',name='Generate codes',exact=True).click();assert page.locator('.scanner-card').is_hidden();page.locator('#type').select_option('CODE128');assert page.locator('#pattern').is_hidden();page.locator('#type').select_option('qr');assert page.locator('#pattern').is_visible();assert not errors,errors;print('PASS: QR generator/scanner navigation and code-specific controls');page.close()
    page,errors=load(b,'pdf');page.locator('#pdf-editor-section > summary').click();assert page.locator('.pdf-page-nav #prev').is_visible();assert page.locator('.pdf-page-nav #page').is_visible();assert page.locator('.pdf-page-nav #next').is_visible();assert not errors,errors;print('PASS: PDF page navigation placed beside preview (no PDF loaded)');page.close();b.close()
