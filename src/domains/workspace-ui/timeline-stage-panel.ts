import type { dashboardData } from "../../services/publication-timeline/dashboard-data";
import type { Stage, StageGroup, StageSelection, StageSummary } from "../../services/publication-timeline/stage-analysis";
import type { Rows } from "./submission-patterns";
import { buildStageExportRows, stageCsv, stageGroups, stageKeys, stageSummary } from "../../services/publication-timeline/stage-analysis";
import { add, button, t } from "../../services/publication-timeline/timeline-view";
import { renderMultiJournalStageTrend, renderStageAnnualChart } from "./timeline-stage-trend";

export interface StageOptions {
  stage: StageSelection;
  annual: boolean;
}

type SortKey = "default" | "scope" | "year" | "valid" | "p50" | "mean";

interface StageDisplayRow {
  group: StageGroup;
  stage: Stage;
  scopeLabel: string;
  yearLabel: string;
  summary: StageSummary;
  cells: (string | number | null)[];
}

const STAGE_PANEL_CSS = `
.stage-controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.stage-controls .mf-small[aria-pressed="true"]{background:var(--tint);border-color:var(--tint-border);color:var(--accent);font-weight:620}
.stage-note{margin:0 0 12px;line-height:1.65;font-size:12px;color:var(--muted)}
.stage-note summary{cursor:pointer;list-style-position:inside}
.stage-note p{margin:5px 0 0;padding-inline-start:15px}
.stage-trend-box{margin:0 0 14px;min-width:0;padding:14px 16px 10px;background:var(--surface);border:1px solid var(--rule);border-radius:11px;font-variant-numeric:tabular-nums}
.stage-trend-head,.stage-key,.stage-foot{display:flex;align-items:center;gap:8px 16px;flex-wrap:wrap}
.stage-trend-head,.stage-foot{justify-content:space-between}
.stage-trend-head strong{font-size:13.5px;font-weight:640}
.stage-range,.stage-key,.stage-foot{color:var(--muted);font-size:12px;font-weight:400}
.stage-range{display:inline-block;margin-inline-start:12px}
.stage-key>span{display:inline-flex;align-items:center;gap:6px}
.stage-key>span:before{content:"";background:var(--accent);width:9px;height:9px;border-radius:10px}
.stage-key>.stage-key-bar:before{width:7px;height:16px;opacity:.32}
.stage-key .stage-compact{font-size:12px;min-height:26px;padding:3px 9px}
.stage-compact[aria-pressed=true]{color:var(--accent);background:var(--tint);border-color:var(--tint-border)}
.stage-frame{display:grid;grid-template-columns:42px minmax(0,1fr);margin:6px 0 0}
.stage-axis{position:relative;color:var(--muted);font-size:11.5px}
.stage-axis span{position:absolute;right:10px;transform:translateY(-50%)}
.stage-viewport{overflow-x:auto;scrollbar-width:thin;direction:rtl}
.stage-viewport{mask-image:linear-gradient(to right,transparent,#000 12px,#000 calc(100% - 12px),transparent)}
.stage-plot{direction:ltr;position:relative;height:224px}
.stage-trend-svg{display:block;overflow:visible}
.stage-trend-svg circle{cursor:pointer}
.stage-trend-svg circle:is(:hover,:focus-visible){stroke:var(--text);outline:none}
.stage-tick,.stage-value{position:absolute;transform:translateX(-50%);text-align:center;white-space:nowrap;font-size:12px;font-weight:600}
.stage-tick{top:182px}
.stage-tick small{display:block;color:var(--muted);font-size:11.5px;font-weight:400}
.stage-value{background:var(--surface);padding:0 3px;color:var(--accent);pointer-events:none;border-radius:4px}
.stage-break{position:absolute;top:24px;height:148px;border-inline:1px dashed var(--rule-strong);background:repeating-linear-gradient(-45deg,transparent 0 6px,var(--rule) 6px 7px);display:grid;place-items:center;color:var(--muted)}
.stage-break span{background:var(--surface);padding:2px 6px;font-weight:600}
.stage-gap{color:var(--muted);font-size:11.5px;font-weight:400}
.stage-foot:not(:empty){border-top:1px solid var(--rule);margin-top:6px;padding-top:8px;font-size:11.5px}
.stage-gap-note{margin-inline-start:auto}
.stage-table-wrap{overflow-x:auto;scrollbar-width:thin}
.stage-table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:12.5px;white-space:nowrap}
.stage-table th,.stage-table td{padding:7px 9px;border-bottom:1px solid var(--rule);text-align:end}
.stage-table th:nth-child(-n+3),.stage-table td:nth-child(-n+3){text-align:start}
.stage-table thead th{background:var(--surface);color:var(--muted);font-size:11.5px;font-weight:600}
.stage-table tbody tr:hover{background:var(--surface)}
.stage-table .stage-sort{padding:0;border:0;background:transparent;color:inherit;font:inherit;font-weight:600}
.stage-table .stage-sort:hover{color:var(--text);background:transparent}
.stage-table .stage-sort[data-direction]:not([data-direction=""]){color:var(--accent)}
.stage-table .stage-sort::after{content:attr(data-direction)}
.stage-table .stage-p50{font-weight:700;color:var(--accent)}
.stage-table .stage-drill{padding:2px 8px;font-size:12px;border-radius:999px;background:var(--surface-2);border:1px solid var(--rule)}
.stage-table .stage-drill:hover{background:var(--tint);border-color:var(--tint-border);color:var(--accent)}
.stage-table .stage-drill.is-warn{background:var(--soft);border-color:var(--soft-border);color:var(--warn)}
.stage-table .stage-drill.is-bad{background:var(--danger-soft);border-color:color-mix(in srgb,var(--danger) 30%,transparent);color:var(--danger)}
.stage-more{margin-top:10px}
.stage-empty{padding:20px 10px;text-align:center;color:var(--muted);font-size:12.5px}
`;

