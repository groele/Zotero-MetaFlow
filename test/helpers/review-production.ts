import { assert } from "chai";
import { config } from "../../package.json";

const plugin = () => (Zotero as any)[config.addonInstance];
const key = `${config.prefsPrefix}.cache.customDirectory`;
const selected = () => String(Zotero.Prefs.get(key, true) || "");
async function until(ready: () => boolean, message: string) {
  for (let i = 0; i < 400 && !ready(); i++)
    await Zotero.Promise.delay(25);
  assert.isTrue(ready(), message);
}

describe("production installer review", function () {
  this.timeout(60_000);
  it("runs the production code and migrates via Preferences including cancellation, conflicts and reset", async () => {
    assert.isUndefined(plugin().api.testing);
    assert.equal(selected(), "");
    const entry = (Zotero.PreferencePanes as any).pluginPanes.find((pane: any) => pane.pluginID === config.addonID);
    const win = Zotero.Utilities.Internal.openPreferences(entry.id)! as Window & typeof globalThis;
    const picker = plugin().data.ztoolkit.FilePicker.prototype;
    const original = picker.open;
    const root = await IOUtils.createUniqueDirectory((Zotero as any).Profile.dir, "MetaFlow 缓存复核");
    const source = plugin().api.cache.runtimeData.cacheDirectory();
    const dest = PathUtils.join(root, "正常 目录", "一级");
    const history = (p: string) => PathUtils.join(p, "operation-history.json");
    const hash = (p: string) => IOUtils.computeHexDigest(history(p), "sha256");
    try {
      await until(() => !!win.document.querySelector("#metaref-cache-directory-status"), "cache UI ready");
      const row = win.document.querySelector("#metaref-cache-directory-row")!;
      const choose = async (location?: string) => {
        let calls = 0;
        picker.open = async () => {
          calls++;
          return location;
        };
        const button = row.querySelector("#metaref-cache-choose-directory")!;
        button.dispatchEvent(new win.Event("command", { bubbles: true }));
        button.dispatchEvent(new win.Event("command", { bubbles: true }));
        await until(() => !row.hasAttribute("data-busy"), "cache operation completed");
        assert.equal(calls, 1);
      };
      await choose();
      assert.equal(selected(), "");
      const conflict = PathUtils.join(root, "conflict");
      await IOUtils.makeDirectory(conflict);
      await IOUtils.writeJSON(history(conflict), { version: 1, runs: [{ id: "keep" }] });
      const keep = await hash(conflict);
      await choose(conflict);
      assert.equal(selected(), "");
      assert.equal(await hash(conflict), keep);
      const junction = Zotero.Prefs.get("metaref.test.cacheJunction", true);
      if (Zotero.isWin || junction) {
        assert.isString(junction);
        assert.isNotEmpty(junction);
        for (const candidate of [String(junction), PathUtils.join(String(junction), "child")]) {
          await choose(candidate);
          assert.equal(selected(), "");
          assert.isEmpty(await IOUtils.getChildren(String(junction)));
        }
      }
      await plugin().api.cache.runtimeData.flush();
      assert.isTrue(await IOUtils.exists(history(source)));
      const prior = await hash(source);
      await IOUtils.makeDirectory(dest, { createAncestors: true });
      await choose(dest);
      assert.equal(selected(), dest, row.textContent || "directory did not switch");
      assert.equal(plugin().api.cache.runtimeData.cacheDirectory(), dest);
      assert.equal(await hash(source), prior);
      assert.equal(await hash(dest), prior);
      const audit = await IOUtils.readJSON(PathUtils.join(dest, "cache-audit.json"));
      assert.isTrue(audit.events.some((e: any) => e.action === "directory-changed"));
      row.querySelector("[data-reset-path='true']")!.dispatchEvent(new win.Event("command", { bubbles: true }));
      await until(() => !selected() && (row.querySelector("input") as HTMLInputElement).value.includes("metaflow-data"), "default restored");
      assert.equal(plugin().api.cache.runtimeData.cacheDirectory(), source);
      assert.equal(await hash(source), prior);
      assert.equal(await hash(dest), prior);
    }
    finally {
      picker.open = original;
      win.close();
    }
  });

  it("agrees with Zotero native groups for DOI, ISBN and title, ignores trash and leaves the database unchanged", async () => {
    assert.isUndefined(plugin().api.testing);
    const libraryID = Zotero.Libraries.userLibraryID;
    const ids: number[] = [];
    const auto = `${config.prefsPrefix}.lint.onAdded`;
    const prev = Zotero.Prefs.get(auto, true);
    Zotero.Prefs.set(auto, false, true);
    const create = async (title: string, doi = "", isbn = "", deleted = false) => {
      const item = new Zotero.Item(isbn ? "book" : "journalArticle");
      item.setField("title", title);
      if (doi)
        item.setField("DOI", doi);
      if (isbn)
        item.setField("ISBN", isbn);
      item.deleted = deleted;
      await item.saveTx();
      ids.push(item.id);
    };
    try {
      await create("Group A", "10.1234/META94");
      await create("Group B", "10.1234/meta94");
      await create("Group C", "", "9780306406157");
      await create("Group D", "", "0306406152");
      await create("光谱缓存复测 2026");
      await create("光谱缓存复测 2026");
      await create("Group E", "10.1234/META94", "", true);
      await create("A unique unrelated title");
      const count = () => Zotero.DB.valueQueryAsync("SELECT COUNT(*) FROM sqlite_temp_master WHERE name LIKE ?", ["tmpDuplicates_%"]);
      const before = await count();
      const groups = async () => (await plugin().api.duplicates.planNative(libraryID)).groups.map((g: { ids: number[] }) => g.ids.filter(id => ids.includes(id)).sort((a, b) => a - b).join(",")).filter(Boolean).sort();
      const actual = await groups();
      assert.deepEqual(await groups(), actual);
      assert.equal(await count(), before);
      const detector = new (Zotero as any).Duplicates(libraryID);
      const search = await detector.getSearchObject();
      const members = await search.search();
      const reference = new Set<string>();
      for (const id of members.filter((id: number) => ids.includes(id))) {
        const group = detector.getSetItemsByItemID(id).sort((a: number, b: number) => a - b);
        reference.add(group.join(","));
      }
      assert.deepEqual(actual, [...reference].sort());
      // Zotero 11 canonicalizes ISBN-10 and ISBN-13. The 10.0 host does not.
      const expected = Number.parseInt(Zotero.version, 10) >= 11 ? [0, 2, 4] : [0, 4];
      assert.deepEqual(actual, expected.map(i => ids.slice(i, i + 2).join(",")).sort());
    }
    finally {
      for (const id of ids.reverse()) {
        const saved = await Zotero.Items.getAsync(id);
        if (saved)
          await saved.eraseTx();
      }
      if (prev === undefined)
        Zotero.Prefs.clear(auto, true);
      else
        Zotero.Prefs.set(auto, prev as boolean, true);
    }
  });
});
