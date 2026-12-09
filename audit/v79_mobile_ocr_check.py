"""V79 mobile-emulated offline OCR verification. Run from the built final project folder. No patient data; not physical Android certification."""
import argparse
import json
import mimetypes
import re
from urllib.parse import urlsplit
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from threading import Thread
from tempfile import TemporaryDirectory
import sys
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'audit'))
from browser_runtime import chromium_executable
from playwright.sync_api import sync_playwright, expect

PUBLIC=ROOT/'public'
ASSETS=['tesseract.js','ocr-worker.js','ocr-core.js','ocr-eng.mjs']
POLICY="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src blob: 'self'; connect-src 'self'; worker-src 'self' blob:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"

def allowed_assets(source):
    # The installed shell manifest is the authoritative list of software files.
    match=re.search(r"const SHELL=\[([^\]]*)\];",source)
    if not match:raise ValueError('Missing shell manifest')
    shell=set(re.findall(r"'(/sample-tally/[^']+)'",match.group(1)))
    optional=re.search(r"const OPTIONAL='([^']+)';",source)
    if optional:shell.add(optional.group(1))
    if '/sample-tally/ocr-check.html' not in shell:raise ValueError('Missing device check asset')
    ocr={'/studio/vendor/'+name for name in ASSETS}
    return shell,ocr

def inspect_cache(entries,origin,shell,ocr):
    # Fresh synthetic profile: no other caches should be present.
    if not isinstance(entries,list):raise ValueError('Invalid cache inventory')
    seen={'shell':set(),'ocr':set()}
    for cache in entries:
        name=cache['name'];kind='shell' if name.startswith('lc-tally-shell-') else 'ocr' if name.startswith('lc-tally-ocr-') else None
        if kind is None:raise ValueError('Unexpected cache namespace')
        for entry in cache['entries']:
            url=entry['url'];parsed=urlsplit(url)
            if entry['method']!='GET' or parsed.query or parsed.fragment or not url.startswith(origin+'/') or parsed.path not in (shell if kind=='shell' else ocr):raise ValueError('Unexpected cached request')
            seen[kind].add(parsed.path)
    if not ocr.issubset(seen['ocr']) or '/sample-tally/ocr-check.html' not in seen['shell']:raise ValueError('Missing expected cached software')
    return {'shellFiles':len(seen['shell']),'ocrFiles':len(seen['ocr'])}

