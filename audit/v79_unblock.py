"""One local verification entry point. No deployment, credentials, databases, or patient data."""
import argparse
import importlib.util
import json
import platform
from pathlib import Path
import sys
from v79_self_test import run, ROOT


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--build',action='store_true',help='Allow locked npm dependency installation and build')
    p.add_argument('--offline-cache',action='store_true',help='Build using existing npm cache only')
    p.add_argument('--independent-release',action='store_true',help='Test independent browser OCR; exclude disabled experimental SmolVLM and unimplemented browser PaddleOCR.')
    p.add_argument('--model-dir',type=Path,help='Existing SmolVLM2 q4 ONNX model directory')
    p.add_argument('--report',type=Path,default=ROOT/'v79-unblock-report.json')
    a=p.parse_args()
    if a.independent_release and a.model_dir:p.error('--independent-release cannot be combined with --model-dir')
    if a.offline_cache and not a.build:p.error('--offline-cache requires --build')
    a.report=a.report.resolve();a.report.parent.mkdir(parents=True,exist_ok=True)
    checks={};report={'scope':'Synthetic verification only; no patient use approval','productionApproved':False,'platform':platform.system(),'architecture':platform.machine(),'python':platform.python_version(),'checks':checks}
    def record(name,r):
        checks[name]=r;a.report.write_text(json.dumps(report,indent=2)+'\n');print(f'{name}: {r["status"]}'+(f' — {r["reason"]}' if r.get('reason') else ''),flush=True)
    def task(name,cmd,timeout=180,network=False):
        r=run(cmd,timeout,network);tail='\n'.join(r.get('tail',[]))
        if r['status']=='FAIL':
            if 'ERR_BLOCKED_BY_ADMINISTRATOR' in tail:r.update(status='BLOCKED',reason='Browser administrator policy blocks navigation; use an approved environment.')
            elif "Executable doesn't exist" in tail:r.update(status='BLOCKED',reason='Install the approved Playwright Chromium browser.')
            elif 'No module named' in tail:r.update(status='BLOCKED',reason='Required Python test dependency is not installed.')
        record(name,r);return r['status']=='PASS'
    py=sys.executable
    task('source_regression',['npm','test'])
    task('python_ai_benchmark',[py,'-m','unittest','discover','-s','audit','-p','namelist_vision_benchmark_test.py'])
    task('paddle_adapter_fixture',[py,'-m','unittest','discover','-s','audit','-p','paddle_local_runner_test.py'])
    if importlib.util.find_spec('playwright'):
        task('verification_preflight',[py,'-m','unittest','discover','-s','audit','-p','v79_unblock_test.py'])
        task('offline_ocr_audit_fixture',[py,'-m','unittest','discover','-s','audit','-p','v79_offline_ocr_audit_test.py'])
        task('model_manager_fixture',[py,'audit/v79_model_manager_browser.py'])
        task('real_browser_persistence',[py,'audit/v79_range_storage_browser.py'])
        task('real_model_storage_checksums',[py,'audit/v79_model_checksum_storage_browser.py'])
    else:record('browser_tests',{'status':'BLOCKED','reason':'Install Playwright and its approved Chromium browser.'})
    if a.build:
        build_report=a.report.with_name(a.report.stem+'-build.json')
        cmd=[py,'audit/v79_self_test.py','--build-only','--report',str(build_report)]
        if a.offline_cache:cmd.append('--offline-cache')
        passed=task('locked_build',cmd,4000,True)
        if build_report.is_file():
            data=json.loads(build_report.read_text());report['buildChecks']=data.get('checks',{});a.report.write_text(json.dumps(report,indent=2)+'\n')
            if not passed and not any(x.get('status')=='FAIL' for x in report['buildChecks'].values()) and any(x.get('status')=='BLOCKED' for x in report['buildChecks'].values()):record('locked_build',{**checks['locked_build'],'status':'BLOCKED','reason':'See individual build checks; required install or build stage unavailable.'})
    else:record('locked_build',{'status':'NOT RUN','reason':'Use --build to explicitly allow dependency installation.'})
    if importlib.util.find_spec('playwright') and checks.get('locked_build',{}).get('status')=='PASS':
        target=a.report.with_name(a.report.stem+'-offline-ocr.json')
        task('actual_offline_ocr',[py,'audit/v79_offline_ocr_device_browser.py','--report',str(target)],1400)
        if target.is_file():
            data=json.loads(target.read_text());report['actualOfflineOCR']=data;a.report.write_text(json.dumps(report,indent=2)+'\n')
            if data.get('status')=='BLOCKED':record('actual_offline_ocr',{**checks['actual_offline_ocr'],'status':'BLOCKED','reason':data.get('reason','Missing prerequisites')})
    else:record('actual_offline_ocr',{'status':'NOT RUN','reason':'Requires successful build and Playwright; can run standalone.'})
    if a.independent_release:
        record('actual_smolvlm',{'status':'EXCLUDED','reason':'Uploaded-photo recognition is disabled following failed accuracy tests; no model download required.'})
    elif a.model_dir:
        target=a.report.with_name(a.report.stem+'-vision.json')
        passed=task('actual_smolvlm',[py,'audit/v79_real_vision_browser.py','--model-dir',str(a.model_dir.resolve()),'--report',str(target)],600)
        if target.is_file():
            data=json.loads(target.read_text());report['actualVision']=data;a.report.write_text(json.dumps(report,indent=2)+'\n')
            if data.get('status')=='BLOCKED':record('actual_smolvlm',{**checks['actual_smolvlm'],'status':'BLOCKED','reason':data.get('reason','Missing prerequisites')})
    else:record('actual_smolvlm',{'status':'BLOCKED','reason':'Provide an existing ONNX model folder using --model-dir.'})
    if a.independent_release:
        record('actual_paddle',{'status':'EXCLUDED','reason':'Direct browser inference is not implemented. Native Mac inference is not a dependency of independent browser OCR; JSON import remains optional.'})
        record('automatic_handwritten_recognition',{'status':'EXCLUDED','reason':'Not validated for this release; manual verification required.'})
    else:
        record('actual_paddle',{'status':'NOT RUN','reason':'Separate compatible PaddleOCR-VL runtime and local weights required; run the existing offline adapter and benchmark.'})
    record('full_network_and_device_audit',{'status':'NOT RUN','reason':'Real device testing and independent network observation still required.'})
    if a.independent_release:
        required=['source_regression','python_ai_benchmark','paddle_adapter_fixture','verification_preflight','offline_ocr_audit_fixture','model_manager_fixture','real_browser_persistence','real_model_storage_checksums','locked_build','actual_offline_ocr']
        report['independentBrowserVerificationPassed']=all(checks.get(k,{}).get('status')=='PASS' for k in required)
        a.report.write_text(json.dumps(report,indent=2)+'\n')
    print('Report saved:',a.report.name,flush=True)
    if a.independent_release:return 0 if report['independentBrowserVerificationPassed'] else 1
    return 1 if any(c['status'] in ('FAIL','BLOCKED') for c in checks.values()) else 0
if __name__=='__main__':raise SystemExit(main())
