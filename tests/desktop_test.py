"""Optional integration test using only synthetic data; requires desktop dependencies."""
import sys, tempfile, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'offline'))
import advanced
class DesktopTest(unittest.TestCase):
    def test_local_tools(self):
        import fitz
        from docx import Document
        with tempfile.TemporaryDirectory() as t:
            p=Path(t);a=p/'dummy.pdf';b=p/'encrypted.pdf';c=p/'recognized.txt';d=p/'visual.docx'
            with fitz.open() as pdf:
                page=pdf.new_page();page.insert_text((72,100),'LIFECARE TEST DOCUMENT',fontsize=24);pdf.save(a)
            advanced.protect(a,b,'SamplePassword123','SeparateOwnerPassword456')
            with fitz.open(b) as doc:
                self.assertTrue(doc.needs_pass);self.assertFalse(doc.authenticate('incorrect'));self.assertTrue(doc.authenticate('SamplePassword123'));self.assertIn('AES',doc.metadata['encryption']);self.assertIn('LIFECARE TEST DOCUMENT',doc[0].get_text())
            advanced.ocr_pdf(a,c);self.assertIn('LIFECARE TEST DOCUMENT',c.read_text())
            advanced.visual_word(a,d);self.assertEqual(len(Document(d).inline_shapes),1)
if __name__=='__main__':unittest.main()
