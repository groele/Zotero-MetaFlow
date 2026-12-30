import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { test } from "node:test";
import { createStartupCache, nativeProgress, passingCount, supervise } from "./native-supervisor.mjs";
import { startTransportFixture } from "./transport-fixture.mjs";

test("isolated startup caches are never shared or inherited from another suite", () => {
  const first = createStartupCache();
  const second = createStartupCache();
  assert.notEqual(first.file, second.file);
  writeFileSync(first.file, "data");
  assert.equal(first.close(), 4);
  assert.equal(existsSync(first.file), false);
  assert.equal(existsSync(path.dirname(second.file)), true);
  assert.equal(second.close(), 0);
});

test("a responsive event loop cannot mask a blocked test or regress to an older hook", () => {
  let now = 100;
  const monitor = nativeProgress(() => now);
  monitor.record({ seq: 2, phase: "test", title: "lookup" });
  now += 180_001;
  monitor.record({ seq: 3, phase: "heartbeat", title: "" });
  monitor.record({ seq: 1, phase: "hook", title: "before" });
  const result = monitor.snapshot();
  assert.equal(result.reason, "no test progress");
  assert.equal(result.heartbeatAgeMs, 0);
  assert.equal(result.last.title, "lookup");
  monitor.record({ seq: 4, phase: "test end", title: "lookup" });
  assert.equal(monitor.snapshot().reason, "");
  now += 1_800_000;
  assert.equal(monitor.snapshot().reason, "suite deadline");
});

test("compilation time is separate from the host startup budget", () => {
  let now = 0;
  const monitor = nativeProgress(() => now);
  now += 800_000;
  assert.equal(monitor.snapshot().reason, "");
  monitor.hostStarting();
  now += 599_000;
  monitor.hostStarting();
  assert.equal(monitor.snapshot().reason, "");
  now += 2000;
  assert.equal(monitor.snapshot().reason, "no runner progress");
  const build = nativeProgress(() => now);
  now += 1_800_000;
  assert.equal(build.snapshot().reason, "build deadline");
});

test("only bounded progress payloads update the loopback monitor", async () => {
  const monitor = nativeProgress();
  const server = await startTransportFixture(monitor);
  const post = body => fetch(`${server.url}/progress`, { method: "POST", body });
  try {
    for (const body of ["x", "null", "x".repeat(8193), "{\"seq\":1,\"phase\":\"debug\",\"title\":\"x\"}"])
      assert.equal((await post(body)).status, 400);
    assert.equal(monitor.snapshot().last, null);
    const body = JSON.stringify({ seq: 1, phase: "test", title: "import", private: "unused" });
    assert.equal((await post(body)).status, 200);
    assert.equal(monitor.snapshot().last.title, "import");
    assert.ok(!("private" in monitor.snapshot().last));
  }
  finally {
    server.close();
  }
});

test("the scaffold pass count must have one report per passing case", () => {
  const one = "   \x1B[32m✔\x1B[0m normal lookup 1ms\n";
  const done = "✔ Test run completed - 1 passed\n";
  assert.equal(passingCount(one + done), 1);
  assert.throws(() => passingCount(one), /Missing/);
  assert.throws(() => passingCount(done), /received 0/);
  assert.throws(() => passingCount(`${one}Test run completed - 5 passed`), /received 1/);
  assert.throws(() => passingCount(`${one}Test run completed - 1 passed, 1 failed`), /failed/);
  assert.throws(() => passingCount("Test run completed - 0 passed"), /empty/);
});

test("a hung test child fails within the deadline and leaves diagnostics", { timeout: 30_000 }, async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "metaflow-native-"));
  const file = path.join(directory, "timeout.json");
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    detached: process.platform !== "win32",
    stdio: "ignore",
  });
  let now = 0;
  const monitor = nativeProgress(() => now);
  monitor.hostStarting();
  now = 601_000;
  try {
    await assert.rejects(supervise(child, monitor, file, 20), (error) => {
      assert.match(error.message, /no runner progress/);
      assert.doesNotMatch(error.message, /cleanup:/);
      return true;
    });
    assert.equal(JSON.parse(readFileSync(file, "utf8")).reason, "no runner progress");
    if (child.exitCode === null && child.signalCode === null)
      await new Promise(resolve => child.once("exit", resolve));
  }
  finally {
    if (child.exitCode === null && child.signalCode === null)
      child.kill();
    if (existsSync(file))
      unlinkSync(file);
    rmdirSync(directory);
  }
});

test("a completed child clears its monitor", async () => {
  const child = spawn(process.execPath, ["-e", "process.exit(0)"], { stdio: "ignore" });
  await supervise(child, nativeProgress(), "unused");
  assert.equal(child.exitCode, 0);
});
