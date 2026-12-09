import json
from pathlib import Path
from playwright.sync_api import sync_playwright
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width,height in [(320,720),(390,844),(844,390),(1280,800)]:
  ctx=b.new_context(viewport={'width':width,'height':height},offline=True);page=ctx.new_page();req=[];err=[];page.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:err.append(str(e)));page.set_content(Path('public/finance/index.html').read_text());l=page.locator
  l('#projectionPanel summary').click();assert l('#projectionApply').is_disabled();l('#projectionRegular').fill('5000');l('#projectionRaise').fill('500');l('#projectionRaiseMonth').select_option('7');l('#projectionBonus').fill('2000');assert '65,000.00' in l('#projectionGross').text_content();assert '55,410.95' in l('#projectionNet').text_content();assert '1,720.00' in l('#projectionPCB').text_content();assert l('#projectionRows tr').count()==12;assert '12 not recorded' in l('#plannerCoverage').text_content()
  if width==1280:l('#projectionPanel').screenshot(path='/mnt/data/LifeCare-V87-Projection-Preview.png')
  l('#projectionApply').click();assert '12 estimated' in l('#plannerCoverage').text_content();assert '65,000.00' in l('#plannerTotal').text_content();l('#plannerStatus').select_option('actual');assert l('#projectionApply').is_disabled();l('#projectionStart').select_option('2');assert not l('#projectionApply').is_disabled();assert '1 preserved actual' in l('#projectionStatus').text_content();l('#projectionRegular').fill('6000');page.once('dialog',lambda d:d.dismiss());l('#projectionApply').click();assert '65,000.00' in l('#plannerTotal').text_content();page.once('dialog',lambda d:d.accept());l('#projectionApply').click();assert '1 actual' in l('#plannerCoverage').text_content();assert '76,000.00' in l('#plannerTotal').text_content();l('#year').select_option('2025');assert l('#projectionApply').is_disabled();l('#year').select_option('2026');assert not l('#projectionApply').is_disabled();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');l('#reset').click();assert l('#projectionRegular').input_value()=='';assert l('#projectionStart').input_value()=='1';assert l('#projectionApply').is_disabled();assert '12 not recorded' in l('#plannerCoverage').text_content();assert not req and not err,(req,err)
  results.append({'viewport':f'{width}x{height}','passed':True,'network_requests':len(req),'page_errors':len(err)});ctx.close()
 b.close()
print(json.dumps(results,indent=2))
