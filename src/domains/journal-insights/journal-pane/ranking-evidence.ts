import type { RankingEvidence } from "../../../services/journals/ranking-provenance";
import { getString } from "../../../utils/locale";

type MessageID = Parameters<typeof getString>[0];

export function rankingEvidenceText(evidence: RankingEvidence) {
  const source = getString(`journal-evidence-${evidence.source}` as MessageID);
  const unknown = getString("journal-evidence-unknown" as MessageID);
  const year = evidence.year ? String(evidence.year) : unknown;
  const date = evidence.fetchedAt
    ? new Date(evidence.fetchedAt).toISOString().slice(0, 10)
    : evidence.source === "njau" && evidence.year === 2010 ? getString("journal-evidence-bundled" as MessageID) : unknown;
  return getString("journal-evidence-detail" as MessageID, { args: { source, year, date } });
}

export function appendRankingEvidence(doc: Document, section: Element, lines: Record<string, string>) {
  if (!Object.keys(lines).length)
    return;
  const ns = "http://www.w3.org/1999/xhtml";
  const details = doc.createElementNS(ns, "details");
  details.setAttribute("data-journal-evidence", "true");
  details.setAttribute("style", "font-size:13px;margin-top:10px;line-height:1.6;color:var(--fill-secondary);overflow-wrap:anywhere;");
  const summary = doc.createElementNS(ns, "summary");
  summary.textContent = getString("journal-evidence-heading" as MessageID);
  summary.setAttribute("style", "cursor:pointer;");
  details.append(summary);
  for (const line of Object.values(lines)) {
    const row = doc.createElementNS(ns, "div");
    row.setAttribute("style", "margin-top:6px;");
    row.textContent = line;
    details.append(row);
  }
  section.append(details);
}
