import datetime, pathlib, sys, tempfile, unittest, subprocess, json
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'audit'))
from tally_backup import encode,restore_empty_test
from tally_cms_backup import cms_encrypt,cms_verify
from tally_maintenance import run,retention_plan
from make_backup_launchagent import make

def sample():
    return {'users':[],'operations':[],'events':[['old',{'id':'old','owner':'master','state':{'archived':True,'archivedAt':1000,'people':[],'got':{},'events':[],'audit':[],'ops':{},'v':'v','generation':'g'}}]]}
class Maintenance(unittest.TestCase):
    def test_actual_encryption_and_restore(self):
        with tempfile.TemporaryDirectory() as d:
            root=pathlib.Path(d);cert=root/'cert.pem';key=root/'key.pem';out=root/'backup.cms'
            subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-subj','/CN=Synthetic Test','-days','1'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
            state=sample();cms_encrypt(out,cert,encode({'state':state}));self.assertEqual(cms_verify(out,cert,key),state);self.assertNotIn(b'archivedAt',out.read_bytes());self.assertEqual(out.stat().st_mode&0o777,0o600)
            with self.assertRaises(FileExistsError):cms_encrypt(out,cert,encode({'state':state}))
            s={'state':{'events':[],'users':[],'operations':[]},'version':'v'}
            def call(u,k,n,b):
                if 'commit' in n:s['state']=b['next_state'];return True
                return s
            self.assertEqual(restore_empty_test('dummy','dummy',cms_verify(out,cert,key),call=call)['events'][0][0],'old')
            data=bytearray(out.read_bytes());data[-5]^=1;out.write_bytes(data)
            with self.assertRaises(subprocess.CalledProcessError):cms_verify(out,cert,key)
    def test_retention_guard_and_backup_first(self):
        now=datetime.datetime(2026,1,1,tzinfo=datetime.timezone.utc);state=sample();calls=[]
        def call(u,k,n,b):
            calls.append(n)
            if 'commit' in n:return True
            return {'state':state,'version':'v'}
        with tempfile.TemporaryDirectory() as d:
            cfg={'testOnly':True,'mode':'relational','url':'dummy','secret':'dummy','retentionDays':30,'holdEventIds':[],'backupDir':d,'recipient':'age1dummy'}
            self.assertEqual(run(cfg,'retention-dry-run',call=call,now=now)['eligible'],1)
            with self.assertRaises(ValueError):run(cfg,'retention-apply',call=call,now=now)
            self.assertFalse(any('commit' in n for n in calls))
            cfg.update(retentionApproved=True,allowTestDeletion=True)
            def fail(*args):raise RuntimeError('encryption failed')
            with self.assertRaises(RuntimeError):run(cfg,'retention-apply',call=call,age=fail,now=now)
            self.assertFalse(any('commit' in n for n in calls))
            def fake(path,*args):path.write_bytes(b'test ciphertext');calls.append('backup')
            self.assertEqual(run(cfg,'retention-apply',call=call,age=fake,now=now)['deleted'],1);self.assertEqual(calls[-2:],['backup','lifecare_tally_commit_v51'])
            cfg['holdEventIds']=['old'];self.assertEqual(run(cfg,'retention-apply',call=call,now=now)['deleted'],0)
    def test_scheduler_no_secrets_or_deletion(self):
        p=make('/tmp/lc.json');self.assertEqual(p['StartCalendarInterval'],{'Hour':2,'Minute':0});self.assertEqual(p['ProgramArguments'][-1],'backup');self.assertFalse(p['RunAtLoad'])
if __name__=='__main__':unittest.main()
