import { getPref, setPref } from "../../services/preferences/prefs";

export interface OnlineWorkflowGroupSpec {
  id: string;
  prefs: ReadonlyArray<readonly [key: string, fallback: boolean]>;
}

export const ONLINE_WORKFLOW_GROUPS: readonly OnlineWorkflowGroupSpec[] = [
  {
    id: "online-bibliographic",
    prefs: [
      ["workflow.updateBibliographic", true],
      ["metadata.repairCreators", true],
      ["workflow.updateVersions", true],
      ["workflow.reviveSnapshots", true],
    ],
  },
  {
    id: "online-disambiguation",
    prefs: [["workflow.disambiguateCreatorsOnUpdate", false]],
  },
  {
    id: "online-tldr",
    prefs: [["workflow.tldrEnabled", true]],
  },
  {
    id: "online-journals",
    prefs: [["metadata.updateJournalInfo", true]],
  },
  {
    id: "online-integrity-oa",
    prefs: [
      ["workflow.auditIntegrityOnUpdate", false],
      ["workflow.enrichOAGrantsOnUpdate", false],
    ],
  },
  {
    id: "online-pdf-si",
    prefs: [
      ["workflow.replacePublishedPdfOnUpdate", false],
      ["workflow.downloadSupplementaryOnUpdate", false],
    ],
  },
  {
    id: "online-timeline",
    prefs: [["workflow.extractTimelineOnUpdate", false]],
  },
  {
    id: "online-fallback-search",
    prefs: [
      ["workflow.scanPDF", false],
      ["workflow.searchTitle", false],
    ],
  },
  {
    id: "online-postprocess",
    prefs: [
      ["workflow.formatAfterUpdate", true],
      ["workflow.reviewDuplicatesOnUpdate", false],
    ],
  },
];

export function setupOnlineWorkflowGroupsCard(
  pane: Element,
  makeCard: (id: string, heading: string, description: string) => Element,
  makeChoice: (id: string, target: Element) => HTMLInputElement,
  listen: (target: Element, event: string, handler: (event: Event) => void) => void,
) {
  const doc = pane.ownerDocument!;
  const card = makeCard(
    "metaref-online-workflow-groups",
    "metaref-workflow-online-groups-heading",
    "metaref-workflow-online-groups-description",
  );

  for (const group of ONLINE_WORKFLOW_GROUPS) {
    const input = makeChoice(group.id, card);
    const update = () => {
      const enabled = group.prefs.filter(([key, fallback]) => getPref(key as any, fallback) === true).length;
      input.checked = enabled === group.prefs.length && group.prefs.length > 0;
      input.indeterminate = enabled > 0 && enabled < group.prefs.length;
    };
    listen(input, "change", () => {
      const next = input.checked;
      for (const [key] of group.prefs) {
        setPref(key as any, next);
        const child = pane.querySelector<HTMLInputElement>(
          `[preference='${addon.data.config.prefsPrefix}.${key}']`,
        );
        if (child && "checked" in child)
          child.checked = next;
      }
      update();
      pane.dispatchEvent(new (doc.defaultView! as Window & typeof globalThis).Event("command", { bubbles: true }));
    });
    listen(pane, "change", update);
    listen(pane, "command", update);
    listen(pane, "metaref-preferences-synced", update);
    update();
  }
  return card;
}
