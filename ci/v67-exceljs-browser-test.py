"""Verify rebuilt workbook engine in Chromium and WebKit, no external network."""
import base64, hashlib, io, json, pathlib, tomllib
import openpyxl
from playwright.sync_api import sync_playwright
root=pathlib.Path.cwd()
asset=root/'public/studio/vendor/exceljs.js'
manifest=json.loads((root/'build-reports/exceljs-bundle.json').read_text())
assert hashlib.sha256(asset.read_bytes()).hexdigest()==manifest['sha256']
assert asset.read_bytes()==(root/'public/sample-tally/vendor/exceljs.js').read_bytes()
assert manifest['uuid'] and all(x['version']=='11.1.1' for x in manifest['uuid'])
fixture=openpyxl.Workbook();sheet=fixture.active;sheet.title='External';sheet.append(['Name','Barcode','Value']);sheet.append(['Synthetic','0002',42]);bio=io.BytesIO();fixture.save(bio)
sample=base64.b64encode(bio.getvalue()).decode()
results=[]
report=root/'build-reports/exceljs-browser-tests.json'
def save():report.write_text(json.dumps(results,indent=2)+'\n')
policy=next(r['values']['Content-Security-Policy'] for r in tomllib.loads((root/'netlify.toml').read_text())['headers'] if r.get('for')=='/sample-tally/*')
origin='https://exceljs-fixture.invalid'
def serve(route):
    url=route.request.url
    if url==origin+'/':
        route.fulfill(status=200,headers={'Content-Type':'text/html','Content-Security-Policy':policy},body='<!doctype html><html><head><script src="/sample-tally/vendor/exceljs.js"></script></head><body>Synthetic ExcelJS test</body></html>')
    elif url==origin+'/sample-tally/vendor/exceljs.js':
        route.fulfill(status=200,content_type='application/javascript',body=asset.read_bytes())
    else:route.abort()

with sync_playwright() as p:
    for engine in (p.chromium,p.webkit):
        b=engine.launch(headless=True)
        ctx=b.new_context(service_workers='block')
        ctx.route('**/*',serve)
        page=ctx.new_page();errors=[]
        page.on('pageerror',lambda e:errors.append((getattr(e,'stack',None) or str(e))[:3000]))
        page.on('console',lambda m:errors.append(m.text[:1000]) if m.type=='error' else None)
        page.goto(origin+'/');page.wait_for_load_state('load')
        status=page.evaluate("()=>({globalType:typeof window.ExcelJS,workbookType:typeof window.ExcelJS?.Workbook,secureContext:isSecureContext})")
        print(engine.name+': '+json.dumps(status),flush=True)
        if errors or status['workbookType']!='function':
            results.append({'engine':engine.name,'status':'FAIL','phase':'script initialization','diagnostics':status,'errors':errors});save();ctx.close();b.close();continue
        try:
            data=page.evaluate("""async input=>{
            // First exercise exactly the plain-string Sample Tally export path.
            const tally=new ExcelJS.Workbook();tally.addWorksheet("Sample tally").addRows([["Name","Barcode"],["Synthetic","0001"]]);
            const tallyBytes=new Uint8Array(await tally.xlsx.writeBuffer());if(tallyBytes[0]!==80||tallyBytes[1]!==75)throw Error("Sample Tally XLSX is not a ZIP");
            const incoming=new ExcelJS.Workbook();
            await incoming.xlsx.load(Uint8Array.from(atob(input),c=>c.charCodeAt(0)));
            if(incoming.getWorksheet('External').getCell('B2').value!=='0002')throw Error('Independent XLSX input failed');
            const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Tally');
            sheet.addRow(['Name','Barcode','Value']);sheet.addRow(['Synthetic','0001',10]);sheet.addRow(['Synthetic 2','0002',20]);
            sheet.getCell('C4').value={formula:'SUM(C2:C3)',result:30};
            sheet.getCell('A1').font={bold:true};sheet.getCell('B2').numFmt='@';
            sheet.autoFilter='A1:C3';sheet.views=[{state:'frozen',ySplit:1}];
            sheet.getCell('A2').note='Synthetic test comment';
            await sheet.protect('Synthetic protection password',{spinCount:1000});
            const bytes=new Uint8Array(await book.xlsx.writeBuffer());
            const copy=new ExcelJS.Workbook();await copy.xlsx.load(bytes);
            const s=copy.getWorksheet('Tally');
            if(s.getCell('B2').value!=='0001'||s.getCell('C4').value.result!==30||!s.getCell('A1').font.bold||!s.getCell('A2').note)throw Error('Workbook round trip failed');
            let malformed=false;try{await new ExcelJS.Workbook().xlsx.load(Uint8Array.of(1,2,3));}catch{malformed=true;}
            if(!malformed)throw Error('Malformed workbook was accepted');
            return Array.from(bytes);
        }""",sample)
        except Exception as e:
            results.append({'engine':engine.name,'status':'FAIL','phase':'workbook processing','error':str(e)[:3000],'errors':errors});save();print(engine.name+': workbook FAIL: '+str(e)[:3000],flush=True);ctx.close();b.close();continue
        w=openpyxl.load_workbook(io.BytesIO(bytes(data)));s=w['Tally']
        assert s['B2'].value=='0001' and s['C4'].value=='=SUM(C2:C3)' and s['A1'].font.bold
        assert s['A2'].comment.text=='Synthetic test comment' and s.freeze_panes=='A2' and s.auto_filter.ref=='A1:C3'
        # Independently verify OOXML sheet protection, not just a self-roundtrip.
        protection=s.protection
        assert protection.sheet and protection.algorithmName=='SHA-512' and protection.spinCount==1000
        salt=base64.b64decode(protection.saltValue,validate=True);assert len(salt)==16
        digest=hashlib.sha512(salt+'Synthetic protection password'.encode('utf-16le')).digest()
        for i in range(protection.spinCount):digest=hashlib.sha512(digest+i.to_bytes(4,'little')).digest()
        assert base64.b64encode(digest).decode()==protection.hashValue,'Independent sheet protection hash mismatch'
        assert not errors,errors
        results.append({'engine':engine.name,'status':'PASS','worksheetProtectionHashVerified':True,'independentInput':True,'independentOutput':True,'externalNetworkBlocked':True,'productionCSP':True,'formula':True,'comment':True,'leadingZeros':True,'malformedRejected':True})
        ctx.close();b.close()
        print(engine.name+': rebuilt ExcelJS round trip PASS',flush=True)
save()
assert len(results)==2 and all(x['status']=='PASS' for x in results),json.dumps(results)[:7000]
