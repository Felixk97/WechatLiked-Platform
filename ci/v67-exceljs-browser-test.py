"""Verify rebuilt workbook engine in Chromium and WebKit, no external network."""
import base64, hashlib, io, json, pathlib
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
with sync_playwright() as p:
    for engine in (p.chromium,p.webkit):
        b=engine.launch(headless=True)
        ctx=b.new_context(offline=True)
        page=ctx.new_page()
        page.add_script_tag(content=asset.read_text())
        data=page.evaluate("""async input=>{
            const incoming=new ExcelJS.Workbook();
            await incoming.xlsx.load(Uint8Array.from(atob(input),c=>c.charCodeAt(0)));
            if(incoming.getWorksheet('External').getCell('B2').value!=='0002')throw Error('Independent XLSX input failed');
            const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Tally');
            sheet.addRow(['Name','Barcode','Value']);sheet.addRow(['Synthetic','0001',10]);sheet.addRow(['Synthetic 2','0002',20]);
            sheet.getCell('C4').value={formula:'SUM(C2:C3)',result:30};
            sheet.getCell('A1').font={bold:true};sheet.getCell('B2').numFmt='@';
            sheet.autoFilter='A1:C3';sheet.views=[{state:'frozen',ySplit:1}];
            sheet.getCell('A2').note='Synthetic test comment';
            const bytes=new Uint8Array(await book.xlsx.writeBuffer());
            const copy=new ExcelJS.Workbook();await copy.xlsx.load(bytes);
            const s=copy.getWorksheet('Tally');
            if(s.getCell('B2').value!=='0001'||s.getCell('C4').value.result!==30||!s.getCell('A1').font.bold||!s.getCell('A2').note)throw Error('Workbook round trip failed');
            let malformed=false;try{await new ExcelJS.Workbook().xlsx.load(Uint8Array.of(1,2,3));}catch{malformed=true;}
            if(!malformed)throw Error('Malformed workbook was accepted');
            return Array.from(bytes);
        }""",sample)
        w=openpyxl.load_workbook(io.BytesIO(bytes(data)));s=w['Tally']
        assert s['B2'].value=='0001' and s['C4'].value=='=SUM(C2:C3)' and s['A1'].font.bold
        assert s['A2'].comment.text=='Synthetic test comment' and s.freeze_panes=='A2' and s.auto_filter.ref=='A1:C3'
        results.append({'engine':engine.name,'status':'PASS','independentInput':True,'independentOutput':True,'offline':True,'formula':True,'comment':True,'leadingZeros':True,'malformedRejected':True})
        ctx.close();b.close()
        print(engine.name+': rebuilt ExcelJS round trip PASS',flush=True)
(root/'build-reports/exceljs-browser-tests.json').write_text(json.dumps(results,indent=2)+'\n')
