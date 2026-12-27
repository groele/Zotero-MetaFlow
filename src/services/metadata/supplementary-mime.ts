const MIME_MAP: Record<string, string> = {
  pdf: "application/pdf",
  cif: "chemical/x-cif",
  pdb: "chemical/x-pdb",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
  gz: "application/gzip",
  tar: "application/x-tar",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  txt: "text/plain",
  rtf: "application/rtf",
  xml: "application/xml",
  mp4: "video/mp4",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  tif: "image/tiff",
  tiff: "image/tiff",
};

export function guessMimeType(filename: string): string {
  const ext = (filename.split(".").pop() || "").toLowerCase();
  return MIME_MAP[ext] || "application/octet-stream";
}

// Opaque endpoints (notably PLOS and Wiley) may return PDF, ZIP or Office
// documents from the same URL pattern. Never invent a PDF suffix.
export function resolveDownloadName(name: string, disposition: string, mime: string, bytes: Uint8Array) {
  if (!name.endsWith(".pending"))
    return name;
  let candidate = disposition.match(/filename\*\s*=\s*UTF-8'[^']*'([^;]+)/i)?.[1];
  if (candidate) {
    try {
      candidate = decodeURIComponent(candidate);
    }
    catch {
      candidate = undefined;
    }
  }
  candidate ||= disposition.match(/filename\s*=\s*(?:"([^"]+)"|([^;]+))/i)?.slice(1).find(Boolean);
  const clean = candidate?.split(/[\\/]/).pop()?.trim().replace(/[<>:"|?*\p{Cc}]/gu, "_");
  if (clean && clean.length <= 180 && guessMimeType(clean) !== "application/octet-stream")
    return clean;
  let ext = Object.keys(MIME_MAP).find(k => MIME_MAP[k] === mime.toLowerCase());
  if (!ext && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)
    ext = "pdf";
  if (!ext && bytes[0] === 0x50 && bytes[1] === 0x4B)
    ext = "zip";
  return ext ? name.replace(/\.pending$/, `.${ext}`) : undefined;
}
