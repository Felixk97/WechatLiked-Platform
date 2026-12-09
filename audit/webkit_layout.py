"""Preliminary WebKit layout smoke tests on loopback. Not iOS device testing."""
from playwright.sync_api import sync_playwright
BASE='http://127.0.0.1:8766'
with sync_playwright() as p:
    b=p.webkit.launch(headless=True)
    for width,height in [(320,568),(390,844),(430,932),(1024,768)]:
        ctx=b.new_context(viewport={'width':width,'height':height},device_scale_factor=2,has_touch=True,is_mobile=True)
        page=ctx.new_page()
        for path,selector in [('/', '#q'),('/image-local/index.html','#studio-mode'),('/sample-tally/index.html','#code'),('/studio/index.html?tool=image','#work')]:
            response=page.goto(BASE+path,wait_until='domcontentloaded');assert response and response.ok,path
            page.locator(selector).wait_for(state='attached');page.wait_for_timeout(300)
            size=page.evaluate('({w:document.documentElement.scrollWidth,v:document.documentElement.clientWidth})')
            assert size['w']<=size['v']+2,(width,path,size)
            print(f'PASS: WebKit {width}×{height} {path}',flush=True)
        ctx.close()
    b.close()
print('Scope: WebKit rendering only; no iPhone PWA installation, physical camera, gestures, or inference verified.')
