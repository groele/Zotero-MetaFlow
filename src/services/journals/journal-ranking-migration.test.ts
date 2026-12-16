import { afterEach, expect, it, vi } from "vitest";

const files = new Map<string, any>();

vi.mock("../../utils/logger", () => ({ createLogger: () => ({ warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  files.clear();
});

it("ignores legacy journal rankings, reads current data, exports JSON, and clears cleanly", async () => {
  const legacyPath = "D:/ZoteroProfile/metaflow-journal-rankings-v1.json";
  const newPath = "D:/ZoteroProfile/metaflow-data/journal-rankings.json";
  files.set(legacyPath, {
    version: 1,
    entries: {
      "journal:issn:00280836": { updatedAt: 1000, values: { jcr: "Q1", impactFactor: "50.5" }, issns: ["00280836"] },
    },
  });

  vi.stubGlobal("Zotero", { Profile: { dir: "D:/ZoteroProfile" }, Prefs: { get: () => "" } });
  vi.stubGlobal("PathUtils", { join: (...parts: string[]) => parts.join("/") });
  vi.stubGlobal("IOUtils", {
    makeDirectory: async () => {},
    exists: async (path: string) => files.has(path),
    readJSON: async (path: string) => structuredClone(files.get(path)),
    writeJSON: async (path: string, value: unknown) => { files.set(path, structuredClone(value)); },
    copy: async (src: string, dest: string) => { files.set(dest, structuredClone(files.get(src))); },
    remove: async (path: string) => { files.delete(path); },
  });

  const index = await import("./journal-ranking-index");
  await index.loadJournalRankingIndex();
  const item = { itemType: "journalArticle", getField: (k: string) => (k === "ISSN" ? "0028-0836" : "Nature") } as unknown as Zotero.Item;
  expect(index.readJournalRankingIndex(item).has("jcr")).toBe(false);
  expect(files.has(newPath)).toBe(false);
  files.set(newPath, structuredClone(files.get(legacyPath)));
  index.resetJournalRankingIndex();
  await index.loadJournalRankingIndex();
  expect(index.readJournalRankingIndex(item).get("jcr")).toBe("Q1");

  await index.flushJournalRankingIndex();
  expect(files.has(newPath)).toBe(true);
  expect(files.get(newPath).entries["journal:issn:00280836"].values.jcr).toBe("Q1");

  const exported = JSON.parse(await index.exportJournalRankingIndexJson());
  expect(exported.format).toBe("metaflow-journal-rankings");
  expect(exported.entries["journal:issn:00280836"].values.impactFactor).toBe("50.5");

  const removed = await index.clearJournalRankingIndex();
  expect(removed).toBe(1);
  expect(files.get(newPath).entries).toEqual({});
  expect(files.has(legacyPath)).toBe(true);
  expect(files.get(`${newPath}.bak`).entries).toEqual({});
  index.resetJournalRankingIndex();
  await index.loadJournalRankingIndex();
  expect(index.readJournalRankingIndex(item).has("jcr")).toBe(false);
});
