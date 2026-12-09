"""Chromium CSS-only checks using synthetic controls and actual Studio stylesheet.
No application scripts, camera, network or physical device. Works with set_content
when page navigation is blocked; does not bypass the browser navigation policy.
"""
import pathlib
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
css=(root/'public/studio/studio.css').read_text()
fixture='''<meta name="viewport" content="width=device-width,initial-scale=1"><main id="work"><div class="card"><details open><summary>Group summaries and native PivotTables</summary><div class="fields"><label>Row field<input type="number" value="1"></label><label>Column field<input type="number" value="2"></label><label>Numeric value column<input type="number" value="3"></label></div><label>Multiple numeric value columns (comma separated, e.g. 2,3,4)<input id="pivot-measures" value="2,3,4"></label><button>Download native multi-measure PivotTable</button><button>Download native two-field PivotTable</button><button>Preserve page appearance in Word</button><div class="scroll-table"><table><tr>'''+('<td>Example long column heading</td>'*16)+'''</tr></table></div></details></div></main>'''
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width in (320,360,390,430,768):
  page=b.new_page(viewport={'width':width,'height':800});page.set_content('<html><head><style>'+css+'</style></head><body>'+fixture+'</body></html>');size=page.evaluate('({w:document.documentElement.scrollWidth,v:document.documentElement.clientWidth})');assert size['w']<=size['v']+2,(width,size);assert all(x['height']>=44 for x in [e.bounding_box() for e in page.locator('button').all()]);print('PASS synthetic CSS fixture:',width);page.close()
 b.close()
