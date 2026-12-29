import type { BatchResult } from "../../../services/lint/runner";
import { expect, it, vi } from "vitest";
import { applyJournalMessages, rememberMessages } from "./messages";

vi.mock("../../../utils/locale", () => ({ getString: (id: string) => id }));

it("caps navigation errors and reuses a key without evicting another message", () => {
  const map = new Map();
  for (let i = 0; i < 500; i++)
    rememberMessages(map, i, [{ level: "error", message: "offline" }]);
  expect(map.size).toBe(128);
  expect(map.has(0)).toBe(false);
  rememberMessages(map, 450, [{ message: "updated" }]);
  expect(map.size).toBe(128);
  expect([...map.keys()].at(-1)).toBe(450);
});

it("groups a large report in one pass while maintaining last-occurrence order and feedback selection", () => {
  const map = new Map();
  let visits = 0;
  const ids = Array.from({ length: 5000 }, (_, i) => i + 1);
  const records = ids.map(id => ({
    get itemID() {
      visits++;
      return id;
    },
    ruleID: "query-esi",
    level: "warning",
    message: `journal ${id}`,
  }));
  const result = { records: [
    ...records,
    { itemID: 1, message: "ignore", ruleID: "other", level: "info" },
    { itemID: 1, message: "second", ruleID: "query-esi", level: "error" },
  ] } as unknown as BatchResult;
  applyJournalMessages(map, [...ids, 1], result);
  expect(visits).toBe(ids.length);
  expect(map.size).toBe(128);
  expect([...map.keys()].at(-1)).toBe(1);
  expect(map.get(1)).toEqual([{ level: "warning", message: "journal 1" }, { level: "error", message: "second" }]);
  expect(map.has(4873)).toBe(false);
  expect(map.has(4874)).toBe(true);
});

it("retains completion, cancellation and explicit-clear semantics", () => {
  const map = new Map();
  applyJournalMessages(map, [1], { records: [] } as unknown as BatchResult);
  expect(map.get(1)).toEqual([{ level: "info", message: "journal-rankings-query-complete" }]);
  applyJournalMessages(map, [1], { records: [], cancelled: true } as unknown as BatchResult);
  expect(map.get(1)).toEqual([{ level: "warning", message: "journal-rankings-cancelled" }]);
  applyJournalMessages(map, [1]);
  expect(map.get(1)).toEqual([]);
});
