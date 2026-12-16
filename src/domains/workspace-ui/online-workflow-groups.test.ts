import { afterEach, describe, expect, it, vi } from "vitest";
import { ONLINE_WORKFLOW_GROUPS, setupOnlineWorkflowGroupsCard } from "./online-workflow-groups";

describe("online-workflow-groups aggregate toggles", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("syncs tri-state group switches bidirectionally with underlying online prefs", () => {
    const prefs = new Map<string, boolean>([
      ["workflow.updateBibliographic", true],
      ["metadata.repairCreators", true],
      ["workflow.updateVersions", false],
      ["workflow.reviveSnapshots", true],
      ["workflow.replacePublishedPdfOnUpdate", false],
      ["workflow.downloadSupplementaryOnUpdate", false],
    ]);

    vi.stubGlobal("addon", {
      data: {
        alive: true,
        config: { addonID: "metaflow@groele", prefsPrefix: "extensions.zotero.metaflow" },
      },
    });
    vi.stubGlobal("Zotero", {
      Prefs: {
        get: (key: string) => prefs.get(key.replace("extensions.zotero.metaflow.", "")),
        set: (key: string, value: boolean) => prefs.set(key.replace("extensions.zotero.metaflow.", ""), value),
      },
    });

    const inputs = new Map<string, any>();
    const listeners = new Map<any, Map<string, ((e: Event) => void)[]>>();
    const listen = (target: any, event: string, handler: (e: Event) => void) => {
      const map = listeners.get(target) || new Map();
      const arr = map.get(event) || [];
      arr.push(handler);
      map.set(event, arr);
      listeners.set(target, map);
    };

    const childSi = { checked: false };
    const childPdf = { checked: false };
    const pane: any = {
      ownerDocument: {
        defaultView: {
          Event: class MockEvent {
            constructor(public type: string) {}
          },
        },
      },
      querySelector: (sel: string) => {
        if (sel.includes("workflow.downloadSupplementaryOnUpdate"))
          return childSi;
        if (sel.includes("workflow.replacePublishedPdfOnUpdate"))
          return childPdf;
        return null;
      },
      dispatchEvent: vi.fn(),
    };

    const card = setupOnlineWorkflowGroupsCard(
      pane,
      id => ({ id } as any),
      (id) => {
        const input: any = { id: `metaref-workflow-${id}`, checked: false, indeterminate: false };
        inputs.set(id, input);
        return input;
      },
      listen,
    );

    expect(card.id).toBe("metaref-online-workflow-groups");
    expect(inputs.size).toBe(ONLINE_WORKFLOW_GROUPS.length);

    // Partially enabled bibliographic group renders indeterminate
    const bib = inputs.get("online-bibliographic");
    expect(bib.checked).toBe(false);
    expect(bib.indeterminate).toBe(true);

    // Toggling PDF & SI group enables both underlying prefs and updates child controls
    const pdfSi = inputs.get("online-pdf-si");
    expect(pdfSi.checked).toBe(false);
    pdfSi.checked = true;
    for (const fn of listeners.get(pdfSi)?.get("change") || [])
      fn({} as Event);

    expect(prefs.get("workflow.replacePublishedPdfOnUpdate")).toBe(true);
    expect(prefs.get("workflow.downloadSupplementaryOnUpdate")).toBe(true);
    expect(childPdf.checked).toBe(true);
    expect(childSi.checked).toBe(true);
    expect(pane.dispatchEvent).toHaveBeenCalled();

    // Turning off one child externally flips the group to indeterminate on sync
    prefs.set("workflow.replacePublishedPdfOnUpdate", false);
    for (const fn of listeners.get(pane)?.get("metaref-preferences-synced") || [])
      fn({} as Event);
    expect(pdfSi.checked).toBe(false);
    expect(pdfSi.indeterminate).toBe(true);
  });
});
