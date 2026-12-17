import type { LintEnginePort } from "../kernel/domain-ports";
import type { SubsystemId } from "../services/preferences/subsystems";
import { resolveAddonHost, resolveZoteroHost } from "../kernel/host-globals";
import { Rules } from "../rule-catalog";
import { getPref } from "../services/preferences/prefs";
import { getRuleSubsystem, isSubsystemEnabled } from "../services/preferences/subsystems";

export type ApiItemTarget = Zotero.Item | readonly Zotero.Item[] | number | readonly number[] | "item" | "collection";

export interface ApiRunOptions {
  automatic?: boolean;
  review?: boolean;
  core?: boolean;
}

export interface ApiRuleDescriptor {
  id: string;
  category: "rule" | "tool";
  scope: string;
  subsystem: SubsystemId;
  subsystemEnabled: boolean;
  prefEnabled: boolean;
}

export function getLintPort(): LintEnginePort | undefined {
  return resolveAddonHost()?.kernel?.ports?.get?.("lint-engine");
}

export async function resolveTargetItems(target?: ApiItemTarget): Promise<Zotero.Item[] | "item" | "collection"> {
  if (target === undefined || target === "item" || target === "collection")
    return target ?? "item";

  if (typeof target === "number") {
    const zotero = resolveZoteroHost();
    const item = typeof zotero?.Items?.getAsync === "function"
      ? await zotero.Items.getAsync(target)
      : zotero?.Items?.get?.(target);
    return item ? [item] : [];
  }

  if (Array.isArray(target)) {
    const out: Zotero.Item[] = [];
    const zotero = resolveZoteroHost();
    for (const entry of target) {
      if (typeof entry === "number") {
        const item = typeof zotero?.Items?.getAsync === "function"
          ? await zotero.Items.getAsync(entry)
          : zotero?.Items?.get?.(entry);
        if (item)
          out.push(item);
      }
      else if (entry && typeof entry === "object") {
        out.push(entry as Zotero.Item);
      }
    }
    return out;
  }

  return [target as Zotero.Item];
}

export async function runRuleById(
  ruleIDs: string | readonly string[],
  target?: ApiItemTarget,
  options?: ApiRunOptions,
): Promise<unknown> {
  const resolved = await resolveTargetItems(target);
  const host = resolveAddonHost();
  const port = getLintPort();
  if (port?.runBatch) {
    if (Array.isArray(resolved))
      return port.runBatch(ruleIDs, resolved, options);
    return host?.hooks?.onLintInBatch
      ? host.hooks.onLintInBatch(ruleIDs as any, resolved, options)
      : port.runBatch(ruleIDs, undefined, options);
  }
  if (host?.hooks?.onLintInBatch)
    return host.hooks.onLintInBatch(ruleIDs as any, resolved as any, options);
  throw new Error("MetaFlow lint engine is not initialized.");
}

export function listRegisteredRules(filter?: {
  category?: "rule" | "tool";
  subsystem?: SubsystemId;
}): ApiRuleDescriptor[] {
  const out: ApiRuleDescriptor[] = [];
  for (const rule of Rules.getAll()) {
    const category = rule.category ?? "rule";
    const subsystem = getRuleSubsystem(rule.id) ?? "normalization";
    if (filter?.category && category !== filter.category)
      continue;
    if (filter?.subsystem && subsystem !== filter.subsystem)
      continue;
    out.push({
      id: rule.id,
      category,
      scope: rule.scope,
      subsystem,
      subsystemEnabled: isSubsystemEnabled(subsystem),
      prefEnabled: category === "rule" ? Boolean(getPref(`rule.${rule.id}` as any, true)) : true,
    });
  }
  return out;
}
