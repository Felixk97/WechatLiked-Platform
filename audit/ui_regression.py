"""V43 supplemental UI regression. Run only against synthetic loopback staging.
No real files, external AI downloads, or changes to the installed application.
AI tests substitute a deterministic worker; real AI inference is tested separately.
"""
import pathlib, tempfile, traceback, sys
import pymupdf as fitz
from playwright.sync_api import sync_playwright, expect

BASE = 'http://127.0.0.1:8766'
# This is injected into the test page only. Use a genuine dedicated Web Worker,
# replacing model computations with deterministic, intentionally delayed results.
MOCK = r"""
(() => {
 const RealWorker = window.Worker;
 const source = `self.onmessage = ({data:m}) => {
   if(m.action==='prepare') {
     self.postMessage({id:m.id,kind:'progress',message:'Synthetic model preparation'});
     setTimeout(()=>self.postMessage({id:m.id,kind:'result',value:true}),150); return;
   }
   if(m.action==='infer') {
     const img=m.payload.img;
     self.postMessage({id:m.id,kind:'progress',message:'Synthetic worker inference'});
     setTimeout(()=>{
       const data=new Uint8ClampedArray(img.data);
       for(let y=0;y<img.height;y++) for(let x=0;x<img.width;x++)
         data[(y*img.width+x)*4+3]= x<img.width/2?0:255;
       self.postMessage({id:m.id,kind:'result',value:{data,width:img.width,height:img.height}});
     },3000);
   }
 };`;
 window.Worker=class extends RealWorker {
   constructor(url, options) {
     if(!String(url).includes('/image-local/inference-worker.mjs')) {super(url,options);return;}
     const mockURL=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
     super(mockURL,options); URL.revokeObjectURL(mockURL);
   }
 };
})();
"""
results=[]

def check(name, fn):
    print('RUN:',name,flush=True)
    try:
        fn(); results.append((name,True)); print('PASS:',name,flush=True)
    except Exception as exc:
        results.append((name,False)); print('FAIL:',name, str(exc)[:1500],flush=True)
        traceback.print_exc()

def go(page,path):
    response=page.goto(BASE+path,wait_until='domcontentloaded')
    assert response and response.ok, f'Cannot open {path}; check staging server'

def download(page,selector,path):
    with page.expect_download(timeout=30000) as d: page.locator(selector).click()
    d.value.save_as(path)
    assert path.stat().st_size>0

def dimensions(path):
    pix=fitz.Pixmap(str(path)); return pix.width,pix.height

