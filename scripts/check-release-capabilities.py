"""Read-only regression check for the installer that the release job will upload."""
import json
from pathlib import Path
import re
import sys
import zipfile


def check(path):
    rules = json.loads(Path(__file__).with_name("capability-rules.json").read_text(encoding="utf-8"))
    findings = []
    with zipfile.ZipFile(path) as package:
        names = package.namelist()
        if len(names) != len(set(names)) or not {"bootstrap.js", "content/scripts/metaref.js"} <= set(names):
            raise ValueError("Invalid runtime file set")
        for name in names:
            if re.search(r"\.(?:dll|dylib|so|exe|node)$", name, re.I):
                findings.append(f"{name}: native executable")
            if re.search(r"\.(?:[cm]?js|jsm|html|xhtml|xul|jsx|manifest)$", name, re.I):
                code = package.read(name).decode("utf-8")
                for label, pattern in rules.items():
                    if re.search(pattern, code, re.I):
                        findings.append(f"{name}: {label}")
    if findings:
        raise ValueError("\n".join(findings))
    print(f"{path}: {len(rules)} capability checks passed")


if __name__ == "__main__":
    check(sys.argv[1])
