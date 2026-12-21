import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LintRunner } from "../runner";
import { RuleExecution } from "./execution";
import { BatchPersistence } from "./persistence";
import { RunnerState } from "./state";

describe("runner module boundaries", () => {
  it("keeps the coordinator and each domain module within 360 lines", () => {
    const files = ["src/services/lint/runner.ts", ...readdirSync("src/services/lint/runner").filter(name => name.endsWith(".ts")).map(name => `src/services/lint/runner/${name}`)];
    for (const file of files)
      expect(readFileSync(file, "utf8").trimEnd().split(/\r?\n/).length, file).toBeLessThanOrEqual(360);
  });

  it("does not shadow methods across the runner layers", () => {
    const methods = new Set<string>();
    for (const layer of [RunnerState, RuleExecution, BatchPersistence, LintRunner]) {
      for (const name of Object.getOwnPropertyNames(layer.prototype).filter(name => name !== "constructor")) {
        expect(methods.has(name), `${layer.name}.${name}`).toBe(false);
        methods.add(name);
      }
    }
  });

  it("assigns every template section to one task without nested disclosure controls", () => {
    const template = readFileSync("addon/content/preferences.xhtml", "utf8");
    const groups = template.match(/^ {2}<groupbox\b[^>]*>/gm)!;
    expect(groups.filter(group => group.includes("data-task=\"rules\""))).toHaveLength(11);
    expect(groups[0]).toContain("data-task=\"overview\"");
    for (const group of groups)
      expect(group).toMatch(/data-task="(?:overview|rules|authors|online|journals|maintenance|duplicates|timeline|tools)"/);
    expect(template).not.toContain("<html:details");
  });
});
