"""Synthetic admin/scanner UI acceptance, no hosted credentials or network server."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,mimetypes,json,os
root=Path(__file__).resolve().parents[1]; origin='https://tally-fixture.invalid'
policy="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src blob: 'self'; connect-src 'self'; worker-src 'self' blob:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"
child=subprocess.Popen(['node','audit/tally_optin_bridge.mjs'],cwd=root,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def backend(path,method='GET',headers=None,body=None):
 child.stdin.write(json.dumps({'url':origin+path,'method':method,'headers':headers or {},'body':body})+'\n');child.stdin.flush();return json.loads(child.stdout.readline())
def route(r):
 u=r.request.url;path=u.removeprefix(origin).split('?')[0]
 if not u.startswith(origin+'/'):return r.abort()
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
def scan(page,barcode):
 page.locator('#man').fill(barcode);page.locator('#manBtn').click();expect(page.locator('#flash')).to_contain_text(barcode,timeout=10000);page.locator('#flash').click()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,**({'executable_path':os.environ['LC_TEST_CHROMIUM']} if os.getenv('LC_TEST_CHROMIUM') else {}));ctx,page,errors=setup(browser,'synthetic-admin-2026','Administrator');expect(page.locator('#st')).to_have_text('Online · No events yet');page.locator('#company').fill('Synthetic Opt-in');page.locator('#file').set_input_files({'name':'test.csv','mimeType':'text/csv','buffer':b'name,barcode\nSynthetic A,0001\nSynthetic B,0002\n'});expect(page.locator('#pv')).to_contain_text('2 people ready');page.locator('#pAdd').click();expect(page.locator('#pv')).to_contain_text('Uploaded',timeout=15000);expect(page.locator('#st')).to_contain_text('Online');event=page.locator('#bq').input_value();page.locator('#flash').click() if page.locator('#flash').is_visible() else None
  page.locator('[data-t="scan"]').click();scan(page,'9991');expect(page.locator('#unknownAction')).to_be_visible();expect(page.locator('#reg')).to_be_hidden();expect(page.locator('#unknownBarcode')).to_have_text('9991');page.locator('#dismissUnknown').click();expect(page.locator('#unknownAction')).to_be_hidden();expect(page.locator('#reg')).to_be_hidden()
  scan(page,'9992');expect(page.locator('#unknownAction')).to_be_visible();scan(page,'0001');expect(page.locator('#n')).to_have_text('1');expect(page.locator('#unknownAction')).to_be_hidden();expect(page.locator('#reg')).to_be_hidden();expect(page.locator('#st')).to_contain_text('Online')
  scan(page,'9993');expect(page.locator('#unknownAction')).to_be_visible();page.locator('#manageUnknown').click();expect(page.locator('#reg')).to_be_visible();expect(page.locator('#regbc')).to_have_text('9993');page.locator('#regx').click();expect(page.locator('#reg')).to_be_hidden();expect(page.locator('#unknownAction')).to_be_hidden()
  page.locator('[data-t="done"]').click();expect(page.locator('#st')).to_contain_text('Online');page.locator('#l2 [data-replace]').click();expect(page.locator('#reg')).to_be_visible();page.locator('#regNew').fill('0009');page.locator('#regSave').click();expect(page.locator('#reg')).to_be_hidden();expect(page.locator('#l2')).to_contain_text('0009');expect(page.locator('#n')).to_have_text('1');expect(page.locator('#st')).to_contain_text('Online');page.locator('#flash').click() if page.locator('#flash').is_visible() else None
  page.locator('[data-t="scan"]').click();scan(page,'9994');expect(page.locator('#unknownAction')).to_be_visible();page.locator('[data-t="pending"]').click();page.locator('[data-t="scan"]').click();expect(page.locator('#unknownAction')).to_be_hidden();expect(page.locator('#reg')).to_be_hidden()
  invite=json.loads(backend('/api/sample-tally/invite','POST',{'x-code':'synthetic-admin-2026','x-list':event,'content-type':'application/json'},json.dumps({'name':'Synthetic staff'}))['body']);ctx2,staff,errors2=setup(browser,invite['token'],'Scanner staff');expect(staff.locator('#of')).to_contain_text('2 expected');scan(staff,'9995');expect(staff.locator('#unknownAction')).to_be_hidden();expect(staff.locator('#reg')).to_be_hidden();assert not errors+errors2,errors+errors2
  print('PASS: unknown scan does not open dialog; dismiss; normal scan continues; explicit open/cancel; direct replacement preserves receipt; tab change clears action; scanner cannot replace.')
  browser.close()
finally:
 child.terminate();child.wait(timeout=5)
