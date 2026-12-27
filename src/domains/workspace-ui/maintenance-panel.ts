import type { TrackingMode } from "../../services/metadata/publication-tracker";
import { restoreAttachmentNames } from "../../services/duplicates/attachment-recovery";
import { integrityDOI } from "../../services/metadata/integrity-coverage";
import { canTrack, currentRecord, enabled, supported, trackPublications } from "../../services/metadata/publication-tracker";
import { auditSubmission } from "../../services/metadata/submission-audit";
import { showSupplementaryManifest } from "../../services/metadata/supplementary-manifest";
import { hasScientificTitleConflict } from "../../services/metadata/tool-update-metadata/scientific-title";
import { isWatched, setProtected, setWatched, watchingCollection } from "../../services/metadata/tracking-session";
import { COMPLIANCE_STYLE_PROFILE_IDS, getActiveStyleProfile, isComplianceStyleProfileId } from "../../services/preferences/style-profiles";
import { isSubsystemEnabled } from "../../services/preferences/subsystems";
import { protectedFields, trackingBlocked, trackingEntries, trackKey } from "../../services/storage/tracking-data";
import { isTrashedItem, isWritableItem } from "../../services/transactions/item-write-policy";
import { getString } from "../../utils/locale";
import { createAbortController } from "../../utils/rule-execution";
import { selectedCollections } from "../../utils/selection";
import { displayResults, element, message, resultFor } from "./maintenance-results";

const openPanels = new Map<Window, () => void>();
const preflight = () => enabled("maintenance.preflight") && isSubsystemEnabled("tools");
export function closeMaintenancePanels() {
  for (const close of openPanels.values())
    close();
}
export function appendMaintenanceButton(wrap: Element, item: Zotero.Item, busy: boolean) {
  if (!trackKey(item) || !wrap.ownerDocument?.defaultView || (!preflight() && !canTrack() && !enabled("maintenance.protect") && !isSubsystemEnabled("duplicates")))
    return;
  const button = element(wrap.ownerDocument, "button", message("open"));
  button.type = "button";
  button.className = "metaref-maintenance-button";
  button.style.cssText = "width:100%;min-height:28px;margin:6px 0 0;font:inherit;white-space:normal;";
  button.disabled = busy;
  button.onclick = () => openMaintenancePanel(wrap.ownerDocument!.defaultView!, [item]);
  wrap.append(button);
}

