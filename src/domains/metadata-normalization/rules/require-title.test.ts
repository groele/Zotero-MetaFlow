import { describe, expect, it, vi } from "vitest";
import { RequireTitle } from "./require-title";

vi.mock("../../../utils/locale", () => ({ getString: (id: string) => id }));

describe("require-title", () => {
  it("reports warning when title is empty and stays silent when present", () => {
    const report = vi.fn();
    RequireTitle.apply({
      item: { getField: () => "   " } as unknown as Zotero.Item,
      options: {},
      debug: vi.fn(),
      report,
    });
    expect(report).toHaveBeenCalledExactlyOnceWith({
      level: "warning",
      code: "missing-title",
      field: "title",
      message: "rule-require-title-report-message",
    });

    const reportClean = vi.fn();
    RequireTitle.apply({
      item: { getField: () => "Valid Paper Title" } as unknown as Zotero.Item,
      options: {},
      debug: vi.fn(),
      report: reportClean,
    });
    expect(reportClean).not.toHaveBeenCalled();
  });
});
