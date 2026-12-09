"""Actual Design Studio: completed image cutout rectangle never applies to a newly active layer."""
import os,re
from io import BytesIO
from PIL import Image
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
def png(color):
    b=BytesIO()
    Image.new("RGB",(120,120),color).save(b,"PNG")
    return b.getvalue()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(viewport={"width":1440,"height":1050},service_workers="block")
    errors=[];remote=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","data:","blob:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.set_default_timeout(10000)
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto(BASE+"/studio/?tool=design")
    def reveal(selector):
        loc=page.locator(selector)
        loc.wait_for(state="attached")
        while True:
            ids=loc.evaluate("""el=>{const a=[];for(let x=el.parentElement;x;x=x.parentElement)
                if(x.tagName==='DETAILS'&&!x.open)a.push([...document.querySelectorAll('details')].indexOf(x));
                return a.reverse();}""")
            if not ids:return loc
            page.locator("details").nth(ids[0]).locator(":scope > summary").click()
    def layer(name):
        return page.locator("#d-layers").get_by_role("button",name=re.compile(r"^(?:● )?"+re.escape(name)+r"$"))
    def add(name,color):
        reveal("#d-file").set_input_files({"name":name,"mimeType":"image/png","buffer":png(color)})
        reveal("#d-image").click()
        expect(layer(name)).to_be_visible()
    add("Fictional-red.png",(187,45,17))
    add("Fictional-green.png",(23,178,49))
    layer("Fictional-red.png").click()
    mode=reveal("#d-selectmode")
    mode.select_option("rect")
    source=reveal("#d-source")
    def draw_rectangle():
        source.scroll_into_view_if_needed()
        box=source.bounding_box()
        def pt(x,y):
            return box["x"]+box["width"]*x/120,box["y"]+box["height"]*y/120
        page.mouse.move(*pt(18,20))
        page.mouse.down()
        page.mouse.move(*pt(54,57),steps=6)
        page.mouse.up()
    def pixel(x,y):
        return source.evaluate("(c,p)=>Array.from(c.getContext('2d').getImageData(...p,1,1).data)",[x,y])
    def outline_pixels():
        return source.evaluate("""c=>{const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;
            for(let i=0;i<a.length;i+=4)if(a[i]<60&&a[i+1]>90&&a[i+1]<170&&a[i+2]>230&&a[i+3]===255)n++;
            return n}""")
    assert pixel(100,100)==[187,45,17,255]
    draw_rectangle()
    red_outline=outline_pixels()
    assert red_outline>25,red_outline
    # Moving A on the project canvas through a control must not erase its own cutout selection.
    reveal("#d-align-apply").click()
    assert outline_pixels()==red_outline
    # Reorder the other layer. HTML5 drag/drop's UI sets the dragged B as active.
    layer("Fictional-green.png").drag_to(layer("Fictional-red.png"))
    expect(page.locator("#status")).to_have_text("Layer order updated.")
    expect(page.locator("#d-name")).to_have_value("Fictional-green.png")
    assert pixel(100,100)==[23,178,49,255]
    assert outline_pixels()==0,"The source cutout from layer A was projected onto layer B"
    reveal("#d-extract").click()
    expect(page.locator("#status")).to_contain_text("Draw a rectangle or lasso first.")
    expect(page.locator(".layer-select-row")).to_have_count(2)
    draw_rectangle()
    assert outline_pixels()>25
    reveal("#d-extract").click()
    expect(page.locator("#status")).to_have_text("Extracted area added as a separate transparent layer.")
    expect(page.locator(".layer-select-row")).to_have_count(3)
    dims=source.evaluate("c=>[c.width,c.height]")
    assert 35<=dims[0]<=38 and 36<=dims[1]<=39,dims
    assert pixel(10,10)==[23,178,49,255]
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print("PASS: other-layer reorder clears stale cutout, same-layer controls preserve it, extraction requires a new crop and yields correct dimensions/pixels.")

