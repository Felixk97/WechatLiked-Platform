import io,json,pathlib,subprocess,unittest,zipfile
import openpyxl
class V76MixedMeasures(unittest.TestCase):
    def test_mixed_measure_cache_and_grand_totals(self):
        root=pathlib.Path(__file__).resolve().parents[1]
        script="""import {nativeMultiMeasureParts,nativeMultiMatrixParts} from './public/studio/native-pivot.mjs';const r=[['Group','Month','Sales','Units','Amount'],['A','Jan',20,2,4],['A','Jan',40,8,6],['B','Feb',60,20,8]];console.log(JSON.stringify([nativeMultiMeasureParts(r,0,[2,3,4],['sum','average','count']),nativeMultiMatrixParts(r,0,1,[2,3,4],['sum','average','count'])]));"""
        outputs=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=root,text=True))
        for parts in outputs:
            b=io.BytesIO()
            with zipfile.ZipFile(b,'w') as z:
                for name,body in parts.items():z.writestr(name,body)
            b.seek(0);w=openpyxl.load_workbook(b);s=w['Pivot'];p=s._pivots[0]
            self.assertEqual([d.subtotal for d in p.dataFields],['sum','average','count']);self.assertEqual([d.name for d in p.dataFields],['Sum of Sales','Average of Units','Count of Amount']);self.assertEqual(p.cache.recordCount,3)
            self.assertEqual([s.cell(s.max_row,c).value for c in range(s.max_column-2,s.max_column+1)],[120,10,3])
