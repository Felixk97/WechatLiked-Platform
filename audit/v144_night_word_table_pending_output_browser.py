"""Actual Word visual table draft cannot silently omit edited cells in print and DOCX."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import fitz
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
BASELINE=os.getenv("LIFECARE_WORD_TABLE_BASELINE")=="1"
ORIGINAL="Fictional old table value 4178"
NEW="Fictional applied table value 9625"
DROP="Fictional cancelled table value 7833"
NS={"w":"http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
with TemporaryDirectory(prefix="life-word-pending-table-") as d, sync_playwright() as p:
    folder=Path(d)
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":950},service_workers="block")
    remote=[];errors=[];downloads=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)));page.on("download",lambda a:downloads.append(a.suggested_filename))
    page.add_init_script("window.fictionalPrints=0;window.print=()=>fictionalPrints++;")
    page.set_default_timeout(10000)
    page.goto(BASE+"/studio/?tool=word")
    page.locator("#auto-clean").uncheck()
    page.locator("#body").fill("Fictional body text")
    page.get_by_text("Optional table",exact=True).click()
    page.locator("#word-table").fill("Name,Count\n"+ORIGINAL+",17")
    def b(name):return page.get_by_role("button",name=name,exact=True)
    def exported(filename):
        with page.expect_download() as result:b("Download DOCX").click()
        output=folder/filename;result.value.save_as(output)
        with ZipFile(output) as z:
            doc=ET.fromstring(z.read("word/document.xml"))
            return " ".join(e.text or "" for e in doc.findall(".//w:tbl//w:t",NS))
    edit=page.get_by_label("Table row 2 column 1",exact=True)
    b("Edit table visually").click()
    expect(edit).to_have_value(ORIGINAL)
    edit.fill(NEW)
    if BASELINE:
        old=exported("actual-stale.docx")
        assert ORIGINAL in old and NEW not in old,old
        expect(edit).to_have_value(NEW)
        browser.close()
        print("REPRODUCED: actual DOCX silently contains old table while editor visibly shows newer staged value.")
    else:
        page.locator("summary").filter(has_text="Mail merge").click()
        for sel in ["#print","#docx","#mailmerge"]:
            page.locator(sel).click()
            expect(page.locator("#status")).to_contain_text("Apply or cancel the open table edit before exporting or printing.")
            expect(edit).to_have_value(NEW)
            assert not downloads and page.evaluate("fictionalPrints")==0
        b("Apply table").click()
        expect(page.locator("#status")).to_have_text("Table updated locally.")
        # Merely opening an unchanged visual editor does not obstruct a legitimate save.
        b("Edit table visually").click()
        expect(edit).to_have_value(NEW)
        output=exported("after-apply.docx")
        assert NEW in output and ORIGINAL not in output,output
        edit.fill(DROP)
        b("Cancel table editing").click()
        page.locator("#print").click()
        assert page.evaluate("fictionalPrints")==1
        pdf=folder/"after-cancel.pdf"
        page.pdf(path=str(pdf),prefer_css_page_size=True,print_background=True,display_header_footer=False)
        with fitz.open(pdf) as d:
            content=" ".join(" ".join(page.get_text().split()) for page in d)
            assert NEW in content and DROP not in content,content
        assert not errors,errors
        assert not remote,remote
        browser.close()
        print("PASS: pending table cannot be omitted; Apply updates DOCX and Cancel retains last committed printed values.")
