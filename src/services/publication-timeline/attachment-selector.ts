export interface PdfAttachmentCandidate {
  id: number;
  key: string;
  title: string;
  filePath?: string | null;
  contentType: string;
  linkMode: number;
}

export type MainPdfSelectionOutcome
  = | { kind: "selected"; attachment: PdfAttachmentCandidate }
    | { kind: "none" }
    | { kind: "ambiguous"; candidates: PdfAttachmentCandidate[] };

const EXCLUDED_ATTACHMENT_RE = /(?:^|[\s._[\]-])(?:si|supp(?:lement(?:ary)?)?|supporting|esm|moesm\d+|erratum|corrigendum|correction|retraction|snapshot|appendix)(?:$|[\s._\]-])|补充材料|支撑材料|快照/i;
const MAIN_MARKER_RE = /(?:^|[\s._[\]-])(?:main|manuscript|published|article|full[-_ ]?text)(?:$|[\s._\]-])|正文|主手稿/i;
const PREPRINT_MARKER_RE = /\b(?:preprint|arxiv|biorxiv|medrxiv|chemrxiv|ssrn|submitted)\b|预印本|已提交/i;

export function selectMainPdfAttachment(
  attachments: readonly PdfAttachmentCandidate[],
  preferredAttachmentKey?: string,
): MainPdfSelectionOutcome {
  const pdfs = attachments.filter(att =>
    att.contentType === "application/pdf" && att.linkMode !== 2,
  );
  if (!pdfs.length)
    return { kind: "none" };

  if (preferredAttachmentKey) {
    const pinned = pdfs.find(p => p.key === preferredAttachmentKey);
    if (pinned)
      return { kind: "selected", attachment: pinned };
  }

  const nonSuppl = pdfs.filter(p => !EXCLUDED_ATTACHMENT_RE.test(`${p.title} ${p.filePath || ""}`));
  if (nonSuppl.length === 1)
    return { kind: "selected", attachment: nonSuppl[0] };
  if (nonSuppl.length === 0)
    return { kind: "none" };

  const explicitlyMarked = nonSuppl.filter(p => MAIN_MARKER_RE.test(`${p.title} ${p.filePath || ""}`));
  if (explicitlyMarked.length === 1)
    return { kind: "selected", attachment: explicitlyMarked[0] };

  const nonPreprint = nonSuppl.filter(p => !PREPRINT_MARKER_RE.test(`${p.title} ${p.filePath || ""}`));
  if (nonPreprint.length === 1)
    return { kind: "selected", attachment: nonPreprint[0] };

  return { kind: "ambiguous", candidates: nonSuppl };
}
