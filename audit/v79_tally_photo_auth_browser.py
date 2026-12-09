"""Synthetic admin/scanner UI acceptance, no hosted credentials or network server."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,mimetypes,json,os,io
from PIL import Image
root=Path(__file__).resolve().parents[1]; origin='https://tally-fixture.invalid'
policy="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src blob: 'self'; connect-src 'self'; worker-src 'self' blob:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"
child=subprocess.Popen(['node','audit/tally_optin_bridge.mjs'],cwd=root,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def backend(path,method='GET',headers=None,body=None):
 child.stdin.write(json.dumps({'url':origin+path,'method':method,'headers':headers or {},'body':body})+'\n');child.stdin.flush();return json.loads(child.stdout.readline())
def route(r):
 u=r.request.url;path=u.removeprefix(origin).split('?')[0]
 if not u.startswith(origin+'/'):return r.abort()
 if path=='/sample-tally/photo-ocr.mjs':return r.fulfill(status=200,content_type='text/javascript',body="export async function recognizeNamelistPhoto(file,language,{signal,report}){report('Local test');await new Promise(r=>setTimeout(r,150));if(signal.aborted)throw Error('cancelled');return 'Name  Barcode\\nSynthetic A  0001\\nSynthetic B  0001\\nSynthetic C\\t';}")
 if path=='/api/apps':return r.fulfill(json={'syntheticTally':True})
 if path.startswith('/api/sample-tally/'):
  result=backend(u.removeprefix(origin),r.request.method,{k:v for k,v in r.request.headers.items() if k in ('x-code','x-list','content-type','origin')},r.request.post_data)
  return r.fulfill(status=result['status'],body=result['body'],content_type='application/json')
 if path.endswith('/'):path+='index.html'
 f=root/'public'/path.lstrip('/')
 if f.is_file():return r.fulfill(status=200,body=f.read_bytes(),headers={'Content-Type':'text/javascript' if f.suffix in ('.mjs','.js') else mimetypes.guess_type(f.name)[0] or 'application/octet-stream','Content-Security-Policy':policy})
 return r.fulfill(status=404,body='Not built locally')
def setup(browser,code,role):
 ctx=browser.new_context(service_workers='block',viewport={'width':390,'height':844});ctx.route('**/*',route);page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());page.goto(origin+'/sample-tally/');page.locator('#code').fill(code);page.locator('#saveCode').click();expect(page.locator('#roleInfo')).to_have_text(role,timeout=15000);return ctx,page,errors
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path=__import__('browser_runtime').chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage']);ctx,page,errors=setup(browser,'synthetic-admin-2026','Administrator');expect(page.locator('#st')).to_have_text('Online · No events yet');page.locator('#company').fill('Photo event');page.locator('#photoImport > summary').click();buf=io.BytesIO();Image.new('RGB',(200,300),'white').save(buf,'PNG');photo={'name':'synthetic.png','mimeType':'image/png','buffer':buf.getvalue()};page.locator('#photoFile').set_input_files(photo);expect(page.locator('#photoPreview')).to_be_visible();page.locator('#photoRead').click();expect(page.locator('#photoText')).to_have_value('Name  Barcode\nSynthetic A  0001\nSynthetic B  0001\nSynthetic C\t');page.locator('#photoMode').select_option('pairs');page.locator('#photoHeader').check();page.locator('#photoReview').click();expect(page.locator('#rv [data-k="n"]')).to_have_count(3);expect(page.locator('#pAdd')).to_be_disabled();page.locator('#photoConfirmed').check();page.locator('#pAdd').click();expect(page.locator('#flash')).to_contain_text('Resolve duplicate barcodes');page.locator('#flash').click();page.locator('#rv [data-k="b"]').nth(1).fill('0002');expect(page.locator('#photoConfirmed')).not_to_be_checked();expect(page.locator('#pAdd')).to_be_disabled();page.locator('#photoConfirmed').check();page.locator('#pAdd').click();expect(page.locator('#pv')).to_contain_text('Uploaded',timeout=15000);expect(page.locator('#photoText')).to_have_value('');expect(page.locator('#photoPreview')).to_be_hidden();event=page.locator('#bq').input_value();data=json.loads(backend('/api/sample-tally/list','GET',{'x-code':'synthetic-admin-2026','x-list':event})['body']);assert sorted(x['barcode'] for x in data['people'])==['','0001','0002'],data
  # Event switch during local recognition discards the draft, no accidental upload.
  page.locator('#photoFile').set_input_files(photo);page.locator('#photoRead').click();page.locator('#cs').select_option('__new');page.wait_for_timeout(400);expect(page.locator('#photoText')).to_have_value('');expect(page.locator('#photoPreview')).to_be_hidden();expect(page.locator('#photoConfirmArea')).to_be_hidden()
  # Existing CSV import still works; scanner-only access remains restricted.
  page.locator('#file').set_input_files({'name':'synthetic.csv','mimeType':'text/csv','buffer':b'name,barcode\nAnother,0009\n'});expect(page.locator('#pv')).to_contain_text('1 people ready');invite=json.loads(backend('/api/sample-tally/invite','POST',{'x-code':'synthetic-admin-2026','x-list':event,'content-type':'application/json'},json.dumps({'name':'Synthetic staff'}))['body']);ctx2,staff,errors2=setup(browser,invite['token'],'Scanner staff');staff.locator('[data-t="setup"]').click();expect(staff.locator('#photoImport')).to_be_hidden();assert not errors+errors2,errors+errors2
  print('PASS: OCR fixture, review and duplicate checks, leading-zero and missing barcode, confirmed server upload, event-switch cancellation, CSV import and scanner-only access');browser.close()
finally:
 child.terminate();child.wait(timeout=5)
