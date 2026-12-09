"""Actual Offline Tools UI and SW: failed preparation keeps verified tools usable."""
import collections, os, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

public=Path(os.getenv("LIFECARE_PUBLIC","public")).resolve()
assert (public/"sw.js").is_file()
fail=set()
counts=collections.Counter()
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=str(public),**kwargs)
    def log_message(self,*args):pass
    def do_GET(self):
        path=urlsplit(self.path).path
        counts[path]+=1
        if path in fail:
            self.send_error(503,"Fictional preparation asset temporarily unavailable")
            return
        super().do_GET()
    def end_headers(self):
        self.send_header("Cache-Control","no-store")
        super().end_headers()
server=ThreadingHTTPServer(("127.0.0.1",0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{server.server_port}"
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.getenv("LIFECARE_CHROMIUM") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
        ctx=browser.new_context(viewport={"width":1280,"height":850})
        errors=[]
        pg=ctx.new_page();pg.set_default_timeout(13000)
        pg.on("pageerror",lambda e:errors.append(str(e)))
        pg.goto(base+"/offline-tools/index.html")
        # Work around private production settings only: use a fictional workspace and the actual root SW.
        pg.evaluate("""async()=>{localStorage.setItem('lifecare-offline-policy-v1',
            JSON.stringify({tools:['text','word'],privacyMode:'standard',theme:'light',saved:Date.now()}));
            await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready}""")
        pg.wait_for_function("Boolean(navigator.serviceWorker.controller)")
        pg.reload()
        text=pg.locator("[data-status=text]")
        word=pg.locator("[data-status=word]")
        prepare=pg.locator("#prepare")
        status=pg.locator("#status")
        check_text=pg.locator("[data-id=text]")
        check_word=pg.locator("[data-id=word]")
        expect(status).to_contain_text("Software cache checked.",timeout=30000)
        check_word.uncheck()
        prepare.click()
        expect(text).to_have_text("Software cached",timeout=30000)
        expect(word).to_have_text("Not prepared / cache missing")
        expect(pg.locator("[data-private=text]")).to_have_attribute("aria-disabled","false")
        fail.add("/studio/vendor/zip.js")
        before=counts["/studio/vendor/zip.js"]
        check_text.uncheck();check_word.check()
        prepare.click()
        expect(prepare).to_be_enabled(timeout=30000)
        expect(status).to_contain_text("Software asset unavailable: /studio/vendor/zip.js")
        assert counts["/studio/vendor/zip.js"]==before+1,counts
        expect(text).to_have_text("Software cached")
        expect(word).to_have_text("Not prepared / cache missing")
        expect(pg.locator("[data-private=text]")).to_have_attribute("aria-disabled","false")
        expect(pg.locator("[data-private=word]")).to_have_attribute("aria-disabled","true")
        # The actually retained tool must also be available with network disabled.
        ctx.set_offline(True)
        expect(pg.locator("[data-open=text]")).to_have_attribute("aria-disabled","false",timeout=30000)
        expect(pg.locator("[data-open=word]")).to_have_attribute("aria-disabled","true")
        cached_href=pg.locator("[data-open=text]").get_attribute("href")
        assert cached_href.endswith("&offline=1"),cached_href
        cached=ctx.new_page()
        cached.goto(base+cached_href)
        expect(cached.locator("#gate-status")).to_contain_text("Software cache ready",timeout=30000)
        cached.locator("#attest").check()
        cached.locator("#unlock").click()
        expect(cached.locator("#heading")).to_have_text("Text Studio",timeout=30000)
        cached.close()
        ctx.set_offline(False)
        expect(prepare).to_be_enabled(timeout=30000)
        fail.clear()
        before=counts["/studio/vendor/zip.js"]
        shared=counts["/studio/studio.css"]
        prepare.click()
        expect(word).to_have_text("Software cached",timeout=30000)
        expect(text).to_have_text("Software cached")
        assert counts["/studio/vendor/zip.js"]==before+1,counts
        assert counts["/studio/studio.css"]==shared,counts
        # A failed recheck must not preserve old readiness when required cached bytes disappear.
        pg.evaluate("""async()=>{const keys=await caches.keys(),pack=keys.find(k=>k.startsWith('lifecare-tools-'));
            await (await caches.open(pack)).delete('/studio/studio.css')}""")
        fail.add("/studio/studio.css")
        prepare.click()
        expect(prepare).to_be_enabled(timeout=30000)
        expect(status).to_contain_text("Software asset unavailable: /studio/studio.css")
        expect(text).to_have_text("Not prepared / cache missing")
        expect(word).to_have_text("Not prepared / cache missing")
        expect(pg.locator("[data-private=text]")).to_have_attribute("aria-disabled","true")
        assert not errors,errors
        browser.close()
        print("PASS actual Offline Tools: proven intact cache stays visible and opens offline after a 503; retry reuses base; missing base cannot appear ready.")
finally:
    server.shutdown();server.server_close()

