import json, pathlib, sys, tempfile, unittest
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'audit'))
import v53_release_check as release
import complete_verification as runner

class RunnerTests(unittest.TestCase):
    def test_successful_stage(self):
        result=release.run([sys.executable,'-c','print("fixture")'],5)
        self.assertEqual(result['status'],'PASS')
        self.assertEqual(result['tail'],['fixture'])
        self.assertGreaterEqual(result['seconds'],0)
    def test_failed_stage(self):
        result=release.run([sys.executable,'-c','print("failure detail");raise SystemExit(4)'],5)
        self.assertEqual((result['status'],result['exit']),('FAIL',4))
        self.assertIn('failure detail',result['tail'])
    def test_timeout_retains_diagnostics(self):
        result=release.run([sys.executable,'-u','-c','import time;print("started");time.sleep(15)'],2)
        self.assertEqual(result['status'],'BLOCKED')
        self.assertIn('started',result['tail'])
        self.assertIn('Timed out',result['reason'])
    def test_missing_executable(self):
        result=release.run(['/nonexistent/lifecare-test-command'],1)
        self.assertEqual(result['status'],'BLOCKED')
        self.assertIn('reason',result)
    def test_report_progress_and_completion(self):
        with tempfile.TemporaryDirectory() as tmp:
            report=pathlib.Path(tmp)/'nested'/'report.json'
            runner.write_report(report,{'source':{'status':'PASS'}})
            self.assertFalse(json.loads(report.read_text())['finished'])
            runner.write_report(report,{'source':{'status':'PASS'},'build':{'status':'BLOCKED'}},True)
            result=json.loads(report.read_text())
            self.assertTrue(result['finished']);self.assertFalse(result['productionApproved'])
            self.assertEqual(result['counts'],{'PASS':1,'BLOCKED':1})
            self.assertEqual(list(report.parent.iterdir()),[report])
    def test_source_only_does_not_attempt_install(self):
        with tempfile.TemporaryDirectory() as tmp:
            report=pathlib.Path(tmp)/'report.json'
            with patch.object(sys,'argv',['verify','--source-only','--report',str(report)]),patch.object(runner,'source_check',return_value={'status':'PASS'}),patch.object(runner,'run',return_value={'status':'PASS'}) as run:
                self.assertEqual(runner.main(),0)
            self.assertEqual(run.call_count,2)
            result=json.loads(report.read_text());self.assertTrue(result['finished']);self.assertEqual(result['scope'],'source-only');self.assertFalse(result['productionApproved'])
            self.assertTrue(result['checks']['production_runtime']['status'].startswith('EXTERNAL'))
    def test_source_only_failure_is_nonzero(self):
        with tempfile.TemporaryDirectory() as tmp:
            report=pathlib.Path(tmp)/'report.json'
            with patch.object(sys,'argv',['verify','--source-only','--report',str(report)]),patch.object(runner,'source_check',return_value={'status':'FAIL'}),patch.object(runner,'run',return_value={'status':'PASS'}):
                self.assertEqual(runner.main(),1)
            self.assertEqual(json.loads(report.read_text())['counts']['FAIL'],1)
