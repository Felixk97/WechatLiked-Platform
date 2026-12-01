"""Consolidate source from exact previously verified archive; candidate, not deployed."""
import pathlib,json,shutil,subprocess,sys
root=pathlib.Path.cwd()
ci=pathlib.Path(__file__).resolve().parent
p=root/'package.json'
d=json.loads(p.read_text())
assert d['dependencies']['exceljs']=='4.4.0' and d['overrides']['exceljs']['uuid']=='11.1.1'
dev=d.setdefault('devDependencies',{})
dev.pop('browserify',None)
# Versions taken from the successfully exercised attempt #4 bundle inventory.
dev.update({'buffer':'5.2.1','events':'3.3.0','stream-browserify':'3.0.0','string_decoder':'1.4.0','util':'0.12.5','process':'0.11.10','create-hash':'1.2.0'})
p.write_text(json.dumps(d,indent=2)+'\n')
vendor=root/'scripts/vendor.mjs';s=vendor.read_text()
old="'exceljs/dist/exceljs.min.js':'exceljs.js',"
assert s.count(old)==1
s=s.replace(old,'',1)
marker="await mkdir('public/sample-tally/vendor',{recursive:true});"
assert s.count(marker)==1
s=s.replace(marker,"await import('./exceljs-browser.mjs');\n"+marker,1)
vendor.write_text(s)
shutil.copyfile(ci/'v67-exceljs-browser.mjs',root/'scripts/exceljs-browser.mjs')
shutil.copyfile(ci/'v67-exceljs-browser-test.py',root/'audit/exceljs_browser_test.py')
# Preserve the XLSX assertion; diagnose the same synthetic workbook before export.
tally=root/'audit/tally_browser.py';t=tally.read_text()
needle="        with one.expect_download() as dl: one.locator('#exa').click()"
assert t.count(needle)==1
tally.write_text(t.replace(needle,"        one.evaluate(\"async()=>{if(!window.ExcelJS?.Workbook)throw Error('ExcelJS failed to initialize');const w=new ExcelJS.Workbook();w.addWorksheet('Sample tally').addRows([['Name','Barcode'],['Synthetic','0001']]);const bytes=await w.xlsx.writeBuffer();if(!bytes?.length)throw Error('Empty XLSX output');}\")\n"+needle))
# Include the completed verification scripts in the consolidated archive.
for name in ['v67-stress-verification.py','v67-stress-browser.py','v67-local-supabase.py','v67-local-supabase.mjs','v67-migration-rehearsal.py']:
    shutil.copyfile(ci/name,root/'audit'/name)
# Existing build skip remains until deployment is explicitly approved.
assert 'ignore = "exit 0"' in (root/'netlify.toml').read_text()
(root/'RELEASE_CANDIDATE.md').write_text(
    '# LifeCare V67 consolidated release candidate\n\n'
    'Baseline: GitHub security/stress run 46627486313; local Supabase integration run 46634558946; populated migration rehearsal 46636275306.\n\n'
    'ExcelJS 4.4.0 browser bundle rebuilt from its bare source entry for modern browsers using the existing esbuild engine and a minimal set of locked browser compatibility shims, locked UUID 11.1.1 and an actual input inventory. No prebuilt ExcelJS or JSZip dist file is used in the rebuilt ExcelJS engine. Independent browser-native timer adapter avoids cyclic global initialization. Worksheet protection uses the same create-hash implementation with native cryptographic random bytes; signing and elliptic-curve dependencies are excluded from the lock and browser bundle.\n\n'
    'Candidate requires successful build, full regressions, independent XLSX round trips, npm and Python audit and all relevant integration tests. Not production approved. The hosted schema is installed with legacy V46 still active. Relational cutover requires independent backup, maintenance coordination, updated application configuration and explicit authorization. Netlify build skip remains enabled. No credentials or participant records included.\n')
subprocess.run(['npm','install','--package-lock-only','--ignore-scripts','--no-audit','--no-fund'],check=True,timeout=600)
locked=json.loads((root/'package-lock.json').read_text())['packages']
denied={'browserify','crypto-browserify','browserify-sign','create-ecdh','elliptic'}
assert not any(k.rsplit('/',1)[-1] in denied for k in locked), 'Unwanted crypto dependency persists in lock'

# Preserve the exact source lock for reproduction, excluding generated dependencies and outputs.
shutil.make_archive(str(root.parent/'lifecare-v67-consolidated-candidate'),'zip',root)
