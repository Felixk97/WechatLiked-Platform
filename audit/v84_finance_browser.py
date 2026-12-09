"""Offline synthetic browser audit for V84 salary planner. Run from project root."""
import argparse,json
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--chromium');args=p.parse_args()
html=Path('public/finance/index.html').read_text();results=[]
with sync_playwright() as pw:
    launch={'headless':True,'args':['--no-sandbox']}
    if args.chromium:launch['executable_path']=args.chromium
    browser=pw.chromium.launch(**launch)
    for width,height in [(320,720),(390,844),(844,390),(1280,800)]:
        ctx=browser.new_context(viewport={'width':width,'height':height},offline=True,reduced_motion='reduce');page=ctx.new_page();requests=[];errors=[]
        page.on('request',lambda r:requests.append(r.url));page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_content(html)
        loc=page.locator
        assert '12 not recorded' in loc('#plannerCoverage').inner_text()
        assert loc('#plannerUseAnnual').is_disabled()
        loc('#salary').fill('5000');loc('#applyEstimate').click();loc('#actualPCB').fill('100')
        loc('#plannerCopy').click();assert loc('#plannerStatus').input_value()=='estimate'
        assert loc('#plan-taxable').input_value()=='5000';assert loc('#plan-pcb').input_value()=='100'
        assert loc('#plan-eligibleEpf').input_value()==''
        loc('#month').select_option('2');assert loc('#plannerUsePCB').is_disabled()
        loc('#plannerStatus').select_option('actual');assert loc('#plannerUsePCB').is_disabled()
        loc('#plan-eligibleEpf').fill('550');assert loc('#plannerUsePCB').is_enabled()
        loc('#plannerUsePCB').click();assert loc('#ytd').input_value()=='5000';assert loc('#epfYtd').input_value()=='550';assert loc('#pcbYtd').input_value()=='100'
        assert 'February' in loc('#plannerPCBNote').inner_text()
        # Invalid values must not replace the last valid row or enable transfer.
        loc('#plan-eligibleEpf').fill('551');assert 'cannot exceed employee EPF' in loc('#plannerMessage').inner_text();assert loc('#plannerUsePCB').is_disabled()
        loc('[data-plan-month="1"]').click();assert loc('#plannerHeading').inner_text()=='January'
        loc('#year').select_option('2025');assert loc('#year').input_value()=='2026'
        loc('#plan-eligibleEpf').fill('550');assert loc('#plannerUsePCB').is_enabled()
        # Actual March is preserved when repeating January into unrecorded months.
        loc('[data-plan-month="2"]').click();loc('#plan-taxable').fill('7000');loc('#plan-epf').fill('770');loc('#plan-eligibleEpf').fill('770');loc('#plan-pcb').fill('200');loc('#plannerStatus').select_option('actual')
        loc('[data-plan-month="0"]').click();loc('#plannerFill').click();assert '2 actual · 10 estimated · 0 not recorded' in loc('#plannerCoverage').inner_text()
        assert '62,000.00' in loc('#plannerTotal').inner_text()
        assert 'Planner, payroll month or assessment year changed' in loc('#plannerPCBNote').inner_text()
        loc('#plannerUseAnnual').click();assert loc('#annualIncome').input_value()=='62000';assert loc('#annualPCB').input_value()=='1300';assert 'includes estimates' in loc('#plannerAnnualNote').inner_text()
        # Future months can be adjusted for a bonus without changing actual January.
        loc('[data-plan-month="11"]').click();loc('#plan-taxable').fill('8000');assert '65,000.00' in loc('#plannerTotal').inner_text();assert 'review and transfer again' in loc('#plannerAnnualNote').inner_text()
        loc('#plannerUseAnnual').click();assert loc('#annualIncome').input_value()=='65000'
        loc('#annualIncome').fill('66000');assert 'fields have been edited' in loc('#plannerAnnualNote').inner_text()
        # Year isolation and reset; switching back retains the temporary ledger.
        loc('#year').select_option('2025');assert '12 not recorded' in loc('#plannerCoverage').inner_text();assert 'YA2025' in loc('#plannerYear').inner_text()
        loc('#epfProfile').select_option('foreign-2');assert 'from October 2025' in loc('#profileNote').inner_text();assert 'EPF enter actual' in loc('#estimateText').inner_text()
        loc('#month').select_option('10');assert 'EPF RM' in loc('#estimateText').inner_text();loc('#epfProfile').select_option('standard')
        loc('#plan-taxable').fill('1234');assert '1 estimated' in loc('#plannerCoverage').inner_text()
        loc('#year').select_option('2026');assert '2 actual · 10 estimated' in loc('#plannerCoverage').inner_text()
        loc('#plannerClearMonth').click();assert '1 not recorded' in loc('#plannerCoverage').inner_text();assert loc('#plannerUseAnnual').is_disabled()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not requests,requests;assert not errors,errors
        if width==1280:
            loc('#planner').scroll_into_view_if_needed();loc('#planner').screenshot(path='/tmp/v84-planner.png')
        loc('#reset').click();assert '12 not recorded' in loc('#plannerCoverage').inner_text();assert loc('#plan-taxable').input_value()=='';assert loc('#plannerAnnualNote').inner_text()==''
        loc('#year').select_option('2025');assert '12 not recorded' in loc('#plannerCoverage').inner_text()
        loc('#plan-taxable').fill('1000');page.evaluate("window.dispatchEvent(new Event('pagehide'))");assert '12 not recorded' in loc('#plannerCoverage').inner_text()
        results.append({'viewport':f'{width}x{height}','status':'PASS','actual_estimate_separation':True,'prior_pcb_gate':True,'annual_transfer':True,'stale_warnings':True,'year_isolation':True,'invalid_input_guard':True,'reset_and_pagehide':True,'network_requests':len(requests),'horizontal_overflow':False});ctx.close()
    browser.close()
print(json.dumps(results,indent=2))
