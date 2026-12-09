"""Actual PDF Studio: invalid mark input preserves Undo/Redo history."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import fitz
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
BASELINE=os.getenv("LIFECARE_PDF_MARK_HISTORY_BASELINE")=="1"
with TemporaryDirectory(prefix="life-pdf-crop-point-") as d,sync_playwright() as p:
    folder=Path(d);fixture=folder/"fictional-cropped.pdf"
    with fitz.open() as doc:
        cropped=doc.new_page(width=400,height=300)
        cropped.insert_text((110,70),"Fictional cropped page")
        cropped.set_cropbox(fitz.Rect(90,40,350,240))
        full=doc.new_page(width=400,height=300)
        full.insert_text((110,70),"Fictional full-media page")
        doc.save(fixture)
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":980},service_workers="block")
    errors=[];remote=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)));page.set_default_timeout(11000)
    page.goto(BASE+"/studio/?tool=pdf")
    page.locator("#auto-clean").uncheck()
    def show(sel):
        loc=page.locator(sel);loc.wait_for(state="attached")
        while True:
            ids=loc.evaluate("""el=>{const a=[];for(let x=el.parentElement;x;x=x.parentElement)
                if(x.tagName==='DETAILS'&&!x.open)a.push([...document.querySelectorAll('details')].indexOf(x));
                return a.reverse();}""")
            if not ids:return loc
            page.locator("details").nth(ids[0]).locator(":scope > summary").click()
    show("#pdf").set_input_files(fixture)
    expect(page.locator("#status")).to_have_text("PDF ready.")
    show("#rotate").click()
    page.wait_for_function("() => {const c=document.querySelector('#pdf-preview');return !c.hidden && c.height>c.width;}")
    show("#undo").click()
    page.wait_for_function("() => {const c=document.querySelector('#pdf-preview');return !c.hidden && c.width>c.height;}")
    c=page.locator("#pdf-preview")
    expect(c).to_be_visible()
    c.scroll_into_view_if_needed()
    box=c.bounding_box()
    c.click(position={"x":box["width"]*.3,"y":box["height"]*.3})
    expect(page.locator("#position")).to_contain_text("Position:")
    show("#kind").select_option("text")
    show("#text").fill("")
    show("#insert").click()
    expect(page.locator("#status")).to_contain_text("Enter text and a size")
    if not BASELINE:
        show("#kind").select_option("image")
        show("#insert").click()
        expect(page.locator("#status")).to_contain_text("Select a PNG or JPG")
    show("#redo").click()
    if BASELINE:
        expect(page.locator("#status")).to_contain_text("Nothing to redo.")
    else:
        page.wait_for_function("() => {const c=document.querySelector('#pdf-preview');return !c.hidden && c.height>c.width;}")
    with page.expect_download() as d:show("#export").click()
    out=folder/"history.pdf"; d.value.save_as(out)
    with fitz.open(out) as pdf:
        assert pdf[0].rotation==(0 if BASELINE else 90),pdf[0].rotation
        assert pdf[1].rotation==0
        assert "Fictional cropped page" in pdf[0].get_text()
    assert not errors,errors
    assert not remote,remote
    browser.close()
    print('REPRODUCED invalid mark erased Redo.' if BASELINE else 'PASS invalid marks preserve Redo and exported rotation.')
