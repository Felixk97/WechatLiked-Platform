"""Staging or built local-toolkit end-to-end audit with synthetic PDFs. No real documents or passwords.
Requires: python -m pip install playwright pymupdf; python -m playwright install chromium
Usage: python audit/privacy_browser.py https://your-staging-site.netlify.app
This is a first-party test aid, not independent security certification or packet capture.
"""
import argparse, tempfile, pathlib, urllib.parse, zipfile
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



p=argparse.ArgumentParser();p.add_argument('url');p.add_argument('--chromium',help='Approved Chromium executable');p.add_argument('--local-toolkit',action='store_true',help='Test built standalone toolkit on loopback; skips PWA/network-policy checks');p.add_argument('--local-staging',action='store_true',help='Synthetic loopback staging with production-like static headers');p.add_argument('--languages',action='store_true',help='Also test Malay and simplified/traditional Chinese OCR');args=p.parse_args()
base=args.url.rstrip('/');u=urllib.parse.urlsplit(base)
if args.local_staging and args.local_toolkit:raise SystemExit('Choose one local mode.')
if args.local_staging:
    if base!='http://127.0.0.1:8766':raise SystemExit('Use http://127.0.0.1:8766 with audit/local_staging.py.')
elif args.local_toolkit:
    if u.scheme!='http' or u.hostname!='127.0.0.1' or u.port!=8765:raise SystemExit('Use http://127.0.0.1:8765 with the built standalone toolkit.')
else:
    if u.scheme!='https':raise SystemExit('Use an HTTPS staging deployment or --local-toolkit.')
