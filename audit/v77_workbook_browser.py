"""Use synthetic workbook parts, real browser XML parser and independent openpyxl.
No app navigation, participant data, network or physical devices. The JSZip interface
is doubled with an in-memory ZIP-part map; Python performs actual archive packing.
"""
import io,json,pathlib,zipfile,sys,os
import openpyxl
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
book=openpyxl.Workbook();sheet=book.active;sheet.title='Primary';sheet['A1']='0001';sheet['A1'].font=openpyxl.styles.Font(bold=True);sheet['B1']=2;sheet['C1']='=B1*2';sheet.freeze_panes='A2';sheet.column_dimensions['A'].width=30
other=book.create_sheet('Keep');other['A1']='unchanged';other['A1'].fill=openpyxl.styles.PatternFill('solid',fgColor='00CCFF')
buf=io.BytesIO();book.save(buf)
with zipfile.ZipFile(buf) as z:parts={n:z.read(n).decode('utf8') for n in z.namelist()}
source=(root/'public/studio/report-workbook.mjs').read_text().replace('export ','')
with sync_playwright() as p:
 kw={'headless':True}
 if pathlib.Path('/usr/bin/chromium').exists():kw.update(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 b=p.chromium.launch(**kw);page=b.new_page();page.set_content('<!doctype html><title>Synthetic workbook XML check</title>');out=page.evaluate('async parts=>{'+source+'''\nconst z={file:(p,v)=>{if(v===undefined)return Object.hasOwn(parts,p)?{async:async()=>parts[p]}:null;parts[p]=v;},generateAsync:async()=>parts};
 return await patchWorkbookCells(z,'Primary',[{address:'A1',kind:'text',value:'0009'},{address:'B1',kind:'number',value:'5'}]);}''',parts);b.close()
for name,old in parts.items():
 if name not in ['xl/workbook.xml','xl/worksheets/sheet1.xml']:assert out[name]==old,name
outbuf=io.BytesIO()
with zipfile.ZipFile(outbuf,'w',zipfile.ZIP_DEFLATED) as z:
 for name,text in out.items():z.writestr(name,text)
w=openpyxl.load_workbook(outbuf);s=w['Primary'];assert s['A1'].value=='0009' and s['A1'].font.bold and s['B1'].value==5 and s['C1'].value=='=B1*2';assert s.freeze_panes=='A2' and s.column_dimensions['A'].width==30 and w['Keep']['A1'].value=='unchanged';assert w.calculation.fullCalcOnLoad
print('PASS: synthetic XML edit with independent openpyxl readback; untouched parts identical')
