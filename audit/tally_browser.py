"""Synthetic shared tally smoke test only. Requires both local staging servers.
Never point at a production host. No manual camera operation; manual barcode entry simulates scanning.
"""
import uuid, os, zipfile, xml.etree.ElementTree as ET
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright, expect
BASE='http://127.0.0.1:8766'
ADMIN='synthetic-admin-2026'
with sync_playwright() as p:
    browser=p.chromium.launch(**({"executable_path":os.environ["LC_TEST_CHROMIUM"]} if os.environ.get("LC_TEST_CHROMIUM") else {}))
    a=browser.new_context(accept_downloads=True); b=browser.new_context(accept_downloads=True,viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    one=a.new_page(); two=b.new_page(); name='test-'+uuid.uuid4().hex[:10]
    try:
        assert a.request.get(BASE+'/api/apps').json()['syntheticTally'], 'Start staging with --enable-tally'
        one.goto(BASE+'/'); expect(one.locator('#open-sample-tally')).to_be_visible(); one.locator('#open-sample-tally').click(); expect(one.locator('#test-notice')).to_be_visible()
        def sign(page,code,role):
            page.locator('#code').fill(code);page.locator('#saveCode').click();expect(page.locator('#roleInfo')).to_have_text(role,timeout=15000)
        sign(one,ADMIN,'Administrator'); expect(one.locator('#cs option[value="__new"]')).to_have_count(1,timeout=15000)
        one.locator('#cs').select_option('__new');one.locator('#company').fill(name)
        one.locator('#file').set_input_files({'name':'synthetic.csv','mimeType':'text/csv','buffer':b'name,barcode\nTest Person A,0001\nTest Person B,0002\n'})
        expect(one.locator('#pv')).to_contain_text('2 people ready');one.locator('#pAdd').click();expect(one.locator('#pv')).to_contain_text('Uploaded',timeout=15000)
        expect(one.locator('#bq option:checked')).to_contain_text(name,timeout=15000)
        event=one.locator('#bq').input_value();one.locator('#accessName').fill('Scanner A');one.locator('#inviteStaff').click();expect(one.locator('#inviteOutput')).not_to_have_value('',timeout=15000)
        expect(one.locator('#issuedCode')).to_be_visible(); assert one.locator('#issuedCode').input_value()==parse_qs(urlsplit(one.locator('#inviteOutput').input_value()).fragment)['join'][0]
        one.locator('#showInviteQR').click(); expect(one.locator('#inviteQR')).to_be_visible(); assert one.locator('#inviteQR').evaluate('(c)=>jsQR(c.getContext("2d").getImageData(0,0,c.width,c.height).data,c.width,c.height)?.data') == one.locator('#inviteOutput').input_value(); one.locator('#showInviteQR').click(); expect(one.locator('#inviteQR')).not_to_be_visible()
        two.goto(one.locator('#inviteOutput').input_value());expect(two.locator('#roleInfo')).to_have_text('Scanner staff',timeout=15000);expect(two.locator('#adminArea')).not_to_be_visible();expect(two.locator('#accountAccess')).not_to_be_visible();expect(two.locator('#issuedAccess')).not_to_be_visible();expect(two.locator(f'#bq option[value="{event}"]')).to_have_count(1,timeout=15000)
        two.locator('#bq').select_option(event);two.locator('[data-t="scan"]').click();expect(two.locator('#of')).to_contain_text('2 expected',timeout=15000)
        two.locator('#man').fill('0001');two.locator('#manBtn').click();expect(two.locator('#n')).to_have_text('1',timeout=15000)
        one.locator('[data-t="done"]').click();expect(one.locator('#n')).to_have_text('1',timeout=25000)
        two.wait_for_timeout(2600);two.locator('#man').fill('0001');two.locator('#manBtn').click();expect(two.locator('#flash')).to_contain_text('Already received',timeout=15000);expect(two.locator('#n')).to_have_text('1')
        # Offline write-ahead queue: no second device confirmation until restored.
        b.set_offline(True);two.locator('#man').fill('0002');two.locator('#manBtn').click();expect(two.locator('#of')).to_contain_text('1 waiting',timeout=15000);expect(two.locator('#n')).to_have_text('1');b.set_offline(False);expect(two.locator('#n')).to_have_text('2',timeout=30000);expect(one.locator('#n')).to_have_text('2',timeout=30000)
        one.evaluate("async()=>{if(!window.ExcelJS?.Workbook)throw Error('ExcelJS failed to initialize');const w=new ExcelJS.Workbook();w.addWorksheet('Sample tally').addRows([['Name','Barcode'],['Synthetic','0001']]);const bytes=await w.xlsx.writeBuffer();if(!bytes?.length)throw Error('Empty XLSX output');}")
        with one.expect_download() as dl: one.locator('#exa').click()
        export=dl.value; assert export.suggested_filename.endswith('.xlsx'), 'Excel export failed'
        with zipfile.ZipFile(export.path()) as z:
            text=z.read('xl/sharedStrings.xml').decode()
            assert '0001' in text and '0002' in text and 'Test Person A' in text and 'Test Person B' in text
        print('PASS: invitation QR round trip and Excel export contains both original barcodes and names.')
        print('PASS: dashboard, separate sign-in, CSV upload, leading zeros, shared tally, duplicate detection, offline queue and resynchronization.')
    finally:
        browser.close()
