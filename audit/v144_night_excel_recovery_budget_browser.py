"""Actual Excel Studio recovery: oversized combined save never replaces a valid encrypted backup."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
PASS="fictional workbook backup password 900"
DB="lifecare-excel-recovery-v1"
with TemporaryDirectory(prefix="life-excel-recovery-budget-") as d, sync_playwright() as p:
    fixture=Path(d)/"fictional-26000x10.csv"
    fixture.write_text(",".join(f"Field {i}" for i in range(1,11))+"\n"+("000137,,,,,,,,,Fictional\n"*25999),encoding="utf-8")
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(viewport={"width":1440,"height":970},service_workers="block")
    errors=[];remote=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","data:","blob:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    def open_excel():
        pg=ctx.new_page();pg.on("pageerror",lambda e:errors.append(str(e)))
        pg.set_default_timeout(15000)
        pg.goto(BASE+"/studio/?tool=excel")
        pg.get_by_text("Encrypted local recovery (optional)",exact=True).click()
        return pg
    def panel(pg):return pg.locator(".lc-workspace-recovery")
    def note(pg):return panel(pg).get_by_role("status")
    def fp(pg):
        return pg.evaluate("""async name=>{
         const req=indexedDB.open(name,1);const db=await new Promise((r,j)=>{req.onsuccess=()=>r(req.result);req.onerror=j});
         try{const t=db.transaction('encrypted','readonly'),find=t.objectStore('encrypted').get('draft');
         const rec=await new Promise((r,j)=>{find.onsuccess=()=>r(find.result);find.onerror=j});
         const bytes=new Uint8Array(await rec.file.arrayBuffer()),hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
         return {keys:Object.keys(rec).sort(),magic:new TextDecoder().decode(bytes.slice(0,8)),size:bytes.length,
           sha:Array.from(hash,b=>b.toString(16).padStart(2,'0')).join(''),plain:new TextDecoder().decode(bytes).includes('000137')};}
         finally{db.close();}
        }""",DB)
    pg=open_excel()
    expect(note(pg)).to_have_text("Automatic backup is off.")
    assert not pg.evaluate("async n=>(await indexedDB.databases()).some(x=>x.name===n)",DB)
    pg.locator("#a").set_input_files(fixture)
    expect(pg.locator("#count")).to_contain_text("25999 data rows",timeout=45000)
    expect(pg.get_by_label("A2",exact=True)).to_have_text("000137")
    panel(pg).get_by_label("Recovery password").fill(PASS)
    pg.once("dialog",lambda x:x.accept())
    panel(pg).get_by_role("button",name="Enable backup",exact=True).click()
    expect(note(pg)).to_have_text("Encrypted backup saved on this device.",timeout=30000)
    original=fp(pg)
    assert original["keys"]==["file","id"] and original["magic"]=="LCEXCEL1" and not original["plain"]
    pg.get_by_role("button",name="Workbook",exact=True).click()
    pg.locator("#result-name").fill("Fictitious result copy")
    pg.locator("#result-save").click()
    expect(pg.locator("#status")).to_have_text("Result sheet saved locally.")
    expect(pg.locator("#result-status")).to_contain_text("1 / 10")
    expect(note(pg)).to_contain_text("Backup not saved.",timeout=25000)
    assert fp(pg)==original,"Oversized autosave replaced the earlier valid encrypted copy."
    pg.close()
    reopened=open_excel()
    expect(note(reopened)).to_have_text("Encrypted backup available.")
    assert fp(reopened)==original
    panel(reopened).get_by_label("Recovery password").fill(PASS)
    panel(reopened).get_by_role("button",name="Restore",exact=True).click()
    expect(note(reopened)).to_contain_text("Backup restored.",timeout=45000)
    expect(reopened.locator("#count")).to_contain_text("25999 data rows")
    expect(reopened.get_by_label("A2",exact=True)).to_have_text("000137")
    reopened.get_by_role("button",name="Workbook",exact=True).click()
    expect(reopened.locator("#result-status")).to_contain_text("0 / 10")
    assert not errors,errors
    assert not remote,remote
    browser.close()
    print("PASS: overflow of combined workbook/result budget keeps the exact last encrypted backup and restores it in actual Excel Studio.")

