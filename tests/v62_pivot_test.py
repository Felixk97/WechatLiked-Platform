import io,json,pathlib,subprocess,unittest,zipfile
import openpyxl
class NativePivotTest(unittest.TestCase):
    def test_native_structure(self):
        root=pathlib.Path(__file__).resolve().parents[1]
        parts=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import {nativePivotParts} from './public/studio/native-pivot.mjs';console.log(JSON.stringify(nativePivotParts([['Company','Amount'],['A',12],['B',5],['A',8]],0,1)))"],cwd=root,text=True))
        b=io.BytesIO()
        with zipfile.ZipFile(b,'w') as z:
            for name,data in parts.items():z.writestr(name,data)
        b.seek(0);w=openpyxl.load_workbook(b)
        self.assertEqual(list(w['Pivot'].values),[('Company','Sum of Amount'),('A',20),('B',5),('Grand Total',25)])
        p=w['Pivot']._pivots[0]
        self.assertEqual(p.name,'LifeCarePivot');self.assertEqual(p.cache.recordCount,3);self.assertEqual(p.cache.records.count,3);self.assertEqual(p.dataFields[0].subtotal,'sum');self.assertEqual(p.cache.cacheSource.worksheetSource.ref,'A1:B4')
