from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from openpyxl import Workbook
import tempfile,json
results=[]
with tempfile.TemporaryDirectory() as tmp:
 f=Path(tmp)/'custom.xlsx'; wb=Workbook();ws=wb.active;ws.append(['Salary RM','Staff ID','Department']);ws.append([5000,'001','Sales']);ws.append([6000,'002','HR']);wb.save(f)
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
  for w,h in [(320,720),(390,844),(844,390),(1280,800)]:
   c=b.new_context(viewport={'width':w,'height':h},offline=True,accept_downloads=True);page=c.new_page();page.set_default_timeout(5000);req=[];err=[];page.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:err.append(str(e)));page.on('dialog',lambda d:d.accept());page.set_content(Path('public/finance/index.html').read_text());l=page.locator
   l('#toolView').select_option('batch');l('#customImport92 summary').click();l('#customFile92').set_input_files(f);expect(l('#customStatus92')).to_contain_text('2 data rows loaded');l('#map92-label').select_option('1');l('#map92-regular').select_option('0');l('#mappingCheck92').click();assert l('#mappingApply92').is_disabled();l('#default92-taxMode').select_option('resident');l('#default92-profile').select_option('standard');l('#default92-lindung').select_option('on');l('#mappingCheck92').click();expect(l('#mappingPreview92')).to_contain_text('2 valid rows');l('#mappingApply92').click();expect(l('#batchMessage')).to_contain_text('Imported 2');expect(l('#batchGross')).to_contain_text('132,000.00');assert l('[aria-label="Label row 1"]').input_value()=='001';l('#batchSearch92').fill('002');assert l('#batchInputRows tr:visible').count()==1;expect(l('#batchGross')).to_contain_text('132,000.00');l('#batchSearch92').fill('');l('#batchLayout92').select_option('compact');assert l('#batchInputRows tr:first-child td:nth-child(6)').is_hidden();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');
   if w==1280:l('#batch').screenshot(path='/mnt/data/LifeCare-V92-Payroll-Preview.png')
   # Annual and PCB rebate inputs update separately.
   l('#toolView').select_option('annual');l('#annualIncome').fill('60000');base=l('#afterTax').inner_text();l('#annualLevy92').fill('150');expect(l('#levyUsed92')).to_contain_text('150.00');assert l('#afterTax').inner_text()!=base
   l('#toolView').select_option('income');l('#salary').fill('5000');l('#applyEstimate').click();l('#toolView').select_option('pcb');l('#month').select_option('12');l('#ytd').fill('55000');l('#epfYtd').fill('4000');l('#pcbSpecial92').locator('..').locator('summary').click();l('#currentLevy92').fill('150');assert l('#error').inner_text()=='';l('#month').select_option('11');assert l('#currentLevy92').input_value()==''
   l('#reset').click();assert l('#batchInputRows tr').count()==0;assert l('#annualLevy92').input_value()=='';assert not req and not err,(req,err);results.append({'viewport':f'{w}x{h}','passed':True,'requests':len(req),'errors':len(err)});c.close()
  b.close()
print(json.dumps(results,indent=2))
