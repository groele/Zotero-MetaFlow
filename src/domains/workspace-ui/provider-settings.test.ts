import { afterEach, describe, expect, it, vi } from "vitest";
import { setupProviderAndPreprintSettings } from "./provider-settings";

const s2Mocks = vi.hoisted(() => ({
  testSemanticScholarConnection: vi.fn(async () => ({ ok: true, status: 200 })),
}));

vi.mock("../../services/metadata/tool-update-metadata/services/semantic-scholar-service", () => s2Mocks);
vi.mock("../../utils/locale", () => ({
  getString: (id: string, opts?: any) => (opts?.args?.reason ? `${id}:${opts.args.reason}` : id),
}));

const prefsMap = new Map<string, unknown>([
  ["workflow.preprintUpgradeMode", "related"],
]);

vi.mock("../../services/preferences/prefs", () => ({
  getPref: (key: string, fallback?: unknown) => (prefsMap.has(key) ? prefsMap.get(key) : fallback),
  setPref: (key: string, value: unknown) => {
    prefsMap.set(key, value);
  },
}));

describe("provider-settings", () => {
  afterEach(() => {
    prefsMap.set("workflow.preprintUpgradeMode", "related");
    s2Mocks.testSemanticScholarConnection.mockReset();
    s2Mocks.testSemanticScholarConnection.mockResolvedValue({ ok: true, status: 200 });
  });

  it("wires preprintUpgradeMode select and S2 connection test button", async () => {
    const handlers = new Map<string, Array<() => void>>();
    const listen = (target: any, type: string, fn: () => void) => {
      const key = `${target.id}:${type}`;
      handlers.set(key, [...(handlers.get(key) ?? []), fn]);
    };
    const preprintSelect = { id: "metaref-preprint-mode-select", value: "related" } as any;
    const s2Btn = { id: "metaref-s2-test-btn", disabled: false } as any;
    const s2Status = { id: "metaref-s2-test-status", textContent: "" } as any;
    const tokenInput = { value: "test-s2-key" } as any;
    const pane = {
      querySelector: (sel: string) => {
        if (sel === "#metaref-preprint-mode-select")
          return preprintSelect;
        if (sel === "#metaref-s2-test-btn")
          return s2Btn;
        if (sel === "#metaref-s2-test-status")
          return s2Status;
        if (sel.includes("semanticScholarToken"))
          return tokenInput;
        return null;
      },
    } as unknown as Element;

    const handle = setupProviderAndPreprintSettings(pane, listen);
    preprintSelect.value = "in-place";
    for (const fn of handlers.get("metaref-preprint-mode-select:change") ?? [])
      fn();
    expect(prefsMap.get("workflow.preprintUpgradeMode")).toBe("in-place");

    prefsMap.set("workflow.preprintUpgradeMode", "related");
    handle.sync();
    expect(preprintSelect.value).toBe("related");

    for (const fn of handlers.get("metaref-s2-test-btn:command") ?? [])
      fn();
    await vi.waitFor(() => expect(s2Btn.disabled).toBe(false));
    expect(s2Mocks.testSemanticScholarConnection).toHaveBeenCalledWith("test-s2-key");
    expect(s2Status.textContent).toBe("metadata-s2-test-ok");
  });
});
