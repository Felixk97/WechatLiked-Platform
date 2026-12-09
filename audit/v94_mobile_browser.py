from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import json
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for w,h in [(320,720),(360,800),(390,844),(844,390),(1280,800)]:
  c=b.new_context(viewport={'width':w,'height':h},offline=True,accept_downloads=True); page=c.new_page();page.set_default_timeout(5000);err=[];req=[];page.on('pageerror',lambda e:err.append(str(e)));page.on('request',lambda r:req.append(r.url));page.set_content(Path('public/finance/index.html').read_text());l=page.locator
  l('#salary').fill('5000');assert l('#monthlyPrint91').is_visible();page.evaluate('window.print=()=>{}');l('#monthlyPrint91').click();assert '5,000.00' in l('#printReport').text_content();
  l('#toolView').select_option('planner');assert l('#plannerExport91').is_visible() and l('#plannerPrint91').is_visible();
  with page.expect_download() as d:l('#plannerExport91').click()
  assert d.value.suggested_filename.endswith('.xlsx');l('#plannerPrint91').click();assert '12-month salary planner' in l('#printReport').text_content()
  l('#toolView').select_option('batch');assert l('#batchEmpty94').is_visible() and l('#batchInputWrap94').is_hidden() and l('#batchResultWrap94').is_hidden();assert l('#batchLayout92').input_value()==('compact' if w<=560 else 'full');
  l('#batchAdd').click();l('[aria-label="Label row 1"]').fill('Example employee');l('[aria-label="Tax status row 1"]').select_option('resident');l('[aria-label="Monthly pay row 1"]').fill('5000');expect(l('#batchGross')).to_contain_text('60,000.00');assert l('#batchEmpty94').is_hidden()
  for mode in ['full','compact']:
   l('#batchLayout92').select_option(mode)
   for sel in ['#batchInputWrap94','#batchResultWrap94']:
    geom=l(sel).evaluate('e=>({width:e.clientWidth,scroll:e.scrollWidth,header:e.querySelector("thead th").getBoundingClientRect().toJSON(),height:e.querySelector("thead th").clientHeight})');assert geom['header']['width']>=149 and geom['height']<70,geom
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');
    if w<=560:assert geom['scroll']>geom['width'],geom;assert l(sel).evaluate('e=>{e.scrollLeft=100;return e.scrollLeft}')>0
    l(sel).evaluate('e=>e.scrollLeft=0')
  if w==390:l('#batch').screenshot(path='/mnt/data/LifeCare-V94-Mobile-Payroll.png')
  l('[aria-label="Remove row 1"]').click();assert l('#batchEmpty94').is_visible() and l('#batchResultWrap94').is_hidden();assert not err and not req,(err,req);results.append({'viewport':f'{w}x{h}','pass':True,'network_requests':len(req),'page_errors':len(err)});c.close()
 b.close()
print(json.dumps(results,indent=2))
