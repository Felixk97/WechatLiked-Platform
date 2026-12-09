import sys,tempfile,unittest,zipfile,subprocess,json
from pathlib import Path
from openpyxl import load_workbook
import fitz
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'offline'))
from pivot import create_pivot
class TestV37(unittest.TestCase):
 def test_native_pivot_output(self):
  with tempfile.TemporaryDirectory() as t:
   p=Path(t);src=p/'source.csv';src.write_text('Company,Month,Sales\n=TEST,Jan,10\n=TEST,Feb,20\nB,Jan,30\nB,Jan,50\n');
   for op,expected in [('sum',110),('count',4),('average',27.5)]:
    out=p/(op+'.xlsx');create_pivot(src,out,'Company','Month','Sales',op)
    with zipfile.ZipFile(out) as z:
     self.assertIn('xl/pivotTables/pivotTable1.xml',z.namelist());self.assertIn('xl/pivotCache/pivotCacheRecords1.xml',z.namelist());self.assertTrue(all('externalLink' not in x for x in z.namelist()))
    w=load_workbook(out);q=w['Pivot']._pivots[0];self.assertEqual(q.cache.recordCount,4);self.assertEqual(q.cache.records.count,4);self.assertEqual(q.dataFields[0].subtotal,op);self.assertEqual(w['Pivot']['D5'].value,expected);self.assertEqual(w['Source']['A2'].data_type,'s');self.assertEqual(w['Source']['A2'].value,'=TEST');w.close()
 def test_real_pdf_literal_core(self):
  with tempfile.TemporaryDirectory() as t:
   p=Path(t);source=p/'source.pdf';out=p/'output.pdf'
   with fitz.open() as d:
    page=d.new_page();page.insert_text((72,100),'Alpha',fontsize=12);ref=page.get_contents()[0];d.update_stream(ref,d.xref_stream(ref).replace(b'[<416c706861>]TJ',b'(Alpha) Tj'));d.save(source)
   with fitz.open(source) as d:
    self.assertEqual(d[0].get_text().strip(),'Alpha');ref=d[0].get_contents()[0];stream=d.xref_stream(ref)
    code="import {replaceLiteralText} from './public/studio/advanced-core.mjs'; import fs from 'node:fs'; const b=fs.readFileSync(0);process.stdout.write(Buffer.from(replaceLiteralText(b,'Alpha','Bravo')));"
    edited=subprocess.run(['node','--input-type=module','-e',code],cwd=ROOT,input=stream,capture_output=True,check=True).stdout
    d.update_stream(ref,edited);d.save(out)
   with fitz.open(out) as d:self.assertEqual(d[0].get_text().strip(),'Bravo')
if __name__=='__main__':unittest.main()
