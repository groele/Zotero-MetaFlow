import { describe, expect, it } from "vitest";
import { ItemHistoryIndex } from "./item-history-index";
import { normalizeRuntimeRun, RUNTIME_HISTORY_TTL } from "./runtime-data-policy";

const now = Date.now();
function run(id: string, at: number, saved: boolean, libraryID = 1, key = "ABCD1234", status = "completed") {
  return normalizeRuntimeRun({ id, at, status, items: [{ libraryID, key, saved, fields: saved ? ["title"] : [], before: "sensitive" }] })!;
}
describe("per-item operation summaries", () => {
  it("keeps a prior save visible after an unrelated batch and a clean check", () => {
    const rows = [run("A", now - 20, true), run("B", now - 10, true, 1, "ZZZZ1234"), run("C", now, false)];
    const index = new ItemHistoryIndex();
    const history = index.lookup(rows, 1, "ABCD1234", now)!;
    expect(history.latest.at).toBe(now);
    expect(history.saved?.at).toBe(now - 20);
    expect(history.saved?.fields).toEqual(["title"]);
    expect(JSON.stringify(history)).not.toContain("sensitive");
    history.saved?.fields.push("extra");
    expect(index.lookup(rows, 1, "ABCD1234", now)?.saved?.fields).toEqual(["title"]);
  });

  it("separates libraries, honors expiration and invalidates on clear", () => {
    const index = new ItemHistoryIndex();
    const rows = [run("A", now - RUNTIME_HISTORY_TTL, true), run("B", now, false, 2)];
    expect(index.lookup(rows, 1, "ABCD1234", now)).toBeUndefined();
    expect(index.lookup(rows, 2, "ABCD1234", now)?.saved).toBeUndefined();
    expect(index.lookup(rows, 2, "ABCD1234", now + RUNTIME_HISTORY_TTL)).toBeUndefined();
    expect(index.lookup([], 2, "ABCD1234", now)).toBeUndefined();
  });

  it("skips interrupted and running operations, preserving explicit failure status", () => {
    const rows = ["failed", "interrupted", "running"].map((status, i) => run(`A${i}`, now + i, false, 1, "ABCD1234", status));
    expect(new ItemHistoryIndex().lookup(rows, 1, "ABCD1234", now)?.latest.status).toBe("failed");
  });
});
