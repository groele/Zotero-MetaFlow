import type { SupplementaryAttachOutcome, SupplementaryObservation } from "./supplementary-attach";
import type { SupplementaryFileCandidate, SupplementaryFileFilter } from "./supplementary-patterns";
import { getString } from "../../utils/locale";
import { createAbortController } from "../../utils/rule-execution";
import { attachmentLedger } from "../duplicates/attachment-ledger";
import { getPref } from "../preferences/prefs";
import { computeSha256Hex } from "./supplementary-local";
import { checkRemoteSizeLimit, MAX_ZIP_ARCHIVE_BYTES } from "./supplementary-transfer";

const states = ["pending", "attached", "existing", "oversized", "restricted", "filtered", "failed", "reference"] as const;
type State = typeof states[number];
const types = ["file", "data", "video", "structure", "code"] as const;
interface Material {
  libraryID: number;
  parent: string;
  id: string;
  source: string;
  name: string;
  kind: typeof types[number];
  state: State;
  time: number;
  limit: number;
  digest?: string;
  tag?: string;
  bytes?: number;
  figure?: string;
  failure?: "payload" | "timeout" | "transfer";
  http?: number;
  members?: number;
}
const validHash = (value?: string) => value === undefined || (typeof value === "string" && /^[\da-f]{64}$/.test(value));
const ledger = attachmentLedger<Material>("supplementary-manifest.json", 4000, x =>
  !!x && Number.isSafeInteger(x.libraryID) && x.libraryID > 0 && typeof x.parent === "string" && /^[A-Z0-9]{8}$/.test(x.parent)
  && typeof x.id === "string" && validHash(x.id) && validHash(x.tag) && validHash(x.digest)
  && Number.isSafeInteger(x.time) && x.time >= 0 && Number.isSafeInteger(x.limit) && x.limit > 0
  && (x.bytes === undefined || (Number.isSafeInteger(x.bytes) && x.bytes > 0))
  && (x.failure === undefined || ["payload", "timeout", "transfer"].includes(x.failure))
  && (x.http === undefined || (Number.isSafeInteger(x.http) && x.http >= 400 && x.http < 600))
  && (x.members === undefined || (Number.isSafeInteger(x.members) && x.members > 0 && x.members <= 1000))
  && (x.figure === undefined || (typeof x.figure === "string" && /^s?\d{1,3}[a-z]?$/i.test(x.figure)))
  && typeof x.name === "string" && x.name.length <= 180 && typeof x.source === "string" && /^[a-z0-9-]{1,40}$/i.test(x.source)
  && states.includes(x.state) && types.includes(x.kind));
