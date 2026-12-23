import { resolveAddonHost } from "../../kernel/host-globals";
import { localizeFieldLabel } from "../../services/lint/report-diff";
import { getPref } from "../../services/preferences/prefs";
import { readItemHistory } from "../../services/storage/runtime-data-storage";
import { getString } from "../../utils/locale";
import { createLogger } from "../../utils/logger";

export function renderItemHistory(doc: Document, item: Zotero.Item, parent?: HTMLElement) {
  if (!item.libraryID || !item.key || !getPref("workflow.actionsPane.showItemHistory", true))
    return;
  const host = resolveAddonHost();
  const { libraryID, key, id } = item;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "") => {
    const node = doc.createElementNS("http://www.w3.org/1999/xhtml", tag) as HTMLElementTagNameMap[K];
    node.textContent = text;
    return node;
  };
  const root = parent ?? el("details");
  if (!parent) {
    root.hidden = true;
    root.className = "metaref-item-report";
    root.setAttribute("data-item-id", String(id));
  }
  void readItemHistory(libraryID, key).then((history) => {
    if (!history || !root.isConnected || !host?.data?.alive || item.deleted || item.libraryID !== libraryID
      || item.key !== key || !getPref("workflow.actionsPane.showItemHistory", true) || !getPref("workflow.actionsPane.showBatchReport", true)) {
      return;
    }
    const date = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
    const { latest, saved } = history;
    if (!parent) {
      const summary = el("summary", getString("sidebar-history-heading"));
      summary.append(el("span", date(latest.at)));
      root.append(summary);
      root.hidden = false;
    }
    const line = el("div");
    line.className = "mf-batch-line";
    line.append(el("strong", getString("sidebar-history-latest")), doc.createTextNode(date(latest.at)));
    if (latest.status === "failed" || latest.status === "cancelled")
      line.append(el("span", getString(latest.status === "failed" ? "sidebar-history-failed" : "sidebar-history-cancelled")));
    if (saved) {
      line.append(el("span", `${getString("sidebar-history-saved")} · ${date(saved.at)}`));
      if (saved.fields.length)
        line.append(el("span", `${getString("sidebar-history-fields")} · ${saved.fields.map(localizeFieldLabel).join(", ")}`));
    }
    line.title = getString("sidebar-history-hint");
    root.append(line);
  }).catch(error => createLogger("item-history").debug("History unavailable", error));
  return root;
}
