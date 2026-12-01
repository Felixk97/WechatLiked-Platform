"""Browser stress fixture helpers. Actual public MODNet; synthetic artwork only."""
import base64, io, json, math, pathlib, subprocess, sys, tempfile, time, urllib.request
import pymupdf as fitz
from playwright.sync_api import sync_playwright,expect
BASE='http://127.0.0.1:8766'
ROOT=pathlib.Path.cwd()
def portrait_revision():
    with urllib.request.urlopen('https://huggingface.co/api/models/Xenova/modnet',timeout=25) as r:d=json.load(r)
    licenses={(d.get('cardData') or {}).get('license')}
    licenses.update(t.split(':',1)[1] for t in d.get('tags',[]) if t.startswith('license:'))
    if d.get('sha')!='fa2fa546052fba4c08921230a26cc69a333fca12' or 'apache-2.0' not in licenses or d.get('private') or d.get('gated') not in (None,False):raise RuntimeError('Previously reviewed public model revision/licence changed')
def resume():
    portrait_revision()
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True);ctx=browser.new_context(service_workers='block');page=ctx.new_page()
        page.goto(BASE+'/image-local/index.html')
        url='https://huggingface.co/Xenova/modnet/resolve/fa2fa546052fba4c08921230a26cc69a333fca12/onnx/model.onnx'
        initial=page.evaluate("""async url=>{
          const {cachedRestoreModel,RESTORE_CACHE}=await import('/image-local/model-cache.mjs');
          const key=url+'?lifecare-partial-v1';let first=true,interrupted=false;
          try{await cachedRestoreModel({url,fetcher:async(u,o)=>{
            if(!first)throw new TypeError('Network error: simulated offline');
            first=false;const real=await fetch(u,o),reader=real.body.getReader();
            let n=0;
            const body=new ReadableStream({async pull(c){if(n>=1048576){await reader.cancel();interrupted=true;c.error(new TypeError('Network error: simulated disconnect'));return;}const r=await reader.read();if(r.done){c.close();return;}n+=r.value.length;c.enqueue(r.value);}});
            return new Response(body,{status:real.status,headers:real.headers});
          }});}catch(e){if(!interrupted)throw e;}
          const hit=await (await caches.open(RESTORE_CACHE)).match(key);
          if(!hit)throw Error('No persistent checkpoint after disconnect (check browser-visible range validators)');
          return {saved:Number(hit.headers.get('x-lc-model-size')),total:Number(hit.headers.get('x-lc-model-total'))};
        }""",url)
        assert 0<initial['saved']<initial['total']
        page.reload()
        result=page.evaluate("""async url=>{
          const {cachedRestoreModel,RESTORE_CACHE}=await import('/image-local/model-cache.mjs');
          const ranges=[],statuses=[];
          const a=await cachedRestoreModel({url,fetcher:async(u,o)=>{ranges.push(o.headers?.Range||null);const r=await fetch(u,o);statuses.push(r.status);return r;}});
          const ref=await (await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'})).arrayBuffer();
          const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b))).join(',');
          const cache=await caches.open(RESTORE_CACHE),left=await cache.match(url+'?lifecare-partial-v1');
          if(left||await sha(a)!==await sha(ref))throw Error('Resumed bytes or checkpoint cleanup mismatch');
          return {ranges,statuses,bytes:a.byteLength,exactHashMatch:true};
        }""",url)
        assert result['ranges'][0]==f"bytes={initial['saved']}-" and result['statuses'][0]==206 and result['bytes']==initial['total'],result
        ctx.close();browser.close()
    portrait_revision()
    print(json.dumps({'checkpoint':initial,'resume':result,'scope':'Actual public MODNet bytes; injected network interruption, actual CacheStorage across reload and HTTP 206.'}))
def wait_enabled(page,selector,seconds):
    until=time.monotonic()+seconds
    while time.monotonic()<until:
        status=page.locator('#status').inner_text()
        if status.startswith(('Model unavailable','Processing failed','AI tools are disabled','Cannot verify administrator')):
            raise RuntimeError(status)
        if page.locator(selector).is_enabled():return
        page.wait_for_timeout(500)
    raise TimeoutError(selector+': '+page.locator('#status').inner_text())
