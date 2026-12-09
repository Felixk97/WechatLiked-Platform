from pathlib import Path
from playwright.sync_api import sync_playwright
import json
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for w,h in [(320,720),(390,844),(844,390),(1280,800)]:
  c=b.new_context(viewport={'width':w,'height':h},offline=True);page=c.new_page();page.set_default_timeout(5000);req=[];err=[];page.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:err.append(str(e)));page.on('dialog',lambda d:d.accept());page.set_content(Path('public/finance/index.html').read_text());l=page.locator
  l('nav a[href="#nonresident"]').click();assert l('#income').is_hidden() and l('#nonresident').is_visible();l('#nrProjectionPanel summary').click();l('#nrRegular').fill('5000');assert l('#nrProjectedTax').inner_text()=='—';l('#nrConfirm').check();assert '18,000.00' in l('#nrProjectedTax').inner_text();l('#nrRaise').fill('500');l('#nrRaiseMonth').select_option('7');l('#nrBonus').fill('2000');assert '19,500.00' in l('#nrProjectedTax').inner_text();assert l('#nrProjectionRows tr').count()==12;assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');assert l('#projectionRegular').input_value()==''
  if w==1280:l('#nrProjectionPanel').screenshot(path='/mnt/data/LifeCare-V90-Nonresident-Projection.png')
  l('#nrRegular').fill('5001');assert l('#nrProjectedTax').inner_text()=='—';l('#nrRegular').fill('5000');l('#year').select_option('2025');assert l('#nrProjectedTax').inner_text()=='—';l('#nrStart').select_option('10');assert l('#nrProjectedTax').inner_text()!='—';l('#year').select_option('2026');l('#toolView').select_option('pcb');l('#tp1Panel > summary').click();l('#tp1-old-lifestyle').fill('2000');l('#tp1-new-lifestyle').fill('1000');l('#tp1Panel details summary').click();assert '500.00' in l('#tp1ReviewRows').inner_text();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');l('#toolView').select_option('scenario');l('#fullComparePanel > summary').click();l('#fullComparePanel a[href="#projectionPanel"]').click();assert l('#planner').is_visible() and l('#scenario').is_hidden() and l('#projectionPanel').get_attribute('open') is not None;l('#reset').click();assert l('#nrRegular').input_value()=='' and l('#nrProjectedTax').inner_text()=='—';assert l('#nrStart').input_value()=='1';assert not req and not err,(req,err);results.append({'viewport':f'{w}x{h}','passed':True,'network_requests':len(req),'page_errors':len(err)});c.close()
 b.close()
print(json.dumps(results,indent=2))