origin=f'{u.scheme}://{u.netloc}'
with tempfile.TemporaryDirectory(prefix='lifecare-synthetic-') as tmp:
    tmp=pathlib.Path(tmp);sentinel='SYNTHETIC PRIVACY TEST 426813';a=tmp/'dummy-a.pdf';b=tmp/'dummy-b.pdf'
    for path in [a,b]:
        d=fitz.open();page=d.new_page();page.insert_text((72,100),sentinel,fontsize=22);d.save(path);d.close()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-proxy-server'] if args.local_staging else [])
        ctx=browser.new_context(accept_downloads=True);page=ctx.new_page();page.set_default_timeout(120000)
        if not args.local_toolkit:
            page.goto(base);wait_for_condition(page, "navigator.serviceWorker.controller !== null",timeout=120000)
            wait_for_condition(page, "JSON.parse(localStorage.getItem('lifecare-offline-policy-v1')||'{}').tools?.includes('pdf') === true",timeout=30000)
            page.goto(origin+'/offline-tools/index.html')
            for c in page.locator('[data-id]').all():
                if c.get_attribute('data-id')=='pdf' or (args.languages and c.get_attribute('data-id')=='ocrLanguages'):c.check()
                else:c.uncheck()
            page.locator('#prepare').click();wait_for_condition(page, "document.querySelector('[data-status=pdf]').textContent==='Software cached'",timeout=240000)
            if args.languages:wait_for_condition(page, "document.querySelector('[data-status=ocrLanguages]').textContent==='Language software cached'",timeout=240000)
        # Register browser request observation after preparation. Cached software requests are permitted;
        # for strict verification additionally inspect an independent network proxy or packet capture.
        unexpected=[];observed=[]
        def observe(req):
            url=urllib.parse.urlsplit(req.url)
            if url.scheme in ('blob','data'):return
            observed.append((req.method,url.path))
            if req.method!='GET' or f'{url.scheme}://{url.netloc}'!=origin or not url.path.startswith('/studio/') or req.post_data or sentinel in req.url:unexpected.append((req.method,url.path))
        ctx.on('request',observe)
        def open_session(offline=False):
            page.goto(origin+'/studio/index.html?tool=pdf'+('' if args.local_toolkit else '&offline=1' if offline else '&private=1'))
            if not args.local_toolkit:page.locator('#attest').check();page.locator('#unlock').click()
            page.locator('#quick-files').wait_for(state='visible')
        def download(button,target):
            print('RUN:',button,flush=True)
            try:
                with page.expect_download(timeout=180000) as dl:page.locator(button).click()
                dl.value.save_as(target);page.locator('#session-finished').wait_for(state='visible')
            except Exception:
                if page.locator('#status').count():print('Studio status:',page.locator('#status').inner_text(timeout=5000)[:500],flush=True)
                raise
        open_session();page.locator('#quick-files').set_input_files([a,b]);merged=tmp/'merged.pdf';download('#quick-merge',merged)
        with fitz.open(merged) as d:assert len(d)==2 and sentinel in d[0].get_text()
        print('PASS: synthetic local merge and automatic session cleanup')
        # Simple native text edit fixture uses a literal Tj stream, not a hex/TJ array.
        simple=tmp/'simple.pdf'
        with fitz.open() as d:
            pg=d.new_page();pg.insert_text((72,100),'Alpha',fontsize=12);ref=pg.get_contents()[0];d.update_stream(ref,d.xref_stream(ref).replace(b'[<416c706861>]TJ',b'(Alpha) Tj'));d.save(simple)
        open_session();page.locator('details').filter(has_text='Advanced local PDF tools').first.locator(':scope > summary').click();page.locator('#advanced-file').set_input_files(simple);page.locator('details').filter(has_text='Replace existing PDF text (limited native edit)').last.locator(':scope > summary').click();page.locator('#native-text-find').fill('Alpha');page.locator('#native-text-replace').fill('Bravo');page.once('dialog',lambda dialog:dialog.accept());edited=tmp/'edited.pdf';download('#native-text-run',edited)
        with fitz.open(edited) as d:assert d[0].get_text().strip()=='Bravo'
        print('PASS: limited native PDF text replacement and independent text extraction')
        open_session();page.locator('details').filter(has_text='Advanced local PDF tools').first.locator(':scope > summary').click();page.locator('#advanced-file').set_input_files(a);page.locator('#opening-password').fill('Synthetic-Open-426813');page.locator('#owner-password').fill('Synthetic-Owner-426813');encrypted=tmp/'encrypted.pdf';download('#encrypt-local',encrypted)
        with fitz.open(encrypted) as d:
            assert d.needs_pass and not d.authenticate('wrong') and d.authenticate('Synthetic-Open-426813') and sentinel in d[0].get_text();assert 'AES' in (d.metadata.get('encryption') or '') and '256' in d.metadata['encryption']
        print('PASS: AES-256 output opens only with the supplied password')
        open_session();page.locator('details').filter(has_text='Advanced local PDF tools').first.locator(':scope > summary').click();page.locator('#advanced-file').set_input_files(a);ocr=tmp/'ocr.txt';download('#ocr-local',ocr);assert '426813' in ocr.read_text()
        print('PASS: local OCR synthetic text recognition')
        # Create a genuinely image-only input: recognition cannot rely on selectable PDF text.
        scanned=tmp/'scanned.pdf'
        with fitz.open(a) as src, fitz.open() as scan:
            pix=src[0].get_pixmap(matrix=fitz.Matrix(2,2),alpha=False)
            sp=scan.new_page(width=src[0].rect.width,height=src[0].rect.height)
            sp.insert_image(sp.rect,stream=pix.tobytes('png'));scan.save(scanned)
        with fitz.open(scanned) as d:assert not d[0].get_text().strip()
        if not args.local_toolkit:ctx.set_offline(True)
        try:
            open_session();page.locator('details').filter(has_text='Advanced local PDF tools').first.locator(':scope > summary').click();page.locator('#advanced-file').set_input_files(scanned);searchable=tmp/'searchable.pdf';download('#ocr-searchable',searchable)
            with fitz.open(searchable) as d:assert len(d)==1 and '426813' in d[0].get_text()
            print('PASS: searchable PDF created from image-only input')
            open_session();page.locator('details').filter(has_text='Advanced local PDF tools').first.locator(':scope > summary').click();page.locator('#advanced-file').set_input_files(scanned);word=tmp/'ocr.docx';download('#ocr-word',word)
            with zipfile.ZipFile(word) as z:assert b'426813' in z.read('word/document.xml')
            assert page.locator('#session-finished').is_visible()
            print('PASS: OCR editable Word and cleanup')
        finally:
            if not args.local_toolkit:ctx.set_offline(False)
        # Redaction: source carries selectable text, metadata, link and attachment.
        marked=tmp/'marked.pdf'
        with fitz.open(a) as d:
            d.set_metadata({'author':sentinel});d.embfile_add('synthetic.txt',sentinel.encode());d[0].insert_link({'kind':fitz.LINK_URI,'from':fitz.Rect(72,200,150,220),'uri':'https://example.invalid/synthetic'});d.save(marked)
        open_session();page.locator('#pdf-editor-section > summary').click();page.locator('#pdf').set_input_files(marked);preview=page.locator('#pdf-preview');preview.wait_for(state='visible');wait_for_condition(page, "document.querySelector('#pdf-preview').width>1")
        # Mark a full-width band containing the line at y=100pt on an A4 page.
        preview.scroll_into_view_if_needed();box=preview.bounding_box();preview.click(position={'x':box['width']*.02,'y':box['height']*.075});page.locator('#pdf-insert-section > summary').click();page.locator('#mark-width').fill('560');page.locator('#mark-height').fill('75');page.get_by_text('Privacy export, compression & comparison',exact=True).click();page.locator('#redact-add').click();wait_for_condition(page, "document.querySelector('#redaction-count').textContent.includes('1 marked')")
        page.once('dialog',lambda dialog:dialog.accept());redacted=tmp/'redacted.pdf';download('#raster-export',redacted)
        with fitz.open(redacted) as d:
            assert len(d)==1 and not d[0].get_text().strip() and not d.embfile_count() and not d[0].get_links() and sentinel not in str(d.metadata)
            pix=d[0].get_pixmap();assert max(pix.pixel(80,95))<15
        print('PASS: synthetic raster redaction, metadata/attachment/link removal and black pixel check')
        open_session();page.locator('details').filter(has_text='Advanced local PDF tools').first.locator(':scope > summary').click();page.locator('#advanced-file').set_input_files(scanned);page.locator('#word-images').check();word_images=tmp/'images.docx';download('#layout-word',word_images)
        with zipfile.ZipFile(word_images) as z:assert any(n.startswith('word/media/') and n.endswith('.png') for n in z.namelist())
        print('PASS: browser Word conversion packages supported raster images')
        if args.languages:
            # Render synthetic language phrases to pixels so OCR cannot copy a text layer.
            for code,phrase,font,expected in [('msa','Selamat pagi 426813','helv','selamatpagi'),('chi_sim','你好世界 426813','china-s','你好世界'),('chi_tra','醫療健康 426813','china-t','醫療健康')]:
                lang_pdf=tmp/(code+'.pdf')
                with fitz.open() as src, fitz.open() as raster:
                    pg=src.new_page(width=595,height=300);pg.insert_text((48,100),phrase,fontname=font,fontsize=42)
                    pix=pg.get_pixmap(matrix=fitz.Matrix(2,2),alpha=False)
                    rp=raster.new_page(width=595,height=300);rp.insert_image(rp.rect,stream=pix.tobytes('png'));raster.save(lang_pdf)
                open_session();page.get_by_text('Advanced local PDF tools (experimental)',exact=True).click();page.locator('#advanced-file').set_input_files(lang_pdf);page.locator('#ocr-lang').select_option(code)
                out=tmp/(code+'.txt');download('#ocr-local',out);result=''.join(out.read_text().lower().split());assert expected in result and '426813' in result, f'OCR fixture mismatch ({code}): {result[:150]}'
                print('PASS: synthetic multilingual OCR',code,flush=True)
        if args.local_toolkit:
            assert not unexpected, f'Unexpected browser-observed requests: {unexpected}'
            print('LOCAL OUTPUT CHECK ONLY: not a PWA, protected-cache or independent network audit.');ctx.close();browser.close();raise SystemExit(0)
        assert not unexpected, f'Unexpected browser-observed requests: {unexpected}'
        print(f'PASS: {len(observed)} browser-observed HTTP requests stayed on expected Studio paths. Cached requests may appear here.')
        # CSP and service worker probes are synthetic, and cannot establish absolute non-egress.
        open_session();probes=page.evaluate("""async()=>Promise.all(['/api/apps','https://example.invalid/lifecare-audit'].map(async u=>{try{return !(await fetch(u,{method:'POST',body:'synthetic-audit'})).ok}catch{return true}}))""")
        assert all(probes);print('PASS: prohibited POST probes rejected')
        probes=page.evaluate("""async()=>Promise.all(['/api/apps?audit=synthetic','https://example.invalid/lifecare-audit'].map(async u=>{try{return !(await fetch(u)).ok}catch{return true}}))""")
        assert all(probes);print('PASS: prohibited GET probes rejected')
        # Exercise the actual offline gate in addition to private mode.
        ctx.set_offline(True)
        try:
            open_session(offline=True);page.locator('#quick-files').set_input_files([a,b]);offline_merge=tmp/'offline-merged.pdf';download('#quick-merge',offline_merge)
            with fitz.open(offline_merge) as d:assert len(d)==2 and sentinel in d[0].get_text()
            print('PASS: fully offline browser-context merge',flush=True)
            open_session(offline=True);page.locator('#quick-files').set_input_files([a,b]);ctx.set_offline(False);page.locator('#session-finished').wait_for(state='visible')
            print('PASS: offline session closes when browser reconnects',flush=True)
        finally:ctx.set_offline(False)
        ctx.close();browser.close()

        if args.local_staging:print('LOCAL STAGING ONLY: synthetic API and trusted HTTP test origin; not deployed HTTPS, device firewall, or independent security audit.',flush=True)
