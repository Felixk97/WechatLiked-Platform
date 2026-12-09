"""Offline synthetic DOM test for V82 finance tooltips. Run from project root."""
import argparse, json
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--chromium');args=p.parse_args()
html=Path('public/finance/index.html').read_text();results=[]
with sync_playwright() as pw:
    launch={'headless':True,'args':['--no-sandbox']}
    if args.chromium: launch['executable_path']=args.chromium
    browser=pw.chromium.launch(**launch)
    for width,height in [(320,720),(390,844),(844,390),(1280,800)]:
        ctx=browser.new_context(viewport={'width':width,'height':height},offline=True);page=ctx.new_page();requests=[];errors=[]
        page.on('request',lambda r:requests.append(r.url));page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_content(html)
        page.locator('#salary').fill('3250');page.locator('#applyEstimate').click();assert page.locator('#epfMonthly').input_value()=='359';assert page.locator('#socsoMonthly').input_value()=='16.25';assert page.locator('#eisMonthly').input_value()=='6.5'
        page.locator('#salary').fill('5000');page.locator('#bonus').fill('5000');page.locator('#applyEstimate').click();assert '510.00' in page.locator('#pcbTotal').inner_text();page.locator('#useForecast').click();assert page.locator('#annualIncome').input_value()=='65000'
        page.locator('#childFields').locator('xpath=..').locator('summary').click();page.locator('#childStandard').fill('2');page.locator('#childShare').select_option('0.5');page.locator('#applyChild').click();assert page.locator('#r-child').input_value()=='2000'
        # Hover and focus each small ! icon; tooltip content must become visible.
        page.locator('[aria-describedby="tip100"]').hover();assert page.locator('#tip100').is_visible()
        page.locator('[aria-describedby="tip50"]').focus();assert page.locator('#tip50').is_visible()
        page.locator('#year').select_option('2025');assert page.locator('#r-tourism').count()==0;page.locator('#year').select_option('2026');assert page.locator('#r-tourism').count()==1;assert page.locator('#lindungMonthly').is_disabled();page.locator('#month').select_option('6');assert page.locator('#lindungMonthly').is_enabled();page.locator('#lindungMonthly').fill('33');page.locator('#month').select_option('5');assert page.locator('#lindungMonthly').input_value()==''
        page.locator('#r-serious').evaluate("e=>e.closest('details').open=true");page.locator('#r-serious').fill('10000');assert '0.00' in page.locator('#out-vaccination').inner_text().split('remaining available cap')[1];assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');assert page.locator('#error').inner_text()=='';assert not errors,errors
        ctx.set_offline(False);assert page.evaluate("fetch('https://example.invalid/fictional-test').then(()=>false,()=>true)");assert not requests,requests
        page.locator('#reset').click();assert page.locator('#salary').input_value()=='';assert page.locator('#annualIncome').input_value()=='';assert page.locator('#r-child').input_value()=='';results.append({'viewport':f'{width}x{height}','status':'PASS','offline_DOM':True,'tooltips_hover_focus':True,'network_requests':len(requests),'reset':True});ctx.close()
    browser.close()
print(json.dumps(results,indent=2))
