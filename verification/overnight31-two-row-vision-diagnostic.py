"""Synthetic-only diagnostic on Overnight 31. No release source changes or user images."""
import json, pathlib, subprocess, sys, re
root=pathlib.Path.cwd()
out=root/'release-runtime-results'
out.mkdir(exist_ok=True)
worker=root/'public/sample-tally/vision-worker.mjs'
wrapper=root/'public/sample-tally/photo-vision.mjs'
harness=root/'audit/v79_real_vision_browser.py'
paths=[worker,wrapper,harness]
original={p:p.read_text() for p in paths}
def replace_once(s,a,b):
    assert s.count(a)==1, 'Diagnostic hook mismatch: '+a[:100]
    return s.replace(a,b,1)
w=replace_once(original[worker],
    "const raw=processor.batch_decode(generated,{skip_special_tokens:true})[0];",
    "const raw=processor.batch_decode(generated,{skip_special_tokens:true})[0];if(!fictional)progress('SYNTHETIC_VISION '+JSON.stringify({kind:'raw',mode,maxTokens,text:String(raw).slice(0,4000),inputDims:inputs.input_ids.dims,generatedDims:ids.dims}));")
w=replace_once(w,
    "const rows=await recognize(c,2048);self.postMessage({type:'result',rows});",
    """let first=null;for(const mode of [format,format==='json'?'lines':'json']){const trial=new OffscreenCanvas(c.width,c.height);trial.getContext('2d').drawImage(c,0,0);try{const rows=await recognize(trial,mode===format?2048:512,mode);progress('SYNTHETIC_VISION '+JSON.stringify({kind:'parsed',mode,rows}));if(first===null)first=rows;}catch(e){progress('SYNTHETIC_VISION '+JSON.stringify({kind:'rejected',mode,stage:readPhase,reason:String(e.message).slice(0,200)}));if(readPhase!=='table validation')throw e;}}if(first===null)throw Error('Neither supported format validated');self.postMessage({type:'result',rows:first});""")
p=replace_once(original[wrapper],"String(data.text).slice(0,150)","String(data.text).slice(0,9000)")
p=replace_once(p,"prepared?180000:360000","prepared?900000:360000")
h=replace_once(original[harness],"page=ctx.new_page();page.goto(origin+'/')","page=ctx.new_page();page.on('console',lambda m:print(m.text,flush=True) if m.text.startswith('SYNTHETIC_VISION ') else None);page.goto(origin+'/')")
h=replace_once(h,"file:new File([blob],'fictional.png',{type:'image/png'})","file:new File([blob],'fictional.png',{type:'image/png'}),report:t=>{if(t.startsWith('SYNTHETIC_VISION '))console.log(t)}")
# The exact existing harness generates the image in memory, blocks nonlocal requests,
# and checks both literal name/barcode pairs. No arbitrary file or patient input is used.
assert "const c=document.createElement('canvas')" in h and "REFERENCE=[{'name':'Sample Alpha','barcode':'000317'},{'name':'Sample Beta','barcode':'000428'}]" in h
code=1
try:
    for path,content in zip(paths,[w,p,h]):path.write_text(content)
    with (out/'two-row-vision.log').open('w') as log:
        code=subprocess.run([sys.executable,'../verification/v140-extra-runtime.py','vision'],stdout=log,stderr=subprocess.STDOUT,timeout=2400).returncode
finally:
    for path,content in original.items():path.write_text(content)
    logpath=out/'two-row-vision.log'
    records=[]
    if logpath.exists():
        for line in logpath.read_text().splitlines():
            if line.startswith('SYNTHETIC_VISION '):
                try:records.append(json.loads(line[len('SYNTHETIC_VISION '):]))
                except ValueError:pass
        print(logpath.read_text()[-20000:],flush=True)
    expected=[{'n':'Sample Alpha','b':'000317'},{'n':'Sample Beta','b':'000428'}]
    modes={}
    for record in records:
        mode=record.get('mode')
        if mode not in ('json','lines'):continue
        entry=modes.setdefault(mode,{})
        entry[record['kind']]=record
        if record['kind']=='parsed':entry['exactTwoRows']=record.get('rows')==expected
    summary={'scope':'Synthetic-only diagnostic staging copy; not production verification','originalHarnessExit':code,'expected':expected,'modes':modes,'productionApproved':False}
    (out/'two-row-vision-diagnostic.json').write_text(json.dumps(summary,indent=2)+'\n')
    print(json.dumps(summary,indent=2))
sys.exit(code)
