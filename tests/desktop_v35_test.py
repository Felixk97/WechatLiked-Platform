import sys,tempfile,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'offline'))
import advanced
import fitz
from docx import Document
class TestDesktop(unittest.TestCase):
 def test_native_replacement(self):
  with tempfile.TemporaryDirectory() as t:
   a,b=Path(t)/'source.pdf',Path(t)/'out.pdf'
   with fitz.open() as d:
    p=d.new_page();p.insert_text((72,100),'ORIGINAL TEXT',fontsize=18);p.insert_text((72,150),'Other line');d.save(a)
   advanced.replace_text(a,b,'ORIGINAL TEXT','NEW TEXT')
   with fitz.open(b) as d:
    self.assertIn('NEW TEXT',d[0].get_text());self.assertNotIn('ORIGINAL TEXT',d[0].get_text());self.assertIn('Other line',d[0].get_text())
   with fitz.open(a) as d:self.assertIn('ORIGINAL TEXT',d[0].get_text())
   with self.assertRaises(ValueError):advanced.replace_text(a,Path(t)/'too-long.pdf','ORIGINAL TEXT','X'*100)
 def test_word_table_and_image(self):
  with tempfile.TemporaryDirectory() as t:
   a,b=Path(t)/'source.pdf',Path(t)/'out.docx'
   with fitz.open() as d:
    p=d.new_page();p.insert_text((72,80),'Editable heading');
    for x in (72,172,272):p.draw_line((x,120),(x,210))
    for y in (120,150,180,210):p.draw_line((72,y),(272,y))
    for i,row in enumerate([['Item','Amount'],['A','100'],['B','200']]):
     for j,v in enumerate(row):p.insert_text((80+j*100,140+i*30),v)
    pix=fitz.Pixmap(fitz.csRGB,fitz.IRect(0,0,24,24),False);pix.clear_with(100);p.insert_image(fitz.Rect(72,250,120,298),pixmap=pix);d.save(a)
   advanced.editable_word(a,b);doc=Document(b)
   self.assertTrue(any('Editable heading' in p.text for p in doc.paragraphs));self.assertEqual(len(doc.tables),1);self.assertEqual(doc.tables[0].cell(1,1).text,'100');self.assertEqual(len(doc.inline_shapes),1)
if __name__=='__main__':unittest.main()
