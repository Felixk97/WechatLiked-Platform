import io,json,pathlib,subprocess,unittest,zipfile
import openpyxl
class MultiMeasurePivotTest(unittest.TestCase):
    def test_native_values_axis(self):
        root=pathlib.Path(__file__).resolve().parents[1]
        js="import {nativeMultiMeasureParts} from './public/studio/native-pivot.mjs';console.log(JSON.stringify(nativeMultiMeasureParts([['Company','Sales','Cost'],['A',12,5],['B',5,2],['a',8,4]],0,[1,2])))"
        parts=json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=root,text=True))
        b=io.BytesIO()
        with zipfile.ZipFile(b,'w') as z:
            for name,data in parts.items():z.writestr(name,data)
        b.seek(0);w=openpyxl.load_workbook(b);p=w['Pivot']._pivots[0]
        self.assertEqual(p.colFields[0].x,-2);self.assertEqual([f.fld for f in p.dataFields],[1,2]);self.assertEqual(p.cache.records.count,3)
        self.assertEqual(w['Pivot']['B4'].value,25);self.assertEqual(w['Pivot']['C4'].value,11);self.assertEqual(w['Pivot']['B2'].value,20)
