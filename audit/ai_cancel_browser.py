"""Synthetic browser regression for retry and image replacement after cancelling AI.
Uses a mock worker, no model downloads or actual AI inference. Run against loopback staging.
"""
import argparse, pathlib, tempfile, struct, zlib
from playwright.sync_api import sync_playwright, expect
p=argparse.ArgumentParser();p.add_argument('--base',default='http://127.0.0.1:8766');p.add_argument('--chromium');args=p.parse_args()
MOCK=r'''(() => {
 const RealWorker=window.Worker; window.aiPreparations=0;
 const source=`self.onmessage=({data:m})=>{
 if(m.action==='prepare'){self.mode=m.payload.mode;setTimeout(()=>self.postMessage({id:m.id,kind:'result',value:true}),150);return;}
 const img=m.payload.img;
 const value=self.mode==='sam'?[{mask:new Uint8Array(img.width*img.height).fill(255),score:1}]:img;
 self.postMessage({id:m.id,kind:'progress',message:'Synthetic inference'});
 setTimeout(()=>self.postMessage({id:m.id,kind:'result',value}),1600);
 };`;
 window.Worker=class extends RealWorker {
 constructor(url,options){if(!String(url).includes('/image-local/inference-worker.mjs')){super(url,options);return;}const u=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));super(u,options);URL.revokeObjectURL(u);}
 postMessage(m,...rest){if(m.action==='prepare')window.aiPreparations++;return super.postMessage(m,...rest);}
 };
})();'''
def png(path,w,h):
 def chunk(tag,data):return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data)&0xffffffff)
 path.write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress((b'\0'+b'\x80\x60\x40'*w)*h))+chunk(b'IEND',b''))
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
 root=pathlib.Path(tmp);first=root/'first.png';second=root/'second.png';png(first,192,128);png(second,160,120)
 browser=pw.chromium.launch(headless=True,**({'executable_path':args.chromium} if args.chromium else {}))
 for mode in ('portrait','deblur','sam'):
  ctx=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,accept_downloads=True,service_workers='block');ctx.add_init_script(MOCK);page=ctx.new_page();page.set_default_timeout(12000)
  page.goto(args.base+'/image-local/index.html');page.locator('#studio-mode').select_option(mode);prefix='adv-' if mode in ('sam','deblur') else '';panel=page.locator(('#advanced-panel' if prefix else '#basic-panel')+' [data-ai-progress]');sel=lambda id:page.locator('#'+prefix+id)
  sel('prepare').click();expect(sel('file')).to_be_enabled();sel('file').set_input_files(first)
  def ready():
   if mode=='sam':expect(sel('status')).to_contain_text('Tap the object');sel('source').click()
   expect(sel('run')).to_be_enabled()
  def cancel():
   sel('run').click();expect(panel).to_be_visible();expect(panel.locator('[data-ai-stage]')).to_contain_text('Synthetic inference');panel.get_by_role('button',name='Cancel processing').click();expect(panel).to_be_hidden();expect(sel('status')).to_contain_text('cancelled');expect(sel('file')).to_be_enabled();expect(sel('run')).to_be_enabled();expect(sel('download')).to_be_disabled()
  ready();cancel();page.wait_for_timeout(1700);expect(sel('download')).to_be_disabled()
  # Same image retry without manual preparation; cancel a second time.
  cancel();assert page.evaluate('aiPreparations')==2
  sel('clear').click();expect(sel('file')).to_be_enabled();expect(sel('run')).to_be_disabled();sel('file').set_input_files(second);ready();sel('run').click();expect(sel('download')).to_be_enabled(timeout=15000);assert page.evaluate('aiPreparations')==3
  with page.expect_download() as d:sel('download').click()
  d.value.save_as(root/(mode+'.png'));assert (root/(mode+'.png')).stat().st_size>0
  expect(sel('file')).to_be_enabled();expect(sel('run')).to_be_disabled();print('PASS:',mode,'cancel, retry, clear, replace, automatic reload, export',flush=True);ctx.close()
 browser.close()
print('3/3 synthetic AI cancellation workflows passed. Actual phone and real AI inference not tested.')
