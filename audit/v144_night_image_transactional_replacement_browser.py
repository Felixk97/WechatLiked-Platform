"""Actual Image Studio: failed/late replacements never destroy current source or pixels."""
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
B=photo("Fictitious deferred.png",(30,145,48),(130,110))
C=photo("Fictitious latest.png",(30,74,160),(155,105))
INVALID={"name":"Fictitious bad PNG.png","mimeType":"image/png","buffer":b"not an image"}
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
    page.add_init_script("""const src=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
       window.fictionalDecodeFinishes=0;
       Object.defineProperty(HTMLImageElement.prototype,'src',{...src,set(v){
        if(window.holdFictionalDecode&&typeof v==='string'&&v.startsWith('blob:')){
         window.holdFictionalDecode=false;
         this.addEventListener('load',()=>fictionalDecodeFinishes++,{once:true});
         window.releaseFictionalDecode=()=>{delete window.releaseFictionalDecode;src.set.call(this,v)};
         return;
        }
        src.set.call(this,v);
       }});""")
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
    def restore_delayed(num):
        page.evaluate("window.releaseFictionalDecode()")
        page.wait_for_function("(n)=>fictionalDecodeFinishes===n",arg=num)
        page.evaluate("()=>new Promise(requestAnimationFrame)")
    pick_image(A)
    expect(status).to_have_text("Image ready.")
    run()
    source0,result0=canvas(before),canvas(after)
    denied=[]
    def deny(d):denied.append(d.message);d.dismiss()
    page.once("dialog",deny)
    pick_image(B)
    for _ in range(10):
        if denied:break
        page.wait_for_timeout(70)
    assert denied,"Image replacement forgot to confirm discarding unsaved output."
    assert (canvas(before),canvas(after))==(source0,result0)
    expect(save).to_be_enabled()
    pick_image(INVALID,True)
    expect(status).to_contain_text("Current image and result kept.")
    assert (canvas(before),canvas(after))==(source0,result0)
    with page.expect_download() as result:save.click()
    with Image.open(result.value.path()) as im:
        assert im.size==(120,95) and im.convert("RGB").getpixel((60,40))==RED
    # Candidate accepted for decoding while old result is already saved. User can still process old image.
    page.evaluate("window.holdFictionalDecode=true")
    pick_image(B)
    page.wait_for_function("typeof window.releaseFictionalDecode==='function'")
    run()
    restore_delayed(1)
    expect(status).to_contain_text("Result changed while opening the image.")
    assert (canvas(before),canvas(after))==(source0,result0)
    # Newest file wins even when the older Image decode completes later.
    page.evaluate("window.holdFictionalDecode=true")
    pick_image(B,True)
    page.wait_for_function("typeof window.releaseFictionalDecode==='function'")
    pick_image(C,True)
    expect(status).to_have_text("Image ready.")
    expect(page.locator("#before-info")).to_have_text("155 × 105 px")
    newest=canvas(before)
    restore_delayed(2)
    assert canvas(before)==newest
    expect(page.locator("#before-info")).to_have_text("155 × 105 px")
    expect(status).to_have_text("Image ready.")
    # Explicit clear must remain clear even if a selected file's decode finishes later.
    page.evaluate("window.holdFictionalDecode=true")
    pick_image(B)
    page.wait_for_function("typeof window.releaseFictionalDecode==='function'")
    page.locator("#clear").click()
    expect(status).to_have_text("Cleared.")
    restore_delayed(3)
    expect(status).to_have_text("Cleared.")
    expect(before).to_be_hidden()
    expect(after).to_be_hidden()
    expect(save).to_be_disabled()
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print("PASS Image Studio replacement denial/failure/intervening edits/latest selection/Clear preserve actual images.")

