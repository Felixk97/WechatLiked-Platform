import unittest, tempfile, pathlib, sys, copy
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'audit'))
from tally_import import convert, prepare, HEAD
from tally_backup import decode, restore_empty_test
from openpyxl import Workbook

def row(**kw):return dict(dict(zip(HEAD,['Dummy','0001','','received','2025-01-01T00:00:00Z','Device','Event',''])),**kw)
class ImportTest(unittest.TestCase):
    def test_receipts_and_archive(self):
        e,c=convert([row(original_barcode='00/2'),row(name='B',barcode='0003',status='not attended',received_at='',device=''),row(name='C',barcode='',status='missing',received_at='',device='')]);s=e[1]['state'];self.assertEqual(s['got']['b:0001']['t'],1735689600000);self.assertEqual(s['people'][0]['was'],'00/2');self.assertTrue(s['people'][1]['absent']);self.assertEqual(e[1]['owner'],'master');self.assertTrue(s['archived']);self.assertEqual(c['received'],1)
    def test_reject_bad_records(self):
        for rows in ([row(barcode=1)],[row(received_at='2025-01-01')],[row(status='pending')],[row(status='missing')],[row(),row(barcode='0002',original_barcode='0001')],[row(),row(barcode='0002',list='Another')]):
            with self.subTest(rows=rows),self.assertRaises(ValueError):convert(rows)
    def test_xlsx_roundtrip_and_separate_event_identity(self):
        with tempfile.TemporaryDirectory() as d:
            paths=[]
            for i in range(2):
                p=pathlib.Path(d)/f'{i}.xlsx';w=Workbook();s=w.active;s.append(HEAD);s.append(list(row().values()));w.save(p);paths.append(p)
            raw,snap,counts=prepare(paths);self.assertEqual(decode(raw),snap);self.assertEqual(counts['received'],2);self.assertNotEqual(snap['events'][0][0],snap['events'][1][0])
            with self.assertRaises(ValueError):prepare([paths[0],paths[0]])
    def test_xlsx_formula_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)/'bad.xlsx';w=Workbook();s=w.active;s.append(HEAD);s.append(list(row(name='=1+1').values()));w.save(p)
            with self.assertRaises(ValueError):prepare([p])
    def test_restore_revokes_resets_and_checks_readback(self):
        e,_=convert([row()]);e[1]['owner']='old';e[1]['state']['ops']={'old':{'ok':True}};before={'users':[['hash',{'revoked':False}]],'events':[e],'operations':[['old',{'ok':True}]]};empty={'users':[],'events':[],'operations':[]};db={'version':'v','state':empty};calls=[]
        def rpc(u,k,n,b):
            calls.append(n)
            if 'commit' in n:
                self.assertEqual(b['expected'],'v');db['state']=copy.deepcopy(b['next_state']);return True
            return copy.deepcopy(db)
        result=restore_empty_test('x','x',before,rpc);self.assertTrue(result['users'][0][1]['revoked']);self.assertEqual(result['operations'],[]);self.assertEqual(result['events'][0][1]['owner'],'master');self.assertEqual(result['events'][0][1]['state']['ops'],{});self.assertNotEqual(result['events'][0][1]['state']['generation'],e[1]['state']['generation']);self.assertFalse(before['users'][0][1]['revoked']);self.assertEqual(result['events'][0][1]['state']['got'],e[1]['state']['got']);self.assertEqual(len(calls),3)
        with self.assertRaises(ValueError):restore_empty_test('x','x',before,rpc)
        self.assertEqual(len(calls),4)
    def test_restore_cas_conflict_refuses(self):
        e,_=convert([row()]);snap={'users':[],'events':[e],'operations':[]};calls=[]
        def rpc(u,k,n,b):
            calls.append(n);return False if 'commit' in n else {'version':'v','state':{'users':[],'events':[],'operations':[]}}
        with self.assertRaisesRegex(ValueError,'Target changed'):restore_empty_test('x','x',snap,rpc)
        self.assertEqual(len(calls),2)
    def test_restore_orphan_receipt_refused_before_network(self):
        e,_=convert([row()]);e[1]['state']['got']['b:ghost']={'t':123,'d':'x'};snap={'users':[],'events':[e],'operations':[]}
        def rpc(*args):self.fail('Network called before validating restore')
        with self.assertRaisesRegex(ValueError,'orphan'):restore_empty_test('x','x',snap,rpc)
