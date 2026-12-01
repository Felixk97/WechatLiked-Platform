"""V67 first CI remediation. Applies to the hash-verified source archive only."""
from pathlib import Path
import json, hashlib, base64, subprocess, tempfile, shutil
def edit(path,old,new):
    p=Path(path); s=p.read_text()
    if s.count(old)!=1: raise RuntimeError(f'Unexpected source: {path}: {old}')
    p.write_text(s.replace(old,new,1))
# Correct the JSONB record column names (key/value) in the scoped transaction.
edit('supabase/007_event_transactions.sql',"select target,k,value from jsonb_each(ns->'got')","select target,j.key,j.value from jsonb_each(ns->'got') as j")
edit('supabase/007_event_transactions.sql',"select target,k,value from jsonb_each(ns->'ops')","select target,j.key,j.value from jsonb_each(ns->'ops') as j")
# Wait for browser lock release asynchronously, without suppressing a failure.
edit('audit/v52_source_browser.py','            page.close()\n            other.evaluate','            page.close()\n            other.wait_for_function("""async () => !(await navigator.locks.query()).held.some(x=>x.name===\'lifecare-tally-vault-writer-v1:\'+\'a\'.repeat(64))""",timeout=10000)\n            other.evaluate')
# Python loopback server default socket backlog is too small for 50 simultaneous staff.
edit('audit/local_staging.py','from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer','from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer as BaseHTTPServer\nclass ThreadingHTTPServer(BaseHTTPServer):\n    request_queue_size=128')
edit('audit/local_staging.py','urlopen(req,timeout=12)','urlopen(req,timeout=60)')
edit('audit/tally_access_http.py','urllib.request.urlopen(r,timeout=15)','urllib.request.urlopen(r,timeout=75)')
# Accept the current Transformers.js browser distribution filename, retaining the app import path.
edit('scripts/browser-ai.mjs'," if(await exists(join(source,'transformers.min.js'))){"," const browserFile=await exists(join(source,'transformers.min.js'))?'transformers.min.js':'transformers.web.min.js';\n if(await exists(join(source,browserFile))){")
edit('scripts/browser-ai.mjs',"result.transformers=true;log.log('Browser AI runtime copied.');","if(browserFile!=='transformers.min.js')await cp(join(source,browserFile),join(target,'transformers.min.js'));result.transformers=true;log.log('Browser AI runtime copied.');")
# Fallback for optional native Node install failure: retrieve the exact locked npm browser distribution.
# No model weights or credentials are involved.
p=Path('audit/complete_verification.py'); s=p.read_text()
needle="    built=installed and task('build',['npm','run','build'],600)"
assert s.count(needle)==1
s=s.replace(needle,"    if installed: task('transformers_browser_distribution',[py,'audit/ci_transformers_distribution.py'],300)\n"+needle)
p.write_text(s)
Path('audit/ci_transformers_distribution.py').write_text("""import pathlib, json, hashlib, base64, tempfile, subprocess
root=pathlib.Path(__file__).resolve().parents[1]
dist=root/'node_modules/@huggingface/transformers/dist'
if any((dist/f).is_file() for f in ('transformers.min.js','transformers.web.min.js')):
    print('Locked browser distribution already installed')
else:
    lock=json.loads((root/'package-lock.json').read_text())['packages']['node_modules/@huggingface/transformers']
    with tempfile.TemporaryDirectory() as tmp:
        output=subprocess.check_output(['npm','pack','--ignore-scripts','--json','--pack-destination',tmp,'@huggingface/transformers@'+lock['version']],cwd=root,text=True)
        tar=pathlib.Path(tmp)/json.loads(output)[0]['filename']
        actual='sha512-'+base64.b64encode(hashlib.sha512(tar.read_bytes()).digest()).decode()
        if actual!=lock['integrity']: raise RuntimeError('Locked tarball integrity mismatch')
        dist.parent.mkdir(parents=True,exist_ok=True)
        subprocess.run(['tar','-xzf',str(tar),'-C',str(dist.parent),'--strip-components=1','package/dist'],check=True)
    if not any((dist/f).is_file() for f in ('transformers.min.js','transformers.web.min.js')): raise RuntimeError('Browser bundle unavailable')
    print('Verified locked browser distribution extracted')
""")
print('V67 first CI remediation applied')
