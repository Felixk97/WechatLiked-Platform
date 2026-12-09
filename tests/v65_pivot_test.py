import io,json,pathlib,subprocess,unittest,zipfile
import openpyxl
class MultiMatrixTest(unittest.TestCase):
    def test_native_multi_matrix(self):
        root=pathlib.Path(__file__).resolve().parents[1]
        js="import {nativeMultiMatrixParts} from './public/studio/native-pivot.mjs';console.log(JSON.stringify(nativeMultiMatrixParts([['Company','Location','Sales','Cost'],['A','KL',10,4],['a','kl',20,6],['B','PJ',5,2],['A','PJ',3,1]],0,1,[2,3])))"
        parts=json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=root,text=True)); b=io.BytesIO()
        with zipfile.ZipFile(b,'w') as z:
            for name,data in parts.items():z.writestr(name,data)
        b.seek(0);w=openpyxl.load_workbook(b);p=w['Pivot']._pivots[0]
        self.assertEqual([f.x for f in p.rowFields],[0]);self.assertEqual([f.x for f in p.colFields],[1,-2]);self.assertEqual([f.fld for f in p.dataFields],[2,3]);self.assertEqual(p.cache.records.count,4)
        self.assertEqual(w['Pivot']['F5'].value,38);self.assertEqual(w['Pivot']['G5'].value,13);self.assertEqual(w['Pivot']['B3'].value,30);self.assertEqual(w['Pivot']['D3'].value,3)
