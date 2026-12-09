import pathlib,sys,unittest
from email.message import Message
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'audit'))
from staging_request import request_path,request_size
class StagingRequestTests(unittest.TestCase):
    def test_path(self):
        self.assertEqual(request_path('/api/sample-tally/scan?q=1'),'/api/sample-tally/scan')
        for x in ('https://example.com/a','//example.com/a','/a/../b','/a/%2e%2e/b','/%2fexample.com','/a%00','/a%5cb','/a#b'):
            with self.subTest(x=x),self.assertRaises(ValueError):request_path(x)
    def test_size(self):
        h=Message();self.assertEqual(request_size(h,'GET'),0)
        with self.assertRaises(ValueError):request_size(h,'POST')
        h['Content-Length']='42';self.assertEqual(request_size(h,'POST'),42)
        with self.assertRaises(ValueError):request_size(h,'GET')
        h['Content-Length']='42'
        with self.assertRaises(ValueError):request_size(h,'POST')
    def test_invalid_framing(self):
        for value in ('-1','NaN','1,1','1e3',' 2','99999999999'):
            h=Message();h['Content-Length']=value
            with self.assertRaises(ValueError):request_size(h,'POST')
        h=Message();h['Content-Length']='2000001'
        with self.assertRaises(OverflowError):request_size(h,'POST')
        h=Message();h['Transfer-Encoding']='chunked'
        with self.assertRaises(ValueError):request_size(h,'POST')
