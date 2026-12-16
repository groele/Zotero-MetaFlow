import { setupHorizontalTabs } from "./settings-tabs";

/** Keep one disclosure level while retaining the controls in their functional groups. */
export function setupFunctionCards(pane: Element) {
  const doc = pane.ownerDocument!;
  for (const group of [...pane.querySelectorAll<HTMLElement>("groupbox")].reverse()) {
    if (group.parentElement?.matches(".metaref-setting-card"))
      continue;
    const heading = group.querySelector(":scope > label");
    if (!heading)
      continue;
    const top = group.parentElement === pane;
    const card = doc.createElementNS("http://www.w3.org/1999/xhtml", top ? "details" : "section");
    card.className = `metaref-setting-card ${top ? "metaref-section-card" : "metaref-static-card"}`;
    const summary = doc.createElementNS("http://www.w3.org/1999/xhtml", top ? "summary" : "header");
    if (top)
      card.setAttribute("data-task", group.getAttribute("data-task") || "overview");
    if (!top)
      summary.className = "metaref-card-heading";
    summary.append(heading);
    group.before(card);
    card.append(summary, group);
  }
  for (const detail of pane.querySelectorAll(".metaref-setting-card:not(.metaref-collapsible-card)")) {
    if (detail.querySelector(":scope > groupbox, :scope > .metaref-card-body"))
      continue;
    const body = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
    body.className = "metaref-card-body";
    body.append(...[...detail.children].filter(child => child.localName !== "summary" && !child.classList.contains("metaref-card-heading")));
    detail.append(body);
  }
  for (const parent of pane.querySelectorAll("groupbox, .indented-pref")) {
    const runs: Element[][] = [];
    for (const child of [...parent.children]) {
      if (!child.matches(".metaref-check-option"))
        continue;
      const previous = child.previousElementSibling;
      if (previous && runs.at(-1)?.includes(previous))
        runs.at(-1)!.push(child);
      else
        runs.push([child]);
    }
    for (const run of runs.filter(run => run.length > 1)) {
      const grid = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
      grid.className = "metaref-choice-grid";
      run[0].before(grid);
      grid.append(...run);
    }
  }
  [...pane.querySelectorAll<HTMLDetailsElement>(":scope > .metaref-section-card")].forEach((card, index) => {
    card.open = index === 0;
  });
  for (const section of pane.querySelectorAll<HTMLElement>(".metaref-collapsible-card")) {
    const heading = section.querySelector(":scope > header")!;
    const detail = doc.createElementNS("http://www.w3.org/1999/xhtml", "details");
    detail.className = "metaref-setting-card metaref-section-card";
    const summary = doc.createElementNS("http://www.w3.org/1999/xhtml", "summary");
    const title = doc.createElementNS("http://www.w3.org/1999/xhtml", "h2");
    doc.l10n!.setAttributes(title, heading.getAttribute("data-l10n-id")!);
    summary.append(title);
    heading.remove();
    section.className = "metaref-card-body";
    const overviewCard = section.id === "metaref-workflow-settings" || section.id === "metaref-online-workflow-groups";
    detail.setAttribute("data-task", overviewCard ? "overview" : "online");
    detail.append(summary, section);
    const remote = pane.querySelector(":scope > details[data-task=online] > groupbox");
    pane.insertBefore(detail, remote?.parentElement ?? null);
  }
  setupHorizontalTabs(pane);
}
