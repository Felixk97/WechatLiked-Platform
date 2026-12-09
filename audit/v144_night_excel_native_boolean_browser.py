"""Actual Excel Studio: native XLSX boolean flags are not confused with words 'true'/'false'."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import openpyxl
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
with TemporaryDirectory(prefix="life-excel-native-bool-") as d,sync_playwright() as p:
    root=Path(d);fixture=root/"fictional-flags.xlsx"
    source=openpyxl.Workbook();s=source.active;s.title="Fictional"
    s.append(["Native flag","Literal flag","Fictional code","Formula result"])
    s.append([True,"true","000137"])
    s.append([False,"false","001245"])
    source.save(fixture);source.close()
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":960},service_workers="block")
    external=[];errors=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            external.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)));page.set_default_timeout(10000)
    page.goto(BASE+"/studio/?tool=excel")
    page.locator("#auto-clean").uncheck()
    page.get_by_role("button",name="Open",exact=True).wait_for()
    page.locator("#a").set_input_files(fixture)
    expect(page.locator("#count")).to_contain_text("2 data rows")
    def cell(address):return page.get_by_label(address,exact=True)
    expect(cell("A2")).to_have_text("true")
    expect(cell("A3")).to_have_text("false")
    expect(cell("B2")).to_have_text("true")
    expect(cell("B3")).to_have_text("false")
    for addr,formula,expected in [("D2","=IF(A2,42,17)","42"),("D3","=IF(A3,42,17)","17")]:
        cell(addr).fill(formula);cell(addr).press("Enter")
        expect(cell(addr)).to_have_text(expected)
    for button,kind in [("Save XLSX","values"),("Save formulas","formulas")]:
        if kind=="formulas":page.once("dialog",lambda d:d.accept())
        with page.expect_download() as result:
            page.get_by_role("button",name=button,exact=True).click()
        output=root/(kind+".xlsx");result.value.save_as(output)
        native=openpyxl.load_workbook(output)
        ws=native.active
        assert ws["A2"].value is True and ws["A3"].value is False,(ws["A2"].value,ws["A3"].value)
        assert ws["A2"].data_type==ws["A3"].data_type=="b"
        assert ws["B2"].value=="true" and ws["B3"].value=="false" and ws["B2"].data_type==ws["B3"].data_type=="s"
        assert ws["C2"].value=="000137" and ws["C3"].value=="001245" and ws["C2"].data_type=="s"
        if kind=="formulas":
            assert ws["D2"].value=="=IF(A2,42,17)" and ws["D3"].value=="=IF(A3,42,17)"
            cached=openpyxl.load_workbook(output,data_only=True);v=cached.active
            assert v["D2"].value==42 and v["D3"].value==17
            cached.close()
        else:
            assert ws["D2"].value==42 and ws["D3"].value==17
        native.close()
    assert not errors,errors
    assert not external,external
    browser.close()
    print("PASS native TRUE/FALSE preserved in both XLSX export paths without coercing literal text/code or breaking formulas.")

