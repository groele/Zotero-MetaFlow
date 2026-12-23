import { journalKey } from "../../services/publication-timeline/dashboard-data";

export type JournalSort = "name" | "n" | "total" | "median";

export interface JournalListState {
  favorites: string[];
  recent: string[];
  grouped: boolean;
  expanded: Set<string>;
}

export interface JournalStatLike {
  name: string;
  n: number;
  total: number;
  median: number | null;
}

const STOP_WORDS = new Set(["of", "and", "the", "in", "for"]);

export function journalMatches(title: string, query: string): boolean {
  const words = journalKey(title)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const tokens = journalKey(query)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const initials = words
    .filter(w => !STOP_WORDS.has(w))
    .map(w => w[0])
    .join("");
  const joined = tokens.join("");
  return tokens.every(s => words.some(w => w.includes(s))) || initials.includes(joined) || words.join("").includes(joined);
}

export function loadJournalListState(pref: string, enabled: boolean): JournalListState {
  const state: JournalListState = {
    favorites: [],
    recent: [],
    grouped: enabled,
    expanded: new Set<string>(),
  };
  try {
    const data = JSON.parse(String(Zotero.Prefs.get(pref, true) || "{}"));
    state.grouped = enabled && data.grouped !== false;
    if (Array.isArray(data.expanded))
      state.expanded = new Set(data.expanded.filter((k: unknown) => typeof k === "string"));
    if (Array.isArray(data.favorites))
      state.favorites = data.favorites;
    if (Array.isArray(data.recent))
      state.recent = data.recent;
  }
  catch (error) {
    Zotero.debug?.(`[MetaFlow] Ignored invalid journalList preference: ${String(error)}`);
  }
  return state;
}

export function saveJournalListState(pref: string, state: JournalListState): void {
  Zotero.Prefs.set(
    pref,
    JSON.stringify({
      favorites: state.favorites,
      recent: state.recent,
      grouped: state.grouped,
      expanded: [...state.expanded],
    }),
    true,
  );
}

export function compareJournalStats(
  a: JournalStatLike,
  b: JournalStatLike,
  sort: JournalSort,
  ascending: boolean,
  label: (name: string) => string,
): number {
  if (sort === "median" && (a.median === null || b.median === null))
    return Number(a.median === null) - Number(b.median === null);
  const diff = sort === "name" ? label(a.name).localeCompare(label(b.name)) : Number(a[sort]) - Number(b[sort]);
  return (ascending ? diff : -diff) || label(a.name).localeCompare(label(b.name));
}

export function bindJournalListKeyboard(list: HTMLElement): void {
  list.onkeydown = (e) => {
    const key = (e as KeyboardEvent).key;
    const current = e.target as HTMLElement;
    const group = current.closest(".journal-item");
    if ((key === "ArrowRight" || key === "ArrowLeft") && group?.classList.contains("publisher-row")) {
      const toggle = group.querySelector<HTMLButtonElement>(".publisher-toggle");
      if (toggle && !toggle.disabled && toggle.getAttribute("aria-expanded") !== String(key === "ArrowRight")) {
        e.preventDefault();
        toggle.click();
      }
      return;
    }
    if (key !== "ArrowDown" && key !== "ArrowUp")
      return;
    e.preventDefault();
    (key === "ArrowDown" ? group?.nextElementSibling : group?.previousElementSibling)?.querySelector<HTMLElement>("[data-journal]")?.focus();
  };
}
