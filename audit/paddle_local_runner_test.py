import json
from pathlib import Path
import tempfile
import unittest
from paddle_local_runner import run_local
from namelist_vision_benchmark import paddle_json
class Tests(unittest.TestCase):
    def test_adapter_fixture(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); image=root/'sample.png';image.write_bytes(b'fixture'); model=root/'model';model.mkdir()
            class Result:
                def save_to_json(self,save_path):
                    Path(save_path).write_text(json.dumps({'res':{'input_path':'private','parsing_res_list':[{'block_label':'table','block_content':'<table><tr><th>Name</th><th>Barcode</th></tr><tr><td>Sample A</td><td>000123</td></tr></table>','other':'private'}]}}))
            class Pipeline:
                def __init__(self,**kw):
                    assert kw['device']=='cpu' and kw['vl_rec_model_dir']==str(model.resolve())
                def predict(self,path):
                    assert path==str(image.resolve());return [Result()]
            with self.assertRaises(ValueError):run_local(image,model,model,pipeline_factory=Pipeline)
            result=run_local(image,model,model,pipeline_factory=Pipeline,offline_confirmed=True)
            self.assertNotIn('private',json.dumps(result))
            output=root/'output.json';output.write_text(json.dumps(result));rows,_=paddle_json(output)
            self.assertEqual(rows,[{'name':'Sample A','barcode':'000123'}])
    def test_remote_and_invalid_input_rejected(self):
        with self.assertRaises((ValueError,OSError)):run_local('https://example.com/photo.png','x','y',offline_confirmed=True)
if __name__=='__main__':unittest.main()
