"""Inventory default preferences, visible bindings and runtime dispatch references.

This is a static integrity check. Live setting persistence and behavior are verified
separately by the Zotero integration tests; source references alone are not proof.
"""

import argparse
import collections
import json
import re
from pathlib import Path
import xml.etree.ElementTree as ET


def audit(root: Path):
    defaults = {
        key: json.loads(value)
        for key, value in re.findall(
            r'pref\("([^"]+)",\s*(.*?)\);',
            (root / "addon/prefs.js").read_text(encoding="utf-8"),
        )
    }
    fragment = (root / "addon/content/preferences.xhtml").read_text(encoding="utf-8")
    tree = ET.fromstring('<audit xmlns:html="http://www.w3.org/1999/xhtml">' + fragment + "</audit>")
    controls = [
        {"key": node.attrib["preference"], "element": node.tag.rsplit("}", 1)[-1],
         "label": node.attrib.get("data-l10n-id"), "type": node.attrib.get("type")}
        for node in tree.iter() if "preference" in node.attrib
    ]
    registered = set(re.findall(r'"([^"]+)"', (root / "typings/rules.d.ts").read_text(encoding="utf-8")))
    readers = collections.defaultdict(list)
    for path in sorted((root / "src").rglob("*.ts")):
        if path.name.endswith(".test.ts") or path.name == "prefs.ts":
            continue
        text = path.read_text(encoding="utf-8")
        read_call = r'(?:getPref|pref)' if path.name == "core-workflow.ts" else r'(?:getPref|readIntPref)'
        for match in re.finditer(read_call + r'\(\s*(["\'`])(.*?)\1', text):
            readers[match[2]].append(f"{path.relative_to(root).as_posix()}:{text[:match.start()].count(chr(10)) + 1}")

    def route(key):
        if key in readers:
            return {"kind": "direct", "references": readers[key]}
        for prefix, reference in [
            ("easyscholar.fields.", "src/services/metadata/easyscholar-rule.ts"),
            ("menu.", "src/domains/workspace-ui/menu.ts"),
            ("shortcut.", "src/domains/workspace-ui/shortcuts.ts"),
            ("subsystem.", "src/services/preferences/subsystems.ts"),
        ]:
            if key.startswith(prefix):
                return {"kind": "dynamic-family", "references": [reference]}
        if key in {
            "workflow.auditIntegrityOnUpdate",
            "workflow.disambiguateCreatorsOnUpdate",
            "workflow.downloadSupplementaryOnUpdate",
            "workflow.enrichOAGrantsOnUpdate",
            "workflow.replacePublishedPdfOnUpdate",
        }:
            return {"kind": "enrichment-stage", "references": ["src/workflows/execution/enrichment-extras.ts"]}
        if key.startswith("rule.") and key[5:] in registered:
            return {"kind": "rule-registry", "references": ["src/rule-catalog.ts"]}
        if key in {"insights.esiSourcePriority", "insights.natureSourcePriority"}:
            return {"kind": "dynamic-source-priority", "references": ["src/services/journals/journal-insights.ts"]}
        if key == "insights.queryOnNavigation":
            source = "src/domains/journal-insights/journal-pane/index.ts"
            if "prefsPrefix}." + key in (root / source).read_text(encoding="utf-8"):
                return {"kind": "navigation-gate", "references": [source]}
        if key in {"cleanExtra", "rule.tool-update-metadata.option.slient"}:
            return {"kind": "legacy-hidden", "references": []}
        return {"kind": "review-required", "references": []}

    counts = collections.Counter(control["key"] for control in controls)
    missing = sorted(set(counts) - defaults.keys())
    duplicates = sorted(key for key, count in counts.items() if count > 1)
    visible_unresolved = sorted(key for key in counts if route(key)["kind"] == "review-required")
    return {
        "scope": "Static source integrity only; excludes real provider availability and permissions.",
        "defaultCount": len(defaults), "staticControlCount": len(controls),
        "missingDefaults": missing, "duplicateStaticBindings": duplicates,
        "unresolvedVisibleBindings": visible_unresolved,
        "generatedControls": {
            "implementation": "src/domains/workspace-ui/preference.ts and src/domains/workspace-ui/workflow-settings.ts",
            "verification": "Live settings tests click generated fields, columns, menu and workflow controls.",
        },
        "preferences": [
            {"key": key, "default": value, "staticControls": [c for c in controls if c["key"] == key],
             "runtime": route(key)}
            for key, value in sorted(defaults.items())
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--live-inventory", type=Path)
    args = parser.parse_args()
    result = audit(Path(__file__).resolve().parent.parent)
    if args.live_inventory:
        inventory = json.loads(args.live_inventory.read_text(encoding="utf-8-sig"))
        live = collections.Counter(control["preference"].removeprefix("extensions.zotero.metaflow.") for control in inventory["controls"])
        preferences = {preference["key"]: preference for preference in result["preferences"]}
        result["liveInventory"] = {
            "controlCount": sum(live.values()),
            "booleanControlsExercised": len(inventory["booleanControlsChecked"]),
            "missingDefaults": sorted(set(live) - preferences.keys()),
            "duplicateBindings": sorted(key for key, count in live.items() if count > 1),
            "unresolvedBindings": sorted(key for key in live if key in preferences and preferences[key]["runtime"]["kind"] == "review-required"),
        }
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in result.items() if k not in {"preferences", "generatedControls"}}, ensure_ascii=False))
    if result["missingDefaults"] or result["duplicateStaticBindings"] or result["unresolvedVisibleBindings"]:
        raise SystemExit(1)
    if args.live_inventory and any(result["liveInventory"][key] for key in ["missingDefaults", "duplicateBindings", "unresolvedBindings"]):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
