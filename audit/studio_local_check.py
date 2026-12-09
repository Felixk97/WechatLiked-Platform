"""Check synthetic loopback Studio HTTP assets, MIME types, and build integrity. No user documents."""
import argparse, hashlib, json, re, sys
from urllib.request import urlopen, ProxyHandler, build_opener
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--port',type=int,default=8777);a=p.parse_args()
if not 1024<=a.port<=65535 or a.port==8768:raise SystemExit('Invalid frontend port')
base=f'http://127.0.0.1:{a.port}';opener=build_opener(ProxyHandler({}))
def get(path):
    with opener.open(base+path,timeout=30) as r:return r.read(),r.headers.get_content_type(),r.headers.get('Content-Security-Policy','')
try:
    sw,_,_=get('/sw.js');m=re.search(rb'/\* integrity-start \*/(.*?)/\* integrity-end \*/',sw,re.S)
    if not m:raise ValueError('Missing generated integrity manifest')
    manifest=json.loads(m.group(1));required={'/studio/index.html','/studio/studio.css','/studio/studio.mjs','/studio/more.mjs','/studio/vendor/exceljs.js','/studio/vendor/zip.js'}
    if not required<=manifest.keys():raise ValueError('Missing build assets: '+', '.join(sorted(required-manifest.keys())))
    for path,digest in sorted(manifest.items()):
        if not path.startswith('/studio/'):raise ValueError('Unexpected manifest path')
        body,mime,csp=get(path)
        if hashlib.sha256(body).hexdigest()!=digest:raise ValueError('Hash mismatch: '+path)
        expected={'html':{'text/html'},'css':{'text/css'},'js':{'text/javascript','application/javascript'},'mjs':{'text/javascript','application/javascript'}}.get(path.rsplit('.',1)[-1])
        if expected and mime not in expected:raise ValueError(f'Incorrect MIME for {path}: {mime}')
        if "default-src 'none'" not in csp:raise ValueError('Studio CSP missing: '+path)
    page,mime,_=get('/studio/index.html?tool=excel');assert page==get('/studio/index.html')[0] and mime=='text/html'
    print(f'PASS: {len(manifest)} Studio assets match their generated integrity hashes, MIME types and CSP.')
    print('Open:',base+'/studio/index.html?tool=excel')
except Exception as exc:
    print('Studio asset check FAILED:',exc,file=sys.stderr);sys.exit(1)
