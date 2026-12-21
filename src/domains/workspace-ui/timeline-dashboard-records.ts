import type { dashboardData } from "../../services/publication-timeline/dashboard-data";
import { resolveAddonHost } from "../../kernel/host-globals";
import { parseTimelineDate } from "../../services/publication-timeline/dates";
import { flushTimelineStore, getTimelineEntrySync, setManualTimelineOverride, timelineReadOnly, undoManualTimelineOverride } from "../../services/publication-timeline/store";
import { add, button, t } from "../../services/publication-timeline/timeline-view";
import { redrawItemValues } from "../../utils/item-value-refresh";
import { getString } from "../../utils/locale";
import { compareSampleValues, matchesSample, sampleTerms } from "./sample-query";

export type AuditFilter = "all" | "valid" | "missing" | "invalid" | "manual" | "long";
type AuditSort = "days" | "date";
type Row = ReturnType<typeof dashboardData>["rows"][number];

export function renderAuditSection(
  parent: HTMLElement,
  owner: Window,
  libraryID: number,
  rows: readonly Row[],
  initialFilter: AuditFilter,
  onFilterChange: (f: AuditFilter) => void,
  onMatch: (rows: Row[]) => void,
  onUpdated?: () => void | Promise<void>,
) {
  const titleCache = new Map<string, string>();

  function lookupTitle(libraryID: number, itemKey: string): string {
    const cacheKey = `${libraryID}:${itemKey}`;
    const cached = titleCache.get(cacheKey);
    if (cached !== undefined)
      return cached;
    try {
      const item = Zotero.Items.getByLibraryAndKey?.(libraryID, itemKey);
      const title = item && !item.deleted ? String(item.getField("title") || "").trim() : "";
      titleCache.set(cacheKey, title);
      return title;
    }
    catch {
      return "";
    }
  }

  let filter: AuditFilter = initialFilter;
  let sortKey: AuditSort = "days";
  let asc = false;

  const head = add(parent, "div", "card-head");
  const left = add(head, "div", "card-head-left");
  add(left, "h2", "", t("samples"));
  const matchCount = add(left, "span", "pill-count", String(rows.length));

  parent.querySelectorAll(":scope > button").forEach((btn: Element) => head.append(btn));
  const controls = add(parent, "div", "audit-controls");
  const sortWrap = add(controls, "div", "year-presets");
  const sortBtns = new Map<AuditSort, HTMLButtonElement>();
  for (const [k, labelKey] of [["days", "sortDays"], ["date", "sortDate"]] as const) {
    const btn = add(sortWrap, "button", "year-preset", t(labelKey));
    btn.type = "button";
    btn.onclick = () => {
      asc = sortKey === k ? !asc : false;
      sortKey = k;
      renderList();
    };
    sortBtns.set(k, btn);
  }
  const search = add(controls, "input", "sample-search");
  search.type = "search";
  search.placeholder = t("search");
  search.setAttribute("aria-label", t("search"));

  const filterBar = add(parent, "div", "audit-filters");
  controls.prepend(search);
  matchCount.setAttribute("role", "status");
  const reset = add(controls, "button", "audit-chip", t("auditReset"));
  reset.type = "button";
  reset.onclick = () => {
    search.value = "";
    filter = "all";
    onFilterChange(filter);
    renderList();
    search.focus();
  };
  const counts: Record<AuditFilter, number> = {
    all: rows.length,
    valid: rows.filter(r => r.span !== null).length,
    missing: rows.filter(r => !r.invalid && r.span === null).length,
    invalid: rows.filter(r => r.invalid).length,
    manual: rows.filter(r => r.view.hasManualOverride).length,
    long: rows.filter(r => r.isUnusuallyLong).length,
  };
  const filterDefs: ReadonlyArray<[AuditFilter, string]> = [
    ["all", "filterAll"],
    ["valid", "filterValid"],
    ["missing", "missingDates"],
    ["invalid", "excluded"],
    ["manual", "manualCount"],
    ["long", "filterLong"],
  ];
  const filterBtns = new Map<AuditFilter, HTMLButtonElement>();
  for (const [key, l10nKey] of filterDefs) {
    if (key !== "all" && key !== "valid" && counts[key] === 0 && filter !== key)
      continue;
    const btn = add(filterBar, "button", "audit-chip", `${t(l10nKey)} ${counts[key]}`);
    btn.type = "button";
    btn.onclick = () => {
      filter = key;
      onFilterChange(key);
      renderList();
    };
    filterBtns.set(key, btn);
  }

  const colHead = add(parent, "div", "sample-head");
  add(colHead, "span", "", t("article"));
  add(colHead, "span", "", t("sort-name"));
  add(colHead, "span", "", t("cycle"));
  add(colHead, "span", "", t("actions"));

  const isEditableRow = (row: Row) => {
    const item = Zotero.Items.getByLibraryAndKey?.(libraryID, row.entry.itemKey);
    const current = getTimelineEntrySync(libraryID, row.entry.itemKey);
    if (!item || item.deleted || item.isEditable?.() === false || current !== row.entry)
      return null;
    return (row.entry.doi || "") === String(item.getField("DOI") || "").trim() ? item : null;
  };
  const reasonKeyFor = (row: Row) => row.reason === "inverted-order" ? "reason-inverted" : row.reason === "doi-mismatch" ? "reason-doi" : row.entry.auto?.issues?.some(i => i.startsWith("priority:") || i === "crossref-date-conflict") ? "reason-conflict" : "reason-review";
  const list = add(parent, "div", "audit-list");
  const daysText = (v: number | null) => v === null ? "—" : `${v} ${t("unit")}`;

  function matchesFilter(r: Row, filter: AuditFilter): boolean {
    if (filter === "valid")
      return r.span !== null;
    if (filter === "missing")
      return !r.invalid && r.span === null;
    if (filter === "invalid")
      return r.invalid;
    if (filter === "manual")
      return r.view.hasManualOverride;
    if (filter === "long")
      return r.isUnusuallyLong;
    return true;
  }

  function renderList() {
    for (const [k, btn] of filterBtns)
      btn.setAttribute("aria-pressed", String(filter === k));
    for (const [k, btn] of sortBtns) {
      const active = sortKey === k;
      btn.setAttribute("aria-pressed", String(active));
      const baseLabel = t(k === "days" ? "sortDays" : "sortDate");
      btn.textContent = active ? `${baseLabel} ${asc ? "↑" : "↓"}` : baseLabel;
    }

    list.replaceChildren();
    list.scrollTop = 0;
    const terms = sampleTerms(search.value);
    const results = terms.length
      ? rows.filter(r => matchesSample(terms, [
          lookupTitle(libraryID, r.entry.itemKey),
          r.entry.doi,
          r.journal,
          r.entry.journalTitle,
          r.entry.itemKey,
        ]))
      : rows;
    reset.disabled = !search.value && filter === "all";
    for (const [key, label] of filterDefs) {
      const chip = filterBtns.get(key);
      if (!chip)
        continue;
      const count = terms.length ? results.filter(r => matchesFilter(r, key)).length : counts[key];
      chip.textContent = t(label);
      add(chip, "span", "audit-count", String(count));
      chip.disabled = !count && key !== filter && key !== "all";
    }
    const date = (r: Row) => r.view.received?.date || r.view.online?.date || r.view.published?.date || null;
    const matched = results.filter(r => matchesFilter(r, filter))
      .sort((a, b) => sortKey === "days"
        ? compareSampleValues(a.span, b.span, asc)
        : compareSampleValues(date(a), date(b), asc));

    onMatch(matched);
    matchCount.textContent = `${matched.length} / ${rows.length}`;
    if (!matched.length) {
      add(list, "div", "empty-state", t(rows.length ? "auditEmpty" : "none"));
      return;
    }

    let offset = 0;
    const more = () => {
      for (const row of matched.slice(offset, offset + 50)) {
        const itemWrap = add(list, "div", row.invalid ? "sample-item is-invalid" : "sample-item");
        const line = add(itemWrap, "div", "sample");

        const idCol = add(line, "div", "sample-main");
        const itemTitle = lookupTitle(libraryID, row.entry.itemKey);
        if (itemTitle)
          add(idCol, "div", "sample-title", itemTitle);
        const subRow = add(idCol, "div", "sample-id");
        add(subRow, "span", "muted", row.entry.doi || row.entry.itemKey);
        if (row.view.revisions.length)
          add(subRow, "span", "tag-rev", `R${row.view.revisions.length}`);
        const hasTimelineData = Boolean(row.entry.auto || row.entry.manual);
        add(subRow, "span", "tag-src", hasTimelineData ? t(row.source) : t("authorNoTimelineBadge"));

        add(idCol, "span", "journal-inline", row.entry.journalTitle || t("unknown"));
        add(line, "span", "muted", row.entry.journalTitle || t("unknown"));
        const hasOnlyPubPair = !row.view.received?.date && !row.view.accepted?.date && Boolean(row.view.online?.date && row.view.published?.date);
        const startDate = hasOnlyPubPair ? row.view.online!.date! : (row.view.received?.date || "—");
        const endDate = hasOnlyPubPair ? row.view.published!.date! : (row.view.accepted?.date || row.view.online?.date || row.view.published?.date || "—");
        add(line, "span", "sample-dates", `${startDate} → ${endDate}`);

        const rightCol = add(line, "div", "sample-actions");
        const isFallbackSpan = !row.invalid && row.span !== null && row.view.metrics.receivedToAcceptedDays === null;
        const badgeText = row.invalid ? t("pending") : row.span === null ? t("auditMissing") : isFallbackSpan ? `${daysText(row.span)}*` : daysText(row.span);
        const badge = add(rightCol, "span", row.invalid ? "sample-badge is-pending" : row.span === null ? "sample-badge is-missing" : "sample-badge", badgeText);
        if (isFallbackSpan)
          badge.title = String(Zotero.locale || "").startsWith("zh") ? "收稿至网络首发/出版（缺接收日期）" : "Received to online/published (no accepted date)";
        if (row.invalid)
          badge.title = t(reasonKeyFor(row));
        if (row.invalid && !timelineReadOnly() && row.view.received?.date && row.view.accepted?.date && !row.view.metrics.hasDateInversion) {
          const okBtn = button(rightCol, "confirm", async () => {
            if (timelineReadOnly())
              return;
            const item = isEditableRow(row);
            if (!item) {
              okBtn.textContent = t("stale");
              return;
            }
            setManualTimelineOverride(libraryID, row.entry.itemKey, {
              received: row.view.received?.date || "",
              revisions: row.view.revisions.map(r => r.date || "").filter(Boolean),
              accepted: row.view.accepted?.date || "",
              online: row.view.online?.date || "",
              published: row.view.published?.date || "",
            });
            await flushTimelineStore();
            await redrawItemValues([item.id]);
            await resolveAddonHost()?.kernel?.ports?.get?.("journal-insights")?.refreshPane?.([item.id]);
            await onUpdated?.();
          });
          okBtn.classList.add("mini-btn", "is-primary");
        }
        const evBtn = add(rightCol, "button", "mini-btn", t("inspect"));
        evBtn.type = "button";
        evBtn.setAttribute("aria-expanded", "false");
        const locBtn = add(rightCol, "button", "mini-btn is-primary", t("locateItem"));
        locBtn.type = "button";

        let drawer: HTMLElement | null = null;
        evBtn.onclick = () => {
          if (drawer) {
            drawer.remove();
            drawer = null;
            evBtn.setAttribute("aria-expanded", "false");
            return;
          }
          evBtn.setAttribute("aria-expanded", "true");
          drawer = add(itemWrap, "div", "evidence-drawer");
          if (row.invalid)
            add(drawer, "div", "ev-reason", t(reasonKeyFor(row)));
          const events = [row.view.received, ...row.view.revisions, row.view.accepted, row.view.online, row.view.published]
            .filter((e): e is NonNullable<typeof e> => Boolean(e?.date));
          if (!events.length) {
            add(drawer, "div", "muted", t("none"));
          }
          else {
            const evList = add(drawer, "div", "ev-list");
            for (const ev of events) {
              const evLine = add(evList, "div", "ev-line");
              const dot = add(evLine, "span", "ev-dot");
              dot.dataset.kind = ev.kind;
              add(evLine, "strong", "", ev.date || "");
              add(evLine, "span", "tag-src", t(ev.source));
              add(evLine, "span", "muted", ev.snippet || ev.rawLabel || "");
            }
          }
          if (!timelineReadOnly()) {
            const editor = add(drawer, "div", "ev-editor");
            const fields = ["received", "revised", "accepted", "online", "published"] as const;
            const grid = add(editor, "div", "ev-fields");
            const inputs = fields.map((key) => {
              const field = add(grid, "label", "ev-field");
              add(field, "span", "", getString((`timeline-pane-${key}`) as any));
              const input = add(field, "input", "");
              input.type = "text";
              input.placeholder = key === "revised" ? "YYYY-MM-DD, …" : "YYYY-MM-DD";
              input.value = key === "revised" ? row.view.revisions.map(r => r.date).join(", ") : row.view[key]?.date || "";
              return input;
            });
            const bar = add(editor, "div", "ev-actions");
            const notice = add(bar, "span", "ev-notice");
            const applyManual = async (undo: boolean) => {
              if (timelineReadOnly())
                return;
              const item = isEditableRow(row);
              if (!item) {
                notice.textContent = t("stale");
                return;
              }
              const [received, rev, accepted, online, published] = inputs.map(i => i.value.trim());
              const revisions = rev.split(/[,，]/).map(d => d.trim()).filter(Boolean);
              const dates = [received, ...revisions, accepted, online, published].filter(Boolean);
              if (!undo && (!dates.length || dates.some((d, i) => parseTimelineDate(d)?.iso !== d || (i && d < dates[i - 1])))) {
                notice.textContent = t("invalid");
                return;
              }
              if (undo)
                undoManualTimelineOverride(libraryID, row.entry.itemKey);
              else
                setManualTimelineOverride(libraryID, row.entry.itemKey, { received, revisions, accepted, online, published });
              await flushTimelineStore();
              await redrawItemValues([item.id]);
              await resolveAddonHost()?.kernel?.ports?.get?.("journal-insights")?.refreshPane?.([item.id]);
              await onUpdated?.();
            };
            const saveBtn = button(bar, "save", () => applyManual(false));
            saveBtn.classList.add("mini-btn", "is-primary");
            for (const inp of inputs) {
              inp.addEventListener("keydown", (e: Event) => {
                if ((e as KeyboardEvent).key === "Enter") {
                  e.preventDefault();
                  saveBtn.click();
                }
              });
            }
            if (row.view.hasManualOverride)
              button(bar, "undo", () => applyManual(true)).classList.add("mini-btn");
          }
        };

        locBtn.onclick = async () => {
          const item = await Zotero.Items.getByLibraryAndKeyAsync(libraryID, row.entry.itemKey);
          if (item && !item.deleted) {
            owner.Zotero_Tabs.select("zotero-pane");
            owner.focus();
            await owner.ZoteroPane.selectItem(item.id);
          }
          else {
            locBtn.textContent = t("stale");
          }
        };
      }
      offset += 50;
      if (offset < matched.length) {
        const next = button(list, "more", () => {
          next.remove();
          more();
        });
      }
    };
    more();
  }

  search.oninput = renderList;
  renderList();
}
