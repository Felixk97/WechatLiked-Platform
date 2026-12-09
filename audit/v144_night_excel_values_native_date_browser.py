"""Actual Excel Studio Save XLSX retains explicit native dates but never infers them from plain text."""
from datetime import datetime
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import openpyxl
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
with TemporaryDirectory(prefix="life-excel-values-date-") as d, sync_playwright() as p:
    folder=Path(d);fixture=folder/"fictional-dates.xlsx"
    book=openpyxl.Workbook();sheet=book.active
    sheet.title="Fictional"
    sheet.append(["Code","Calendar dmy","ISO-like text","Calendar iso","Invalid calendar-looking text"])
    sheet.append(["000137",datetime(2028,2,29),"2028-02-29",datetime(2030,12,7),"2027-02-29"])
    sheet["B2"].number_format="dd/mm/yyyy"
    sheet["D2"].number_format="yyyy-mm-dd"
    sheet["E2"].number_format="dd/mm/yyyy"
    sheet["A2"].number_format="@"
    book.save(fixture);book.close()
    b=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=b.new_context(accept_downloads=True,viewport={"width":1440,"height":980},service_workers="block")
    errors=[];remote=[]
    def intercept(r):
        if r.request.url.startswith((BASE+"/","data:","blob:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",intercept)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)));page.set_default_timeout(12000)
    page.goto(BASE+"/studio/?tool=excel")
    page.get_by_role("button",name="Open",exact=True).wait_for()
    page.locator("#a").set_input_files(str(fixture))
    expect(page.locator("#count")).to_contain_text("1 data rows")
    def cell(address):return page.get_by_label(address,exact=True)
    expect(cell("A2")).to_have_text("000137")
    expect(cell("B2")).to_have_text("29/02/2028")
    expect(cell("C2")).to_have_text("2028-02-29")
    expect(cell("D2")).to_have_text("2030-12-07")
    expect(cell("E2")).to_have_text("2027-02-29")
    with page.expect_download() as got:
        page.get_by_role("button",name="Save XLSX",exact=True).click()
    out=folder/"values-export.xlsx";got.value.save_as(out)
    output=openpyxl.load_workbook(out)
    data=output.active
    for address,native,fmt in [("B2",datetime(2028,2,29),"dd/mm/yyyy"),("D2",datetime(2030,12,7),"yyyy-mm-dd")]:
        actual=data[address]
        assert actual.value==native and actual.data_type=="d" and actual.number_format==fmt,(address,actual.value,actual.data_type,actual.number_format)
    for address,plain in [("A2","000137"),("C2","2028-02-29"),("E2","2027-02-29")]:
        actual=data[address]
        assert actual.value==plain and actual.data_type=="s" and not actual.is_date,(address,actual.value,actual.data_type,actual.number_format)
    output.close()
    assert not remote,remote
    assert not errors,errors
    b.close()
    print("PASS Save XLSX preserves explicit native calendar days and their display formats; leading zeros, unformatted ISO-like text and invalid dates stay text.")

