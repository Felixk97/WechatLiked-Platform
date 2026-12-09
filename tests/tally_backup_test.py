import unittest,json,sys,pathlib
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'audit'))
from tally_backup import encode,decode,validate
class TallyBackupTest(unittest.TestCase):
    def test_roundtrip_and_tamper(self):
        s={'users':[],'events':[['e',{'id':'e','state':{'people':[{'name':'Dummy','barcode':'0001'}],'got':{}}}]],'operations':[]}
        self.assertEqual(decode(encode({'state':s})),s)
        b=json.loads(encode({'state':s}));b['state']['events'][0][1]['state']['people'][0]['barcode']='001'
        with self.assertRaisesRegex(ValueError,'checksum'):decode(json.dumps(b).encode())
    def test_duplicate_records_rejected(self):
        with self.assertRaises(ValueError):validate({'users':[['x',{}],['x',{}]],'events':[],'operations':[]})
