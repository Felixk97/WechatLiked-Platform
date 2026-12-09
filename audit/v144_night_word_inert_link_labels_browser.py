"""Actual Word Studio imports displayed hyperlink labels only, never targets or active links."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
LABEL1="Fictional linked label 913"
LABEL2="Fictional bookmark label 318"
TARGET="https://example.invalid/fictional-unopened-target-482"
Q="Fictional prefix "+LABEL1+" then "+LABEL2+" and final text."
ns={"w":"http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
def label(paragraph,value,external=False,bold=False):
    link=OxmlElement("w:hyperlink")
    if external:link.set(qn("r:id"),paragraph.part.relate_to(TARGET,RT.HYPERLINK,is_external=True))
    else:link.set(qn("w:anchor"),"FictionalAnchor")
    run=OxmlElement("w:r")
    if bold:
        fmt=OxmlElement("w:rPr");fmt.append(OxmlElement("w:b"));run.append(fmt)
    txt=OxmlElement("w:t");txt.text=value;run.append(txt);link.append(run)
    paragraph._p.append(link)
with TemporaryDirectory(prefix="life-docx-inert-link-label-") as d,sync_playwright() as p:
    directory=Path(d);fixture=directory/"fictional-links.docx"
    word=Document()
    para=word.add_paragraph("Fictional prefix ")
    label(para,LABEL1,external=True,bold=True)
    para.add_run(" then ")
    label(para,LABEL2)
    para.add_run(" and final text.")
    word.save(fixture)
    with ZipFile(fixture) as z:
        source=ET.fromstring(z.read("word/document.xml"))
        assert len(source.findall(".//w:hyperlink",ns))==2
        assert TARGET.encode() in z.read("word/_rels/document.xml.rels")
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":960},service_workers="block")
    external=[];errors=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","data:","blob:")):r.continue_()
        else:
            external.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)));page.set_default_timeout(11000)
    page.goto(BASE+"/studio/?tool=word")
    page.locator("#auto-clean").uncheck()
    page.get_by_label("Open basic DOCX",exact=True).set_input_files(fixture)
    expect(page.locator("#status")).to_contain_text("Basic DOCX imported locally.")
    if os.getenv("LIFECARE_DOCX_LINKS_BASELINE")=="1":
        old=page.locator("#body").input_value()
        assert LABEL1 not in old and LABEL2 not in old and "Fictional prefix" in old and "final text." in old,old
        assert not external and not errors
        print("REPRODUCED: both displayed link labels omitted:",repr(old))
        browser.close()
        raise SystemExit(0)
    expect(page.locator("#body")).to_have_value(Q)
    paper=page.locator("#paper")
    expect(paper.locator("a")).to_have_count(0)
    expect(paper.get_by_text(LABEL1,exact=True)).to_have_css("font-weight","700")
    expect(paper.get_by_text(LABEL2,exact=False)).to_be_visible()
    with page.expect_download() as saved:page.get_by_role("button",name="Download DOCX",exact=True).click()
    output=directory/"inert-roundtrip.docx";saved.value.save_as(output)
    with ZipFile(output) as z:
        doc=ET.fromstring(z.read("word/document.xml"))
        assert not doc.findall(".//w:hyperlink",ns)
        assert not any(TARGET.encode() in z.read(name) for name in z.namelist() if name.endswith(".rels"))
        parts=[item.text for item in doc.findall(".//w:t",ns)]
        assert Q in "".join(x or "" for x in parts),parts
    assert not external,external
    assert not errors,errors
    browser.close()
    print("PASS: Word preserves direct internal/external link labels and bold styling without fetching/copying targets or making active links.")
