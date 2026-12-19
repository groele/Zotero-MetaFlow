// autocorrect-disable
import { describe, expect, it, vi } from "vitest";
import { extractTLDRFromNote, findExistingTLDRNote, saveTLDRToItem, saveTLDRToNote, upsertTLDRBlockInNoteHtml } from "./tldr";

vi.mock("../../../utils/locale", () => ({
  getString: vi.fn((key: string, options?: any) => {
    if (options?.args?.target)
      return `Saved to ${options.args.target}`;
    return key;
  }),
}));

describe("tldr note preservation", () => {
  it("never matches or deletes user reading notes that merely mention 撷论 in body text, and preserves user content appended to TLDR notes", async () => {
    let userReadingNote = "<p>第三章精读笔记：作者对传统模型的撷论非常深刻，值得后续实验参考。</p>";
    let mixedNote = "<div data-metaflow-tldr=\"true\"><blockquote>Old AI takeaway</blockquote></div><p>用户自己补充的阅读心得！</p>";
    const eraseUserNote = vi.fn();
    const eraseMixedNote = vi.fn();
    const saveMixedNote = vi.fn();

    (globalThis as any).Zotero = {
      Items: {
        get: (id: number) => {
          if (id === 301)
            return { id: 301, deleted: false, isEditable: () => true, getNote: () => userReadingNote, setNote: (v: string) => { userReadingNote = v; }, eraseTx: eraseUserNote };
          if (id === 302)
            return { id: 302, deleted: false, isEditable: () => true, getNote: () => mixedNote, setNote: (v: string) => { mixedNote = v; }, saveTx: saveMixedNote, eraseTx: eraseMixedNote };
          return null;
        },
      },
    };

    const itemWithUserNoteOnly = {
      isRegularItem: () => true,
      isEditable: () => true,
      getField: () => "",
      setField: vi.fn(),
      getNotes: () => [301],
      saveTx: vi.fn(),
    } as unknown as Zotero.Item;

    expect(findExistingTLDRNote(itemWithUserNoteOnly)).toBeNull();
    expect(extractTLDRFromNote(userReadingNote)).toBeUndefined();

    const itemWithMixed = {
      isRegularItem: () => true,
      isEditable: () => true,
      getField: () => "",
      setField: vi.fn(),
      getNotes: () => [301, 302],
      saveTx: vi.fn(),
    } as unknown as Zotero.Item;

    await saveTLDRToNote(itemWithMixed, "Updated AI takeaway");
    expect(mixedNote).toContain("Updated AI takeaway");
    expect(mixedNote).toContain("用户自己补充的阅读心得！");
    expect(userReadingNote).toBe("<p>第三章精读笔记：作者对传统模型的撷论非常深刻，值得后续实验参考。</p>");

    await saveTLDRToItem(itemWithMixed, "");
    expect(eraseMixedNote).not.toHaveBeenCalled();
    expect(eraseUserNote).not.toHaveBeenCalled();
    expect(mixedNote).toBe("<p>用户自己补充的阅读心得！</p>");
  });

  it("treats dollar replacement sequences literally when upserting TLDR blocks", () => {
    const existing = "<div data-metaflow-tldr=\"true\"><blockquote>old</blockquote></div><p>after</p>";
    const block = "<div data-metaflow-tldr=\"true\"><blockquote>Cost $& and $' and $$100</blockquote></div>";
    expect(upsertTLDRBlockInNoteHtml(existing, block)).toBe(`${block}<p>after</p>`);
  });
});
