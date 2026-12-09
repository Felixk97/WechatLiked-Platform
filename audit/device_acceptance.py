"""Prepare and validate a local, synthetic-only physical-device checklist. No network calls."""
import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHECKS = {
    'macbook': ('studio_navigation', 'excel_roundtrip', 'word_roundtrip', 'pdf_redaction',
                'design_edit_export', 'qr_print', 'encrypted_recovery', 'offline_reopen'),
    'android': ('mobile_layout', 'touch_editing', 'ocr_namelist', 'qr_camera', 'code128_camera',
                'camera_release', 'permission_retry', 'offline_ocr_reopen'),
}

def identity():
    raw = (ROOT / 'public/release.json').read_bytes()
    return json.loads(raw)['version'], hashlib.sha256(raw).hexdigest()

def template(device):
    version, digest = identity()
    return {'version': version, 'releaseMetadataSha256': digest, 'device': device,
            'syntheticOnly': True, 'results': {key: 'PENDING' for key in CHECKS[device]}}

def validate(data):
    if not isinstance(data, dict) or set(data) != {'version','releaseMetadataSha256','device','syntheticOnly','results'}:
        raise ValueError('Unexpected checklist fields; no records or credentials permitted')
    if (data['version'], data['releaseMetadataSha256']) != identity():
        raise ValueError('Checklist belongs to a different release')
    device = data['device']
    if not isinstance(device, str) or device not in CHECKS or data['syntheticOnly'] is not True:
        raise ValueError('Expected supported device and fictional data only')
    results = data['results']
    if not isinstance(results, dict) or set(results) != set(CHECKS[device]):
        raise ValueError('Missing or unexpected test IDs')
    if any(not isinstance(v, str) or v not in ('PASS','FAIL','BLOCKED','PENDING') for v in results.values()):
        raise ValueError('Use PASS, FAIL, BLOCKED or PENDING only')
    counts = {s: list(results.values()).count(s) for s in ('PASS','FAIL','BLOCKED','PENDING')}
    return {'version': data['version'], 'device': device, 'counts': counts,
            'allSelfReportedPass': counts['PASS'] == len(results),
            'independentlyVerified': False, 'productionApproved': False}

def main():
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest='action', required=True)
    new = sub.add_parser('new'); new.add_argument('device', choices=CHECKS); new.add_argument('file', type=Path)
    review = sub.add_parser('review'); review.add_argument('file', type=Path)
    a = p.parse_args()
    try:
        if a.action == 'new':
            with a.file.open('x', encoding='utf-8') as f:
                json.dump(template(a.device), f, indent=2); f.write('\n')
            print('Blank checklist created; no test results assumed.')
            return 0
        if a.file.stat().st_size > 8192: raise ValueError('Checklist exceeds size limit')
        result = validate(json.loads(a.file.read_text(encoding='utf-8')))
        print(json.dumps(result, indent=2)); return 0 if result['allSelfReportedPass'] else 2
    except (ValueError, OSError) as exc:
        print('Checklist rejected:', type(exc).__name__); return 1

if __name__ == '__main__': raise SystemExit(main())