const maxPerItem = 400;
const enabled = () => getPref("supplementary.download.incremental" as any, true) !== false;
const hashText = (text: string) => computeSha256Hex(new TextEncoder().encode(text));
function strongTag(raw?: string) {
  return raw && /^"[\x21\x23-\x7E]{1,512}"$/.test(raw) ? hashText(raw) : undefined;
}
function sameParent(entry: Material, item: Zotero.Item) {
  return entry.libraryID === item.libraryID && entry.parent === item.key;
}
function materialName(filename: string) {
  return (filename.split(/[?#]/)[0].split(/[\\/]/).pop() || "").replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\.pending$/i, "").slice(0, 180);
}
function kindOf(name: string, candidate: SupplementaryFileCandidate): Material["kind"] {
  if (/\.(?:pdb|cif)$/i.test(name))
    return "structure";
  if (/\.(?:mp4|avi|mov|webm)$/i.test(name))
    return "video";
  return candidate.kind === "related-dataset" ? "data" : "file";
}

function statusOf(result: SupplementaryAttachOutcome): State {
  if (result.cancelled)
    return "pending";
  if (!result.ok) {
    if (/\bHTTP\s+(?:401|403)\b/i.test(result.reason))
      return "restricted";
    return /exceed|too large|size limit/i.test(result.reason) ? "oversized" : "failed";
  }
  if (result.filtered)
    return "filtered";
  if (result.partialError)
    return "failed";
  return result.attachedCount ? "attached" : "existing";
}

/** HEAD may avoid a full transfer only after the local bytes and a strong remote validator agree. */
export async function verifiedExisting(
  previous: Pick<Material, "tag" | "bytes" | "digest" | "state">,
  candidate: SupplementaryFileCandidate,
  hashes: ReadonlySet<string>,
  maxBytes: number,
  signal?: AbortSignal,
) {
  if (!previous.digest || !hashes.has(previous.digest) || !previous.tag || !previous.bytes || previous.bytes > maxBytes
    || !["attached", "existing"].includes(previous.state)) {
    return false;
  }
  signal?.throwIfAborted();
  const check = await checkRemoteSizeLimit(candidate.url, maxBytes, candidate.referrer ? { Referer: candidate.referrer } : {}, signal);
  signal?.throwIfAborted();
  return check.contentLength === previous.bytes && previous.tag === await strongTag(check.etag);
}

export async function startSupplementaryManifest(
  item: Zotero.Item,
  candidates: readonly SupplementaryFileCandidate[],
  maxBytes: number,
  filter: SupplementaryFileFilter,
  localText: string,
  signal?: AbortSignal,
) {
  if (signal?.aborted || !enabled() || !item.libraryID || !item.key)
    return;
  const parent = item.key;
  const libraryID = item.libraryID;
  const prior = (await ledger.read()).filter(entry => sameParent(entry, item));
  const previous = new Map<string, Material[]>();
  for (const entry of prior) {
    const members = previous.get(entry.id);
    if (members)
      members.push(entry);
    else
      previous.set(entry.id, [entry]);
  }
  const isArchive = (index: number) => candidates[index].source === "europepmc" && /\.zip$/i.test(candidates[index].filename);
  const list: Material[] = [];
  const time = Date.now();
  const ids: string[] = [];
  // Only hash short URL identifiers here. File payloads remain sequential.
  const limit = Math.min(maxPerItem, candidates.length);
  for (let start = 0; start < limit; start += 8) {
    if (signal?.aborted)
      return;
    // Persist no raw URL, temporary access token, publisher text or request error.
    const batch = await Promise.all(candidates.slice(start, Math.min(start + 8, limit))
      .map(c => hashText(`${filter}\n${c.source}\n${c.url}`)));
    if (signal?.aborted)
      return;
    for (const id of batch) {
      if (!id)
        throw new Error("Unavailable digest service");
      ids.push(id);
    }
  }
  const base = (index: number, name: string, state: State): Material => {
    const candidate = candidates[index];
    return {
      libraryID,
      parent,
      time,
      id: ids[index],
      name: materialName(name),
      source: candidate.source,
      kind: kindOf(name, candidate),
      state,
      limit: maxBytes,
      figure: candidate.figure,
    };
  };
  const add = (row: Material) => {
    if (list.length < maxPerItem)
      list.push(row);
  };
  const observed = new Set<number>();
  return {
    async skip(index: number, hashes: Set<string>, signal?: AbortSignal): Promise<"existing" | "restricted" | "oversized" | undefined> {
      const members = previous.get(ids[index]) || [];
      const prior = members.at(-1);
      if (!prior || !enabled())
        return;
      if (isArchive(index) && prior.state !== "restricted") {
        if (!prior.members || prior.members !== members.length
          || members.some(m => m.members !== members.length || m.limit !== maxBytes || !m.digest || !hashes.has(m.digest)
            || m.tag !== prior.tag || m.bytes !== prior.bytes || !["attached", "existing"].includes(m.state))) {
          return;
        }
        if (await verifiedExisting(prior, candidates[index], hashes, MAX_ZIP_ARCHIVE_BYTES, signal)) {
          observed.add(index);
          for (const member of members)
            add({ ...member, state: "existing", time });
          return "existing";
        }
        return;
      }
      // A raised limit makes an oversized file immediately eligible, without retrying protected links.
      if (time >= prior.time && time - prior.time < 24 * 3600_000
        && (prior.state === "restricted" || (prior.state === "oversized" && prior.limit >= maxBytes))) {
        observed.add(index);
        add(prior);
        return prior.state;
      }
      if (await verifiedExisting(prior, candidates[index], hashes, maxBytes, signal)) {
        observed.add(index);
        add({ ...prior, state: "existing", time });
        return "existing";
      }
    },
    verifiedCount: (index: number) => previous.get(ids[index])?.at(-1)?.members || 1,
    async record(index: number, outcome: SupplementaryAttachOutcome, files: SupplementaryObservation[]) {
      if (!ids[index])
        return;
      observed.add(index);
      if (!files.length) {
        const row = base(index, candidates[index].filename, statusOf(outcome));
        if (!outcome.ok && (row.state === "failed" || row.state === "restricted")) {
          const http = outcome.reason.match(/\bHTTP\s+([45]\d{2})\b/i);
          if (http)
            row.http = Number(http[1]);
          else
            row.failure = /html|invalid|payload|mismatch/i.test(outcome.reason) ? "payload" : /timed? out|timeout/i.test(outcome.reason) ? "timeout" : "transfer";
        }
        add(row);
      }
      const archive = isArchive(index);
      const complete = archive && outcome.ok && !outcome.cancelled && !outcome.partialError && !outcome.truncatedCount
        && !outcome.oversizedSkippedCount && files.length === outcome.skippedCount + outcome.attachedCount;
      const archiveTag = complete ? await strongTag(files[0]?.etag) : undefined;
      for (const file of files) {
        if (list.length >= maxPerItem)
          break;
        const row = base(index, file.name, file.state);
        row.digest = file.digest;
        row.bytes = file.bytes;
        row.tag = archive ? archiveTag : await strongTag(file.etag);
        if (complete)
          row.members = files.length;
        add(row);
      }
    },
    async save() {
      if (!enabled() || parent !== item.key || libraryID !== item.libraryID || item.deleted || (typeof addon !== "undefined" && !addon.data.alive))
        return;
      for (let index = 0; index < ids.length; index++) {
        if (!observed.has(index) && !previous.has(ids[index]))
          add(base(index, candidates[index].filename, "pending"));
      }
      // Only explicit code-availability statements. Never download or execute repository contents.
      for (const m of localText.matchAll(/(?:source code|code availability|代码(?:仓库|可用性)?)[^\n]{0,100}?https:\/\/github\.com\/([a-z0-9-]{1,39}\/[\w.-]{1,100})/gi)) {
        const name = m[1].replace(/\.+$/, "");
        const id = await hashText(`github/${name}`);
        if (id && !list.some(row => row.id === id))
          add({ libraryID, parent, name, source: "github", kind: "code", state: "reference", time, id, limit: maxBytes });
        if (list.length === maxPerItem)
          break;
      }
      if (!list.length)
        return;
      const changed = new Set(list.map(row => row.id));
      await ledger.update(rows => [
        ...rows.filter(r => !sameParent(r, item)),
        ...[...rows.filter(r => sameParent(r, item) && !changed.has(r.id)), ...list].slice(-maxPerItem),
      ]);
    },
  };
}

export async function showSupplementaryManifest(item: Zotero.Item, win: Window, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted || win.closed || !enabled())
    return;
  const rows = (await ledger.read()).filter(entry => sameParent(entry, item)).reverse();
  if (win.closed || signal?.aborted)
    return;
  const doc = win.document;
  const label = (key: string) => getString((`si-manifest-${key}`) as any);
  const create = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "") => {
    const el = doc.createElementNS("http://www.w3.org/1999/xhtml", tag) as HTMLElementTagNameMap[K];
    el.textContent = text;
    return el;
  };
  const modal = create("dialog");
  modal.setAttribute("aria-label", label("title"));
  modal.style.cssText = "width:min(680px,88vw);max-height:75vh;overflow:auto;padding:16px;color:CanvasText;background:Canvas;border:1px solid GrayText;border-radius:9px;font:14px/1.55 system-ui";
  const title = create("strong", label("title"));
  const close = create("button", label("close"));
  close.style.cssText = "float:inline-end;font:inherit;padding:3px 12px";
  const note = create("p", rows.length ? label("note") : label("empty"));
  note.style.cssText = "font-size:13px;opacity:.8";
  modal.append(close, title);
  const ctl = createAbortController();
  const link = (key: string, url: string) => {
    const button = create("button", label(key));
    button.style.cssText = "margin-block:4px;font:inherit";
    button.addEventListener("click", () => Zotero.launchURL(url), { signal: ctl.signal });
    return button;
  };
  if (rows.length) {
    const counts = states.map(state => ({ state, n: rows.filter(row => row.state === state).length }));
    modal.append(create("div", counts.filter(c => c.n).map(c => `${label(c.state)} ${c.n}`).join(" · ")));
  }
  modal.append(note);
  const doi = String(item.getField("DOI") || "").trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "");
  if (rows.some(row => row.state === "restricted") && /^10\.\d{4,9}\/\S+$/.test(doi))
    modal.append(link("publisher", `https://doi.org/${encodeURIComponent(doi).replace(/%2F/g, "/")}`));
  for (const entry of rows) {
    const row = create("div");
    row.style.cssText = "border-top:1px solid color-mix(in srgb, currentColor 16%, transparent);padding:9px 0;overflow-wrap:anywhere";
    const state = create("strong", label(entry.state));
    state.style.cssText = "float:inline-end;margin-inline-start:12px";
    const detail = create("div", [label(entry.kind), entry.figure ? `${label("figure")} ${entry.figure}` : "", entry.source, new Date(entry.time).toLocaleString()].filter(Boolean).join(" · "));
    detail.style.cssText = "font-size:13px;opacity:.8";
    row.append(state, create("span", entry.name), detail);
    const evidence = [
      entry.digest ? `SHA-256 ${entry.digest.slice(0, 12)}…` : "",
      entry.tag ? label("validator") : "",
      entry.failure ? label(entry.failure) : "",
      entry.http ? `HTTP ${entry.http}` : "",
      entry.state === "oversized" ? `${label("limit")} ${entry.limit / 1048576} MiB` : "",
    ].filter(Boolean);
    if (evidence.length) {
      const info = create("div", evidence.join(" · "));
      info.style.cssText = detail.style.cssText;
      row.append(info);
    }
    if (entry.kind === "code" && entry.source === "github" && /^[a-z0-9-]{1,39}\/[\w-][\w.-]{0,99}$/i.test(entry.name))
      row.append(link("open-code", `https://github.com/${entry.name}`));
    modal.append(row);
  }
  const dispose = () => {
    ctl.abort();
    modal.remove();
  };
  close.addEventListener("click", dispose, { signal: ctl.signal });
  modal.addEventListener("close", dispose, { signal: ctl.signal });
  win.addEventListener("unload", dispose, { once: true, signal: ctl.signal });
  signal?.addEventListener("abort", dispose, { once: true, signal: ctl.signal });
  try {
    doc.documentElement?.append(modal);
    modal.showModal();
  }
  catch (error) {
    dispose();
    throw error;
  }
}
