import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { checkReadmeLinks } from "./check-readme.mjs";

// Each guard runs in one process over a single source snapshot. Reuse file text
// across checks, including callers using different path separators on Windows.
const sourceText = new Map();
function read(file) {
  const key = path.normalize(file);
  if (!sourceText.has(key))
    sourceText.set(key, readFileSync(key, "utf8"));
  return sourceText.get(key);
}
const json = file => JSON.parse(read(file));
const pkg = json("package.json");
const files = folder => readdirSync(folder, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(path.join(folder, entry.name)) : [path.join(folder, entry.name)]);
const sources = files("src");
const prodTsFiles = sources.filter(file => file.endsWith(".ts") && !file.endsWith(".test.ts"));
const relSrc = file => path.relative("src", file).replaceAll("\\", "/");
const prefs = read("addon/content/preferences.xhtml");
const feed = file => json(file).addons[pkg.config.addonID].updates[0];

const product = json("docs/brand/product.json");
const published = json("scripts/architecture-baseline.json").lastReleasedVersion;

export function checkVersionAlignment() {
  assert.ok(["unreleased", "released"].includes(product.releaseStatus));
  assert.equal(product.version, pkg.version);
  assert.equal(published === pkg.version, product.releaseStatus === "released");
  assert.match(pkg.dependencies["zotero-plugin-toolkit"], /^7\.\d+\.\d+$/);
  assert.equal(json("node_modules/zotero-plugin-toolkit/package.json").version, pkg.dependencies["zotero-plugin-toolkit"]);
  for (const file of ["update.json", "dist/update.json"])
    assert.equal(feed(file).version, published, file);
  assert.equal(json("dist/verification.json").version, published);
  assert.equal(json("addon/manifest.json").version, "__buildVersion__");
  assert.match(prefs, /"version":"__buildVersion__"/);
  for (const file of ["README.md", "README.zh-CN.md", "README.en.md"])
    assert.ok(read(file).includes(`badge/version-${pkg.version}-`), file);
  // pnpm's lockfile schema has no root package version field.
  assert.ok(read("pnpm-lock.yaml").includes("lockfileVersion:"));
}

