"""Synthetic fixture: actual browser crypto, IndexedDB and Web Locks, not a production build."""
import pathlib,json,os
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
JS=(ROOT/'public/studio/data.mjs').read_text()
HTML='''<!doctype html><meta charset=utf-8><main></main><script type="module">import {mountWorkspaceRecovery} from '/data.mjs';const kind=new URL(location.href).searchParams.get('kind')||'excel';let content='',rev=0;window.setFixture=t=>{content=t;rev++};window.getFixture=()=>content;mountWorkspaceRecovery({kind,host:document.querySelector('main'),active:()=>true,revision:()=>content?rev:null,snapshot:()=>content,restore:t=>{content=t;rev++;return true},onCleanup:()=>{}});window.ready=true;</script>'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('LIFECARE_CHROMIUM') or ('/usr/bin/chromium' if pathlib.Path('/usr/bin/chromium').is_file() else None),headless=True,args=['--no-sandbox']);context=browser.new_context();report=[];errors=[]
    context.route('https://lc-recovery.test/**',lambda r:r.fulfill(content_type='application/javascript' if r.request.url.endswith('/data.mjs') else 'text/html',body=JS if r.request.url.endswith('/data.mjs') else HTML))
    def open_page(kind,params=''):
        page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());page.goto('https://lc-recovery.test/?kind='+kind+params,timeout=5000);page.wait_for_function('window.ready===true',timeout=5000);page.locator('summary').click();return page
    def note(page,text):page.locator('[role=status]').filter(has_text=text).wait_for(timeout=8000)
    def password(page,value='Synthetic recovery password'):page.locator('input[type=password]').fill(value)
    def record(name):report.append({'name':name,'status':'PASS'})
    for kind in ('excel','design'):
        page=open_page(kind);note(page,'Automatic backup is off');page.evaluate("setFixture('synthetic fixture 000137')");password(page);page.get_by_role('button',name='Enable backup').click();note(page,'Encrypted backup saved');record(kind+' opt-in autosave')
        encrypted=page.evaluate('''async kind=>{let req=indexedDB.open('lifecare-'+kind+'-recovery-v1',1);const db=await new Promise((res,rej)=>{req.onsuccess=()=>res(req.result);req.onerror=rej});const tx=db.transaction('encrypted','readonly');const r=tx.objectStore('encrypted').get('draft');const record=await new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=rej});db.close();return {keys:Object.keys(record).sort(),plain:(await record.file.text()).includes('synthetic fixture 000137')}}''',kind)
        assert encrypted=={'keys':['file','id'],'plain':False},encrypted;record(kind+' ciphertext-only storage')
        other=open_page(kind);note(other,'Encrypted backup available');password(other);other.get_by_role('button',name='Restore',exact=True).click();note(other,'Another tab is using recovery');record(kind+' concurrent writer protected');other.close()
        page.close();page=open_page(kind);note(page,'Encrypted backup available');password(page,'Incorrect password 123');page.get_by_role('button',name='Restore',exact=True).click();note(page,'Wrong password');assert page.evaluate('getFixture()')=='';record(kind+' wrong password rejected')
        password(page);page.get_by_role('button',name='Restore',exact=True).click();note(page,'Backup restored');assert page.evaluate('getFixture()')=='synthetic fixture 000137';record(kind+' restore after close')
        page.get_by_role('button',name='Delete backup').click();note(page,'Encrypted backup deleted');assert page.get_by_role('button',name='Restore',exact=True).is_disabled();record(kind+' delete backup');page.close()
    page=open_page('excel','&private=1');note(page,'Unavailable');assert page.get_by_role('button',name='Enable backup').is_disabled();record('network-restricted recovery disabled');page.close();assert not errors,errors;record('no uncaught browser errors');browser.close()
    print(json.dumps({'scope':'source-only synthetic fixture','checks':report,'passed':len(report)},indent=2))
