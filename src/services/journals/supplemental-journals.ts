import type { EasyScholarField, EasyScholarRank } from "./easyscholar";
import type { RankingProvenance } from "./ranking-provenance";
import njauCoreData from "../../../data/njau-core-2010.json";
import { requestHTTP } from "../network/http";
import { publicationCacheName } from "../storage/service-cache-policy";
import { matchesJournalIdentity } from "./journal-identity";
import { runJournalSource } from "./journal-source";

export function getNjauCore(title: string): string | undefined {
  if (njauCoreData.classOne.includes(title.trim()))
    return "一类核心";
  if (njauCoreData.classTwo.includes(title.trim()))
    return "二类核心";
}

interface SupplementalResult { data: Partial<EasyScholarRank>; errors: string[]; provenance?: RankingProvenance }
const cache = new Map<string, { expires: number; result: SupplementalResult }>();
const inFlight = new Map<string, Promise<SupplementalResult>>();
let generation = 0;

export function clearSupplementalJournalCache() {
  generation++;
  inFlight.clear();
  cache.clear();
}

export function invalidateSupplementalJournalTitle(title: string) {
  const normalizedTitle = publicationCacheName(title);
  if (!normalizedTitle)
    return;
  const prefix = `[${JSON.stringify(normalizedTitle)},`;
  for (const key of cache.keys()) {
    if (key.startsWith(prefix))
      cache.delete(key);
  }
  for (const key of inFlight.keys()) {
    if (key.startsWith(prefix))
      inFlight.delete(key);
  }
}

export async function fetchSupplementalJournalRank(title: string, fields: ReadonlySet<EasyScholarField>, signal?: AbortSignal, expectedISSNs?: readonly string[]): Promise<SupplementalResult> {
  const njauQuality = fields.has("njauQuality");
  const normalizedTitle = publicationCacheName(title);
  const issnKey = expectedISSNs?.length ? [...expectedISSNs].sort().join(",") : "";
  const key = JSON.stringify([normalizedTitle, njauQuality, fields.has("njauCore"), issnKey]);
  signal?.throwIfAborted();
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now())
    return cached.result;
  let pending = inFlight.get(key);
  if (!pending) {
    const token = generation;
    pending = (async () => {
      const result: SupplementalResult = { data: fields.has("njauCore") ? { njauCore: getNjauCore(title) } : {}, errors: [] };
      const tasks: { source: string; run: (sourceSignal: AbortSignal) => Promise<Partial<EasyScholarRank>> }[] = [];
      if (njauQuality) {
        tasks.push({ source: "NJAU 2024", async run(sourceSignal) {
          // Plaintext HTTP disclosure: upstream NJAU 2024 endpoint only serves HTTP (no valid HTTPS).
          // This source is disabled by default (`easyscholar.fields.njauQuality = false`), sends only
          // the journal title with zero credentials, and requires strict journal identity confirmation.
          const response = await requestHTTP("POST", "http://phq.njau.edu.cn/admin_getJournal2024.action", { timeout: 7000, body: new URLSearchParams({ keyword: title.trim() }).toString(), headers: { "Content-Type": "application/x-www-form-urlencoded" } }, sourceSignal);
          const data = JSON.parse(response.responseText || "{}") as Record<string, unknown>;
          if (!matchesJournalIdentity(title, expectedISSNs, [data]))
            return { njauQuality: undefined };
          return { njauQuality: typeof data.classname === "string" && data.classname.trim() ? data.classname.trim() : undefined };
        } });
      }
      const settled = await Promise.allSettled(tasks.map(task => runJournalSource(task.run, signal, 9000)));
      signal?.throwIfAborted();
      settled.forEach((response, index) => {
        if (response.status === "fulfilled")
          Object.assign(result.data, response.value);
        else
          result.errors.push(`${tasks[index].source}: ${String(response.reason)}`);
      });
      if (result.data.njauCore)
        result.provenance = { njauCore: { source: "njau", year: 2010 } };
      if (result.data.njauQuality)
        result.provenance = { ...result.provenance, njauQuality: { source: "njau", year: 2024, fetchedAt: Date.now() } };
      if (!result.errors.length && token === generation) {
        if (cache.size >= 128)
          cache.delete(cache.keys().next().value!);
        cache.set(key, { expires: Date.now() + 600_000, result });
      }
      return result;
    })().finally(() => {
      if (inFlight.get(key) === pending)
        inFlight.delete(key);
    });
    inFlight.set(key, pending);
  }
  const result = await pending;
  signal?.throwIfAborted();
  return result;
}
