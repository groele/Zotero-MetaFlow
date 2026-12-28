import type { ApplyContext } from "../lint/rule-base";
import type { ReviewProposal } from "./review-policy";
import type { ReviewOptions } from "./review-rules";
import { afterEach, expect, it, vi } from "vitest";
import * as inspector from "./metadata-inspector";
import * as preprints from "./preprint-status";
import * as apply from "./review-apply";
import * as policy from "./review-policy";
import { reviewRule } from "./review-rules";
import * as ids from "./tool-update-metadata/identifiers";
import * as summaries from "./tool-update-metadata/tldr";

vi.mock("../../utils/locale", () => ({ getString: (key: string) => key }));

afterEach(() => {
  vi.restoreAllMocks();
});

it("avoids only an identical failed paper request during this review", async () => {
  const item = { id: 1, itemType: "journalArticle" } as Zotero.Item;
  const DOI = "10.1234/Example";
  const proposal: ReviewProposal = {
    itemID: 1,
    identifier: { kind: "DOI", value: DOI, source: "test" },
    original: { DOI },
    candidate: { DOI },
    source: "test",
    blocked: false,
    conflicts: [],
    changes: [],
    unavailableSemanticScholarDOI: DOI.toLowerCase(),
  };
  const selection = { proposal, fields: new Set<string>(), acknowledged: true, action: "update" as const };
  const options: ReviewOptions = { selections: [selection], selectionsByItem: new Map([[1, selection]]), failures: new Map(), failureCodes: new Map() };
  vi.spyOn(apply, "applyReviewedMetadata").mockImplementation(() => {});
  const extract = vi.spyOn(ids, "extractIdentifiers").mockReturnValue({ DOI });
  const summary = vi.spyOn(summaries, "backfillItemTLDR").mockResolvedValue(false);
  const rule = reviewRule(false);
  const run = () => rule.apply({ item, options, report: vi.fn() } as unknown as ApplyContext<ReviewOptions>);
  await run();
  expect(summary).not.toHaveBeenCalled();
  extract.mockReturnValueOnce({ DOI, SemanticScholarID: "alternate" });
  await run();
  expect(summary).toHaveBeenCalledOnce();
  extract.mockReturnValueOnce({ DOI: "10.1234/other" });
  await run();
  expect(summary).toHaveBeenCalledTimes(2);
  delete proposal.unavailableSemanticScholarDOI;
  await run();
  expect(summary).toHaveBeenCalledTimes(3);
});

it("reuses the originating review and recomputes independent conflicts and changes for a shared DOI", async () => {
  const DOI = "10.1234/example";
  const paper = (id: number, title: string, pages: string) => ({
    itemType: "journalArticle",
    id,
    toJSON: () => ({ DOI, title, pages }),
    getDisplayTitle: () => title,
  }) as unknown as Zotero.Item;
  const first = paper(1, "Optical spectra in thin films", "");
  const second = paper(2, "Completely unrelated subject", "184");
  vi.spyOn(inspector, "discoverIdentifiers").mockResolvedValue([{ kind: "DOI", value: DOI, source: "test" }]);
  const check = vi.spyOn(preprints, "isUnconvertedArxivPreprint");
  const compare = vi.spyOn(policy, "identityConflicts");
  const inspect = vi.spyOn(inspector, "inspectMetadata").mockImplementation(async (item, identifier, original) => {
    const candidate = { ...original, pages: "184" };
    return {
      itemID: item.id,
      identifier,
      original,
      candidate,
      source: "fixture",
      blocked: false,
      conflicts: policy.identityConflicts(original, candidate),
      changes: policy.reviewChanges(original, candidate),
    };
  });
  let seen: ReviewProposal[] = [];
  const rule = reviewRule(false, undefined, true, {
    selectProposals: async (proposals, defaults) => {
      seen = proposals;
      return defaults;
    },
  });
  await rule.prepare!({ items: [first, second], debug: () => {} });
  expect(inspect).toHaveBeenCalledTimes(1);
  expect(compare).toHaveBeenCalledTimes(2);
  expect(check).not.toHaveBeenCalled();
  expect(seen[0]).toMatchObject({ itemID: 1, conflicts: [], changes: [{ field: "pages", before: "", after: "184" }] });
  expect(seen[1]).toMatchObject({ itemID: 2, conflicts: ["title"], changes: [{ field: "title" }] });
});
