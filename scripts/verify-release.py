"""Verify the committed installer before uploading it unchanged to GitHub."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import zipfile

from readme_release import FEED, check_readmes


def verify(write_readmes=False, require_release=False):
    if not __debug__:
        raise RuntimeError("Installer checks require assertions. Run Python without -O.")
    package = json.loads(Path("package.json").read_text(encoding="utf-8"))
    product = json.loads(Path("docs/brand/product.json").read_text(encoding="utf-8"))
    version = json.loads(Path("scripts/architecture-baseline.json").read_text(encoding="utf-8"))["lastReleasedVersion"]
    if product["version"] != package["version"] or product["releaseStatus"] not in ("released", "unreleased"):
        raise ValueError("Unexpected source metadata")
    if (version == package["version"]) != (product["releaseStatus"] == "released"):
        raise ValueError("Source version disagrees with release status")
    if require_release and version != package["version"]:
        raise ValueError("Cannot publish an unreleased build")
    artifact = Path("dist/zotero-metaflow.xpi").read_bytes()
    checksum = hashlib.sha256(artifact).hexdigest()
    verification = json.loads(Path("dist/verification.json").read_text(encoding="utf-8"))
    assert verification["version"] == version
    assert verification["sha256"] == checksum
    assert verification["sha512"] == hashlib.sha512(artifact).hexdigest()
    assert verification["bytes"] == len(artifact)
    limits = {"strict_min_version": "10.0", "strict_max_version": "12.*"}
    template = json.loads(Path("addon/manifest.json").read_text(encoding="utf-8"))["applications"]["zotero"]
    if (verification["archive"] != "zotero-metaflow.xpi"
            or verification["addon_id"] != package["config"]["addonID"]
            or any(template[key] != value or verification[key] != value for key, value in limits.items())):
        raise ValueError("Installer identity or compatibility differs from the source manifest")
    if not Path(f"docs/releases/metaflow-v{version}.md").is_file():
        raise ValueError("Missing release notes")
    for name in ("update.json", "dist/update.json"):
        update, = json.loads(Path(name).read_text(encoding="utf-8"))["addons"]["metaflow@groele"]["updates"]
        assert update["version"] == version
        assert update["update_hash"] == "sha512:" + verification["sha512"]
        assert update["update_link"] == f"https://github.com/groele/Zotero-MetaFlow/releases/download/v{version}/zotero-metaflow.xpi"
        assert update["applications"]["zotero"] == limits
    with zipfile.ZipFile("dist/zotero-metaflow.xpi") as archive:
        names = archive.namelist()
        assert len(names) == len(set(names))
        for entry in archive.infolist():
            path = PurePosixPath(entry.filename)
            assert "\\" not in entry.filename and not path.is_absolute() and ".." not in path.parts
            assert entry.date_time == (1980, 1, 1, 0, 0, 0)
        assert archive.testzip() is None
        manifest = json.loads(archive.read("manifest.json"))
        assert manifest["version"] == version
        assert manifest["applications"]["zotero"]["id"] == "metaflow@groele"
        host = manifest["applications"]["zotero"]
        if host["update_url"] != FEED or any(host[key] != value for key, value in limits.items()):
            raise ValueError("XPI update URL or compatibility differs from the feed")
    lines = Path("dist/SHA256SUMS.txt").read_text(encoding="utf-8").splitlines()
    if lines.count(f"{checksum}  zotero-metaflow.xpi") != 1:
        raise ValueError("Missing or duplicate XPI checksum")
    for line in lines:
        digest, name = line.split("  ", 1)
        assert digest == hashlib.sha256((Path("dist") / name).read_bytes()).hexdigest()
    check_readmes(verification, package["version"], write_readmes)
    print(json.dumps({"version": version, "sha256": checksum, "bytes": len(artifact)}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write-readmes", action="store_true", help="refresh installer blocks after verification")
    parser.add_argument("--require-release", action="store_true", help="reject development checkouts")
    args = parser.parse_args()
    verify(args.write_readmes, args.require_release)
