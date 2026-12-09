"""Synthetic offline finance UI/privacy test. Run from project root; requires Playwright."""
import argparse, json
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--chromium');p.add_argument('--url',default=(Path('public/finance/index.html').resolve()).as_uri());args=p.parse_args()
uri=args.url;report=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=args.chromium,headless=True)
    for width,height in [(320,720),(390,844),(844,390),(1280,800)]:
        ctx=browser.new_context(viewport={'width':width,'height':height},offline=False);page=ctx.new_page();requests=[];errors=[]
        page.on('request',lambda r: requests.append(r.url) if r.url.startswith(('http://','https://')) else None);page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(uri);requests.clear();ctx.set_offline(True);page.locator('#salary').fill('5000');page.locator('#bonus').fill('5000');page.locator('#applyEstimate').click();assert '10,000.00' in page.locator('#gross').inner_text();assert '510.00' in page.locator('#pcbTotal').inner_text();page.locator('#useForecast').click();assert page.locator('#annualIncome').input_value()=='65000';page.locator('#r-epf').fill('6600');assert '13,000.00' in page.locator('#reliefTotal').inner_text();assert '1,720.00' in page.locator('#afterTax').inner_text();page.locator('#annualPCB').fill('2000');assert '280.00' in page.locator('#refund').inner_text();page.locator('#year').select_option('2025');assert page.locator('#r-tourism').count()==0;page.locator('#year').select_option('2026');assert page.locator('#r-tourism').count()==1;assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');assert page.locator('#error').inner_text()=='';assert not errors,errors
        # confirm the page policy blocks attempted transmission, even if online; no real request should reach a server.
        ctx.set_offline(False);assert page.evaluate("fetch('https://example.invalid/fictional-test').then(()=>false,()=>true)");assert not requests,requests
        page.locator('#reset').click();assert page.locator('#salary').input_value()=='';assert page.locator('#annualIncome').input_value()=='';assert page.locator('#r-epf').input_value()=='';page.locator('#salary').fill('12345');page.reload();assert page.locator('#salary').input_value()=='';report.append({'viewport':f'{width}x{height}','status':'PASS','offline':True,'network_requests':len(requests),'reset_and_reload':True});ctx.close()
    browser.close()
print(json.dumps(report,indent=2))
