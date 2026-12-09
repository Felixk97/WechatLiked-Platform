"""Temporary USB-forwarded Android device-check server; no backend or patient records."""
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlsplit
import re
import mimetypes

ROOT=Path(__file__).resolve().parents[1]/'public'
SW=(ROOT/'sample-tally/sw.js').read_text()
SHELL=set(re.findall(r"'(/sample-tally/[^']+)'",re.search(r'const SHELL=\[([^\]]*)\];',SW).group(1)))
ALLOWED=SHELL|{'/sample-tally/sw.js','/sample-tally/vendor/html5-qrcode.min.js'}|{'/studio/vendor/'+x for x in ['tesseract.js','ocr-worker.js','ocr-core.js','ocr-eng.mjs']}
POLICY="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src blob: 'self'; connect-src 'self'; worker-src 'self' blob:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_GET(self):
        parsed=urlsplit(self.path)
        if self.path=='/favicon.ico':self.send_response(204);self.end_headers();return
        if parsed.query or parsed.fragment or parsed.path not in ALLOWED or parsed.netloc or parsed.scheme:self.send_error(403);return
        p=(ROOT/parsed.path.lstrip('/')).resolve()
        if not p.is_relative_to(ROOT.resolve()) or not p.is_file():self.send_error(404);return
        data=p.read_bytes()
        self.send_response(200);self.send_header('Content-Type','text/javascript' if p.suffix in ('.js','.mjs') else mimetypes.guess_type(p)[0] or 'application/octet-stream');self.send_header('Content-Length',str(len(data)));self.send_header('Content-Security-Policy',POLICY);self.send_header('Permissions-Policy','camera=(self), microphone=(), geolocation=()');self.send_header('Referrer-Policy','no-referrer');self.send_header('X-Content-Type-Options','nosniff');self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(data)
    def do_POST(self):self.send_error(403)
if __name__=='__main__':
    if '/* tally-ocr-integrity-start */{}' in SW or any(not (ROOT/p.lstrip('/')).is_file() for p in ALLOWED):raise SystemExit('Build the project first: npm run build')
    print('USB test only: http://localhost:8765/sample-tally/ocr-check.html — Ctrl+C to stop.',flush=True)
    with ThreadingHTTPServer(('127.0.0.1',8765),Handler) as server:server.serve_forever()
