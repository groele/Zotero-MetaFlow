import type { dashboardData } from "../../services/publication-timeline/dashboard-data";
import { summarize } from "../../services/publication-timeline/dashboard-data";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { renderHistogram } from "./timeline-dashboard-charts";

export type Rows = ReturnType<typeof dashboardData>["rows"];
export function calendarParts(iso?: string) {
  if (!iso || !/^\d{4}-\d\d-\d\d$/.test(iso))
    return;
  const d = new Date(`${iso}T00:00:00Z`);
  if (!Number.isFinite(+d) || !d.toISOString().startsWith(iso))
    return;
  return { month: d.getUTCMonth(), day: (d.getUTCDay() + 6) % 7, year: d.getUTCFullYear() };
}

export function boxes(parent: HTMLElement, groups: [string, Rows][], drill: (rows: Rows, label: string) => void) {
  const stats = groups.map(([, rows]) => summarize(rows.map(r => r.span)));
  const max = Math.max(1, ...stats.map(s => s.max ?? 0));
  const head = add(parent, "div", "interval-head");
  add(head, "span", "", t("sort-name"));
  const axis = add(head, "span", "interval-axis");
  add(axis, "span", "", "0");
  add(axis, "span", "", String(Math.round(max / 2)));
  add(axis, "span", "", `${max} ${t("unit")}`);
  add(head, "span", "interval-col-r", t("median"));
  add(head, "span", "interval-col-r", t("sampleMeta"));
  const list = add(parent, "div", "interval-list");
  groups.forEach(([name, rows], i) => {
    const s = stats[i];
    const b = add(list, "button", "interval");
    b.type = "button";
    add(b, "span", "interval-name", name);
    const rail = add(b, "span", "rail");
    add(b, "strong", "interval-med", s.median === null ? "—" : `${s.median} ${t("unit")}`);
    add(b, "span", "interval-n", `n=${s.n}`);
    b.disabled = !s.n;
    if (!s.n)
      return;
    for (const [lo, hi, cls] of [[s.min, s.max, "range"], [s.q1, s.q3, "quart"], [s.median, s.median, "mid"]] as const) {
      const line = add(rail, "span", cls);
      line.style.left = `${100 * lo! / max}%`;
      line.style.width = `${100 * (hi! - lo!) / max}%`;
    }
    b.title = `${name} · Min / Q1 / P50 / Q3 / Max · ${[s.min, s.q1, s.median, s.q3, s.max].join(" / ")} ${t("unit")}`;
    b.onclick = () => drill(rows.filter(r => r.span !== null), name);
  });
}

export function submissionBars(parent: HTMLElement, rows: Rows, drill: (r: Rows, l: string) => void) {
  const groups = add(parent, "div", "submission-charts");
  for (const key of ["months", "weekdays"] as const) {
    const labels = t(`${key}-labels`).split("|");
    const buckets = labels.map(() => [] as Rows);
    for (const row of rows) {
      const d = calendarParts(row.view.received?.date);
      if (d && !row.invalid)
        buckets[key === "months" ? d.month : d.day].push(row);
    }
    const group = add(groups, "div", "calendar-group");
    const head = add(group, "div", "cal-head");
    add(head, "strong", "", t(key));
    let peakIdx = -1;
    let peakVal = 0;
    buckets.forEach((b, i) => {
      if (b.length > peakVal) {
        peakVal = b.length;
        peakIdx = i;
      }
    });
    if (peakVal > 0 && peakIdx >= 0)
      add(head, "span", "cal-peak", `${labels[peakIdx]} · ${peakVal}`);
    renderHistogram(group, labels.map((label, i) => ({ label, count: buckets[i].length })), "");
    group.querySelectorAll<HTMLElement>(".hist-col").forEach((el: HTMLElement, i: number) => {
      if (!buckets[i].length)
        return;
      el.tabIndex = 0;
      el.setAttribute("role", "button");
      el.setAttribute("aria-label", el.title);
      el.onclick = () => drill(buckets[i], labels[i]);
      el.onkeydown = (e: Event) => {
        if ((e as KeyboardEvent).key === "Enter")
          el.click();
      };
    });
  }
}