with tempfile.TemporaryDirectory(prefix='lifecare-v43-ui-') as tmp:
    root=pathlib.Path(tmp); photo=root/'synthetic.png'; large=root/'large.png'
    for p,w,h in [(photo,192,128),(large,1600,1200)]:
        with fitz.open() as d:
            pg=d.new_page(width=w,height=h); pg.draw_rect(pg.rect,fill=(.8,.8,.8),color=None)
            pg.draw_rect(fitz.Rect(w*.25,h*.25,w*.75,h*.75),fill=(.2,.4,.7),color=None)
            pg.get_pixmap(alpha=False).save(p)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,args=['--no-proxy-server'])
        def fresh(mobile=False,mock=False):
            options={'accept_downloads':True,'service_workers':'block'}
            if mobile: options.update(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=2)
            ctx=browser.new_context(**options)
            if mock: ctx.add_init_script(MOCK)
            page=ctx.new_page();page.set_default_timeout(15000)
            page.on('pageerror',lambda e: print('Browser error:',str(e)[:400],flush=True))
            return ctx,page
        def dashboard():
            ctx,p=fresh(True)
            try:
                go(p,'/');p.locator('[data-view="tools"]').click()
                expect(p.get_by_text('Browser AI Studio',exact=True).first).to_be_visible()
                expect(p.get_by_text('Online AI Image Studio',exact=True)).to_have_count(0)
                q=p.locator('#q');expect(q).to_be_visible()
                qb=q.bounding_box();rb=p.locator('#refresh').bounding_box();sb=p.locator('#status-manual').bounding_box()
                assert qb['width']>=rb['width']+sb['width']-5,'Search not full width'
                assert qb['x']>=0 and qb['x']+qb['width']<=391,'Search outside viewport'
                q.fill('Browser AI');expect(p.get_by_text('Browser AI Studio',exact=True).first).to_be_visible()
                expect(p.get_by_text('PDF Studio',exact=True)).to_have_count(0)
            finally:ctx.close()
        def resize():
            ctx,p=fresh(True)
            try:
                go(p,'/studio/index.html?tool=image');expect(p.locator('#mode')).to_have_value('resize')
                expect(p.locator('#image-adjustments')).not_to_have_attribute('open','')
                p.locator('#image').set_input_files(photo);expect(p.locator('#before-info')).to_contain_text('192 × 128')
                p.locator('#scale').select_option('custom');p.locator('#width').fill('96');expect(p.locator('#height')).to_have_value('64')
                p.locator('#height').fill('80');expect(p.locator('#width')).to_have_value('120')
                p.locator('#run').click();expect(p.locator('#after-info')).to_contain_text('120 × 80')
                out=root/'resize.png';download(p,'#save',out);assert dimensions(out)==(120,80)
            finally:ctx.close()
        def pdf_layout():
            ctx,p=fresh(True)
            try:
                go(p,'/studio/index.html?tool=pdf');expect(p.locator('#quick-files')).to_be_visible()
                sec=p.locator('#pdf-editor-section');expect(sec).to_be_visible();assert sec.get_attribute('open') is None
                advanced=p.locator('summary').filter(has_text='Advanced local PDF tools')
                privacy=sec.locator('summary').filter(has_text='Privacy export, compression & comparison')
                expect(advanced).to_be_visible()
                expect(privacy).to_have_count(1)
                expect(privacy).to_be_hidden()
                sec.locator(':scope > summary').click();expect(sec).to_have_attribute('open','')
                expect(privacy).to_be_visible()
                privacy.click();expect(privacy.locator('..')).to_have_attribute('open','')
                privacy.click();expect(privacy.locator('..')).not_to_have_attribute('open','')
                sec.locator(':scope > summary').click();expect(sec).not_to_have_attribute('open','')
                expect(privacy).to_be_hidden();expect(advanced).to_be_visible()
            finally:ctx.close()
        def codes():
            ctx,p=fresh(True)
            try:
                go(p,'/studio/index.html?tool=codes');p.get_by_role('button',name='Scan codes',exact=True).click();expect(p.locator('#live')).to_be_visible();p.get_by_role('button',name='Generate codes',exact=True).click()
                p.locator('#auto-clean').uncheck();p.locator('#content').fill('LifeCare V43 synthetic 12345')
                p.locator('#generate').click();expect(p.locator('#info')).to_contain_text('QR decoded successfully')
                out=root/'qr.png';download(p,'#save',out)
                p.get_by_role('button',name='Scan codes',exact=True).click();p.get_by_text('Scan QR or barcode from an image instead',exact=True).click()
                p.locator('#scan').set_input_files(out);p.locator('#decode').click()
                expect(p.locator('#decoded')).to_have_value('LifeCare V43 synthetic 12345')
                expect(p.locator('#scan-feedback')).to_be_visible();expect(p.locator('#scan-title')).to_contain_text('QR code detected')
                p.get_by_role('button',name='Generate codes',exact=True).click();p.locator('#type').select_option('CODE128');p.locator('#generate').click();expect(p.locator('#info')).to_contain_text('Barcode generated')
                download(p,'#save',root/'barcode.png')
            finally:ctx.close()
        def ai_switch_and_cancel():
            ctx,p=fresh(mock=True)
            try:
                go(p,'/image-local/index.html');pick=p.locator('#studio-mode')
                assert pick.locator('option').evaluate_all('(els)=>els.map(e=>e.value)')==['portrait','general','upscale','upscale4','photo','deblur','sam']
                for mode in ['sam','deblur']:
                    pick.select_option(mode);expect(p.locator('#advanced-panel')).to_be_visible();expect(p.locator('#basic-panel')).to_be_hidden()
                    p.locator('#adv-prepare').click();expect(p.locator('#adv-file')).to_be_enabled()
                    p.locator('#adv-file').set_input_files(photo)
                    if mode=='sam':
                        expect(p.locator('#adv-status')).to_contain_text('Tap the object');p.locator('#adv-source').click()
                    p.locator('#adv-run').click();panel=p.locator('#advanced-panel [data-ai-progress]');expect(panel).to_be_visible()
                    expect(panel.locator('[data-ai-clock]')).not_to_have_text('0m 00s',timeout=2500)
                    panel.get_by_role('button',name='Cancel processing').click();expect(panel).to_be_hidden()
                    expect(p.locator('#adv-status')).to_contain_text('cancelled');expect(p.locator('#adv-download')).to_be_disabled()
                    expect(p.locator('#adv-prepare')).to_be_enabled();p.wait_for_timeout(3300)
                    expect(p.locator('#adv-download')).to_be_disabled()
                # Retry deblur with deterministic worker output; not a quality test.
                p.locator('#adv-prepare').click();expect(p.locator('#adv-file')).to_be_enabled();p.locator('#adv-file').set_input_files(photo)
                p.locator('#adv-run').click();expect(p.locator('#adv-download')).to_be_enabled(timeout=15000)
                out=root/'retry.png';download(p,'#adv-download',out);assert dimensions(out)==(192,128)
            finally:ctx.close()
        def mask():
            ctx,p=fresh(mock=True)
            try:
                go(p,'/image-local/index.html');p.locator('#quality').select_option('high');p.locator('#prepare').click()
                expect(p.locator('#file')).to_be_enabled();p.locator('#file').set_input_files(large);p.locator('#run').click()
                editor=p.locator('#mask-editor');expect(editor).to_be_visible(timeout=30000)
                assert editor.evaluate('(e)=>[e.width,e.height]')==[1024,768]
                expect(p.locator('#export-size')).to_contain_text('1600 × 1200')
                # Use actual pointer clicks on a deterministic transparent/opaque mask.
                def alpha(x,y):return editor.evaluate('(e,p)=>e.getContext("2d").getImageData(p[0],p[1],1,1).data[3]',[x,y])
                def paint(x,y):
                    editor.scroll_into_view_if_needed();b=editor.bounding_box();editor.click(position={'x':b['width']*x/1024,'y':b['height']*y/768});p.wait_for_timeout(100)
                p.locator('#restore').click();assert alpha(256,384)==0;paint(256,384);assert alpha(256,384)>200
                p.locator('#undo').click();assert alpha(256,384)==0;p.locator('#redo').click();assert alpha(256,384)>200
                p.locator('#erase').click();assert alpha(768,384)==255;paint(768,384);assert alpha(768,384)<30
                p.locator('#undo').click();assert alpha(768,384)==255
                p.locator('#zoom').select_option('2');p.locator('#navigate').check();expect(p.locator('#navigate')).to_be_checked()
                out=root/'refined.png';download(p,'#download',out);assert dimensions(out)==(1600,1200)
                expect(p.locator('#results')).to_be_hidden()
            finally:ctx.close()
        for name,fn in [('Mobile dashboard search and separate AI access',dashboard),('Image resize and aspect lock, PNG export',resize),('Compact PDF sections',pdf_layout),('QR round trip and barcode generation',codes),('Unified AI, timer, cancellation and retry (simulated inference)',ai_switch_and_cancel),('Automatic AI sizing, mask edit, undo/redo, export (simulated inference)',mask)]:
            if "--pdf-only" not in sys.argv or fn is pdf_layout:
                check(name,fn)
        browser.close()
print('\nUI REGRESSION: %d/%d passed'%(sum(ok for _,ok in results),len(results)),flush=True)
print('Scope: synthetic loopback Chromium; no physical camera, phone touch, AI accuracy, real inference cancellation, or security certification.',flush=True)
sys.exit(0 if all(ok for _,ok in results) else 1)
