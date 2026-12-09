import unittest,sys,pathlib
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'audit'))
from tally_backup import validate_restore,restore_empty_test
class RestoreValidationTest(unittest.TestCase):
    def fixture(self):
        return {'users':[],'events':[['e',{'id':'e','state':{'people':[{'id':'p','name':'Dummy','barcode':'001','absent':False}],'got':{},'events':[],'audit':[],'archived':False}}]],'operations':[]}
    def test_invalid_attendance_before_write(self):
        s=self.fixture();s['events'][0][1]['state']['people'][0]['absent']='false'
        with self.assertRaisesRegex(ValueError,'attendance'):restore_empty_test('x','x',s,lambda *a:self.fail('Unexpected network write'))
    def test_invalid_archive_and_history(self):
        s=self.fixture();s['events'][0][1]['state']['archived']='true'
        with self.assertRaises(ValueError):validate_restore(s)
        s=self.fixture();s['events'][0][1]['state']['audit']=[None]
        with self.assertRaises(ValueError):validate_restore(s)
    def test_reject_nonfinite(self):
        s=self.fixture();s['events'][0][1]['state']['audit']=[{'t':float('nan')}]
        with self.assertRaises(ValueError):validate_restore(s)
