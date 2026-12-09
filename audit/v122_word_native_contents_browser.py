"""Open the actual local Word Studio and structurally validate its DOCX export."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from playwright.sync_api import sync_playwright

BASE=os.getenv('LIFECARE_TEST_URL','http://127.0.0.1:18792').rstrip('/')
NS={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
    'r':'http://schemas.openxmlformats.org/package/2006/relationships',
    'ct':'http://schemas.openxmlformats.org/package/2006/content-types'}
def wn(name):return '{'+NS['w']+'}'+name
with TemporaryDirectory(prefix='lc-native-toc-') as d,sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('LIFECARE_CHROMIUM') or None,headless=True,args=['--no-sandbox'])
    page=browser.new_page(accept_downloads=True)
    errors=[];external=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:external.append(r.url) if not r.url.startswith((BASE+'/','blob:','data:')) else None)
    page.goto(BASE+'/studio/?tool=word');page.locator('#body').wait_for();page.locator('#auto-clean').uncheck()
    page.locator('#body').fill('# Opening\nSynthetic text\n[[PAGE BREAK]]\n## 区域 & costs\n### Final')
    page.get_by_text('Templates & contents',exact=True).click();page.locator('#word-toc').check()
    page.locator('#word-page-breaks').check()
    page.get_by_text('Headers, footers & page numbers',exact=True).click();page.locator('#word-page-number').check()
    page.locator('#paper').get_by_text('Contents',exact=True).wait_for()
    def export(name):
        path=Path(d)/name
        with page.expect_download() as dl:page.get_by_role('button',name='Download DOCX',exact=True).click()
        dl.value.save_as(path)
        return ZipFile(path)
    with export('toc.docx') as z:
        doc=ET.fromstring(z.read('word/document.xml'))
        settings=ET.fromstring(z.read('word/settings.xml'))
        styles=ET.fromstring(z.read('word/styles.xml'))
        rels=ET.fromstring(z.read('word/_rels/document.xml.rels'))
        types=ET.fromstring(z.read('[Content_Types].xml'))
        assert [x.attrib[wn('fldCharType')] for x in doc.findall('.//w:fldChar',NS)]==['begin','separate','end']
        assert doc.find('.//w:fldChar',NS).attrib[wn('dirty')]=='true'
        assert doc.find('.//w:instrText',NS).text==r' TOC \o "1-3" \h \z \u '
        assert settings.find('w:updateFields',NS).attrib[wn('val')]=='true'
        assert [e.attrib[wn('val')] for e in doc.findall('.//w:pStyle',NS)]==['Heading1','Heading2','Heading3']
        assert [e.attrib[wn('val')] for e in doc.findall('.//w:outlineLvl',NS)]==['0','1','2']
        assert [e.attrib[wn('val')] for e in styles.findall('.//w:outlineLvl',NS)]==['0','1','2']
        assert '区域 & costs' in ''.join(doc.itertext())
        assert doc.find('.//w:br',NS).attrib[wn('type')]=='page'
        assert b'PAGE' in z.read('word/footer1.xml')
        assert {'settings.xml','styles.xml','footer1.xml'} <= {e.attrib['Target'] for e in rels.findall('r:Relationship',NS)}
        assert {'/word/settings.xml','/word/styles.xml','/word/footer1.xml'} <= {e.attrib['PartName'] for e in types.findall('ct:Override',NS)}
    page.locator('#word-toc').uncheck()
    with export('plain.docx') as z:
        assert 'word/settings.xml' not in z.namelist()
        assert 'word/styles.xml' not in z.namelist()
        assert b'fldCharType="begin"' not in z.read('word/document.xml')
        assert b'PAGE' in z.read('word/footer1.xml')
    assert not errors,errors
    assert not external,external
    browser.close()
    print('PASS actual local Chromium DOCX export: native linked TOC and headings, optional settings/relationships, escaped text, page break, footer page numbering and no external requests')
