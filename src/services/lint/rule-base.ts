import type { FluentMessageId } from "../../../typings/i10n";
import type { Awaitable } from "../../utils/types";
import type { ReportInfo } from "./reporter";
import { withThrottle } from "../../utils/throttle";

type Debug = (...args: any) => void;

export interface ApplyContext<Option = object> {
  item: Zotero.Item;
  /**
   * The options returned by `Rule.prepare`.
   * @default {}
   */
  options: Option;
  debug: Debug;
  report: (info: Pick<ReportInfo, "level" | "message" | "action" | "field" | "source" | "code" | "audit">) => void;
  /** Aborted when this rule exceeds its execution deadline. */
  signal?: AbortSignal;
}

export interface PrepareContext {
  items: Zotero.Item[];
  debug: Debug;
  signal?: AbortSignal;
  onProgress?: (current: number, total: number) => void;
}

interface RuleBase<Option = object> {
  /**
   * The unique ID of the rule.
   *
   * Should be kebab-case.
   */
  id: ID;
  /**
   * The name of the rule.
   *
   * @default `rule-${rule.id}`
   */
  nameKey?: FluentMessageId | string;
  /**
   * The description of the rule.
   *
   * @default `rule-${rule.id}-description`
   */
  descriptionKey?: FluentMessageId;
  /**
   * The type of the rule.
   */
  scope: "field" | "item" | "tag" | "attachment";
  /**
   * Whether the rule is a tool.
   *
   * @default "rule"
   */
  category?: "rule" | "tool";

  /**
   * Optional documentation reference slug or URL for the rule.
   */
  documentation?: string;

  /**
   * The minimum time interval (in milliseconds) between consecutive executions of this rule.
   * Used to avoid excessive API calls when running the rule continuously.
   *
   * @default 0
   */
  cooldown?: number;
  /** Maximum execution time, including throttle waits. Defaults to 60 seconds. */
  timeout?: number;
  /** Preparation deadline. Tool dialogs default to no deadline; cancellation still applies. */
  prepareTimeout?: number;

  /**
   * Handler of the rule.
   *
   * @example
   * async apply({ item, report }) {
   *   // Modify item
   *   item.setField("title", "New Title");
   *
   *   // Report error
   *   report({
   *     level: "error",
   *     message: "Title is too long"
   *   })
   * }
   */
  apply: (ctx: ApplyContext<Option>) => Awaitable<void>;

  /**
   * Get options of the rule.
   *
   * If returns false, the rule will be skipped.
   */
  prepare?: (ctx: PrepareContext) => Awaitable<Option | false>;

  /**
   * Item context menu customization (`l10nID` and `mutiltipleItems` are wired in `menu.ts`).
   */
  getItemMenu?: () => {
    /**
     * The i18n ID of the menu item.
     *
     * @default `rule-${rule.id}-menu-item`
     */
    l10nID?: FluentMessageId;

    icon?: string;

    /**
     * Whether the menu item can be applied to multiple items.
     *
     * @default true
     */
    mutiltipleItems?: boolean;

    onCommand?: () => void;
  };
}

interface RuleForRegularItem<Option = object> extends RuleBase<Option> {
  scope: "item" | "field" | "tag";
  /**
   * The target item types of the rule.
   */
  targetItemTypes?: _ZoteroTypes.Item.ItemType[];
  /**
   * The ignore item types of the rule.
   */
  ignoreItemTypes?: _ZoteroTypes.Item.ItemType[];
}

export interface RuleForRegularItemScopeItem<Option = object> extends RuleForRegularItem<Option> {
  scope: "item";
}

export interface RuleForRegularItemScopeTag<Option = object> extends RuleForRegularItem<Option> {
  scope: "tag";
}

export interface RuleForAttachment<Option = object> extends RuleBase<Option> {
  scope: "attachment";
  /**
   * Restrict attachment execution to specific MIME content types (e.g. "application/pdf").
   */
  targetContentTypes?: readonly string[];
  /**
   * Restrict attachment execution to specific Zotero link modes.
   */
  targetLinkModes?: readonly number[];
}

export interface RuleForRegularScopeField<Option = object> extends RuleForRegularItem<Option> {
  scope: "field";
  targetItemField: _ZoteroTypes.Item.ItemField | "creators";
  /**
   * Whether to include mapped fields.
   *
   * @default false
   * @see https://github.com/northword/zotero-format-metadata/issues/77
   */
  includeMappedFields?: boolean;

  /**
   * Field menus
   *
   * `undefined` means no itempane info row menu
   */
  fieldMenu?: {
    /**
     * The i18n ID of the menu item.
     *
     * @example `rule-${rule.id}-menu-field`
     */
    l10nID: Extract<FluentMessageId, `rule-${string}-menu-field`>;

    icon?: string;

    onCommand?: (ctx: _ZoteroTypes.MenuManager.ItemPaneMenuContext) => void;

    setDisabled?: (ctx: _ZoteroTypes.MenuManager.ItemPaneMenuContext) => boolean;
  };
}

export type Rule<Option = object>
  = | RuleForRegularItemScopeItem<Option>
    | RuleForRegularItemScopeTag<Option>
    | RuleForRegularScopeField<Option>
    | RuleForAttachment<Option>;

// We overide id's type to string, so that
// we can supress type error when add new rule.
type WithStringID<R> = R extends any ? Omit<R, "id"> & { id: string } : never;

export function defineRule<Options = unknown>(
  rule: WithStringID<Rule<Options>>,
): Rule<Options> {
  const apply = rule.apply;
  rule.apply = withThrottle((ctx) => {
    ctx.signal?.throwIfAborted();
    return apply(ctx);
  }, rule.cooldown ?? 0, ctx => ctx.signal);
  return rule as Rule<Options>;
}
