"""Actual Scan Studio corner selection rejects secondary taps and context clicks."""
from io import BytesIO
import os
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
image=Image.new("RGB",(240,180),(35,45,60))
pen=ImageDraw.Draw(image)
pen.polygon([(28,20),(211,25),(217,151),(24,157)],fill=(250,250,242))
pen.rectangle((75,55,135,110),fill=(110,57,150))
fixture=BytesIO();image.save(fixture,"PNG")

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,device_scale_factor=1,service_workers="block")
    blocked=[];errors=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            blocked.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)))
    page.set_default_timeout(10000)
    page.add_init_script("""window.scanPointerTrail=[];
      document.addEventListener('pointerdown',e=>{if(e.target.id==='preview')scanPointerTrail.push({type:e.pointerType,
        button:e.button,primary:e.isPrimary,trust:e.isTrusted});},true);
      document.addEventListener('contextmenu',e=>{if(e.target.id==='preview')e.preventDefault();},true);""")
    page.goto(BASE+"/studio/?tool=scan")
    page.locator("#file").set_input_files({"name":"fictional-corner-fixture.png","mimeType":"image/png","buffer":fixture.getvalue()})
    page.locator("#add").click()
    expect(page.locator("#count")).to_have_text("Page 1 of 1")
    c=page.locator("#preview")
    expect(c).to_be_visible()
    original=c.evaluate("el=>el.toDataURL()")
    page.get_by_text("Manual perspective correction",exact=True).click()
    page.locator("#scan-corners").click()
    c.scroll_into_view_if_needed()
    box=c.bounding_box()
    def at(x,y):
        return round(box["x"]+x*box["width"]),round(box["y"]+y*box["height"])
    status=page.locator("#corner-status")
    expect(status).to_have_text("Tap top-left corner.")
    page.mouse.click(*at(.23,.22),button="right")
    assert page.evaluate("scanPointerTrail.some(e=>e.type==='mouse'&&e.button===2&&e.trust)")
    expect(status).to_have_text("Tap top-left corner.")
    session=ctx.new_cdp_session(page)
    def touch(event,points):
        session.send("Input.dispatchTouchEvent",{"type":event,"touchPoints":[{"x":x,"y":y,"id":id} for id,(x,y) in points]})
        page.evaluate("()=>new Promise(requestAnimationFrame)")
    touch("touchStart",[(1,at(.13,.15))])
    expect(status).to_have_text("Tap top-right corner.")
    touch("touchStart",[(1,at(.13,.15)),(2,at(.51,.53))])
    assert page.evaluate("scanPointerTrail.some(e=>e.type==='touch'&&!e.primary&&e.trust)")
    expect(status).to_have_text("Tap top-right corner.")
    touch("touchEnd",[])
    page.touchscreen.tap(*at(.84,.17))
    expect(status).to_have_text("Tap bottom-right corner.")
    page.touchscreen.tap(*at(.86,.81))
    expect(status).to_have_text("Tap bottom-left corner.")
    page.touchscreen.tap(*at(.12,.82))
    expect(status).to_have_text("Four corners selected. Apply correction.")
    page.locator("#scan-perspective-preview").click()
    proposed=page.locator("#straightened-preview")
    expect(proposed).to_be_visible()
    assert proposed.evaluate("c=>[c.width,c.height]").pop()>70
    page.locator("#scan-cancel").click()
    expect(proposed).to_be_hidden()
    assert c.evaluate("el=>el.toDataURL()")==original
    assert not blocked,blocked
    assert not errors,errors
    browser.close()
    print("PASS: Scan perspective ignores context click and secondary touch, accepts four primary corner taps, and cancellation preserves original pixels.")

