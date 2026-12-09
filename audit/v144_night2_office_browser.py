"""Night 2: actual Word and Excel Studio exports read in independent applications."""
import json, os, re, shutil, subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import fitz, openpyxl
from playwright.sync_api import sync_playwright, expect

base=os.environ.get("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
office=os.environ.get("LIFECARE_SOFFICE") or shutil.which("soffice")
assert office, "LibreOffice headless (soffice) is required"
word_ns={"w":"http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
def w(name): return "{"+word_ns["w"]+"}"+name
def exported(page, button, output, confirm=None):
    dialogs=[]
    if confirm:
        def accept(d):
            dialogs.append(d.message)
            d.accept() if confirm in d.message else d.dismiss()
        page.once("dialog",accept)
    with page.expect_download(timeout=30000) as event:
        button.click()
    assert not confirm or len(dialogs)==1,dialogs
    assert event.value.failure() is None
    event.value.save_as(output)
    assert output.stat().st_size>0
def convert(source, target, profile, format):
    target.mkdir()
    result=subprocess.run([office,"-env:UserInstallation="+profile.as_uri(),"--headless","--convert-to",format,"--outdir",str(target),str(source)],capture_output=True,text=True,timeout=80)
    out=target/(source.stem+"."+format.split(":")[0])
    assert result.returncode==0 and out.is_file() and out.stat().st_size,(result.returncode,result.stdout,result.stderr)
    return out
def plain(text):return " ".join(text.split())

with TemporaryDirectory(prefix="life-office-") as d, sync_playwright() as pw:
    tmp=Path(d)
    data={"word":{},"excel":{}}
    browser=pw.chromium.launch(executable_path=os.environ.get("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":1050},service_workers="block")
    external=[]; errors=[]
    def route(r):
        if r.request.url.startswith((base+"/","blob:","data:")): r.continue_()
        else:
            external.append(r.request.url)
            r.abort()
    ctx.route("**/*",route)
    def studio(tool):
        page=ctx.new_page()
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.set_default_timeout(15000)
        page.goto(base+"/studio/?tool="+tool)
        return page
    word=studio("word")
    word.locator("#body").fill("# Opening section\nOpening body marker A1496.\n[[PAGE BREAK]]\n## Second section\nSecond body marker B7261.\n[[PAGE BREAK]]\n### Final section\nFinal body marker C3852.")
    word.locator("#auto-clean").uncheck()
    word.get_by_text("Templates & contents",exact=True).click()
    word.locator("#word-page-breaks").check()
    word.get_by_text("Headers, footers & page numbers",exact=True).click()
    word.locator("#word-header-text").fill("Fictional running header")
    word.locator("#word-footer-text").fill("Fictional footer")
    word.locator("#word-page-number").check()
    button=word.get_by_role("button",name="Download DOCX",exact=True)
    regular=tmp/"regular.docx"
    exported(word,button,regular)
    word.locator("#word-toc").check()
    toc=tmp/"toc.docx"
    exported(word,button,toc)
    word.close()
    for path, has_toc in [(regular,False),(toc,True)]:
        with ZipFile(path) as z:
            assert z.testzip() is None
            document=ET.fromstring(z.read("word/document.xml"))
            assert len([e for e in document.findall(".//w:br",word_ns) if e.get(w("type"))=="page"])==2
            assert b"Fictional running header" in z.read("word/header1.xml")
            assert b"PAGE" in z.read("word/footer1.xml")
            if has_toc:
                assert document.find(".//w:instrText",word_ns).text==r' TOC \o "1-3" \h \z \u '
                assert ET.fromstring(z.read("word/settings.xml")).find("w:updateFields",word_ns).get(w("val"))=="true"
                assert [e.get(w("val")) for e in document.findall(".//w:pStyle",word_ns)]==["Heading1","Heading2","Heading3"]
        pdf=convert(path,tmp/(path.stem+"-render"),tmp/("lo-"+path.stem),"pdf")
        raw=subprocess.run(["pdftotext","-layout",str(pdf),"-"],capture_output=True,text=True,check=True,timeout=25).stdout
        textpages=[t for t in raw.split("\f") if t.strip()]
        with fitz.open(pdf) as doc:
            pages=len(doc)
            assert pages==len(textpages)>=3,(path.name,pages,len(textpages))
            if not has_toc: assert pages==3,pages
            for page in doc:
                pix=page.get_pixmap(matrix=fitz.Matrix(0.5,0.5),colorspace=fitz.csGRAY,alpha=False)
                assert min(pix.samples)<120,"Blank rendered page"
        markers=["Opening body marker A1496.","Second body marker B7261.","Final body marker C3852."]
        marker_pages=[]
        for marker in markers:
            found=[i for i,x in enumerate(textpages) if marker in plain(x)]
            assert len(found)==1,(path.name,marker,textpages)
            idx=found[0]
            marker_pages.append(idx+1)
            assert "Fictional running header" in plain(textpages[idx]),textpages[idx]
            assert re.search(r"Fictional footer\s*·\s*Page\s+"+str(idx+1)+r"\b",textpages[idx]),textpages[idx]
        assert marker_pages==list(range(marker_pages[0],marker_pages[0]+3)),marker_pages
        data["word"][path.stem]={"pages":pages,"bodyMarkerPages":marker_pages,"visualRenderNonblank":True,
            "embeddedTOCField":has_toc,"renderedTOCHeading":("Contents" in plain(raw)) if has_toc else None}
    excel=studio("excel")
    excel.locator("#auto-clean").uncheck()
    excel.get_by_role("button",name="New",exact=True).click()
    def write(address,value):
        c=excel.get_by_label(address,exact=True)
        c.fill(value)
        c.press("Enter")
    write("A2","000137")
    write("B2","17")
    excel.get_by_role("button",name="Duplicate sheet",exact=True).click()
    write("C2","=Sheet1!B2*3")
    expect(excel.get_by_label("C2",exact=True)).to_have_text("51")
    book=tmp/"workbook.xlsx"
    exported(excel,excel.get_by_role("button",name="Save formulas",exact=True),book,"Export all working worksheets")
    excel.close()
    with ZipFile(book) as z: assert z.testzip() is None
    reopened=convert(book,tmp/"reopened",tmp/"lo-calc","xlsx:Calc MS Excel 2007 XML")
    for path in [book,reopened]:
        calc=openpyxl.load_workbook(path,data_only=False)
        values=openpyxl.load_workbook(path,data_only=True)
        assert calc.sheetnames==values.sheetnames==["Sheet1","Sheet1 Copy"],calc.sheetnames
        assert calc["Sheet1"]["A2"].value=="000137" and calc["Sheet1"]["A2"].data_type=="s"
        assert calc["Sheet1"]["B2"].value==17
        formula=calc["Sheet1 Copy"]["C2"].value
        assert formula.replace("'","")=="=Sheet1!B2*3",formula
        assert values["Sheet1 Copy"]["C2"].value==51
        calc.close()
        values.close()
    data["excel"]={"sheets":2,"leadingZerosPreserved":True,"crossSheetFormulaPreserved":True,"formulaCachedValue":51,"libreOfficeSaveReopen":True}
    assert not external,external
    assert not errors,errors
    browser.close()
    print(json.dumps(data,indent=2))
