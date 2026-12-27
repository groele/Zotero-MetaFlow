import type { DuplicateRecord } from "./duplicate-matching";
import { expect, it } from "vitest";
import { duplicatePairs } from "./duplicate-matching";
import { canMergePair } from "./duplicate-policy";
import { compatibleIdentities } from "./merge-eligibility";

function record(id: number, data: DuplicateRecord["data"]): DuplicateRecord {
  return { id, libraryID: 1, preprint: false, data: { itemType: "journalArticle", ...data } };
}

it("uses ISBN for books, with chapter-level evidence required for sections", () => {
  const a = record(1, { itemType: "bookSection", ISBN: "9780306406157", title: "Optical properties", pages: "1–10" });
  const b = record(2, { ...a.data, ISBN: "0306406152", pages: "1-10" });
  const pair = () => duplicatePairs(new Set([1]), [a, b])[0];
  expect(pair()).toMatchObject({ reason: "isbn", mergeable: true });
  b.data.pages = "331–355";
  expect(pair().mergeable).toBe(false);
  b.data.title = "Methods";
  expect(compatibleIdentities([a, b])).toBe(false);
  a.data.DOI = b.data.DOI = "10.1234/book";
  expect(canMergePair(pair(), true)).toBe(false);
});

it("blocks conflicts even if an incomplete record links both papers", () => {
  const a = record(1, { DOI: "10.1234/test", extra: "PMID: 38123456" });
  const b = record(2, { DOI: "10.1234/test" });
  const c = record(3, { DOI: "10.1234/test", extra: "PMID: 38123457" });
  expect(compatibleIdentities([a, b, c])).toBe(false);
  expect(compatibleIdentities([a, b])).toBe(true);
  expect(duplicatePairs(new Set([1]), [a, c])[0].mergeable).toBe(false);
  c.data.extra = a.data.extra;
  a.data.title = "Growth of 1T′-MoTe₂";
  c.data.title = "Growth of 1T-MoTe₂";
  expect(compatibleIdentities([a, c])).toBe(false);
  c.data.title = "Unrelated superconducting systems";
  expect(compatibleIdentities([b, a, c])).toBe(false);
  c.data.title = a.data.title;
  c.data.extra = "DOI: 10.1234/wrong";
  expect(compatibleIdentities([a, c])).toBe(false);
});

it("avoids loading preprint indicators for unrelated records on a sparse lookup", () => {
  let reads = 0;
  const records = Array.from({ length: 5000 }, (_, i) => ({
    ...record(i + 1, { DOI: `10.1234/${i === 20 ? 0 : i}` }),
    get preprint() {
      reads++;
      return false;
    },
  }));
  const pairs = duplicatePairs(new Set([1]), records);
  expect(pairs).toHaveLength(1);
  expect(reads).toBeLessThan(10);
});
