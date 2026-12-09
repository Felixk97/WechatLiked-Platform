import os
from pathlib import Path
from tempfile import TemporaryDirectory
import openpyxl
from playwright.sync_api import sync_playwright, expect

base=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
with TemporaryDirectory(prefix="life-row-layout-") as d, sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":1050},service_workers="block")
    remote=[];errors=[]
    def intercept(r):
        if r.request.url.startswith((base+"/","blob:","data:")): r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",intercept)
    page=ctx.new_page()
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.set_default_timeout(10000)
    page.goto(base+"/studio/?tool=excel")
    page.locator("#auto-clean").uncheck()
    page.get_by_role("button",name="New",exact=True).click()
    def reveal(selector):
        loc=page.locator(selector)
        loc.wait_for(state="attached")
        while True:
            ids=loc.evaluate("""el=>{const a=[];for(let x=el.parentElement;x;x=x.parentElement)
                if(x.tagName==='DETAILS'&&!x.open)a.push([...document.querySelectorAll('details')].indexOf(x));
                return a.reverse();}""")
            if not ids:return loc
            page.locator("details").nth(ids[0]).locator(":scope > summary").click()
    def cell(address):
        return page.get_by_label(address,exact=True)
    def put(address,value):
        c=cell(address);c.fill(value);c.press("Enter");expect(c).to_have_text(value)
    def expect_height(address,pt):
        assert cell(address).evaluate("(c)=>c.closest('tr').style.height")==f"{pt}pt"
    def merge(address):
        field=reveal('[aria-label="Merge layout range"]')
        field.fill(address)
        page.get_by_role("button",name="Merge for XLSX export",exact=True).click()
        expect(page.get_by_role("button",name="Unmerge "+address,exact=True)).to_be_visible()
    def button(name):
        return page.get_by_role("button",name=name,exact=True)
    def marks(on_address,off_address):
        reveal('[aria-label="Merge layout range"]')
        expect(button("Unmerge "+on_address)).to_be_visible()
        expect(button("Unmerge "+off_address)).to_have_count(0)
    put("A2","Delete this fictional row")
    put("A3","Fictional merged label")
    put("B4","Fictional independent neighbour")
    reveal('[aria-label="First row"]').fill("3")
    page.get_by_label("Last row",exact=True).fill("3")
    page.get_by_label("Height (pt)",exact=True).fill("48")
    button("Apply row height").click()
    expect_height("A3",48)
    merge("A3:B3")
    # A separate sheet and independent history remain untouched.
    button("+").click()
    put("A2","Separate fictional tab")
    button("Sheet1").click()
    button("Home").click()
    reveal("#delindex").fill("1")
    reveal("#delrow").click()
    expect(cell("A2")).to_have_text("Fictional merged label")
    expect(cell("B3")).to_have_text("Fictional independent neighbour")
    marks("A2:B2","A3:B3")
    expect_height("A2",48)
    button("Sheet2").click()
    expect(cell("A2")).to_have_text("Separate fictional tab")
    button("Undo").click()
    expect(cell("A2")).to_have_text("")
    button("Redo").click()
    expect(cell("A2")).to_have_text("Separate fictional tab")
    button("Sheet1").click()
    button("Undo").click()
    expect(cell("A2")).to_have_text("Delete this fictional row")
    expect(cell("B4")).to_have_text("Fictional independent neighbour")
    marks("A3:B3","A2:B2");expect_height("A3",48)
    button("Redo").click()
    marks("A2:B2","A3:B3");expect_height("A2",48)
    expect(cell("B3")).to_have_text("Fictional independent neighbour")
    with page.expect_download() as result: reveal("#xlsx").click()
    out=Path(d)/"shifted.xlsx";result.value.save_as(out)
    with open(out,"rb") as handle:
        book=openpyxl.load_workbook(handle)
        sheet=book.active
        assert {str(r) for r in sheet.merged_cells.ranges}=={"A2:B2"}
        assert sheet.row_dimensions[2].height==48
        assert sheet["B3"].value=="Fictional independent neighbour"
        book.close()
    # Removing the merged row should drop the layout, not merge the next row.
    reveal("#delindex").fill("1")
    reveal("#delrow").click()
    expect(page.locator("#status")).to_contain_text("Merge layouts on the deleted row cleared: 1.")
    expect(cell("B2")).to_have_text("Fictional independent neighbour")
    expect(button("Unmerge A2:B2")).to_have_count(0)
    button("Undo").click()
    marks("A2:B2","A3:B3");expect_height("A2",48)
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print("PASS: row deletion remapped merges and row height, preserved neighbour and separate sheet, exported XLSX, and supported undo/redo.")
