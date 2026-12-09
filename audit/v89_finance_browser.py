from pathlib import Path
from playwright.sync_api import sync_playwright
import json
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for w,h in [(320,720),(390,844),(844,390),(1280,800)]:
  c=b.new_context(viewport={'width':w,'height':h},offline=True);page=c.new_page();page.set_default_timeout(5000);req=[];err=[];page.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:err.append(str(e)));page.on('dialog',lambda d:d.accept());page.set_content(Path('public/finance/index.html').read_text());l=page.locator
  l('#toolView').select_option('nonresident');assert l('#income').is_hidden();assert l('#nonresident').is_visible();l('#nrConfirm').check();l('#nrAnnual').fill('60000');l('#nrPCB').fill('12000');l('#nrPay').fill('5000');assert '18,000.00' in l('#nrTax').inner_text();assert '6,000.00' in l('#nrBalance').inner_text();assert '1,500.00' in l('#nrMonthly').inner_text()
  l('#toolView').select_option('all');l('#month').select_option('6');l('#toolView').select_option('pcb');l('#tp3Panel summary').click();assert l('#tp3Apply').is_disabled()
  for prefix,vals in [('prev',[20000,2200,500,100]),('now',[5000,550,100,20])]:
   for k,v in zip(['ytd','epfYtd','pcbYtd','zakatYtd'],vals):l(f'#tp3-{prefix}-{k}').fill(str(v))
  l('#tp3Apply').click();assert l('#ytd').input_value()=='25000';assert l('#epfYtd').input_value()=='2750';assert l('#pcbYtd').input_value()=='600';assert l('#zakatYtd').input_value()=='120';l('#tp3Apply').click();assert l('#ytd').input_value()=='25000'
  l('#tp1Panel > summary').click();l('#tp1-old-lifestyle').fill('2000');l('#tp1-new-lifestyle').fill('1000');assert '500.00' in l('#tp1New').inner_text();assert '2,500.00' in l('#tp1Total').inner_text();l('#tp1Apply').click();assert l('#declared').input_value()=='2500';l('#year').select_option('2025');assert l('#tp1Apply').is_disabled() and l('#tp3Apply').is_disabled();l('#year').select_option('2026');
  l('#toolView').select_option('planner');l('#projectionPanel summary').click();l('#projectionRegular').fill('5000');l('#projectionProfile').select_option('senior');assert not l('#projectionApply').is_disabled();l('#projectionProfile').select_option('foreign');assert not l('#projectionApply').is_disabled();l('#projectionRegular').fill('5001');assert l('#projectionApply').is_disabled();l('#projectionRegular').fill('5000');l('#projectionProfile').select_option('standard');assert not l('#projectionApply').is_disabled();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');
  l('#toolView').select_option('nonresident');assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');
  if w==1280:l('#nonresident').screenshot(path='/tmp/v90-v89-regression.png')
  l('#reset').click();assert l('#nrTax').inner_text()=='—';assert l('#nrAnnual').input_value()=='';assert l('#tp3-prev-ytd').input_value()=='';assert l('#projectionProfile').input_value()=='standard';assert not req and not err,(req,err);results.append({'viewport':f'{w}x{h}','passed':True,'network_requests':len(req),'page_errors':len(err)});c.close()
 b.close()
print(json.dumps(results,indent=2))
