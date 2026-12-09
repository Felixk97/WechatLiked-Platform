import io,json,pathlib,subprocess,unittest,zipfile
import openpyxl
class MatrixPivotTest(unittest.TestCase):
    def test_two_axes(self):
        root=pathlib.Path(__file__).resolve().parents[1]
        js="import {nativeMatrixParts} from './public/studio/native-pivot.mjs';console.log(JSON.stringify(nativeMatrixParts([['Company','Site','Sales'],['A','KL',12],['B','PJ',5],['A','KL',8],['A','PJ',3]],0,1,2)))"
        parts=json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=root,text=True))
        b=io.BytesIO()
        with zipfile.ZipFile(b,'w') as z:
            for name,data in parts.items():z.writestr(name,data)
        b.seek(0);w=openpyxl.load_workbook(b);p=w['Pivot']._pivots[0]
        self.assertEqual((p.rowFields[0].x,p.colFields[0].x,p.dataFields[0].fld),(0,1,2));self.assertEqual(p.cache.records.count,4)
        self.assertEqual(p.cache.cacheSource.worksheetSource.ref,'A1:C5');self.assertEqual(w['Pivot']['D5'].value,28)
        self.assertEqual(w['Pivot']['B3'].value,20);self.assertEqual(w['Pivot']['C3'].value,3)
