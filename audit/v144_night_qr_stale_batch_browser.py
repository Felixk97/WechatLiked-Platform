"""Actual QR & Barcode Studio: changing batch inputs cannot silently print/export previous labels."""
from io import BytesIO
import os, subprocess
from pathlib import Path
from zipfile import ZipFile
from PIL import Image
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":980},service_workers="block")
    remote=[];errors=[];downloads=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.set_default_timeout(10000)
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("download",lambda d:downloads.append(d.suggested_filename))
    page.add_init_script("""window.batchPrints=[];window.print=()=>{const el=document.getElementById('label-sheet');
      batchPrints.push({labels:[...el.querySelectorAll('small')].map(n=>n.textContent),
      width:el.style.getPropertyValue('--label-width'),gap:el.style.getPropertyValue('--label-gap'),
      letter:el.classList.contains('label-letter'),noCaption:el.classList.contains('label-no-caption')});};""")
    page.goto(BASE+"/studio/?tool=codes")
    page.locator("#auto-clean").uncheck()
    page.get_by_text("Bulk codes & print labels",exact=True).click()
    text=page.locator("#bulktext")
    status=page.locator("#status")
    def reveal(selector):
        loc=page.locator(selector)
        while True:
            ids=loc.evaluate('''el=>{const a=[];for(let x=el.parentElement;x;x=x.parentElement)
                if(x.tagName==='DETAILS'&&!x.open)a.push([...document.querySelectorAll('details')].indexOf(x));return a.reverse();}''')
            if not ids:return loc
            page.locator("details").nth(ids[0]).locator(":scope > summary").click()
    def push(id):reveal("#"+id).click()
    def generation(payload):
        text.fill("\n".join(payload))
        push("bulk")
        expect(status).to_have_text(f"{len(payload)} codes ready.")
    def prints():return page.evaluate("batchPrints")
    def stale():
        expect(status).to_contain_text("Generate the batch again before printing or downloading.")
    a=["Fictional-A-00012","Fictional-A-00029"]
    b=["Fictional-B-00036","Fictional-B-00040"]
    generation(a)
    text.fill("\n".join(b))
    push("bulkprint")
    stale()
    assert not prints(),prints()
    push("bulkzip")
    stale()
    assert not downloads,downloads
    # Reverting exact payload and adjusting permitted output settings never makes old generation stale.
    text.fill("\n".join(a))
    page.get_by_text("Print settings",exact=True).click()
    page.locator("#label-paper").select_option("letter")
    page.locator("#label-gap").fill("7")
    page.locator("#label-caption").uncheck()
    page.locator("#labelw").fill("70")
    push("bulkprint")
    assert prints()==[{"labels":a,"width":"70mm","gap":"7mm","letter":True,"noCaption":True}],prints()
    # Style or barcode format changes do make existing PNG contents stale.
    reveal("#color").fill("#113355")
    push("bulkprint");stale()
    reveal("#color").fill("#000000")
    reveal("#type").select_option("CODE128")
    push("bulkzip");stale()
    assert len(prints())==1 and not downloads
    reveal("#type").select_option("qr")
    # Importing a new CSV through the actual UI also cannot emit old labels.
    csv=("Code\n"+"\n".join(b)+"\n").encode()
    page.locator("#bulkcsv").set_input_files({"name":"fictional-qr-input.csv","mimeType":"text/csv","buffer":csv})
    push("importcodes")
    expect(status).to_have_text("2 codes imported.")
    expect(text).to_have_value("\n".join(b))
    push("bulkprint");stale()
    assert len(prints())==1
    push("bulk")
    expect(status).to_have_text("2 codes ready.")
    push("bulkprint")
    assert prints()[-1]["labels"]==b and len(prints())==2,prints()
    with page.expect_download() as result:push("bulkzip")
    path=result.value.path()
    assert downloads==["lifecare-codes.zip"],downloads
    with ZipFile(path) as z:
        assert z.namelist()==["code-1.png","code-2.png"]
        node='''const fs=require("node:fs"),vm=require("node:vm"),box={module:{exports:{}}};
          box.exports=box.module.exports;vm.runInNewContext(fs.readFileSync(process.argv[1],"utf8"),box);
          const r=box.module.exports(new Uint8ClampedArray(fs.readFileSync(0)),Number(process.argv[2]),Number(process.argv[3]));
          if(!r)process.exit(3);process.stdout.write(r.data);'''
        decoder=Path("public/studio/vendor/jsqr.js").resolve()
        for i,name in enumerate(z.namelist()):
            with Image.open(BytesIO(z.read(name))) as img:
                assert img.format=="PNG" and img.width==img.height and img.width>100
                decoded=subprocess.run(["node","-e",node,str(decoder),str(img.width),str(img.height)],
                    input=img.convert("RGBA").tobytes(),capture_output=True,check=True,timeout=15).stdout.decode()
                assert decoded==b[i],(name,decoded,b[i])
    # A draft edit while ZIP preparation is pending must suppress the second download.
    page.evaluate('''()=>{ const generate=JSZip.prototype.generateAsync;
      JSZip.prototype.generateAsync=function(...args){
       JSZip.prototype.generateAsync=generate;
       const pending=generate.apply(this,args);
       return new Promise((resolve,reject)=>{window.finishFictionalZip=()=>pending.then(resolve,reject);});
      };
    }''')
    push("bulkzip")
    page.wait_for_function("typeof window.finishFictionalZip==='function'")
    text.fill("\n".join(a))
    page.evaluate("window.finishFictionalZip()")
    stale()
    assert downloads==["lifecare-codes.zip"],downloads
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print("PASS: no stale print/ZIP after code or style changes and CSV import; print-only settings remain live; regenerated B prints and exports.")

