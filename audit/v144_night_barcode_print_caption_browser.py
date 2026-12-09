"""Actual Code 128 label output obeys Print code text; ZIP still includes original digits."""
from io import BytesIO
from base64 import b64decode
import os, subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import fitz
from PIL import Image
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
def dark_below_bars(im):
    l=im.convert("L")
    return sum(x<110 for x in l.crop((0,117,l.width,l.height)).tobytes())
def independent_decode(im):
    # The existing encoder uses a 15px margin with 3px modules. Add white
    # padding only in the decoder fixture, whose quiet-zone gate is wider.
    # Actual printed dimensions and original quiet-zone pixels are tested above.
    wrapped=Image.new("RGBA",(im.width+60,im.height),"white")
    wrapped.paste(im.convert("RGBA"),(30,0))
    im=wrapped
    path=Path(os.getenv("LIFECARE_LINEAR_DECODER","public/studio/data.mjs")).resolve().as_uri()
    js="""import fs from 'node:fs';const [path,w,h]=process.argv.slice(1);const mod=await import(path);
      const data=fs.readFileSync(0);console.log(JSON.stringify(mod.decodeLocalLinearImage(data,+w,+h)));"""
    result=subprocess.run([os.getenv("LIFECARE_NODE","node"),"--input-type=module","-e",js,path,str(im.width),str(im.height)],
                           input=im.convert("RGBA").tobytes(),capture_output=True,timeout=12,check=True)
    import json
    return json.loads(result.stdout)
with TemporaryDirectory(prefix="life-barcode-captions-") as d,sync_playwright() as p:
    folder=Path(d)
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":980},service_workers="block")
    errors=[];remote=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)));page.set_default_timeout(12000)
    page.add_init_script("""window.printStates=[];window.print=()=>{
      const e=document.getElementById('label-sheet');printStates.push({style:e.getAttribute('style'),classes:e.className,
       printing:document.body.classList.contains('print-labels'),
       images:[...e.querySelectorAll('canvas')].map(c=>({width:c.width,height:c.height,data:c.toDataURL()}))});
    };""")
    page.goto(BASE+"/studio/?tool=codes")
    page.locator("#auto-clean").uncheck()
    def reveal(selector):
        loc=page.locator(selector)
        while True:
            ids=loc.evaluate("""el=>{const a=[];for(let x=el.parentElement;x;x=x.parentElement)
                if(x.tagName==='DETAILS'&&!x.open)a.push([...document.querySelectorAll('details')].indexOf(x));return a.reverse();}""")
            if not ids:return loc
            page.locator("details").nth(ids[0]).locator(":scope > summary").click()
    reveal("#type").select_option("CODE128")
    page.get_by_text("Bulk codes & print labels",exact=True).click()
    codes=["000137","000245"]
    page.locator("#bulktext").fill("\n".join(codes))
    page.locator("#bulk").click()
    expect(page.locator("#status")).to_have_text("2 codes ready.")
    original=page.locator("#label-sheet canvas").evaluate_all("(els)=>els.map(e=>e.toDataURL())")
    dimensions=page.locator("#label-sheet canvas").evaluate_all("(els)=>els.map(e=>[e.width,e.height])")
    page.get_by_text("Print settings",exact=True).click()
    page.locator("#label-paper").select_option("a4")
    for titles in (False,True):
        page.locator("#label-caption").set_checked(titles)
        page.locator("#bulkprint").click()
        snap=page.evaluate("printStates.at(-1)")
        assert snap["printing"] and len(snap["images"])==2
        restored=page.locator("#label-sheet canvas").evaluate_all("(els)=>els.map(e=>e.toDataURL())")
        assert original==restored,"Original screen/ZIP source canvas was changed by printing."
        # Headless print replays actual raster snapshot before the handler restored its temporary copies.
        await_src="""async snap=>{
           const node=document.getElementById('label-sheet');
           const old={style:node.getAttribute('style'),classes:node.className,images:[...node.querySelectorAll('canvas')].map(c=>({width:c.width,height:c.height,data:c.toDataURL()}))};
           node.className=snap.classes;node.setAttribute('style',snap.style);document.body.classList.add('print-labels');
           for(const [i,c] of [...node.querySelectorAll('canvas')].entries()){
            const x=snap.images[i],im=new Image();im.src=x.data;await im.decode();c.width=x.width;c.height=x.height;c.getContext('2d').drawImage(im,0,0);
           }
           return old;
        }"""
        old=page.evaluate(await_src,snap)
        pdf=folder/f"captions-{titles}.pdf"
        page.pdf(path=str(pdf),prefer_css_page_size=True,print_background=True,display_header_footer=False)
        page.evaluate(await_src,old)
        page.evaluate("document.body.classList.remove('print-labels')")
        with fitz.open(pdf) as doc:
            assert len(doc)==1
            rendered=doc[0];words=rendered.get_text()
            for code in codes:assert words.count(code)==int(titles),(titles,words)
            images=rendered.get_image_info(xrefs=True)
            assert len(images)==2,images
            for i,x in enumerate(sorted(images,key=lambda im:(im["bbox"][1],im["bbox"][0]))):
                pic=doc.extract_image(x["xref"])["image"]
                with Image.open(BytesIO(pic)) as im:
                    assert list(im.size)==dimensions[i] and dark_below_bars(im)==0,(titles,im.size,dark_below_bars(im))
                    with Image.open(BytesIO(b64decode(original[i].split(",",1)[1]))) as source:
                        bounds=(0,0,im.width,115)
                        assert im.convert("RGB").crop(bounds).tobytes()==source.convert("RGB").crop(bounds).tobytes()
                    decoded=independent_decode(im)
                    assert codes[i] in decoded,(codes[i],decoded)
                    assert min(im.convert("L").crop((0,15,im.width,114)).tobytes())<50
    with page.expect_download() as dl:page.locator("#bulkzip").click()
    with ZipFile(dl.value.path()) as z:
        assert z.namelist()==["code-1.png","code-2.png"]
        for name in z.namelist():
            with Image.open(BytesIO(z.read(name))) as im:
                assert im.height>130 and dark_below_bars(im)>12,(name,im.height,dark_below_bars(im))
    assert not errors,errors
    assert not remote,remote
    browser.close()
    print("PASS: printed barcodes have zero/one optional captions and no embedded digits; ordinary ZIP PNG still embeds digits.")

