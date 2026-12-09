import pathlib,sys,unittest,json
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'audit'))
from deployment_preflight import check
class AlertConfig(unittest.TestCase):
    def test_disabled_default(self):
        self.assertTrue(check({'ADMIN_PASSWORD':'abcdefgh'})['configurationValid'])
    def test_alert_config(self):
        env={'ADMIN_PASSWORD':'abcdefgh','PLATFORM_ALERT_EMAIL':'true','PLATFORM_DIAGNOSTICS_SQL':'true','TALLY_SUPABASE_URL':'https://synthetic.supabase.co','TALLY_SUPABASE_SECRET':'sb_secret_synthetic','PLATFORM_ALERT_FROM':'alerts@example.com','PLATFORM_ALERT_TO':'admin@example.com','RESEND_API_KEY':'re_synthetic'}
        self.assertTrue(check(env)['configurationValid'])
        for changes in ({'PLATFORM_DIAGNOSTICS_SQL':'false'},{'PLATFORM_ALERT_FROM':'invalid'},{'PLATFORM_ALERT_TO':'a@b.com,c@d.com'},{'RESEND_API_KEY':'private-invalid-key'}):
            r=check(dict(env,**changes));self.assertFalse(r['configurationValid']);self.assertNotIn('private-invalid-key',json.dumps(r))
