"""Actual Excel Studio: Save actions never silently omit a newer pending formula-bar value."""
import csv, os
from pathlib import Path
from tempfile import TemporaryDirectory
import openpyxl
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
BASELINE=os.getenv("LIFECARE_PENDING_BASELINE")=="1"
with TemporaryDirectory(prefix="life-excel-pending-save-") as d,sync_playwright() as p:
    root=Path(d)
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":970},service_workers="block")
    remote=[];errors=[];downloads=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("download",lambda d:downloads.append(d.suggested_filename))
    page.set_default_timeout(10000)
    page.goto(BASE+"/studio/?tool=excel")
    def b(name):return page.get_by_role("button",name=name,exact=True)
    def c(a):return page.get_by_label(a,exact=True)
    def exported(button,filename):
        with page.expect_download() as result:b(button).click()
        out=root/filename;result.value.save_as(out)
        return out
    b("New").click()
    c("A2").fill("Fictional old committed value")
    c("A2").press("Enter")
    c("A2").click()
    formula=page.get_by_label("Selected cell value or formula",exact=True)
    formula.fill("Fictional new unsaved value")
    if BASELINE:
        out=exported("Save XLSX","historical.xlsx")
        w=openpyxl.load_workbook(out)
        assert w.active["A2"].value=="Fictional old committed value"
        expect(formula).to_have_value("Fictional new unsaved value")
        w.close();browser.close()
        print("REPRODUCED: saved workbook has old committed value while formula bar is visibly newer.")
    else:
        for button in ["Save XLSX","Save CSV","Save formulas"]:
            b(button).click()
            expect(page.locator("#status")).to_contain_text("Apply or cancel the pending cell edit before exporting.")
            expect(formula).to_have_value("Fictional new unsaved value")
            assert not downloads,downloads
        formula.press("Enter")
        expect(c("A2")).to_have_text("Fictional new unsaved value")
        out=exported("Save XLSX","after-apply.xlsx")
        w=openpyxl.load_workbook(out);assert w.active["A2"].value=="Fictional new unsaved value";w.close()
        c("A2").click();formula.fill("Fictional discarded text")
        formula.press("Escape")
        expect(formula).to_have_value("Fictional new unsaved value")
        out=exported("Save CSV","after-cancel.csv")
        with out.open(encoding="utf-8-sig",newline="") as file:
            lines=list(csv.reader(file));assert lines[1][0]=="Fictional new unsaved value",lines[:2]
        c("A2").click();formula.fill("=6*7");formula.press("Enter")
        expect(c("A2")).to_have_text("42")
        page.once("dialog",lambda d:d.accept())
        out=exported("Save formulas","after-formula.xlsx")
        w=openpyxl.load_workbook(out);assert w.active["A2"].value=="=6*7";w.close()
        w=openpyxl.load_workbook(out,data_only=True);assert w.active["A2"].value==42;w.close()
        assert not remote,remote
        assert not errors,errors
        browser.close()
        print("PASS: no stale export while formula-bar edits are pending; explicit Apply/Escape and all three exports work.")
