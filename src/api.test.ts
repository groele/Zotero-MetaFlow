import { describe, expect, it, vi } from "vitest";

import api from "./api";

const { mockGetJournalInsights } = vi.hoisted(() => ({
  mockGetJournalInsights: vi.fn().mockResolvedValue({ categories: [], esi: "", natureIndex: undefined, esiSource: "builtin", natureSource: "builtin" }),
}));

vi.mock("./services/journals/journal-insights", () => ({
  getJournalInsights: mockGetJournalInsights,
}));

describe("public addon API network boundary", () => {
  it("forces getJournalInsights to local-only unless queryAPI: true is explicitly passed", async () => {
    const item = { itemType: "journalArticle", getField: () => "" } as unknown as Zotero.Item;
    await api.getJournalInsights(item);
    expect(mockGetJournalInsights).toHaveBeenLastCalledWith(item, { queryAPI: false });

    await api.getJournalInsights(item, { queryAPI: false });
    expect(mockGetJournalInsights).toHaveBeenLastCalledWith(item, { queryAPI: false });

    await api.getJournalInsights(item, { queryAPI: true });
    expect(mockGetJournalInsights).toHaveBeenLastCalledWith(item, { queryAPI: true });
  });
});
