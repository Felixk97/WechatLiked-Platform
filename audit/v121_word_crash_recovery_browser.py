"""Real local Word Studio crash-recovery test. No external account or real documents."""
import os,time
from playwright.sync_api import sync_playwright

BASE=os.getenv('LIFECARE_TEST_URL','http://127.0.0.1:18792').rstrip('/')
PASSWORD='synthetic backup password'
SECRET='Fictional private document 79245'
DB='lifecare-word-recovery-v1'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('LIFECARE_CHROMIUM') or None,headless=True,args=['--no-sandbox'])
    c=b.new_context(viewport={'width':1440,'height':960})
    errors=[];externals=[]
    c.on('request',lambda req:externals.append(req.url) if not req.url.startswith((BASE+'/','blob:','data:')) else None)
    def open_word(extra=''):
        pg=c.new_page();pg.on('pageerror',lambda err:errors.append(str(err)));pg.set_default_timeout(9000)
        pg.goto(BASE+'/studio/?tool=word'+extra)
        pg.locator('#body').wait_for();pg.get_by_text('Automatic encrypted recovery (optional)',exact=True).click()
        return pg
    def read(pg):return pg.evaluate("""async()=>{
      const {readWordRecovery}=await import('/studio/data.mjs');
      const record=await readWordRecovery();if(!record)return null;
      const bytes=new Uint8Array(await record.file.arrayBuffer());
      return {keys:Object.keys(record).sort(),body:new TextDecoder().decode(bytes),salt:Array.from(bytes.slice(8,24)),iv:Array.from(bytes.slice(24,36))};
    }""")
    pg=open_word()
    assert not pg.evaluate("async(name)=>(await indexedDB.databases()).some(x=>x.name===name)",DB)
    pg.locator('#body').fill(SECRET)
    assert not pg.evaluate("async(name)=>(await indexedDB.databases()).some(x=>x.name===name)",DB)
    pg.locator('#word-recovery-password').fill(PASSWORD)
    pg.once('dialog',lambda d:d.accept())
    pg.locator('#word-recovery-enable').click()
    try: pg.get_by_text('Encrypted backup saved on this device.',exact=True).wait_for()
    except Exception: print('backup status',pg.locator('#word-recovery-status').text_content(),'operation status',pg.locator('#status').text_content(),'errors',errors);raise
    first=read(pg);assert first['keys']==['file','id'] and SECRET not in first['body'] and PASSWORD not in first['body']
    pg.locator('#body').fill(SECRET+' latest')
    end=time.monotonic()+8
    last=read(pg)
    while last['iv']==first['iv'] and time.monotonic()<end:
        time.sleep(.2)
        last=read(pg)
    assert first['salt']==last['salt'] and first['iv']!=last['iv'],(first['salt'],last['salt'],pg.locator('#word-recovery-status').text_content(),errors)
    pg2=open_word()
    pg2.locator('#word-recovery-password').fill(PASSWORD)
    pg2.once('dialog',lambda d:d.accept());pg2.locator('#word-recovery-enable').click()
    pg2.get_by_text('Another tab is using the automatic backup.',exact=False).wait_for()
    assert read(pg2)['iv']==last['iv']
    # End the original app page without download, explicit save, or disabling recovery.
    pg.close()
    pg2.locator('#word-recovery-password').fill('incorrect synthetic pass')
    pg2.locator('#word-recovery-open').click()
    pg2.get_by_text('Wrong password or damaged draft.',exact=True).wait_for()
    assert pg2.locator('#body').input_value()==''
    pg2.locator('#word-recovery-password').fill(PASSWORD)
    pg2.locator('#word-recovery-open').click()
    pg2.get_by_text('Local backup restored.',exact=False).wait_for()
    assert pg2.locator('#body').input_value()==SECRET+' latest'
    assert pg2.locator('#word-recovery-stop').is_disabled()
    pg2.once('dialog',lambda d:d.accept());pg2.locator('#word-recovery-delete').click()
    pg2.get_by_text('Encrypted local backup deleted.',exact=True).wait_for()
    assert read(pg2) is None
    pg3=c.new_page();pg3.goto(BASE+'/studio/?tool=word&private=1')
    pg3.locator('#offline-gate').wait_for()
    assert pg3.locator('#word-recovery-enable').count()==0
    assert not externals,externals
    assert not errors,errors
    print('PASS real Chromium: off by default without storage creation; opt-in autosave, new IV, cross-tab lock, close/recover, wrong password, delete, private-mode guard, no network')
    c.close();b.close()
    # A real browser restart using the same on-disk profile, without closing the Studio via a save button.
    from tempfile import TemporaryDirectory
    with TemporaryDirectory(prefix='lc-word-profile-') as profile:
        args=dict(executable_path=os.getenv('LIFECARE_CHROMIUM') or None,headless=True,args=['--no-sandbox'])
        c=p.chromium.launch_persistent_context(profile,**args)
        restart=open_word()
        restart.locator('#body').fill('Synthetic restart recovery')
        restart.locator('#word-recovery-password').fill(PASSWORD)
        restart.once('dialog',lambda d:d.accept());restart.locator('#word-recovery-enable').click()
        restart.get_by_text('Encrypted backup saved on this device.',exact=True).wait_for()
        c.close()
        c=p.chromium.launch_persistent_context(profile,**args)
        reopened=open_word()
        reopened.locator('#word-recovery-password').fill(PASSWORD)
        reopened.locator('#word-recovery-open').click()
        reopened.get_by_text('Local backup restored.',exact=False).wait_for()
        assert reopened.locator('#body').input_value()=='Synthetic restart recovery'
        c.close()
        print('PASS actual Chromium process restart: password recovers encrypted IndexedDB draft in the same profile')
