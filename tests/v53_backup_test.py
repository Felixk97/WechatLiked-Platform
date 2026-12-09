import pathlib,sys,tempfile,unittest,os,time
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'audit'))
from tally_backup import write_encrypted
from tally_maintenance import private_backup_directory,load_config
from backup_health import health
class V53Backup(unittest.TestCase):
    def test_symlink_and_public_directory_refused(self):
        with tempfile.TemporaryDirectory() as d:
            root=pathlib.Path(d);good=root/'good';good.mkdir(mode=0o700);link=root/'link';link.symlink_to(good,target_is_directory=True)
            self.assertEqual(private_backup_directory(good),good)
            with self.assertRaises(ValueError):private_backup_directory(link)
            good.chmod(0o755)
            with self.assertRaises(ValueError):private_backup_directory(good)
            with self.assertRaises(ValueError):load_config(root)
    def test_age_failed_and_existing_output(self):
        with tempfile.TemporaryDirectory() as d:
            root=pathlib.Path(d);out=root/'tally-test.age'
            def fail(*args,**kw):kw['stdout'].write(b'partial');raise RuntimeError('interrupt')
            with patch('tally_backup.subprocess.run',side_effect=fail):
                with self.assertRaises(RuntimeError):write_encrypted(out,'age1dummy',b'synthetic')
            self.assertEqual(list(root.iterdir()),[])
            def fake(*args,**kw):kw['stdout'].write(b'ciphertext')
            with patch('tally_backup.subprocess.run',side_effect=fake):
                write_encrypted(out,'age1dummy',b'synthetic');self.assertEqual(out.stat().st_mode&0o777,0o600)
                with self.assertRaises(FileExistsError):write_encrypted(out,'age1dummy',b'other')
            self.assertEqual(out.read_bytes(),b'ciphertext');self.assertEqual(len(list(root.iterdir())),1)
    def test_health_fresh_stale_unsafe(self):
        with tempfile.TemporaryDirectory() as d:
            root=pathlib.Path(d);now=time.time();self.assertFalse(health(root,now=now)['fresh']);p=root/'tally-test.cms';p.write_bytes(b'encrypted-placeholder');p.chmod(0o600);os.utime(p,(now-3600,now-3600));r=health(root,now=now);self.assertTrue(r['fresh']);self.assertFalse(r['restoreVerified']);self.assertEqual(r['latestAgeHours'],1);self.assertFalse(health(root,now=now+31*3600)['fresh']);(root/'tally-link.age').symlink_to(p);self.assertFalse(health(root,now=now)['fresh'])
if __name__=='__main__':unittest.main()
