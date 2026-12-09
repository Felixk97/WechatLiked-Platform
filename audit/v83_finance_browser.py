"""Offline synthetic browser audit for V83 contribution-profile UI. Run from project root."""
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
        assert page.locator('#lindungStatus').input_value()=='on'
        # Default local employee profile; LINDUNG is off-season until June 2026.
        page.locator('#salary').fill('3250');page.locator('#applyEstimate').click()
        assert page.locator('#epfMonthly').input_value()=='359'
        assert page.locator('#socsoMonthly').input_value()=='16.25'
        assert page.locator('#eisMonthly').input_value()=='6.5'
        assert page.locator('#lindungMonthly').input_value()==''
        # Local opt-out date warning, then foreign employee: 2% EPF, no EIS, mandatory LINDUNG.
        page.locator('#month').select_option('6');assert 'June 2026 contribution is mandatory' in page.locator('#profileNote').inner_text()
        page.locator('#lindungStatus').select_option('off');assert 'were mandatory even if the employee opted out later' in page.locator('#profileNote').inner_text()
        page.locator('#lindungStatus').select_option('on')
        page.locator('#workerType').select_option('local-new');page.locator('#month').select_option('7');page.locator('#lindungStatus').select_option('off')
        assert 'New employees first entering PERKESO must contribute' in page.locator('#profileNote').inner_text()
        page.locator('#applyEstimate').click();assert page.locator('#lindungMonthly').input_value()=='24.35'
        page.locator('#salary').fill('1751');page.locator('#workerType').select_option('foreign');page.locator('#epfProfile').select_option('foreign-2')
        assert 'Foreign workers are not covered by EIS' in page.locator('#profileNote').inner_text()
        page.locator('#lindungStatus').select_option('off');assert 'remains mandatory' in page.locator('#profileNote').inner_text()
        page.locator('#applyEstimate').click();assert page.locator('#lindungMonthly').input_value()=='13.15'
        page.locator('#eisEligibility').select_option('not-eligible');page.locator('#lindungStatus').select_option('on')
        page.locator('#month').select_option('6');page.locator('#applyEstimate').click()
        assert page.locator('#epfMonthly').input_value()=='36'
        assert page.locator('#socsoMonthly').input_value()=='8.75'
        assert page.locator('#eisMonthly').input_value()=='0'
        assert page.locator('#lindungMonthly').input_value()=='13.15'
        # Category 2 removes employee SOCSO share.
        page.locator('#socsoCategory').select_option('second');page.locator('#applyEstimate').click()
        assert page.locator('#socsoMonthly').input_value()=='0'
        # Malaysian age 60+ profile: no employee EPF and no second-category SOCSO/EIS.
        page.locator('#salary').fill('3250');page.locator('#epfProfile').select_option('malaysian-60')
        page.locator('#eisEligibility').select_option('not-eligible');page.locator('#lindungStatus').select_option('on')
        page.locator('#socsoCategory').select_option('second');page.locator('#applyEstimate').click()
        assert page.locator('#epfMonthly').input_value()=='0'
        assert page.locator('#socsoMonthly').input_value()=='0'
        assert page.locator('#eisMonthly').input_value()=='0'
        assert page.locator('#lindungMonthly').input_value()=='24.35'
        # Manual categories must not be guessed; user can still enter actual payslip deductions.
        page.locator('#epfProfile').select_option('manual');page.locator('#socsoCategory').select_option('manual')
        page.locator('#eisEligibility').select_option('manual');page.locator('#lindungStatus').select_option('manual')
        page.locator('#applyEstimate').click();assert 'requires a manual payslip amount' in page.locator('#error').inner_text()
        for field,value in [('#epfMonthly','100'),('#socsoMonthly','10'),('#eisMonthly','0'),('#lindungMonthly','13'),('#otherMonthly','0')]:page.locator(field).fill(value)
        assert page.locator('#error').inner_text()==''
        # LINDUNG is not calculated before June 2026 or in YA2025.
        page.locator('#month').select_option('5');assert page.locator('#lindungMonthly').is_disabled();assert page.locator('#lindungMonthly').input_value()==''
        page.locator('#year').select_option('2025');assert page.locator('#lindungMonthly').is_disabled()
        # PCB and annual forecast regression.
        page.locator('#year').select_option('2026');page.locator('#month').select_option('1')
        page.locator('#workerType').select_option('local');page.locator('#epfProfile').select_option('standard');page.locator('#socsoCategory').select_option('first');page.locator('#eisEligibility').select_option('eligible');page.locator('#lindungStatus').select_option('on')
        page.locator('#salary').fill('5000');page.locator('#bonus').fill('5000');page.locator('#applyEstimate').click()
        assert '510.00' in page.locator('#pcbTotal').inner_text();page.locator('#useForecast').click();assert page.locator('#annualIncome').input_value()=='65000'
        # Child-relief tooltips remain accessible.
        page.locator('#childFields').locator('xpath=..').locator('summary').click();page.locator('#childStandard').fill('2');page.locator('#childShare').select_option('0.5');page.locator('#applyChild').click();assert page.locator('#r-child').input_value()=='2000'
        page.locator('[aria-describedby="tip100"]').hover();assert page.locator('#tip100').is_visible()
        page.locator('[aria-describedby="tip50"]').focus();assert page.locator('#tip50').is_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert page.locator('#error').inner_text()=='';assert not errors,errors
        assert not requests,requests
        page.locator('#reset').click();assert page.locator('#salary').input_value()=='';assert page.locator('#workerType').input_value()=='local';assert page.locator('#epfProfile').input_value()=='standard';assert page.locator('#lindungStatus').input_value()=='on'
        results.append({'viewport':f'{width}x{height}','status':'PASS','profiles':'standard/foreign/local-new/age-60+','lindung_phase1_schedule':True,'pcb_regression':True,'tooltips':True,'offline_requests':len(requests),'reset':True});ctx.close()
    browser.close()
print(json.dumps(results,indent=2))
