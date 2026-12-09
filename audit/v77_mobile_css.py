"""Synthetic controls with actual Studio CSS; not end-to-end app acceptance."""
import pathlib
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
css=(root/'public/studio/studio.css').read_text()
fixture='''<meta name="viewport" content="width=device-width,initial-scale=1"><main id="work"><div class="card"><details open><summary>Design layers</summary><label>New group name<input maxlength="40"></label><div class="row"><button>Group checked layers</button><button>Ungroup active group</button></div><div id="d-layers"><div class="layer-select-row"><input aria-label="Select long layer name" type="checkbox"><button>UnusuallyLongLayerNameWithoutSpacesForNarrowScreens</button></div></div><label>Vertical merges<textarea rows="3">1,2,1,3</textarea></label></details></div></main>'''
with sync_playwright() as p:
 kw={'headless':True}
 if pathlib.Path('/usr/bin/chromium').exists():kw.update(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 b=p.chromium.launch(**kw)
 for width in (320,360,390,430,768):
  page=b.new_page(viewport={'width':width,'height':800});page.set_content('<html><head><style>'+css+'</style></head><body>'+fixture+'</body></html>');size=page.evaluate('({w:document.documentElement.scrollWidth,v:document.documentElement.clientWidth})');assert size['w']<=size['v']+2,(width,size);assert all(e.bounding_box()['height']>=44 for e in page.locator('button').all());print('PASS new-control CSS fixture:',width);page.close()
 b.close()
