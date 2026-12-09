"""V79 synthetic regression/build gate; no deployment, credentials or user data.
Run source tests without npm dependencies. --build additionally checks the locked
production dependency install, browser AI distribution and complete build.
"""
import argparse
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
BROWSERS = (
    'bulk', 'consolidated', 'direct_paragraph', 'editor_tools', 'extended_series',
    'formula_paste_running_parts', 'inline_import_code128', 'merge_freeze',
    'multi_module', 'multi_module_followup', 'multi_rules_crop_camera',
    'native_rules_split', 'productivity', 'range_preset_stack', 'row_height_font',
    'sheet_management', 'table_overrides_rotated_crop', 'workspace', 'wrap_crop_fit',
)
NETWORK_CODES = ('EAI_AGAIN', 'ENOTFOUND', 'ENETUNREACH', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTCACHED')


def run(command, timeout, network_sensitive=False):
    started = time.monotonic()
    try:
        proc = subprocess.Popen(command, cwd=ROOT, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, start_new_session=os.name == 'posix')
    except OSError as exc:
        return {'status': 'BLOCKED', 'reason': str(exc), 'command': command}
    try:
        output, _ = proc.communicate(timeout=timeout)
        status = 'PASS' if proc.returncode == 0 else 'FAIL'
        reason = None
    except subprocess.TimeoutExpired:
        if os.name == 'posix':
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        else:
            proc.kill()
        output, _ = proc.communicate()
        status, reason = 'BLOCKED', f'Execution limit of {timeout}s exceeded'
    output = output.decode('utf-8', errors='replace')
    if status == 'FAIL' and network_sensitive:
        code = next((code for code in NETWORK_CODES if code in output), None)
        if code:
            status, reason = 'BLOCKED', f'Dependency/network access: {code}'
    result = {'status': status, 'command': command, 'exit': proc.returncode,
              'seconds': round(time.monotonic()-started, 2), 'tail': output.splitlines()[-120:]}
    if reason:
        result['reason'] = reason
    return result



def build_assets(root=ROOT):
    """A zero build exit alone is not enough: optional runtimes may be omitted."""
    required = [
        'public/studio/vendor/'+name for name in (
            'exceljs.js', 'pdf-lib.min.js', 'pdf.mjs', 'pdf.worker.mjs', 'fontkit.js',
            'zip.js', 'jsqr.js', 'qrcode.js', 'barcode.js', 'qpdf-bundle.mjs',
            'tesseract.js', 'ocr-worker.js', 'ocr-core.js', 'ocr-eng.mjs', 'ocr-msa.mjs',
            'ocr-chi_sim.mjs', 'ocr-chi_tra.mjs')
    ] + [
        'public/sample-tally/vendor/'+name for name in ('exceljs.js','jsqr.js','qrcode.js','zip.js')
    ] + ['public/offline/studios-offline.zip', 'public/offline/pdf-offline.html',
         'public/image-local/vendor/transformers.min.js',
         'public/image-local/restore-vendor/ort.wasm.min.mjs',
         'public/image-local/restore-vendor/ort-wasm-simd-threaded.mjs',
         'public/image-local/restore-vendor/ort-wasm-simd-threaded.wasm']
    lock = json.loads((root/'package-lock.json').read_text())['packages']
    if lock['node_modules/@huggingface/transformers']['version'].startswith('4.'):
        required += ['public/image-local/vendor/'+name for name in (
            'ort-wasm-simd-threaded.asyncify.mjs','ort-wasm-simd-threaded.asyncify.wasm')]
    missing = [name for name in required if not (root/name).is_file() or not (root/name).stat().st_size]
    return {'status': 'FAIL' if missing else 'PASS', 'missing': missing, 'checked': len(required),
            **({'reason': 'Required generated assets missing or empty'} if missing else {})}


def dependency_install(task, checks, offline=False, installed=False):
    """Try the lockfile with cached bytes first. Only retry online for cache/network failures.
    npm ci is destructive to node_modules; --installed explicitly avoids it.
    """
    if installed:
        return task('installed_dependencies', ['npm','ls','--depth=0','--omit=optional'], 60)
    command = ['npm','ci','--no-audit','--no-fund']
    if task('npm_cache_install', command+['--offline'], 1200, True):
        return True
    if offline or checks['npm_cache_install']['status'] != 'BLOCKED':
        return False
    # Probe for diagnostics only: the actual tarball request is authoritative.
    task('registry', ['npm','ping','--fetch-retries=0','--fetch-timeout=5000'], 15, True)
    return task('npm_install', command+['--prefer-offline','--fetch-retries=1','--fetch-timeout=15000'], 1200, True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build', action='store_true', help='Opt in to npm installation and full build')
    parser.add_argument('--build-only', action='store_true', help='Only run dependency and build checks')
    parser.add_argument('--installed', action='store_true', help='Use existing installed dependencies without running npm ci')
    parser.add_argument('--offline-cache', action='store_true', help='With --build, use the existing npm cache only')
    parser.add_argument('--browser', choices=BROWSERS, action='append', help='Run selected fixture(s); default all 19')
    parser.add_argument('--browser-timeout', type=int, default=180, help='Seconds per browser workflow, default 180')
    parser.add_argument('--report', default='v79-self-test-report.json')
    args = parser.parse_args()
    if args.browser_timeout < 30:
        parser.error('--browser-timeout must be at least 30 seconds')
    if (args.offline_cache or args.installed) and not (args.build or args.build_only):
        parser.error('--offline-cache and --installed require --build or --build-only')
    report = Path(args.report).resolve()
    checks = {}
    report.parent.mkdir(parents=True, exist_ok=True)
    def record(name, result):
        checks[name] = result
        print(f'{name}: {result["status"]}' + (f' — {result["reason"]}' if result.get('reason') else ''), flush=True)
        report.write_text(json.dumps({'checks': checks, 'productionApproved': False,
                                      'scope': 'Synthetic source/browser fixtures and optional production build; not real-device or Office validation'}, indent=2)+'\n')
    def task(name, command, timeout, network=False):
        record(name, run(command, timeout, network))
        return checks[name]['status'] == 'PASS'
    def blocked(name, reason):
        record(name, {'status': 'BLOCKED', 'reason': reason})
    if not args.build_only:
        task('node_regression', ['npm', 'test'], 180)
        from v53_release_check import source_check
        record('source', source_check())
        for name in args.browser or BROWSERS:
            task('browser_'+name, [sys.executable, '-u', 'audit/v79_'+name+'_browser.py'], args.browser_timeout)
    if args.build or args.build_only:
        node = run(['node', '-p', 'process.versions.node'], 10)
        if node['status'] != 'PASS' or not node.get('tail', [''])[-1].startswith('22.'):
            blocked('node_version', 'Node.js 22.x is required by package.json')
            ready = False
        else:
            record('node_version', node)
            ready = True
        if ready:
            ready = dependency_install(task, checks, args.offline_cache, args.installed)
        else:
            blocked('npm_install', 'Node prerequisite unavailable; no install attempted')
        if ready:
            # Recover the exact locked browser AI distribution if npm omits optional native packages.
            # The recovery script verifies tarball integrity; offline npm mode is inherited.
            old = os.environ.get('npm_config_offline')
            if args.offline_cache or checks.get('npm_cache_install', {}).get('status') == 'PASS':
                os.environ['npm_config_offline'] = 'true'
            try:
                ready = task('browser_ai_distribution', [sys.executable, '-u', 'audit/ci_transformers_distribution.py'], 600, True)
            finally:
                if old is None:
                    os.environ.pop('npm_config_offline', None)
                else:
                    os.environ['npm_config_offline'] = old
        else:
            blocked('browser_ai_distribution', 'Successful dependency installation required')
        if not ready and not args.offline_cache and checks.get('npm_cache_install', {}).get('status') == 'PASS' and checks.get('browser_ai_distribution', {}).get('status') == 'BLOCKED':
            ready = task('browser_ai_distribution_online', [sys.executable, '-u', 'audit/ci_transformers_distribution.py'], 600, True)
        if ready:
            if task('production_build', ['npm', 'run', 'build'], 900):
                record('build_assets', build_assets())
            else:
                blocked('build_assets', 'Successful build required')
        else:
            blocked('production_build', 'Successful dependency and browser distribution checks required')
            blocked('build_assets', 'Successful build required')
    else:
        record('production_build', {'status': 'NOT RUN', 'reason': 'Opt in with --build or --build-only'})
    # Diagnostic failures superseded by a successful retry do not fail the overall gate.
    superseded = set()
    if checks.get('npm_install', {}).get('status') == 'PASS':
        superseded.update(('npm_cache_install','registry'))
    if checks.get('browser_ai_distribution_online', {}).get('status') == 'PASS':
        superseded.add('browser_ai_distribution')
    return 0 if all(r['status'] in ('PASS', 'NOT RUN') or name in superseded for name,r in checks.items()) else 1


if __name__ == '__main__':
    raise SystemExit(main())
