import type { SupplementaryFileCandidate } from "./supplementary-patterns";
import { resolveZoteroHost } from "../../kernel/host-globals";
import { requestGET } from "../network/http";
import { guessMimeType, looksLikeHtmlErrorPage } from "./supplementary-patterns";

export const SUPPLEMENTARY_BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

export interface VerifiedAttachRequest {
  url: string;
  filename: string;
  title: string;
  contentType?: string;
  referrer?: string;
  tag?: string;
}

export async function downloadAndAttachVerifiedFile(
  item: Zotero.Item,
  req: VerifiedAttachRequest,
  signal?: AbortSignal,
): Promise<{ ok: true; attachment?: any } | { ok: false; reason: string }> {
  const zotero = resolveZoteroHost();
  const io = (globalThis as any).IOUtils;
  const pathUtils = (globalThis as any).PathUtils;

  if (typeof zotero?.Attachments?.importFromFile === "function" && typeof zotero?.getTempDirectory === "function" && io?.write) {
    let tmpFile = "";
    try {
      const headers: Record<string, string> = { "User-Agent": SUPPLEMENTARY_BROWSER_UA };
      if (req.referrer)
        headers.Referer = req.referrer;
      const res = await requestGET(req.url, {
        responseType: "arraybuffer",
        timeout: 60_000,
        headers,
      }, signal);
      const status = Number(res?.status || 0);
      if (status < 200 || status >= 400 || !(res?.response instanceof ArrayBuffer))
        return { ok: false, reason: `HTTP ${status || "error"}` };

      const bytes = new Uint8Array(res.response);
      const headerCt = String((res as any).getResponseHeader?.("Content-Type") || "").split(";")[0].trim();
      if (looksLikeHtmlErrorPage(bytes, headerCt, req.filename))
        return { ok: false, reason: "Publisher returned HTML login/challenge page instead of file" };

      const mimeType = headerCt && headerCt !== "application/octet-stream"
        ? headerCt
        : req.contentType || guessMimeType(req.filename);
      const tmpDir = zotero.getTempDirectory().path;
      const safeName = `${Date.now()}_${req.filename.replace(/[<>:"/\\|?*]+/g, "_")}`;
      tmpFile = pathUtils?.join ? pathUtils.join(tmpDir, safeName) : `${tmpDir}/${safeName}`;

      await io.write(tmpFile, bytes);
      const attachment = await zotero.Attachments.importFromFile({
        file: tmpFile,
        parentItemID: item.id,
        title: req.title,
        contentType: mimeType,
      });
      if (req.tag && attachment?.addTag && attachment?.saveTx) {
        try {
          attachment.addTag(req.tag, 0);
          await attachment.saveTx();
        }
        catch {
          // Non-fatal if tagging fails
        }
      }
      return { ok: true, attachment };
    }
    catch (error: any) {
      const status = Number(error?.status || error?.xmlhttp?.status || 0);
      return { ok: false, reason: status ? `HTTP ${status}` : (error instanceof Error ? error.message : String(error)) };
    }
    finally {
      if (tmpFile && io?.remove) {
        try {
          await io.remove(tmpFile, { ignoreAbsent: true });
        }
        catch {
          // Ignore temp cleanup failure
        }
      }
    }
  }

  const importFromURL = zotero?.Attachments?.importFromURL;
  if (typeof importFromURL === "function") {
    try {
      const created = await importFromURL({
        libraryID: item.libraryID,
        parentItemID: item.id,
        url: req.url,
        title: req.title,
        contentType: req.contentType || guessMimeType(req.filename),
        referrer: req.referrer,
      });
      return created ? { ok: true, attachment: created } : { ok: false, reason: "importFromURL returned empty" };
    }
    catch (error: any) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  return { ok: false, reason: "Attachment importer unavailable" };
}

export async function downloadAndAttachSupplementary(
  item: Zotero.Item,
  candidate: SupplementaryFileCandidate,
  title: string,
  signal?: AbortSignal,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const res = await downloadAndAttachVerifiedFile(item, {
    url: candidate.url,
    filename: candidate.filename,
    title,
    contentType: candidate.contentType,
    referrer: candidate.referrer,
    tag: "supplementary",
  }, signal);
  return res.ok ? { ok: true } : res;
}