def is_blocked_update(a):
    return (a['phase']=='browser-restart' and a['method']=='GET' and a['path']=='/sample-tally/sw.js' and not a['hasQuery'] and (a['serviceWorkerScript'] or a['fetchDestination']=='serviceworker') and a['responseStatus']==503)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--report',type=Path,default=ROOT/'v79-mobile-ocr-report.json')
    args=parser.parse_args()
    report={'scope':'Mobile-emulated English browser OCR smoke test; not physical Android or clinical approval','deviceEmulation':{'width':390,'height':844,'touch':True,'deviceScaleFactor':2},'productionApproved':False,'status':'BLOCKED','checks':{},'networkScope':'Fresh synthetic profile, local test server and Playwright page routes; not an independent packet capture or patient workflow audit'}
    def save():args.report.write_text(json.dumps(report,indent=2)+'\n')
    missing=[a for a in ASSETS if not (PUBLIC/'studio/vendor'/a).is_file()]
    if missing or '/* tally-ocr-integrity-start */{}' in (PUBLIC/'sample-tally/sw.js').read_text():
        report['reason']='Production OCR software and hashes must be built first (npm run build).';report['missingAssets']=missing;save();print(report['reason']);return 2
    shell,ocr=allowed_assets((PUBLIC/'sample-tally/sw.js').read_text())
    allowed=shell|ocr|{'/sample-tally/sw.js','/favicon.ico'}
    server_requests=[];unexpected=[];server_offline=False;offline_attempts=[];phase="online-preparation"
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def record_offline(self):
            parsed=urlsplit(self.path)
            offline_attempts.append({'phase':phase,'method':self.command,
                'path':parsed.path if parsed.path in allowed else '[unexpected path]',
                'hasQuery':bool(parsed.query),'serviceWorkerScript':self.headers.get('Service-Worker','').lower()=='script',
                'fetchDestination':self.headers.get('Sec-Fetch-Dest','') if self.headers.get('Sec-Fetch-Dest','') in ('serviceworker','worker','document','script','image','empty') else 'other-or-missing',
                'responseStatus':503})
        def do_GET(self):
            server_requests.append(self.path)
            if server_offline:
                self.record_offline()
                if self.path not in allowed:unexpected.append('unexpected server request path')
                self.send_error(503);return
            if self.path not in allowed:
                unexpected.append('unexpected server request path');self.send_error(403);return
            if self.path=='/favicon.ico':self.send_response(204);self.end_headers();return
            path=(PUBLIC/self.path.lstrip('/')).resolve()
            if not path.is_relative_to(PUBLIC) or not path.is_file() or not self.path.startswith(('/sample-tally/','/studio/vendor/')):self.send_error(404);return
            data=path.read_bytes();mime='text/javascript' if path.suffix in ('.mjs','.js') else mimetypes.guess_type(path)[0] or 'application/octet-stream'
            self.send_response(200);self.send_header('Content-Type',mime);self.send_header('Content-Security-Policy',POLICY);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(data)
        def do_POST(self):
            unexpected.append('POST')
            if server_offline:self.record_offline();self.send_error(503)
            else:self.send_error(405)
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler);Thread(target=server.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{server.server_port}'
    try:
        with TemporaryDirectory(prefix='lc-offline-ocr-') as profile,sync_playwright() as p:
            def launch():
                return p.chromium.launch_persistent_context(profile,executable_path=chromium_executable(),headless=True,service_workers='allow',viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True)
            def guard(ctx):
                def route(r):
                    if r.request.method=='GET' and r.request.url.startswith(origin+'/') and r.request.url[len(origin):] in allowed:r.continue_()
                    else:unexpected.append('unexpected browser request');r.abort()
                ctx.route('**/*',route)
            def cache_check(page):
                entries=page.evaluate("""async()=>Promise.all((await caches.keys()).map(async name=>({name,entries:(await (await caches.open(name)).keys()).map(r=>({url:r.url,method:r.method}))})))""")
                return inspect_cache(entries,origin,shell,ocr)
            def mobile_layout(page):
                result=page.evaluate("""()=>({width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,touchPoints:navigator.maxTouchPoints,buttons:[...document.querySelectorAll('#prepare,#check,#run,#run-table,#cancel')].map(b=>({id:b.id,height:b.getBoundingClientRect().height,width:b.getBoundingClientRect().width}))})""")
                assert result['width']==390 and result['scrollWidth']<=result['width']+2, 'Horizontal overflow in mobile layout'
                assert result['touchPoints']>0, 'Touch emulation not enabled'
                assert len(result['buttons'])==5 and all(b['height']>=44 and b['width']>0 for b in result['buttons']), 'Missing or undersized action control'
                return result
            def check(page,button='#run'):
                expect(page.locator(button)).to_be_enabled(timeout=60000);page.locator(button).click()
                expect(page.locator('#result')).to_have_attribute('data-layout','table' if button=='#run-table' else 'labels',timeout=10000)
                expect(page.locator('#result')).to_have_attribute('data-result',re.compile(r'^(pass|fail|cancelled)$'),timeout=300000)
                value=page.locator('#result').inner_text();assert page.locator('#result').get_attribute('data-result')=='pass',value
                return value
            ctx=launch()
            try:
                guard(ctx)
                page=ctx.new_page();page.goto(origin+'/sample-tally/ocr-check.html')
                expect(page.locator('#prepare')).to_be_enabled(timeout=60000);page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('English software verified',timeout=180000)
                report['checks']['softwarePreparation']='PASS';report['cacheAfterPreparation']=cache_check(page);report['mobileLayout']=mobile_layout(page);report['checks']['mobileLayout']='PASS';save()
                # Browser offline mode AND deny all server access: no HTTP cache fallback.
                before=len(server_requests);phase="offline-reload";server_offline=True;ctx.set_offline(True)
                page.reload(wait_until='domcontentloaded');report['result']=check(page)
                report['checks']['offlineRecognition']='PASS';save()
            finally:ctx.close()
            # A complete Chromium shutdown/restart exercises persistent cache storage,
            # rather than merely reusing an existing service worker or page memory.
            phase="browser-restart"
            ctx=launch()
            try:
                guard(ctx);ctx.set_offline(True)
                page=ctx.new_page();page.goto(origin+'/sample-tally/ocr-check.html',wait_until='domcontentloaded')
                report['restartResult']=check(page);report['checks']['offlineRestartRecognition']='PASS';report['restartTableResult']=check(page,'#run-table');report['checks']['offlineRestartScreeningTable']='PASS';report['cacheAfterRestart']=cache_check(page);report['checks']['softwareOnlyCache']='PASS';report['mobileLayoutAfterRestart']=mobile_layout(page);report['checks']['mobileLayoutAfterRestart']='PASS'
            finally:ctx.close()
            report['offlineServerRequests']=len(offline_attempts);report['unexpectedRequests']=len(unexpected)
            assert not unexpected,'Unexpected request observed'
            assert all(is_blocked_update(a) for a in offline_attempts),'Non-update network attempt during offline phase'
            report['status']='PASS_WITH_BLOCKED_UPDATE' if offline_attempts else 'PASS';print(report['result']);print('After browser restart:',report['restartResult'])
    except Exception as exc:
        report['status']='BLOCKED' if 'ERR_BLOCKED_BY_ADMINISTRATOR' in str(exc) or "Executable doesn't exist" in str(exc) else 'FAIL';report['reason']=str(exc)[:1800];print(report['reason'])
    finally:
        report['unexpectedRequests']=len(unexpected)
        server.shutdown();server.server_close()
        if server_offline:
            report['offlineServerRequests']=len(offline_attempts)
            report['offlineRequestDetails']=offline_attempts
            report['offlineSuccessfulResponses']=0
            report['offlineRecognitionPassed']=all(report['checks'].get(k)=='PASS' for k in ('softwarePreparation','offlineRecognition','offlineRestartRecognition','offlineRestartScreeningTable','softwareOnlyCache'))
            report['onlyServiceWorkerUpdateAttempts']=bool(offline_attempts) and all(is_blocked_update(a) for a in offline_attempts)
            report['strictZeroOfflineRequests']=not offline_attempts and not unexpected
            report['mobileLayoutPassed']=all(report['checks'].get(k)=='PASS' for k in ('mobileLayout','mobileLayoutAfterRestart'))
            if unexpected or any(not is_blocked_update(a) for a in offline_attempts):
                report['status']='FAIL'
                report.setdefault('reason','Unexpected network attempts observed; inspect offlineRequestDetails.')
        save()
    return 0 if report['status'] in ('PASS','PASS_WITH_BLOCKED_UPDATE') else 1

if __name__=='__main__':raise SystemExit(main())
