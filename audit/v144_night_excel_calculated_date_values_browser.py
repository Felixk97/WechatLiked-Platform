"""Actual Excel Studio: Save XLSX keeps clearly formatted calculated calendar days as native values."""
from datetime import datetime
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import openpyxl
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
with TemporaryDirectory(prefix="life-excel-calculated-date-") as d, sync_playwright() as p:
    root=Path(d);source=root/"fictional-calculated.xlsx"
    w=openpyxl.Workbook();ws=w.active;ws.title="Fictional"
    ws.append(["Formatted calendar","Plain serial","Fractional serial","ISO-like text","Imported native date"])
    ws.append([None,None,None,"2028-02-29",datetime(2030,12,7)])
    ws["E2"].number_format="yyyy-mm-dd"
    w.save(source);w.close()
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":960},service_workers="block")
    errors=[];remote=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)));page.set_default_timeout(10000)
    page.goto(BASE+"/studio/?tool=excel")
    page.get_by_role("button",name="Open",exact=True).wait_for()
    page.locator("#a").set_input_files(source)
    expect(page.locator("#count")).to_contain_text("1 data rows")
    def cell(addr):return page.get_by_label(addr,exact=True)
    def set_formula(addr,formula):
        cell(addr).fill(formula)
        cell(addr).press("Enter")
    for addr,formula in [("A2","=DATE(2028,2,29)"),("B2","=DATE(2028,2,29)"),("C2","=DATE(2028,2,29)+0.5")]:set_formula(addr,formula)
    fmt=page.get_by_label("Export number format",exact=True)
    for addr in ("A2","C2"):
        cell(addr).click()
        fmt.select_option("dd/mm/yyyy")
    expect(cell("A2")).to_have_text("29/02/2028")
    expect(cell("B2")).to_have_text("46812")
    expect(cell("C2")).to_have_text("46812.5")
    expect(cell("D2")).to_have_text("2028-02-29")
    expect(cell("E2")).to_have_text("2030-12-07")
    def export(button,name):
        with page.expect_download() as d:page.get_by_role("button",name=button,exact=True).click()
        out=root/name;d.value.save_as(out)
        return out
    vals=export("Save XLSX","values.xlsx")
    page.once("dialog",lambda x:x.accept())
    live=export("Save formulas","formulas.xlsx")
    for path in (vals,live):
        book=openpyxl.load_workbook(path,data_only=True);sheet=book.active
        assert sheet["A2"].value==datetime(2028,2,29) and sheet["A2"].data_type=="d" and sheet["A2"].number_format=="dd/mm/yyyy",(
            path.name,sheet["A2"].value,sheet["A2"].data_type,sheet["A2"].number_format)
        assert sheet["B2"].value==46812 and sheet["B2"].data_type=="n"
        assert sheet["C2"].value==46812.5 and sheet["C2"].data_type=="n"
        assert sheet["D2"].value=="2028-02-29" and sheet["D2"].data_type=="s"
        assert sheet["E2"].value==datetime(2030,12,7) and sheet["E2"].number_format=="yyyy-mm-dd"
        book.close()
    valbook=openpyxl.load_workbook(vals,data_only=False);assert valbook.active["A2"].data_type=="d";valbook.close()
    formula=openpyxl.load_workbook(live,data_only=False)
    assert formula.active["A2"].value=="=DATE(2028,2,29)" and formula.active["C2"].value=="=DATE(2028,2,29)+0.5"
    formula.close()
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print("PASS Save XLSX and live formula cache preserve explicitly formatted calculated dates; other formula numbers and literal text unaffected.")
