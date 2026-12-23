import { assert } from "chai";
import { renderStagePanel } from "../../src/domains/workspace-ui/timeline-stage-panel";
import { dashboardData } from "../../src/services/publication-timeline/dashboard-data";

describe("annual stage trend in the native Zotero window", function () {
  it("keeps recent year labels distinct across a long gap at wide and narrow widths", function () {
    const win = Zotero.getMainWindow();
    const doc = win.document;
    const host = doc.createElementNS("http://www.w3.org/1999/xhtml", "div") as HTMLDivElement;
    host.style.cssText = "position:fixed;left:0;top:0;visibility:hidden";
    doc.documentElement!.append(host);
    try {
      const root = host.attachShadow({ mode: "open" });
      const panel = doc.createElementNS("http://www.w3.org/1999/xhtml", "section") as HTMLElement;
      root.append(panel);
      const years = [1993, 2012, 2013, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];
      const model = dashboardData(years.map(year => ({
        libraryID: 1,
        itemKey: String(year),
        key: `1:${year}`,
        journalTitle: "Nature",
        itemType: "journalArticle",
        manual: { updatedAt: 1, received: `${year}-01-01`, accepted: `${year}-02-01` },
      })), 1);
      renderStagePanel(panel, win, model, null, "Nature", "Received", "All", { stage: "cycle", annual: true }, () => {});
      const viewport = panel.querySelector<HTMLElement>(".stage-viewport")!;
      assert.equal(panel.querySelectorAll("circle").length, years.length);
      assert.include(panel.querySelector(".stage-gap")!.textContent, "1994–2011");
      for (const width of [1190, 390]) {
        host.style.width = `${width}px`;
        const labels = [...panel.querySelectorAll(".stage-tick")].map(node => node.getBoundingClientRect());
        assert.isAbove(viewport.clientWidth, 200);
        assert.isAtMost(viewport.clientWidth, width);
        assert.isTrue(labels.every((rect, i) => !i || rect.left > labels[i - 1].right));
        const right = viewport.getBoundingClientRect().right;
        assert.isAtMost(labels.at(-1)!.right, right);
        assert.isAbove(labels.at(-1)!.left, right - 100);
      }
      const compact = viewport.scrollWidth;
      panel.querySelector<HTMLButtonElement>(".stage-compact")!.click();
      assert.isAbove(viewport.scrollWidth, compact);
    }
    finally {
      host.remove();
    }
  });
});
