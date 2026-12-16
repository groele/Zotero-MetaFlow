import type { ESIJournalEntry, ESILookupMaps } from "../services/journals/esi";
import type { NatureIndexLookupMaps } from "../services/journals/nature-index";
import type { CSVParseOptions } from "./csv";
import { buildESILookupMaps } from "../services/journals/esi";
import { buildJournalMaps, journalTitleKey } from "../services/journals/journal-abbreviation";
import { parseESIDataset, parseNatureDataset } from "../services/journals/journal-datasets";
import { buildNatureIndexLookupMaps } from "../services/journals/nature-index";
import { parseCSVString } from "./csv";
import { createLogger } from "./logger";
import { normalizeKey } from "./str";

const logger = createLogger("data-loader");

export interface Data {
  [key: string]: string;
}

export interface JournalLookupMaps {
  abbrMap: Map<string, string>;
  titleMap: Map<string, string>;
  exactAbbrMap?: Map<string, string>;
  ambiguousKeys?: Set<string>;
  exactAmbiguousKeys?: Set<string>;
}

export class DataLoader {
  private static cache = new Map<string, any>();
  private static persistentKeys = new Set<string>();
  private static derived<T>(key: string, build: () => Promise<T>, persistent = false): Promise<T> {
    const cacheKey = `derived:${key}`;
    if (this.cache.has(cacheKey))
      return this.cache.get(cacheKey);
    const pending = build().catch((error) => {
      if (this.cache.get(cacheKey) === pending) {
        this.cache.delete(cacheKey);
        this.persistentKeys.delete(cacheKey);
      }
      throw error;
    });
    this.cache.set(cacheKey, pending);
    if (persistent)
      this.persistentKeys.add(cacheKey);
    return pending;
  }

  private static releaseRawBuiltin(key: string) {
    const { type, path } = this.resolvePath(key);
    const rawKey = `${type}:${path}:{}`;
    this.cache.delete(rawKey);
    this.persistentKeys.delete(rawKey);
  }

  static getJournalAbbrMaps(profile = "combined"): Promise<JournalLookupMaps> {
    return this.derived(`journal-abbr:${profile}`, async () => {
      const combined = await this.load("journalAbbr");
      if (profile === "combined") {
        const maps = buildJournalMaps(combined);
        this.releaseRawBuiltin("journalAbbr");
        return maps;
      }
      const profiles = await this.load("journalAbbrProfiles") as Record<string, Record<string, string>>;
      const selected = profiles[profile];
      if (!selected) {
        const maps = buildJournalMaps(combined);
        this.releaseRawBuiltin("journalAbbr");
        this.releaseRawBuiltin("journalAbbrProfiles");
        return maps;
      }
      const merged = { ...selected };
      const keys = new Set(Object.keys(selected).map(journalTitleKey));
      for (const [title, abbr] of Object.entries(combined)) {
        if (!keys.has(journalTitleKey(title)))
          merged[title] = abbr;
      }
      const maps = buildJournalMaps(merged);
      this.releaseRawBuiltin("journalAbbr");
      this.releaseRawBuiltin("journalAbbrProfiles");
      return maps;
    }, true);
  }

  static getConferenceAbbrMap(): Promise<Map<string, string>> {
    return this.derived("conference-abbr", async () => {
      const data = await this.load("conferencesAbbr");
      const map = new Map<string, string>();
      const ambiguous = new Set<string>();
      for (const [name, abbr] of Object.entries(data)) {
        const normalized = normalizeKey(name);
        if (map.has(normalized) && map.get(normalized) !== abbr)
          ambiguous.add(normalized);
        if (abbr && !map.has(normalized))
          map.set(normalized, abbr);
      }
      for (const key of ambiguous)
        map.delete(key);
      this.releaseRawBuiltin("conferencesAbbr");
      return map;
    }, true);
  }

  static getESIJournalMaps(customDataPath?: string): Promise<ESILookupMaps> {
    return this.derived(`esi:${customDataPath || "builtin"}`, async () => {
      const entries = customDataPath
        ? await this.load(/\.csv$/i.test(customDataPath) ? "csv" : "json", customDataPath, { noheader: false })
        : await this.load("esiJournals");
      const maps = buildESILookupMaps(parseESIDataset(entries));
      if (!customDataPath)
        this.releaseRawBuiltin("esiJournals");
      return maps;
    }, !customDataPath);
  }

