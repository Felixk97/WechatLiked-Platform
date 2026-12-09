"""One-model browser AI smoke test with generated artwork. No cloud inference API.
Downloads optional model weights, potentially large. Pass one model explicitly.
Requires built assets and `python audit/local_staging.py --enable-ai`.
Checks real model execution and PNG download, not semantic quality.
"""
import argparse, pathlib, tempfile, time
import pymupdf as fitz
from playwright.sync_api import sync_playwright

import time

def wait_for_condition(page, expression, timeout=120000):
    session = page.context.new_cdp_session(page)
    deadline = time.monotonic() + timeout / 1000
    try:
        while time.monotonic() < deadline:
            result = session.send("Runtime.evaluate", {
                "expression": "Boolean(" + expression + ")",
                "returnByValue": True,
                "allowUnsafeEvalBlockedByCSP": False
            })
            if "exceptionDetails" not in result and result.get("result", {}).get("value") is True:
                return
            page.wait_for_timeout(250)
        raise TimeoutError("Condition not reached: " + expression)
    finally:
        session.detach()



p=argparse.ArgumentParser()
p.add_argument('--model',required=True,choices=['portrait','general','upscale','upscale4','photo','sam','deblur'])
p.add_argument('--timeout',type=int,default=600,help='Seconds allowed for each download/preparation or inference stage')
args=p.parse_args()
if not 30<=args.timeout<=1800:p.error('timeout must be 30–1800 seconds')
origin='http://127.0.0.1:8766';advanced=args.model in ('sam','deblur')
flags=['--no-proxy-server']
with tempfile.TemporaryDirectory(prefix='lifecare-ai-synthetic-') as folder:
    root=pathlib.Path(folder);source=root/'synthetic.png';out=root/'result.png'
    with fitz.open() as doc:
        pg=doc.new_page(width=192,height=192)
        pg.draw_rect(pg.rect,color=None,fill=(0.9,0.92,0.96))
        pg.draw_circle((96,54),27,color=None,fill=(0.8,0.6,0.4))
        pg.draw_rect((55,91,137,165),color=None,fill=(0.15,0.35,0.7))
        pg.draw_circle((85,50),3,color=None,fill=(0,0,0));pg.draw_circle((107,50),3,color=None,fill=(0,0,0))
        pg.get_pixmap(alpha=False).save(source)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,args=flags);ctx=browser.new_context(accept_downloads=True);page=ctx.new_page();page.set_default_timeout(30000)
        page.on('pageerror',lambda e:print('Browser error:',str(e)[:300],flush=True))
        page.on('requestfailed',lambda r:print('Request failed:',r.url.split('?')[0][:160],r.failure,flush=True))
        page.goto(origin+'/image-local/index.html')
        page.locator('#studio-mode').select_option(args.model)
        def sel(name): return '#'+('adv-' if advanced else '')+name
        def wait_for(selector,stage):
            start=time.monotonic();previous=None
            while time.monotonic()-start<args.timeout:
                status=page.locator(sel('status')).inner_text(timeout=120000)
                if status!=previous:print(stage+': '+status,flush=True);previous=status
                if status.startswith(('Model unavailable','Processing failed','AI tools are disabled','Cannot verify administrator')):raise RuntimeError(status)
                if page.locator(selector).is_enabled():return
                page.wait_for_timeout(500)
            raise TimeoutError(stage+' timed out; last status: '+str(previous))
        wait_for(sel('prepare'),'Setup')
        print('Preparing '+args.model+' (model files may be large).',flush=True);started=time.perf_counter();page.locator(sel('prepare')).click();wait_for(sel('file'),'Prepare');print(f'Model preparation elapsed seconds: {time.perf_counter()-started:.3f}',flush=True)
        page.locator(sel('file')).set_input_files(source)
        if args.model=='sam':
            wait_for_condition(page, "document.getElementById('adv-status').textContent.includes('Tap the object')",timeout=30000)
            canvas=page.locator(sel('source'));box=canvas.bounding_box();canvas.click(position={'x':box['width']*.5,'y':box['height']*.6})
        wait_for(sel('run'),'Image');started=time.perf_counter();page.locator(sel('run')).click();wait_for(sel('download'),'Inference');print(f'Inference workflow elapsed seconds (includes UI wait): {time.perf_counter()-started:.3f}',flush=True)
        with page.expect_download(timeout=30000) as dl:page.locator(sel('download')).click()
        dl.value.save_as(out);pix=fitz.Pixmap(str(out));factor=2 if args.model=='upscale' else 4 if args.model in ('upscale4','photo') else 1
        assert (pix.width,pix.height)==(192*factor,192*factor),f'Unexpected PNG size: {pix.width}x{pix.height}'
        if args.model in ('portrait','general','sam'):assert pix.alpha,'Expected transparent PNG output'
        assert page.locator(sel('file')).evaluate('(e)=>e.files.length')==0,'File selection was not cleared'
        print(f'PASS: {args.model} real browser inference, PNG {pix.width}×{pix.height}, file selection cleared.',flush=True)
        print('Smoke test only: visual cutout/restoration accuracy, model licensing and mobile compatibility are not verified.',flush=True)
        ctx.close();browser.close()
