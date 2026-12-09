"""Actual PDF Studio: a one-shot normal candidate worker failure never discards current work."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import fitz
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
with TemporaryDirectory(prefix="life-pdf-transactional-open-") as d, sync_playwright() as p:
    work=Path(d)
    original=work/"fictional-original.pdf"
    candidate=work/"fictional-candidate.pdf"
    newest=work/"fictional-newest.pdf"
    for path,n,label in [(original,3,"Fictional original"),(candidate,1,"Fictional candidate"),(newest,2,"Fictional newest")]:
        with fitz.open() as doc:
            for i in range(n):
                page=doc.new_page(width=400,height=300)
                page.insert_text((45,85),f"{label} page {i+1}")
            doc.save(path)
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":970},service_workers="block")
    errors=[];remote=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    pg=ctx.new_page()
    pg.on("pageerror",lambda e:errors.append(str(e)))
    pg.add_init_script("""const post=Worker.prototype.postMessage;
        window.previewFailures=0;
        Worker.prototype.postMessage=function(msg,...rest){
          if(window.failNextPdfPreview && msg?.action==='GetDocRequest'){
            window.failNextPdfPreview=false;window.previewFailures++;
            throw Error('Fictional PDF preview worker failure');
          }
          if(window.holdNextPdfPreview && msg?.action==='GetDocRequest'){
            window.holdNextPdfPreview=false;
            window.releaseHeldPdfPreview=()=>{try{post.call(this,msg,...rest)}catch{}};
            return;
          }
          return post.call(this,msg,...rest)
        };""")
    pg.set_default_timeout(10000)
    pg.goto(BASE+"/studio/?tool=pdf")
    def reveal(selector):
        loc=pg.locator(selector)
        loc.wait_for(state="attached")
        while True:
            ids=loc.evaluate("""el=>{const a=[];for(let x=el.parentElement;x;x=x.parentElement)
                if(x.tagName==='DETAILS'&&!x.open)a.push([...document.querySelectorAll('details')].indexOf(x));
                return a.reverse();}""")
            if not ids:return loc
            pg.locator("details").nth(ids[0]).locator(":scope > summary").click()
    def pictured():
        expect(pg.locator("#pdf-preview")).to_be_visible()
        return pg.locator("#pdf-preview").evaluate("e=>e.toDataURL()")
    def download(name):
        with pg.expect_download() as x: reveal("#export").click()
        expect(pg.locator("#export")).to_be_enabled()
        path=work/name
        x.value.save_as(path)
        return fitz.open(path)
    pg.locator("#auto-clean").uncheck()
    reveal("#pdf").set_input_files(original)
    expect(pg.locator("#status")).to_have_text("PDF ready.")
    reveal("#next").click()
    expect(pg.locator("#next")).to_be_enabled()
    expect(pg.locator("#page-info")).to_have_text("Page 2 of 3")
    reveal("#rotate").click()
    expect(pg.locator("#rotate")).to_be_enabled()
    edited=pictured()
    pg.evaluate("window.failNextPdfPreview=true")
    pg.once("dialog",lambda x:x.accept())
    reveal("#pdf").set_input_files(candidate)
    expect(pg.locator("#status")).to_contain_text("Fictional PDF preview worker failure")
    assert pg.evaluate("window.previewFailures")==1
    expect(pg.locator("#page-info")).to_have_text("Page 2 of 3")
    assert pictured()==edited
    expect(pg.locator("#status")).to_contain_text("Current PDF retained.")
    with download("verified-editor.pdf") as exported:
        assert len(exported)==3
        assert exported[1].rotation==90,[p.rotation for p in exported]
        assert "Fictional original page 2" in exported[1].get_text()
        assert "Fictional candidate" not in "".join(page.get_text() for page in exported)
    reveal("#undo").click()
    expect(pg.locator("#undo")).to_be_enabled()
    assert pictured()!=edited
    expect(pg.locator("#page-info")).to_have_text("Page 2 of 3")
    with download("verified-undo.pdf") as exported:
        assert len(exported)==3 and exported[1].rotation==0
    pg.once("dialog",lambda x:x.accept())
    reveal("#pdf").set_input_files(candidate)
    expect(pg.locator("#status")).to_have_text("PDF ready.")
    expect(pg.locator("#page-info")).to_have_text("Page 1 of 1")
    pictured()
    with download("verified-successful-replace.pdf") as exported:
        assert len(exported)==1
        assert "Fictional candidate page 1" in exported[0].get_text()
    # A newer selection takes ownership while an earlier worker request is paused.
    pg.evaluate("window.holdNextPdfPreview=true")
    reveal("#pdf").set_input_files(original)
    pg.wait_for_function("typeof window.releaseHeldPdfPreview==='function'")
    expect(pg.locator("#page-info")).to_have_text("Page 1 of 1")
    reveal("#pdf").set_input_files(newest)
    expect(pg.locator("#status")).to_have_text("PDF ready.")
    expect(pg.locator("#page-info")).to_have_text("Page 1 of 2")
    pg.evaluate("window.releaseHeldPdfPreview()")
    with download("verified-newest.pdf") as exported:
        assert len(exported)==2
        assert "Fictional newest page 1" in exported[0].get_text()
    expect(pg.locator("#page-info")).to_have_text("Page 1 of 2")
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print("PASS: failed worker preview kept edited current PDF and undo; valid retry replaced it; stale paused replacement never committed.")

