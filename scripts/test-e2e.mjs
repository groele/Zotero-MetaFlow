import { spawn } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, statSync, symlinkSync, unlinkSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { nativeSuites } from "./testing/native-suites.mjs";
import { createStartupCache, nativeProgress, passingCount, stopDetachedHost, supervise } from "./testing/native-supervisor.mjs";
import { startTransportFixture } from "./testing/transport-fixture.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const qa = path.join(projectRoot, ".scaffold", "qa");

function resolveZoteroBin() {
  if (process.env.ZOTERO_PLUGIN_ZOTERO_BIN_PATH)
    return process.env.ZOTERO_PLUGIN_ZOTERO_BIN_PATH;
  if (process.platform === "win32") {
    const candidates = [
      "C:\\Program Files\\Zotero\\zotero.exe",
      "C:\\Program Files (x86)\\Zotero\\zotero.exe",
      path.join(process.env.LOCALAPPDATA || "", "Zotero\\zotero.exe"),
    ];
    for (const c of candidates) {
      if (existsSync(c))
        return c;
    }
  }
  else if (process.platform === "darwin") {
    const macBin = "/Applications/Zotero.app/Contents/MacOS/zotero";
    if (existsSync(macBin))
      return macBin;
  }
  else {
    for (const linuxBin of ["/usr/bin/zotero", "/usr/lib/zotero/zotero"]) {
      if (existsSync(linuxBin))
        return linuxBin;
    }
  }
  return undefined;
}
if (!process.env.ZOTERO_PLUGIN_ZOTERO_BIN_PATH) {
  const detected = resolveZoteroBin();
  if (detected)
    process.env.ZOTERO_PLUGIN_ZOTERO_BIN_PATH = detected;
}

const defaultManager = process.env.npm_execpath && existsSync(process.env.npm_execpath) ? process.env.npm_execpath : "pnpm";
async function run(args, env = process.env, suite) {
  // Reuse the manager selected by the parent instead of re-entering a global
  // version-manager wrapper, which can require another registry verification.
  const manager = env.npm_execpath && existsSync(env.npm_execpath) ? env.npm_execpath : defaultManager;
  const script = /\.[cm]?js$/i.test(manager);
  const isPnpm = /pnpm/i.test(manager);
  const actualArgs = args[0] === "build" && !isPnpm
    ? ["run", "build"]
    : args[0] === "exec" && !isPnpm
      ? ["exec", "--", ...args.slice(1)]
      : args;
  const child = spawn(script ? process.execPath : manager, script ? [manager, ...actualArgs] : actualArgs, {
    cwd: projectRoot,
    stdio: suite ? ["inherit", "pipe", "pipe"] : "inherit",
    shell: process.platform === "win32" && !script && !/\.exe$/i.test(manager),
    detached: Boolean(suite) && process.platform !== "win32",
    env,
  });
  // Production compilation does not run a host or emit Mocha events.
  // Preserve the package manager's exit status even on slow cold builds.
  if (!suite) {
    const [code] = await once(child, "close");
    if (code !== 0)
      throw new Error(`Production build failed with exit code ${code}`);
    return 0;
  }
  const monitor = suite.progress;
  let output = "";
  let preparing = true;
  for (const [stream, target] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
    stream?.setEncoding("utf8");
    stream?.on("data", (chunk) => {
      target.write(chunk);
      output = (output + chunk).slice(-1024 * 1024);
      if (preparing && output.includes("Build finished in")) {
        monitor.hostStarting();
        preparing = false;
      }
    });
  }
  await supervise(child, monitor, path.join(qa, `${suite.name}-timeout.json`));
  return passingCount(output);
}

const testDirectory = path.resolve(projectRoot, process.env.METAREF_TEST_ENTRIES || "test/tests");
if (!statSync(testDirectory).isDirectory())
  throw new Error("METAREF_TEST_ENTRIES must be a test directory, not a single file.");
function containsTests(directory) {
  return readdirSync(directory, { withFileTypes: true }).some(entry => entry.isDirectory()
    ? containsTests(path.join(directory, entry.name))
    : /\.(?:spec|test)\.[jt]s$/.test(entry.name));
}
if (!containsTests(testDirectory))
  throw new Error("The selected E2E directory contains no test files.");

mkdirSync(qa, { recursive: true });
await run(["build"]);
const packagePath = path.join(qa, "zotero-metaflow-production.xpi");
copyFileSync(path.join(projectRoot, ".scaffold", "build", "zotero-metaflow.xpi"), packagePath);
const version = JSON.parse(readFileSync(path.join(projectRoot, "package.json"), "utf8")).version;
const updateFile = version.includes("-") ? "update-beta.json" : "update.json";
copyFileSync(path.join(projectRoot, ".scaffold", "build", updateFile), path.join(qa, "zotero-metaflow-production-update.json"));
const suites = nativeSuites(projectRoot, qa, process.env.METAREF_TEST_ENTRIES, process.env.METAREF_TEST_MONOLITHIC === "1");
let passed = 0;
for (const suite of suites) {
  console.log(`Native suite: ${suite.name} (fresh isolated profile)`);
  const testJunction = process.platform === "win32" && ["cache-migration", "review94"].some(name => testDirectory === path.join(projectRoot, "test", name));
  const sandbox = testJunction ? mkdtempSync(path.join(qa, "junction-")) : "";
  const target = path.join(sandbox, "target");
  const link = path.join(sandbox, "link");
  if (testJunction) {
    mkdirSync(target);
    symlinkSync(target, link, "junction");
  }
  const progress = nativeProgress();
  const fixture = await startTransportFixture(progress);
  const cache = createStartupCache();
  try {
    passed += await run(["exec", "zotero-plugin", "test", "--no-watch"], {
      ...process.env,
      METAREF_TEST_ENTRIES: path.relative(projectRoot, suite.directory).replaceAll("\\", "/"),
      METAREF_TEST_PACKAGE_PATH: packagePath,
      MOZ_STARTUP_CACHE: cache.file,
      METAREF_TEST_CACHE_JUNCTION: testJunction ? link : "",
      METAREF_TEST_TRANSPORT_BASE_URL: fixture.url,
      ZOTERO_PLUGIN_KILL_COMMAND: process.env.ZOTERO_PLUGIN_KILL_COMMAND || (process.platform === "win32" ? "pwsh -NoProfile -Command \"exit 0\"" : "true"),
    }, { name: suite.name, progress });
  }
  catch (error) {
    const { started, reason } = progress.snapshot();
    if (reason && process.platform === "win32") {
      try {
        console.error(await stopDetachedHost(started));
      }
      catch (cleanupError) {
        throw new AggregateError([error, cleanupError], "Host timeout and cleanup failure");
      }
    }
    throw error;
  }
  finally {
    fixture.close();
    console.log(`Native startup cache: ${cache.close()} bytes in isolated temporary storage`);
    if (testJunction) {
      unlinkSync(link);
      // Never recursively delete through a junction. Unexpected writes must fail the test.
      rmdirSync(target);
      rmdirSync(sandbox);
    }
  }
}
console.log(`Native suites completed - ${passed} passed across ${suites.length} isolated profiles`);
