"""Actual Excel Studio row deletion preserves unrelated native date, color and bold styling."""
import os
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
import openpyxl
from openpyxl.styles import Font, PatternFill
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
with TemporaryDirectory(prefix="life-excel-delete-row-styles-") as d,sync_playwright() as p:
    tmp=Path(d);fid=tmp/"fictional-styles.xlsx"
    wb=openpyxl.Workbook();sheet=wb.active;sheet.title="Fictional"
    sheet.append(["Identifier","Calendar or status"])
    sheet.append(["Remove this fictional row","Ignore value"])
    sheet.append(["000137",datetime(2028,2,29)])
    sheet.append(["Fictional tail","Unchanged neighbour"])
    for address,color in [("A1","FFD7EBFF"),("A2","FFFFAABB"),("A3","FF99DD88"),("B4","FFFFEE77")]:
        sheet[address].fill=PatternFill("solid",fgColor=color)
    sheet["A1"].font=Font(bold=True)
    sheet["A3"].font=Font(bold=True)
    sheet["B3"].number_format="dd/mm/yyyy"
    wb.save(fid);wb.close()
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":970},service_workers="block")
    errors=[];remote=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    pg=ctx.new_page();pg.on("pageerror",lambda e:errors.append(str(e)));pg.set_default_timeout(12000)
    pg.goto(BASE+"/studio/?tool=excel")
    pg.get_by_role("button",name="Open",exact=True).wait_for()
    pg.locator("#a").set_input_files(fid)
    expect(pg.locator("#count")).to_contain_text("3 data rows")
    def c(address):return pg.get_by_label(address,exact=True)
    def bg(address,color):
        assert c(address).evaluate("n=>getComputedStyle(n).backgroundColor")==color
    def b(name):return pg.get_by_role("button",name=name,exact=True)
    def reveal(selector):
        loc=pg.locator(selector)
        while True:
            ids=loc.evaluate("""el=>{const a=[];for(let x=el.parentElement;x;x=x.parentElement)
                if(x.tagName==='DETAILS'&&!x.open)a.push([...document.querySelectorAll('details')].indexOf(x));return a.reverse();}""")
            if not ids:return loc
            pg.locator("details").nth(ids[0]).locator(":scope > summary").click()
    def do_delete():
        b("Home").click()
        reveal("#delindex").fill("1")
        reveal("#delrow").click()
        expect(pg.locator("#count")).to_contain_text("2 data rows")
    def after_style():
        expect(c("A2")).to_have_text("000137")
        expect(c("B2")).to_have_text("29/02/2028")
        bg("A1","rgb(215, 235, 255)")
        bg("A2","rgb(153, 221, 136)")
        bg("B3","rgb(255, 238, 119)")
    expect(c("B3")).to_have_text("29/02/2028")
    bg("A2","rgb(255, 170, 187)")
    do_delete()
    after_style()
    b("Undo").click()
    expect(pg.locator("#count")).to_contain_text("3 data rows")
    expect(c("A2")).to_have_text("Remove this fictional row")
    expect(c("B3")).to_have_text("29/02/2028")
    bg("A2","rgb(255, 170, 187)")
    bg("A3","rgb(153, 221, 136)")
    bg("B4","rgb(255, 238, 119)")
    b("Redo").click()
    after_style()
    with pg.expect_download() as item:b("Save XLSX").click()
    out=tmp/"styles-after-delete.xlsx";item.value.save_as(out)
    result=openpyxl.load_workbook(out)
    s=result.active
    assert s["A1"].font.bold and s["A1"].fill.fgColor.rgb=="FFD7EBFF"
    assert s["A2"].value=="000137" and s["A2"].data_type=="s" and s["A2"].font.bold and s["A2"].fill.fgColor.rgb=="FF99DD88"
    assert s["B2"].value==datetime(2028,2,29) and s["B2"].data_type=="d" and s["B2"].number_format=="dd/mm/yyyy"
    assert s["B3"].value=="Unchanged neighbour" and s["B3"].fill.fgColor.rgb=="FFFFEE77"
    result.close()
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print("PASS: row delete and redo keep styles and native dates; Undo restores deleted row's styles too.")

