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
    edit('A2','Alpha');edit('A3','alpha');edit('B2','=A2');page.get_by_role('button',name='+',exact=True).click();edit('A2','Alpha');page.get_by_role('button',name='Sheet1',exact=True).click();page.get_by_label('Find in working sheet').fill('alpha');page.get_by_label('Search all working sheets').check();page.get_by_label('Go to cell address').fill('A3');page.get_by_role('button',name='Go to cell',exact=True).click();page.get_by_role('button',name='Find next',exact=True).click();assert page.get_by_role('button',name='Sheet2',exact=True).get_attribute('aria-current')=='true';page.get_by_role('button',name='Sheet1',exact=True).click();page.get_by_text('Find & Replace',exact=True).click();page.get_by_label('Replacement text').fill('Beta');page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='Replace all in sheet',exact=True).click();assert page.get_by_label('A2',exact=True).inner_text()=='Beta';assert page.get_by_label('A3',exact=True).inner_text()=='Beta';page.get_by_role('button',name='Undo',exact=True).click();assert page.get_by_label('A2',exact=True).inner_text()=='Alpha';page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2');assert not errors,errors;page.close()
    page,errors=load(b,'word');page.get_by_text('Individual page margins',exact=True).click();page.get_by_label('Use different margins on each side').check();page.get_by_label('top page margin').fill('10');page.get_by_label('right page margin').fill('20');page.get_by_label('bottom page margin').fill('30');page.get_by_label('left page margin').fill('40');page.wait_for_function("document.querySelector('#paper').style.padding==='10mm 20mm 30mm 40mm'");page.get_by_label('Use different margins on each side').uncheck();page.wait_for_function("document.querySelector('#paper').style.padding==='25mm'");assert not errors,errors;page.close();b.close()
    print('PASS: workbook search, replace/undo, mobile width and Word margins')
