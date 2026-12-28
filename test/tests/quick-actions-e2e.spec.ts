import { assert } from "chai";
import { config } from "../../package.json";
import { waitForItemTree } from "../helpers/item-tree";

const prefix = config.prefsPrefix;
const pref = (key: string) => `${prefix}.${key}`;

function makeMinimalPdfWithText(text: string): Uint8Array {
  const escaped = text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const lines = escaped.split("\n").map(line => `(${line}) Tj`);
  const stream = `BT /F1 12 Tf 72 720 Td ${lines.join(" 0 -18 Td ")} ET`;
  const pdf = [
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj",
    `4 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    "xref",
    "0 6",
    "0000000000 65535 f ",
    "0000000009 00000 n ",
    "0000000058 00000 n ",
    "0000000115 00000 n ",
    "0000000241 00000 n ",
    "0000000400 00000 n ",
    "trailer << /Size 6 /Root 1 0 R >>",
    "startxref",
    "470",
    "%%EOF",
  ].join("\n");
  return new TextEncoder().encode(pdf);
}

describe("sidebar quick actions (SI, timeline, attachment audit) live Zotero 10 E2E", function () {
  this.timeout(90_000);
  const created: Zotero.Item[] = [];
  const savedPrefs = new Map<string, unknown>();

  const setTestPref = (key: string, value: unknown) => {
    const full = pref(key);
    if (!savedPrefs.has(full))
      savedPrefs.set(full, Zotero.Prefs.get(full, true));
    Zotero.Prefs.set(full, value as any, true);
  };

  before(function () {
    setTestPref("lint.onAdded", false);
    setTestPref("timeline.onlineEnrichment", false);
    setTestPref("workflow.showActionsPane", true);
    setTestPref("workflow.actionsPane.showQuickChips", true);
    setTestPref("workflow.actionsPane.chip.supplementary", true);
    setTestPref("workflow.actionsPane.chip.timeline", true);
    setTestPref("workflow.actionsPane.chip.hygiene", true);
    setTestPref("subsystem.enrichment", true);
    setTestPref("subsystem.timeline", true);
    setTestPref("timeline.showInPane", true);
    setTestPref("timeline.showStats", true);
    setTestPref("subsystem.journals", true);
    setTestPref("insights.showPane", true);
    setTestPref("subsystem.duplicates", true);
    setTestPref("duplicates.hygiene.renameHistory", true);
    setTestPref("supplementary.download.incremental", true);
    setTestPref("maintenance.background", false);
    setTestPref("duplicates.hygiene.classifyRoles.mainLabel", "Main");
    setTestPref("duplicates.hygiene.classifyRoles", true);
    setTestPref("duplicates.hygiene.classifyRoles.syncTitlePrefix", true);
    setTestPref("duplicates.hygiene.classifyRoles.renameFiles", true);
    setTestPref("duplicates.hygiene.classifyRoles.addRoleTags", true);
    setTestPref("duplicates.hygiene.classifyRoles.tagTarget", "attachment");
  });

  after(async function () {
    for (const item of created.reverse())
      await item.eraseTx();
    for (const [full, val] of savedPrefs.entries()) {
      if (val === undefined)
        Zotero.Prefs.clear(full, true);
      else
        Zotero.Prefs.set(full, val as any, true);
    }
  });

  it("executes attachment audit, publication timeline, and supplementary download via real sidebar chip clicks", async function () {
    const item = new Zotero.Item("journalArticle");
    item.setField("title", "Ferroelectric switching in bilayer WSe2");
    item.setField("publicationTitle", "Physical Review Letters");
    item.setField("date", "2024-04-05");
    item.setField("DOI", "10.1000/quick-actions-e2e");
    item.setField("extra", "Supplementary Information: https://mock.metaflow.local/files/si_fig1.pdf");
    item.setCreators([{ creatorType: "author", firstName: "Jiayu", lastName: "Ma" }]);
    await item.saveTx();
    created.push(item);

    // Attach a real local PDF with timeline dates
    const tmpDir = Zotero.getTempDirectory();
    const pdfPath = PathUtils.join(tmpDir.path, `quick-actions-main-${Date.now()}.pdf`);
    const pdfBytes = makeMinimalPdfWithText([
      String(item.getField("title")),
      `DOI: ${item.getField("DOI")}`,
      "Received 10 January 2024; Accepted 20 March 2024; Published 5 April 2024",
    ].join("\n"));
    await IOUtils.write(pdfPath, pdfBytes);
    const mainAtt = await Zotero.Attachments.importFromFile({
      file: pdfPath,
      parentItemID: item.id,
      title: "已提交版本",
    });
    created.push(mainAtt);
    const originalName = mainAtt.attachmentFilename;
    const originalPath = await mainAtt.getFilePathAsync();
    assert.isString(originalPath);

    const win = Zotero.getMainWindow();
    await waitForItemTree(win);
    await win.ZoteroPane.selectItem(item.id);
    await win.ZoteroPane.itemSelected();

    const section = win.document.querySelector("item-pane-custom-section[data-pane*='metaref-actions']") as any;
    assert.isNotNull(section, "actions section exists");
    await section._handleRefresh();
    const body = section.querySelector("[data-type='body']") as HTMLElement;

    const getChip = (ruleId: string) => body.querySelector<HTMLButtonElement>(`.metaref-quick-chip[data-rule-id="${ruleId}"]`);
    const getStatusText = () => body.querySelector<HTMLElement>(".metaref-chip-report[open] [role=status]")?.textContent?.trim() || "";

    assert.isNotNull(getChip("tool-download-supplementary"), "SI chip visible");
    assert.isNotNull(getChip("tool-extract-publication-timeline"), "Timeline chip visible");
    assert.isNotNull(getChip("tool-audit-attachment-hygiene"), "Hygiene chip visible");
    assert.isNull(body.querySelector(".metaref-maintenance-button"), "no separate single-item maintenance entry");

    const waitForReady = async () => {
      for (let i = 0; i < 200; i++) {
        if (getChip("tool-download-supplementary")?.disabled === false && !body.querySelector("[data-level=running]"))
          return;
        await Zotero.Promise.delay(50);
      }
      assert.fail(getStatusText());
    };

    // 1. Click Attachment Audit chip -> verifies title prefix, disk rename, tag, and status update
    setTestPref("duplicates.hygiene.autoApply", true);
    getChip("tool-audit-attachment-hygiene")!.click();
    await Zotero.Promise.delay(150);
    await waitForReady();
    assert.isNull(body.querySelector(".mf-apply"), "automatic audit requires no approval");
    for (let i = 0; i < 120; i++) {
      const refreshed = await Zotero.Items.getAsync(mainAtt.id);
      if (!refreshed)
        throw new Error("Fixture item missing");
      if (String(refreshed.getField("title") || "").startsWith("["))
        break;
      await Zotero.Promise.delay(50);
    }
    await waitForReady();
    const auditedAtt = await Zotero.Items.getAsync(mainAtt.id);
    if (!auditedAtt)
      throw new Error("Fixture item missing");
    assert.include(String(auditedAtt.getField("title")), "Ferroelectric switching in bilayer WSe2");
    assert.include(String((auditedAtt as any).attachmentFilename || ""), "Main.pdf", "local PDF file renamed on disk");
    assert.isAbove(auditedAtt.getTags().length, 0, "attachment role tag added");
    await Zotero.Promise.delay(100);
    assert.isNotEmpty(getStatusText(), "status card displays attachment audit feedback");

    // 2. Click Publication Timeline chip -> verifies extraction & status feedback (including repeat click)
    const plugin = (Zotero as any)[config.addonInstance];
    getChip("tool-extract-publication-timeline")!.click();
    for (let i = 0; i < 120; i++) {
      await plugin.api.timeline.load();
      if (plugin.api.timeline.getEntry(item.libraryID, item.key))
        break;
      await Zotero.Promise.delay(50);
    }
    await waitForReady();
    const timelineEntry = plugin.api.timeline.getEntry(item.libraryID, item.key);
    assert.isDefined(timelineEntry, "timeline record persisted");
    assert.include(getStatusText(), "2024-01-10");
    assert.include(getStatusText(), "2024-03-20");
    const history = body.querySelector<HTMLDetailsElement>("details[data-report-id='tool-extract-publication-timeline']");
    assert.isOk(history, "the active item's timeline is available in the actions pane");
    assert.isTrue(history!.open);
    assert.include(history!.querySelector(".mf-events")!.textContent || "", "2024-03-20");
    const events = Array.from(history!.querySelectorAll(".mf-article-events .mf-event")) as HTMLElement[];
    assert.deepEqual(events.map(node => node.querySelector("time")!.dateTime), ["2024-01-10", "2024-03-20", "2024-04-05"]);
    assert.include(events[1].querySelector(".mf-gap")!.textContent || "", "70", "received to accepted");
    assert.include(events[2].querySelector(".mf-gap")!.textContent || "", "16", "accepted to published");
    history!.querySelector("summary")!.click();
    assert.isFalse(history!.open);
    history!.querySelector("summary")!.click();
    assert.isTrue(history!.open);
    const journal = () => win.document.querySelector<HTMLElement>(`[data-card-item-id='${item.id}']`);
    const median = () => journal()?.querySelector("[data-journal-cycle-median]");
    const waitForMedian = async (visible: boolean) => {
      for (let i = 0; i < 100; i++) {
        if (journal() && Boolean(median()) === visible)
          return;
        await Zotero.Promise.delay(50);
      }
      assert.fail(`Expected current journal cycle visibility ${visible}, got ${journal()?.textContent}`);
    };
    await waitForMedian(true);
    assert.include(median()!.querySelector(".mf-cycle-days")!.textContent || "", "70");
    assert.isNotNull(median()!.querySelector(".mf-cycle-small"), "one paper is marked as a small sample");
    (median() as HTMLElement).click();
    const dashboard = () => win.document.getElementById("metaflow-statistics-page")?.shadowRoot as ShadowRoot | null;
    try {
      for (let i = 0; i < 120 && !dashboard()?.querySelector(".metric-val"); i++)
        await Zotero.Promise.delay(50);
      assert.include(dashboard()?.querySelector(".metric-val")?.textContent || "", "70", "journal pane opens the same cohort");
      dashboard()!.querySelectorAll<HTMLButtonElement>(".view-tab")[3].click();
      for (let i = 0; i < 160 && !dashboard()?.querySelector(".author-table tbody tr"); i++)
        await Zotero.Promise.delay(50);
      const authorRow = dashboard()?.querySelector(".author-table tbody tr");
      assert.include(authorRow?.textContent || "", "Jiayu", "the author view includes the selected paper");
      authorRow!.querySelector<HTMLButtonElement>("button[aria-expanded]")!.click();
      const proof = dashboard()!.querySelector<HTMLDetailsElement>(".author-identification")!;
      assert.equal(proof.dataset.status, "name", "a local byline alone is not an identifier match");
      const toggleWorks = dashboard()!.querySelector<HTMLButtonElement>(".mf-work-toggle")!;
      assert.equal(toggleWorks.getAttribute("aria-expanded"), "false");
      toggleWorks.click();
      const works = dashboard()!.querySelector(".mf-author-works")!;
      assert.include(works.querySelector(".author-library-title")?.textContent || "", "Ferroelectric switching");
      assert.isTrue(works.querySelectorAll<HTMLButtonElement>(".mf-work-panel > .mf-work-controls > button")[1].disabled, "no ID, no network lookup");
      toggleWorks.click();
      assert.isNull(works.querySelector(".author-library-title"));
      proof.open = true;
      proof.querySelector<HTMLButtonElement>(".signature button")!.click();
      assert.include(dashboard()!.querySelector(".records")!.textContent || "", "Ferroelectric switching");
    }
    finally {
      setTestPref("timeline.showStats", false);
      for (let i = 0; i < 60 && dashboard(); i++)
        await Zotero.Promise.delay(50);
      setTestPref("timeline.showStats", true);
      await waitForMedian(true);
    }
    assert.isNull(journal()!.querySelector("[data-metaflow-timeline-card]"), "the journal pane does not duplicate the timeline");
    assert.equal(median()!.getAttribute("role"), "button");
    setTestPref("timeline.showInPane", false);
    await waitForMedian(false);
    setTestPref("timeline.showInPane", true);
    await waitForMedian(true);
    for (const enabled of [false, true]) {
      setTestPref("timeline.showStats", enabled);
      for (let i = 0; i < 100 && (!median() || median()!.hasAttribute("role") !== enabled); i++)
        await Zotero.Promise.delay(50);
      assert.equal(median()!.getAttribute("role"), enabled ? "button" : null);
      assert.equal(median()!.hasAttribute("tabindex"), enabled);
    }
    assert.isDefined(plugin.api.timeline.getEntry(item.libraryID, item.key));

    // 3. Click Supplementary Material chip (using addon HTTP transport hook for deterministic offline E2E)
    const siPdfBytes = makeMinimalPdfWithText("Supplementary Information Figure S1");
    const restoreHttp = plugin.api.testing?.useHTTPTransport?.(async (method: string, url: string) => {
      if (url.includes("mock.metaflow.local/files/si_fig1.pdf")) {
        if (method === "HEAD") {
          return {
            status: 200,
            responseText: "",
            responseURL: url,
            getResponseHeader: (h: string) => (h.toLowerCase() === "content-length" ? String(siPdfBytes.byteLength) : "application/pdf"),
          };
        }
        return {
          status: 200,
          response: siPdfBytes.buffer.slice(siPdfBytes.byteOffset, siPdfBytes.byteOffset + siPdfBytes.byteLength),
          responseURL: url,
          getResponseHeader: (h: string) => (h.toLowerCase() === "content-type" ? "application/pdf" : String(siPdfBytes.byteLength)),
        };
      }
      return {
        status: 404,
        responseText: "",
        responseURL: url,
        getResponseHeader: () => "",
      };
    });
    try {
      const beforeAttCount = item.getAttachments().length;
      getChip("tool-download-supplementary")!.click();
      for (let i = 0; i < 160; i++) {
        const refreshedItem = await Zotero.Items.getAsync(item.id);
        if (!refreshedItem)
          throw new Error("Fixture item missing");
        if (refreshedItem.getAttachments().length > beforeAttCount)
          break;
        await Zotero.Promise.delay(50);
      }
      await waitForReady();
      const afterItem = await Zotero.Items.getAsync(item.id);
      if (!afterItem)
        throw new Error("Fixture item missing");
      const siStatus = getStatusText();
      assert.isAbove(afterItem.getAttachments().length, beforeAttCount, `SI PDF downloaded and attached to item (status: ${siStatus})`);
      assert.isNotEmpty(siStatus, "status card displays SI download feedback");
      assert.lengthOf(body.querySelectorAll(".metaref-chip-report"), 3);
      assert.isNotNull(body.querySelector("[data-report-id=tool-extract-publication-timeline]"));
      getChip("tool-download-supplementary")!.click();
      await Zotero.Promise.delay(100);
      await waitForReady();
      assert.equal(item.getAttachments().length, beforeAttCount + 1, getStatusText());
      assert.match(getStatusText(), /already present|已有/);
    }
    finally {
      restoreHttp?.();
    }

    // 4. Open the inventory and restore names directly inside their respective reports.
    assert.isNull(body.querySelector(".metaref-maintenance-button"));
    const action = (id: string, pattern: RegExp) => {
      const report = body.querySelector<HTMLDetailsElement>(`details[data-report-id="${id}"]`)!;
      if (!report.open)
        report.querySelector("summary")!.click();
      assert.isTrue(report.open);
      return Array.from(report.querySelectorAll("button") as ArrayLike<HTMLButtonElement>).find(button => pattern.test(button.textContent || "") && !button.disabled);
    };
    const inventory = () => Array.from(win.document.querySelectorAll("dialog[open]") as ArrayLike<HTMLDialogElement>)
      .find(dialog => dialog.textContent?.includes("si_fig1.pdf"));
    const confirm = win.confirm;
    try {
      const show = action("tool-download-supplementary", /Supplementary files|补充材料清单/i);
      assert.isOk(show, "file manifest command");
      show!.click();
      for (let i = 0; i < 100 && !inventory(); i++)
        await Zotero.Promise.delay(50);
      assert.isOk(inventory(), `the file appears in the manifest, status ${getStatusText()}`);
      assert.include(inventory()!.textContent || "", "SHA-256", "the manifest includes a content fingerprint");
      inventory()!.close();
      await waitForReady();
      const restore = action("tool-audit-attachment-hygiene", /Restore filenames|恢复附件名/i);
      assert.isOk(restore, "verified filename recovery command");
      win.confirm = () => false;
      restore!.click();
      assert.notEqual(mainAtt.attachmentFilename, originalName, "cancelling preserves the current name");
      win.confirm = () => true;
      restore!.click();
      win.confirm = confirm;
      for (let i = 0; i < 140 && mainAtt.attachmentFilename !== originalName; i++)
        await Zotero.Promise.delay(50);
      await waitForReady();
      assert.equal(mainAtt.attachmentFilename, originalName, getStatusText());
      assert.include(getStatusText(), originalName, "refreshed audit shows the restored filename");
      assert.isNull(win.document.querySelector("#metaref-maintenance-panel"), "no single-item verification dialog");
      assert.equal(await mainAtt.getFilePathAsync(), originalPath);
      assert.isTrue(await IOUtils.exists(String(originalPath)));
      assert.deepEqual(Array.from(await IOUtils.read(String(originalPath))), Array.from(pdfBytes));
    }
    finally {
      win.confirm = confirm;
      inventory()?.close();
    }

    // 5. Verify live toggle of individual chip visibility via preferences
    Zotero.Prefs.set(pref("workflow.actionsPane.chip.hygiene"), false, true);
    for (let i = 0; i < 40 && getChip("tool-audit-attachment-hygiene") !== null; i++)
      await Zotero.Promise.delay(50);
    assert.isNull(getChip("tool-audit-attachment-hygiene"), "disabling hygiene chip hides it immediately");
  });
});
