"""Actual Design Studio PNG and vector SVG agree on gradients of nonsquare shapes."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
from PIL import Image
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
BASELINE=os.getenv("LIFECARE_DESIGN_GRADIENT_BASELINE")=="1"
with TemporaryDirectory(prefix="life-design-svg-gradient-") as d,sync_playwright() as p:
    directory=Path(d)
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":980},service_workers="block")
    remote=[];errors=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)));page.set_default_timeout(11000)
    page.goto(BASE+"/studio/?tool=design")
    page.locator("#auto-clean").uncheck()
    def show(sel):
        loc=page.locator(sel);loc.wait_for(state="attached")
        while True:
            ids=loc.evaluate("""el=>{const a=[];for(let x=el.parentElement;x;x=x.parentElement)
               if(x.tagName==='DETAILS'&&!x.open)a.push([...document.querySelectorAll('details')].indexOf(x));
               return a.reverse();}""")
            if not ids:return loc
            page.locator("details").nth(ids[0]).locator(":scope > summary").click()
    def shape(button,x,y,w,h,start,end):
        show(button).click()
        for key,value in [("x",x),("y",y),("w",w),("h",h)]:
            show("#d-"+key).fill(str(value))
        show("#d-color").fill(start)
        show("#d-gradient").check()
        show("#d-gradientColor").fill(end)
        show("#d-apply").click()
    shape("#d-rect",80,100,420,70,"#e60000","#0000e6")
    shape("#d-circle",650,100,70,420,"#d1a020","#381dce")
    expect(page.locator("#d-info")).to_contain_text("2 layers")
    def export(fmt):
        show("#d-format").select_option(fmt)
        with page.expect_download() as received:show("#d-export").click()
        dest=directory/("design."+fmt)
        received.value.save_as(dest)
        return dest
    png=export("png")
    svg=export("svg")
    original=svg.read_text()
    xml=ET.fromstring(original);ns={"svg":"http://www.w3.org/2000/svg"}
    gradients=xml.findall(".//svg:linearGradient",ns)
    assert len(gradients)==2 and len(xml.findall(".//svg:ellipse",ns))==1
    probe=[[390,115],[148,150],[690,190],[678,430]]
    with Image.open(png) as raster:
        expected=[list(raster.convert("RGB").getpixel(tuple(pt))) for pt in probe]
    rendered=page.evaluate("""async([svg,points])=>{
       const image=new Image(),url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
       try{image.src=url;await image.decode();const c=document.createElement('canvas');
            c.width=image.width;c.height=image.height;const ctx=c.getContext('2d');ctx.drawImage(image,0,0);
            return points.map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data).slice(0,3));}
       finally{URL.revokeObjectURL(url);}
    }""",[original,probe])
    differences=[max(abs(x-y) for x,y in zip(a,b)) for a,b in zip(expected,rendered)]
    if BASELINE:
        assert max(differences)>25 and all(g.get("gradientUnits") is None for g in gradients),(expected,rendered,differences)
        print("REPRODUCED vector/canvas non-square gradient mismatch:",differences)
    else:
        assert all(g.get("gradientUnits")=="userSpaceOnUse" for g in gradients)
        assert [(g.get("x2"),g.get("y2")) for g in gradients]==[("420","70"),("70","420")]
        assert max(differences)<=5,(expected,rendered,differences)
        print("PASS vector/canvas colors agree for nonsquare rectangle and ellipse:",differences)
    assert not remote,remote
    assert not errors,errors
    browser.close()
