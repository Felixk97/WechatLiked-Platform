"""Serve only packaged assets on loopback. No upload endpoints or request logs."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import os
ROOT=Path(__file__).resolve().parent
os.chdir(ROOT)
POLICY="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src data: blob:; font-src data: blob:; media-src blob:; worker-src 'self' blob:; connect-src data:; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
ALLOWED={'/home.html','/studio/index.html','/studio/studio.css','/studio/studio.mjs','/studio/more.mjs','/studio/data.mjs','/studio/design.mjs','/studio/design-core.mjs','/studio/advanced-core.mjs','/studio/advanced-pdf.mjs','/studio/formula.mjs','/studio/resize-core.mjs','/studio/report-workbook.mjs','/studio/native-pivot.mjs','/studio/workload-core.mjs','/studio/pdf-merge-worker.js','/studio/excel-import-worker.js','/studio/excel-import-core.mjs','/studio/excel-export-worker.js','/studio/excel-export-core.mjs'}|{'/studio/vendor/'+p.name for p in (ROOT/'studio/vendor').glob('*') if p.is_file()}
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def end_headers(self):
        self.send_header('Content-Security-Policy',POLICY)
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.end_headers_base()
    end_headers_base=SimpleHTTPRequestHandler.end_headers
    def send_head(self):
        if self.headers.get('Host') not in ('127.0.0.1:8765','localhost:8765'):
            self.send_error(403);return None
        path=urlsplit(self.path).path
        if path=='/':path='/home.html'
        if path not in ALLOWED:self.send_error(404);return None
        self.path=path
        return super().send_head()
    def do_POST(self): self.send_error(405)
    def do_PUT(self): self.send_error(405)
    def do_DELETE(self): self.send_error(405)
if __name__=='__main__':
    print('Disconnect all external network connections first. Open http://127.0.0.1:8765 in an approved browser. Ctrl+C stops the local tool.')
    ThreadingHTTPServer(('127.0.0.1',8765),Handler).serve_forever()