export function openMaintenancePanel(win: Window, selection: Zotero.Item[], collections: Zotero.Collection[] = [], check = false) {
  const items = [...new Map(selection.filter(i => i.isRegularItem?.() && !isTrashedItem(i)).map(i => [i.id, i])).values()];
  if (!items.length)
    return;
  openPanels.get(win)?.();
  const doc = win.document;
  const modal = element(doc, "dialog");
  modal.id = "metaref-maintenance-panel";
  modal.setAttribute("aria-labelledby", "metaref-maintenance-title");
  const lifetime = createAbortController();
  let work: AbortController | undefined;
  const close = () => {
    work?.abort();
    lifetime.abort();
    modal.remove();
    openPanels.delete(win);
  };
  openPanels.set(win, close);
  win.addEventListener("unload", close, { once: true, signal: lifetime.signal });
  modal.addEventListener("close", close, { signal: lifetime.signal });
  const style = element(doc, "style", `
    #metaref-maintenance-panel{color:var(--fill-primary,CanvasText);background:var(--material-background,Canvas);width:min(780px,90vw);box-sizing:border-box;max-height:90vh;
      overflow:auto;border:1px solid var(--fill-quaternary,GrayText);border-radius:12px;box-shadow:0 14px 48px #0003;padding:18px 22px;font:14px/1.55 system-ui,"Microsoft YaHei UI",sans-serif}
    #metaref-maintenance-panel::backdrop{background:#0e182c45}
    #metaref-maintenance-panel .mf-line{display:flex;gap:6px 9px;align-items:center;flex-wrap:wrap;margin:6px 0}
    #metaref-maintenance-panel h2{font-size:18px;margin:0 auto 0 0}
    #metaref-maintenance-panel :is(select,button){font:inherit;margin:0;padding:4px 9px;color:inherit;border:1px solid color-mix(in srgb,currentColor 22%,transparent);background:transparent;border-radius:6px;max-width:100%;overflow-wrap:anywhere}
    #metaref-maintenance-panel :is(button:hover:enabled,button[aria-pressed=true]){background:color-mix(in srgb,AccentColor 13%,transparent);border-color:AccentColor}
    #metaref-maintenance-panel :disabled{opacity:.55}
    #metaref-maintenance-panel :is(section,.mf-line + p){border-top:1px solid color-mix(in srgb,currentColor 15%,transparent);padding:9px 0;overflow-wrap:anywhere}
    #metaref-maintenance-panel .mf-results{max-height:38vh;overflow:auto;scrollbar-gutter:stable}
    #metaref-maintenance-panel small{display:block;font-size:13px;opacity:.82}
    #metaref-maintenance-panel .mf-link{font-weight:600;text-align:start;padding:0;border:0;color:var(--color-accent,LinkText);white-space:normal}
  `);
  const line = () => {
    const row = element(doc, "div");
    row.className = "mf-line";
    return row;
  };
  const top = line();
  const heading = element(doc, "h2", message("heading", { count: items.length }));
  heading.id = "metaref-maintenance-title";
  const toolbar = element(doc, "div");
  const status = element(doc, "span");
  status.setAttribute("role", "status");
  const output = element(doc, "div");
  const locate = (i: Zotero.Item) => {
    close();
    void (win as any).ZoteroPane?.selectItem(i.id);
  };
  const button = (name: string, fn: () => void) => {
    const b = element(doc, "button", message(name));
    b.type = "button";
    b.onclick = fn;
    return b;
  };
  const cancel = button("cancel", () => work?.abort());
  cancel.hidden = true;
  top.append(heading, cancel, button("close", close));
  modal.append(style, top, toolbar, status, output);
  const eligible = items.filter(i => supported(i) && isWritableItem(i));
  const single = items.length === 1 ? items[0] : undefined;
  const watches = () => collections.length ? collections.every(watchingCollection) : eligible.length > 0 && eligible.every(i => trackingEntries().get(trackKey(i))?.watched);
  const findPublished = (item: Zotero.Item, doi: string) => run(async (signal) => {
    const search = new Zotero.Search({ libraryID: item.libraryID });
    search.addCondition("DOI", "is", doi);
    const matches = (await Zotero.Items.getAsync(await search.search())).filter(candidate =>
      candidate.id !== item.id && candidate.isRegularItem() && !isTrashedItem(candidate)
      && integrityDOI(String(candidate.getField("DOI"))) === doi
      && !hasScientificTitleConflict(String(item.getField("title")), String(candidate.getField("title"))));
    signal.throwIfAborted();
    if (matches.length === 1)
      locate(matches[0]);
    else
      status.textContent = message(matches.length ? "ambiguous" : "no-version");
  });
  function history() {
    const rows = items.flatMap((item) => {
      const row = currentRecord(item);
      return row?.checked ? [resultFor(item, row)] : [];
    });
    displayResults(output, rows, true, locate, findPublished);
    status.textContent = message("history-count", { count: rows.length });
  }
  async function run(task: (signal: AbortSignal) => Promise<void>) {
    if (work)
      return;
    const ctl = work = createAbortController();
    toolbar.inert = true;
    cancel.hidden = false;
    status.textContent = message("running");
    try {
      await task(ctl.signal);
    }
    catch {
      status.textContent = message("error");
    }
    finally {
      if (ctl.signal.aborted)
        status.textContent = message("cancelled");
      work = undefined;
      toolbar.inert = false;
      cancel.hidden = true;
      if (!lifetime.signal.aborted)
        controls();
    }
  }
  let profile = getActiveStyleProfile();
  const audit = () => run(async (signal) => {
    if (!preflight()) {
      status.textContent = "";
      return;
    }
    const rows = await auditSubmission(items, profile, signal);
    signal.throwIfAborted();
    displayResults(output, rows, false, locate);
    status.textContent = message("count", { total: items.length, count: rows.length });
  });
  const track = (mode: TrackingMode) => run(async (signal) => {
    const results = await trackPublications(mode === "preview" ? items : eligible, mode, signal, (done, total) => {
      status.textContent = message("progress", { done, total });
    });
    signal.throwIfAborted();
    displayResults(output, results.map(c => resultFor(c.item, c.row, mode === "preview" ? c.fields : undefined)), true, locate, findPublished);
    status.textContent = message(mode === "preview" ? "preview-count" : "history-count", { count: results.length });
  });
  function controls() {
    toolbar.replaceChildren();
    if (!collections.length && (canTrack() || preflight())) {
      const selected = selectedCollections((win as any).ZoteroPane);
      if (selected.length) {
        const scope = line();
        scope.style.overflowWrap = "anywhere";
        scope.append(button("expand-scope", () => run(async (signal) => {
          const members: Zotero.Item[] = [];
          for (const collection of selected) {
            signal.throwIfAborted();
            if (!collection.deleted) {
              for (const child of collection.getChildItems())
                members.push(child);
            }
          }
          if (members.some(i => i.isRegularItem?.() && !isTrashedItem(i)))
            openMaintenancePanel(win, members, selected, true);
          else
            status.textContent = message("empty-scope");
        })), element(doc, "small", selected.map(c => c.name).join(" · ")));
        toolbar.append(scope);
      }
    }
    if (preflight()) {
      const first = line();
      const select = element(doc, "select");
      select.setAttribute("aria-label", message("preset"));
      for (const key of COMPLIANCE_STYLE_PROFILE_IDS) {
        const option = element(doc, "option", getString(`style-profile-${key}` as any));
        option.value = key;
        select.append(option);
      }
      select.value = profile;
      select.onchange = () => {
        if (isComplianceStyleProfileId(select.value)) {
          profile = select.value;
          void audit();
        }
      };
      first.append(select, button("audit", audit));
      toolbar.append(first);
    }
    if (trackingBlocked())
      toolbar.append(element(doc, "small", message("unavailable")));
    if (canTrack() && items.some(supported)) {
      const online = line();
      online.append(button("history", history), button("preview", () => track("preview")));
      if (eligible.length) {
        online.append(enabled("workflow.updateBibliographic") ? button("refresh", () => track("refresh")) : button("verify", () => track("verify")), button("retry", () => track("retry")));
        const watched = watches();
        online.append(button((watched ? "unwatch" : "watch") + (collections.length ? "-collection" : ""), () => run(async () => {
          await setWatched(eligible, collections, !watched);
          status.textContent = message(watches() ? "watched" : "unwatched");
        })));
      }
      toolbar.append(online, element(doc, "small", message(enabled("maintenance.background", false) ? "scheduled" : "manual")));
      if (single && isWatched(single) && !watches())
        toolbar.append(element(doc, "small", message("inherited")));
    }
    if (!single)
      return;
    const other = line();
    if (isWritableItem(single) && enabled("maintenance.protect") && !trackingBlocked()) {
      other.append(element(doc, "span", message("lock")));
      for (const field of protectedFields) {
        const label = element(doc, "label");
        const box = element(doc, "input");
        box.type = "checkbox";
        box.checked = !!trackingEntries().get(trackKey(single))?.locks?.includes(field);
        box.onchange = () => run(async () => {
          await setProtected(single, field, box.checked);
          status.textContent = message("protected");
        });
        label.append(box, message(field));
        other.append(label);
      }
    }
    if (isSubsystemEnabled("enrichment") && enabled("supplementary.download.incremental")) {
      other.append(button("manifest", () => run(async () => {
        await showSupplementaryManifest(single, win, lifetime.signal);
        status.textContent = "";
      })));
    }
    if (isWritableItem(single) && isSubsystemEnabled("duplicates") && enabled("duplicates.hygiene.renameHistory")) {
      other.append(button("restore", () => {
        if (win.confirm(message("confirm")))
          void run(async (signal) => { status.textContent = message("restored", await restoreAttachmentNames(single, signal)); });
      }));
    }
    toolbar.append(other);
  }
  try {
    controls();
    doc.documentElement!.append(modal);
    modal.showModal();
    if (preflight() && (check || !currentRecord(items[0])))
      void audit();
    else
      history();
  }
  catch (error) {
    close();
    throw error;
  }
}
