import { getPref } from "./prefs";

export type SubsystemId = "normalization" | "enrichment" | "journals" | "duplicates" | "timeline" | "authors" | "tools";

export const SUBSYSTEM_IDS: readonly SubsystemId[] = [
  "normalization",
  "enrichment",
  "journals",
  "duplicates",
  "timeline",
  "authors",
  "tools",
] as const;

const ruleSubsystemMap = new Map<string, SubsystemId>();

export function registerRuleSubsystems(entries: ReadonlyArray<readonly [string, SubsystemId]>): void {
  for (const [id, subsystem] of entries)
    ruleSubsystemMap.set(id, subsystem);
}

export function getRuleSubsystem(id: string): SubsystemId | undefined {
  return ruleSubsystemMap.get(id);
}

export function getRegisteredRuleSubsystems(): ReadonlyMap<string, SubsystemId> {
  return ruleSubsystemMap;
}

export function isSubsystemEnabled(subsystem: SubsystemId): boolean {
  return getPref(`subsystem.${subsystem}`, true) !== false;
}

export function subsystemAllowsRule(id: string): boolean {
  if (id === "standard")
    return isSubsystemEnabled("normalization");
  const subsystem = ruleSubsystemMap.get(id);
  return isSubsystemEnabled(subsystem ?? "normalization");
}
