/* eslint-disable mocha/no-top-level-hooks -- Shared fixture lifetime spans every native suite. */
import type { Runner } from "mocha";
import { config } from "../../package.json";

const testWindow = globalThis as unknown as {
  mocha: { reporter: (reporter: new (runner: Runner) => object) => void };
  Reporter: new (runner: Runner) => object;
  debug: (message: string) => void;
};

// Capture the host transport before provider fixtures can replace it. This is
// an independent liveness channel, never a substitute for Mocha's test result.
function reportProgress(runner: Runner) {
  const base = Zotero.Prefs.get("metaref.test.transportBaseURL", true);
  if (typeof base !== "string" || !/^http:\/\/127\.0\.0\.1:\d+$/.test(base))
    return;
  const request = Zotero.HTTP.request.bind(Zotero.HTTP);
  let seq = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const send = (phase: string, title = "") => {
    const body = JSON.stringify({ seq: ++seq, phase, title: title.slice(0, 300) });
    void request("POST", `${base}/progress`, {
      body,
      headers: { "Content-Type": "application/json" },
      timeout: 2_000,
    }).catch(() => {
      // A closing fixture must not produce an unhandled rejection at shutdown.
    });
  };
  runner.once("start", () => {
    send("start");
    timer = setInterval(send, 5_000, "heartbeat");
  });
  for (const phase of ["test", "hook", "hook end", "test end"] as const) {
    runner.on(phase, (entry: { fullTitle: () => string }) => {
      send(phase, entry.fullTitle());
    });
  }
  runner.once("end", () => {
    clearInterval(timer);
    send("end");
  });
}

testWindow.mocha.reporter(class extends testWindow.Reporter {
  constructor(runner: Runner) {
    super(runner);
    reportProgress(runner);
    runner.on("fail", (test, error) => {
      testWindow.debug(`E2E failure: ${test.fullTitle()}\n${error.stack || String(error)}`);
    });
  }
});

let restoreTransport: (() => void) | undefined;

before(function () {
  const plugin = (Zotero as any)[config.addonInstance];
  restoreTransport = plugin.api.testing.useHTTPTransport((method: "GET" | "POST", url: string, options: any) => Zotero.HTTP.request(method, url, options));
});

after(function () {
  restoreTransport?.();
});
