"""Actual Image Studio: invalid reruns preserve previous unsaved output."""
from io import BytesIO
import os
from PIL import Image
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
def photo(name,color,size):
    f=BytesIO();Image.new("RGB",size,color).save(f,"PNG")
    return {"name":name,"mimeType":"image/png","buffer":f.getvalue()}
RED=(178,36,26)
A=photo("Fictitious original.png",RED,(120,95))
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":970},service_workers="block")
    remote=[];errors=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page();page.on("pageerror",lambda e:errors.append(str(e)));page.set_default_timeout(10000)
    page.goto(BASE+"/studio/?tool=image")
    page.locator("#auto-clean").uncheck()
    pick=page.locator("#image")
    status=page.locator("#status")
    before=page.locator("#before")
    after=page.locator("#after")
    save=page.locator("#save")
    def canvas(loc):return loc.evaluate("c=>c.toDataURL()")
    def pick_image(data,response=None):
        if response is not None:
            page.once("dialog",lambda dialog:dialog.accept() if response else dialog.dismiss())
        pick.set_input_files(data)
    def run():
        page.locator("#run").click()
        expect(status).to_contain_text("Processing complete.")
    pick_image(A)
    expect(status).to_have_text("Image ready.")
    run()

    original=canvas(after)
    page.locator("#scale").select_option("custom")
    page.locator("#lock-ratio").uncheck()
    page.locator("#width").fill("10001")
    page.locator("#height").fill("95")
    page.locator("#run").click()
    expect(status).to_contain_text("Output exceeds device size limits.")
    if os.getenv("LIFECARE_RERUN_BASELINE")=="1":
        expect(save).to_be_disabled()
        expect(after).to_be_hidden()
        print("REPRODUCED: oversized rerun erased previous unsaved result")
    else:
        expect(after).to_be_visible()
        expect(save).to_be_enabled()
        assert canvas(after)==original
        with page.expect_download() as result:save.click()
        with Image.open(result.value.path()) as im:
            assert im.size==(120,95) and im.convert("RGB").getpixel((60,40))==RED
        page.locator("#width").fill("72")
        page.locator("#height").fill("55")
        run()
        with page.expect_download() as result:save.click()
        with Image.open(result.value.path()) as im:
            assert im.size==(72,55) and im.convert("RGB").getpixel((35,25))==RED
        print("PASS: original result and subsequent valid resize both decode correctly")
    assert not errors,errors
    assert not remote,remote
    browser.close()
