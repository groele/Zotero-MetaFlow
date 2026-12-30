import { version } from "../package.json";
import {
  duplicatesApi,
  enrichmentApi,
  journalsApi,
  normalizationApi,
  timelineApi,
  toolsApi,
  workflowsApi,
} from "./api/domains-api";
import {
  cacheApi,
  commandsApi,
  diagnosticsApi,
  prefsApi,
  subsystemsApi,
} from "./api/system-api";
import { usePublicationSearch } from "./services/metadata/publication-lookup";
import { requestHTTP } from "./services/network/http";
import { useHTTPTransport } from "./services/network/http-transport";

const testing = typeof __env__ !== "undefined" && __env__ !== "production"
  ? { useHTTPTransport, requestHTTP, usePublicationSearch }
  : undefined;

function capabilities() {
  return {
    version,
    namespaces: [
      "workflows",
      "normalization",
      "enrichment",
      "journals",
      "duplicates",
      "timeline",
      "tools",
      "subsystems",
      "prefs",
      "cache",
      "diagnostics",
      "commands",
    ],
    subsystems: subsystemsApi.getStatus(),
    ruleCount: workflowsApi.listRules().length,
    commandIds: commandsApi.list(),
  };
}

/**
 * Unified modular add-on API (`Zotero.MetaFlow.api` / `addon.api`).
 * All plugin capabilities are organized under clean domain and system namespaces
 * without legacy flat aliases.
 */
export default {
  version,
  capabilities,
  testing,
  workflows: workflowsApi,
  normalization: normalizationApi,
  enrichment: enrichmentApi,
  journals: journalsApi,
  duplicates: duplicatesApi,
  timeline: timelineApi,
  tools: toolsApi,
  subsystems: subsystemsApi,
  prefs: prefsApi,
  cache: cacheApi,
  diagnostics: diagnosticsApi,
  commands: commandsApi,
};
