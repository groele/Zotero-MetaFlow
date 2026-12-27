import type { AuthorProfile } from "../../services/authors/author-profile";
import type { AuthorStatRow } from "../../services/publication-timeline/author-stats";
import { add } from "../../services/publication-timeline/timeline-view";
import { renderIdentityEvidence } from "./author-identity-evidence";
import { cacheLabel, profileLabel as label } from "./author-profile-label";

type Drill = (keys: string[], label: string) => void;

function evidenceButton(parent: HTMLElement, text: string, items: string[], drill: Drill, cls = "author-evidence-link") {
  const button = add(parent, "button", cls, text);
  button.type = "button";
  button.onclick = () => drill(items, text);
  return button;
}

export function renderProfileEvidence(container: HTMLElement, author: AuthorStatRow, data: AuthorProfile, drill: Drill) {
  const profile = add(container, "div", "author-profile-evidence");
  const sources = add(profile, "div", "author-evidence-sources");
  if (data.verifiedKeys.length) {
    evidenceButton(sources, label("matched", { n: data.verifiedKeys.length, total: author.totalPapers }), data.verifiedKeys, drill);
    add(sources, "span", "muted", cacheLabel(data.expires));
  }
  else {
    add(sources, "span", "muted", label("local"));
  }
  renderIdentityEvidence(profile, author, data, drill);
  if (!data.samples.length && !data.affiliations.length)
    return;
  const grid = add(profile, "div", "author-evidence-grid");
  if (data.affiliations.length) {
    const panel = add(grid, "div", "author-evidence-panel");
    add(panel, "strong", "author-detail-box-title", label("institutions"));
    const list = add(panel, "div", "");
    const draw = (limit: number) => {
      list.replaceChildren();
      for (const aff of data.affiliations.slice(0, limit)) {
        const row = evidenceButton(list, aff.name, aff.keys, drill, "author-evidence-record");
        const span = aff.earliest === aff.latest ? aff.latest : `${aff.earliest}–${aff.latest}`;
        add(row, "span", "muted", [span, label("papers", { count: aff.keys.length })].filter(Boolean).join(" · "));
      }
      if (limit < data.affiliations.length) {
        const more = add(list, "button", "author-evidence-link", label("more", { count: data.affiliations.length - limit }));
        more.type = "button";
        more.onclick = () => draw(limit + 8);
      }
    };
    draw(3);
    add(panel, "div", "muted", label("institution-note"));
  }
  if (data.samples.length) {
    const panel = add(grid, "div", "author-evidence-panel");
    add(panel, "strong", "author-detail-box-title", label("recent"));
    for (const paper of data.samples) {
      const row = evidenceButton(panel, paper.title, [paper.key], drill, "author-evidence-record");
      const position = label("position", { n: paper.position, total: paper.total });
      add(row, "span", "muted", [paper.year, paper.journal, position, paper.corresponding && label("corresponding")].filter(Boolean).join(" · "));
    }
  }
}
