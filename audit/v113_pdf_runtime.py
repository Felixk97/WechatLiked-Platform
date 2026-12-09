"""Real local PDF worker and production CSP. Synthetic data only; no external requests."""
import base64, io, json, pathlib, tomllib, zipfile
from urllib.parse import urlsplit
import fitz
from pypdf import PdfReader, PdfWriter
root=pathlib.Path(__file__).resolve().parents[1]
public=root/'public'
report=root/'build-reports/v113-pdf-runtime.json'
results=[]
policy=next(r['values']['Content-Security-Policy'] for r in tomllib.loads((root/'netlify.toml').read_text())['headers'] if r['for']=='/studio/*')
origin='https://pdf-fixture.invalid'
def serve(route):
    u=urlsplit(route.request.url)
    if u.scheme!='https' or u.netloc!='pdf-fixture.invalid':return route.abort()
    if u.path=='/studio/fixture.html':
        return route.fulfill(status=200,headers={'Content-Type':'text/html','Content-Security-Policy':policy},body='<!doctype html><html><body>Local PDF fixture</body></html>')
    p=(public/u.path.lstrip('/')).resolve()
    if not p.is_relative_to(public/'studio') or not p.is_file():return route.abort()
    mime={'.js':'application/javascript','.mjs':'application/javascript','.wasm':'application/wasm'}.get(p.suffix,'application/octet-stream')
    route.fulfill(status=200,headers={'Content-Type':mime,'Content-Security-Policy':policy},body=p.read_bytes())
def fixture():
    with fitz.open() as doc:
        for i in range(2):
            page=doc.new_page(width=400,height=500)
            for j in range(25):page.insert_text((24,24+j*16),f'Synthetic record {i+1} - line {j+1}',fontsize=9)
            page.insert_link({'kind':fitz.LINK_URI,'from':fitz.Rect(20,20,200,36),'uri':'https://example.invalid/'})
            field=fitz.Widget();field.field_name=f'fictional{i}';field.field_type=fitz.PDF_WIDGET_TYPE_TEXT;field.field_value='000123';field.rect=fitz.Rect(20,450,160,475);page.add_widget(field)
        return doc.tobytes(deflate=False,garbage=0)
def encrypted(data):
    w=PdfWriter(clone_from=PdfReader(io.BytesIO(data)));w.encrypt('fictional-test-password');out=io.BytesIO();w.write(out);return out.getvalue()
def validate(before,after):
    with fitz.open(stream=before,filetype='pdf') as a,fitz.open(stream=after,filetype='pdf') as b:
        assert len(a)==len(b)==2
        for p,q in zip(a,b):
            assert p.get_text()==q.get_text()
            assert [l.get('uri') for l in p.get_links()]==[l.get('uri') for l in q.get_links()]
            assert [(w.field_name,w.field_value) for w in p.widgets()]==[(w.field_name,w.field_value) for w in q.widgets()]
            assert p.get_pixmap().samples==q.get_pixmap().samples,'Rendered pixels changed'
    assert set(PdfReader(io.BytesIO(before)).get_fields())==set(PdfReader(io.BytesIO(after)).get_fields())
RUN='''async ({kind,inputs,options,cancel})=>{
 const {startPDFMerge}=await import('/studio/workload-core.mjs');
 const files=inputs.map((s,i)=>new File([Uint8Array.from(atob(s),x=>x.charCodeAt(0))],`fictional-${i}.pdf`,{type:'application/pdf'}));
 const job=startPDFMerge(files,{kind,options,timeout:30000});
 if(cancel)job.cancel();
 try {return {ok:true,bytes:Array.from(await job.promise)}}catch(e){return {ok:false,error:String(e.message)}}
}'''
def run(page,kind,inputs,**kwargs):
    return page.evaluate(RUN,dict(kind=kind,inputs=[base64.b64encode(x).decode() for x in inputs],**kwargs))
def checked(out):
    assert out['ok'],out
    return bytes(out['bytes'])
def save():
    report.parent.mkdir(exist_ok=True);report.write_text(json.dumps(results,indent=2)+'\n')
if __name__=='__main__':
    for name in ('pdf-lib.min.js','zip.js','qpdf-bundle.mjs'):
        if not (public/'studio/vendor'/name).is_file():raise SystemExit('BLOCKED: built PDF runtime unavailable: '+name)
    from playwright.sync_api import sync_playwright
    data=fixture()
    with sync_playwright() as p:
        for engine in (p.chromium,p.webkit):
            result={'engine':engine.name,'status':'FAIL','checks':[]};results.append(result)
            try:
                with engine.launch(headless=True) as browser:
                    ctx=browser.new_context(service_workers='block');ctx.route('**/*',serve)
                    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                    page.goto(origin+'/studio/fixture.html');page.set_default_timeout(40000)
                    after=checked(run(page,'optimize',[data]));assert len(after)<len(data);validate(data,after)
                    result['checks'].append('optimization smaller; text, fields, links and rendered pixels preserved');result.update(originalBytes=len(data),optimizedBytes=len(after))
                    again=checked(run(page,'optimize',[after]));assert len(again)<=len(after);validate(after,again);result['checks'].append('repeat optimization never enlarges input')
                    for bad in (encrypted(data),b'not a valid PDF'):
                        assert not run(page,'optimize',[bad])['ok']
                    result['checks'].append('encrypted and invalid PDFs rejected')
                    assert not run(page,'optimize',[data],cancel=True)['ok'];result['checks'].append('cancelled output rejected')
                    merged=checked(run(page,'merge',[data,data]));assert len(PdfReader(io.BytesIO(merged)).pages)==4;result['checks'].append('real four-page merge')
                    wm=checked(run(page,'watermark',[data,data],options={'text':'SYNTHETIC','opacity':.5}))
                    with zipfile.ZipFile(io.BytesIO(wm)) as z:
                        assert z.namelist()==['watermarked-1.pdf','watermarked-2.pdf']
                        for n in z.namelist():assert all('SYNTHETIC' in pg.extract_text() for pg in PdfReader(io.BytesIO(z.read(n))).pages)
                    result['checks'].append('real batch watermark and ZIP ordering');assert not errors,errors
                    result['status']='PASS'
            except Exception as e:result['error']=str(e)[:1500]
            finally:save()
    assert all(r['status']=='PASS' for r in results),results
