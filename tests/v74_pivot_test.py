import io,json,pathlib,subprocess,unittest,zipfile
import openpyxl
class V74PivotTest(unittest.TestCase):
    def test_aggregate_structure(self):
        root=pathlib.Path(__file__).resolve().parents[1]
        script="import {nativePivotParts} from './public/studio/native-pivot.mjs';console.log(JSON.stringify(Object.fromEntries(['sum','average','count','min','max'].map(a=>[a,nativePivotParts([['Group','Value'],['A',2],['A',8],['B',20]],0,1,a)]))))"
        outputs=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=root,text=True))
        for op,expected in {'sum':[10,20,30],'average':[5,20,10],'count':[2,1,3],'min':[2,20,2],'max':[8,20,20]}.items():
            with self.subTest(op=op):
                b=io.BytesIO()
                with zipfile.ZipFile(b,'w') as z:
                    for path,body in outputs[op].items():z.writestr(path,body)
                b.seek(0);w=openpyxl.load_workbook(b)
                self.assertEqual([w['Pivot'].cell(r,2).value for r in (2,3,4)],expected)
                p=w['Pivot']._pivots[0];self.assertEqual(p.dataFields[0].subtotal,op);self.assertEqual(p.cache.recordCount,3)
