"""Regression checks for verification classifications; no registry access."""
import importlib.util
from pathlib import Path
import sys
import unittest
import tempfile
import json

spec = importlib.util.spec_from_file_location('v79_self_test', Path(__file__).resolve().parents[1]/'audit'/'v79_self_test.py')
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)


class RunnerTest(unittest.TestCase):
    def test_pass(self):
        result = runner.run([sys.executable, '-c', 'print("ok")'], 5)
        self.assertEqual(result['status'], 'PASS')
        self.assertEqual(result['tail'], ['ok'])

    def test_failure_not_hidden(self):
        result = runner.run([sys.executable, '-c', 'raise SystemExit(2)'], 5, True)
        self.assertEqual(result['status'], 'FAIL')
        self.assertEqual(result['exit'], 2)

    def test_network_classification_is_opt_in(self):
        command = [sys.executable, '-c', 'print("npm error code EAI_AGAIN");raise SystemExit(1)']
        self.assertEqual(runner.run(command, 5)['status'], 'FAIL')
        self.assertEqual(runner.run(command, 5, True)['status'], 'BLOCKED')

    def test_timeout_retains_progress(self):
        result = runner.run([sys.executable, '-u', '-c', 'import time;print("started",flush=True);time.sleep(30)'], 8)
        self.assertEqual(result['status'], 'BLOCKED')
        self.assertIn('started', result['tail'])

    def test_browser_selection(self):
        self.assertEqual(len(runner.BROWSERS), len(set(runner.BROWSERS)))
        for name in runner.BROWSERS:
            self.assertTrue((runner.ROOT/'audit'/f'v79_{name}_browser.py').is_file(), name)

    def install_scenario(self, statuses, **options):
        checks, calls = {}, []
        def task(name, command, timeout, network=False):
            calls.append((name, command))
            checks[name] = {'status': statuses[name]}
            return statuses[name] == 'PASS'
        return runner.dependency_install(task, checks, **options), calls

    def test_cache_success_needs_no_ping(self):
        result, calls = self.install_scenario({'npm_cache_install':'PASS'})
        self.assertTrue(result)
        self.assertEqual([c[0] for c in calls], ['npm_cache_install'])

    def test_ping_does_not_gate_install(self):
        result, calls = self.install_scenario({'npm_cache_install':'BLOCKED','registry':'BLOCKED','npm_install':'PASS'})
        self.assertTrue(result)
        self.assertIn('--prefer-offline', calls[-1][1])

    def test_cache_only_never_connects(self):
        result, calls = self.install_scenario({'npm_cache_install':'BLOCKED'}, offline=True)
        self.assertFalse(result)
        self.assertEqual(len(calls), 1)

    def test_real_install_error_not_retried(self):
        result, calls = self.install_scenario({'npm_cache_install':'FAIL'})
        self.assertFalse(result)
        self.assertEqual(len(calls), 1)

    def test_installed_mode_does_not_reinstall(self):
        result, calls = self.install_scenario({'installed_dependencies':'PASS'}, installed=True)
        self.assertTrue(result)
        self.assertEqual(calls[0][1][:2], ['npm','ls'])

    def test_asset_gate_checks_missing_and_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root/'package-lock.json').write_text(json.dumps({'packages':{'node_modules/@huggingface/transformers':{'version':'4.3.2'}}}))
            first = runner.build_assets(root)
            self.assertEqual(first['status'], 'FAIL')
            self.assertIn('public/studio/vendor/ocr-chi_tra.mjs', first['missing'])
            self.assertIn('public/image-local/vendor/ort-wasm-simd-threaded.asyncify.wasm', first['missing'])
            for name in first['missing']:
                path = root/name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(b'test')
            self.assertEqual(runner.build_assets(root)['status'], 'PASS')
            (root/'public/studio/vendor/exceljs.js').write_bytes(b'')
            self.assertEqual(runner.build_assets(root)['missing'], ['public/studio/vendor/exceljs.js'])


if __name__ == '__main__':
    unittest.main()
