import { waitForOperation } from "../../../../utils/rule-execution";
import { runFlowNetwork } from "../../../network/flowNetwork";
import { containsCredentials, remainingCooldown, retryDelay } from "../../../network/request-policy";
import { defineService } from "./base-service";

export function transform(response: any) {
  ["notes", "tags", "seeAlso", "attachments"].forEach((field) => {
    delete response[field];
  });
  return response;
}

export async function runTranslationOperation<T>(operation: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  const Controller = typeof AbortController === "undefined"
    ? (Zotero.getMainWindow() as unknown as Window & typeof globalThis).AbortController
    : AbortController;
  const controller = new Controller();
  const abort = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => controller.abort(new Error("Translation deadline exceeded")), 15_000);
  try {
    return await waitForOperation(() => operation(controller.signal), controller.signal);
  }
  finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
    controller.abort();
  }
}

export async function doTranslate(translate: any, signal?: AbortSignal) {
  return runTranslationOperation(active => translateItem(translate, active), signal);
}

async function translateItem(translate: any, signal: AbortSignal) {
  const translators = await translate.getTranslators();
  signal.throwIfAborted();
  if (translators.length === 0)
    return undefined;

  translate.setTranslator(translators);

  // {libraryID: options} 避免条目保存
  // https://github.com/zotero/translate/blob/05755f5051a77737c56458440c79964c7a8874cf/src/translation/translate.js#L1208-L1210
  // 配置这一项后返回的不再是 Zotero.Item[]，而是一个包含字段信息的 Object[]
  const newItems = await translate.translate({ libraryID: false });
  signal.throwIfAborted();
  if (newItems.length === 0)
    return undefined;

  return newItems[0];
}

export const ItemTranslateService = defineService({
  id: "item-translate-service",
  name: "Item Translate Service",
  cooldown: 100,
  shouldApply: (): boolean => true,

  fetch: async ({ item, signal }) => {
    const itemTemp = Zotero.Utilities.Internal.itemToExportFormat(item, false);

    // 如果 Item 包含多个标识符，优先使用 DOI
    // 因为部分会议论文包含 ISBN 会导致调用优先级更高的 K10plus ISBN 转换器，导致更新为论文集（书籍）
    // ref: https://github.com/northword/zotero-format-metadata/issues/216
    // 部分图书章节条目将 DOI 存入 extra，因此应优先使用 DOI 而不是 ISBN，以保留图书章节的信息
    // ref: https://github.com/northword/zotero-format-metadata/issues/240
    if (item.getField("ISBN")) {
      const doi = item.getField("DOI") || ztoolkit.ExtraField.getExtraField(item, "DOI");
      if (doi) {
        itemTemp.DOI ??= doi;
        delete itemTemp.ISBN;
      }
    }
    const translate = new Zotero.Translate.Search();
    translate.setSearch(itemTemp);
    return await doTranslate(translate, signal);
  },

  transform,
});

export const IdentifiersTranslateService = defineService({
  id: "identifiers-translate-service",
  lookup: "identifier",
  name: "Identifiers Translate Service",
  cooldown: 100,
  shouldApply: ({ identifiers }): boolean => Object.values(identifiers).some(Boolean),

  fetch: async ({ identifiers, signal }) => {
    const translate = new Zotero.Translate.Search();
    translate.setIdentifier(identifiers);
    return await doTranslate(translate, signal);
  },

  transform,
});

function isAllowedHttpURL(value?: string): string | undefined {
  if (!value)
    return undefined;
  try {
    const parsed = new URL(value.trim());
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && !containsCredentials(parsed.href, {}) ? parsed.href : undefined;
  }
  catch {
    return undefined;
  }
}

export const URLTranslateService = defineService({
  id: "url-translate-service",
  lookup: "url",
  name: "Web Translate Service",
  cooldown: 100,
  shouldApply: ({ identifiers }) => Boolean(isAllowedHttpURL(identifiers.URL)),

  fetch: async ({ identifiers, signal }) => {
    const safeUrl = isAllowedHttpURL(identifiers.URL);
    if (!safeUrl)
      return;

    const translate = new Zotero.Translate.Web();
    return runTranslationOperation(async (active) => {
      const origin = new URL(safeUrl).origin;
      const doc = await runFlowNetwork(origin, active, Date.now() + 15_000, async (defer) => {
        try {
          return await waitForOperation(() => Zotero.HTTP.processDocuments(safeUrl, doc => doc), active);
        }
        catch (error) {
          active.throwIfAborted();
          retryDelay(origin, error);
          defer(Number((error as { status?: number })?.status), remainingCooldown(origin));
          throw error;
        }
      });
      active.throwIfAborted();
      translate.setDocument(doc[0]);
      return translateItem(translate, active);
    }, signal);
  },

  transform,
});
