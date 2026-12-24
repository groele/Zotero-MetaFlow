import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import process from "node:process";

const AdmZip = createRequire(import.meta.resolve("zotero-plugin-scaffold"))("adm-zip");

const strictCommercial = process.argv.includes("--strict-commercial");
const product = JSON.parse(readFileSync("docs/brand/product.json", "utf8"));
const xpiPath = product.releaseStatus === "unreleased" ? ".scaffold/build/zotero-metaflow.xpi" : "dist/zotero-metaflow.xpi";

if (!existsSync(xpiPath)) {
  console.error(`Missing XPI artifact at ${xpiPath}. Run "pnpm build" first.`);
  process.exit(1);
}

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const zip = new AdmZip(readFileSync(xpiPath));
if (JSON.parse(zip.readAsText("manifest.json")).version !== pkg.version)
  throw new Error("Distribution does not match the current source version");
const entries = zip.getEntries().map(entry => entry.entryName);

const requiredLicenses = [
  "licenses/",
];
const missingLicenses = requiredLicenses.filter(prefix => !entries.some(name => name.startsWith(prefix)));
if (missingLicenses.length > 0) {
  console.error(`Missing required license entries in ${xpiPath}: ${missingLicenses.join(", ")}`);
  process.exit(1);
}

const nonCommercialDatasets = [
  "data/esi/esi-journals.json",
  "data/nature-index/nature-index-journals.json",
  "data/njau-core-2010.json",
];
const bundledNonCommercial = nonCommercialDatasets.filter(dataset => entries.includes(dataset));

console.log(`Distribution Audit: ${pkg.name}@${pkg.version} (${xpiPath})`);
console.log(`  Total XPI entries       : ${entries.length}`);
console.log(`  Production dependencies : ${Object.keys(pkg.dependencies || {}).join(", ")}`);
console.log(`  Bundled data snapshots  : ${bundledNonCommercial.length ? bundledNonCommercial.join(", ") : "none (commercial-clean)"}`);

if (strictCommercial && bundledNonCommercial.length > 0) {
  console.error("FAIL (--strict-commercial): Unlicensed/non-commercial reference datasets are bundled in XPI.");
  process.exit(1);
}

console.log("Distribution audit passed.");
