import { expect, it, vi } from "vitest";
import { fetchOnlineTimelineDates } from "./online-dates";

vi.mock("../network/http", () => ({
  requestServiceGET: async () => ({
    message: {
      "accepted": { "date-parts": [[2024, 2, 29]] },
      "published-online": { "date-parts": [[2024, 2, 31]] },
      "published-print": { "date-parts": [[1899, 12, 31]] },
      "published": { "date-parts": [[2024]] },
      "assertion": [{ name: "custom", label: "Received", value: "2023-12-03" }],
    },
  }),
  parseResponseJSON: (value: unknown) => value,
}));

it("uses labelled assertions and complete valid calendar dates only", async () => {
  const dates = await fetchOnlineTimelineDates("10.1234/example");
  expect(dates.received?.date).toBe("2023-12-03");
  expect(dates.accepted?.date).toBe("2024-02-29");
  expect(dates.online).toBeUndefined();
  expect(dates.published).toBeUndefined();
});
