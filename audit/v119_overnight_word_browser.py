import os
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
tmp=TemporaryDirectory(prefix='lifecare-word-')
path=Path(tmp.name)/'synthetic-roundtrip.lcword'
base=os.getenv('LIFECARE_TEST_URL','http://127.0.0.1:18792').rstrip('/')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('LIFECARE_CHROMIUM') or None,headless=True,args=['--no-sandbox'])
    c=b.new_context(accept_downloads=True,viewport={'width':1440,'height':960})
    errors=[]; externals=[]
    c.on('request',lambda r:externals.append(r.url) if not r.url.startswith((base+'/','blob:','data:')) else None)
    def open_word():
        page=c.new_page();page.on('pageerror',lambda err:errors.append(str(err)))
        page.goto(base+'/studio/?tool=word')
        page.locator('#body').wait_for()
        page.locator('#auto-clean').uncheck()
        page.get_by_text('Encrypted draft recovery',exact=True).click()
        return page
    page=open_word()
    page.locator('#title').fill('Synthetic recovery')
    page.locator('#body').fill('First heading\nSecond paragraph')
    page.locator('#body').evaluate('(el)=>{el.focus();el.setSelectionRange(0,5)}')
    page.get_by_role('button',name='Bold selection',exact=True).click()
    page.get_by_text('Optional table',exact=True).click()
    page.locator('#word-table').fill('Item,Count\nFictional,3')
    page.locator('#word-table-style').select_option('blue')
    page.get_by_text('Headers, footers & page numbers',exact=True).click()
    page.locator('#word-header-text').fill('Example header')
    page.locator('#word-page-number').check()
    page.locator('#word-draft-password').fill('synthetic password test')
    with page.expect_download() as dl: page.locator('#word-draft-save').click()
    dl.value.save_as(path)
    assert path.read_bytes().startswith(b'LCWORD02') and b'Second paragraph' not in path.read_bytes()
    page.close()
    page=open_word()
    page.locator('#word-draft-password').fill('wrong password test')
    page.locator('#word-draft-file').set_input_files(path)
    page.locator('#word-draft-open').click()
    expect(page.locator('#status')).to_contain_text('Wrong password')
    assert page.locator('#body').input_value()==''
    page.locator('#word-draft-password').fill('synthetic password test')
    page.locator('#word-draft-file').set_input_files(path)
    page.locator('#word-draft-open').click()
    expect(page.locator('#status')).to_contain_text('Encrypted draft restored')
    assert page.locator('#title').input_value()=='Synthetic recovery'
    assert page.locator('#body').input_value()=='First heading\nSecond paragraph'
    assert page.locator('#paper p span').first.evaluate("e=>e.style.fontWeight")=='bold'
    assert page.locator('#word-table').input_value()=='Item,Count\nFictional,3'
    assert page.locator('#word-table-style').input_value()=='blue'
    assert page.locator('#word-header-text').input_value()=='Example header'
    assert page.locator('#word-page-number').is_checked()
    assert not externals,externals
    assert not errors,errors
    print('PASS actual Chromium Word Studio: encrypted export, new page, wrong-password preservation, restore body/inline formatting/table/header/page numbers; no external requests')
