"""Actual PDF thumbnail navigation preserves keyboard focus without stealing another control's focus."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import fitz
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
with TemporaryDirectory(prefix="life-pdf-thumbnail-focus-") as d,sync_playwright() as p:
    fixture=Path(d)/"fictional.pdf"
    with fitz.open() as doc:
        for i in range(1,5):
            doc.new_page(width=400,height=300).insert_text((35,75),f"Fictional page {i}")
        doc.save(fixture)
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(viewport={"width":1440,"height":960},service_workers="block")
    remote=[];errors=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)));page.set_default_timeout(12000)
    page.add_init_script("""const pdfPost=Worker.prototype.postMessage;Worker.prototype.postMessage=function(msg,...args){
       if(window.holdOnePDFRender&&msg?.action==='GetDocRequest'){window.holdOnePDFRender=false;
         window.resumePDFRender=()=>{delete window.resumePDFRender;pdfPost.call(this,msg,...args)};return;}
       return pdfPost.call(this,msg,...args);
    }""")
    page.goto(BASE+"/studio/?tool=pdf")
    def reveal(selector):
        loc=page.locator(selector);loc.wait_for(state="attached")
        while True:
            ids=loc.evaluate("""el=>{const a=[];for(let x=el.parentElement;x;x=x.parentElement)
                if(x.tagName==='DETAILS'&&!x.open)a.push([...document.querySelectorAll('details')].indexOf(x));
                return a.reverse();}""")
            if not ids:return loc
            page.locator("details").nth(ids[0]).locator(":scope > summary").click()
    reveal("#pdf").set_input_files(fixture)
    expect(page.locator("#status")).to_have_text("PDF ready.")
    page.get_by_text("Page thumbnails & arrangement",exact=True).click()
    def tile(n):return page.get_by_role("button",name=f"Show page {n}",exact=True)
    def nav(n,key):
        x=tile(n);x.focus()
        expect(x).to_be_focused()
        page.keyboard.press(key)
        expect(page.locator("#page-info")).to_have_text(f"Page {n} of 4")
        expect(x).to_have_attribute("aria-current","true")
    tile(4).wait_for()
    nav(2,"Enter")
    expect(tile(2)).to_be_focused()
    page.keyboard.press("Tab")
    expect(page.get_by_role("checkbox",name="Select page 2",exact=True)).to_be_focused()
    page.keyboard.press("Shift+Tab")
    expect(tile(2)).to_be_focused()
    nav(3,"Space")
    expect(tile(3)).to_be_focused()
    # During a real pending preview, deliberately focus another control before the thumbnails return.
    page.evaluate("window.holdOnePDFRender=true")
    tile(4).focus()
    page.keyboard.press("Enter")
    page.wait_for_function("typeof window.resumePDFRender==='function'")
    toolbar=reveal("#page")
    toolbar.focus()
    expect(toolbar).to_be_focused()
    page.evaluate("window.resumePDFRender()")
    expect(tile(4)).to_have_attribute("aria-current","true")
    expect(toolbar).to_be_focused()
    expect(page.locator("#page-info")).to_have_text("Page 4 of 4")
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print("PASS: Enter and Space keep focus on rebuilt thumbnail; tab sequence continues and pending render never steals new focus.")