def big_ai():
    portrait_revision()
    results=[]
    with tempfile.TemporaryDirectory() as d,sync_playwright() as p:
        root=pathlib.Path(d);browser=p.chromium.launch(headless=True)
        ctx=browser.new_context(accept_downloads=True,viewport={'width':390,'height':844});page=ctx.new_page();page.goto(BASE+'/image-local/index.html');page.locator('#studio-mode').select_option('portrait')
        expect(page.locator('#prepare')).to_be_enabled(timeout=30000);start=time.monotonic();page.locator('#prepare').click();wait_enabled(page,'#file',240);prep=round(time.monotonic()-start,3)
        page.locator('#quality').select_option('high')
        cdp=ctx.new_cdp_session(page)
        for i,(w,h) in enumerate([(1920,1080),(3840,2160),(1920,1080),(3840,2160)]):
            src=root/f'input-{i}.png'
            with fitz.open() as doc:
                pg=doc.new_page(width=w,height=h);pg.draw_rect(pg.rect,color=None,fill=(.9,.92,.96));pg.draw_circle((w*.5,h*.28),h*.14,color=None,fill=(.8,.6,.4));pg.draw_rect(fitz.Rect(w*.30,h*.48,w*.70,h*.86),color=None,fill=(.15,.35,.7));pg.get_pixmap(alpha=False).save(src)
            page.locator('#file').set_input_files(src);expect(page.locator('#run')).to_be_enabled()
            start=time.monotonic();page.locator('#run').click();wait_enabled(page,'#download',240);process=round(time.monotonic()-start,3)
            dimensions=page.locator('#dimensions').inner_text()
            with page.expect_download(timeout=60000) as dl:page.locator('#download').click()
            out=root/f'output-{i}.png';dl.value.save_as(out);pix=fitz.Pixmap(str(out));scale=min(1,4096/max(w,h),math.sqrt(8e6/(w*h)))
            assert (pix.width,pix.height)==(math.floor(w*scale),math.floor(h*scale)),(pix.width,pix.height)
            assert pix.alpha
            alpha=pix.samples[3::pix.n];transparent=alpha.count(0)/len(alpha);opaque=alpha.count(255)/len(alpha)
            assert max(alpha)>min(alpha),'Uniform alpha result'
            expect(page.locator('#file')).to_be_enabled();assert page.locator('#file').evaluate('(e)=>e.files.length')==0
            cdp.send('HeapProfiler.collectGarbage');heap=cdp.send('Runtime.getHeapUsage')
            row={'input':[w,h],'output':[pix.width,pix.height],'inferenceDescription':dimensions,'processingSeconds':process,'transparentFraction':round(transparent,4),'opaqueFraction':round(opaque,4),'rendererJSHeapBytes':heap['usedSize']}
            results.append(row);print(json.dumps(row),flush=True)
        ctx.close();browser.close()
    portrait_revision()
    print(json.dumps({'modelPreparationSeconds':prep,'runs':results,'scope':'Actual MODNet repeated in one browser; 4K input is downscaled for inference and export capped at 8 MP. Alpha variation is only a basic quality guard. JS heap excludes worker/WASM/GPU allocations.'}))
