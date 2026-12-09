"""Actual PDF Studio form controls follow current document and do not display stale fields."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import fitz
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
BEFORE="Fictional initial value 4217"
AFTER="Fictional edited value 7532"
with TemporaryDirectory(prefix="life-pdf-forms-history-") as d,sync_playwright() as p:
    folder=Path(d);first=folder/"fictional-form.pdf";second=folder/"fictional-replacement.pdf"
    with fitz.open() as doc:
        pg=doc.new_page(width=400,height=300)
        pg.insert_text((40,65),"Synthetic form")
        field=fitz.Widget();field.field_type=fitz.PDF_WIDGET_TYPE_TEXT;field.field_name="FictionalCode"
        field.field_value=BEFORE;field.rect=fitz.Rect(45,90,365,126);field.text_font="Helv";field.text_fontsize=11
        pg.add_widget(field);doc.save(first)
    with fitz.open() as doc:
        doc.new_page(width=400,height=300).insert_text((40,65),"Synthetic replacement has no fields")
        doc.save(second)
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":980},service_workers="block")
    external=[];errors=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            external.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)));page.set_default_timeout(11000)
    page.add_init_script("""const original=Worker.prototype.postMessage;Worker.prototype.postMessage=function(msg,...rest){
        if(window.rejectFictionalPDF&&msg?.action==='GetDocRequest'){window.rejectFictionalPDF=false;throw Error('Fictional form replacement preview failed');}
        return original.call(this,msg,...rest)
    }""")
    page.goto(BASE+"/studio/?tool=pdf")
    def show(sel):
        loc=page.locator(sel);loc.wait_for(state="attached")
        while True:
            ids=loc.evaluate("""el=>{const a=[];for(let n=el.parentElement;n;n=n.parentElement)
                if(n.tagName==='DETAILS'&&!n.open)a.push([...document.querySelectorAll('details')].indexOf(n));
                return a.reverse()}""")
            if not ids:return loc
            page.locator("details").nth(ids[0]).locator(":scope > summary").click()
    def click(sel):show(sel).click()
    def setpdf(path):
        show("#pdf").set_input_files(path)
        expect(page.locator("#status")).to_have_text("PDF ready.")
    def exported(name,wanted):
        with page.expect_download() as result:click("#export")
        x=folder/name;result.value.save_as(x)
        with fitz.open(x) as doc:
            pg=doc[0]
            values=[(f.field_name,f.field_value) for f in (pg.widgets() or [])]
            assert values==wanted,(name,values,wanted)
    def blank():
        expect(page.locator("#form-field option")).to_have_count(0)
        expect(page.locator("#form-value")).to_have_value("")
        expect(page.locator("#field-hint")).to_have_text("")
    page.locator("#auto-clean").uncheck()
    setpdf(first)
    click("#list-fields")
    expect(show("#form-field")).to_have_value("FictionalCode")
    expect(show("#form-value")).to_have_value(BEFORE)
    show("#form-value").fill(AFTER)
    click("#set-field")
    expect(page.locator("#status")).to_have_text("Field updated.")
    click("#undo")
    expect(show("#undo")).to_be_enabled()
    expect(show("#form-field")).to_have_value("FictionalCode")
    expect(show("#form-value")).to_have_value(BEFORE)
    exported("undo.pdf",[("FictionalCode",BEFORE)])
    click("#redo")
    expect(show("#redo")).to_be_enabled()
    expect(show("#form-value")).to_have_value(AFTER)
    page.evaluate("window.rejectFictionalPDF=true")
    page.once("dialog",lambda d:d.accept())
    show("#pdf").set_input_files(second)
    expect(page.locator("#status")).to_contain_text("Fictional form replacement preview failed")
    expect(show("#form-field")).to_have_value("FictionalCode")
    expect(show("#form-value")).to_have_value(AFTER)
    exported("redo-after-failure.pdf",[("FictionalCode",AFTER)])
    page.once("dialog",lambda d:d.accept())
    click("#flatten")
    expect(page.locator("#status")).to_have_text("Form flattened.")
    blank()
    exported("flattened.pdf",[])
    click("#undo")
    expect(show("#undo")).to_be_enabled()
    click("#list-fields")
    expect(show("#form-value")).to_have_value(AFTER)
    page.once("dialog",lambda d:d.accept())
    setpdf(second)
    blank()
    exported("replacement.pdf",[])
    setpdf(first)
    click("#list-fields")
    expect(show("#form-value")).to_have_value(BEFORE)
    click("#clear-pdf")
    expect(page.locator("#page-info")).to_have_text("Choose a PDF.")
    blank()
    assert not external,external
    assert not errors,errors
    browser.close()
    print("PASS: AcroForm controls match PDF widget values after Undo, Redo and failed replacement; successful flatten/replacement clear old values.")

