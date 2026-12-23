import type { dashboardData } from "../../services/publication-timeline/dashboard-data";
import type { JournalSort } from "./journal-browser-helpers";
import { getPref } from "../../services/preferences/prefs";
import { publishers } from "../../services/publication-timeline/publishers";
import { add, t } from "../../services/publication-timeline/timeline-view";
import {
  bindJournalListKeyboard,
  compareJournalStats,
  journalMatches,
  loadJournalListState,
  saveJournalListState,
} from "./journal-browser-helpers";
import { icon } from "./timeline-dashboard-charts";

export { journalMatches };

type Model = ReturnType<typeof dashboardData>;

const SEARCH_ICON = "M7.2 2.4a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 0 0 0-9.6ZM10.8 10.8 13.6 13.6";

export function journalBrowser(parent: HTMLElement, choose: (key: string) => void, library: number, picks: Set<string>, compare: (exit?: boolean) => void) {
  let sort: JournalSort = "n";
  let ascending = false;
  let onlyValid = false;
  let model: Model;
  let selected = "";
  const panel = add(parent, "aside", "journals");
  const heading = add(panel, "div", "journal-heading");
  add(heading, "h2", "", t("journals"));
  const headRight = add(heading, "div", "journal-head-right");
  const validToggle = add(headRight, "button", "valid-toggle", t("onlyValid"));
  validToggle.type = "button";
  validToggle.setAttribute("aria-pressed", "false");
  const count = add(headRight, "span", "pill-count");
  heading.insertBefore(count, headRight);
  const chooseMany = add(headRight, "button", "choose-many", t("multi"));
  chooseMany.setAttribute("aria-pressed", "false");
  chooseMany.onclick = () => {
    const active = panel.classList.toggle("selecting");
    chooseMany.setAttribute("aria-pressed", String(active));
    if (!active) {
      picks.clear();
      compare(true);
    }
    else {
      compare();
    }
    redraw(false);
  };
  const pref = `extensions.zotero.metaflow.journalList.${library}`;
  const enabled = getPref("timeline.publisherGroups", true) !== false;
  const prefState = loadJournalListState(pref, enabled);
  let { favorites, recent, grouped } = prefState;
  const expanded = prefState.expanded;
  const save = () => saveJournalListState(pref, { favorites, recent, grouped, expanded });
  const modes = add(panel, "div", "year-presets library-nav publisher-nav");
  modes.hidden = !enabled;
  for (const key of ["byJournal", "byPublisher"]) {
    const btn = add(modes, "button", "year-preset", t(key));
    btn.type = "button";
    btn.onclick = () => {
      grouped = key === "byPublisher";
      save();
      if (!grouped && selected.startsWith("publisher:"))
        choose("");
      redraw(true);
    };
  }
  let filter = "all";
  const nav = add(panel, "div", "year-presets library-nav");
  for (const key of ["all", "favorites", "historyList"]) {
    const b = add(nav, "button", "year-preset", t(key === "all" ? "browseAll" : key));
    b.onclick = () => {
      filter = key;
      redraw(true);
    };
  }
  const findWrap = add(panel, "div", "find-wrap");
  findWrap.append(icon(panel.ownerDocument!, SEARCH_ICON, "find-icon"));
  panel.insertBefore(findWrap, nav);
  const search = add(findWrap, "input", "find-journal");
  search.type = "search";
  search.placeholder = t("find");
  search.setAttribute("aria-label", t("find"));
  const columns = add(panel, "div", "journal-columns");
  const sorts = new Map<JournalSort, HTMLButtonElement>();
  function sorter(parent: HTMLElement, key: JournalSort, label: string) {
    const b = add(parent, "button", "sort-col", t(label));
    b.dataset.sort = key;
    b.title = `${t(`sort-${key}`)} · ${t("sortOrder")}`;
    b.onclick = () => {
      ascending = key === sort ? !ascending : key === "name";
      sort = key;
      redraw(true);
    };
    sorts.set(key, b);
  }
  sorter(columns, "name", "sort-name");
  const sampleHead = add(columns, "div", "col-count");
  sorter(sampleHead, "n", "sampleMeta");
  add(sampleHead, "span", "", "/");
  sorter(sampleHead, "total", "shortTotal");
  sorter(columns, "median", "daysCol");
  const list = add(panel, "div", "journal-list");
  const identifiers = new Map<string, string>();
  let source: Model["period"] | undefined;
  validToggle.onclick = () => {
    onlyValid = !onlyValid;
    validToggle.setAttribute("aria-pressed", String(onlyValid));
    redraw(true);
  };
  function redraw(reset: boolean) {
    if (!model)
      return;
    const scroll = reset ? 0 : list.scrollTop;
    const active = !!list.querySelector("[data-journal]:focus");
    const names = model.journals;
    const tree = grouped && filter !== "historyList" && !panel.classList.contains("selecting");
    modes.hidden = !enabled || filter === "historyList" || panel.classList.contains("selecting");
    Array.from(modes.children).forEach((b, i) => b.setAttribute("aria-pressed", String(grouped === (i === 1))));
    search.placeholder = t(tree ? "publisherFind" : "find");
    search.setAttribute("aria-label", search.placeholder);
    const groupName = (key: string) => publishers[key.slice(10)]?.[0] || t("unidentified");
    const parentKey = (name: string) => model.publisherByJournal.get(name)!;
    const title = (key: string) => (key === "?" ? t("unknown") : names.get(key) || key);
    Array.from(nav.children).forEach((b, i) => b.setAttribute("aria-pressed", String(filter === ["all", "favorites", "historyList"][i])));
    const all = model.comparison.filter(g => filter === "all" || (filter === "favorites" ? favorites : recent).includes(g.name));
    if (source !== model.period && /\d/.test(search.value)) {
      identifiers.clear();
      source = model.period;
      for (const r of model.period) {
        const issn = r.entry.publishing?.issn;
        if (issn)
          identifiers.set(r.journal, `${identifiers.get(r.journal) || ""} ${issn.replaceAll("-", "").toLowerCase()}`);
      }
    }
    const query = search.value.trim();
    const values = all.filter(
      g =>
        (!onlyValid || g.n > 0)
        && (!query
          || journalMatches(title(g.name), query)
          || (tree && journalMatches(groupName(parentKey(g.name)), query))
          || identifiers.get(g.name)?.includes(query.toLowerCase().replaceAll("-", ""))),
    );
    chooseMany.textContent = panel.classList.contains("selecting") ? `${t("finishPick")} ${picks.size}` : t("multi");

    for (const [field, b] of sorts) {
      b.disabled = filter === "historyList";
      b.dataset.direction = !b.disabled && sort === field ? (ascending ? "↑" : "↓") : "";
    }
    count.textContent = values.length === names.size ? String(names.size) : `${values.length} / ${names.size}`;
    values.sort((a, b) => {
      if (filter === "historyList")
        return recent.indexOf(a.name) - recent.indexOf(b.name);
      if (favorites.includes(a.name) !== favorites.includes(b.name))
        return favorites.includes(a.name) ? -1 : 1;
      return compareJournalStats(a, b, sort, ascending, title);
    });
    list.replaceChildren();
    function row(key: string, name: string, n: number, total: number, median: number | null) {
      const holder = add(list, "div", "journal-item");
      const group = key.startsWith("publisher:");
      if (group) {
        holder.classList.add("publisher-row");
        holder.style.setProperty("--publisher-color", publishers[key.slice(10)][1]);
      }
      else if (key && tree) {
        holder.classList.add("publisher-child");
      }
      if (key && !group) {
        const star = add(holder, "button", "fav");
        star.append(icon(panel.ownerDocument!, "M8 1.4 10 5.6 14.7 6.2 11.3 9.5 12.1 14.1 8 11.9 3.9 14.1 4.7 9.5 1.3 6.2 6 5.6Z"));
        star.title = t("favorites");
        star.setAttribute("aria-pressed", String(favorites.includes(key)));
        star.onclick = () => {
          favorites = favorites.includes(key) ? favorites.filter(k => k !== key) : [key, ...favorites];
          save();
          redraw(false);
        };
        star.setAttribute("aria-label", `${t("favorites")} · ${name}`);
        const check = add(holder, "input", "pick");
        check.type = "checkbox";
        check.checked = picks.has(key);
        check.title = `${t("tabCompare")} · ${name}`;
        check.disabled = !check.checked && picks.size >= 8;
        check.onchange = () => {
          if (check.checked)
            picks.add(key);
          else picks.delete(key);
          compare();
        };
      }
      const btn = add(holder, "button", "journal-row");
      btn.title = group ? `${name} · ${t("publisherScope")}` : name;
      btn.dataset.journal = key;
      btn.setAttribute("aria-pressed", String(!panel.classList.contains("selecting") && selected === key));
      add(btn, "span", "journal-name", name);
      const meta = add(btn, "span", "journal-meta");
      meta.title = `${t("sampleRatio")} · ${n} / ${total}`;
      add(meta, "span", "", String(n));
      add(meta, "span", "ratio-total", `/${total}`);
      const med = add(btn, "strong", "journal-days", median === null ? "—" : String(median));
      med.title = `${t("cycleMedian")} · ${t("unit")}`;
      if (key && favorites.includes(key))
        holder.classList.add("starred");
      if (panel.classList.contains("selecting") && picks.has(key))
        holder.classList.add("picked");
      btn.onclick = () => {
        if (panel.classList.contains("selecting") && key) {
          holder.querySelector<HTMLInputElement>(".pick")?.click();
          return;
        }
        if (group) {
          if (selected === key && !query) {
            if (expanded.has(key))
              expanded.delete(key);
            else
              expanded.add(key);
            save();
            redraw(false);
            return;
          }
          expanded.add(key);
          save();
        }
        if (key && !group) {
          recent = [key, ...recent.filter(k => k !== key)].slice(0, 20);
          save();
        }
        choose(key);
      };
      return holder;
    }
    if (!search.value && filter === "all" && !panel.classList.contains("selecting"))
      row("", t("all"), model.overall.n, model.overall.total, model.overall.median);
    let offset = 0;
    const current = values.findIndex(g => g.name === selected);
    const next = (end: number) => {
      for (const g of values.slice(offset, end)) row(g.name, title(g.name), g.n, g.total, g.median);
      offset = end;
      if (offset < values.length) {
        const more = add(list, "button", "load-more", t("more"));
        more.onclick = () => {
          more.remove();
          next(offset + 100);
        };
      }
    };
    if (!tree) {
      next(Math.max(100, current + 1));
    }
    else {
      const buckets = new Map<string, typeof values>();
      for (const g of values) {
        const key = parentKey(g.name);
        const bucket = buckets.get(key) ?? [];
        bucket.push(g);
        buckets.set(key, bucket);
      }
      const groups = model.publisherStats.filter(g => buckets.has(g.name));
      groups.sort((a, b) => compareJournalStats(a, b, sort, ascending, groupName));
      for (const g of groups) {
        const key = g.name;
        const open = !!query || expanded.has(key);
        const holder = row(key, groupName(key), g.n, g.total, g.median);
        const toggle = add(holder, "button", "publisher-toggle");
        toggle.type = "button";
        toggle.append(icon(panel.ownerDocument!, "M6 4l4 4-4 4", "toggle-icon"));
        toggle.setAttribute("aria-label", `${t("publisherToggle")} · ${groupName(key)}`);
        toggle.setAttribute("aria-expanded", String(open));
        toggle.disabled = !!query;
        toggle.onclick = (e) => {
          e.stopPropagation();
          if (open)
            expanded.delete(key);
          else expanded.add(key);
          save();
          redraw(false);
          if ((e as MouseEvent).detail === 0)
            list.querySelector<HTMLButtonElement>(`[data-journal="${key}"] + .publisher-toggle`)?.focus({ preventScroll: true });
        };
        if (open) {
          for (const child of buckets.get(key)!) row(child.name, title(child.name), child.n, child.total, child.median);
        }
      }
    }
    if (!values.length)
      add(list, "div", "empty-state", t(!search.value && filter === "favorites" ? "favoriteHint" : "noMatch"));
    list.scrollTop = scroll;
    const marked = list.querySelector<HTMLButtonElement>("[data-journal][aria-pressed=true]");
    if (active)
      marked?.focus({ preventScroll: true });
    if (!reset && marked && !scroll && (marked.parentElement as HTMLElement).offsetTop + marked.offsetHeight > list.clientHeight) {
      const top = (marked.parentElement as HTMLElement).offsetTop - list.clientHeight / 2;
      const anchor = Array.from(list.children).find(el => (el as HTMLElement).offsetTop >= top);
      list.scrollTop = (anchor as HTMLElement | undefined)?.offsetTop ?? 0;
    }
  }
  search.oninput = () => redraw(true);
  search.onkeydown = (e) => {
    if ((e as KeyboardEvent).key === "Enter")
      list.querySelector<HTMLButtonElement>("button[data-journal]:not([data-journal='']):not([data-journal^='publisher:'])")?.click();
  };
  bindJournalListKeyboard(list);
  return (data: Model, key: string, comparing = false) => {
    panel.classList.toggle("selecting", comparing);
    chooseMany.setAttribute("aria-pressed", String(panel.classList.contains("selecting")));
    if ((!model || selected !== key) && key && data.publisherByJournal.has(key))
      expanded.add(data.publisherByJournal.get(key)!);
    model = data;
    selected = key;
    redraw(false);
  };
}
