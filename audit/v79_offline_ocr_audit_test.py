import unittest
from v79_offline_ocr_device_browser import allowed_assets,inspect_cache,ROOT
class Tests(unittest.TestCase):
    def setUp(self):
        self.origin='http://127.0.0.1:12345'
        self.shell,self.ocr=allowed_assets((ROOT/'public/sample-tally/sw.js').read_text())
        self.entries=[{'name':'lc-tally-shell-test','entries':[{'url':self.origin+'/sample-tally/ocr-check.html','method':'GET'}]}, {'name':'lc-tally-ocr-test','entries':[{'url':self.origin+p,'method':'GET'} for p in sorted(self.ocr)]}]
    def test_inventory(self):
        self.assertEqual(inspect_cache(self.entries,self.origin,self.shell,self.ocr),{'shellFiles':1,'ocrFiles':4})
    def test_unknown_entry(self):
        for path in ['/api/records','/sample-tally/private-photo.png','/studio/vendor/ocr-eng.mjs?secret=1']:
            self.entries[0]['entries'].append({'url':self.origin+path,'method':'GET'})
            with self.assertRaisesRegex(ValueError,'Unexpected cached request'):inspect_cache(self.entries,self.origin,self.shell,self.ocr)
            self.entries[0]['entries'].pop()
    def test_missing_or_unexpected_cache(self):
        with self.assertRaisesRegex(ValueError,'Missing expected'):inspect_cache(self.entries[:1],self.origin,self.shell,self.ocr)
        with self.assertRaisesRegex(ValueError,'Unexpected cache'):inspect_cache(self.entries+[{'name':'user-records','entries':[]}],self.origin,self.shell,self.ocr)
if __name__=='__main__':unittest.main()
