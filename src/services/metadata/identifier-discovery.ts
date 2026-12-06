import type { IdentifierCandidate } from "./review-policy";
import { getString } from "../../utils/locale";
import { identifiersFromText, normalizeArxiv, normalizeISBN } from "./review-policy";
import { discoverSnapshotIdentifiers, isSnapshotItem } from "./snapshot-reviver";
import { extractIdentifiers } from "./tool-update-metadata/identifiers";
import { normalizeDOI } from "./tool-update-metadata/policy";

export async function discoverIdentifiers(
  item: Zotero.Item,
  signal?: AbortSignal,
  scanPDF = true,
  reviveSnapshots = true,
): Promise<IdentifierCandidate[]> {
  const existing = extractIdentifiers(item);
  const candidates: IdentifierCandidate[] = [];
  const sourceItem = getString("review-source-item");
  const rawExtra = String(item.getField("extra") || "");

  if (existing.DOI)
    candidates.push({ kind: "DOI", value: normalizeDOI(existing.DOI), source: sourceItem });
  if (!existing.DOI) {
    const match = rawExtra.match(/\b(?:doi:\s*|https?:\/\/doi\.org\/)?(10\.\d{4,9}\/[^\s?#&<>"]+)/i);
    const extracted = match ? normalizeDOI(match[1]) : "";
    if (extracted) {
      existing.DOI = extracted;
      candidates.push({ kind: "DOI", value: extracted, source: sourceItem });
    }
  }
  if (existing.arXiv && normalizeArxiv(existing.arXiv))
    candidates.push({ kind: "arXiv", value: normalizeArxiv(existing.arXiv), source: sourceItem });

  const pmidValue = existing.PMID?.trim() || rawExtra.match(/\bPMID\s*[:#]\s*(\d{5,9})\b/i)?.[1] || "";
  if (pmidValue && /^\d+$/.test(pmidValue))
    candidates.push({ kind: "PMID", value: pmidValue, source: sourceItem });

  const pmcidValue = existing.PMCID?.trim() || rawExtra.match(/\bPMCID\s*[:#]\s*(PMC\d{4,10})\b/i)?.[1] || "";
  if (pmcidValue && /^PMC\d+$/i.test(pmcidValue))
    candidates.push({ kind: "PMCID", value: pmcidValue.toUpperCase(), source: sourceItem });

  if ((item.itemType === "book" || item.itemType === "bookSection") && existing.ISBN) {
    for (const value of existing.ISBN.match(/(?:97[89][ -]?)?(?:\d[ -]?){9}[\dX]/gi) || []) {
      if (normalizeISBN(value))
        candidates.push({ kind: "ISBN", value: normalizeISBN(value), source: sourceItem });
    }
  }
  if (reviveSnapshots && isSnapshotItem(item))
    candidates.push(...await discoverSnapshotIdentifiers(item, signal));
  if (candidates.length || !scanPDF)
    return candidates;

  for (const id of item.getAttachments()) {
    signal?.throwIfAborted();
    const attachment = await Zotero.Items.getAsync(id);
    if (!attachment || attachment.deleted || attachment.attachmentContentType !== "application/pdf")
      continue;
    const path = Zotero.Fulltext.getItemCacheFile(attachment).path;
    if (!await IOUtils.exists(path))
      continue;
    const text = new TextDecoder().decode(await IOUtils.read(path, { maxBytes: 32_000 }));
    candidates.push(...identifiersFromText(text, `${getString("review-source-pdf")}: ${attachment.getDisplayTitle()}`));
  }
  signal?.throwIfAborted();
  return [...new Map(candidates.map(candidate => [`${candidate.kind}:${candidate.value}`, candidate])).values()].slice(0, 20);
}
