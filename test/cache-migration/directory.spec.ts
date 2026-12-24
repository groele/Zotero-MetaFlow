import { assert } from "chai";
import { switchCacheDirectory } from "../../src/services/storage/cache-directory-migration";
import { defaultMetaFlowCacheDirectory } from "../../src/services/storage/cache-paths";

describe("directory migration in Zotero", function () {
  this.timeout(20_000);

  it("copies history and persists a migration event in the selected directory", async function () {
    const source = defaultMetaFlowCacheDirectory();
    const target = await IOUtils.createUniqueDirectory((Zotero as any).Profile.dir, "metaflow-migration-fixture");
    const pref = "extensions.zotero.metaflow.cache.customDirectory";
    const history = PathUtils.join(source, "operation-history.json");
    await IOUtils.makeDirectory(source, { ignoreExisting: true });
    await IOUtils.writeJSON(history, { version: 1, runs: [] });
    const before = await IOUtils.computeHexDigest(history, "sha256");
    try {
      const result = await switchCacheDirectory(target);
      assert.isTrue(result.auditSaved);
      assert.equal(Zotero.Prefs.get(pref, true), target);
      assert.equal(await IOUtils.computeHexDigest(PathUtils.join(target, "operation-history.json"), "sha256"), before);
      assert.equal(await IOUtils.computeHexDigest(history, "sha256"), before);
      const audit = await IOUtils.readJSON(PathUtils.join(target, "cache-audit.json"));
      assert.isTrue(audit.events.some((event: { action: string }) => event.action === "directory-changed"));
    }
    finally {
      Zotero.Prefs.clear(pref, true);
    }
  });

  it("rejects a Windows junction before writing into its target", async function () {
    const junction = Zotero.Prefs.get("metaref.test.cacheJunction", true);
    if (typeof junction !== "string" || !junction) {
      assert.isFalse(Zotero.isWin, "Windows requires the isolated test:cache-paths fixture");
      return this.skip();
    }
    const history = PathUtils.join(junction, "operation-history.json");
    const before = await IOUtils.exists(history) ? await IOUtils.computeHexDigest(history, "sha256") : undefined;
    let failure: unknown;
    try {
      await switchCacheDirectory(junction);
    }
    catch (error) {
      failure = error;
    }
    assert.instanceOf(failure, Error);
    assert.equal((failure as Error).message, "unsafe-path");
    assert.equal(await IOUtils.exists(history) ? await IOUtils.computeHexDigest(history, "sha256") : undefined, before);
  });
});
