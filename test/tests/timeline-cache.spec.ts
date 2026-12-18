import { assert } from "chai";
import { backupLegacyTimeline, decodeTimelineDocument, encodeTimelineDocument, fileStamp } from "../../src/services/publication-timeline/timeline-document";

describe("publication timeline cache upgrade", function () {
  it("backs up legacy bytes once and reopens both generations with manual dates intact", async function () {
    const path = PathUtils.join(Zotero.getTempDirectory().path, `timeline-${Zotero.Utilities.randomString(16)}.json`);
    const key = "1:TESTABCD";
    const record = { key, libraryID: 1, itemKey: "TESTABCD", manual: { received: "2024-02-29", updatedAt: 1 } };
    await IOUtils.writeJSON(path, { version: 1, entries: { [key]: record } });
    const digest = await IOUtils.computeHexDigest(path, "sha256");
    const backup = `${path}.v1-${digest}.bak`;
    try {
      const before = await fileStamp(path);
      const entries = decodeTimelineDocument(await IOUtils.readJSON(path));
      await backupLegacyTimeline(path);
      await backupLegacyTimeline(path);
      const current = entries.get(key)!;
      current.publishing = { issn: "1936-0851", publisher: "American Chemical Society" };
      await IOUtils.writeUTF8(path, encodeTimelineDocument(entries), { tmpPath: `${path}.tmp` });
      assert.notEqual(await fileStamp(path), before);
      assert.equal(await IOUtils.computeHexDigest(backup, "sha256"), digest);
      assert.deepEqual(decodeTimelineDocument(await IOUtils.readJSON(backup)).get(key), record);
      assert.deepEqual(decodeTimelineDocument(await IOUtils.readJSON(path)).get(key), current);
    }
    finally {
      await IOUtils.remove(path, { ignoreAbsent: true });
      await IOUtils.remove(backup, { ignoreAbsent: true });
    }
  });
});
