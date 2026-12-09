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
    edit('A2','00123');edit('B2','Company');edit('A3','old');edit('C5','=1+2')
    page.get_by_text('Fill values',exact=True).click();page.get_by_label('Fill range').fill('A2:B4');page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='Fill down',exact=True).click();assert page.get_by_label('A4',exact=True).inner_text()=='00123';assert page.get_by_label('B4',exact=True).inner_text()=='Company'
    page.get_by_role('button',name='Undo',exact=True).click();assert page.get_by_label('A3',exact=True).inner_text()=='old';page.get_by_role('button',name='Redo',exact=True).click();assert page.get_by_label('A3',exact=True).inner_text()=='00123'
    page.get_by_label('Fill range').fill('A2:C2');page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='Fill right',exact=True).click();assert page.get_by_label('C2',exact=True).inner_text()=='00123'
    page.get_by_label('Fill range').fill('A5:C5');page.get_by_role('button',name='Fill right',exact=True).click();assert page.get_by_label('C5',exact=True).inner_text()=='3';assert not errors,errors;page.close()
    page,errors=load(b,'word');page.get_by_text('Optional table',exact=True).click();page.get_by_role('button',name='Edit table visually').click();page.get_by_label('Table row 1 column 1').fill('Name');page.get_by_label('Table row 1 column 2').fill('ID');page.get_by_label('Table row 2 column 1').fill('Alice');page.get_by_label('Table row 2 column 2').fill('00123');page.get_by_role('button',name='Insert row above').click();assert page.get_by_label('Table row 3 column 2').input_value()=='00123';page.get_by_role('button',name='Insert column before').click();assert page.get_by_label('Table row 3 column 3').input_value()=='00123';page.get_by_role('button',name='Delete selected column').click();assert page.get_by_label('Table row 3 column 2').input_value()=='00123';page.get_by_role('button',name='Delete selected row').click();assert page.get_by_label('Table row 2 column 1').input_value()=='Alice';page.get_by_role('button',name='Apply table',exact=True).click();assert '00123' in page.locator('#paper table').inner_text();assert not errors,errors;page.close()
    page,errors=load(b,'design');assert page.locator('#d-snap').get_attribute('title').find('Alt/Option')>=0;assert not errors,errors;page.close();b.close();print('PASS: Excel fill and history, formula protection, Word targeted table controls, Design snapping control')
