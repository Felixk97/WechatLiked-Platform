"""Actual Word Studio recovery: standalone running fields, blankness and restore protection."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv("LIFECARE_TEST_URL","http://127.0.0.1:18792").rstrip("/")
PASSWORD="fictional recovery passphrase"
H="Fictional header 908721"
F="Fictional footer 647201"
TITLE="Fictional title 837491"
DB="lifecare-word-recovery-v1"
with TemporaryDirectory(prefix="life-word-running-recovery-") as d, sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(accept_downloads=True,viewport={"width":1440,"height":900},service_workers="block")
    errors=[];remote=[]
    def route(r):
        if r.request.url.startswith((BASE+"/","blob:","data:")):r.continue_()
        else:
            remote.append(r.request.url);r.abort()
    ctx.route("**/*",route)
    def opened():
        pg=ctx.new_page();pg.on("pageerror",lambda e:errors.append(str(e)))
        pg.set_default_timeout(8500)
        pg.goto(BASE+"/studio/?tool=word")
        pg.locator("#body").wait_for()
        pg.locator("#auto-clean").uncheck()
        pg.get_by_text("Headers, footers & page numbers",exact=True).click()
        pg.get_by_text("Automatic encrypted recovery (optional)",exact=True).click()
        pg.get_by_text("Encrypted draft recovery",exact=True).click()
        return pg
    def exists(pg):
        return pg.evaluate("async name=>(await indexedDB.databases()).some(x=>x.name===name)",DB)
    def enable(pg):
        pg.locator("#word-recovery-password").fill(PASSWORD)
        pg.once("dialog",lambda d:d.accept())
        pg.locator("#word-recovery-enable").click()
        expect(pg.locator("#word-recovery-status")).to_have_text("Automatic encrypted backup is on.")
    def encrypted(pg):
        return pg.evaluate("""async()=>{const m=await import('/studio/data.mjs'),record=await m.readWordRecovery();
          if(!record)return null;const bytes=new Uint8Array(await record.file.arrayBuffer());
          return {keys:Object.keys(record).sort(),text:new TextDecoder().decode(bytes)};}""")
    first=opened()
    expect(first.locator("#title")).to_have_value("Document")
    expect(first.locator("#body")).to_have_value("")
    assert not exists(first)
    enable(first)
    # Blank tab remains storage-free even after a complete 3 s automatic interval.
    first.wait_for_timeout(3600)
    assert not exists(first)
    expect(first.locator("#word-recovery-status")).to_have_text("Automatic encrypted backup is on.")
    first.locator("#word-header-text").fill(H)
    first.locator("#word-footer-text").fill(F)
    first.locator("#word-page-number").check()
    expect(first.locator("#word-recovery-status")).to_have_text("Encrypted backup saved on this device.",timeout=10000)
    payload=encrypted(first)
    assert payload["keys"]==["file","id"] and all(v not in payload["text"] for v in (H,F,PASSWORD))
    first.locator("#word-draft-password").fill(PASSWORD)
    with first.expect_download(timeout=8000) as result:
        first.locator("#word-draft-save").click()
    copy=Path(d)/"fictional-running.lcword"
    result.value.save_as(copy)
    assert copy.read_bytes().startswith(b"LCWORD02")
    assert H.encode() not in copy.read_bytes() and F.encode() not in copy.read_bytes()
    first.close()
    second=opened()
    second.locator("#title").fill(TITLE)
    second.locator("#word-recovery-password").fill(PASSWORD)
    second.locator("#word-recovery-open").click()
    expect(second.locator("#status")).to_contain_text("Start with an empty document before restoring a draft.")
    expect(second.locator("#title")).to_have_value(TITLE)
    second.locator("#title").fill("Document")
    second.locator("#word-page-number").check()
    second.locator("#word-draft-file").set_input_files(copy)
    second.locator("#word-draft-password").fill(PASSWORD)
    second.locator("#word-draft-open").click()
    expect(second.locator("#status")).to_contain_text("Start with an empty document before restoring a draft.")
    expect(second.locator("#word-page-number")).to_be_checked()
    expect(second.locator("#word-header-text")).to_have_value("")
    second.locator("#word-page-number").uncheck()
    second.locator("#word-recovery-password").fill(PASSWORD)
    second.locator("#word-recovery-open").click()
    expect(second.locator("#word-recovery-status")).to_contain_text("Local backup restored.")
    expect(second.locator("#body")).to_have_value("")
    expect(second.locator("#word-header-text")).to_have_value(H)
    expect(second.locator("#word-footer-text")).to_have_value(F)
    expect(second.locator("#word-page-number")).to_be_checked()
    expect(second.locator("#word-recovery-stop")).to_be_disabled()
    portable=opened()
    portable.locator("#word-draft-file").set_input_files(copy)
    portable.locator("#word-draft-password").fill(PASSWORD)
    portable.locator("#word-draft-open").click()
    expect(portable.locator("#status")).to_contain_text("Encrypted draft restored.")
    expect(portable.locator("#word-header-text")).to_have_value(H)
    expect(portable.locator("#word-footer-text")).to_have_value(F)
    expect(portable.locator("#word-page-number")).to_be_checked()
    portable.close()
    second.once("dialog",lambda d:d.accept());second.locator("#word-recovery-delete").click()
    expect(second.locator("#word-recovery-status")).to_have_text("Encrypted local backup deleted.")
    assert encrypted(second) is None
    third=opened()
    third.locator("#word-page-number").check()
    enable(third)
    expect(third.locator("#word-recovery-status")).to_have_text("Encrypted backup saved on this device.",timeout=10000)
    third.close()
    fourth=opened()
    fourth.locator("#word-recovery-password").fill(PASSWORD)
    fourth.locator("#word-recovery-open").click()
    expect(fourth.locator("#word-recovery-status")).to_contain_text("Local backup restored.")
    expect(fourth.locator("#word-page-number")).to_be_checked()
    expect(fourth.locator("#word-header-text")).to_have_value("")
    expect(fourth.locator("#body")).to_have_value("")
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print("PASS: untouched tab no storage, standalone header/footer and numbering encrypted and recovered, drafts never overwrite local title or page numbering.")

