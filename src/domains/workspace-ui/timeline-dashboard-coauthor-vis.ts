import type { CoauthorPairStat, CollaborationCluster, TeamSizeBucket } from "../../services/publication-timeline/coauthor-stats";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { svgEl } from "./timeline-dashboard-charts";

export const COAUTHOR_PALETTE = ["#94a3b8", "#38bdf8", "#2f6fed", "#8b5cf6", "#0ea598"];

function makeSvgActionable(el: Element, label: string, onActivate: () => void) {
  el.setAttribute("role", "button");
  el.setAttribute("tabindex", "0");
  el.setAttribute("aria-label", label);
  el.addEventListener("click", onActivate);
  el.addEventListener("keydown", (e: Event) => {
    const ke = e as KeyboardEvent;
    if (ke.key === "Enter" || ke.key === " ") {
      ke.preventDefault();
      onActivate();
    }
  });
}

export function renderTeamDonut(doc: Document, container: HTMLElement, buckets: readonly TeamSizeBucket[], collaborationRate: number) {
  const wrap = add(container, "div", "coauthor-donut-wrap");
  const svg = svgEl(doc, "svg", { viewBox: "0 0 120 120", class: "coauthor-donut-svg", role: "img" });
  const radius = 44;
  const circ = 2 * Math.PI * radius;
  const total = Math.max(1, buckets.reduce((s, b) => s + b.count, 0));
  let offset = 0;
  svg.append(svgEl(doc, "circle", { "cx": "60", "cy": "60", "r": String(radius), "fill": "none", "stroke": "var(--surface-2)", "stroke-width": "14" }));
  buckets.forEach((b, i) => {
    if (!b.count)
      return;
    const dash = (b.count / total) * circ;
    const seg = svgEl(doc, "circle", { "cx": "60", "cy": "60", "r": String(radius), "fill": "none", "stroke": COAUTHOR_PALETTE[i % COAUTHOR_PALETTE.length], "stroke-width": "14", "stroke-dasharray": `${dash} ${circ - dash}`, "stroke-dashoffset": String(-offset), "transform": "rotate(-90 60 60)" });
    const tip = svgEl(doc, "title", {});
    tip.textContent = `${b.label} ${t("coauthorTeamUnit")}: ${b.count} (${b.share}%)`;
    seg.append(tip);
    svg.append(seg);
    offset += dash;
  });
  const valText = svgEl(doc, "text", { "x": "60", "y": "58", "text-anchor": "middle", "font-size": "18", "font-weight": "720", "fill": "var(--text)" });
  valText.textContent = `${collaborationRate}%`;
  const subText = svgEl(doc, "text", { "x": "60", "y": "73", "text-anchor": "middle", "font-size": "8.5", "fill": "var(--muted)" });
  subText.textContent = t("coauthorRate");
  svg.append(valText, subText);
  wrap.append(svg);

  const legend = add(wrap, "div", "coauthor-donut-legend");
  buckets.forEach((b, i) => {
    const row = add(legend, "div", "coauthor-legend-row");
    const left = add(row, "span", "coauthor-legend-left");
    add(left, "span", "coauthor-dot").style.background = COAUTHOR_PALETTE[i % COAUTHOR_PALETTE.length];
    left.append(doc.createTextNode(`${b.label} ${t("coauthorTeamUnit")}`));
    add(row, "strong", "", `${b.count} · ${b.share}%`);
  });
}

export function renderInferredTeamsGrid(
  container: HTMLElement,
  clusters: readonly CollaborationCluster[],
  threshold: number,
  onDrillTeam: (cluster: CollaborationCluster) => void,
) {
  container.replaceChildren();
  if (!clusters.length) {
    add(container, "p", "muted", `${t("coauthorTeamsNone")} (≥${threshold})`);
    return;
  }
  const grid = add(container, "div", "coauthor-clusters");
  for (const cluster of clusters) {
    const btn = add(grid, "button", "coauthor-cluster");
    btn.type = "button";
    btn.setAttribute("aria-label", `${t("coauthorTeamInferred")} #${cluster.id} · ${cluster.memberCount} ${t("coauthorClusterMembers")} · ${cluster.paperCount} ${t("authorColTotal")}`);
    const top = add(btn, "div", "coauthor-cluster-top");
    add(top, "span", "coauthor-cluster-badge", `${t("coauthorTeamInferred")} #${cluster.id} · ≥${cluster.minSharedPapers}`);
    add(top, "strong", "", `${cluster.paperCount} ${t("authorColTotal")}`);
    const meta = add(btn, "div", "coauthor-cluster-meta");
    add(meta, "span", "muted", `${cluster.memberCount} ${t("coauthorClusterMembers")} · ${t("coauthorTeamUniqueNote")}`);
    const chips = add(btn, "div", "coauthor-member-chips");
    for (const member of cluster.members.slice(0, 6))
      add(chips, "span", "coauthor-mchip", member);
    if (cluster.memberCount > 6)
      add(chips, "span", "coauthor-mchip", `+${cluster.memberCount - 6}`);
    btn.onclick = () => onDrillTeam(cluster);
  }
}

