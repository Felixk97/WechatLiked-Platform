import json
from pathlib import Path
from playwright.sync_api import sync_playwright
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width,height in [(320,720),(390,844),(844,390),(1280,800)]:
  ctx=b.new_context(viewport={'width':width,'height':height},offline=True);page=ctx.new_page();page.set_default_timeout(5000);req=[];err=[];page.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:err.append(str(e)));page.set_content(Path('public/finance/index.html').read_text());l=page.locator
  l('#projectionPanel summary').click();l('#projectionRegular').fill('5000');l('#projectionRaise').fill('500');l('#projectionRaiseMonth').select_option('7');l('#projectionBonus').fill('2000');l('#fullComparePanel > summary').click();assert '4,024.30' in l('#fullCompareGain').text_content();assert '4,006.80' in l('#fullCompareNet').text_content();assert '382.50' in l('#fullCompareTax').text_content();assert '5,358.20' in l('#fullCompareEmployer').text_content();assert l('#fullCompareMonths tr').count()==12
  if width==1280:l('#fullComparePanel').screenshot(path='/mnt/data/LifeCare-V88-Comparison-Preview.png')
  l('#reconcilePanel > summary').click();assert '12 months' in l('#reconcileStatus').text_content();l('#projectionApply').click();assert '1,681.50' in l('#reconcileTax').text_content();assert '38.50' in l('#reconcileBalance').text_content();assert '55,449.45' in l('#reconcileCash').text_content();l('#plannerClearMonth').click();assert '12 months' in l('#reconcileStatus').text_content();assert l('#reconcileTax').text_content()=='—';assert '4,024.30' in l('#fullCompareGain').text_content();l('#projectionStart').select_option('2');assert l('#fullCompareGain').text_content()=='—';l('#projectionStart').select_option('1');l('#year').select_option('2025');assert 'YA2025' in l('#fullCompareStatus').text_content();l('#year').select_option('2026');assert 'YA2026' in l('#fullCompareStatus').text_content();l('#reset').click();assert l('#fullCompareGain').text_content()=='—';assert l('#reconcileCash').text_content()=='—';assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not req and not err,(req,err)
  results.append({'viewport':f'{width}x{height}','passed':True,'network_requests':len(req),'page_errors':len(err)});ctx.close()
 b.close()
print(json.dumps(results,indent=2))