  static getNatureIndexJournalMaps(customDataPath?: string): Promise<NatureIndexLookupMaps> {
    return this.derived(`nature-index:${customDataPath || "builtin"}`, async () => {
      const data = customDataPath
        ? await this.load(/\.csv$/i.test(customDataPath) ? "csv" : "json", customDataPath, { noheader: false })
        : await this.load("natureIndexJournals");
      const maps = buildNatureIndexLookupMaps(parseNatureDataset(data));
      if (!customDataPath)
        this.releaseRawBuiltin("natureIndexJournals");
      return maps;
    }, !customDataPath);
  }
  static async load(key: "esiJournals"): Promise<ESIJournalEntry[]>;
  static async load(key: "natureIndexJournals"): Promise<{ venues: { title: string; type: "journal" | "conference"; aliases?: string[]; issn?: string[] }[] }>;

  static async load(key: "journalAbbr" | "conferencesAbbr" | "universityPlace"): Promise<Data>;
  static async load(key: "json", path: string): Promise<Data>;
  static async load(key: "csv", path: string, loaderOptions?: CSVParseOptions): Promise<any[]>;
  static async load(key: "txt", path: string): Promise<string>;
  static async load(key: string, path?: string, loaderOptions?: any): Promise<any>;
  static async load(key: string, path?: string, options?: any): Promise<any> {
    const { type, path: resolvedPath } = this.resolvePath(key, path);
    const cacheKey = `${type}:${resolvedPath}:${JSON.stringify(options ?? {})}`;

    if (this.cache.has(cacheKey)) {
      logger.debug(`Cache hit for ${resolvedPath}`);
      return this.cache.get(cacheKey);
    }

    const pending = this.readFile(resolvedPath).then(async (data) => {
      logger.debug(`Read ${resolvedPath} (type=${type})`);
      switch (type) {
        case "csv":
          return this.parseCSV(data, options);
        case "json":
          return this.parseJSON(data);
        default:
          return this.parseTXT(data);
      }
    });
    // Share the in-flight read as well as its result between concurrent items.
    this.cache.set(cacheKey, pending);
    if (["universityPlace"].includes(key))
      this.persistentKeys.add(cacheKey);
    try {
      return await pending;
    }
    catch (error) {
      if (this.cache.get(cacheKey) === pending) {
        this.cache.delete(cacheKey);
        this.persistentKeys.delete(cacheKey);
      }
      throw error;
    }
  }

  static invalidateFile(path: string) {
    for (const key of this.cache.keys()) {
      if (!this.persistentKeys.has(key) && (key.includes(`:${path}:`) || key === `derived:esi:${path}` || key === `derived:nature-index:${path}`))
        this.cache.delete(key);
    }
  }

  static clearBatchCache() {
    for (const key of this.cache.keys()) {
      if (!this.persistentKeys.has(key))
        this.cache.delete(key);
    }
  }

  static clearCache() {
    this.cache.clear();
    this.persistentKeys.clear();

    logger.debug("Data cache cleared");
  }

  static getCacheKeys(): string[] {
    return [...this.cache.keys()];
  }

  private static resolvePath(key: string, path?: string): { type: string; path: string } {
    switch (key) {
      case "journalAbbr":
        return { type: "json", path: `${rootURI}data/journal-abbr/journal-abbr.json` };
      case "journalAbbrProfiles":
        return { type: "json", path: `${rootURI}data/journal-abbr/journal-abbr-profiles.json` };
      case "conferencesAbbr":
        return { type: "json", path: `${rootURI}data/conference-abbr.json` };
      case "universityPlace":
        return { type: "json", path: `${rootURI}data/university-list/university-place.json` };
      case "esiJournals":
        return { type: "json", path: `${rootURI}data/esi/esi-journals.json` };
      case "natureIndexJournals":
        return { type: "json", path: `${rootURI}data/nature-index/nature-index-journals.json` };
      default:
        if (!path)
          throw new Error("path must be provided when key is csv or json");
        return { type: key, path };
    }
  }

  private static async readFile(path: string): Promise<string> {
    if (path.startsWith("jar:file://")) {
      return await Zotero.File.getResourceAsync(path);
    }
    else {
      return (await Zotero.File.getContentsAsync(path)) as string;
    }
  }

  private static async parseCSV(data: string, options?: CSVParseOptions): Promise<any[]> {
    return parseCSVString(data, options);
  }

  private static parseJSON(data: string): any {
    if (!data || typeof data !== "string") {
      throw new SyntaxError("Invalid JSON file content.");
    }
    return JSON.parse(data.replace(/^\uFEFF/, ""));
  }

  private static parseTXT(data: string): string {
    return data;
  }
}
