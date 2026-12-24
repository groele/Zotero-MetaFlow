"""Check stale installer information and ensure grade evidence survives regeneration."""
import os
import json
from pathlib import Path
from shutil import copyfile
from tempfile import TemporaryDirectory
import unittest

from readme_release import BADGE, check_readmes

ROOT = Path(__file__).resolve().parents[1]


class InstallerTest(unittest.TestCase):
    def setUp(self):
        self.report = json.loads((ROOT / "dist/verification.json").read_text(encoding="utf-8"))
        self.version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.addCleanup(os.chdir, Path.cwd())
        os.chdir(directory.name)
        for name in ("README.md", "README.en.md", "README.zh-CN.md"):
            copyfile(ROOT / name, name)

    def test_repairs_metadata(self):
        for name in ("README.md", "README.en.md"):
            page = Path(name)
            for token in (self.report["sha256"], self.report["sha512"], f"{self.report['bytes']:,}",
                          f"/download/v{self.report['version']}/"):
                with self.subTest(page=name, value=token):
                    text = page.read_text(encoding="utf-8")
                    self.assertIn(token, text)
                    page.write_text(text.replace(token, "stale"), encoding="utf-8")
                    with self.assertRaises(ValueError):
                        check_readmes(self.report, self.version)
                    check_readmes(self.report, self.version, write=True)
                    self.assertEqual(page.read_bytes(), (ROOT / name).read_bytes())

    def test_does_not_invent_a_grade(self):
        page = Path("README.md")
        page.write_text(page.read_text(encoding="utf-8").replace(BADGE, ""), encoding="utf-8")
        with self.assertRaises(ValueError):
            check_readmes(self.report, self.version, write=True)


if __name__ == "__main__":
    unittest.main()
