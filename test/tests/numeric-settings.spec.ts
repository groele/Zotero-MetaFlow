import { assert } from "chai";
import { config } from "../../package.json";

describe("numeric settings in Zotero", function () {
  this.timeout(30_000);

  it("preserves the last valid SI, time and batch settings and reflects external changes", async function () {
    const entry = (Zotero.PreferencePanes as any).pluginPanes.find((entry: any) => entry.pluginID === config.addonID);
    const win = Zotero.Utilities.Internal.openPreferences(entry.id)! as Window & typeof globalThis;
    const keys: [string, number, number][] = [
      ["lint.delayOnAdded", 100, 60_001],
      ["timeline.concurrency", 4, 5],
      ["supplementary.download.maxFiles", 20, 21],
      ["supplementary.download.maxFileMiB", 96, 101],
    ];
    try {
      for (let i = 0; i < 100 && !win.document.getElementById("metaref-concurrency-status"); i++)
        await Zotero.Promise.delay(50);
      await (win as any).Zotero_Preferences.waitForFirstPaneLoad();
      const cache = win.document.getElementById("metaref-cache-max-entries") as HTMLInputElement;
      assert.isFalse(cache.validity.stepMismatch);
      for (const [key, valid, invalid] of keys) {
        const name = `${config.prefsPrefix}.${key}`;
        const input = win.document.querySelector<HTMLInputElement>(`[preference='${name}']`)!;
        const initial = Zotero.Prefs.get(name, true) as number;
        try {
          for (const value of [valid, invalid]) {
            input.value = String(value);
            input.dispatchEvent(new win.Event("input", { bubbles: true }));
            input.dispatchEvent(new win.Event("change", { bubbles: true }));
            assert.equal(Zotero.Prefs.get(name, true), valid, key);
          }
          assert.equal(input.getAttribute("aria-invalid"), "true", key);
          input.dispatchEvent(new win.Event("blur"));
          assert.equal(input.value, String(valid), key);
        }
        finally {
          Zotero.Prefs.set(name, initial, true);
        }
        await Zotero.Promise.delay(50);
        assert.equal(input.value, String(initial), key);
      }
    }
    finally {
      win.close();
    }
  });
});
