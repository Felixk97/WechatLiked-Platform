"""Real JSZip and ExcelJS workbook round-trip in Chromium and WebKit.
Use only a synthetic workbook and an intercepted origin with production CSP.
"""
import base64, io, json, pathlib, tomllib, zipfile
import openpyxl
from playwright.sync_api import sync_playwright
root=pathlib.Path.cwd()
origin='https://workbook-v77.invalid'
policy=next(r['values']['Content-Security-Policy'] for r in tomllib.loads((root/'netlify.toml').read_text())['headers'] if r.get('for')=='/sample-tally/*')
assets={
 '/exceljs.js':root/'public/studio/vendor/exceljs.js',
 '/zip.js':root/'public/studio/vendor/zip.js',
 '/report-workbook.mjs':root/'public/studio/report-workbook.mjs',
}
def serve(route):
    url=route.request.url
    if url==origin+'/':
        route.fulfill(status=200,headers={'Content-Type':'text/html','Content-Security-Policy':policy},body='<html><head><script src="/exceljs.js"></script><script src="/zip.js"></script></head><body>V77 synthetic workbook verification</body></html>')
    elif url.startswith(origin+'/') and url[len(origin):] in assets:
        route.fulfill(status=200,content_type='application/javascript',body=assets[url[len(origin):]].read_bytes())
    else:route.abort()
book=openpyxl.Workbook()
s=book.active;s.title='Primary';s['A1']='0001';s['A1'].font=openpyxl.styles.Font(bold=True);s['B1']=2;s['C1']='=B1*2';s.freeze_panes='A2';s.column_dimensions['A'].width=30
other=book.create_sheet('Keep');other['A1']='unchanged';other['A1'].fill=openpyxl.styles.PatternFill('solid',fgColor='00CCFF')
bio=io.BytesIO();book.save(bio);original=bio.getvalue()
payload=base64.b64encode(original).decode()
results=[];report=root/'build-reports/v77-real-workbook.json';report.parent.mkdir(exist_ok=True)
with sync_playwright() as p:
    for engine in (p.chromium,p.webkit):
        b=None
        try:
            b=engine.launch(headless=True)
            ctx=b.new_context(service_workers='block');ctx.route('**/*',serve)
            page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto(origin+'/')
            data=page.evaluate("""async input=>{
                const mod=await import('/report-workbook.mjs');
                const bytes=Uint8Array.from(atob(input),c=>c.charCodeAt(0));
                const zip=await JSZip.loadAsync(bytes);
                mod.validateEditableParts(Object.values(zip.files).filter(x=>!x.dir).map(x=>x.name));
                const book=new ExcelJS.Workbook();await book.xlsx.load(bytes);
                const sheet=book.getWorksheet('Primary');
                let rejected=false;try{mod.replacePlainCells(sheet,[{address:'B1',kind:'number',value:'5'},{address:'C1',kind:'text',value:'blocked'}]);}catch{rejected=true;}
                if(!rejected||sheet.getCell('B1').value!==2)throw Error('Atomic edit validation failed');
                const edits=[{address:'A1',kind:'text',value:'0009'},{address:'B1',kind:'number',value:'5'}];
                mod.replacePlainCells(sheet,edits);
                const out=await mod.patchWorkbookCells(zip,'Primary',edits);
                const copy=new ExcelJS.Workbook();await copy.xlsx.load(out);
                if(copy.getWorksheet('Primary').getCell('A1').value!=='0009')throw Error('ExcelJS readback failed');
                return Array.from(out);
            }""",payload)
            assert not errors,errors
            out=bytes(data)
            with zipfile.ZipFile(io.BytesIO(original)) as z1,zipfile.ZipFile(io.BytesIO(out)) as z2:
                for name in z1.namelist():
                    if name not in ('xl/workbook.xml','xl/worksheets/sheet1.xml'):
                        assert z1.read(name)==z2.read(name),name
            w=openpyxl.load_workbook(io.BytesIO(out));s=w['Primary']
            assert s['A1'].value=='0009' and s['A1'].font.bold and s['B1'].value==5 and s['C1'].value=='=B1*2'
            assert s.freeze_panes=='A2' and s.column_dimensions['A'].width==30 and w['Keep']['A1'].value=='unchanged'
            assert w.calculation.fullCalcOnLoad
            results.append({'engine':engine.name,'status':'PASS','realJSZip':True,'realExcelJS':True,'independentOpenpyxl':True,'untouchedPartsIdentical':True,'atomicValidation':True})
        except Exception as e:
            results.append({'engine':engine.name,'status':'FAIL','error':str(e)[:4000]})
        finally:
            if b:b.close()
            report.write_text(json.dumps(results,indent=2)+'\n')
            print(results[-1],flush=True)
assert len(results)==2 and all(x['status']=='PASS' for x in results),results
