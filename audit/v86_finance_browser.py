import json
from pathlib import Path
from playwright.sync_api import sync_playwright
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width,height in [(320,720),(390,844),(844,390),(1280,800)]:
  ctx=b.new_context(viewport={'width':width,'height':height},offline=True);page=ctx.new_page();req=[];err=[];page.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:err.append(str(e)));page.set_content(Path('public/finance/index.html').read_text());l=page.locator
  l('#salary').fill('5000');l('#applyEstimate').click();l('#plannerCopy').click();assert '5,746.55' in l('#plannerEmployerMonth').text_content();assert '11 missing' in l('#plannerEmployerCoverage').text_content();l('#plannerFill').click();assert '68,958.60' in l('#plannerEmployerTotal').text_content();assert 'Full-year coverage' in l('#plannerEmployerCoverage').text_content()
  l('#plannerEmployerFields').evaluate('(el)=>el.closest("details").open=true');l('#plan-employerOther').fill('');assert '11 estimated' in l('#plannerEmployerCoverage').text_content();assert l('#plannerEmployerMonth').text_content()=='—';l('#plan-employerOther').fill('0');l('#plannerStatus').select_option('actual');assert '1 actual' in l('#plannerEmployerCoverage').text_content();assert '5,746.55' in l('#plannerEmployerActual').text_content();l('#year').select_option('2025');assert '12 missing' in l('#plannerEmployerCoverage').text_content();l('#year').select_option('2026');assert '68,958.60' in l('#plannerEmployerTotal').text_content();
  l('#annualIncome').fill('60000');l('#scenarioUseAnnual').click();l('#scenarioRaise').fill('500');l('#scenarioMonth').select_option('7');l('#scenarioBonus').fill('2000');assert '5,000.00' in l('#scenarioAdded').text_content();assert '550.00' in l('#scenarioTax').text_content();assert '4,450.00' in l('#scenarioGain').text_content();assert '11.00%'==l('#scenarioRate').text_content();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not req and not err,(req,err)
  if width==1280:l('#scenario').screenshot(path='/mnt/data/LifeCare-V86-Pay-Comparison-Preview.png')
  l('#reset').click();assert l('#scenarioBaseline').input_value()=='';assert l('#scenarioMonth').input_value()=='1';assert '12 missing' in l('#plannerEmployerCoverage').text_content();assert not req and not err
  results.append({'viewport':f'{width}x{height}','passed':True,'network_requests':len(req),'page_errors':len(err)});ctx.close()
 b.close()
print(json.dumps(results,indent=2))
