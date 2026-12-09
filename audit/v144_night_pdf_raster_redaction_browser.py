"""Real PDF Studio redaction verification using only fictional input."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256
import fitz
from playwright.sync_api import sync_playwright

BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
with TemporaryDirectory(prefix="life-raster-") as d,sync_playwright() as p:
    root=Path(d);fixture=root/"fictitious.pdf"
    source=fitz.open()
    first=source.new_page(width=400,height=300)
    first.insert_text((60,105),"FICTITIOUS MASKED VALUE 80426",fontsize=13)
    first.insert_text((60,175),"Fictional retained visual line",fontsize=13)
    first.insert_link({"kind":fitz.LINK_URI,"from":fitz.Rect(45,170,230,185),"uri":"https://example.invalid/"})
    second=source.new_page(width=400,height=300)
    second.insert_text((60,105),"Another fictional page",fontsize=13)
    source.set_metadata({"title":"Fictional private metadata 99761"})
    source.embfile_add("synthetic-note.txt",b"fictional attachment 18429")
    source.save(fixture);source.close()
    original=sha256(fixture.read_bytes()).hexdigest()
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox"])
    context=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":1050},service_workers="block")
    page=context.new_page()
    page.set_default_timeout(12000)
    requests=[];errors=[]
    def route_request(route):
        if route.request.url.startswith((BASE+"/","blob:","data:")):
            route.continue_()
        else:
            requests.append(route.request.url)
            route.abort()
    context.route("**/*",route_request)
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto(BASE+"/studio/?tool=pdf")
    def reveal(selector):
        loc=page.locator(selector)
        loc.wait_for(state="attached")
        # Click only closed ancestor disclosures, outermost first.
        while True:
            ids=loc.evaluate("""el=>{const a=[];for(let n=el.parentElement;n;n=n.parentElement)
              if(n.tagName==='DETAILS'&&!n.open)a.push([...document.querySelectorAll('details')].indexOf(n));
              return a.reverse();}""")
            if not ids:break
            page.locator("details").nth(ids[0]).locator(":scope > summary").click()
        return loc
    page.locator("#auto-clean").uncheck()
    reveal("#pdf").set_input_files(fixture)
    preview=page.locator("#pdf-preview")
    preview.wait_for()
    assert "Page 1 of 2" in page.locator("#page-info").inner_text()
    reveal("#mark-width").fill("250")
    reveal("#mark-height").fill("50")
    preview.scroll_into_view_if_needed()
    box=preview.bounding_box()
    preview.click(position={"x":box["width"]*45/400,"y":box["height"]*76/300})
    reveal("#redact-add").click()
    assert "1 marked areas" in page.locator("#redaction-count").inner_text()
    sent=[]
    page.on("download",lambda event:sent.append(event.suggested_filename))
    reveal("#export").click()
    page.get_by_text("Queued redactions require image-only raster export.",exact=False).wait_for()
    reveal("#raster-pages").fill("1")
    reveal("#raster-export").click()
    page.get_by_text("Rasterize all pages when redaction marks are queued.",exact=True).wait_for()
    assert sent==[],sent
    reveal("#raster-pages").fill("")
    page.once("dialog",lambda d:d.accept())
    with page.expect_download() as result: reveal("#raster-export").click()
    output=root/"raster-redacted.pdf";result.value.save_as(output)
    assert len(sent)==1,sent
    assert sha256(fixture.read_bytes()).hexdigest()==original
    unchanged=fitz.open(fixture)
    assert "FICTITIOUS MASKED VALUE 80426" in unchanged[0].get_text()
    assert "synthetic-note.txt" in unchanged.embfile_names()
    assert unchanged[0].get_links()
    unchanged.close()
    redacted=fitz.open(output)
    assert len(redacted)==2
    assert not redacted.embfile_names()
    assert "Fictional private metadata 99761" not in str(redacted.metadata)
    for pg in redacted:
        assert not pg.get_text().strip()
        assert not pg.get_links() and not list(pg.widgets() or [])
        assert pg.get_images(full=True)
    pix=redacted[0].get_pixmap(alpha=False)
    def pixel(x,y):return pix.pixel(x,y)[:3]
    assert max(pixel(170,96))<10
    assert min(pixel(330,96))>240
    assert max(pixel(170,130))-min(pixel(170,130))<5
    redacted.close()
    assert not requests,requests
    assert not errors,errors
    browser.close()
    print("PASS actual PDF Studio: ordinary export and partial raster blocked; full raster preserves page count, masks pixels and contains no selectable text, links, metadata or attachment from synthetic original.")
