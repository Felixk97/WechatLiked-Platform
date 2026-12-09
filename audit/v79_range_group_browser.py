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
    if name=='studio':src=src.replace('new URLSearchParams(location.search)','new URLSearchParams("?tool='+tool+'")').replace("const offlineHost=['127.0.0.1','localhost','[::1]'].includes(location.hostname);",'const offlineHost=true;').replace("await import('./more.mjs')","globalThis.__modules.more").replace("await import('./design.mjs')","globalThis.__modules.design")
    return '(async()=>{'+src+'\nreturn {'+','.join(exports)+'};})()'
def load(browser,tool):
    page=browser.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_default_timeout(3500);page.set_content(html);page.add_style_tag(content=(root/'studio/studio.css').read_text());page.evaluate('globalThis.__modules={}')
    for name in ['data','formula','report-workbook','native-pivot','design-core','resize-core','more','design','studio']:page.evaluate('async()=>{globalThis.__modules['+json.dumps(name)+']=await '+wrap(name,tool)+';}')
    return page,errors
with sync_playwright() as p:
    opts={'headless':True}
    if Path('/usr/bin/chromium').exists():opts.update(executable_path=__import__('browser_runtime').chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
    b=p.chromium.launch(**opts)
    page,errors=load(b,'excel');page.get_by_role('button',name='New',exact=True).click()
    def edit(cell,value):
        loc=page.get_by_label(cell,exact=True);loc.fill(value);loc.press('Enter')
    edit('A2','2');edit('A3','3');edit('A4','4');edit('B2','10');edit('C2','=A2*$B$2')
    page.get_by_text('Fill values',exact=True).click();page.get_by_label('Fill range').fill('C2:C4');page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='Fill formulas down',exact=True).click();assert page.get_by_label('C3',exact=True).inner_text()=='30';assert page.get_by_label('C4',exact=True).inner_text()=='40'
    page.get_by_role('button',name='Undo',exact=True).click();assert page.get_by_label('C3',exact=True).inner_text()=='';page.get_by_role('button',name='Redo',exact=True).click();assert page.get_by_label('C3',exact=True).inner_text()=='30';edit('B2','20');assert page.get_by_label('C4',exact=True).inner_text()=='80'
    page.get_by_label('Fill range').fill('C2:C4');page.get_by_role('button',name='Fill formulas down',exact=True).click();assert 'blank destination' in page.locator('#status').inner_text();assert page.get_by_label('C4',exact=True).inner_text()=='80';assert not errors,errors;page.close()
    page,errors=load(b,'pdf');page.locator('#pdf-editor-section > summary').click();page.get_by_text('Work with multiple pages',exact=True).click();page.get_by_label('Page selection',exact=True).fill('3,1-2');page.get_by_role('button',name='Extract selected pages',exact=True).click();assert 'Choose a PDF first' in page.locator('#status').inner_text();page.get_by_role('button',name='Delete selected pages',exact=True).click();assert 'Choose a PDF first' in page.locator('#status').inner_text();assert not errors,errors;page.close();b.close();print('PASS: formula fill, recalculation, undo/redo, overwrite prevention and PDF controls without loaded document')
