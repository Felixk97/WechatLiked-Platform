import io,json,pathlib,subprocess,unittest,zipfile
import openpyxl
class V75PivotTest(unittest.TestCase):
    def test_all_layout_aggregates(self):
        root=pathlib.Path(__file__).resolve().parents[1]
        script="""import {nativeMatrixParts,nativeMultiMeasureParts,nativeMultiMatrixParts} from './public/studio/native-pivot.mjs';const rows=[['Group','Month','Value','Other'],['A','Jan',2,4],['A','Jan',8,16],['B','Feb',20,40]];const out={};for(const a of ['sum','average','count','min','max'])out[a]=[nativeMatrixParts(rows,0,1,2,a),nativeMultiMeasureParts(rows,0,[2,3],a),nativeMultiMatrixParts(rows,0,1,[2,3],a)];console.log(JSON.stringify(out));"""
        outputs=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=root,text=True))
        for op,(v,v2) in {'sum':(30,60),'average':(10,20),'count':(3,3),'min':(2,4),'max':(20,40)}.items():
            for i,parts in enumerate(outputs[op]):
                with self.subTest(op=op,layout=i):
                    b=io.BytesIO()
                    with zipfile.ZipFile(b,'w') as z:
                        for path,body in parts.items():z.writestr(path,body)
                    b.seek(0);w=openpyxl.load_workbook(b);s=w['Pivot'];p=s._pivots[0]
                    self.assertEqual([d.subtotal for d in p.dataFields],[op]*(1 if i==0 else 2));self.assertEqual(p.cache.recordCount,3)
                    self.assertEqual(s.cell(s.max_row,s.max_column).value,v if i==0 else v2)
                    if i!=0:self.assertEqual(s.cell(s.max_row,s.max_column-1).value,v)
                    if op=='average' and i==0:self.assertEqual(s.cell(3,2).value,5);self.assertEqual(s.cell(3,4).value,5)
