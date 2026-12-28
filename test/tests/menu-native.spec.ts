import { assert } from "chai";
import { config } from "../../package.json";
import { waitForItemTree } from "../helpers/item-tree";

const key = `${config.prefsPrefix}.lint.onAdded`;

describe("native flat menu commands", function () {
  this.timeout(30_000);
  const plugin = () => (Zotero as any)[config.addonInstance];
  const items: Zotero.Item[] = [];
  let original: unknown;
  let compact: unknown;
  let chemicalMenuVisible: unknown;

  before(function () {
    original = Zotero.Prefs.get(key, true);
    Zotero.Prefs.set(key, false, true);
    compact = Zotero.Prefs.get(`${config.prefsPrefix}.menu.compact`, true);
    Zotero.Prefs.set(`${config.prefsPrefix}.menu.compact`, false, true);
    chemicalMenuVisible = Zotero.Prefs.get(`${config.prefsPrefix}.menu.correct-title-chemical-formula`, true);
    Zotero.Prefs.set(`${config.prefsPrefix}.menu.correct-title-chemical-formula`, true, true);
  });

  after(async function () {
    for (const item of items)
      await item.eraseTx();
    Zotero.Prefs.set(key, original as boolean, true);
    Zotero.Prefs.set(`${config.prefsPrefix}.menu.compact`, compact as boolean, true);
    Zotero.Prefs.set(`${config.prefsPrefix}.menu.correct-title-chemical-formula`, chemicalMenuVisible as boolean, true);
  });

  afterEach(async function () {
    for (const dialog of plugin().data.dialogs.values())
      dialog.close();
    const win = Zotero.getMainWindow();
    const popup = win.document.getElementById("zotero-itemmenu") as any;
    const root = popup.querySelector("menu[data-l10n-id='metaref-menuitem-label']") as any;
    const sub = root?.querySelector("menupopup") as any;
    if (root && (root.open || sub?.state !== "closed")) {
      root.open = false;
      sub?.hidePopup();
      if (sub)
        await wait(() => sub.state === "closed", "submenu cleanup");
    }
    popup.hidePopup();
    await wait(() => popup.state === "closed", "menu cleanup");
  });
  async function wait(condition: () => boolean, label = "native command") {
    for (let attempt = 0; attempt < 200 && !condition(); attempt++)
      await Zotero.Promise.delay(50);
    const windows = [...plugin().data.dialogs].map(([id, window]: [string, Window]) => ({ id, closed: window.closed, title: window.document?.title }));
    assert.isTrue(condition(), `${label} must complete; tracked=${JSON.stringify(windows)}`);
  }

  function activateMenuItem(_win: Window, command: XULElement): boolean {
    const popup = command.parentElement as any;
    popup.activateItem(command);
    return true;
  }

  async function closeMenu(popup: any, sub: any) {
    const root = popup.querySelector("menu[data-l10n-id='metaref-menuitem-label']") as any;
    if (root?.open || sub.state !== "closed") {
      root.open = false;
      sub.hidePopup();
      await wait(() => sub.state === "closed", "submenu close");
    }
    popup.hidePopup();
    await wait(() => popup.state === "closed", "menu close");
    await menuCleanup();
  }

  function menuCleanup(): Promise<void> {
    // Zotero's MenuManager removes command listeners in requestIdleCallback
    // after popuphidden. Let it finish before rebuilding the next native menu.
    return new Promise(resolve => Zotero.getMainWindow().requestIdleCallback(() => resolve(), { timeout: 1000 }));
  }

  beforeEach(async function () {
    for (const dialog of plugin().data.dialogs.values())
      dialog.close();
    await wait(() => plugin().data.dialogs.size === 0, "earlier report cleanup");
  });

  const menu = async (batch = false) => {
    // Isolate menu focus from timed native notices left by earlier commands.
    Zotero.ProgressWindowSet.closeAll();
    const win = Zotero.getMainWindow();
    if (win.windowState === win.STATE_MINIMIZED)
      win.restore();
    win.focus();
    await wait(() => win.document.hasFocus(), "main window focus");
    await wait(() => !win.document.hidden, "main window visibility");
    // Earlier settings suites may still be rebuilding their column definitions.
    await waitForItemTree(win);
    if (items[0]) {
      if (batch && !items[1]) {
        const book = new Zotero.Item("book");
        book.setField("title", "Second publication for batch checks");
        await book.saveTx();
        items.push(book);
      }
      const ids = items.slice(0, batch ? 2 : 1).map(item => item.id);
      await win.ZoteroPane.selectItems(ids);
      await win.ZoteroPane.itemSelected();
      assert.sameMembers(win.ZoteroPane.getSelectedItems().map(item => item.id), ids);
    }
    const popup = win.document.getElementById("zotero-itemmenu") as any;
    popup.hidePopup();
    await wait(() => popup.state === "closed", "previous popup closing");
    await menuCleanup();
    // Optional hover reset. Actual menu opening, popupshown and command execution are still verified below.
    (win as any).windowUtils?.sendMouseEvent?.("mousemove", 0, 0, 0, 0, 0);
    await win.ZoteroPane.buildItemContextMenu();
    const show = async (target: any, open: () => void, label: string) => {
      let listener: (event: Event) => void;
      let timer: ReturnType<typeof setTimeout>;
      const shown = new Promise<void>((resolve) => {
        listener = (event: Event) => {
          if (event.target === target) {
            resolve();
          }
        };
        target.addEventListener("popupshown", listener);
      });
      try {
        open();
        await Promise.race([shown, new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error(`${label} did not emit popupshown ${JSON.stringify({ state: target.state, connected: target.isConnected, hidden: win.document.hidden, windowState: win.windowState, anchor: target.parentElement?.getBoundingClientRect().toJSON(), popup: popup.getBoundingClientRect().toJSON(), children: target.children.length, focus: win.document.hasFocus() })}`)), 10_000);
        })]);
      }
      finally {
        clearTimeout(timer!);
        target.removeEventListener("popupshown", listener!);
      }
    };
    await show(popup, () => popup.openPopup(win.document.getElementById("zotero-items-tree"), "after_start", 0, 0, true), "Main popup");
    await wait(() => Boolean(popup.querySelector("menu[data-l10n-id='metaref-menuitem-label']")), "native menu initialization");
    const root = popup.querySelector("menu[data-l10n-id='metaref-menuitem-label']") as any;
    assert.isFalse(root.disabled);
    // The native context menu may scroll on a shorter desktop. Reveal its
    // submenu anchor and let widget layout settle before opening its child.
    root.scrollIntoView({ block: "nearest", behavior: "instant" });
    await Zotero.Promise.delay(50);
    const sub = root.querySelector("menupopup") as any;
    await show(sub, () => {
      root.open = true;
    }, "MetaFlow submenu");
    assert.equal(sub.querySelectorAll(":scope > menu").length, 0, "no nested menu arrows");
    assert.equal(sub.querySelectorAll(":scope > menuitem").length, 52);
    const submission = sub.querySelector("menuitem[data-l10n-id='metaref-rule-tool-check-submission-compliance-menu-item']");
    assert.equal(submission.hidden, !batch, "only batches get the submission dialog");
    for (const field of ["title", "creators", "date", "watch"])
      assert.equal(sub.querySelector(`[data-l10n-id='metaref-menu-item-${field}']`).hidden, batch);
    for (const entry of [root, ...sub.querySelectorAll("menuitem"), ...popup.querySelectorAll(":scope > menuitem[data-l10n-id^='metaref-']")]) {
      assert.include(entry.style.getPropertyValue("--custom-menu-icon-light"), "metaref-16.svg", "all MetaFlow menu entries have the selected icon");
      assert.include(entry.style.getPropertyValue("--custom-menu-icon-dark"), "metaref-16.svg");
      assert.isTrue(entry.classList.contains(entry.localName === "menu" ? "menu-iconic" : "menuitem-iconic"));
    }
    return { win, popup, sub };
  };

  it("loads the packaged brand icons at their declared sizes", async function () {
    const win = Zotero.getMainWindow();
    const entry = (Zotero.PreferencePanes as any).pluginPanes.find((pane: any) => pane.pluginID === config.addonID);
    const icons = `${entry.src.slice(0, entry.src.lastIndexOf("/") + 1)}icons/`;
    for (const size of [16, 32, 48, 96, 128, 256, 512]) {
      const image = new win.Image();
      image.src = `${icons}metaref-${size}.png`;
      await image.decode();
      assert.equal(image.naturalWidth, size);
      assert.equal(image.naturalHeight, size);
    }
    const image = new win.Image();
    image.src = `${icons}metaref-16.svg`;
    await image.decode();
    assert.equal(image.naturalWidth, 16);
    assert.equal(image.naturalHeight, 16);
  });

  it("runs a formatter from its actual menu element on two consecutive openings", async function () {
    const item = new Zotero.Item("journalArticle");
    item.setField("publicationTitle", "Physical Review Letters");
    item.setField("title", "Native MoS2");
    await item.saveTx();
    items.push(item);
    const win = Zotero.getMainWindow();
    await win.ZoteroPane.selectItem(item.id);
    for (let run = 0; run < 2; run++) {
      item.setField("title", `Native ${run} MoS2`);
      await item.saveTx();
      const { popup, sub } = await menu();
      const command = sub.querySelector("menuitem[data-l10n-id='metaref-rule-correct-title-chemical-formula-menu-item']") as any;
      assert.isFalse(command.disabled);
      assert.isFalse(command.hidden, "the tested formatter is explicitly enabled in the menu");
      const commandObserved = activateMenuItem(win, command);
      await closeMenu(popup, sub);
      await wait(
        () => item.getField("title", false, true) === `Native ${run} MoS<sub>2</sub>` && !item.hasChanged(),
        `formatter run ${run + 1} (title=${item.getField("title", false, true)}, changed=${item.hasChanged()}, nativeCommand=${commandObserved})`,
      );
      await (plugin().runner as any).runningQueue;
    }
  });

  it("toggles protection and direct watches without opening a single-item dialog", async function () {
    this.timeout(60_000);
    const snapshot = JSON.stringify(items[0].toJSON());
    for (const field of ["title", "watch"]) {
      for (const [step, state] of ["inactive", "active", "inactive"].entries()) {
        const { win, popup, sub } = await menu();
        const command = sub.querySelector(`[data-l10n-id='metaref-menu-item-${field}']`);
        await wait(() => !command.disabled, `save ${field} switch`);
        assert.equal(JSON.parse(command.getAttribute("data-l10n-args")).state, state, `${field}, step ${step}`);
        const labels = field === "title" ? [/^Protect title|^保护题名/i, /^Unprotect title|^取消保护题名/i] : [/^Watch this item|^追踪此条目/i, /^Remove direct item watch|^取消单独追踪此条目/i];
        await wait(() => labels[Number(state === "active")].test(command.getAttribute("label")), "localized switch label");
        if (step < 2)
          activateMenuItem(win, command);
        await closeMenu(popup, sub);
        assert.isNull(win.document.querySelector("#metaref-maintenance-panel"));
      }
    }
    assert.equal(JSON.stringify(items[0].toJSON()), snapshot);
  });

  it("opens a read-only batch report and switches profiles locally", async function () {
    const { win, popup, sub } = await menu(true);
    const record = items[0];
    const snapshot = JSON.stringify(record.toJSON());
    const pref = `${config.prefsPrefix}.workflow.styleProfile`;
    const original = Zotero.Prefs.get(pref, true);
    const command = sub.querySelector("menuitem[data-l10n-id='metaref-rule-tool-check-submission-compliance-menu-item']") as any;
    assert.isFalse(command.disabled);
    assert.isFalse(command.hidden);
    activateMenuItem(win, command);
    await closeMenu(popup, sub);
    const panel = () => win.document.querySelector("#metaref-maintenance-panel") as HTMLDialogElement;
    await wait(() => !!panel()?.querySelector(".mf-results"), "submission report");
    try {
      assert.isTrue(panel().open);
      assert.isAbove(panel().getBoundingClientRect().width, 200);
      assert.isAtMost(panel().scrollWidth, panel().clientWidth + 2);
      for (const node of Array.from(panel().querySelectorAll("h2,button,option,label,small,section,[role=status]") as ArrayLike<Element>))
        assert.notInclude(node.textContent || "", "maintenance-", "visible labels must resolve via Fluent");
      const select = panel().querySelector("select") as HTMLSelectElement;
      assert.lengthOf(select.options, 5);
      select.selectedIndex = (select.selectedIndex + 1) % 5;
      select.dispatchEvent(new win.Event("change"));
      await wait(() => panel()?.querySelector("select") !== select, "reassess selected preset");
      assert.equal(Zotero.Prefs.get(pref, true), original);
      assert.isNull(panel().querySelector("input[type=checkbox]"), "batch checks have no single-item controls");
      assert.equal(JSON.stringify(record.toJSON()), snapshot);
      assert.isFalse(record.hasChanged());
    }
    finally {
      panel()?.close();
    }
    await wait(() => !panel(), "maintenance dialog cleanup");
  });

  it("shows visible results for both index commands without saving item metadata", async function () {
    this.timeout(60_000);
    const item = items[0];
    const snapshot = JSON.stringify(item.toJSON());
    const commands = [["rule-tool-query-esi-menu-item", "ESI"], ["tool-query-nature-index-menu-item", "Nature Index"]];
    for (const [id, expected] of [...commands, ...commands, ...commands]) {
      const { win, popup, sub } = await menu();
      const command = sub.querySelector(`menuitem[data-l10n-id='metaref-${id}']`) as any;
      assert.isFalse(command.disabled);
      activateMenuItem(win, command);
      await closeMenu(popup, sub);
      const section = win.document.querySelector("item-pane-custom-section[data-pane*='metaref-journal-insights']") as any;
      await section._handleRefresh();
      assert.include(section.textContent!, expected);
      assert.equal(JSON.stringify(item.toJSON()), snapshot);
      assert.equal(plugin().data.dialogs.size, 0, "index results stay in the item pane");
    }
  });

  it("shows a user-pinned command only at the first context-menu level and still executes it once", async function () {
    const pref = `${config.prefsPrefix}.menu.primary.correct-title-chemical-formula`;
    const previous = Zotero.Prefs.get(pref, true);
    const item = items[0];
    item.setField("title", "Pinned MoS2");
    await item.saveTx();
    try {
      Zotero.Prefs.set(pref, true, true);
      const { win, popup, sub } = await menu();
      const selector = "menuitem[data-l10n-id='metaref-rule-correct-title-chemical-formula-menu-item']";
      const nested = sub.querySelector(selector) as HTMLElement;
      const primary = popup.querySelector(`:scope > ${selector}`) as HTMLElement;
      assert.isTrue(nested.hidden);
      assert.isNotNull(primary);
      assert.isFalse(primary.hidden);
      activateMenuItem(win, primary as unknown as XULElement);
      await closeMenu(popup, sub);
      await wait(() => item.getField("title", false, true) === "Pinned MoS<sub>2</sub>" && !item.hasChanged());
    }
    finally {
      if (previous === undefined)
        Zotero.Prefs.clear(pref, true);
      else
        Zotero.Prefs.set(pref, previous as boolean, true);
    }
  });

  it("previews a publication change online and fills only missing locators on explicit request", async function () {
    const item = items[0];
    const title = "Excitons in layered crystals";
    const DOI = "10.1234/metaflow-tracking-example";
    const work = { DOI, "title": [title], "type": "journal-article", "author": [{ family: "Wang", given: "Wei" }], "published-online": { "date-parts": [[2025, 12, 20]] }, "published-print": { "date-parts": [[2026]] }, "volume": "42", "article-number": "e123" };
    const request = Zotero.HTTP.request;
    const win = Zotero.getMainWindow();
    const panel = () => win.document.querySelector("#metaref-maintenance-panel") as HTMLDialogElement;
    const button = (pattern: RegExp) => Array.from(panel().querySelectorAll("button") as ArrayLike<HTMLButtonElement>).find(b => pattern.test(b.textContent || ""))!;
    try {
      item.setField("title", title);
      item.setField("date", "2025-12-20");
      item.setField("DOI", DOI);
      item.setCreators([{ creatorType: "author", firstName: "Wei", lastName: "Wang" }]);
      await item.saveTx();
      const snapshot = JSON.stringify(item.toJSON());
      let lookups = 0;
      Zotero.HTTP.request = (async (method: any, url: string, options: any) => {
        const target = new URL(url);
        if (["localhost", "127.0.0.1"].includes(target.hostname))
          return request.call(Zotero.HTTP, method, url, options);
        if (target.hostname !== "api.crossref.org" || !decodeURIComponent(target.pathname).endsWith(DOI))
          throw new Error("Unexpected test request");
        lookups++;
        const text = JSON.stringify({ message: work });
        return { status: 200, response: text, responseText: text };
      }) as any;
      const { popup, sub } = await menu(true);
      activateMenuItem(win, sub.querySelector("menuitem[data-l10n-id='metaref-rule-tool-check-submission-compliance-menu-item']") as XULElement);
      await closeMenu(popup, sub);
      await wait(() => !!panel()?.querySelector(".mf-results"), "offline audit");
      assert.equal(lookups, 0);
      button(/Preview online|联网试算/i).click();
      await wait(() => !!panel()?.querySelector(".mf-results")?.textContent?.includes("e123"), "preview publication locators");
      assert.equal(JSON.stringify(item.toJSON()), snapshot);
      assert.equal(lookups, 1);
      button(/Check and fill gaps|核验并补空/i).click();
      await wait(() => !panel()?.querySelector("[inert]") && item.getField("pages") === "e123" && !item.hasChanged(), "save missing fields");
      assert.equal(item.getField("volume"), "42");
      assert.equal(item.getField("date", false, true), "2025-12-20");
      const saved = JSON.stringify(item.toJSON());
      button(/Check and fill gaps|核验并补空/i).click();
      await wait(() => !panel().querySelector("[inert]"), "idempotent second run");
      assert.equal(JSON.stringify(item.toJSON()), saved);
    }
    finally {
      Zotero.HTTP.request = request;
      panel()?.close();
    }
  });
});
