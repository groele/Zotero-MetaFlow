import type { TagElementProps } from "zotero-plugin-toolkit";
import type { MetadataDecision, ReviewProposal } from "../../../services/metadata/review-policy";
import { formatDiffValue } from "../../../services/lint/report-diff";
import { getString } from "../../../utils/locale";
import { cell, fieldLabel } from "./dialog";
import { useReviewPanel } from "./panel";

export const MAX_INTERACTIVE_REVIEW_ITEMS = 15;

export async function reviewMetadataProposals(
  proposals: ReviewProposal[],
  defaults: MetadataDecision[],
  signal?: AbortSignal,
): Promise<MetadataDecision[] | false> {
  const defaultByItem = new Map(defaults.map(decision => [decision.proposal.itemID, decision]));
  const actionable = proposals.filter((proposal) => {
    const decision = defaultByItem.get(proposal.itemID);
    return Boolean(decision && proposal.changes.length > 0 && !proposal.blocked);
  });
  if (!actionable.length)
    return defaults;

  const selectedFieldsByItem = new Map<number, Set<string>>();
  const acknowledgedByItem = new Map<number, boolean>();
  for (const proposal of actionable) {
    const decision = defaultByItem.get(proposal.itemID)!;
    selectedFieldsByItem.set(proposal.itemID, new Set(decision.fields));
    acknowledgedByItem.set(proposal.itemID, decision.acknowledged);
  }

  let applied = false;
  const { dialog, openAndWaitClose } = useReviewPanel(signal);

  const totalChanges = actionable.reduce((sum, p) => sum + p.changes.length, 0);
  const updateApplyButton = (doc: Document | null) => {
    const applyBtn = doc?.getElementById("metaref-metadata-review-apply") as HTMLButtonElement | null;
    if (!applyBtn)
      return;
    let count = 0;
    for (const proposal of actionable) {
      const fields = selectedFieldsByItem.get(proposal.itemID);
      if (fields && fields.size > 0 && (!proposal.conflicts.length || acknowledgedByItem.get(proposal.itemID)))
        count += fields.size;
    }
    applyBtn.disabled = count === 0;
  };

  const cards: TagElementProps[] = actionable.map((proposal) => {
    const chosen = selectedFieldsByItem.get(proposal.itemID)!;
    const title = String(proposal.original.title || proposal.candidate.title || `#${proposal.itemID}`);
    const conflictBlock: TagElementProps[] = proposal.conflicts.length
      ? [{
          tag: "label",
          styles: { display: "flex", alignItems: "center", gap: "6px", margin: "6px 0", color: "var(--accent-orange, #d97706)", fontWeight: "600" },
          children: [
            {
              tag: "input",
              attributes: { type: "checkbox" },
              properties: {
                checked: Boolean(acknowledgedByItem.get(proposal.itemID)),
                onchange: (event: Event) => {
                  const target = event.target as HTMLInputElement;
                  acknowledgedByItem.set(proposal.itemID, target.checked);
                  updateApplyButton(target.ownerDocument);
                },
              },
            },
            {
              tag: "span",
              properties: {
                textContent: getString("review-panel-confirm-conflict", { args: { fields: proposal.conflicts.join(", ") } }),
              },
            },
          ],
        }]
      : [];

    return {
      tag: "div",
      attributes: { "data-review-item": String(proposal.itemID) },
      styles: {
        border: "1px solid var(--fill-quinary)",
        borderRadius: "8px",
        padding: "10px",
        marginBottom: "10px",
      },
      children: [
        {
          tag: "div",
          styles: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "8px", marginBottom: "6px" },
          children: [
            { tag: "strong", properties: { textContent: title }, styles: { fontSize: "13px" } },
            { tag: "small", properties: { textContent: proposal.source }, styles: { opacity: "0.75", flexShrink: "0" } },
          ],
        },
        ...conflictBlock,
        {
          tag: "table",
          styles: { width: "100%", tableLayout: "fixed", borderCollapse: "collapse", fontSize: "12px" },
          children: [
            {
              tag: "thead",
              children: [{
                tag: "tr",
                children: [
                  cell(getString("review-adopt"), true),
                  cell(getString("review-field"), true),
                  cell(getString("report-diff-before"), true),
                  cell(getString("report-diff-after"), true),
                ],
              }],
            },
            {
              tag: "tbody",
              children: proposal.changes.map(change => ({
                tag: "tr",
                children: [
                  {
                    tag: "td",
                    styles: { padding: "6px", borderBottom: "1px solid var(--fill-quinary)", width: "44px" },
                    children: [{
                      tag: "input",
                      attributes: { "type": "checkbox", "aria-label": fieldLabel(change.field) },
                      properties: {
                        className: "metaref-review-field-toggle",
                        checked: chosen.has(change.field),
                        onchange: (event: Event) => {
                          const input = event.target as HTMLInputElement;
                          if (input.checked)
                            chosen.add(change.field);
                          else
                            chosen.delete(change.field);
                          updateApplyButton(input.ownerDocument);
                        },
                      },
                    }],
                  },
                  cell(fieldLabel(change.field)),
                  cell(formatDiffValue(change.before)),
                  cell(formatDiffValue(change.after)),
                ],
              })),
            },
          ],
        },
      ],
    };
  });

  dialog.addCell(0, 0, {
    tag: "div",
    properties: { id: "metaref-metadata-preapply-review" },
    children: [
      {
        tag: "p",
        styles: { margin: "0 0 10px" },
        properties: {
          textContent: getString("review-panel-summary", { args: { items: actionable.length, changes: totalChanges } }),
        },
      },
      ...cards,
    ],
  });

  dialog.addButton(getString("review-panel-apply"), "metaref-metadata-review-apply", {
    callback: () => {
      applied = true;
    },
  });
  dialog.addButton(getString("review-cancel"), "metaref-review-cancel");

  await openAndWaitClose(getString("review-panel-heading"));
  if (!applied)
    return false;

  const updated: MetadataDecision[] = [];
  for (const decision of defaults) {
    const chosen = selectedFieldsByItem.get(decision.proposal.itemID);
    if (!chosen) {
      updated.push(decision);
      continue;
    }
    if (chosen.size === 0)
      continue;
    updated.push({
      ...decision,
      fields: new Set(chosen),
      acknowledged: acknowledgedByItem.get(decision.proposal.itemID) ?? decision.acknowledged,
    });
  }
  return updated;
}
