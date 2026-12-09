import unittest
from download_local_vision_model import plan,allowed,REQUIRED,OPTIONAL
class DownloadPlan(unittest.TestCase):
    def test_pinned_allowlist(self):
        sha='a'*40
        self.assertEqual(plan({'sha':sha,'siblings':[{'rfilename':x} for x in [*REQUIRED,OPTIONAL[0],'patient.png','onnx/other.onnx']]}),(sha,[*REQUIRED,OPTIONAL[0]]))
        with self.assertRaises(ValueError): plan({'sha':sha,'siblings':[]})
        with self.assertRaises(ValueError): plan({'sha':'main','siblings':[]})
    def test_hosts(self):
        for u in ['https://huggingface.co/model','https://cas-bridge.xethub.hf.co/file']: self.assertTrue(allowed(u))
        for u in ['http://huggingface.co','https://huggingface.co.evil.test','https://user@huggingface.co','https://huggingface.co:1234']: self.assertFalse(allowed(u))
if __name__=='__main__':unittest.main()