def documents():
    import openpyxl
    from docx import Document
    # Fixture stays outside the publicly served tree; use the same in-memory bytes as a local file picker.
    fixture=tempfile.TemporaryDirectory();src=pathlib.Path(fixture.name)/'synthetic-stress.pdf'
    with fitz.open() as d:
        for i in range(100):
            page=d.new_page(width=842 if i%2 else 595,height=595 if i%2 else 842)
            page.insert_text((50,60),f'SYNTHETIC PAGE {i+1:03d}',fontsize=14)
            for j in range(5):
                page.insert_text((50,110+j*20),f'Left {i+1:03d}-{j}');page.insert_text((330,110+j*20),f'Right {i+1:03d}-{j}')
        d.save(src)
    try:
        with sync_playwright() as p:
            b=p.chromium.launch(headless=True);page=b.new_page();page.goto(BASE+'/studio/index.html?tool=pdf')
            page.add_script_tag(url=BASE+'/studio/vendor/zip.js')
            result=page.evaluate("""async(encoded)=>{
                const pdf=await import('/studio/vendor/pdf.mjs');pdf.GlobalWorkerOptions.workerSrc='/studio/vendor/pdf.worker.mjs';
                const {wordFromPDF}=await import('/studio/advanced-pdf.mjs');
                const data=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
                const bytes=await wordFromPDF(pdf,data,window.JSZip,()=>true,()=>{},{columns:true,columnSplit:50});
                let malformed=false;try{await wordFromPDF(pdf,new Uint8Array([1,2,3,4]),window.JSZip,()=>true,()=>{});}catch{malformed=true;}
                return {bytes:Array.from(bytes),malformed};
            }""",base64.b64encode(src.read_bytes()).decode("ascii"))
            b.close()
        assert result['malformed'],'Malformed PDF was accepted'
        doc=Document(io.BytesIO(bytes(result['bytes'])))
        text='\n'.join(p.text for p in doc.paragraphs)
        for i in range(1,101):assert f'SYNTHETIC PAGE {i:03d}' in text,i
        assert len(doc.sections)==100,len(doc.sections)
        print('PASS: 100-page mixed-orientation editable reconstruction, malformed PDF rejected',flush=True)
        with tempfile.TemporaryDirectory() as d:
            dest=pathlib.Path(d)/'pivot.xlsx'
            js="""import fs from 'node:fs';import JSZip from 'jszip';import {nativeMultiMatrixWorkbook} from './public/studio/native-pivot.mjs';import {spreadsheetFormula} from './public/studio/formula.mjs';import assert from 'node:assert/strict';
const rows=[['Company','Location','Sales','Cost'],...Array.from({length:10000},(_,i)=>['C'+(i%20),'L'+(i%5),i+1,1])];
assert.equal(spreadsheetFormula(rows,'=SUM(C2:C10001)'),50005000);
assert.throws(()=>spreadsheetFormula(rows,'=SUM(C2:C999999)'));
assert.throws(()=>spreadsheetFormula(rows,'=WEBSERVICE("https://example.invalid")'));
const bytes=await nativeMultiMatrixWorkbook(rows,0,1,[2,3],JSZip);fs.writeFileSync(process.argv[1],bytes);"""
            subprocess.run(['node','--input-type=module','-e',js,str(dest)],check=True,timeout=180,cwd=ROOT)
            w=openpyxl.load_workbook(dest);p=w['Pivot']._pivots[0]
            assert p.cache.records.count==10000 and len(p.dataFields)==2
            assert w['Pivot'].cell(w['Pivot'].max_row,w['Pivot'].max_column-1).value==50005000
            assert w['Pivot'].cell(w['Pivot'].max_row,w['Pivot'].max_column).value==10000
        print(json.dumps({'pdfPages':100,'wordSections':100,'malformedPDFRejected':True,'pivotRecords':10000,'pivotMeasures':2,'formulaSum':50005000,'scope':'Text and structure validation, not pixel-perfect editable fidelity or Excel refresh.'}))
    finally:fixture.cleanup()
def keyboard():
    observations=[]
    with sync_playwright() as p:
        for engine in (p.chromium,p.webkit):
            browser=engine.launch(headless=True)
            for path in ('/','/sample-tally/index.html','/image-local/index.html','/studio/index.html?tool=pdf'):
                page=browser.new_page(viewport={'width':390,'height':844});page.goto(BASE+path)
                focused=[]
                for _ in range(12):
                    page.keyboard.press('Tab')
                    focused.append(page.evaluate("()=>{const e=document.activeElement;return e?{tag:e.tagName,id:e.id,disabled:!!e.disabled,visible:!!(e.offsetWidth||e.offsetHeight||e.getClientRects().length)}:null}"))
                useful=[x for x in focused if x and x['tag'] not in ('BODY','HTML')]
                assert useful and all(not x['disabled'] and x['visible'] for x in useful),(engine.name,path)
                observations.append({'engine':engine.name,'page':path,'focusSteps':len(useful)});page.close()
            browser.close()
    print(json.dumps({'pages':observations,'scope':'Keyboard focus smoke checks only; not WCAG compliance.'}))
if __name__=='__main__':{'resume':resume,'large-ai':big_ai,'documents':documents,'keyboard':keyboard}[sys.argv[1]]()
