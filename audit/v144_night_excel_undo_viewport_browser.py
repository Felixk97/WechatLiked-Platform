"""Chromium acceptance: Undo/Redo should retain each Excel Studio sheet's visible viewport."""
import json, os
from pathlib import Path
from tempfile import TemporaryDirectory
import openpyxl
from playwright.sync_api import sync_playwright, expect

base=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
with TemporaryDirectory(prefix="excel-undo-window-") as d, sync_playwright() as pw:
    fixture=Path(d)/"fictional.xlsx"
    book=openpyxl.Workbook()
    first=book.active
    first.title="Fictional Main"
    first.append([f"Column {c}" for c in range(1,26)])
    for i in range(1,95):
        first.append([f"Main {i} A"]+[""]*22+[f"Main {i} X",f"Main {i} Y"])
    other=book.create_sheet("Fictional Other")
    other.append([f"Column {c}" for c in range(1,26)])
    for i in range(1,70):
        other.append([f"Other {i} A"]+[""]*22+[f"Other {i} X",f"Other {i} Y"])
    book.save(fixture);book.close()
    driver=pw.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=driver.new_context(viewport={"width":1440,"height":920},service_workers="block")
    external=[];errors=[]
    def route(r):
        if r.request.url.startswith((base+"/","blob:","data:")):r.continue_()
        else:
            external.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page()
    page.set_default_timeout(9000)
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto(base+"/studio/?tool=excel")
    def b(name):return page.get_by_role("button",name=name,exact=True)
    def c(addr):return page.get_by_label(addr,exact=True)
    def jump(addr):
        page.get_by_label("Go to cell address").fill(addr)
        b("Go to cell").click()
        expect(c(addr)).to_be_visible()
    def edit(addr,value):
        c(addr).fill(value)
        c(addr).press("Enter")
        expect(c(addr)).to_have_text(value)
    def render_window():
        return page.locator("#preview [data-sheet-row]").evaluate_all("(e)=>e.map(r=>Number(r.dataset.sheetRow)).filter(n=>n>0)")
    b("Open").wait_for()
    page.locator("#a").set_input_files(str(fixture))
    expect(page.locator("#count")).to_contain_text("94 data rows",timeout=30000)
    jump("X87")
    initial=render_window()
    assert initial and min(initial)>=60,initial
    expect(c("X87")).to_have_text("Main 86 X")
    edit("X87","Edited main")
    b("Undo").click()
    expect(page.locator("#status")).to_contain_text("Last operation undone.")
    assert render_window()==initial,("Undo unexpectedly changed row window",render_window(),initial)
    expect(c("X87")).to_have_text("Main 86 X")
    b("Redo").click()
    assert render_window()==initial,("Redo unexpectedly changed row window",render_window(),initial)
    expect(c("X87")).to_have_text("Edited main")
    b("Fictional Other").click()
    jump("X44")
    other_window=render_window()
    edit("X44","Edited other")
    b("Fictional Main").click()
    assert render_window()==initial
    expect(c("X87")).to_have_text("Edited main")
    b("Undo").click()
    expect(c("X87")).to_have_text("Main 86 X")
    b("Fictional Other").click()
    assert render_window()==other_window
    expect(c("X44")).to_have_text("Edited other")
    b("Undo").click()
    expect(c("X44")).to_have_text("Other 43 X")
    b("Redo").click()
    expect(c("X44")).to_have_text("Edited other")
    # Navigate beyond the bottom after adding the first row of a fresh 30-row window.
    # Current initial 70 total rows. Add through row 92, the first row of the fourth data window; then Undo removes that window.
    b("Home").click()
    for _ in range(22):
        b("Add row").click()
    new_window=render_window()
    assert min(new_window)==91,new_window
    b("Undo").click()
    clamped=render_window()
    assert min(clamped)==61,clamped
    expect(page.locator("#status")).to_contain_text("Last operation undone.")
    assert not external,external
    assert not errors,errors
    driver.close()
    print(json.dumps({"status":"PASS","mainWindowStart":min(initial),"otherWindowStart":min(other_window),"structuralUndoClampedStart":min(clamped)}))

