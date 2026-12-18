import type { StoredTimelineEntry } from "./store";
import { expect, it } from "vitest";
import { dashboardData } from "./dashboard-data";
import { journalPublishers, publisherEvidence } from "./publishers";

function entry(key: string, journalTitle: string, day = 2): StoredTimelineEntry {
  return {
    key,
    itemKey: key,
    libraryID: 1,
    journalTitle,
    manual: { received: "2025-01-01", accepted: `2025-01-${String(day).padStart(2, "0")}`, updatedAt: 1 },
  };
}

it("uses ISSN, then publisher, aliases, and DOI hints without matching arbitrary title substrings", () => {
  const item = { ...entry("a", "Adv. Funct. Mater."), doi: "10.1103/test" };
  expect(publisherEvidence({ ...item, publishing: { issn: "1936086X", publisher: "Elsevier BV" } }).id).toBe("acs");
  expect(publisherEvidence({ ...item, publishing: { publisher: "Elsevier BV" } }).id).toBe("elsevier");
  expect(publisherEvidence(item).id).toBe("wiley");
  expect(publisherEvidence({ ...item, journalTitle: "Other" }).id).toBe("aps");
  expect(publisherEvidence(entry("b", "Nature and Science of Sleep")).id).toBe("unknown");
  expect(publisherEvidence(entry("c", "The Journal of Physical Chemistry Letters")).id).toBe("acs");
});

it("puts conflicting equally strong publisher evidence into the unidentified group", () => {
  const rows = ["Wiley", "Elsevier"].map(publisher => ({
    journal: "journal",
    entry: { ...entry(publisher, "Journal"), publishing: { publisher } },
  }));
  expect(journalPublishers(rows).get("journal")).toBe("publisher:unknown");
  expect(journalPublishers(rows.reverse()).get("journal")).toBe("publisher:unknown");
});

it("pools distinct valid papers and retains the period and library boundaries", () => {
  const a = { ...entry("a", "ACS Nano", 2), doi: "10.1021/one" };
  const rows = [a, { ...a, itemKey: "copy" }, entry("b", "ACS Nano", 3), entry("c", "ACS Nano", 4), entry("d", "Nano Letters", 30), entry("e", "Small"), { ...a, libraryID: 2, doi: "10.1021/two" }, { ...entry("f", "Nano Letters"), manual: { received: "2025-01-01", updatedAt: 1 } }];
  const m = dashboardData(rows, 1, "publisher:acs", "2025");
  expect(m.cycle.median).toBe(2.5);
  expect(m.publisherStats.find(g => g.name === "publisher:acs")).toMatchObject({ n: 4, total: 5, median: 2.5 });
  expect(m.rows).toHaveLength(5);
  expect(m.overall.total).toBe(6);
  expect(dashboardData(rows, 1, "publisher:acs", "2024").rows).toHaveLength(0);
  expect(dashboardData(rows, 1, "acs nano").rows).toHaveLength(3);
});
