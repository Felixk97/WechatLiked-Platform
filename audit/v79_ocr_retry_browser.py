"""Synthetic admin/scanner UI acceptance, no hosted credentials or network server."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,mimetypes,json,os,io,re
from PIL import Image
root=Path(__file__).resolve().parents[1]; origin='https://tally-fixture.invalid'
policy="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src blob: 'self'; connect-src 'self'; worker-src 'self' blob:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"
child=subprocess.Popen(['node','audit/tally_optin_bridge.mjs'],cwd=root,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def backend(path,method='GET',headers=None,body=None):
 child.stdin.write(json.dumps({'url':origin+path,'method':method,'headers':headers or {},'body':body})+'\n');child.stdin.flush();return json.loads(child.stdout.readline())
# DOM fixture: browser network navigation is blocked here. Use the real app DOM and
# in-process synthetic server; inject authenticated role rather than test authentication.
def setup(browser,code,role):
 ctx=browser.new_context(service_workers='block',viewport={'width':390,'height':844});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());page.set_content(re.sub(r'<script[^>]*>.*?</script>','',(root/'public/sample-tally/index.html').read_text(),flags=re.S));page.expose_function('__backend',lambda path,method,headers,body: backend(path,method,headers,body) if path.startswith('/api/sample-tally/') else {'status':200,'body':'{}'});page.evaluate("""()=>{const m=()=>{const s=new Map();return {getItem:k=>s.get(k)??null,setItem:(k,v)=>s.set(k,String(v)),removeItem:k=>s.delete(k),key:i=>[...s.keys()][i],get length(){return s.size}}};Object.defineProperty(window,'localStorage',{value:m()});Object.defineProperty(window,'sessionStorage',{value:m()});if(!crypto.randomUUID)crypto.randomUUID=()=> '00000000-0000-4000-8000-'+Array.from(crypto.getRandomValues(new Uint8Array(6)),x=>x.toString(16).padStart(2,'0')).join('');window.fetch=async(path,opts={})=>{const r=await __backend(path,opts.method||'GET',opts.headers||{},opts.body||null);return new Response(r.body,{status:r.status,headers:{'content-type':'application/json'}})};window.__modules={};window.__modules['photo-ocr']={recognizeNamelistPhoto:async(file,language,{signal,report})=>{report('Local test');await new Promise(r=>setTimeout(r,150));if(signal.aborted)throw Error('cancelled');return 'Name  Barcode\\nSynthetic A  0001\\nSynthetic B  0001\\nSynthetic C\\t'}};}""")
 for mod in ['vision-core','photo-namelist','export-core','vault-lock','vault-recovery']:
  src=(root/'public/sample-tally'/f'{mod}.mjs').read_text();exports=re.findall(r'^export (?:async )?(?:function|const|let|class) (\w+)',src,re.M);src=re.sub(r'^export (?=(?:async )?(?:function|const|let|class) )','',src,flags=re.M);page.evaluate('()=>{__modules['+json.dumps(mod)+']=(()=>{'+src+'\nreturn {'+','.join(exports)+'};})()}')
 src=(root/'public/sample-tally/app.js').read_text();src=re.sub(r"^import \{([^}]+)\} from './([^']+)\.mjs';",lambda m:'const {'+m[1]+'}=__modules['+json.dumps(m[2])+'];',src,flags=re.M);src=re.sub(r"await import\('./([^']+)\.mjs'\)",lambda m:'__modules['+json.dumps(m[1])+']',src);src=src.replace("if('serviceWorker' in navigator&&window.top===window.self)","if(false)");src=src.replace('async function signIn(pass,verifiedToken='')','async function signIn(pass,verifiedToken='')');src=src.replace("showTab('setup');const join=", "showTab('setup');const join=")
 page.evaluate('()=>{'+src+'\nwindow.__fixtureSign=async(c,r)=>{code=c;role=r;cryptoKey={};const auth=await api("session");batch=auth.event||"";sessionExpires=auth.expires;await loadBatches();await load();applyRole();if(r==="staff")showTab("scan");};}');page.evaluate('async ([code,role])=>await __fixtureSign(code,role)',[code,'admin' if role=='Administrator' else 'staff']);expect(page.locator('#roleInfo')).to_have_text(role);return ctx,page,errors
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path=__import__('browser_runtime').chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
  ctx,page,errors=setup(browser,'synthetic-admin-2026','Administrator')
  page.locator('#company').fill('Fictional event');page.locator('#photoImport > summary').click()
  buf=io.BytesIO();Image.new('RGB',(200,300),'white').save(buf,'PNG')
  photo={'name':'synthetic.png','mimeType':'image/png','buffer':buf.getvalue()}
  page.locator('#photoFile').set_input_files([photo,photo]);page.locator('#photoRead').click()
  expect(page.locator('#photoStatus')).to_contain_text('All photos recognised')
  page.locator('#photoText').fill('Synthetic A\t0001\nSynthetic B\t0002');page.locator('#photoMode').select_option('pairs');page.locator('#photoHeader').uncheck();page.locator('#photoReview').click();page.locator('#photoConfirmed').check()
  original=page.locator('#photoOriginal').text_content()
  page.evaluate("()=>{let n=0;__modules['photo-ocr'].recognizeNamelistPhoto=async()=> ++n===1?'Name: Synthetic B\\nBarcode: 0009':'Name: Synthetic A\\nBarcode: 0001';}")
  page.locator('#photoReadCompare').click();expect(page.locator('#photoStatus')).to_contain_text('Read-only OCR recheck ready');expect(page.locator('#photoReadEvidence')).to_contain_text('Different barcode');expect(page.locator('#photoConfirmed')).to_be_checked();expect(page.locator('#photoText')).to_have_value('Synthetic A\t0001\nSynthetic B\t0002');assert page.locator('#photoOriginal').text_content()==original

  page.evaluate("()=>{let n=0;__modules['photo-ocr'].recognizeNamelistPhoto=async()=>{if(++n===1)return 'Replacement A  0009';throw Error('Second page failed');}}")
  page.locator('#photoRead').click();expect(page.locator('#photoStatus')).to_contain_text('Previous draft kept.')
  expect(page.locator('#photoText')).to_have_value('Synthetic A\t0001\nSynthetic B\t0002');expect(page.locator('#photoConfirmed')).to_be_checked();expect(page.locator('#rv [data-k="b"]').nth(1)).to_have_value('0002');assert page.locator('#photoOriginal').text_content()==original
  page.evaluate("()=>{__modules['photo-ocr'].recognizeNamelistPhoto=async(f,l,{signal})=>{await new Promise(r=>setTimeout(r,600));return 'Ignored  0009';}}")
  page.locator('#photoRead').click();expect(page.locator('#photoOcrCancel')).to_be_enabled();page.locator('#photoOcrCancel').click();expect(page.locator('#photoStatus')).to_contain_text('Recognition cancelled. Previous draft kept.')
  expect(page.locator('#photoText')).to_have_value('Synthetic A\t0001\nSynthetic B\t0002');expect(page.locator('#photoConfirmed')).to_be_checked();expect(page.locator('#photoPreview')).to_be_visible();expect(page.locator('#photoOcrCancel')).to_be_disabled()
  page.evaluate("()=>{__modules['photo-ocr'].recognizeNamelistPhoto=async()=> 'New Name  0009';}")
  page.locator('#photoRead').click();expect(page.locator('#photoStatus')).to_contain_text('All photos recognised');expect(page.locator('#photoConfirmed')).not_to_be_checked();expect(page.locator('#pAdd')).to_be_disabled();expect(page.locator('#photoText')).to_have_value('');assert not errors,errors
  print('PASS: read-only batch comparison, second-page failure and cancellation preserve draft, confirmation and source; successful retry requires new review');browser.close()
finally:
 child.terminate();child.wait(timeout=5)
