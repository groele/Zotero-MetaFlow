import { afterEach, expect, it, vi } from "vitest";
import { extractTLDRFromItem } from "./tldr-content";

afterEach(() => vi.unstubAllGlobals());

it("refreshes unsynced TLDR edits of equal length and reads the note only once per lookup", () => {
  let summary = "Version A";
  const getNote = vi.fn(() => `<div data-metaflow-tldr="true"><blockquote>${summary}</blockquote></div>`);
  vi.stubGlobal("Zotero", { Items: { get: () => ({ version: 0, getNote }) } });
  const item = { getNotes: () => [100] } as unknown as Zotero.Item;
  expect(extractTLDRFromItem(item)).toBe("Version A");
  summary = "Version B";
  expect(extractTLDRFromItem(item)).toBe("Version B");
  expect(getNote).toHaveBeenCalledTimes(2);
});
