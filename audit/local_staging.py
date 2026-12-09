"""Loopback-only synthetic staging host. Serves built public assets with production headers.
Never use real documents. Does not emulate Netlify functions, authentication, TLS, or billing.
The browser audit explicitly trusts the HTTP test origin; do not use this flag for normal browsing.
"""
import argparse, fnmatch, json, pathlib, tomllib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer as BaseHTTPServer
class ThreadingHTTPServer(BaseHTTPServer):
    request_queue_size=128
from urllib.parse import urlsplit, unquote
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
try:
    from .staging_request import request_path, request_size
except ImportError:
    from staging_request import request_path, request_size
ROOT=pathlib.Path(__file__).resolve().parents[1]
PUBLIC=(ROOT/'public').resolve()
HOST='127.0.0.1:8766'
RULES=tomllib.loads((ROOT/'netlify.toml').read_text()).get('headers',[])
p=argparse.ArgumentParser();p.add_argument('--enable-ai',action='store_true',help='Permit optional model downloads for synthetic/non-confidential image tests only');p.add_argument('--enable-tally',action='store_true',help='Synthetic sample tally API only; start node audit/tally_staging.mjs separately');args=p.parse_args()
if not (PUBLIC/'studio/vendor/ocr-core.js').is_file():raise SystemExit('Run npm ci and npm run build first.')
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):super().__init__(*a,directory=str(PUBLIC),**kw)
    def log_message(self,*a):pass
    def end_headers(self):
        path=urlsplit(self.path).path
        for rule in RULES:
            if fnmatch.fnmatchcase(path,rule['for']):
                for k,v in rule['values'].items():
                    if path.startswith('/studio/') and k.lower()=='cache-control':continue
                    self.send_header(k,str(v))
        if path.startswith('/studio/'):self.send_header('Cache-Control','no-store')
        super().end_headers()
    def send_head(self):
        if self.headers.get('Host')!=HOST:self.send_error(403);return None
        try:path=request_path(self.path)
        except ValueError:self.send_error(400);return None
        if path.startswith('/api/sample-tally/'):
            return self.tally_proxy()
        if path=='/api/apps':
            body=json.dumps({'admin':False,'apps':[],'syntheticTally':args.enable_tally,'settings':{'toolsSampleTally':args.enable_tally,'toolsBrowserAI':args.enable_ai,'toolsOnlineAI':False,'privacyMode':'standard','statusChecks':False}}).encode()
            import io
            self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.send_header('Cache-Control','no-store');self.end_headers();return io.BytesIO(body)
        if path=='/':path='/index.html'
        elif path.endswith('/'):path+='index.html'
        if '..' in pathlib.PurePosixPath(path).parts or '\\' in path or '\x00' in path:self.send_error(404);return None
        asset=(PUBLIC/path.lstrip('/')).resolve()
        if not asset.is_relative_to(PUBLIC) or not asset.is_file():self.send_error(404);return None
        return super().send_head()
    def tally_proxy(self):
        import io
        if not args.enable_tally or self.headers.get('Host')!=HOST:
            self.send_error(403);return None
        try:
            request_path(self.path)
            size=request_size(self.headers,self.command)
        except OverflowError:self.send_error(413);return None
        except ValueError:self.send_error(400);return None
        scheme='https' if hasattr(self.connection,'cipher') else 'http'
        headers={k:self.headers[k] for k in ['X-Code','X-List','Content-Type','Origin'] if k in self.headers}
        headers['X-Staging-Origin']=scheme+'://'+HOST
        body=self.rfile.read(size) if self.command=='POST' else None
        if body is not None and len(body)!=size:self.send_error(400);return None
        req=Request('http://127.0.0.1:8768'+self.path,data=body,headers=headers,method=self.command)
        try: response=urlopen(req,timeout=60)
        except HTTPError as err: response=err
        except (URLError,TimeoutError): self.send_error(503,'Start synthetic tally server');return None
        with response:
            body=response.read();self.send_response(response.status);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(body)));self.end_headers();return io.BytesIO(body)
    def do_POST(self):
        try:path=request_path(self.path)
        except ValueError:self.send_error(400);return
        if path.startswith('/api/sample-tally/'):
            body=self.tally_proxy()
            if body: self.copyfile(body,self.wfile);body.close()
        else:self.send_error(405)
    def do_PUT(self):self.send_error(405)
    do_DELETE=do_PATCH=do_PUT
    extensions_map={**SimpleHTTPRequestHandler.extensions_map,'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.wasm':'application/wasm','.webmanifest':'application/manifest+json'}
if __name__=='__main__':
    print('Synthetic staging: http://'+HOST+' (loopback only; use audit scripts, not a normal browser).',flush=True)
    print('AI model downloads '+('enabled' if args.enable_ai else 'disabled')+'. No real documents. Ctrl+C stops server.',flush=True)
    ThreadingHTTPServer(('127.0.0.1',8766),Handler).serve_forever()
