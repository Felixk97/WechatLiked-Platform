from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from zipfile import ZipFile, ZIP_DEFLATED
import json, tempfile
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for w,h in [(320,720),(390,844),(844,390),(1280,800)]:
  c=b.new_context(viewport={'width':w,'height':h},offline=True,accept_downloads=True);page=c.new_page();page.set_default_timeout(7000);req=[];err=[];page.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:err.append(str(e)));page.on('dialog',lambda d:d.accept());page.set_content(Path('public/finance/index.html').read_text());l=page.locator
  l('#toolView').select_option('batch');assert l('#batch').is_visible() and l('#income').is_hidden()
  l('#batchAdd').click();l('[aria-label="Label row 1"]').fill('Test A');l('[aria-label="Tax status row 1"]').select_option('resident');l('[aria-label="Monthly pay row 1"]').fill('5000');assert '60,000.00' in l('#batchGross').inner_text();assert not l('#batchExport').is_disabled()
  l('#batchAdd').click();assert l('#batchExport').is_disabled();l('[aria-label="Remove row 2"]').click();assert not l('#batchExport').is_disabled()
  with tempfile.TemporaryDirectory() as tmp:
   path=Path(tmp)/'export.xlsx'
   with page.expect_download() as event:l('#batchExport').click()
   event.value.save_as(path)
   with ZipFile(path) as z:
    assert z.testzip() is None;assert b'Test A' in z.read('xl/worksheets/sheet1.xml');assert b'Annual results' in z.read('xl/workbook.xml')
    compressed=Path(tmp)/'compressed.xlsx'
    with ZipFile(compressed,'w',compression=ZIP_DEFLATED) as out:
     for n in z.namelist():out.writestr(n,z.read(n))
   l('[aria-label="Remove row 1"]').click();l('#batchFile').set_input_files(compressed);expect(l('#batchMessage')).to_contain_text('Imported 1');assert l('[aria-label="Label row 1"]').input_value()=='Test A';assert '60,000.00' in l('#batchGross').inner_text()
   with ZipFile(path) as z:
    bad=Path(tmp)/'bad.xlsx'
    with ZipFile(bad,'w',compression=ZIP_DEFLATED) as out:
     for n in z.namelist():out.writestr(n,z.read(n).replace(b'<v>5000</v>',b'<f>1+1</f><v>5000</v>') if n=='xl/worksheets/sheet1.xml' else z.read(n))
   l('#batchFile').set_input_files(bad);expect(l('#batchMessage')).to_contain_text('Formulas are not allowed');assert l('[aria-label="Label row 1"]').input_value()=='Test A'
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
  page.evaluate('window.print=()=>{}');l('#batchPrint').click();assert 'Test A' in l('#printReport').text_content();page.emulate_media(media='print');assert l('#printReport').is_visible() and not l('#batch').is_visible()
  if w==1280:page.pdf(path='/tmp/v91-print.pdf',prefer_css_page_size=True)
  page.emulate_media(media='screen');l('#toolView').select_option('residency');l('#resDays').fill('182');assert '7(1)(a)' in l('#resResult').inner_text();l('#resDays').fill('90');
  for i in range(1,4):l('#resHistory'+str(i)).select_option('yes')
  assert '7(1)(c)' in l('#resResult').inner_text();l('#levyConfirm').check();l('#levyTax').fill('1000');l('#levyType1').select_option('otherOther');l('#levyPaid1').fill('150');assert '850.00' in l('#levyResult').inner_text();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
  l('#toolView').select_option('batch');l('#year').select_option('2025');assert l('#batchInputRows tr').count()==0;l('#year').select_option('2026');assert l('#batchInputRows tr').count()==1
  page.evaluate("document.querySelectorAll('.batch-table').forEach(el=>el.scrollLeft=0)")
  if w==1280:l('#batch').screenshot(path='/mnt/data/LifeCare-V91-Payroll-Preview.png')
  l('#toolView').select_option('income');l('#salary').fill('5000');l('#applyEstimate').click();l('#toolView').select_option('batch');l('#monthlyPrint91').click();assert 'Monthly salary calculation' in l('#printReport').text_content() and '5,000.00' in l('#printReport').text_content();
  with page.expect_download() as pe:l('#plannerExport91').click()
  assert pe.value.suggested_filename=='LifeCare-planner-YA2026.xlsx';l('#plannerPrint91').click();assert 'Missing' in l('#printReport').text_content();
  l('#reset').click();assert l('#batchInputRows tr').count()==0 and l('#resDays').input_value()=='';assert not req and not err,(req,err);results.append({'viewport':f'{w}x{h}','passed':True,'network_requests':len(req),'page_errors':len(err)});c.close()
 b.close()
print(json.dumps(results,indent=2))
