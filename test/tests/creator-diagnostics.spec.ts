import { assert } from "chai";
import { config } from "../../package.json";

describe("local creator diagnostics in Zotero", function () {
  this.timeout(60_000);
  const plugin = () => (Zotero as any)[config.addonInstance];
  const saved = new Map<string, unknown>();
  const created: Zotero.Item[] = [];

  function pref(key: string, value: boolean) {
    const name = `${config.prefsPrefix}.${key}`;
    if (!saved.has(name))
      saved.set(name, Zotero.Prefs.get(name, true));
    Zotero.Prefs.set(name, value, true);
  }

  afterEach(async function () {
    try {
      for (const item of created.splice(0)) {
        if (item.id)
          await item.eraseTx();
      }
    }
    finally {
      for (const [key, value] of saved) {
        if (value === undefined)
          Zotero.Prefs.clear(key, true);
        else
          Zotero.Prefs.set(key, value as boolean, true);
      }
      saved.clear();
    }
  });

  it("saves a repaired title, reports missing authors once and respects both switches", async function () {
    for (const name of ["lint.onAdded", "lint.notify", "rule.no-item-duplication", "workflow.reviewDuplicatesOnCheck", "workflow.auditAttachmentsOnCheck", "workflow.extractTimelineOnCheck"])
      pref(name, false);
    pref("rule.require-creators", true);
    pref("rule.require-doi", true);
    pref("rule.no-title-trailing-dot", true);
    const item = new Zotero.Item("journalArticle");
    item.setField("title", "Local author check.");
    item.setField("DOI", "10.1234/local-author-check");
    created.push(item);
    await item.saveTx();
    const run = async () => {
      await plugin().hooks.onLintInBatch("standard", [item], { core: true });
      const result = plugin().data.lastCoreWorkflow.lastResult;
      assert.equal(result.failed, 0);
      return result.records.filter((entry: any) => entry.code === "missing-creators");
    };
    const warnings = await run();
    assert.equal(item.getField("title"), "Local author check");
    assert.lengthOf(warnings, 1);
    assert.equal(warnings[0].level, "warning");
    assert.isFunction(warnings[0].action?.callback);
    pref("rule.require-doi", false);
    assert.lengthOf(await run(), 1);
    pref("rule.require-doi", true);
    pref("rule.require-creators", false);
    assert.lengthOf(await run(), 0);
  });
});
