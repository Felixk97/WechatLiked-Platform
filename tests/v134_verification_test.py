import json,pathlib,sys,tempfile,unittest
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'audit'))
import complete_verification as runner

class VerificationTests(unittest.TestCase):
    def browser_run(self, outcomes):
        with tempfile.TemporaryDirectory() as tmp:
            report=pathlib.Path(tmp)/'report.json'
            with patch.object(sys,'argv',['verify','--source-browser-only','--report',str(report)]),patch.object(runner,'source_check') as source,patch.object(runner,'run',side_effect=outcomes) as run:
                code=runner.main()
                source.assert_not_called()
                self.assertEqual([x.args[0][1] for x in run.call_args_list],['audit/v52_source_browser.py','audit/v126_recovery_browser.py'])
            result=json.loads(report.read_text());self.assertTrue(result['finished']);self.assertFalse(result['productionApproved']);self.assertEqual(result['scope'],'source-browser-only');return code,result
    def test_independent_source_browser_pass(self):
        code,result=self.browser_run([{'status':'PASS'},{'status':'PASS'}]);self.assertEqual(code,0);self.assertEqual(result['counts']['PASS'],2)
    def test_browser_fail_does_not_skip_recovery(self):
        code,result=self.browser_run([{'status':'BLOCKED'},{'status':'PASS'}]);self.assertEqual(code,1);self.assertEqual(result['checks']['workspace_recovery_browser']['status'],'PASS')
    def test_browser_scope_rejects_install(self):
        with patch.object(sys,'argv',['verify','--source-browser-only','--install']),self.assertRaises(SystemExit):runner.main()
    def test_workflow_trigger_and_separate_browser_job(self):
        workflow=(runner.root/'.github/workflows/verification.yml').read_text();self.assertIn('v134-verification',workflow);self.assertIn('  source-browser:',workflow);self.assertIn('--source-browser-only --report source-browser-report.json',workflow)
