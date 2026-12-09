"""Actual Word Studio retains direct native 'Page break before' during DOCX round-trip."""
import json, os, shutil, subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from docx import Document
from docx.enum.text import WD_BREAK
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
NS={"w":"http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
def w(name):return "{"+NS["w"]+"}"+name
with TemporaryDirectory(prefix="life-word-paragraph-break-") as d,sync_playwright() as p:
    tmp=Path(d)
    path=tmp/"fictional-source.docx"
    doc=Document()
    labels=["Fictional first section A1471","Fictional paragraph-start break B2382","Fictional disabled property C9823","Fictional explicit text break D2104"]
    doc.add_paragraph(labels[0]).paragraph_format.page_break_before=True
    doc.add_paragraph(labels[1]).paragraph_format.page_break_before=True
    doc.add_paragraph(labels[2]).paragraph_format.page_break_before=False
    tail=doc.add_paragraph()
    tail.add_run().add_break(WD_BREAK.PAGE)
    tail.add_run(labels[3])
    doc.save(path)
    with ZipFile(path) as z:
        source=ET.fromstring(z.read("word/document.xml"))
        assert [x.get(w("val")) for x in source.findall(".//w:pageBreakBefore",NS)]==[None,None,"0"]
        assert len([x for x in source.findall(".//w:br",NS) if x.get(w("type"))=="page"])==1
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":960},service_workers="block")
    blocked=[];errors=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            blocked.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)))
    page.set_default_timeout(12000)
    page.goto(BASE+"/studio/?tool=word")
    page.get_by_label("Open basic DOCX",exact=True).set_input_files(str(path))
    expect(page.locator("#status")).to_contain_text("Basic DOCX imported locally.")
    expect(page.locator("#word-page-breaks")).to_be_checked()
    body=page.locator("#body").input_value()
    lines=[line for line in body.splitlines() if line]
    assert lines==[labels[0],"[[PAGE BREAK]]",labels[1],labels[2],"[[PAGE BREAK]]",labels[3]],lines
    expect(page.locator("#paper .word-manual-page-break")).to_have_count(2)
    out=tmp/"roundtrip.docx"
    with page.expect_download() as result:
        page.get_by_role("button",name="Download DOCX",exact=True).click()
    result.value.save_as(out)
    with ZipFile(out) as z:
        emitted=ET.fromstring(z.read("word/document.xml"))
        assert len([e for e in emitted.findall(".//w:br",NS) if e.get(w("type"))=="page"])==2
        fragments=["".join(node.itertext()) for node in emitted.findall(".//w:t",NS)]
        assert all(s in fragments for s in labels) and "[[PAGE BREAK]]" not in fragments
    # Independent OOXML and, when configured, LibreOffice/PDF pagination.
    assert all(s in "\n".join(x.text for x in Document(out).paragraphs) for s in labels)
    checked={"headlessChromium":"PASS","nativeBreaks":2,"libreOffice":"not requested"}
    office=os.getenv("LIFECARE_SOFFICE")
    if office:
        profile=(tmp/"lo-profile").as_uri()
        for item in [path,out]:
            subprocess.run([office,"-env:UserInstallation="+profile,"--headless","--convert-to","pdf","--outdir",str(tmp),str(item)],check=True,capture_output=True,timeout=65)
            pdf=item.with_suffix(".pdf")
            assert pdf.is_file()
            raw=subprocess.run(["pdftotext","-layout",str(pdf),"-"],capture_output=True,text=True,check=True,timeout=30).stdout
            pages=[" ".join(s.split()) for s in raw.split("\f") if s.strip()]
            assert len(pages)==3 and labels[0] in pages[0] and all(s in pages[1] for s in labels[1:3]) and labels[3] in pages[2],(item.name,pages)
        checked["libreOffice"]="3 matching body pages for original and round-trip"
    assert not blocked,blocked
    assert not errors,errors
    browser.close()
    print(json.dumps(checked))

