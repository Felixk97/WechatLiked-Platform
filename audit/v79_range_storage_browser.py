"""Real browser profile persistence across browser shutdown/restart; synthetic bytes only."""
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from threading import Thread
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from browser_runtime import chromium_executable

ROOT=Path(__file__).resolve().parents[1]/'public'
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        if self.path=='/':
            data=b'<!doctype html><title>Synthetic software storage</title>'; mime='text/html'
        elif self.path.endswith('.mjs') and self.path.startswith(('/local-model-setup/','/sample-tally/')):
            path=(ROOT/self.path.lstrip('/')).resolve()
            if not path.is_relative_to(ROOT) or not path.is_file(): return self.send_error(404)
            data=path.read_bytes();mime='text/javascript'
        elif self.path=='/favicon.ico':
            self.send_response(204);self.end_headers();return
        else: return self.send_error(404)
        self.send_response(200);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(data)


def main():
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    Thread(target=server.serve_forever,daemon=True).start()
    origin=f'http://127.0.0.1:{server.server_port}';unexpected=[]
    try:
        with TemporaryDirectory(prefix='lc-storage-profile-') as profile, sync_playwright() as p:
            def launch():
                ctx=p.chromium.launch_persistent_context(profile,executable_path=chromium_executable(),headless=True,service_workers='block')
                def route(r):
                    if r.request.method=='GET' and r.request.url.startswith(origin+'/'):r.continue_()
                    else:unexpected.append(True);r.abort()
                ctx.route('**/*',route)
                return ctx
            ctx=launch()
            try:
                page=ctx.new_page();page.goto(origin+'/')
                page.evaluate('''async()=>{const {checkpointStore}=await import('/local-model-setup/checkpoint.mjs');const {streamSHA256}=await import('/sample-tally/stream-sha256.mjs');const s=checkpointStore(),blob=new Blob(['abc']);await s.savePartial({revision:'a'.repeat(40),path:'onnx/a.onnx',blob,total:6,etag:'"v1"',updated:Date.now(),sha256:await streamSHA256(blob)});}''')
            finally:ctx.close()
            ctx=launch()
            try:
                page=ctx.new_page();page.goto(origin+'/')
                result=page.evaluate('''async()=>{const {checkpointStore}=await import('/local-model-setup/checkpoint.mjs');const {recoverPartial}=await import('/local-model-setup/range-download.mjs');const {probeVisionStorage}=await import('/sample-tally/vision-cache.mjs');const s=checkpointStore();const p=await recoverPartial(s,{revision:'a'.repeat(40),path:'onnx/a.onnx',cap:20});if(!p||await p.blob.text()!=='abc')throw Error('Recovery failed');await s.clear();if(await s.loadPartial())throw Error('Cleanup failed');return await probeVisionStorage();}''')
                assert result is True and not unexpected
            finally:ctx.close()
        print('PASS: actual IndexedDB synthetic software persisted across Chromium shutdown/restart; checksum, cleanup and storage probe passed.')
    finally:server.shutdown();server.server_close()

if __name__=='__main__':main()
