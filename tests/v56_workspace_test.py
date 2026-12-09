import pathlib,sys,tempfile,unittest,uuid,subprocess,copy,json,os,time
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'audit'))
from workspace_backup import encode,decode,backup,decrypt,restore,READ,RESTORE
from make_backup_launchagent import make
from backup_health import health
from deployment_preflight import check
SRC='https://source.supabase.co';DST='https://target.supabase.co'
SNAP={'revision':str(uuid.uuid4()),'state':{'apps':[{'id':'test','url':'https://example.com/'}],'settings':{'theme':'light'},'history':[{'added':1}]}}
class Workspace(unittest.TestCase):
    def payload(self):return decode(encode(SNAP,SRC))
    def test_integrity(self):
        raw=encode(SNAP,SRC);self.assertEqual(decode(raw)['state'],SNAP['state']);b=json.loads(raw);b['payload']['state']['settings']['theme']='dark'
        with self.assertRaises(ValueError):decode(json.dumps(b).encode())
        b=copy.deepcopy(SNAP);b['state']['apps']*=2
        with self.assertRaises(ValueError):encode(b,SRC)
    def test_restore_success_and_no_overwrite(self):
        store=None;writes=0
        def call(u,k,n,p):
            nonlocal store,writes
            if n==READ:return store
            self.assertEqual(n,RESTORE);writes+=1;store={'revision':str(uuid.uuid4()),'state':p['initial_state']};return store
        cfg={'url':DST,'secret':'dummy','testOnly':True,'restoreApproved':True};self.assertTrue(restore(cfg,self.payload(),call)['verified'])
        with self.assertRaises(ValueError):restore(cfg,self.payload(),call)
        self.assertEqual(writes,1)
    def test_restore_denies_same_project_unapproved_and_race(self):
        def forbidden(*a):self.fail('Unexpected call')
        cfg={'url':SRC,'secret':'dummy','testOnly':True,'restoreApproved':True}
        with self.assertRaises(ValueError):restore(cfg,self.payload(),forbidden)
        cfg.update(url=DST,restoreApproved=False)
        with self.assertRaises(ValueError):restore(cfg,self.payload(),forbidden)
        cfg['restoreApproved']=True
        with self.assertRaises(ValueError):restore(cfg,self.payload(),lambda *a:None)
    def test_actual_cms_roundtrip_and_health(self):
        with tempfile.TemporaryDirectory() as d:
            root=pathlib.Path(d);cert=root/'cert.pem';key=root/'key.pem'
            subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-subj','/CN=synthetic','-days','1'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            cfg={'url':SRC,'secret':'dummy','testOnly':True,'backupDir':d,'certificate':str(cert)};p=backup(cfg,call=lambda *a:SNAP)
            self.assertEqual(decrypt(p,str(key),str(cert))['state'],SNAP['state']);self.assertEqual(p.stat().st_mode&0o777,0o600);self.assertTrue(health(root,scope='workspace')['fresh']);self.assertFalse(health(root)['fresh'])
            b=bytearray(p.read_bytes());b[-25]^=1;p.write_bytes(b)
            with self.assertRaises((ValueError,subprocess.CalledProcessError)):decrypt(p,str(key),str(cert))
    def test_launchagent_is_separate(self):
        v=make('/tmp/config.json',scope='workspace');self.assertEqual(v['Label'],'com.lifecare.workspace-test-backup');self.assertTrue(v['ProgramArguments'][1].endswith('workspace_backup.py'));self.assertFalse(v['RunAtLoad'])
    def test_config_no_secret_and_dependencies(self):
        self.assertTrue(check({'ADMIN_PASSWORD':'abcdefgh'})['configurationValid']);r=check({'ADMIN_PASSWORD':'short','TALLY_EVENT_TRANSACTIONS':'true','TALLY_SUPABASE_SECRET':'very-sensitive'});self.assertFalse(r['configurationValid']);self.assertNotIn('very-sensitive',json.dumps(r));self.assertFalse(r['productionApproved'])
if __name__=='__main__':unittest.main()
