"""Real Chromium mobile viewport: source cutout drag survives unrelated pointer events."""
import os
from io import BytesIO
from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright

BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
image=Image.new("RGB",(120,120),(190,45,15))
ImageDraw.Draw(image).rectangle((85,80,119,119),fill=(20,180,55))
buf=BytesIO();image.save(buf,format="PNG")
with sync_playwright() as api:
    browser=api.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,device_scale_factor=1,service_workers="block")
    blocked=[];errors=[]
    def intercept(route):
        if route.request.url.startswith((BASE+"/","blob:","data:")):route.continue_()
        else:
            blocked.append(route.request.url);route.abort()
    ctx.route("**/*",intercept)
    page=ctx.new_page()
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("""window.pointerTrail=[];for(const type of ['pointerdown','pointermove','lostpointercapture','pointercancel'])
        document.addEventListener(type,e=>{if(e.target.id==='d-source')pointerTrail.push([type,e.pointerId,e.pointerType,e.isPrimary,e.isTrusted]);},true);""")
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
    reveal("#d-file").set_input_files({"name":"fictitious-colours.png","mimeType":"image/png","buffer":buf.getvalue()})
    reveal("#d-image").click()
    select=reveal("#d-selectmode")
    select.select_option("rect")
    source=reveal("#d-source")
    expect(source).to_be_visible()
    source.scroll_into_view_if_needed()
    box=source.bounding_box()
    def client(px,py):
        return round(box["x"]+px*box["width"]/120),round(box["y"]+py*box["height"]/120)
    def state():return source.evaluate("(c)=>c.toDataURL()")
    def touch(session,event,points):
        session.send("Input.dispatchTouchEvent",{"type":event,"touchPoints":[{"x":x,"y":y,"id":id} for id,(x,y) in points]})
        page.evaluate("()=>new Promise(requestAnimationFrame)")
    # Force actual loss of an active pointer's browser capture; this does not fake pointer events.
    page.mouse.move(*client(12,16))
    page.mouse.down()
    page.mouse.move(*client(48,51),steps=3)
    stable=state()
    pointer=page.evaluate("pointerTrail.findLast(e=>e[0]==='pointerdown')[1]")
    assert source.evaluate("(c,id)=>c.hasPointerCapture(id)",pointer)
    source.evaluate("(c,id)=>c.releasePointerCapture(id)",pointer)
    page.mouse.move(*client(95,101),steps=4)
    assert page.evaluate("(id)=>pointerTrail.some(e=>e[0]==='lostpointercapture'&&e[1]===id&&e[4])",pointer)
    assert state()==stable,"A move after lost capture altered the active rectangle"
    page.mouse.up()
    # Add/move a secondary actual Chrome touch while the primary stays stationary.
    select.select_option("lasso")
    select.select_option("rect")
    source.scroll_into_view_if_needed()
    box=source.bounding_box()
    dev=ctx.new_cdp_session(page)
    touch(dev,"touchStart",[(1,client(14,13))])
    touch(dev,"touchMove",[(1,client(43,42))])
    mobile=state()
    touch(dev,"touchStart",[(1,client(43,42)),(2,client(73,69))])
    touch(dev,"touchMove",[(1,client(43,42)),(2,client(105,100))])
    assert page.evaluate("pointerTrail.some(e=>e[0]==='pointerdown'&&e[2]==='touch'&&!e[3]&&e[4])")
    assert state()==mobile,"Secondary touch changed the first finger's rectangle"
    touch(dev,"touchEnd",[])
    reveal("#d-extract").click()
    expect(page.locator("#status")).to_contain_text("Extracted area added as a separate transparent layer.")
    dims=source.evaluate("(c)=>[c.width,c.height]")
    assert all(27<=i<=32 for i in dims),dims
    # New touch after previous release works normally; cancellation must settle current capture.
    box=source.bounding_box()
    touch(dev,"touchStart",[(3,client(17,16))])
    touch(dev,"touchMove",[(3,client(78,80))])
    assert page.evaluate("pointerTrail.filter(e=>e[0]==='pointerdown'&&e[2]==='touch'&&e[3]).length>=2")
    touch(dev,"touchCancel",[])
    assert page.evaluate("pointerTrail.some(e=>e[0]==='pointercancel'&&e[2]==='touch')")
    assert not blocked,blocked
    assert not errors,errors
    browser.close()
    print(f"PASS: cancelled capture stops source drag, secondary touch ignored, extracted intended crop {dims}, new touch works.")

