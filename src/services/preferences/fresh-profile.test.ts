import { expect, it } from "vitest";
import { config } from "../../../package.json";
import { DEFAULT_PREFS } from "./preference-defaults";

it("isolates settings from the previous namespace", () => {
  expect(config.prefsPrefix).toBe("extensions.zotero.metaflow");
  expect(DEFAULT_PREFS).not.toHaveProperty("integration.greenfrogMigrated");
});

it("does not opt fresh profiles into network queries on import or navigation", () => {
  for (const key of ["insights.queryOnNavigation", "metadata.autoUpdateOnAdded", "easyscholar.autoUpdateOnAdded"] as const)
    expect(DEFAULT_PREFS[key]).toBe(false);
});

it("enables local processing without implicit merging or Extra writes", () => {
  expect(DEFAULT_PREFS["workflow.formatOnAdded"]).toBe(true);
  expect(DEFAULT_PREFS["duplicates.defaultAction"]).toBe("cancel");
  expect(DEFAULT_PREFS["easyscholar.writeToExtra"]).toBe(false);
});
