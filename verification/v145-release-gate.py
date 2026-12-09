"""Offline V145 release evidence review. No network, credentials, records or deployment actions."""
import argparse
import hashlib
import json
import sys
import zipfile
from pathlib import Path

VERSION = 145
RUN = 48236483248
SOURCE_SHA = '6fb344cc1c98ac0944fcc8132fa4c78c492a1d8bc0e2f6ccf5f476e0353f7316'
REPORTS = {
    'verification-report.json': 'e8fd4cf7353c1faab0c6384c3993332e29e540e9ca91707b7b6992e9842d405b',
    'local-vision-report.json': '6402e0d7effb5aab5e5d8e7364c2cf5863ba814ef5f6726086aff316737036f1',
}
REGRESSION = ('source','javascript','python','npm_registry_probe','npm_install','transformers_browser_distribution','build','build_assets','exceljs_real_runtime','pdf_real_runtime','browser_layout_both_engines','tally_http','tally_load','tally_browser','privacy_browser','ui_regression','word_browser_v119','word_browser_v120','word_browser_v121','word_browser_v122','postgres_isolated')
CHECKS = {
    'macbook': ('studio_navigation','excel_roundtrip','word_roundtrip','pdf_redaction','design_edit_export','qr_print','encrypted_recovery','offline_reopen'),
    'android': ('mobile_layout','touch_editing','ocr_namelist','qr_camera','code128_camera','camera_release','permission_retry','offline_ocr_reopen'),
    'operator': ('preview_version_https_headers','hosted_auth_and_role_denial','two_staff_sync_and_revocation','encrypted_backup_and_test_restore','native_office_roundtrip','email_delivery_if_enabled','licensing_and_retention_review','security_and_deployment_approval'),
}
STATUSES = ('PASS','FAIL','BLOCKED','PENDING')

def require(condition, message):
    if not condition:
        raise ValueError(message)

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def bounded(path, maximum):
    with path.open('rb') as f:
        data = f.read(maximum + 1)
    require(len(data) <= maximum, 'Input exceeds size limit')
    return data

def template():
    return {'version': VERSION, 'sourceSha256': SOURCE_SHA, 'syntheticOnly': True,
            'results': {group: dict.fromkeys(ids, 'PENDING') for group, ids in CHECKS.items()}}

def validate(data):
    expected = template()
    require(type(data) is dict and set(data) == set(expected), 'Invalid acceptance fields')
    require(type(data['version']) is int and data['version'] == VERSION and data['sourceSha256'] == SOURCE_SHA and data['syntheticOnly'] is True, 'Wrong release or non-synthetic checklist')
    results = data['results']
    require(type(results) is dict and set(results) == set(CHECKS), 'Unexpected acceptance groups')
    for group, ids in CHECKS.items():
        values = results[group]
        require(type(values) is dict and set(values) == set(ids), 'Missing or unexpected acceptance checks')
        require(all(type(v) is str and v in STATUSES for v in values.values()), 'Invalid acceptance status')
    return results

def review(source, evidence, acceptance):
    raw = bounded(source, 10_000_000)
    require(digest(raw) == SOURCE_SHA, 'Source ZIP is not the verified V145 archive')
    with zipfile.ZipFile(source) as z:
        require(len(z.namelist()) == 589 and z.testzip() is None, 'Source ZIP integrity failure')
    reports = {}
    for name, expected in REPORTS.items():
        raw = bounded(evidence / name, 1_000_000)
        require(digest(raw) == expected, 'Report differs from downloaded GitHub evidence: ' + name)
        reports[name] = json.loads(raw)
    reg = reports['verification-report.json']
    require(reg['finished'] is True and reg['scope'] == 'full' and reg['checks']['source']['version'] == VERSION, 'Incorrect regression scope')
    require(all(reg['checks'][key]['status'] == 'PASS' for key in REGRESSION), 'Regression gate failed')
    v = reports['local-vision-report.json']; m = v['metrics']
    require(v['status'] == 'PASS' and v['ready'] is True and m['expected_rows'] == m['candidate_rows'] == m['matched_names'] == m['exact_pairs'] == 2 and all(m[k] == 0 for k in ('missing_names','extra_names','wrong_nonblank_barcode','missed_known_barcode','unsafe_filled_unresolved_barcode','duplicate_barcode_values')), 'Synthetic vision gate failed')
    results = validate(acceptance)
    counts = {group: {status: list(values.values()).count(status) for status in STATUSES} for group, values in results.items()}
    outstanding = [group + ':' + key for group, values in results.items() for key, status in values.items() if status != 'PASS']
    return {'version':VERSION,'githubRun':RUN,'sourceIntegrity':'PASS','pinnedRegressionCategories':len(REGRESSION),'fictionalVisionExactPairs':m['exact_pairs'],'operatorSelfReportedCounts':counts,'outstanding':outstanding,'readyForHumanReleaseReview':not outstanding,'independentLiveVerification':False,'productionApproved':False}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest='action', required=True)
    new=sub.add_parser('new');new.add_argument('file',type=Path)
    check=sub.add_parser('review');check.add_argument('--source',type=Path,required=True);check.add_argument('--evidence',type=Path,default=Path(__file__).resolve().parent/'evidence');check.add_argument('--acceptance',type=Path,required=True)
    a=p.parse_args()
    try:
        if a.action=='new':
            with a.file.open('x',encoding='utf-8') as f:json.dump(template(),f,indent=2);f.write('\n')
            return 0
        report=review(a.source,a.evidence,json.loads(bounded(a.acceptance,16384)))
        print(json.dumps(report,indent=2));return 2 if report['outstanding'] else 0
    except (ValueError,OSError,KeyError,TypeError,zipfile.BadZipFile):
        print('Release evidence rejected; check the exact V145 ZIP, pinned reports and checklist schema.',file=sys.stderr);return 1

if __name__=='__main__':raise SystemExit(main())