function anomalyTip(summary: StageSummary) {
  const parts: string[] = [];
  if (summary.anomalies.inverted)
    parts.push(`${t("reason-inverted")} (${summary.anomalies.inverted})`);
  if (summary.anomalies.doiMismatch)
    parts.push(`${t("reason-doi")} (${summary.anomalies.doiMismatch})`);
  if (summary.anomalies.needsReview)
    parts.push(`${t("reason-review")} (${summary.anomalies.needsReview})`);
  if (summary.anomalies.invalidDate)
    parts.push(`${t("invalid")} (${summary.anomalies.invalidDate})`);
  return parts.join(" · ");
}

function compareNullableNum(a: number | null, b: number | null, asc: boolean) {
  if (a === null && b === null)
    return 0;
  if (a === null)
    return 1;
  if (b === null)
    return -1;
  return asc ? a - b : b - a;
}

export function renderStagePanel(
  card: HTMLElement,
  owner: Window,
  model: ReturnType<typeof dashboardData>,
  picks: Set<string> | null,
  scope: string,
  axis: string,
  period: string,
  options: StageOptions,
  drill: (rows: Rows, label: string, stage?: Stage) => void,
) {
  add(card, "style", "", STAGE_PANEL_CSS);
  const cardHead = card.querySelector<HTMLElement>(".card-head") || add(card, "div", "card-head");
  const controls = add(cardHead, "div", "stage-controls");

  const select = add(controls, "select", "stage-select");
  select.setAttribute("aria-label", t("stageName"));
  add(select, "option", "", t("filterAll")).value = "all";
  for (const key of stageKeys)
    add(select, "option", "", t(key)).value = key;
  select.value = options.stage;

  const annual = button(controls, "stageAnnual", () => {
    options.annual = !options.annual;
    refresh();
  });

  const labels = [
    t("stageScope"),
    t("stageYear"),
    t("stageName"),
    t("stageN"),
    t("stageValid"),
    t("stageCoverage"),
    t("stageMissing"),
    t("stageExcluded"),
    "P25",
    "P50",
    "P75",
    t("stageMean"),
  ];
  const activeRows = () => (picks ? model.period : model.rows);
  const currentGroups = () => stageGroups(activeRows(), Boolean(picks), picks ?? new Set(), options.annual);

  const save = button(controls, "stageCSV", async () => {
    const data = buildStageExportRows({
      groups: currentGroups(),
      journals: model.journals,
      scope,
      axis,
      period,
      unknownLabel: t("unknown"),
      stageLabel: key => t(key),
    });
    const { FilePicker } = (owner as any).ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
    const picker = new FilePicker();
    picker.init(owner, t("stageCSV"), picker.modeSave ?? 1);
    picker.appendFilter("CSV", "*.csv");
    picker.defaultString = "MetaFlow-Intervals.csv";
    const result = await picker.show();
    if ((result === picker.returnOK || result === picker.returnReplace) && picker.file) {
      await Zotero.File.putContentsAsync(picker.file, `\uFEFF${stageCsv([[t("stageAxis"), t("stagePeriod"), ...labels], ...data])}`);
      save.textContent = `${t("saved")} · ${data.length}`;
    }
  });

  const note = add(card, "details", "stage-note");
  add(note, "summary", "", t("stageReading"));
  add(note, "p", "", t("stageNote"));
  const trendSlot = add(card, "div", "");
  const wrap = add(card, "div", "stage-table-wrap");
  const table = add(wrap, "table", "stage-table");
  const headerRow = add(add(table, "thead", ""), "tr", "");

  let sortKey: SortKey = "default";
  let sortAsc = true;
  const sortButtons = new Map<SortKey, HTMLButtonElement>();
  const sortableCols = new Map<number, SortKey>([[0, "scope"], [1, "year"], [4, "valid"], [9, "p50"], [11, "mean"]]);

  labels.forEach((label, idx) => {
    const th = add(headerRow, "th", "");
    const key = sortableCols.get(idx);
    if (!key) {
      th.textContent = label;
      return;
    }
    const btn = add(th, "button", "stage-sort", label);
    btn.type = "button";
    btn.dataset.direction = "";
    btn.onclick = () => {
      if (sortKey === key) {
        sortAsc = !sortAsc;
      }
      else {
        sortKey = key;
        sortAsc = key === "scope" || key === "p50" || key === "mean";
      }
      renderRows();
    };
    sortButtons.set(key, btn);
  });

  const body = add(table, "tbody", "");
  const empty = add(card, "div", "stage-empty", t("none"));
  const more = button(card, "stageMore", appendPage);
  more.classList.add("stage-more");

  let rowsList: StageDisplayRow[] = [];
  let offset = 0;

  function buildDisplayRow(group: StageGroup, stage: Stage): StageDisplayRow {
    const scopeLabel = group.journal
      ? (group.journal === "?" ? t("unknown") : model.journals.get(group.journal) || t("unknown"))
      : scope;
    const yearLabel = group.year === "?" ? t("unknown") : group.year || period;
    const summary = stageSummary(group.group, stage);
    const coverageText = summary.coverage === null ? "—" : `${summary.coverage.toFixed(1)}%`;
    const cells = [
      scopeLabel,
      yearLabel,
      t(stage),
      summary.count,
      summary.n,
      coverageText,
      summary.missing.length,
      summary.excluded.length,
      summary.p25,
      summary.p50,
      summary.p75,
      summary.average,
    ];
    return { group, stage, scopeLabel, yearLabel, summary, cells };
  }

  function sortRows(items: StageDisplayRow[]) {
    if (sortKey === "default")
      return items;
    return [...items].sort((a, b) => {
      if (sortKey === "scope")
        return sortAsc ? a.scopeLabel.localeCompare(b.scopeLabel) : b.scopeLabel.localeCompare(a.scopeLabel);
      if (sortKey === "year") {
        if (a.group.year === "?" && b.group.year !== "?")
          return 1;
        if (b.group.year === "?" && a.group.year !== "?")
          return -1;
        return sortAsc ? a.yearLabel.localeCompare(b.yearLabel) : b.yearLabel.localeCompare(a.yearLabel);
      }
      if (sortKey === "valid")
        return sortAsc ? a.summary.n - b.summary.n : b.summary.n - a.summary.n;
      if (sortKey === "p50")
        return compareNullableNum(a.summary.p50, b.summary.p50, sortAsc) || b.summary.n - a.summary.n;
      return compareNullableNum(a.summary.average, b.summary.average, sortAsc) || b.summary.n - a.summary.n;
    });
  }

  function appendPage() {
    for (const item of rowsList.slice(offset, offset + 40)) {
      const { summary, cells, group } = item;
      const tr = add(body, "tr", "");
      const drillBuckets = new Map<number, { rows: Rows; cls: string; extra?: string }>([
        [3, { rows: group.group, cls: "stage-drill" }],
        [4, { rows: summary.valid, cls: "stage-drill" }],
        [6, { rows: summary.missing, cls: "stage-drill is-warn" }],
        [7, { rows: summary.excluded, cls: "stage-drill is-bad", extra: anomalyTip(summary) }],
      ]);
      cells.forEach((value, i) => {
        const cell = add(tr, "td", i === 9 ? "stage-p50" : "");
        const text = `${value ?? "—"}${i === 4 && summary.smallSample ? "*" : ""}`;
        const bucket = drillBuckets.get(i);
        if (bucket && bucket.rows.length) {
          const label = `${cells.slice(0, 3).join(" · ")} · ${labels[i]}`;
          const btn = add(cell, "button", bucket.cls, text);
          btn.type = "button";
          btn.title = bucket.extra ? `${label} · ${bucket.extra}` : label;
          btn.setAttribute("aria-label", btn.title);
          btn.onclick = () => drill(bucket.rows, label, item.stage);
        }
        else {
          cell.textContent = text;
          if (i === 9 && summary.min !== null && summary.max !== null)
            cell.title = `${t("range")} ${summary.min}–${summary.max} ${t("unit")}`;
        }
      });
    }
    offset += 40;
    more.hidden = offset >= rowsList.length;
  }

  function renderRows() {
    for (const [k, btn] of sortButtons)
      btn.dataset.direction = sortKey === k ? (sortAsc ? " ↑" : " ↓") : "";
    rowsList = sortRows(rowsList);
    body.replaceChildren();
    offset = 0;
    appendPage();
  }

  function refresh() {
    annual.setAttribute("aria-pressed", String(options.annual));
    annual.textContent = `${options.annual ? "✓ " : ""}${t("stageAnnual")}`;
    trendSlot.replaceChildren();
    const groups = currentGroups();
    if (options.annual && options.stage !== "all" && groups.length) {
      const stage = options.stage;
      const open = (rows: Rows, label: string) => drill(rows, label, stage);
      if (picks)
        renderMultiJournalStageTrend(trendSlot, model.period, picks, model.journals, stage, open);
      else
        renderStageAnnualChart(trendSlot, model.rows, stage, scope, open);
    }
    const stages = options.stage === "all" ? stageKeys : [options.stage];
    rowsList = groups.flatMap(g => stages.map(key => buildDisplayRow(g, key)));
    save.disabled = !groups.length;
    save.textContent = t("stageCSV");
    const hasRows = rowsList.length > 0;
    wrap.hidden = !hasRows;
    empty.hidden = hasRows;
    if (!hasRows) {
      body.replaceChildren();
      more.hidden = true;
      return;
    }
    renderRows();
  }

  select.onchange = () => {
    options.stage = select.value as StageSelection;
    refresh();
  };
  refresh();
}
