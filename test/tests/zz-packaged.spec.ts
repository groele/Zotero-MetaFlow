import { assert } from "chai";
import { config, version } from "../../package.json";

describe("production XPI installation", function () {
  this.timeout(60_000);

  it("replaces the test directory with the production XPI and reads bundled reference data", async function () {
    const packagePath = Zotero.Prefs.get("metaref.test.packagePath", true) as string;
    assert.isNotEmpty(packagePath, "use pnpm test:e2e to build and retain the production package");
    const autoKey = `${config.prefsPrefix}.lint.onAdded`;
    const previous = Zotero.Prefs.get(autoKey, true);
    Zotero.Prefs.set(autoKey, false, true);
    const item = new Zotero.Item("journalArticle");
    item.setField("title", "Packaged MoS2");
    item.setField("abstractNote", "ABSTRACT\n\n Packaged   WSe\n2\n and Cu\n+\n results.");
    item.setField("publicationTitle", "Physical Review Letters");
    assert.isTrue(Zotero.ItemFields.isValidForType(Zotero.ItemFields.getID("archive"), item.itemTypeID), "journal articles support the Archive field");
    assert.isTrue(Zotero.ItemFields.isValidForType(Zotero.ItemFields.getID("archiveLocation"), item.itemTypeID), "journal articles support the Archive Location field shown as 档案编号");
    item.setField("archive", "Institutional archive");
    item.setField("archiveLocation", "Local record 42");
    item.addTag("user-topic");
    await item.saveTx();
    const crossDisciplinary = new Zotero.Item("journalArticle");
    crossDisciplinary.setField("title", "Packaged interdisciplinary test");
    crossDisciplinary.setField("publicationTitle", "Nature Communications");
    await crossDisciplinary.saveTx();
    const unmatched = new Zotero.Item("journalArticle");
    unmatched.setField("title", "Near match test");
    unmatched.setField("publicationTitle", "Nature Communications Research");
    await unmatched.saveTx();
    try {
      const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs") as any;
      const installed = await AddonManager.installTemporaryAddon(Zotero.File.pathToFile(packagePath));
      assert.equal(installed.id, config.addonID);
      assert.equal(installed.version, version);
      assert.equal(installed.name, config.addonName);
      const feed = await IOUtils.readJSON(packagePath.replace(/\.xpi$/, "-update.json")) as any;
      const update = feed.addons[config.addonID].updates.find((row: any) => row.version === version);
      const digest = await Zotero.getMainWindow().crypto.subtle.digest("SHA-512", await IOUtils.read(packagePath));
      assert.equal(update.update_hash, `sha512:${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("")}`);
      assert.include(installed.iconURL, "metaref-", "the installed package uses the MetaRef icon");
      for (let attempt = 0; attempt < 100 && !(Zotero as any)[config.addonInstance]?.data.alive; attempt++)
        await Zotero.Promise.delay(50);
      const plugin = (Zotero as any)[config.addonInstance];
      assert.isUndefined(plugin.api.testing, "production packages omit test transport overrides");
      assert.isTrue(plugin.data.alive);
      const license = await Zotero.File.getResourceAsync(installed.getResourceURI("licenses/MetaFlow-AGPL-3.0.txt").spec);
      assert.include(String(license), "GNU AFFERO GENERAL PUBLIC LICENSE");
      await plugin.hooks.onLintInBatch(["correct-title-chemical-formula", "correct-abstract-format", "require-journal-abbr", "tool-query-esi", "tool-query-nature-index"], [item, crossDisciplinary, unmatched]);
      assert.equal(item.getField("abstractNote"), "Packaged WSe2 and Cu+ results.");
      await item.reload(["itemData"], true);
      await crossDisciplinary.reload(["itemData"], true);
      await unmatched.reload(["itemData"], true);
      assert.equal(item.getField("title", false, true), "Packaged MoS<sub>2</sub>");
      assert.isNotEmpty(item.getField("journalAbbreviation"));
      assert.equal(item.getField("series"), "");
      assert.equal(item.getField("archive"), "Institutional archive");
      assert.equal(item.getField("archiveLocation"), "Local record 42");
      assert.isFalse(item.hasTag("Nature Index"));
      assert.isTrue(item.hasTag("user-topic"));
      const firstInsights = await plugin.api.journals.getInsights(item);
      assert.include(firstInsights.esi, "ESI");
      assert.isTrue(firstInsights.natureIndex);
      const interdisciplinaryInsights = await plugin.api.journals.getInsights(crossDisciplinary);
      assert.include(interdisciplinaryInsights.esi, "综合交叉学科" + "ESI");
      assert.isTrue(interdisciplinaryInsights.natureIndex);
      assert.isFalse((await plugin.api.journals.getInsights(unmatched)).natureIndex);
      assert.equal(crossDisciplinary.getField("series"), "");
      assert.equal(crossDisciplinary.getField("archive"), "");
      assert.equal(crossDisciplinary.getField("archiveLocation"), "");
      assert.equal(plugin.runner.lastResult.failed, 0);
      assert.isFalse(item.hasChanged());
      await plugin.hooks.onLintInBatch(["tool-query-nature-index"], [item]);
      await item.reload(["itemData"], true);
      assert.equal(item.getTags().filter((tag: any) => tag.tag === "Nature Index").length, 0, "index insights must not add tags");
      assert.equal(item.getField("archiveLocation"), "Local record 42", "index insights must preserve original archive information");
    }
    finally {
      await item.eraseTx();
      await crossDisciplinary.eraseTx();
      await unmatched.eraseTx();
      Zotero.Prefs.set(autoKey, previous as boolean, true);
    }
  });
});
