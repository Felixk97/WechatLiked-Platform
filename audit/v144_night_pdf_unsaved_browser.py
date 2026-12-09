"""Verify Studio dirty-PDF preservation with auto-clean, through actual browser controls."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import fitz
from playwright.sync_api import sync_playwright, expect

base=os.environ.get("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
with TemporaryDirectory(prefix="life-pdf-unsaved-") as d, sync_playwright() as p:
    directory=Path(d)
    files=[directory/"fictitious-one.pdf",directory/"fictitious-two.pdf"]
    for i, out in enumerate(files,1):
        with fitz.open() as doc:
            for n in range(i):
                p0=doc.new_page(width=400,height=300)
                p0.insert_text((60,100),f"Fictional file {i} page {n+1}")
            doc.save(out)
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox"])
    context=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":1050},service_workers="block")
    blocked=[]; errors=[]
    def route(r):
        if r.request.url.startswith((base+"/","data:","blob:")): r.continue_()
        else:
            blocked.append(r.request.url)
            r.abort()
    context.route("**/*",route)
    def open_studio():
        page=context.new_page()
        page.set_default_timeout(12000)
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto(base+"/studio/?tool=pdf")
        expect(page.locator("#auto-clean")).to_be_checked()
        return page
    def reveal(page,selector):
        loc=page.locator(selector)
        loc.wait_for(state="attached")
        while True:
            ids=loc.evaluate("""el=>{const a=[];for(let n=el.parentElement;n;n=n.parentElement)
                if(n.tagName==='DETAILS'&&!n.open)a.push([...document.querySelectorAll('details')].indexOf(n));
                return a.reverse();}""")
            if not ids:return loc
            page.locator("details").nth(ids[0]).locator(":scope > summary").click()
    def open_pdf(page):
        reveal(page,"#pdf").set_input_files(files[0])
        preview=page.locator("#pdf-preview")
        expect(preview).to_be_visible()
        expect(page.locator("#page-info")).to_contain_text("Page 1 of 1")
        return preview
    def take_download(page, selector, label):
        with page.expect_download() as item:
            reveal(page,selector).click()
        assert item.value.failure() is None
        out=directory/(label+".pdf")
        item.value.save_as(out)
        return out
    def merge(page,label):
        page.locator("#quick-files").set_input_files(files)
        out=take_download(page,"#quick-merge",label)
        with fitz.open(out) as doc:
            assert len(doc)==3
            assert "Fictional file 1" in doc[0].get_text()
            assert "Fictional file 2" in doc[1].get_text()
    page=open_studio()
    preview=open_pdf(page)
    reveal(page,"#mark-width").fill("250")
    reveal(page,"#mark-height").fill("50")
    preview.scroll_into_view_if_needed()
    box=preview.bounding_box()
    preview.click(position={"x":box["width"]*45/400,"y":box["height"]*76/300})
    reveal(page,"#redact-add").click()
    expect(page.locator("#redaction-count")).to_contain_text("1 marked areas")
    merge(page,"merge-with-mark")
    expect(page.locator("#session-finished")).to_be_hidden()
    expect(page.locator("#status")).to_contain_text("Workspace kept open for unsaved PDF edits or marks.")
    expect(page.locator("#redaction-count")).to_contain_text("1 marked areas")
    expect(preview).to_be_visible()
    page.once("dialog",lambda dialog:dialog.accept())
    raster=take_download(page,"#raster-export","committed-raster")
    expect(page.locator("#session-finished")).to_be_visible()
    with fitz.open(raster) as doc:
        assert len(doc)==1 and doc[0].get_text().strip()==""
        assert max(doc[0].get_pixmap().pixel(170,95)[:3])<10
    page.close()
    page=open_studio()
    merge(page,"clean-merge")
    expect(page.locator("#session-finished")).to_be_visible()
    page.close()
    page=open_studio()
    open_pdf(page)
    reveal(page,"#rotate").click()
    expect(page.locator("#rotate")).to_be_enabled()
    merge(page,"merge-with-rotation")
    expect(page.locator("#session-finished")).to_be_hidden()
    expect(page.locator("#status")).to_contain_text("Workspace kept open for unsaved PDF edits or marks.")
    ordinary=take_download(page,"#export","committed-editor")
    expect(page.locator("#session-finished")).to_be_visible()
    with fitz.open(ordinary) as doc:
        assert len(doc)==1 and doc[0].rotation==90
    assert not blocked,blocked
    assert not errors,errors
    browser.close()
    print("PASS: Quick Merge retained queued marks; full raster and full editor export cleaned up; clean Quick Merge still cleaned up.")
