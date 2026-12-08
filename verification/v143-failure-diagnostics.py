"""V143 diagnostic-only staging copies. Synthetic data exclusively; not a release gate."""
import json, pathlib, subprocess, sys, shutil
ROOT=pathlib.Path.cwd()
OUT=ROOT/'release-runtime-results'
OUT.mkdir(exist_ok=True)
def replace_once(text,old,new):
    if text.count(old)!=1:
        raise RuntimeError('Expected exactly one diagnostic hook: '+old[:150])
    return text.replace(old,new,1)
def run(args,log,timeout):
    with (OUT/log).open('w') as stream:
        try:
            r=subprocess.run(args,stdout=stream,stderr=subprocess.STDOUT,timeout=timeout)
            status=r.returncode
        except subprocess.TimeoutExpired:
            status=124
    print((OUT/log).read_text()[-12000:],flush=True)
    return status
def workbook():
    path=ROOT/'audit/v142_large_workbook_browser.py'
    original=path.read_text()
    more=ROOT/'public/studio/more.mjs'
    source=more.read_text()
    # Capture the actual status on failure, plus local runtime failures; do not alter CSP.
    text=replace_once(original,"for engine in (pw.chromium,pw.webkit):","for engine in (pw.webkit,):")
    text=replace_once(text,"assert len(results)==2 and all(r['status']=='PASS' for r in results)","assert len(results)==1 and all(r['status']=='PASS' for r in results)")
    text=replace_once(text,"page.goto(base+'/studio/index.html?tool=excel');","page.on('console',lambda m:errors.append('console '+m.type+': '+m.text[:250]) if m.type=='error' else None);page.on('requestfailed',lambda r:errors.append('requestfailed '+r.url.split('/')[-1]+': '+str(r.failure)[:100]));page.goto(base+'/studio/index.html?tool=excel');")
    text=replace_once(text,"except Exception as exc:result['reason']=str(exc)[:500]","except Exception as exc:\n                result['reason']=str(exc)[:500];result['errors']=errors[-20:];result['statusText']=page.locator('#status').text_content(timeout=5000);result['cancelVisible']=page.locator('#cancel-excel-import').is_visible()")
    text=replace_once(text,"assert not errors,errors;assert not external","result['errors']=errors[-20:];assert not external")
    path.write_text(text)
    results={}
    try:
        results['exactSourceWebKit']=run([sys.executable,str(path)],'workbook-exact.log',420)
        report=OUT/'large-workbook-browser.json'
        if report.exists(): shutil.copyfile(report,OUT/'workbook-exact.json')
        # Differential experiment only: the existing bounded main-thread path, no network changes.
        if results['exactSourceWebKit']!=0:
            fallback=replace_once(source,"if(typeof Worker==='function'){workerJob=startExcelImport(f,options,{progress});snapshot=await workerJob.promise;workerJob=null;}","/* Diagnostic-only: force the existing guarded compatibility path. */")
            more.write_text(fallback)
            results['diagnosticMainThreadWebKit']=run([sys.executable,str(path)],'workbook-fallback.log',420)
            if report.exists():shutil.copyfile(report,OUT/'workbook-fallback.json')
    finally:
        path.write_text(original);more.write_text(source)
        (OUT/'workbook-diagnostic-summary.json').write_text(json.dumps(results,indent=2))
    if results['exactSourceWebKit']!=0:sys.exit(1)
def vision():
    worker=ROOT/'public/sample-tally/vision-worker.mjs'
    harness=ROOT/'audit/v79_real_vision_browser.py'
    old=worker.read_text();oldh=harness.read_text()
    # Capture raw output ONLY when processing the application's generated fictional fixture.
    # This staging modification cannot be used for user-supplied photos and is not a release fix.
    text=replace_once(old,"const raw=processor.batch_decode(generated,{skip_special_tokens:true})[0];","const raw=processor.batch_decode(generated,{skip_special_tokens:true})[0];if(fictional){const info={mode,inputDims:inputs.input_ids.dims,generatedDims:ids.dims,continuationDims:generated.dims,raw:String(raw).slice(0,600),full:String(processor.batch_decode(ids,{skip_special_tokens:true})[0]).slice(-1000)};progress('Fictional diagnostic '+JSON.stringify(info));}")
    # The production wrapper limits progress to 150 characters. For this dedicated synthetic-only
    # staging experiment use a separate hook that forwards the diagnostic to the page console.
    wrapper=ROOT/'public/sample-tally/photo-vision.mjs'
    oldw=wrapper.read_text()
    neww=replace_once(oldw,"String(data.text).slice(0,150)","String(data.text).slice(0,2400)")
    newh=replace_once(oldh,"page=ctx.new_page();page.goto(origin+'/')","page=ctx.new_page();page.on('console',lambda m:print(m.text,flush=True) if m.text.startswith('Fictional diagnostic ') else None);page.goto(origin+'/')")
    newh=replace_once(newh,"file:new File([blob],'fictional.png',{type:'image/png'})","file:new File([blob],'fictional.png',{type:'image/png'}),report:t=>{if(t.startsWith('Fictional diagnostic '))console.log(t)}")
    try:
        worker.write_text(text);wrapper.write_text(neww);harness.write_text(newh)
        code=run([sys.executable,'../verification/v140-extra-runtime.py','vision'],'vision-diagnostic.log',2400)
    finally:
        worker.write_text(old);wrapper.write_text(oldw);harness.write_text(oldh)
    sys.exit(code)
if __name__=='__main__':
    {'workbook':workbook,'vision':vision}[sys.argv[1]]()
