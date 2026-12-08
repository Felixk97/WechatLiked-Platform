"""Additional V140 synthetic compatibility tests. No real records or hosted services."""
import hashlib, json, os, pathlib, shutil, signal, subprocess, sys, time, urllib.request
ROOT=pathlib.Path.cwd()
OUT=ROOT/'release-runtime-results'
OUT.mkdir(exist_ok=True)
sys.path.insert(0,str(ROOT/'audit'))
def run(args, timeout=240, **kwargs):
    subprocess.run(args,check=True,timeout=timeout,**kwargs)
def write(name,value):
    (OUT/name).write_text(json.dumps(value,indent=2)+'\n')
def capture_script(original,old,new):
    text=(ROOT/'audit'/original).read_text()
    assert text.count(old)==1, 'Capture hook no longer matches verified source'
    return text.replace(old,old+'\n'+new,1)
def office():
    import openpyxl, docx, pymupdf
    report={'scope':'Actual browser exports; independent file readers and LibreOffice Writer rendering. Not Microsoft Office certification.','checks':{},'productionApproved':False}
    def passed(name,value=True):
        report['checks'][name]=value;write('office-report.json',report)
    write('office-report.json',report)
    # Run the existing verified workbook runtime fixture, retaining both real exported files.
    code=capture_script('exceljs_browser_test.py','        w=openpyxl.load_workbook(io.BytesIO(bytes(data)));s=w[\'Tally\']',
      "        (root/'release-runtime-results'/('workbook-'+engine.name+'.xlsx')).write_bytes(bytes(data))")
    exec(compile(code,str(ROOT/'audit/exceljs_browser_test.py'),'exec'),{'__name__':'__main__'})
    for engine in ('chromium','webkit'):
        f=OUT/('workbook-'+engine+'.xlsx')
        w=openpyxl.load_workbook(f);s=w['Tally']
        assert s['B2'].value=='0001' and s['C4'].value=='=SUM(C2:C3)' and s['A1'].font.bold and s['A2'].comment.text=='Synthetic test comment'
        assert s.freeze_panes=='A2' and s.protection.sheet
        w.close();passed('xlsx_'+engine)
    # Export the actual Word Studio documents from existing browser tests.
    server=subprocess.Popen([sys.executable,'audit/tally_local.py'],start_new_session=True)
    try:
        for _ in range(100):
            if server.poll() is not None:raise RuntimeError('Synthetic staging stopped')
            try:
                with urllib.request.urlopen('http://127.0.0.1:8766/api/apps',timeout=1) as r:
                    if json.load(r).get('syntheticTally') is True:break
            except (OSError,ValueError):pass
            time.sleep(.25)
        else:raise RuntimeError('Synthetic staging unavailable')
        os.environ['LIFECARE_TEST_URL']='http://127.0.0.1:8766'
        code=capture_script('v120_overnight_word_pictures_browser.py','    downloaded.value.save_as(doc)',
          "    __import__('shutil').copyfile(doc, 'release-runtime-results/word-pictures.docx')")
        exec(compile(code,str(ROOT/'audit/v120_overnight_word_pictures_browser.py'),'exec'),{'__name__':'__main__'})
        code=capture_script('v122_word_native_contents_browser.py','        dl.value.save_as(path)',
          "        __import__('shutil').copyfile(path, 'release-runtime-results/'+name)")
        exec(compile(code,str(ROOT/'audit/v122_word_native_contents_browser.py'),'exec'),{'__name__':'__main__'})
    finally:
        try:os.killpg(server.pid,signal.SIGTERM)
        except ProcessLookupError:pass
        try:server.wait(timeout=10)
        except subprocess.TimeoutExpired:os.killpg(server.pid,signal.SIGKILL);server.wait()
    for name in ('word-pictures','toc','plain'):
        path=OUT/(name+'.docx')
        d=docx.Document(path)
        if name=='word-pictures':
            assert 'Second paragraph' in '\n'.join(p.text for p in d.paragraphs)
            assert len(d.tables)==1 and d.tables[0].cell(1,0).text=='Fictional'
        else:assert 'Opening' in '\n'.join(p.text for p in d.paragraphs)
        # Isolated headless Writer rendering of synthetic documents only.
        profile=(OUT/'lo-profile').resolve().as_uri()
        run(['libreoffice','-env:UserInstallation='+profile,'--headless','--convert-to','pdf','--outdir',str(OUT),str(path)],timeout=90)
        with pymupdf.open(OUT/(name+'.pdf')) as pdf:
            assert len(pdf)>0
            rendered=' '.join(p.get_text() for p in pdf)
            assert ('Second paragraph' if name=='word-pictures' else 'Opening') in rendered
            passed('docx_'+name,{'independentReader':True,'writerRendered':True,'pages':len(pdf)})
    shutil.rmtree(OUT/'lo-profile',ignore_errors=True)
    report['status']='PASS';write('office-report.json',report)
def vision():
    from extended_model_verification import metadata, PERMISSIVE
    from download_local_vision_model import REPO, download
    model=OUT/'temporary-model'
    report={'scope':'Actual local browser model on fictional rows; not clinical accuracy or commercial approval.','status':'PENDING','productionApproved':False}
    write('local-vision-summary.json',report)
    try:
        meta=metadata(REPO)
        licenses=set(meta['declaredLicenses'])
        report.update(repository=REPO,revision=meta['revision'],declaredLicenses=sorted(licenses))
        assert licenses and licenses.issubset(PERMISSIVE),'Public permissive model licensing not confirmed'
        write('local-vision-summary.json',report)
        download(model,meta['revision'])
        manifest=json.loads((model/'download-manifest.json').read_text())
        assert manifest['revision']==meta['revision']
        for name,info in manifest['files'].items():
            path=model/name
            with path.open('rb') as handle:digest=hashlib.file_digest(handle,'sha256').hexdigest()
            assert path.stat().st_size==info['bytes'] and digest==info['sha256']
        write('local-vision-model-manifest.json',manifest)
        run([sys.executable,'audit/v79_real_vision_browser.py','--model-dir',str(model),'--report',str(OUT/'local-vision-report.json')],timeout=1800)
        report['status']='PASS'
    except Exception as exc:
        report['status']='NOT PASSED';report['reason']=str(exc)[:500]
        raise
    finally:
        shutil.rmtree(model,ignore_errors=True)
        write('local-vision-summary.json',report)
if __name__=='__main__':
    {'office':office,'vision':vision}[sys.argv[1]]()
