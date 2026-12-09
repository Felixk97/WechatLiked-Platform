"""Actual Design Studio never downloads an editable project it cannot restore."""
from io import BytesIO
import json, os
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
BASELINE=os.getenv("LIFECARE_DESIGN_BUDGET_BASELINE")=="1"
COLORS=[(150,40,25),(35,140,25),(20,60,148),(144,120,35),(80,40,118)]
def fixture(i):
    buf=BytesIO()
    Image.new("RGB",(2600,2600),COLORS[i]).save(buf,"PNG")
    return {"name":f"fictional-asset-{i}.png","mimeType":"image/png","buffer":buf.getvalue()}
with TemporaryDirectory(prefix="life-design-restore-budget-") as d,sync_playwright() as p:
    folder=Path(d)
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":980},service_workers="block")
    remote=[];errors=[];downloads=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    def open_studio():
        pg=ctx.new_page();pg.on("pageerror",lambda e:errors.append(str(e)))
        pg.on("download",lambda x:downloads.append(x.suggested_filename))
        pg.set_default_timeout(20000);pg.goto(BASE+"/studio/?tool=design")
        pg.locator("#auto-clean").uncheck()
        return pg
    def show(pg,selector):
        loc=pg.locator(selector);loc.wait_for(state="attached")
        while True:
            ids=loc.evaluate("""el=>{const a=[];for(let n=el.parentElement;n;n=n.parentElement)
                if(n.tagName==='DETAILS'&&!n.open)a.push([...document.querySelectorAll('details')].indexOf(n));
                return a.reverse()}""")
            if not ids:return loc
            pg.locator("details").nth(ids[0]).locator(":scope > summary").click()
    def save(pg,name):
        with pg.expect_download(timeout=35000) as item:show(pg,"#d-save").click()
        where=folder/name
        item.value.save_as(where)
        return where
    def load(pg,where):
        show(pg,"#d-project").set_input_files(where)
        show(pg,"#d-open").click()
    pg=open_studio()
    for i in range(4):
        show(pg,"#d-file").set_input_files(fixture(i))
        show(pg,"#d-image").click()
        expect(pg.locator("#d-info")).to_contain_text(f"{i+1} layers")
    show(pg,"#d-copy").click()
    expect(pg.locator("#d-info")).to_contain_text("5 layers")
    valid=save(pg,"valid.lcdesign")
    assert len({x["image"] for x in json.loads(valid.read_text())["pages"][0]["layers"]})==4
    def recovery(pg):
        details=pg.locator(".lc-workspace-recovery")
        details.locator("summary").click()
        return details
    def fingerprint(pg):
        return pg.evaluate('''async()=>{
         const req=indexedDB.open('lifecare-design-recovery-v1',1);
         const db=await new Promise((r,j)=>{req.onsuccess=()=>r(req.result);req.onerror=j});
         try {
           const q=db.transaction('encrypted','readonly').objectStore('encrypted').get('draft');
           const d=await new Promise((r,j)=>{q.onsuccess=()=>r(q.result);q.onerror=j});
           const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',await d.file.arrayBuffer()));
           return [...hash].map(n=>n.toString(16).padStart(2,'0')).join('');
         } finally {db.close();}
        }''')
    password='Fictional design recovery password'
    if not BASELINE:
        rec=recovery(pg)
        rec.get_by_label("Recovery password").fill(password)
        pg.once("dialog",lambda d:d.accept())
        rec.get_by_role("button",name="Enable backup",exact=True).click()
        expect(rec.get_by_role("status")).to_contain_text("Encrypted backup saved",timeout=30000)
        original=fingerprint(pg)
    show(pg,"#d-file").set_input_files(fixture(4));show(pg,"#d-image").click()
    expect(pg.locator("#d-info")).to_contain_text("6 layers")
    if BASELINE:
        oversized=save(pg,"unopenable.lcdesign")
        assert oversized.stat().st_size<2_000_000
        pg.close()
        reopened=open_studio()
        load(reopened,oversized)
        expect(reopened.locator("#status")).to_contain_text("Project image memory limit exceeded.",timeout=40000)
        print("REPRODUCED: app accepted a small .lcdesign save and rejected reopening its own file.")
        reopened.close()
    else:
        show(pg,"#d-save").click()
        expect(pg.locator("#status")).to_contain_text("Editable project exceeds restore-safe image size.",timeout=35000)
        assert len(downloads)==1,downloads
        expect(pg.locator("#d-info")).to_contain_text("6 layers")
        expect(rec.get_by_role("status")).to_contain_text("Backup not saved.",timeout=30000)
        assert fingerprint(pg)==original
        # No source content trimmed; the earlier encrypted copy restores in a fresh workspace.
        pg.close()
        encrypted=open_studio()
        er=recovery(encrypted)
        expect(er.get_by_role("status")).to_have_text("Encrypted backup available.")
        er.get_by_label("Recovery password").fill(password)
        er.get_by_role("button",name="Restore",exact=True).click()
        expect(er.get_by_role("status")).to_contain_text("Backup restored.",timeout=40000)
        expect(encrypted.locator("#d-info")).to_contain_text("5 layers")
        assert fingerprint(encrypted)==original
        encrypted.close()
    clean=open_studio()
    load(clean,valid)
    expect(clean.locator("#status")).to_have_text("Project loaded locally.",timeout=40000)
    expect(clean.locator("#d-info")).to_contain_text("5 layers")
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print("PASS: under-budget distinct plus duplicate sources save and reopen; over-budget case is handled as expected.")

