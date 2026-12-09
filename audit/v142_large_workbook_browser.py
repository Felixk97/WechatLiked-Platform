"""Actual XLSX import and windowed navigation using fictional data and built browser assets."""
import json, pathlib, threading, tempfile, time, tomllib, fnmatch
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
import openpyxl
from playwright.sync_api import sync_playwright, expect
root=pathlib.Path(__file__).resolve().parents[1]
report=root/'release-runtime-results'/'large-workbook-browser.json'
report.parent.mkdir(exist_ok=True)
rules=tomllib.loads((root/'netlify.toml').read_text())['headers']
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**k):super().__init__(*a,directory=str(root/'public'),**k)
    def log_message(self,*a):pass
    def end_headers(self):
        for rule in rules:
            if fnmatch.fnmatchcase(urlsplit(self.path).path,rule['for']):
                for k,v in rule['values'].items():self.send_header(k,v)
        super().end_headers()
    def do_GET(self):
        if self.path.startswith('/api/apps'):
            body=json.dumps({'apps':[],'settings':{'toolsBrowserAI':False,'privacyMode':'standard'},'syntheticTally':True}).encode()
            self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body);return
        super().do_GET()
results=[]
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
try:
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        fixture=pathlib.Path(tmp)/'fictional-50000.xlsx'
        workbook=openpyxl.Workbook(write_only=True);sheet=workbook.create_sheet('Fictional')
        sheet.append(['Value','Code']+['Field '+str(i) for i in range(3,11)])
        for i in range(1,50000):sheet.append([i,f'{i:06d}']+[None]*8)
        workbook.save(fixture)
        for engine in (pw.chromium,pw.webkit):
            result={'engine':engine.name,'rows':50000,'columns':10,'fixtureBytes':fixture.stat().st_size,'status':'FAIL'};results.append(result)
            browser=engine.launch(headless=True)
            try:
                ctx=browser.new_context(viewport={'width':1280,'height':900},service_workers='block');external=[];errors=[]
                def route(r):
                    if r.request.url.startswith((base+'/', 'blob:'+base+'/')):r.continue_()
                    else:external.append(True);r.abort()
                ctx.route('**/*',route);page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)[:200]))
                page.goto(base+'/studio/index.html?tool=excel');page.get_by_role('button',name='Open',exact=True).wait_for();start=time.perf_counter()
                result['stage']='import';page.locator('#a').set_input_files(str(fixture));expect(page.locator('#count')).to_contain_text('49999 data rows',timeout=180000)
                result['importMs']=round((time.perf_counter()-start)*1000,2)
                result['stage']='leading zeros';expect(page.get_by_label('B2',exact=True)).to_have_text('000001')
                jumps=[]
                for address,expected in [('A50000','49999'),('A25000','24999'),('A2','1')]:
                    result['stage']='jump '+address;start=time.perf_counter();page.get_by_label('Go to cell address').fill(address);page.get_by_role('button',name='Go to cell',exact=True).click()
                    cell=page.get_by_label(address,exact=True);cell.wait_for();expect(cell).to_have_text(expected)
                    jumps.append(round((time.perf_counter()-start)*1000,2))
                result['jumpMs']=jumps
                result['stage']='window size';assert page.locator('tr[data-sheet-row]').count()<=31, 'Worksheet rendered too many rows'
                result['stage']='edit';cell=page.get_by_label('A2',exact=True);cell.fill('12345');cell.press('Enter');expect(cell).to_have_text('12345')
                result['stage']='undo';page.get_by_role('button',name='Undo',exact=True).click();expect(cell).to_have_text('1')
                result['stage']='mobile layout';page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2')
                result['stage']='privacy and errors';assert not errors,errors;assert not external,'Unexpected remote requests'
                result['status']='PASS'
            except Exception as exc:
                result['reason']=str(exc)[:800] or type(exc).__name__;result['errors']=errors[-10:];result['statusText']=page.locator('#status').text_content(timeout=5000)
            finally:browser.close();report.write_text(json.dumps(results,indent=2)+'\n')
finally:server.shutdown();server.server_close()
print(json.dumps(results,indent=2))
assert len(results)==2 and all(r['status']=='PASS' for r in results),'Large-workbook browser test failed'
