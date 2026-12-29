import { afterEach, expect, it, vi } from "vitest";
import { NetworkAdmission } from "./admission";
import { clearRequestCache, requestCachedGET, requestGET, requestHTTP } from "./http";

afterEach(() => {
  clearRequestCache();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const busy = (seconds: string) => ({ status: 429, xmlhttp: { getResponseHeader: () => seconds } });

it("binds credentials and success codes to the cache key at submission", async () => {
  const request = vi.fn(async (_method, _url, opts) => ({
    status: 200,
    response: [opts.headers.Accept, ...opts.successCodes].join(","),
  }));
  vi.stubGlobal("Zotero", { HTTP: { request } });
  const options = { headers: { Accept: "original" }, successCodes: [200] };
  const result = requestCachedGET("https://example.org/data", options);
  options.headers.Accept = "changed";
  options.successCodes.push(201);
  await expect(result).resolves.toMatchObject({ response: "original,200" });
});

it("bounds the backlog, expires waiting jobs and releases all listeners on clear", async () => {
  vi.useFakeTimers();
  const pool = new NetworkAdmission(2, 1, 2, 1);
  const gate = Promise.withResolvers<void>();
  const send = vi.fn(async () => 1);
  const active = [pool.run("a", () => gate.promise), pool.run("b", () => gate.promise)];
  const first = expect(pool.run("a", send)).rejects.toThrow("timed out");
  await expect(pool.run("a", send)).rejects.toThrow("queue full");
  const second = expect(pool.run("c", send)).rejects.toThrow("timed out");
  await expect(pool.run("d", send)).rejects.toThrow("queue full");
  await vi.advanceTimersByTimeAsync(15000);
  await Promise.all([first, second]);
  const cleared = expect(pool.run("d", send)).rejects.toThrow("cleared");
  pool.clear(new Error("cleared"));
  gate.resolve();
  await Promise.all([...active, cleared]);
  expect(vi.getTimerCount()).toBe(0);
  expect(send).not.toHaveBeenCalled();
  await expect(pool.run("a", send)).resolves.toBe(1);
});

it("publishes a long cooldown before handing the slot to the next waiter", async () => {
  const gate = Promise.withResolvers<void>();
  const request = vi.fn(async () => {
    await gate.promise;
    throw busy("60");
  });
  vi.stubGlobal("Zotero", { HTTP: { request } });
  const jobs = Array.from({ length: 10 }, (_, i) => requestGET(`https://busy.example/${i}`));
  gate.resolve();
  const results = await Promise.allSettled(jobs);
  expect(request).toHaveBeenCalledTimes(4);
  expect(results.every(result => result.status === "rejected" && result.reason.status === 429)).toBe(true);
});

it("limits one origin, admits another, drops cancelled waiters and drains on completion", async () => {
  const gate = Promise.withResolvers<void>();
  let running = 0;
  let peak = 0;
  const visited: string[] = [];
  const request = vi.fn(async (_method, url: string) => {
    visited.push(url);
    if (url.includes("busy.example")) {
      peak = Math.max(peak, ++running);
      await gate.promise;
      running--;
    }
    return { status: 200 };
  });
  vi.stubGlobal("Zotero", { HTTP: { request } });
  const controller = new AbortController();
  const jobs = Array.from({ length: 20 }, (_, index) => requestGET(`https://busy.example/${index}`));
  const dropped = requestGET("https://busy.example/cancel", {}, controller.signal);
  const cancelled = expect(dropped).rejects.toThrow("left");
  await requestGET("https://free.example/");
  controller.abort(new Error("left"));
  gate.resolve();
  await Promise.all([...jobs, cancelled]);
  expect(peak).toBe(4);
  expect(visited).toHaveLength(21);
  expect(visited).not.toContain("https://busy.example/cancel");
  expect(visited.indexOf("https://free.example/")).toBe(4);
});

it("honors long Retry-After across calls without sleeping a worker or retrying early", async () => {
  vi.useFakeTimers();
  const request = vi.fn().mockRejectedValueOnce(busy("60")).mockResolvedValue({ status: 200 });
  vi.stubGlobal("Zotero", { HTTP: { request } });
  await expect(requestGET("https://busy.example/first")).rejects.toMatchObject({ status: 429 });
  await expect(requestGET("https://busy.example/second")).rejects.toMatchObject({ status: 429 });
  expect(request).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
  await requestGET("https://other.example/");
  await vi.advanceTimersByTimeAsync(60000);
  await requestGET("https://busy.example/final");
  expect(request).toHaveBeenCalledTimes(3);
});

it("does not replay POST when the service responds with a retryable status", async () => {
  const request = vi.fn().mockRejectedValueOnce(busy("0")).mockResolvedValue({ status: 200 });
  vi.stubGlobal("Zotero", { HTTP: { request } });
  await expect(requestHTTP("POST", "https://busy.example/submit")).rejects.toMatchObject({ status: 429 });
  expect(request).toHaveBeenCalledOnce();
});

it("a cancelled native request cannot leak a slot even when the transport hangs", async () => {
  const controller = new AbortController();
  const request = vi.fn(async (_method, url: string) => url.endsWith("blocked") ? new Promise(() => {}) : { status: 200 });
  vi.stubGlobal("Zotero", { HTTP: { request } });
  const pending = Array.from({ length: 4 }, () => requestGET("https://busy.example/blocked", {}, controller.signal));
  await Promise.resolve();
  const next = requestGET("https://busy.example/next");
  controller.abort();
  await Promise.allSettled(pending);
  await expect(next).resolves.toMatchObject({ status: 200 });
});
