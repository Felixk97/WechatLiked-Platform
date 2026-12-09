import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from browser_runtime import chromium_executable
from v79_real_vision_browser import check_folder, REQUIRED

class PreflightTests(unittest.TestCase):
    def test_explicit_browser(self):
        with TemporaryDirectory() as d:
            p=Path(d)/'browser';p.touch()
            with patch.dict(os.environ,{'LIFECARE_CHROMIUM':str(p)}):self.assertEqual(chromium_executable(),str(p))
            with patch.dict(os.environ,{'LIFECARE_CHROMIUM':str(p)+'-missing'}):
                with self.assertRaises(FileNotFoundError):chromium_executable()
    def test_macos_default(self):
        with patch.dict(os.environ,{'LIFECARE_CHROMIUM':''}),patch('browser_runtime.sys.platform','darwin'):
            self.assertIsNone(chromium_executable())
    def test_model_folder(self):
        with TemporaryDirectory() as d:
            root=Path(d);model=root/'model';model.mkdir()
            with self.assertRaisesRegex(ValueError,'Required model file missing'):check_folder(model)
            for name in REQUIRED:
                p=model/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b'x')
            self.assertEqual(check_folder(model),(list(REQUIRED),len(REQUIRED)))
            (model/REQUIRED[0]).write_bytes(b'')
            with self.assertRaisesRegex(ValueError,'Invalid model file size'):check_folder(model)
    def test_external_symlink(self):
        with TemporaryDirectory() as d:
            root=Path(d);model=root/'model';model.mkdir();outside=root/'private';outside.write_bytes(b'x')
            (model/REQUIRED[0]).symlink_to(outside)
            with self.assertRaisesRegex(ValueError,'symlink outside'):check_folder(model)
if __name__=='__main__':unittest.main()
