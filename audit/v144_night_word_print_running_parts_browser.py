"""Actual Word Studio browser print preserves document headers and excludes numbering placeholder."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import fitz
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
HEADER="Fictional print header 5811"
FOOTER="Fictional print footer 4217"
BODY="Fictional page body 9024"
NS={"w":"http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
with TemporaryDirectory(prefix="life-word-print-running-") as d,sync_playwright() as p:
    folder=Path(d)
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":960},service_workers="block")
    remote=[];errors=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    pg=ctx.new_page();pg.on("pageerror",lambda e:errors.append(str(e)))
    pg.add_init_script("""window.wordPrintCount=0;window.print=()=>window.wordPrintCount++;""")
    pg.set_default_timeout(10000)
    pg.goto(BASE+"/studio/?tool=word")
    pg.locator("#auto-clean").uncheck()
    pg.locator("#body").fill(BODY)
    pg.get_by_text("Headers, footers & page numbers",exact=True).click()
    pg.locator("#word-header-text").fill(HEADER)
    pg.locator("#word-footer-text").fill(FOOTER)
    pg.locator("#word-page-number").check()
    expect(pg.locator("#paper .word-running-header")).to_contain_text(HEADER)
    expect(pg.locator("#paper .word-running-footer")).to_contain_text("Page [number]")
    pg.locator("#print").click()
    assert pg.evaluate("window.wordPrintCount")==1
    target=folder/"fictional-browser-print.pdf"
    pg.pdf(path=str(target),prefer_css_page_size=True,print_background=True,display_header_footer=False)
    with fitz.open(target) as pdf:
        assert len(pdf)==1,len(pdf)
        t=pdf[0].get_text()
        assert HEADER in t and BODY in t and FOOTER in t,t
        assert "Page [number]" not in t and "Word Studio" not in t,t
    # Still available in the screen preview, still native in separate DOCX export.
    expect(pg.locator("#paper .word-running-footer")).to_contain_text("Page [number]")
    with pg.expect_download() as d:pg.get_by_role("button",name="Download DOCX",exact=True).click()
    word=folder/"fictional.docx";d.value.save_as(word)
    with ZipFile(word) as z:
        h=ET.fromstring(z.read("word/header1.xml"))
        f=ET.fromstring(z.read("word/footer1.xml"))
        assert HEADER in "".join(h.itertext()) and FOOTER in "".join(f.itertext())
        native=f.find(".//w:fldSimple",NS)
        assert native is not None and native.get("{"+NS["w"]+"}instr").strip()=="PAGE"
        assert b"Page [number]" not in z.read("word/footer1.xml")
    pg.locator("#word-footer-text").fill("")
    expect(pg.locator("#paper .word-running-footer")).to_contain_text("Page [number]")
    pg.emulate_media(media="print")
    expect(pg.locator("#paper .word-running-footer")).to_be_hidden()
    pg.emulate_media(media="screen")
    expect(pg.locator("#paper .word-running-footer")).to_be_visible()
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print("PASS: Word browser print preserves entered header/footer text, no fake number or app chrome; DOCX native PAGE remains.")

