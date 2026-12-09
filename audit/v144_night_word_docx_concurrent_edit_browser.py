"""Actual DOCX import does not overwrite a custom title or newer running header edits."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from docx import Document
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
TITLE="Fictional title 8735"
HEADER="Fictional header before selection 1289"
LATER="Fictional newly edited header 4467"
BODY="Fictional incoming DOCX 2480"
with TemporaryDirectory(prefix="life-word-docx-concurrent-") as d,sync_playwright() as p:
    tmp=Path(d);fixture=tmp/"fictional.docx"
    doc=Document();doc.add_paragraph(BODY);doc.save(fixture)
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":970},service_workers="block")
    errors=[];remote=[];pending=[]
    holding=False
    def route(r):
        if r.request.url==BASE+"/studio/vendor/zip.js" and holding:
            pending.append(r)
        elif r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    pg=ctx.new_page();pg.on("pageerror",lambda e:errors.append(str(e)));pg.set_default_timeout(13000)
    pg.goto(BASE+"/studio/?tool=word")
    pg.locator("#auto-clean").uncheck()
    title=pg.locator("#title")
    body=pg.locator("#body")
    pick=pg.get_by_label("Open basic DOCX",exact=True)
    title.fill(TITLE)
    prompting=[]
    def deny(d):
        prompting.append(d.message);d.dismiss()
    pg.once("dialog",deny)
    pick.set_input_files(str(fixture))
    for _ in range(10):
        if prompting:break
        pg.wait_for_timeout(100)
    assert len(prompting)==1,("Custom title import did not ask before replacing current work",prompting,title.input_value())
    expect(title).to_have_value(TITLE)
    expect(body).to_have_value("")
    pg.get_by_text("Headers, footers & page numbers",exact=True).click()
    header=pg.locator("#word-header-text")
    header.fill(HEADER)
    holding=True
    pg.once("dialog",lambda d:d.accept())
    pick.set_input_files(str(fixture))
    for _ in range(60):
        if pending:break
        pg.wait_for_timeout(100)
    assert len(pending)==1,"Expected actual local ZIP script while the editor remains usable."
    header.fill(LATER)
    holding=False
    pending.pop().continue_()
    expect(pg.locator("#status")).to_contain_text("Document changed while opening. Current edits kept; choose the DOCX again.")
    expect(title).to_have_value(TITLE)
    expect(header).to_have_value(LATER)
    expect(body).to_have_value("")
    # Independently verify later text can still be saved before deliberately retrying import.
    with pg.expect_download() as result:pg.get_by_role("button",name="Download DOCX",exact=True).click()
    saved=tmp/"kept.docx";result.value.save_as(saved)
    with ZipFile(saved) as z:
        assert TITLE.encode() in z.read("word/document.xml")
        assert LATER.encode() in z.read("word/header1.xml")
    pg.once("dialog",lambda d:d.accept())
    pick.set_input_files(str(fixture))
    expect(pg.locator("#status")).to_contain_text("Basic DOCX imported locally.")
    expect(title).to_have_value("")
    expect(header).to_have_value("")
    expect(body).to_have_value(BODY)
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print("PASS title-only confirmation, concurrent header retained and verifiably exportable, explicit reimport still succeeds.")

