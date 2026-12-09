"""Real browser checks local worker plumbing with a mock model, never real data."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
from browser_runtime import chromium_executable

ROOT=Path(__file__).resolve().parents[1]/'public'
MOCK="""
export const env={};
let generation=0, images=0;
export class RawImage {
 constructor(){ if(++images===2 && @MODE@==='preprocess')throw new Error('FICTITIOUS PRIVATE RAW 000317'); }
}
const processor=async()=>({input_ids:{dims:[1,3],dispose(){}}});
processor.apply_chat_template=()=> 'fixture';
processor.batch_decode=()=>generation===1
 ? ['[{"name":"Sample Test","barcode":"000123"}]']
 : @MODE@==='table' ? ['FICTITIOUS PRIVATE RAW 000317']
 : ['[{"name":"Fictional Browser","barcode":"000045"}]'];
export const AutoProcessor={from_pretrained:async()=>processor};
export const AutoModelForVision2Seq={from_pretrained:async()=>({async generate(){
 ++generation; if(generation===2 && @MODE@==='generation')throw new Error('FICTITIOUS PRIVATE RAW 000317');
 return {slice(){return {dispose(){}};},dispose(){}};
}})};
"""
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        if self.path=='/proof.html':
            data=b'<!doctype html><title>Synthetic Vision</title>'
            self.send_response(200);self.send_header('Content-Type','text/html')
            self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
            return
        if self.path.endswith('.mjs'):
            self.extensions_map['.mjs']='text/javascript'
        super().do_GET()
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=ROOT))
Thread(target=server.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{server.server_port}'
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=chromium_executable(),headless=True,args=['--no-sandbox'])
        for mode,stage in [('ok',None),('preprocess','model preprocessing'),('generation','model generation'),('table','table validation'),('image','image decoding')]:
            context=browser.new_context(service_workers='block')
            external=[]
            def guard(route):
                url=route.request.url
                if not url.startswith(origin+'/'):
                    external.append(url);route.abort()
                elif url.endswith('/image-local/vendor/transformers.min.js'):
                    route.fulfill(status=200,content_type='text/javascript',body=MOCK.replace('@MODE@',repr(mode)))
                else:route.continue_()
            context.route('**/*',guard)
            page=context.new_page()
            page.goto(origin+'/proof.html')
            try:
                result=page.evaluate("""async mode=>{
                    const {runPhotoVision}=await import('/sample-tally/photo-vision.mjs');
                    const c=document.createElement('canvas');c.width=50;c.height=50;
                    c.getContext('2d').fillRect(0,0,50,50);
                    const blob=mode==='image'?'not a PNG':await new Promise(r=>c.toBlob(r,'image/png'));
                    try{const v=await runPhotoVision([],{file:new File([blob],'fixture.png',{type:'image/png'})});return {v};}
                    catch(e){return {error:e.message};}
                }""",mode)
                if stage is None:
                    assert result=={'v':{'tested':True,'rows':[{'n':'Fictional Browser','b':'000045'}]}},result
                else:
                    assert result=={'error':f'Local vision recognition failed at {stage}. Try OCR or a clearer smaller photo.'},result
                assert not external,external
            finally:
                context.close()
        browser.close()
finally:
    server.shutdown();server.server_close()
print('PASS local vision client and Worker: successful mock OCR, four safe failure phases, precise fictional readiness and no external requests.')
