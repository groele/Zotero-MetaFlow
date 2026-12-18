import { describe, expect, it, vi } from "vitest";
import { calendarParts } from "./submission-patterns";
import { dashboardData } from "../../services/publication-timeline/dashboard-data";
import { summaryImage } from "./analysis-export";

vi.mock("../../services/publication-timeline/timeline-view", () => ({
  t: (key: string) => key.endsWith("-labels")
    ? Array.from({ length: key.startsWith("months") ? 12 : 7 }, (_, i) => String(i + 1)).join("|")
    : key,
}));

describe("submission overview", () => {
  it("groups by Gregorian month and Monday-first weekday without timezone shifts", () => {
    expect(calendarParts("2024-05-06")).toEqual({ year: 2024, day: 0, month: 4 });
    expect(calendarParts("2024-03-03")?.day).toBe(6);
    expect(calendarParts("2025-02-29")).toBeUndefined();
    expect(calendarParts("2025-02")).toBeUndefined();
  });
  it("draws 12 months and 7 weekdays in a 2x PNG without a calendar grid", () => {
    const ctx = { scale: vi.fn(), fillRect: vi.fn(), fillText: vi.fn() };
    const canvas = { width: 0, height: 0, getContext: () => ctx, toDataURL: vi.fn(() => "png") };
    const owner = { document: { createElementNS: () => canvas } } as unknown as Window;
    const model = dashboardData([], 1);
    expect(summaryImage(owner, model, "Journal", "2024")).toBe("png");
    expect(canvas).toMatchObject({ width: 2160, height: 1520 });
    expect(canvas.toDataURL).toHaveBeenCalledWith("image/png");
    expect(ctx.fillRect).toHaveBeenCalledTimes(4 + model.distribution.length + 12 + 7);
  });
});
