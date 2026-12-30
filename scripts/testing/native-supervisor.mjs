import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, rmdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { stripVTControlCharacters } from "node:util";

const phases = new Set(["start", "test", "hook", "hook end", "test end", "end", "heartbeat"]);

// Gecko 153 holds its startup-cache mutex during background writes. A cold
// profile on a congested source disk can stall every main-thread cache read.
// Give only this test host a fresh cache on the OS temporary volume.
export function createStartupCache() {
  const directory = mkdtempSync(path.join(tmpdir(), "metaflow-zotero-"));
  const file = path.join(directory, "startup-cache.bin");
  function close() {
    let bytes = 0;
    if (existsSync(file)) {
      bytes = statSync(file).size;
      unlinkSync(file);
    }
    rmdirSync(directory);
    return bytes;
  }
  return { file, close };
}

export function stopDetachedHost(started) {
  return new Promise((resolve, reject) => {
    const script = path.join(import.meta.dirname, "stop-native-host.ps1");
    execFile("pwsh", ["-NoProfile", "-NonInteractive", "-File", script, "-StartedAt", String(started)], {
      windowsHide: true,
      timeout: 60_000,
    }, (error, message) => {
      if (error)
        reject(error);
      else
        resolve(message);
    });
  });
}

// A responsive UI can still be waiting forever on a single promise.
export function nativeProgress(now = Date.now) {
  const started = now();
  let launched = null;
  function hostStarting() {
    launched ??= now();
  }
  let last = null;
  let heartbeat = null;
  function record(event) {
    if (!event || !Number.isSafeInteger(event.seq) || event.seq <= 0 || !phases.has(event.phase)
      || typeof event.title !== "string" || event.title.length > 2048) {
      return false;
    }
    hostStarting();
    const { seq, phase, title } = event;
    if (phase === "heartbeat") {
      if (seq > (heartbeat?.seq ?? 0))
        heartbeat = { seq, at: now() };
    }
    else if (seq > (last?.seq ?? 0)) {
      last = { seq, phase, title, at: now() };
    }
    return true;
  }
  function snapshot() {
    const at = now();
    const elapsedMs = at - started;
    const idleMs = at - (last?.at ?? launched ?? started);
    const heartbeatAgeMs = heartbeat ? at - heartbeat.at : null;
    let reason = "";
    if (at - (launched ?? started) >= 30 * 60_000)
      reason = launched === null ? "build deadline" : "suite deadline";
    else if (last && idleMs >= 180_000)
      reason = "no test progress";
    else if (launched !== null && !last && idleMs >= 600_000)
      reason = "no runner progress";
    return { started, launched, elapsedMs, idleMs, heartbeatAgeMs, last, reason };
  }
  return { hostStarting, record, snapshot };
}

export function passingCount(output) {
  const plain = stripVTControlCharacters(output);
  const match = plain.match(/Test run completed\s*-\s*(\d+) passed(?:,\s*(\d+) failed)?/);
  if (!match || !Number(match[1]) || Number(match[2]))
    throw new Error("Missing, empty or failed native suite result.");
  // The scaffold increments its counter before the POST. A global HTTP mock can
  // swallow individual reports even if the final count looks correct.
  const reports = plain.split(/\r?\n/).filter((line) => {
    const fields = line.trim().split(/\s+/);
    return fields.length >= 3 && /^[✔✓√✅]$/u.test(fields[0]) && /^\d+ms$/.test(fields.at(-1));
  }).length;
  if (reports !== Number(match[1]))
    throw new Error(`Expected ${match[1]} native pass reports but received ${reports}.`);
  return reports;
}

function stopTree(child, done) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null)
    return done();
  // Only the process created for this suite. Never kill Zotero by image name.
  if (process.platform === "win32") {
    execFile("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, timeout: 15_000 }, done);
    return;
  }
  try {
    process.kill(-child.pid, "SIGKILL");
    done();
  }
  catch (error) {
    done(error);
  }
}

export function supervise(child, monitor, reportPath, interval = 1000) {
  return new Promise((resolve, reject) => {
    let timedOut = false;
    const timer = setInterval(() => {
      const report = monitor.snapshot();
      if (!report.reason)
        return;
      timedOut = true;
      clearInterval(timer);
      const fail = (error) => {
        child.stdout?.destroy();
        child.stderr?.destroy();
        if (error)
          child.unref();
        const reason = `Native suite timeout: ${JSON.stringify(report)}`;
        reject(new Error(error ? `${reason} (cleanup: ${error.message})` : reason));
      };
      try {
        writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
      }
      catch (error) {
        stopTree(child, () => fail(error));
        return;
      }
      stopTree(child, fail);
    }, interval);
    child.once("error", (error) => {
      clearInterval(timer);
      reject(error);
    });
    child.once("close", (code) => {
      clearInterval(timer);
      if (timedOut)
        return;
      if (code !== 0)
        reject(new Error(`E2E command failed with exit code ${code}`));
      else
        resolve();
    });
  });
}
