"""Actual PDF Studio: a mark stays where clicked on nonzero-origin CropBox."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import fitz
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
BASELINE=os.getenv("LIFECARE_PDF_CROP_POINT_BASELINE")=="1"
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
    show("#kind").select_option("box")
    show("#mark-width").fill("34")
    show("#mark-height").fill("22")
    def place_mark():
        c=page.locator("#pdf-preview");expect(c).to_be_visible();c.scroll_into_view_if_needed()
        box=c.bounding_box()
        c.click(position={"x":box["width"]*.25,"y":box["height"]*.25})
        expect(page.locator("#position")).to_contain_text("Position:")
        show("#insert").click()
        expect(page.locator("#status")).to_have_text("Mark added.")
    place_mark()
    show("#next").click()
    expect(page.locator("#page-info")).to_have_text("Page 2 of 2")
    place_mark()
    with page.expect_download() as d:show("#export").click()
    out=folder/"marked.pdf";d.value.save_as(out)
    with fitz.open(out) as marked:
        assert marked[0].cropbox==fitz.Rect(90,40,350,240)
        def first_draw(page_num):
            rendered=marked[page_num]
            rects=[x["rect"] for x in rendered.get_drawings()]
            assert len(rects)==1,rects
            return list(rects[0])
        crop=first_draw(0);full=first_draw(1)
        expected_full=[100,75,134,97]
        expected_cropped=[65,50,99,72]
        assert max(abs(a-b) for a,b in zip(full,expected_full))<2,(full,expected_full)
        if BASELINE:
            assert max(abs(a-b) for a,b in zip(crop,expected_cropped))>10,(crop,expected_cropped)
            print("REPRODUCED cropped mark displacement:",crop,"expected",expected_cropped)
        else:
            assert max(abs(a-b) for a,b in zip(crop,expected_cropped))<2,(crop,expected_cropped)
            print("PASS cropped and full-media annotation matches physical click:",crop,full)
    assert not errors,errors
    assert not remote,remote
    browser.close()
