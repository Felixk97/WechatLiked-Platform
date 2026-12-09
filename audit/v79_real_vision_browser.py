"""Run actual local browser SmolVLM worker on a fictional image. No patient data or remote fetches.
Requires a successful production build, an approved Chromium and the selected ONNX model folder.
This is a readiness/accuracy smoke test, not a clinical accuracy certification or packet capture.
"""
import argparse
import json
import sys
import time
from tempfile import TemporaryDirectory
import os
import shutil
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright
from browser_runtime import chromium_executable
from namelist_vision_benchmark import score

ROOT=Path(__file__).resolve().parents[1]/'public'
REQUIRED=('config.json','tokenizer.json','tokenizer_config.json','preprocessor_config.json','onnx/decoder_model_merged_q4.onnx','onnx/embed_tokens_q4.onnx','onnx/vision_encoder_q4.onnx')
OPTIONAL=('processor_config.json','generation_config.json','special_tokens_map.json','chat_template.json','chat_template.jinja','added_tokens.json','vocab.json','merges.txt')
REFERENCE=[{'name':'Sample Alpha','barcode':'000317'},{'name':'Sample Beta','barcode':'000428'}]
HTML=b'<!doctype html><meta charset=utf-8><title>Fictional vision test</title><input type=file id=model webkitdirectory multiple>'
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        if self.path=='/': data=HTML;mime='text/html'
        elif self.path=='/favicon.ico': self.send_response(204);self.end_headers();return
        elif self.path.startswith(('/sample-tally/','/image-local/vendor/')):
            path=(ROOT/self.path.lstrip('/')).resolve()
            if not path.is_relative_to(ROOT) or not path.is_file() or path.suffix not in ('.mjs','.js','.wasm'):return self.send_error(404)
            data=path.read_bytes();mime='application/wasm' if path.suffix=='.wasm' else 'text/javascript'
        else:return self.send_error(404)
        self.send_response(200);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(data)


def check_folder(folder):
    folder=folder.resolve(strict=True)
    if not folder.is_dir():raise ValueError('Select an existing ONNX model folder.')
    paths=[];total=0
    for name in REQUIRED+OPTIONAL:
        f=folder/name
        if not f.is_file():
            if name in REQUIRED:raise ValueError('Required model file missing: '+name)
            continue
        if not f.resolve().is_relative_to(folder):raise ValueError('Model symlink outside selected folder; use a self-contained model folder.')
        size=f.stat().st_size;limit=(600 if name.endswith('.onnx') else 20)*1024*1024
        if not 0<size<=limit:raise ValueError('Invalid model file size: '+name)
        paths.append(name);total+=size
    if total>900*1024*1024:raise ValueError('Model folder exceeds application limit.')
    return paths,total


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--model-dir',required=True,type=Path);p.add_argument('--report',type=Path,default=Path('v79-real-vision-report.json'));a=p.parse_args()
    result={'status':'BLOCKED','scope':'Fictional browser vision smoke test; no clinical approval','productionApproved':False}
    server=None;unexpected=[];requests=[];started=time.monotonic()
    try:
        paths,total=check_folder(a.model_dir);result['modelBytes']=total
        if not (ROOT/'image-local/vendor/transformers.min.js').is_file():raise ValueError('Run the locked production build first.')
        server=ThreadingHTTPServer(('127.0.0.1',0),Handler);Thread(target=server.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{server.server_port}'
        with TemporaryDirectory(prefix='lc-model-test-') as stage, sync_playwright() as pw:
            model=Path(stage)/'smol';model.mkdir()
            for name in paths:
                dest=model/name;dest.parent.mkdir(parents=True,exist_ok=True)
                try:os.link(a.model_dir.resolve()/name,dest)
                except OSError:shutil.copyfile(a.model_dir.resolve()/name,dest)
            browser=pw.chromium.launch(executable_path=chromium_executable(),headless=True)
            try:
                ctx=browser.new_context(service_workers='block')
                def route(r):
                    u=r.request.url
                    if r.request.method=='GET' and not r.request.post_data and u.startswith(origin+'/') and '?' not in u:
                        requests.append(u[len(origin):]);r.continue_()
                    else:unexpected.append(True);r.abort()
                ctx.route('**/*',route);page=ctx.new_page();page.goto(origin+'/')
                # Only software files, never a patient photo. A synthetic canvas is created in memory.
                page.locator('#model').set_input_files(str(model))
                outcome=page.evaluate('''async()=>{const {modelFiles}=await import('/sample-tally/vision-core.mjs');const {runPhotoVision}=await import('/sample-tally/photo-vision.mjs');const {files}=modelFiles(document.querySelector('#model').files);const c=document.createElement('canvas');c.width=900;c.height=360;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,900,360);x.fillStyle='black';x.font='bold 36px sans-serif';x.fillText('Name',32,62);x.fillText('Barcode',520,62);x.fillRect(24,80,852,3);x.font='42px sans-serif';x.fillText('Sample Alpha',32,140);x.fillText('000317',520,140);x.fillText('Sample Beta',32,218);x.fillText('000428',520,218);const blob=await new Promise(r=>c.toBlob(r,'image/png'));const start=performance.now();const result=await runPhotoVision(files,{file:new File([blob],'fictional.png',{type:'image/png'})});return {tested:result.tested,rows:result.rows.map(r=>({name:r.n,barcode:r.b})),elapsedMs:Math.round(performance.now()-start)}}''')
                metrics=score(outcome['rows'],REFERENCE);result.update(ready=outcome['tested'],metrics=metrics,elapsedMs=outcome['elapsedMs'],blockedRequestCount=len(unexpected),observedLocalRequests=len(requests));result['status']='PASS' if outcome['tested'] and metrics['exact_pairs']==2 and metrics['candidate_rows']==2 and not unexpected else 'FAIL'
            finally:browser.close()
    except (OSError,ValueError) as exc:result['reason']=str(exc)
    except Exception as exc:
        message=str(exc);result['status']='BLOCKED' if any(v in message for v in ('ERR_BLOCKED_BY_ADMINISTRATOR','Executable doesn\'t exist','Failed to launch')) else 'FAIL';result['reason']=message[:500];result['blockedRequestCount']=len(unexpected)
    finally:
        if server:server.shutdown();server.server_close()
        result['wallSeconds']=round(time.monotonic()-started,2);a.report.write_text(json.dumps(result,indent=2)+'\n');print(result['status']+': '+result.get('reason','See fictional recognition metrics.'))
    return 0 if result['status']=='PASS' else 2 if result['status']=='BLOCKED' else 1
if __name__=='__main__':raise SystemExit(main())
