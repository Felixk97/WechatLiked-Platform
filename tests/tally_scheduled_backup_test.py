import pathlib, sys, tempfile, unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'audit'))
from tally_scheduled_backup import scheduled_backup
from tally_backup import decode
class ScheduledBackup(unittest.TestCase):
    def test_opt_in_and_correct_mode(self):
        with tempfile.TemporaryDirectory() as d:
            e={'TALLY_BACKUP_DIR':d,'TALLY_BACKUP_TEST_ONLY':'true','TALLY_STORAGE_MODE':'relational','TALLY_SUPABASE_URL':'https://example.supabase.co','TALLY_SUPABASE_SECRET':'sb_secret_dummy','TALLY_BACKUP_RECIPIENT':'age1dummy'}
            calls=[]
            def call(u,k,r,b):calls.append(r);return {'state':{'users':[],'events':[],'operations':[]}}
            def encrypt(p,r,data):self.assertEqual(decode(data),{'users':[],'events':[],'operations':[]});calls.append(r)
            self.assertEqual(scheduled_backup(e,call,encrypt).suffix,'.age');self.assertEqual(calls,['lifecare_tally_read_v51','age1dummy']);e['TALLY_BACKUP_TEST_ONLY']='false'
            with self.assertRaises(ValueError):scheduled_backup(e,call,encrypt)
            self.assertEqual(len(calls),2)
if __name__=='__main__':unittest.main()
