import { afterEach, describe, expect, it, vi } from "vitest";
import { Rules } from "../../rule-catalog";
import { getRuleSubsystem, isSubsystemEnabled, subsystemAllowsRule } from "./subsystems";

describe("explicit subsystem rule catalog", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("assigns every registered rule explicitly to one of the six subsystems", () => {
    const all = Rules.getAll();
    expect(all.length).toBeGreaterThanOrEqual(80);
    for (const rule of all)
      expect(getRuleSubsystem(rule.id)).toBeDefined();

    expect(getRuleSubsystem("require-title")).toBe("normalization");
    expect(getRuleSubsystem("correct-attachment-roles")).toBe("normalization");
    expect(getRuleSubsystem("require-doi")).toBe("enrichment");
    expect(getRuleSubsystem("tool-get-short-doi")).toBe("enrichment");
    expect(getRuleSubsystem("tool-review-metadata")).toBe("enrichment");
    expect(getRuleSubsystem("tool-update-metadata")).toBe("enrichment");
    expect(getRuleSubsystem("require-journal-abbr")).toBe("journals");
    expect(getRuleSubsystem("tool-update-easyscholar")).toBe("journals");
    expect(getRuleSubsystem("tool-query-esi")).toBe("journals");
    expect(getRuleSubsystem("tool-query-nature-index")).toBe("journals");
    expect(getRuleSubsystem("no-item-duplication")).toBe("duplicates");
    expect(getRuleSubsystem("tool-review-duplicates")).toBe("duplicates");
    expect(getRuleSubsystem("tool-extract-publication-timeline")).toBe("timeline");
    expect(getRuleSubsystem("tool-set-language")).toBe("tools");
  });

  it("enforces per-subsystem master switches cleanly", () => {
    const prefs: Record<string, boolean> = {
      "subsystem.normalization": true,
      "subsystem.enrichment": false,
      "subsystem.journals": false,
      "subsystem.duplicates": false,
      "subsystem.timeline": false,
      "subsystem.tools": false,
    };
    vi.stubGlobal("Zotero", {
      Prefs: {
        get: (name: string) => {
          const matched = Object.keys(prefs).find(k => name.endsWith(`.${k}`));
          return matched ? prefs[matched] : true;
        },
      },
    });

    expect(isSubsystemEnabled("normalization")).toBe(true);
    expect(isSubsystemEnabled("journals")).toBe(false);
    expect(isSubsystemEnabled("timeline")).toBe(false);
    expect(subsystemAllowsRule("standard")).toBe(true);
    expect(subsystemAllowsRule("require-title")).toBe(true);
    expect(subsystemAllowsRule("require-journal-abbr")).toBe(false);
    expect(subsystemAllowsRule("require-doi")).toBe(false);
    expect(subsystemAllowsRule("tool-get-short-doi")).toBe(false);
    expect(subsystemAllowsRule("tool-review-duplicates")).toBe(false);
    expect(subsystemAllowsRule("tool-extract-publication-timeline")).toBe(false);
    expect(subsystemAllowsRule("tool-set-language")).toBe(false);

    prefs["subsystem.journals"] = true;
    expect(subsystemAllowsRule("require-journal-abbr")).toBe(true);
    prefs["subsystem.timeline"] = true;
    expect(subsystemAllowsRule("tool-extract-publication-timeline")).toBe(true);
  });
});
