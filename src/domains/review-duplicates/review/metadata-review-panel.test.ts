import type { MetadataDecision, ReviewProposal } from "../../../services/metadata/review-policy";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reviewMetadataProposals } from "./metadata-review-panel";

const panelMocks = vi.hoisted(() => ({
  cells: [] as any[],
  buttons: [] as { label: string; id?: string; callback?: () => void }[],
  autoAction: "apply" as "apply" | "cancel" | "toggle-first-off",
}));

vi.mock("../../../utils/locale", () => ({ getString: (id: string) => id }));
vi.mock("./panel", () => ({
  useReviewPanel: () => {
    panelMocks.cells = [];
    panelMocks.buttons = [];
    return {
      dialog: {
        addCell(_r: number, _c: number, props: any) {
          panelMocks.cells.push(props);
        },
        addButton(label: string, id?: string, options?: { callback?: () => void }) {
          panelMocks.buttons.push({ label, id, callback: options?.callback });
        },
      },
      async openAndWaitClose() {
        if (panelMocks.autoAction === "toggle-first-off") {
          const walk = (node: any): any => {
            if (!node || typeof node !== "object")
              return undefined;
            if (node.properties?.className === "metaref-review-field-toggle")
              return node;
            for (const child of node.children || []) {
              const hit = walk(child);
              if (hit)
                return hit;
            }
            return undefined;
          };
          const checkbox = walk(panelMocks.cells[0]);
          checkbox?.properties?.onchange?.({ target: { checked: false, ownerDocument: null } });
        }
        if (panelMocks.autoAction === "apply" || panelMocks.autoAction === "toggle-first-off")
          panelMocks.buttons.find(b => b.id === "metaref-metadata-review-apply")?.callback?.();
      },
      close: vi.fn(),
    };
  },
}));

describe("reviewMetadataProposals docked pre-apply panel", () => {
  beforeEach(() => {
    vi.stubGlobal("Zotero", {
      ItemFields: { getID: () => 1, getLocalizedString: (f: string) => f },
    });
  });

  const sampleProposal: ReviewProposal = {
    itemID: 101,
    original: { title: "Old Title", volume: "" },
    candidate: { title: "New Title", volume: "15" },
    identifier: { kind: "DOI", value: "10.1000/test", source: "item" },
    source: "Crossref",
    conflicts: [],
    blocked: false,
    changes: [
      { field: "title", before: "Old Title", after: "New Title" },
      { field: "volume", before: "", after: "15" },
    ],
  };

  const sampleDefault: MetadataDecision = {
    proposal: sampleProposal,
    action: "update",
    fields: new Set(["title", "volume"]),
    acknowledged: true,
  };

  it("applies toggled subset of fields when user unchecks a field and confirms", async () => {
    panelMocks.autoAction = "toggle-first-off";
    const result = await reviewMetadataProposals([sampleProposal], [sampleDefault]);
    expect(result).not.toBe(false);
    expect((result as MetadataDecision[])[0].fields).toEqual(new Set(["volume"]));
  });

  it("returns false when user cancels review panel", async () => {
    panelMocks.autoAction = "cancel";
    const result = await reviewMetadataProposals([sampleProposal], [sampleDefault]);
    expect(result).toBe(false);
  });
});
