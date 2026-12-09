import pathlib, sys, unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'audit'))
from device_acceptance import template, validate, CHECKS

class DeviceAcceptanceTests(unittest.TestCase):
    def test_blank_is_pending(self):
        for device in CHECKS:
            result=validate(template(device)); self.assertEqual(result['counts']['PENDING'],len(CHECKS[device])); self.assertFalse(result['allSelfReportedPass'])
    def test_all_pass_is_not_approval(self):
        data=template('android'); data['results']={k:'PASS' for k in data['results']}
        result=validate(data); self.assertTrue(result['allSelfReportedPass']); self.assertFalse(result['productionApproved']); self.assertFalse(result['independentlyVerified'])
    def test_reject_wrong_release(self):
        data=template('macbook'); data['version']-=1
        with self.assertRaises(ValueError): validate(data)
    def test_reject_missing_or_extra_data(self):
        data=template('android'); data['results'].pop('qr_camera')
        with self.assertRaises(ValueError): validate(data)
        data=template('android'); data['notes']='not a supported field'
        with self.assertRaises(ValueError): validate(data)
    def test_reject_invalid_status_or_real_data(self):
        data=template('android'); data['results']['qr_camera']='YES'
        with self.assertRaises(ValueError): validate(data)
        data=template('android'); data['syntheticOnly']=False
        with self.assertRaises(ValueError): validate(data)
