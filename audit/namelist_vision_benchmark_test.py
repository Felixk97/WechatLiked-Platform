import unittest
import tempfile
import json
from pathlib import Path
from namelist_vision_benchmark import validate, parse_response, score, paddle_json

class BenchmarkTests(unittest.TestCase):
    def test_exact(self):
        ref=[{'name':'Test Person','barcode':'000123'}]
        self.assertEqual(score(ref,ref)['exact_pairs'],1)
        self.assertEqual(score([{'name':'test  person','barcode':'123'}],ref)['exact_pairs'],0)
    def test_duplicates_and_missing(self):
        ref=[{'name':'Person A','barcode':'001'},{'name':'Person B','barcode':'002'}]
        result=score([{'name':'Person A','barcode':'001'},{'name':'Person C','barcode':'001'}],ref)
        self.assertEqual((result['exact_pairs'],result['missing_names'],result['extra_names'],result['duplicate_barcode_values']),(1,1,1,1))
    def test_reject_numbers_and_extra_details(self):
        for row in [{'name':'A','barcode':12},{'name':'A','barcode':'12','age':'22'}]:
            with self.assertRaises(ValueError): validate([row])
        with self.assertRaises(ValueError): parse_response('not JSON')
    def test_blank_and_duplicate_rows(self):
        row={'name':'Test A','barcode':''}
        result=score([row,row],[row])
        self.assertEqual((result['exact_pairs'],result['extra_names'],result['blank_barcodes']),(1,1,2))

    def test_unsafe_assignments(self):
        ref=[{'name':'Cancelled','barcode':''},{'name':'Corrected','barcode':'0009'},{'name':'Missing','barcode':'0008'},{'name':'Unclear','barcode':''}]
        candidate=[{'name':'Cancelled','barcode':'0001'},{'name':'Corrected','barcode':'0002'},{'name':'Missing','barcode':''},{'name':'Unclear','barcode':''},{'name':'Invented','barcode':'0012'}]
        result=score(candidate,ref)
        self.assertEqual([result[k] for k in ['unsafe_filled_unresolved_barcode','wrong_nonblank_barcode','missed_known_barcode','correct_unresolved_barcode','extra_name_with_barcode']],[1,1,1,1,1])
        self.assertNotIn('Cancelled',json.dumps(result))
    def test_ambiguous_reference_names_not_attributed(self):
        ref=[{'name':'Same','barcode':''},{'name':'same','barcode':'01'}]
        result=score([{'name':'SAME','barcode':'09'}],ref)
        self.assertEqual(result['reference_rows_with_ambiguous_name'],2)
        self.assertEqual(result['unsafe_filled_unresolved_barcode'],0)
        self.assertEqual(result['wrong_nonblank_barcode'],0)

    def test_paddle_json_production_mapping(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'synthetic.json'
            path.write_text(json.dumps({'parsing_res_list':[{'block_label':'table','block_content':'<table><tr><th>Name</th><th>Barcode</th></tr><tr><td>Sample A</td><td>000123</td></tr><tr><td>Sample B</td><td><del>000124</del>000125</td></tr></table>'}]}))
            rows,details=paddle_json(path)
            self.assertEqual(rows,[{'name':'Sample A','barcode':'000123'},{'name':'Sample B','barcode':''}])
            self.assertFalse(details['inference_performed'])
            self.assertEqual(score(rows,rows)['exact_pairs'],2)

if __name__=='__main__':unittest.main()
