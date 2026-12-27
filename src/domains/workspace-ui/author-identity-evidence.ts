import type { AuthorProfile } from "../../services/authors/author-profile";
import type { AuthorStatRow } from "../../services/publication-timeline/author-stats";
import { add } from "../../services/publication-timeline/timeline-view";
import { getString } from "../../utils/locale";

function label(key: string, args: Record<string, number | string> = {}) {
  return getString(`author-identity-${key}` as any, { args });
}

export function renderIdentityEvidence(
  profile: HTMLElement,
  author: AuthorStatRow,
  data: AuthorProfile,
  drill: (keys: string[], label: string) => void,
) {
  const ev = author.identityEvidence;
  if (!ev)
    return;
  const panel = add(profile, "details", "author-identification");
  panel.dataset.status = ev.status;
  panel.open = ev.status === "review";
  const summary = add(panel, "summary", "", label(ev.status, { n: ev.linkedPapers, count: ev.aliases.length }));
  summary.title = label("explain");
  for (const reason of ev.reasons)
    add(panel, "p", "", label(`reason-${reason}`));
  if (data.split && ev.status === "verified")
    add(panel, "p", "", label("separate"));
  const list = add(panel, "div", "");
  const draw = (limit: number) => {
    list.replaceChildren();
    for (const group of data.bylines.slice(0, limit)) {
      const row = add(list, "div", "signature");
      const action = add(row, "button", "author-evidence-link", label("byline", { name: group.local, n: group.keys.length }));
      action.type = "button";
      action.onclick = () => drill(group.keys, group.local);
      if (group.upstream && group.upstream !== group.local)
        add(row, "span", "", label("matched", { name: group.upstream }));
      add(row, "span", "muted", label(`method-${group.method}`));
    }
    if (data.bylines.length > limit) {
      const more = add(list, "button", "author-evidence-link", label("more", { n: data.bylines.length - limit }));
      more.type = "button";
      more.onclick = () => draw(limit + 10);
    }
  };
  draw(5);
}
