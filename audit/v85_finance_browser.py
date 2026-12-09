import json
from pathlib import Path
from playwright.sync_api import sync_playwright
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width,height in [(320,720),(390,844),(844,390),(1280,800)]:
  ctx=b.new_context(viewport={'width':width,'height':height},offline=True); page=ctx.new_page(); req=[]; err=[];page.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:err.append(str(e)));page.set_content(Path('public/finance/index.html').read_text()); l=page.locator
  l('#salary').fill('5000');l('#applyEstimate').click();net=l('#net').inner_text();assert '5,746.55' in l('#employerTotal').inner_text();l('#employerOther').fill('100');assert '5,846.55' in l('#employerTotal').inner_text();assert l('#net').inner_text()==net
  l('#employerEPFOverride').fill('700');assert '5,896.55' in l('#employerTotal').inner_text();assert 'manual overrides' in l('#employerStatus').inner_text();l('#employerClear').click();assert '5,746.55' in l('#employerTotal').inner_text()
  l('#epfProfile').select_option('manual');assert l('#employerTotal').inner_text()=='—';l('#employerEPFOverride').fill('0');assert '5,096.55' in l('#employerTotal').inner_text();l('#employerClear').click()
  l('#epfProfile').select_option('foreign-2');l('#salary').fill('6710');assert l('#employerTotal').inner_text()=='—';l('#salary').fill('5000');l('#workerType').select_option('foreign');l('#eisEligibility').select_option('not-eligible');assert '5,186.65' in l('#employerTotal').inner_text()
  l('#year').select_option('2025');assert l('#employerTotal').inner_text()=='—';l('#month').select_option('10');assert '5,186.65' in l('#employerTotal').inner_text()
  l('#reset').click();assert l('#employerEPFOverride').input_value()=='';assert '0.00' in l('#employerTotal').inner_text();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not req and not err,(req,err)
  if width==1280:
   l('#salary').fill('5000');l('#employer').screenshot(path='/tmp/v85-employer.png')
  results.append({'viewport':f'{width}x{height}','passed':True,'network_requests':len(req),'page_errors':len(err)});ctx.close()
 b.close()
print(json.dumps(results,indent=2))
