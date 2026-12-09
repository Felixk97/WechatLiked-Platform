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
    cell=page.get_by_label('A2',exact=True);cell.fill('00123');cell.press('Enter');cell.click();page.get_by_role('button',name='Bold',exact=True).click()
    page.get_by_text('Range formatting',exact=True).click();page.get_by_label('Formatting range').fill('B2:C4');page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='Copy format to range').click()
    assert page.get_by_label('C4',exact=True).evaluate("e=>e.style.fontWeight")=='bold';assert page.get_by_label('A2',exact=True).inner_text()=='00123'
    page.get_by_role('button',name='Undo',exact=True).click();assert page.get_by_label('C4',exact=True).evaluate("e=>e.style.fontWeight")==''
    page.get_by_role('button',name='Redo',exact=True).click();assert page.get_by_label('C4',exact=True).evaluate("e=>e.style.fontWeight")=='bold'
    page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='Clear range formatting').click();assert page.get_by_label('C4',exact=True).evaluate("e=>e.style.fontWeight")==''
    assert not errors,errors;page.close()
    page,errors=load(b,'word');page.get_by_text('Optional table',exact=True).click();page.get_by_role('button',name='Edit table visually').click();page.get_by_label('Table row 1 column 1').fill('Name');page.get_by_label('Table row 1 column 2').fill('Value');page.get_by_role('button',name='Add table row').click();page.get_by_label('Table row 3 column 1').fill('A, B');page.get_by_label('Table row 3 column 2').fill('00123');page.get_by_role('button',name='Apply table',exact=True).click();assert page.locator('#paper table').inner_text().find('00123')>=0;page.get_by_role('button',name='Edit table visually').click();assert page.get_by_label('Table row 3 column 1').input_value()=='A, B';page.get_by_label('Table row 3 column 1').fill('unapplied');page.get_by_role('button',name='Cancel table editing').click();assert 'unapplied' not in page.locator('#word-table').input_value();page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2');assert not errors,errors;page.close();b.close();print('PASS: range format, history, visual Word table, cancel and mobile width')
