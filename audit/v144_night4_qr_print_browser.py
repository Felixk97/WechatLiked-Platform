"""Actual QR Studio batch rendered to PDF in Chromium: pagination, sizing, and PDF-raster readability."""
import json, os, re, subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
import fitz
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
ASSET=Path(os.getenv("LIFECARE_JSQR","public/studio/vendor/jsqr.js")).resolve()
NODE=os.getenv("LIFECARE_NODE","node")
assert ASSET.is_file(),ASSET
def decode(pix):
    assert pix.n==3
    node="""const fs=require('node:fs'),vm=require('node:vm'),box={module:{exports:{}}};box.exports=box.module.exports;vm.runInNewContext(fs.readFileSync(process.argv[1],'utf8'),box);const qr=box.module.exports,b=fs.readFileSync(0);
    const a=new Uint8ClampedArray(b.length/3*4);
    for(let i=0,j=0;i<b.length;i+=3,j+=4){a[j]=b[i];a[j+1]=b[i+1];a[j+2]=b[i+2];a[j+3]=255}
    const r=qr(a,Number(process.argv[2]),Number(process.argv[3]));if(!r)process.exit(3);process.stdout.write(r.data);"""
    p=subprocess.run([NODE,"-e",node,str(ASSET),str(pix.width),str(pix.height)],input=pix.samples,capture_output=True,timeout=12)
    assert p.returncode==0,("PDF image crop did not decode",pix.width,pix.height,p.stderr)
    return p.stdout.decode()

with TemporaryDirectory(prefix="life-qr-batch-print-") as d, sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(viewport={"width":1440,"height":950},service_workers="block")
    errors=[];remote=[]
    def intercept(r):
        if r.request.url.startswith((BASE+"/","data:","blob:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",intercept)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)))
    page.set_default_timeout(12000)
    page.add_init_script("""window.print=()=>{
      const el=document.getElementById('label-sheet');
      window.printCalls??=[];
      window.printCalls.push({
        body:document.body.classList.contains('print-labels'),
        classes:[...el.classList],
        css:el.getAttribute('style'),
        visible:!el.hidden,
        count:el.children.length
      })
    }""")
    page.goto(BASE+"/studio/?tool=codes")
    page.get_by_text("Bulk codes & print labels",exact=True).click()
    labels=[f"FictionalPrint-{i:02d}-A24" for i in range(1,11)]
    page.locator("#bulktext").fill("\n".join(labels))
    page.locator("#labelw").fill("75")
    page.get_by_role("button",name="Generate batch",exact=True).click()
    expect(page.locator("#status")).to_contain_text("10 codes ready.")
    expect(page.locator("#label-sheet .code-label")).to_have_count(10)
    expect(page.get_by_text("Estimated smallest QR module:",exact=False)).to_be_visible()
    page.get_by_text("Print settings",exact=True).click()
    rows={}
    for mode, show_captions, paper in [("a4",True,(595.28,841.89)),("letter",False,(612,792))]:
        page.locator("#label-paper").select_option(mode)
        page.locator("#label-gap").fill("6")
        page.locator("#label-caption").set_checked(show_captions)
        page.get_by_role("button",name="Print labels",exact=True).click()
        meta=page.evaluate("window.printCalls.at(-1)")
        assert meta["body"] and meta["visible"] and meta["count"]==10,meta
        assert "label-"+mode in meta["classes"],meta
        assert ("label-no-caption" in meta["classes"]) != show_captions,meta
        assert "--label-gap: 6mm" in meta["css"] and "--label-width: 75mm" in meta["css"],meta
        assert page.evaluate("!document.body.classList.contains('print-labels')")
        # Headless Playwright cannot operate the OS print dialog. Reapply the exact
        # class/CSS snapshot captured during the real Print labels click; CSS,
        # generated canvas data and in-page rendering are unchanged.
        old=page.locator("#label-sheet").get_attribute("style")
        page.evaluate("""s=>{const el=document.getElementById('label-sheet');document.body.classList.add('print-labels');
           el.className=s.classes.join(' ');el.setAttribute('style',s.css);}""",meta)
        target=Path(d)/(mode+".pdf")
        page.pdf(path=str(target),prefer_css_page_size=True,print_background=True,display_header_footer=False)
        page.evaluate("""before=>{const el=document.getElementById('label-sheet');document.body.classList.remove('print-labels');
           el.classList.remove('label-no-caption','label-a4','label-letter');if(before===null)el.removeAttribute('style');else el.setAttribute('style',before);}""",old)
        got=[];counts=[]
        with fitz.open(target) as pdf:
            assert len(pdf)==2,(mode,len(pdf))
            found_caption=[]
            for pg in pdf:
                assert abs(pg.rect.width-paper[0])<1.5 and abs(pg.rect.height-paper[1])<1.5,(mode,pg.rect)
                imgs=sorted(pg.get_image_info(),key=lambda i:(round(i["bbox"][1],1),i["bbox"][0]))
                counts.append(len(imgs))
                assert len(imgs)>0,(mode,pg.number,"blank sheet")
                printed=pg.get_text()
                assert "QR & Barcode Studio" not in printed and "Print labels" not in printed,printed
                found_caption.extend(re.findall(r"FictionalPrint-\d{2}-A24",printed))
                locations={}
                for img in imgs:
                    r=fitz.Rect(img["bbox"])
                    assert r.x0>17 and r.y0>17 and r.x1<pg.rect.width-17 and r.y1<pg.rect.height-17,(mode,r,pg.rect)
                    # Labels are 75 mm; image area excludes 2 mm padding and border on both ends.
                    assert 195<r.width<206 and abs(r.width-r.height)<1,(mode,r)
                    previous=locations.setdefault(round(r.y0,1),[])
                    if previous:
                        assert 15<r.x0-previous[-1].x1<35,(mode,r,previous)
                    previous.append(r)
                    pix=pg.get_pixmap(matrix=fitz.Matrix(2,2),clip=r,colorspace=fitz.csRGB,alpha=False)
                    got.append(decode(pix))
                assert all(len(line)<=2 for line in locations.values()),locations
            assert got==labels,(mode,got,labels,counts)
            assert found_caption==(labels if show_captions else []),(mode,found_caption)
        rows[mode]={"labelCount":len(got),"pageCounts":counts,"captions":show_captions,"printWidthMm":75}
    expect(page.locator("#label-sheet .code-label")).to_have_count(10)
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print(json.dumps(rows,indent=2))

