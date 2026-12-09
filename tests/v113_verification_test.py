"""Regression checks for independent release identities and PDF verification fixtures."""
import pathlib, tempfile, unittest, sys, json, shutil
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'audit'))
import v53_release_check as release
import v113_pdf_runtime as pdf

class VerificationTests(unittest.TestCase):
    def test_release_checker_accepts_independent_tally_cache(self):
        with tempfile.TemporaryDirectory() as t:
            root=pathlib.Path(t)
            for n in ('public/release.json','public/release-notice.mjs','public/sw.js','public/sample-tally/sw.js','public/index.html','public/image-local/index.html','netlify.toml','package.json','package-lock.json'):
                dest=root/n;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(release.root/n,dest)
            with patch.object(release,'root',root),patch.object(release,'run',return_value={'status':'PASS'}):
                self.assertEqual(release.source_check()['status'],'PASS')
                # Built tally cache has content-derived hashes, not the platform version.
                tally=root/'public/sample-tally/sw.js';s=tally.read_text().replace('ui28-v79','a'*24+'-v79');tally.write_text(s)
                self.assertEqual(release.source_check()['status'],'PASS')
                version=json.loads((root/'public/release.json').read_text())['version'];shell=root/'public/sw.js';shell.write_text(shell.read_text().replace(f'lifecare-shell-v{version}',f'lifecare-shell-v{version-1}'))
                self.assertEqual(release.source_check()['reason'],'platform shell version')
    def test_pdf_fixture_and_independent_validator(self):
        data=pdf.fixture();pdf.validate(data,data)
        fields=pdf.PdfReader(pdf.io.BytesIO(data)).get_fields()
        self.assertEqual(set(fields),{'fictional0','fictional1'})
        self.assertTrue(pdf.PdfReader(pdf.io.BytesIO(pdf.encrypted(data))).is_encrypted)
    def test_pdf_validator_rejects_changed_text(self):
        data=pdf.fixture()
        with pdf.fitz.open(stream=data,filetype='pdf') as doc:
            doc[0].insert_text((20,480),'Unexpected change');changed=doc.tobytes()
        with self.assertRaises(AssertionError):pdf.validate(data,changed)
