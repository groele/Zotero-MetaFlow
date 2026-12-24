import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const AdmZip = createRequire(import.meta.resolve("zotero-plugin-scaffold"))("adm-zip");

// Regression checks for the reported capabilities, not a general security rating.
const rules = JSON.parse(readFileSync(new URL("./capability-rules.json", import.meta.url), "utf8"));
export const checks = Object.entries(rules).map(([label, source]) => [label, new RegExp(source, "i")]);

export function checkPackage(bytes, version) {
  const zip = new AdmZip(bytes);
  const manifest = JSON.parse(zip.readAsText("manifest.json"));
  assert.equal(manifest.version, version);
  assert.equal(manifest.applications.zotero.id, "metaflow@groele");
  assert.equal(manifest.applications.zotero.update_url, "https://raw.githubusercontent.com/groele/Zotero-MetaFlow/main/dist/update.json");
  const entries = zip.getEntries().map(e => e.entryName);
  assert.equal(entries.length, new Set(entries).size, "duplicate XPI entries");
  assert.ok(entries.includes("bootstrap.js") && entries.includes("content/scripts/metaref.js"), "missing runtime");
  const findings = [];
  for (const name of entries) {
    if (/\.(?:dll|dylib|so|exe|node)$/i.test(name))
      findings.push(`${name}: native executable`);
    if (!/\.(?:[cm]?js|jsm|html|xhtml|xul|jsx|manifest)$/i.test(name))
      continue;
    const text = zip.readAsText(name);
    for (const [label, pattern] of checks) {
      if (pattern.test(text))
        findings.push(`${name}: ${label}`);
    }
  }
  assert.deepEqual(findings, [], "unexpected package capabilities");
  assert.ok(entries.includes("licenses/Zotero-Plugin-Toolkit-MIT.txt"), "missing toolkit license");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const version = JSON.parse(readFileSync("package.json", "utf8")).version;
  const xpi = process.argv[2] || ".scaffold/build/zotero-metaflow.xpi";
  checkPackage(readFileSync(xpi), version);
  console.log(xpi, version, checks.length, "capability checks passed");
}