export function renderCoauthorNetwork(
  doc: Document,
  container: HTMLElement,
  pairs: readonly CoauthorPairStat[],
  onDrillPair: (pair: CoauthorPairStat) => void,
  onFilterAuthor: (name: string) => void,
  options?: { maxNodes?: number; maxEdges?: number; compact?: boolean },
) {
  container.replaceChildren();
  const maxNodes = options?.maxNodes ?? 12;
  const maxEdges = options?.maxEdges ?? 28;
  const degree = new Map<string, number>();
  for (const p of pairs.slice(0, 48)) {
    degree.set(p.authorA, (degree.get(p.authorA) ?? 0) + p.sharedPapers);
    degree.set(p.authorB, (degree.get(p.authorB) ?? 0) + p.sharedPapers);
  }
  const nodes = [...degree.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, maxNodes);
  if (nodes.length < 2) {
    add(container, "p", "muted", t("coauthorEmpty"));
    return;
  }
  const nodeNames = new Set(nodes.map(n => n[0]));
  const edges = pairs.filter(p => nodeNames.has(p.authorA) && nodeNames.has(p.authorB)).slice(0, maxEdges);
  const maxEdge = Math.max(1, ...edges.map(e => e.sharedPapers));
  const maxDeg = Math.max(1, ...nodes.map(n => n[1]));
  const width = options?.compact ? 460 : 480;
  const height = options?.compact ? 290 : 316;
  const cx = width / 2;
  const cy = height / 2;
  const radius = options?.compact ? 94 : 104;
  const pos = new Map<string, { x: number; y: number }>();
  nodes.forEach(([name], i) => {
    const angle = (Math.PI * 2 * i) / nodes.length - Math.PI / 2;
    pos.set(name, { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
  });

  const svg = svgEl(doc, "svg", {
    "viewBox": `0 0 ${width} ${height}`,
    "class": options?.compact ? "coauthor-net-svg coauthor-net-compact" : "coauthor-net-svg",
    "role": "group",
    "aria-label": t("coauthorTopChart"),
  });

  for (const edge of edges) {
    const a = pos.get(edge.authorA)!;
    const b = pos.get(edge.authorB)!;
    const weight = edge.sharedPapers / maxEdge;
    const line = svgEl(doc, "line", {
      "x1": String(Math.round(a.x * 10) / 10),
      "y1": String(Math.round(a.y * 10) / 10),
      "x2": String(Math.round(b.x * 10) / 10),
      "y2": String(Math.round(b.y * 10) / 10),
      "stroke": edge.isRepeat ? "var(--accent-3)" : "var(--subtle)",
      "stroke-width": String(Math.round((1.4 + weight * 4) * 10) / 10),
      "stroke-opacity": String(Math.round((0.32 + weight * 0.58) * 100) / 100),
      "stroke-linecap": "round",
      "class": "coauthor-net-edge",
    });
    const edgeLabel = `${edge.authorA} × ${edge.authorB}: ${edge.sharedPapers}`;
    const tip = svgEl(doc, "title", {});
    tip.textContent = edgeLabel;
    line.append(tip);
    makeSvgActionable(line, edgeLabel, () => onDrillPair(edge));
    svg.append(line);
  }

  nodes.forEach(([name, deg], i) => {
    const p = pos.get(name)!;
    const nr = 7 + (deg / maxDeg) * 8.5;
    const circle = svgEl(doc, "circle", {
      "cx": String(Math.round(p.x * 10) / 10),
      "cy": String(Math.round(p.y * 10) / 10),
      "r": String(Math.round(nr * 10) / 10),
      "fill": COAUTHOR_PALETTE[(i + 1) % COAUTHOR_PALETTE.length],
      "stroke": "var(--paper)",
      "stroke-width": "2",
      "class": "coauthor-net-node",
    });
    const nodeLabel = `${name} (${deg})`;
    const tip = svgEl(doc, "title", {});
    tip.textContent = nodeLabel;
    circle.append(tip);
    makeSvgActionable(circle, nodeLabel, () => onFilterAuthor(name));

    const angle = Math.atan2(p.y - cy, p.x - cx);
    const lx = p.x + Math.cos(angle) * (nr + 12);
    const ly = p.y + Math.sin(angle) * (nr + 12) + 3;
    const label = svgEl(doc, "text", {
      "x": String(Math.round(lx * 10) / 10),
      "y": String(Math.round(ly * 10) / 10),
      "text-anchor": Math.cos(angle) > 0.25 ? "start" : Math.cos(angle) < -0.25 ? "end" : "middle",
      "font-size": "10",
      "font-weight": "580",
      "fill": "var(--text)",
      "class": "coauthor-net-label",
    });
    label.textContent = name.length > 15 ? `${name.slice(0, 14)}…` : name;
    label.addEventListener("click", () => onFilterAuthor(name));
    svg.append(circle, label);
  });

  container.append(svg);
}
