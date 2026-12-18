import type { dashboardData } from "../../services/publication-timeline/dashboard-data";
import { journalKey } from "../../services/publication-timeline/dashboard-data";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { icon } from "./timeline-dashboard-charts";

type Model = ReturnType<typeof dashboardData>;
type Sort = "name" | "n" | "total" | "median";

const SEARCH_ICON = "M7.2 2.4a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 0 0 0-9.6ZM10.8 10.8 13.6 13.6";

export function journalMatches(title: string, query: string) {
  const words = journalKey(title).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const tokens = journalKey(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const initials = words.filter(w => !["of", "and", "the", "in", "for"].includes(w)).map(w => w[0]).join("");
  return tokens.every(s => words.some(w => w.includes(s))) || initials.includes(tokens.join(""))
    || words.join("").includes(tokens.join(""));
}

export function journalBrowser(parent: HTMLElement, choose: (key: string) => void) {
  const panel = add(parent, "aside", "journals");
  const heading = add(panel, "div", "journal-heading");
  add(heading, "h2", "", t("journals"));
  const count = add(heading, "span", "pill-count");
  const findWrap = add(panel, "div", "find-wrap");
  findWrap.append(icon(panel.ownerDocument!, SEARCH_ICON, "find-icon"));
  const search = add(findWrap, "input", "find-journal");
  search.type = "search";
  search.placeholder = t("find");
  search.setAttribute("aria-label", t("find"));
  const head = add(panel, "div", "journal-row labels");
  const list = add(panel, "div", "journal-list");
  const buttons = new Map<Sort, HTMLButtonElement>();
  let sort: Sort = "n";
  let ascending = false;
  let model: Model;
  let selected = "";
  for (const key of ["name", "n", "total", "median"] as const) {
    const btn = add(head, "button", "", t(`sort-${key}`));
    if (key === "median")
      btn.title = `${t("median")} (${t("unit")})`;
    buttons.set(key, btn);
    btn.onclick = () => {
      ascending = key === sort ? !ascending : key === "name";
      sort = key;
      redraw(true);
    };
  }
  function redraw(reset: boolean) {
    if (!model)
      return;
    const scroll = reset ? 0 : list.scrollTop;
    const active = list.matches(":focus-within");
    const names = model.journals;
    const title = (key: string) => key === "?" ? t("unknown") : names.get(key) || key;
    const all = model.comparison;
    const values = all.filter(g => !search.value || journalMatches(title(g.name), search.value));
    const maxMed = Math.max(1, model.overall.median ?? 0, ...all.map(g => g.median ?? 0));
    count.textContent = `${values.length} / ${names.size}`;
    for (const [key, btn] of buttons)
      btn.textContent = `${t(`sort-${key}`)}${key === sort ? ascending ? " ↑" : " ↓" : ""}`;
    values.sort((a, b) => {
      if (sort === "median" && (a.median === null || b.median === null))
        return Number(a.median === null) - Number(b.median === null);
      const diff = sort === "name" ? title(a.name).localeCompare(title(b.name)) : Number(a[sort]) - Number(b[sort]);
      return (ascending ? diff : -diff) || title(a.name).localeCompare(title(b.name));
    });
    list.replaceChildren();
    function row(key: string, name: string, n: number, total: number, median: number | null) {
      const btn = add(list, "button", "journal-row");
      btn.title = name;
      btn.dataset.journal = key;
      btn.setAttribute("aria-pressed", String(selected === key));
      add(btn, "span", "journal-name", name);
      add(btn, "span", "", String(n));
      add(btn, "span", "muted", String(total));
      const medCell = add(btn, "span", "j-med-cell");
      add(medCell, "strong", "", median === null ? "—" : String(median));
      if (median !== null)
        add(add(medCell, "span", "j-spark"), "span", "j-spark-fill").style.width = `${Math.max(6, Math.round((median / maxMed) * 100))}%`;
      btn.onclick = () => choose(key);
    }
    row("", t("all"), model.overall.n, model.overall.total, model.overall.median);
    let offset = 0;
    const current = values.findIndex(g => g.name === selected);
    const next = (end: number) => {
      for (const g of values.slice(offset, end))
        row(g.name, title(g.name), g.n, g.total, g.median);
      offset = end;
      if (offset < values.length) {
        const more = add(list, "button", "load-more", t("more"));
        more.onclick = () => {
          more.remove();
          next(offset + 100);
        };
      }
    };
    next(Math.max(100, current + 1));
    if (!values.length)
      add(list, "div", "empty-state", t("noMatch"));
    list.scrollTop = scroll;
    const marked = list.querySelector<HTMLButtonElement>("[aria-pressed=true]");
    if (active)
      marked?.focus({ preventScroll: true });
    if (!reset && marked && !scroll && marked.offsetTop + marked.offsetHeight > list.clientHeight) {
      const top = marked.offsetTop - list.clientHeight / 2;
      const anchor = Array.from(list.children).find(el => (el as HTMLElement).offsetTop >= top);
      list.scrollTop = (anchor as HTMLElement | undefined)?.offsetTop ?? 0;
    }
  }
  search.oninput = () => redraw(true);
  search.onkeydown = (e) => {
    if ((e as KeyboardEvent).key === "Enter")
      list.querySelector<HTMLButtonElement>("button[data-journal]:not([data-journal=''])")?.click();
  };
  list.onkeydown = (e) => {
    const key = (e as KeyboardEvent).key;
    if (key !== "ArrowDown" && key !== "ArrowUp")
      return;
    e.preventDefault();
    const current = e.target as HTMLElement;
    ((key === "ArrowDown" ? current.nextElementSibling : current.previousElementSibling) as HTMLElement | null)?.focus();
  };
  return (data: Model, key: string) => {
    model = data;
    selected = key;
    redraw(false);
  };
}
