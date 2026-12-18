export interface AttachmentAuditCandidate {
  id: number;
  title: string;
  contentType: string;
  linkMode: number;
  filePath?: string | null;
  exists: boolean;
  fileSize?: number;
  sha256?: string;
  annotationCount: number;
  dateModifiedMs: number;
}

export interface DuplicateAttachmentGroup {
  sha256: string;
  keep: AttachmentAuditCandidate;
  redundant: AttachmentAuditCandidate[];
}

export interface ItemHygieneReport {
  isUntitledIncomplete: boolean;
  brokenAttachments: AttachmentAuditCandidate[];
  duplicateGroups: DuplicateAttachmentGroup[];
}

const UNTITLED_PLACEHOLDER_RE = /^(?:untitled|no title|无标题|未命名|new item)$/i;

export function isUntitledIncompleteItem(input: {
  title: string;
  creatorsCount: number;
  doi?: string;
  url?: string;
}): boolean {
  const title = (input.title || "").trim();
  const emptyTitle = !title || UNTITLED_PLACEHOLDER_RE.test(title);
  if (!emptyTitle)
    return false;
  return input.creatorsCount === 0 && !(input.doi || "").trim() && !(input.url || "").trim();
}

function compareKeepPriority(a: AttachmentAuditCandidate, b: AttachmentAuditCandidate): number {
  // 1. Preserve attachment with the most Zotero annotations
  if (b.annotationCount !== a.annotationCount)
    return b.annotationCount - a.annotationCount;
  // 2. Preserve earlier original attachment
  if (a.dateModifiedMs !== b.dateModifiedMs)
    return a.dateModifiedMs - b.dateModifiedMs;
  // 3. Deterministic tie-breaker by lower item ID
  return a.id - b.id;
}

export function analyzeItemAttachmentHygiene(
  itemInfo: { title: string; creatorsCount: number; doi?: string; url?: string },
  attachments: readonly AttachmentAuditCandidate[],
): ItemHygieneReport {
  const isUntitledIncomplete = isUntitledIncompleteItem(itemInfo);
  const brokenAttachments: AttachmentAuditCandidate[] = [];
  const byHash = new Map<string, AttachmentAuditCandidate[]>();

  for (const att of attachments) {
    // Skip linked URLs (linkMode === 3 in Zotero; linkMode === 2 is LINKED_FILE used by Attanger)
    if (att.linkMode === 3)
      continue;
    if (!att.exists) {
      brokenAttachments.push(att);
      continue;
    }
    if (att.sha256) {
      const bucket = byHash.get(att.sha256) ?? [];
      bucket.push(att);
      byHash.set(att.sha256, bucket);
    }
  }

  const duplicateGroups: DuplicateAttachmentGroup[] = [];
  for (const [sha256, group] of byHash.entries()) {
    if (group.length < 2)
      continue;
    const sorted = [...group].sort(compareKeepPriority);
    duplicateGroups.push({
      sha256,
      keep: sorted[0],
      redundant: sorted.slice(1),
    });
  }

  return {
    isUntitledIncomplete,
    brokenAttachments,
    duplicateGroups,
  };
}

export async function computeBytesSha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const view = new Uint8Array(bytes.byteLength);
    view.set(bytes);
    const digest = await subtle.digest("SHA-256", view.buffer);
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  throw new Error("SHA-256 unavailable");
}

export async function readLocalFileAuditMeta(filePath: string, hash = true): Promise<{
  exists: boolean;
  fileSize?: number;
  sha256?: string;
  unverified?: boolean;
}> {
  const io = (globalThis as any).IOUtils;
  try {
    if (!await io.exists(filePath))
      return { exists: false };
    if (!hash)
      return { exists: true };
    const fileSize = (await io.stat?.(filePath))?.size;
    if (fileSize === 0)
      return { exists: true, unverified: true };
    const sha256 = io.computeHexDigest
      ? await io.computeHexDigest(filePath, "sha256")
      : await computeBytesSha256Hex(await io.read(filePath));
    if (/^[a-f0-9]{64}$/.test(sha256))
      return { exists: true, fileSize, sha256 };
  }
  catch {
    // An access failure is neither proof of loss nor evidence of duplication.
  }
  return { exists: true, unverified: true };
}