test("release identity", () => {
  assert.equal(pkg.name, "zotero-metaflow");
  assert.equal(pkg.config.addonID, "metaflow@groele");
  assert.equal(pkg.repository.url, "git+https://github.com/groele/Zotero-MetaFlow.git");
});
test("checkVersionAlignment", checkVersionAlignment);
test("source line limits and cleared baseline", () => {
  assert.equal(json("scripts/architecture-baseline.json").debtCleared, true);
  for (const file of sources.filter(file => file.endsWith(".ts")))
    assert.ok(read(file).trimEnd().split(/\r?\n/).length <= 360, file);
});
test("TypeScript source ownership and pinned third-party assets", () => {
  const assets = json("scripts/architecture-baseline.json").vendorAssets;
  for (const file of sources.filter(file => /\.[cm]?jsx?$/.test(file))) {
    const name = file.replaceAll("\\", "/");
    assert.ok(assets[name], `Authored JavaScript source is forbidden: ${name}`);
    assert.equal(createHash("sha256").update(readFileSync(file)).digest("hex"), assets[name], name);
  }
});
test("strict TypeScript configuration", () => {
  const config = json("tsconfig.json").compilerOptions;
  for (const key of ["strict", "isolatedModules", "verbatimModuleSyntax", "noEmit"])
    assert.equal(config[key], true);
  assert.equal(config.target, "ES2023");
});
test("readable modern production bundle", () => {
  const config = read("zotero-plugin.config.ts");
  for (const text of ["target: \"firefox140\"", "format: \"esm\"", "minify: false", "charset: \"utf8\""])
    assert.ok(config.includes(text), text);
});
test("retired Gecko APIs", () => {
  for (const file of prodTsFiles)
    assert.doesNotMatch(read(file), /Components\.(classes|interfaces|utils)|\.ownerGlobal\b|ChromeUtils\.import\(/, file);
});
test("Fluent language parity", () => {
  const ids = (locale) => {
    const names = files(`addon/locale/${locale}`).filter(file => file.endsWith(".ftl")).flatMap(file => [...read(file).matchAll(/^([\w-]+)\s*=/gm)].map(match => match[1].replace(/^metaref-/, "")));
    assert.equal(new Set(names).size, names.length, `Duplicate compiled Fluent message in ${locale}`);
    return names.sort();
  };
  assert.deepEqual(ids("en-US"), ids("zh-CN"));
});
test("localized preferences template", () => {
  const markup = prefs.replace(/<!--[\s\S]*?-->/g, "");
  for (const match of markup.matchAll(/>([^<>]+)</g))
    assert.equal(match[1].trim(), "");
});
test("preference grid", () => {
  const css = read("addon/content/preferences.css");
  assert.match(css, /padding-inline:\s*16px/);
  assert.match(css, /margin-inline-start:\s*24px/);
});
test("manifest compatibility", () => {
  const config = json("addon/manifest.json").applications.zotero;
  assert.equal(config.strict_min_version, "10.0");
  assert.equal(config.strict_max_version, "12.*");
});
test("update compatibility and asset URL", () => {
  for (const file of ["update.json", "dist/update.json"]) {
    assert.deepEqual(feed(file).applications.zotero, { strict_min_version: "10.0", strict_max_version: "12.*" });
    assert.equal(feed(file).update_link, `https://github.com/groele/Zotero-MetaFlow/releases/download/v${published}/zotero-metaflow.xpi`);
  }
});
test("deterministic XPI paths, timestamps and checksums", () => {
  const AdmZip = createRequire(import.meta.resolve("zotero-plugin-scaffold"))("adm-zip");
  const bytes = readFileSync("dist/zotero-metaflow.xpi");
  for (const entry of new AdmZip(bytes).getEntries()) {
    assert.ok(!entry.entryName.includes("\\"));
    assert.equal(entry.header.time.getFullYear(), 1980);
    assert.equal(entry.header.time.getMonth(), 0);
    assert.equal(entry.header.time.getDate(), 1);
  }
  assert.equal(feed("update.json").update_hash, `sha512:${createHash("sha512").update(bytes).digest("hex")}`);
  assert.equal(json("dist/verification.json").sha256, createHash("sha256").update(bytes).digest("hex"));
});
function collectRelativeImports(file, text) {
  const specs = [];
  const patterns = [
    /\bfrom\s+["']([^"']+)["']/g,
    /\bimport\s+["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const spec = match[1];
      if (spec.startsWith("."))
        specs.push(path.relative("src", path.resolve(path.dirname(file), spec)).replaceAll("\\", "/"));
    }
  }
  return specs;
}

test("five-layer unidirectional dependency boundaries", () => {
  const violations = [];
  for (const file of prodTsFiles) {
    const rel = relSrc(file);
    if (rel.startsWith("modules/"))
      continue;
    const d1 = rel.match(/^domains\/([^/]+)\//);
    for (const resolved of collectRelativeImports(file, read(file))) {
      if (resolved.startsWith("modules/"))
        violations.push(`${rel} -> ${resolved} (production source cannot import legacy src/modules shims)`);
      if (rel.startsWith("kernel/") && /^(?:services|domains|modules|bridges|utils)\//.test(resolved))
        violations.push(`${rel} -> ${resolved} (kernel cannot import upper layers)`);
      if ((rel.startsWith("services/") || rel.startsWith("utils/")) && /^(?:domains|modules|bridges)\//.test(resolved))
        violations.push(`${rel} -> ${resolved} (services/utils cannot import domains/modules/bridges)`);
      const d2 = resolved.match(/^domains\/([^/]+)\//);
      if (d1 && d2 && d1[1] !== d2[1])
        violations.push(`${rel} -> ${resolved} (cross-domain import forbidden)`);
      if (d1 && resolved.startsWith("bridges/"))
        violations.push(`${rel} -> ${resolved} (domains cannot import bridges)`);
    }
  }
  assert.deepEqual(violations, []);
});
test("no retired module shims", () => {
  assert.ok(!sources.some(f => relSrc(f).startsWith("modules/")));
});
test("bridge isolation (Port and EventBus only)", () => {
  const violations = [];
  for (const file of prodTsFiles.filter(f => relSrc(f).startsWith("bridges/"))) {
    const rel = relSrc(file);
    for (const resolved of collectRelativeImports(file, read(file))) {
      if (/^(?:domains|modules)\//.test(resolved))
        violations.push(`${rel} -> ${resolved}`);
    }
  }
  assert.deepEqual(violations, []);
});
test("host anti-corruption fence", () => {
  const violations = [];
  for (const file of prodTsFiles) {
    const rel = relSrc(file);
    if (rel === "kernel/native-runtime.ts" || rel.startsWith("services/host/"))
      continue;
    const text = read(file);
    if (/\.prototype\.|\bruntime\.patch\s*\(|\bpluginPanes\b|\bProgressWindowSet\b/.test(text))
      violations.push(rel);
  }
  assert.deepEqual(violations, []);
});
test("centralized Prefs and Notifier observers", () => {
  const violations = [];
  for (const file of prodTsFiles) {
    const rel = relSrc(file);
    if (rel.startsWith("kernel/"))
      continue;
    if (/\b(?:Prefs|Notifier)\.registerObserver\s*\(/.test(read(file)))
      violations.push(rel);
  }
  assert.deepEqual(violations, []);
});
test("sandbox safety and Zotero 11+ compatibility guard", () => {
  const violations = [];
  for (const file of prodTsFiles) {
    const rel = relSrc(file);
    const base = path.basename(file);
    if (/^(?:v\d+|temp[-_])/i.test(base))
      violations.push(`${rel} (forbidden version/temp filename)`);
    if (/@ts-ignore|@ts-nocheck|\bqueueMicrotask\s*\(|\bgetSelectedLibraryID\s*\(|\bgetSelectedCollection\s*\(|visibility\s*:\s*visible\s*!important/.test(read(file)))
      violations.push(`${rel} (forbidden suppression, queueMicrotask, singular ZoteroPane API, or XUL deck-bleeding visibility:visible !important)`);
  }
  assert.deepEqual(violations, []);
});
test("EventBus closure (zero dead or half-open events)", () => {
  const typesText = read("src/kernel/types.ts");
  const mapMatch = typesText.match(/export interface MetaFlowEventMap \{([\s\S]*?)\n\}/);
  assert.ok(mapMatch, "MetaFlowEventMap not found in src/kernel/types.ts");
  const eventNames = [...mapMatch[1].matchAll(/["']([a-z0-9:-]+)["']\s*:/g)].map(m => m[1]);
  assert.ok(eventNames.length > 0, "No events declared in MetaFlowEventMap");
  const corpus = prodTsFiles.filter(f => relSrc(f) !== "kernel/types.ts").map(f => read(f)).join("\n");
  const broken = eventNames.filter((ev) => {
    const esc = ev.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const hasEmit = new RegExp(`emit\\(\\s*["']${esc}["']`).test(corpus);
    const hasOn = new RegExp(`\\.on\\(\\s*["']${esc}["']`).test(corpus);
    return !hasEmit || !hasOn;
  });
  assert.deepEqual(broken, []);
});
test("Gecko loadSubScript sandbox global safety", () => {
  const violations = [];
  for (const file of prodTsFiles) {
    const rel = relSrc(file);
    if (rel === "kernel/host-globals.ts")
      continue;
    if (/\bglobalThis\b[^\n;]*\.\s*(?:addon|Zotero)\b/.test(read(file)))
      violations.push(`${rel} (must use resolveAddonHost/resolveZoteroHost instead of globalThis.addon/Zotero)`);
  }
  assert.deepEqual(violations, []);
});
test("host contract and headless launch smoke script integrity", () => {
  assert.ok(existsSync("scripts/smoke-zotero.mjs"), "Missing scripts/smoke-zotero.mjs");
  assert.ok(existsSync("scripts/smoke-launch.mjs"), "Missing scripts/smoke-launch.mjs");
  assert.equal(pkg.scripts?.["smoke:host"], "node scripts/smoke-zotero.mjs --check-only");
  assert.equal(pkg.scripts?.["smoke:launch"], "node scripts/smoke-zotero.mjs --launch");
});

const NETWORK_PRIMITIVE_RE = /\b(?:requestHTTP|requestCachedGET|requestServiceGET|requestGET|requestTransport|credentialRequest|fetchEasyScholarRank|fetchSupplementalJournalRank|XMLHttpRequest|fetch)\s*\(|\bZotero\.HTTP\b|\b(?:from|import)\s+["'][^"']*(?:services\/network\/http(?:-transport)?|credential-request|easyscholar|supplemental-journals)["']/;

function resolveSrcFile(relNoExt) {
  for (const candidate of [`src/${relNoExt}.ts`, `src/${relNoExt}/index.ts`]) {
    if (existsSync(candidate))
      return candidate;
  }
  return undefined;
}

function collectRuntimeRelativeImports(file, text) {
  const withoutTypeImports = text.replace(/^\s*import\s+type\b[^;]+;?/gm, "");
  return collectRelativeImports(file, withoutTypeImports);
}

function fileReachesNetwork(file, visited = new Set()) {
  const normalized = relSrc(file);
  if (visited.has(normalized))
    return false;
  visited.add(normalized);
  const text = read(file);
  if (NETWORK_PRIMITIVE_RE.test(text))
    return true;
  for (const resolved of collectRuntimeRelativeImports(file, text)) {
    const target = resolveSrcFile(resolved);
    if (target && fileReachesNetwork(target, visited))
      return true;
  }
  return false;
}

function extractDefineRuleIDs(text) {
  const ids = [];
  for (const match of text.matchAll(/defineRule(?:<[^>]+>)?\(\s*\{[\s\S]*?\bid\s*:\s*([^,\n}]+)/g)) {
    const expr = match[1].trim();
    for (const lit of expr.matchAll(/["']([a-z0-9-]+)["']/g))
      ids.push(lit[1]);
  }
  return ids;
}

test("local pipeline zero-network guard (standard rules)", () => {
  const policyText = read("src/workflows/planning/workflow-policy.ts");
  const remoteMatch = policyText.match(/export const REMOTE_STANDARD_RULES\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
  assert.ok(remoteMatch, "REMOTE_STANDARD_RULES not found in src/workflows/planning/workflow-policy.ts");
  const declaredRemote = [...remoteMatch[1].matchAll(/["']([^"']+)["']/g)].map(m => m[1]).sort();
  assert.ok(declaredRemote.length > 0, "REMOTE_STANDARD_RULES must list remote standard rules");

  const standardRuleFiles = prodTsFiles.filter((file) => {
    const rel = relSrc(file);
    return /^domains\/[^/]+\/rules\//.test(rel)
      && !rel.endsWith("/index.ts")
      && !path.basename(file).startsWith("tool-");
  });
  const detectedRemote = [];
  for (const file of standardRuleFiles) {
    if (fileReachesNetwork(file)) {
      const ruleIds = extractDefineRuleIDs(read(file));
      if (ruleIds.length)
        detectedRemote.push(...ruleIds);
      else
        detectedRemote.push(relSrc(file));
    }
  }
  assert.deepEqual([...new Set(detectedRemote)].sort(), declaredRemote, "Standard rules with network access must strictly equal REMOTE_STANDARD_RULES");
  for (const pipeline of ["src/workflows/execution/core-workflow.ts", "src/workflows/execution/batch-dispatch.ts"])
    assert.match(read(pipeline), /!REMOTE_STANDARD_RULES\.has\(/, `${pipeline} must filter REMOTE_STANDARD_RULES out of local standard pipeline`);
});

test("unique defineRule IDs across repository", () => {
  const seen = new Map();
  const duplicates = [];
  for (const file of prodTsFiles) {
    const rel = relSrc(file);
    for (const id of extractDefineRuleIDs(read(file))) {
      if (seen.has(id))
        duplicates.push(`${id}: ${seen.get(id)} vs ${rel}`);
      else
        seen.set(id, rel);
    }
  }
  assert.deepEqual(duplicates, [], `Duplicate defineRule IDs found: ${duplicates.join("; ")}`);
  const dtsIds = [...read("typings/rules.d.ts").matchAll(/\|\s*"([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(dtsIds).size, dtsIds.length, "Duplicate IDs in typings/rules.d.ts");
});

test("production source does not hardcode searchTitle true", () => {
  for (const file of prodTsFiles)
    assert.doesNotMatch(read(file), /searchTitle\s*:\s*true\b/, relSrc(file));
});

function declaredBoolean(source, pattern, label) {
  const matches = [...source.matchAll(pattern)];
  assert.equal(matches.length, 1, label);
  return matches[0][1];
}

test("workflow.searchTitle and workflow.updateVersions defaults match prefs.js", () => {
  const prefsJs = read("addon/prefs.js");
  const defaults = read("src/services/preferences/preference-defaults.ts");
  for (const key of ["workflow.searchTitle", "workflow.updateVersions"]) {
    const fromPrefs = declaredBoolean(prefsJs, new RegExp(`^pref\\("${key}",\\s*(true|false)\\);$`, "gm"), `addon/prefs.js ${key}`);
    const fromDefaults = declaredBoolean(defaults, new RegExp(`^\\s*"${key}":\\s*(true|false),$`, "gm"), `DEFAULT_PREFS ${key}`);
    assert.equal(fromPrefs, fromDefaults, key);
  }
});

test("README navigation, illustrations, rule and guard counts stay synchronized", () => {
  checkReadmeLinks();
  const ruleCount = [...read("typings/rules.d.ts").matchAll(/\|\s*"([^"]+)"/g)].length;
  const guardCount = [...read("scripts/architecture-guard.mjs").matchAll(/^test\(/gm)].length;
  const readmeZh = read("README.md");
  const readmeEn = read("README.en.md");
  assert.ok(readmeZh.includes(`${ruleCount} 项治理规则`), `README.md missing "${ruleCount} 项治理规则"`);
  assert.ok(readmeZh.includes(`${guardCount} 项架构守卫`), `README.md missing "${guardCount} 项架构守卫"`);
  assert.ok(readmeEn.includes(`${ruleCount} governance rules`), `README.en.md missing "${ruleCount} governance rules"`);
  assert.ok(readmeEn.includes(`${guardCount} architecture guards`), `README.en.md missing "${guardCount} architecture guards"`);
});

test("cache taxonomy, safe directory fence, and audit redaction guard", () => {
  const pathsSrc = read("src/services/storage/cache-paths.ts");
  for (const symbol of ["API_CACHE_FILE", "OPERATION_HISTORY_FILE", "JOURNAL_RANKINGS_FILE", "CACHE_AUDIT_FILE", "validateCustomCacheDirectory"])
    assert.ok(pathsSrc.includes(symbol), `cache-paths.ts missing ${symbol}`);

  const auditPolicySrc = read("src/services/storage/cache-audit-policy.ts");
  assert.ok(auditPolicySrc.includes("export function normalizeCacheAuditEvent"), "cache-audit-policy.ts must enforce whitelist normalization");
  const auditSrc = read("src/services/storage/cache-audit.ts");
  assert.ok(auditSrc.includes("\"cache:audit-recorded\""), "cache-audit.ts must emit cache:audit-recorded");

  const coordinatorSrc = read("src/services/cache-coordinator.ts");
  assert.ok(coordinatorSrc.includes("clearSemanticScholarCache"), "CacheCoordinatorService must clear Semantic Scholar alias cache");
  assert.ok(coordinatorSrc.includes("DataLoader.clearBatchCache"), "CacheCoordinatorService must clear DataLoader batch cache");
});

test("DEFAULT_PREFS keys are all declared in addon/prefs.js", () => {
  const prefsJs = read("addon/prefs.js");
  const prefsTs = read("src/services/preferences/preference-defaults.ts");
  const journalTs = read("src/services/preferences/preference-defaults-journals.ts");
  const jsKeys = new Set([...prefsJs.matchAll(/pref\("([^"]+)"/g)].map(m => m[1]));
  const extractObject = (source, name) => {
    const raw = source.match(new RegExp(`export const ${name}[^=]*= \\{([\\s\\S]*?)\\};`))?.[1] || "";
    const cleaned = raw.replace(/^\s*\.\.\.[A-Z0-9_]+,\s*$/gm, "").trim().replace(/,$/, "");
    return cleaned ? JSON.parse(`{${cleaned}}`) : {};
  };
  const merged = {
    ...extractObject(journalTs, "JOURNAL_METRIC_DEFAULT_PREFS"),
    ...extractObject(prefsTs, "DEFAULT_PREFS"),
  };
  const tsKeys = Object.keys(merged);
  assert.ok(jsKeys.size > 0);
  assert.deepEqual(new Set(tsKeys), jsKeys);
  const declared = Object.fromEntries([...prefsJs.matchAll(/^pref\("([^"]+)", (.*)\);/gm)].map(m => [m[1], JSON.parse(m[2])]));
  assert.deepEqual(merged, declared);
  const missing = tsKeys.filter(key => !jsKeys.has(key));
  assert.deepEqual(missing, [], `DEFAULT_PREFS keys missing in addon/prefs.js: ${missing.join(", ")}`);
});

test("explicit subsystem rule catalog covers every registered rule without regex guessing", () => {
  const subsystemsSrc = read("src/services/preferences/subsystems.ts");
  assert.ok(!/\.test\s*\(/.test(subsystemsSrc), "subsystems.ts must use explicit rule-to-subsystem registration, not regex guessing");

  const catalogSrc = read("src/rule-catalog.ts");
  const registerBlock = catalogSrc.match(/const register:\s*Rule<any>\[\]\s*=\s*\[([\s\S]*?)\];/)?.[1] || "";
  const registeredSymbols = [...registerBlock.matchAll(/^\s*([A-Z]\w+),/gm)].map(m => m[1]);
  assert.ok(registeredSymbols.length >= 60, "expected registered rule symbols in src/rule-catalog.ts");

  const groupsBlock = catalogSrc.match(/export const SUBSYSTEM_RULE_GROUPS[\s\S]*?=\s*\{([\s\S]*?)\n\};/)?.[1] || "";
  const groupedSymbols = [...groupsBlock.matchAll(/^\s*([A-Z]\w+),/gm)].map(m => m[1]);
  assert.equal(new Set(groupedSymbols).size, groupedSymbols.length, "each rule must belong to exactly one subsystem");
  assert.deepEqual(new Set(groupedSymbols), new Set(registeredSymbols), "SUBSYSTEM_RULE_GROUPS must match registered rules 1:1");
});
