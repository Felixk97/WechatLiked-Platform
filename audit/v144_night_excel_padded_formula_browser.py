"""Actual Excel Studio formulas keep zero-padded identifiers text and export matching XLSX caches."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import openpyxl
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
with TemporaryDirectory(prefix="life-formula-padded-") as d,sync_playwright() as p:
    fixture=Path(d)/"fictional.xlsx"
    input_book=openpyxl.Workbook()
    source=input_book.active;source.title="Fictional"
    source.append(["Fictional code","Fictional amount","Length","Combined","Exact","Code sum","Explicit arithmetic","Normal sum"])
    source.append(["000137",5])
    source.append(["001245",7])
    source["A2"].number_format=source["A3"].number_format="@"
    input_book.save(fixture);input_book.close()
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":980},service_workers="block")
    remote=[];errors=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    pg=ctx.new_page();pg.on("pageerror",lambda e:errors.append(str(e)));pg.set_default_timeout(10000)
    pg.goto(BASE+"/studio/?tool=excel")
    pg.get_by_role("button",name="Open",exact=True).wait_for()
    pg.locator("#a").set_input_files(fixture)
    expect(pg.locator("#count")).to_contain_text("2 data rows")
    def cell(addr):return pg.get_by_label(addr,exact=True)
    expect(cell("A2")).to_have_text("000137")
    expect(cell("A3")).to_have_text("001245")
    checks={
       "C2":("=LEN(A2)",6),
       "D2":('="ABC"&A2',"ABC000137"),
       "E2":('=IF(A2="000137","Match","No")',"Match"),
       "F2":("=SUM(A2:A3)",0),
       "G2":("=A2+1",138),
       "H2":("=SUM(B2:B3)",12)
    }
    for addr,(formula,result) in checks.items():
        cell(addr).fill(formula)
        cell(addr).press("Enter")
        expect(cell(addr)).to_have_text(str(result))
    pg.once("dialog",lambda d:d.accept())
    with pg.expect_download() as received:
        pg.get_by_role("button",name="Save formulas",exact=True).click()
    file=Path(d)/"saved-formulas.xlsx";received.value.save_as(file)
    formulas=openpyxl.load_workbook(file)
    cache=openpyxl.load_workbook(file,data_only=True)
    f=formulas["Fictional"];v=cache["Fictional"]
    assert f["A2"].data_type==f["A3"].data_type=="s"
    assert f["A2"].value=="000137" and f["A3"].value=="001245"
    for address,(formula,result) in checks.items():
        assert f[address].value==formula,(address,f[address].value,formula)
        assert v[address].value==result,(address,v[address].value,result)
    formulas.close();cache.close()
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print("PASS: Excel text formulas preserve padded identifiers; ordinary arithmetic and saved XLSX formula caches remain correct.")

