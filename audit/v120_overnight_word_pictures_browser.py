import os
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
from PIL import Image
from zipfile import ZipFile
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
    p1=Path(tmp.name)/'fictional-red.png';p2=Path(tmp.name)/'fictional-green.png'
    Image.new('RGB',(20,15),(220,30,10)).save(p1)
    Image.new('RGB',(22,18),(10,220,30)).save(p2)
    page.get_by_text('Insert picture',exact=True).click()
    page.get_by_label('Word picture').set_input_files(p1)
    expect(page.locator('#status')).to_contain_text('Picture inserted locally')
    page.get_by_label('Picture description').fill('Synthetic red diagram')
    page.get_by_label('Picture placement').select_option('before-table')
    page.get_by_label('Add instead of replace picture').check()
    page.get_by_label('Word picture').set_input_files(p2)
    expect(page.get_by_label('Select inserted picture').locator('option')).to_have_count(2)
    page.get_by_label('Picture description').fill('Synthetic green diagram')
    page.get_by_label('Picture placement').select_option('after-table')
    page.get_by_label('Picture alignment').select_option('right')
    page.locator('#word-draft-password').fill('synthetic password test')
    with page.expect_download() as dl: page.locator('#word-draft-save').click()
    dl.value.save_as(path)
    assert path.read_bytes().startswith(b'LCWORD03') and b'Second paragraph' not in path.read_bytes()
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
    page.get_by_text('Insert picture',exact=True).click()
    picker=page.get_by_label('Select inserted picture')
    assert picker.locator('option').count()==2
    assert page.get_by_label('Picture placement').input_value()=='before-table'
    assert page.get_by_label('Picture description').input_value()=='Synthetic red diagram'
    picker.select_option('1')
    assert page.get_by_label('Picture placement').input_value()=='after-table'
    assert page.get_by_label('Picture alignment').input_value()=='right'
    assert page.get_by_label('Picture description').input_value()=='Synthetic green diagram'
    doc=Path(tmp.name)/'restored.docx'
    with page.expect_download() as downloaded: page.get_by_role('button',name='Download DOCX',exact=True).click()
    downloaded.value.save_as(doc)
    with ZipFile(doc) as z:
        images=sorted(x for x in z.namelist() if x.startswith('word/media/') and x.endswith('.png'))
        assert len(images)==2,images
        from io import BytesIO
        pixels=[Image.open(BytesIO(z.read(name))).convert('RGB').getpixel((1,1)) for name in images]
        assert set(pixels)=={(220,30,10),(10,220,30)},pixels
        assert b'Synthetic green diagram' in z.read('word/document.xml')
    assert not externals,externals
    assert not errors,errors
    print('PASS actual Chromium Word Studio: encrypted export, new page, wrong-password preservation, restore two pictures with placement and alt text, verify actual DOCX includes original pixels, no external requests')
