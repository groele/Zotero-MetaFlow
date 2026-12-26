import { assert } from "chai";
import { config } from "../../package.json";
import { Rules } from "../../src/rule-catalog";
import { fetchEasyScholarRank } from "../../src/services/journals/easyscholar";
import { SemanticScholarService } from "../../src/services/metadata/tool-update-metadata/services/semantic-scholar-service";
import { useHTTPTransport } from "../../src/services/network/http-transport";

describe("settings panel layout and validation in Zotero", function () {
  this.timeout(30_000);
  let restoreTransport: (() => void) | undefined;
  let win: Window & typeof globalThis;
  let pane: HTMLElement;
  let previousConcurrency: number;
  const pref = (key: string) => `${config.prefsPrefix}.${key}`;
  const find = (key: string) => pane.querySelector<HTMLElement>(`[preference='${pref(key)}']`)!;

  before(async function () {
    restoreTransport = useHTTPTransport((method, url, options) => Zotero.HTTP.request(method, url, options));
    previousConcurrency = Zotero.Prefs.get(pref("lint.numConcurrent"), true) as number;
    const entry = (Zotero.PreferencePanes as any).pluginPanes.find((entry: any) => entry.pluginID === config.addonID);
    win = Zotero.Utilities.Internal.openPreferences(entry.id)! as Window & typeof globalThis;
    for (let attempt = 0; attempt < 100 && !win.document.getElementById("metaref-concurrency-status"); attempt++)
      await Zotero.Promise.delay(50);
    await (win as any).Zotero_Preferences.waitForFirstPaneLoad();
    pane = win.document.getElementById("metaref") as HTMLElement;
    await win.document.l10n!.translateFragment(pane);
    await Zotero.Promise.delay(50);
  });

  after(function () {
    restoreTransport?.();
    Zotero.Prefs.set(pref("lint.numConcurrent"), previousConcurrency, true);
    win?.close();
  });

  it("initializes once and omits the removed search, section jump and global disclosure controls", async function () {
    const abbrPath = find("rule.require-journal-abbr.customDataPath") as HTMLInputElement;
    for (let attempt = 0; attempt < 100 && !abbrPath.value; attempt++)
      await Zotero.Promise.delay(25);
    assert.isTrue(abbrPath.value.endsWith("journal-abbr.json"), "the default built-in path stays visible");
    const actions = pane.querySelectorAll(".metaref-shortcut-action").length;
    pane.dispatchEvent(new win.Event("load"));
    pane.dispatchEvent(new win.Event("load"));
    assert.equal(pane.querySelectorAll(".metaref-shortcut-action").length, actions);
    assert.isAbove(actions, 0);
    assert.isNull(pane.querySelector(`[preference='${pref("rule.tool-update-metadata.option.allow-type-changed")}']`));
    assert.isNull(pane.querySelector(".metaref-settings-search, .metaref-settings-jump, .metaref-settings-disclosure, .metaref-settings-rule-actions"));
  });

  it("persists the single local/cloud priority control through real radio clicks", function () {
    const key = pref("rule.tool-update-metadata.option.mode");
    const before = Zotero.Prefs.get(key, true);
    const group = pane.querySelector("#metaref-metadata-source-priority")!;
    assert.exists(group);
    assert.lengthOf(pane.querySelectorAll(`[preference='${key}']`), 1);
    try {
      for (const value of ["all", "blank"]) {
        const radio = group.querySelector<HTMLElement>(`radio[value='${value}']`)!;
        assert.isNotEmpty(radio.getAttribute("label") || radio.textContent || "");
        radio.click();
        assert.equal(Zotero.Prefs.get(key, true), value);

        const htmlRadio = pane.querySelector<HTMLInputElement>(`#metaref-source-priority-${value}`);
        if (htmlRadio)
          assert.isTrue(htmlRadio.checked);
      }

      for (const value of ["all", "blank"]) {
        const htmlRadio = pane.querySelector<HTMLInputElement>(`#metaref-source-priority-${value}`);
        if (htmlRadio) {
          htmlRadio.click();
          assert.equal(Zotero.Prefs.get(key, true), value);
          assert.isTrue(htmlRadio.checked);
        }
      }
    }
    finally {
      if (before === undefined)
        Zotero.Prefs.clear(key, true);
      else
        Zotero.Prefs.set(key, before as string, true);
    }
  });

  it("keeps import dependencies and section ownership clear without duplicating controls", function () {
    const auto = find("lint.onAdded") as HTMLInputElement;
    const before = auto.checked;
    const steps = ["lint.onGroup", "metadata.autoUpdateOnAdded", "easyscholar.autoUpdateOnAdded"].map(key => find(key) as HTMLInputElement);
    const values = steps.map(step => step.checked);
    const general = auto.closest(".metaref-section-card")!;
    const data = pane.querySelector("details[data-task=maintenance] > #metaref-feedback-performance")!;
    assert.isTrue(data.contains(find("lint.notify")));
    assert.isTrue(data.contains(find("lint.numConcurrent")));
    assert.isTrue(steps.every(step => general.contains(step)));
    assert.isNotNull(pane.querySelector(":scope > .metaref-section-card > #metaref-easyscholar-settings"));
    const headings = [...pane.querySelectorAll(":scope > .metaref-section-card > summary [data-l10n-id]")].map(heading => heading.getAttribute("data-l10n-id"));
    assert.isBelow(headings.indexOf("metaref-core-workflows-heading"), headings.indexOf("metaref-section-rules"));
    try {
      if (auto.checked)
        auto.click();
      assert.isTrue(steps.every(step => step.disabled));
      assert.deepEqual(steps.map(step => step.checked), values, "disabling import preserves configured steps");
      auto.click();
      assert.isTrue(steps.every(step => !step.disabled));
      assert.deepEqual(steps.map(step => step.checked), values);
    }
    finally {
      if (auto.checked !== before)
        auto.click();
    }
  });

  it("persists every available checkbox binding and connects standard rule switches to the runner", function () {
    const controls = [...pane.querySelectorAll<HTMLInputElement>("input[type='checkbox'][preference]")];
    const saved = new Map(controls.map(control => [control.getAttribute("preference")!, { value: Zotero.Prefs.get(control.getAttribute("preference")!, true), checked: control.checked }]));
    let checked = 0;
    try {
      for (const control of controls.filter(control => !control.getAttribute("preference")!.includes(".easyscholar."))) {
        const key = control.getAttribute("preference")!;
        const importStep = ["lint.onGroup", "metadata.autoUpdateOnAdded", "easyscholar.autoUpdateOnAdded"].some(step => key === pref(step));
        const parents = controls.filter(parent => key.startsWith(`${parent.getAttribute("preference")}.`)
          || (key === pref("timeline.fallbackColumnMuted") && parent.getAttribute("preference") === pref("timeline.showColumn"))
          || (importStep && parent.getAttribute("preference") === pref("lint.onAdded"))).sort((a, b) => a.getAttribute("preference")!.length - b.getAttribute("preference")!.length);
        for (const parent of parents) {
          if (!parent.checked)
            parent.click();
        }
        assert.isFalse(control.disabled, `${key} is usable after its parent is enabled`);
        const previous = control.checked;
        control.click();
        assert.equal(Zotero.Prefs.get(key, true), !previous, `${key} persists an actual click`);
        const ruleID = key.replace(`${config.prefsPrefix}.rule.`, "");
        const rule = Rules.getByID(ruleID as ID);
        if (rule?.category !== "tool" && rule)
          assert.equal(Rules.getEnabledStandard().some(entry => entry.id === ruleID), !previous, `${key} controls standard execution`);
        control.click();
        assert.equal(Zotero.Prefs.get(key, true), previous, `${key} can be restored`);
        checked++;
      }
      assert.isAbove(checked, 70, "the audit covers ordinary, rule, workflow and menu switches");
    }
    finally {
      for (const control of controls) {
        const key = control.getAttribute("preference")!;
        const original = saved.get(key)!;
        if (original.value === undefined)
          Zotero.Prefs.clear(key, true);
        else
          Zotero.Prefs.set(key, original.value as boolean, true);
        control.checked = original.checked;
      }
      pane.dispatchEvent(new win.Event("change", { bubbles: true }));
    }
  });

  it("persists service credentials from their actual inputs and uses them in provider requests", async function () {
    const keys = ["easyscholar.secretKey", "semanticScholarToken"];
    const previous = new Map(keys.map(key => [key, Zotero.Prefs.get(pref(key), true)]));
    const inputs = keys.map(key => find(key) as HTMLInputElement);
    const request = Zotero.HTTP.request;
    let easyScholarCalls = 0;
    let semanticCalls = 0;
    Zotero.HTTP.request = (async (method: string, url: string, options: any) => {
      const parsed = new URL(url);
      if (parsed.hostname === "www.easyscholar.cc") {
        easyScholarCalls++;
        assert.equal(parsed.searchParams.get("secretKey"), "settings-audit-es-key");
        return { status: 200, responseText: JSON.stringify({ code: 200, data: { officialRank: { all: { sci: "Q1" } } } }) };
      }
      if (parsed.hostname === "api.semanticscholar.org") {
        semanticCalls++;
        assert.equal(options.headers["x-api-key"], "settings-audit-semantic-key");
        const response = JSON.stringify({ paperId: "settings-audit-paper", title: "Settings audit" });
        return { status: 200, response, responseText: response };
      }
      return request.call(Zotero.HTTP, method, url, options);
    }) as any;
    try {
      for (const [index, value] of ["  settings-audit-es-key  ", "  settings-audit-semantic-key  "].entries()) {
        inputs[index].value = value;
        inputs[index].dispatchEvent(new win.Event("change", { bubbles: true }));
        assert.equal(Zotero.Prefs.get(pref(keys[index]), true), value);
      }
      assert.equal((await fetchEasyScholarRank("Settings audit journal")).status, "success");
      await fetchEasyScholarRank("Settings audit journal");
      assert.equal(easyScholarCalls, 1, "an ordinary cached query uses the saved key once");
      await SemanticScholarService.fetch!({ identifiers: { DOI: "10.1234/settings-audit" }, debug() {} } as any);
      assert.equal(semanticCalls, 1);
      const button = pane.querySelector("#metaref-easyscholar-test")!;
      button.dispatchEvent(new win.Event("command", { bubbles: true }));
      for (let attempt = 0; attempt < 100; attempt++) {
        if (easyScholarCalls >= 2 && button.parentElement!.getAttribute("data-busy") !== "true")
          break;
        await Zotero.Promise.delay(50);
      }
      assert.equal(easyScholarCalls, 2, "the connection test deliberately makes a fresh request");
      assert.isNotEmpty(pane.querySelector("#metaref-easyscholar-test-status")!.textContent!);
    }
    finally {
      Zotero.HTTP.request = request;
      for (const [index, key] of keys.entries()) {
        const value = previous.get(key);
        if (value === undefined)
          Zotero.Prefs.clear(pref(key), true);
        else
          Zotero.Prefs.set(pref(key), value as string, true);
        inputs[index].value = String(value || "");
      }
    }
  });

  it("uses one card style for every section and links workflow modules to existing rule switches", async function () {
    assert.isAtLeast(pane.querySelectorAll(":scope > .metaref-section-card").length, 10);
    assert.isNotNull(pane.querySelector(":scope > .metaref-section-card > #metaref-core-workflows"));
    assert.isNotNull(pane.querySelector(":scope > .metaref-section-card > #metaref-tool-center"));
    const sections = [...pane.querySelectorAll(":scope > .metaref-section-card")];
    assert.lengthOf(pane.querySelectorAll("details details"), 0, "settings expose a single disclosure level");
    assert.isNotNull(pane.querySelector(".metaref-header #metaref-version-badge"));
    assert.isNotNull(pane.querySelector(".metaref-header #metaref-prefs-status"));
    assert.lengthOf(pane.querySelectorAll(".metaref-tabs .metaref-tab-btn[data-metaref-tab]"), 9);
    assert.isNotNull(pane.querySelector("#metaref-overview-banner"));
    assert.lengthOf(pane.querySelectorAll("#metaref-overview-banner .metaref-step[data-metaref-jump]"), 7);
    assert.isNotNull(pane.querySelector("#metaref-disabled-subsystem-banner"));
    assert.isNotNull(pane.querySelector("#metaref-settings-footer"));
    assert.isNotNull(sections[0].querySelector(":scope > summary [data-l10n-id$='subsystems-heading']"));
    assert.isNotNull(sections[2].querySelector(":scope > summary [data-l10n-id$='core-workflows-heading']"));
    assert.lengthOf(pane.querySelectorAll("checkbox[preference]"), 0, "all preference checkboxes use the same visible native control");
    for (const card of pane.querySelectorAll(":scope > .metaref-section-card"))
      assert.isNotNull(card.querySelector(":scope > summary"));
    for (const label of pane.querySelectorAll(".metaref-check-option"))
      assert.isNotEmpty(label.textContent!.trim(), "every native checkbox has a readable label");
    const titleRules = Rules.getStandard().filter(rule => /title/i.test(rule.id) && !/publication/i.test(rule.id));
    const before = new Map(titleRules.map(rule => [rule.id, Zotero.Prefs.get(pref(`rule.${rule.id}`), true)]));
    const module = pane.querySelector<HTMLInputElement>("#metaref-workflow-title")!;
    try {
      module.checked = false;
      module.click();
      for (const rule of titleRules)
        assert.isTrue(Zotero.Prefs.get(pref(`rule.${rule.id}`), true));
      module.click();
      for (const rule of titleRules)
        assert.isFalse(Zotero.Prefs.get(pref(`rule.${rule.id}`), true));
    }
    finally {
      for (const [id, value] of before) {
        Zotero.Prefs.set(pref(`rule.${id}`), value as boolean, true);
        (find(`rule.${id}`) as HTMLInputElement).checked = value as boolean;
      }
      pane.dispatchEvent(new win.Event("command", { bubbles: true }));
    }
    const cards = [...pane.querySelectorAll<HTMLDetailsElement>(":scope > .metaref-section-card")];
    const initial = cards.map(card => card.open);
    try {
      cards.forEach(card => card.open = false);
      win.resizeTo(920, 800);
      pane.scrollIntoView({ block: "start" });
      await Zotero.Promise.delay(100);
      const canvas = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas") as HTMLCanvasElement;
      canvas.width = win.innerWidth;
      canvas.height = win.innerHeight;
      (canvas.getContext("2d") as any).drawWindow(win, 0, 0, canvas.width, canvas.height, "rgb(245,245,245)");
      await IOUtils.write(PathUtils.join(PathUtils.tempDir, "metaref-unified-settings-overview.png"), Uint8Array.from(win.atob(canvas.toDataURL("image/png").split(",")[1]), char => char.charCodeAt(0)));
    }
    finally {
      cards.forEach((card, index) => card.open = initial[index]);
    }
  });

  it("separates cache policies from batch reports without expanding advanced rules by default", async function () {
    const data = pane.querySelector("#metaref-data-settings")!;
    assert.isNotNull(pane.querySelector("details[data-task=maintenance] > #metaref-batch-feedback #metaref-runtime-data-open"));
    assert.isNotNull(pane.querySelector("details[data-task=maintenance] > #metaref-batch-feedback #metaref-last-batch-report"));
    assert.isNotNull(data.querySelector("#metaref-clear-api-cache"));
    assert.isNotNull(data.querySelector("#metaref-open-cache-folder"));
    const cacheInput = data.querySelector<HTMLInputElement>("#metaref-cache-custom-path")!;
    assert.isNotNull(cacheInput);
    assert.include(cacheInput.value, "metaflow-data");
    assert.include(data.querySelector("#metaref-cache-folder-path")!.textContent!, "metaflow-data");
    assert.include(data.querySelector("#metaref-runtime-data-policy")!.textContent!, "500");
    assert.include(data.querySelector("#metaref-runtime-data-policy")!.textContent!, "90");
    assert.lengthOf(data.querySelectorAll(".metaref-cache-policy-grid .metaref-cache-policy-item input[type='number']"), 6);
    const policyChecks: Array<[string, string, number, number]> = [
      ["metaref-cache-easyscholar-days", "cache.easyScholarDays", 48, 90],
      ["metaref-cache-semanticscholar-days", "cache.semanticScholarDays", 12, 90],
      ["metaref-cache-history-days", "cache.historyDays", 15, 90],
      ["metaref-cache-history-limit", "cache.historyLimit", 120, 500],
      ["metaref-cache-max-mib", "cache.maxMiB", 16, 64],
      ["metaref-cache-max-entries", "cache.maxEntries", 512, 10000],
    ];
    try {
      for (const [id, key, nextVal, defaultVal] of policyChecks) {
        const input = data.querySelector<HTMLInputElement>(`#${id}`)!;
        assert.equal(Number(input.value), defaultVal, `${key} uses the expected initial value`);
        input.value = String(nextVal);
        input.dispatchEvent(new win.Event("input", { bubbles: true }));
        assert.equal(Zotero.Prefs.get(pref(key), true), nextVal, `${key} persists valid integer`);
        input.value = "0";
        input.dispatchEvent(new win.Event("input", { bubbles: true }));
        assert.equal(input.getAttribute("aria-invalid"), "true", `${key} rejects out-of-range value`);
        assert.equal(Zotero.Prefs.get(pref(key), true), nextVal);
        input.dispatchEvent(new win.Event("blur"));
        assert.equal(input.value, String(nextVal));
      }
      for (let attempt = 0; attempt < 40 && !data.querySelector("#metaref-cache-usage")!.textContent!.includes("512"); attempt++)
        await Zotero.Promise.delay(25);
      assert.include(data.querySelector("#metaref-cache-usage")!.textContent!, "512");
      assert.include(data.querySelector("#metaref-cache-usage")!.textContent!, "120");
      assert.include(data.querySelector("#metaref-cache-usage")!.textContent!, "16 MiB");
      assert.include(data.querySelector("#metaref-runtime-data-policy")!.textContent!, "15");
      assert.include(data.querySelector("#metaref-runtime-data-policy")!.textContent!, "120");
    }
    finally {
      for (const [id, key, , defaultVal] of policyChecks) {
        Zotero.Prefs.set(pref(key), defaultVal, true);
        const input = data.querySelector<HTMLInputElement>(`#${id}`)!;
        input.value = String(defaultVal);
        input.dispatchEvent(new win.Event("input", { bubbles: true }));
      }
    }
    const plugin = (Zotero as any)[config.addonInstance];
    const picker = plugin.data.ztoolkit.FilePicker.prototype;
    const originalOpen = picker.open;
    // A folder picker returns an existing directory. Gecko can reject missing paths during normalization.
    const customCacheDir = await IOUtils.createUniqueDirectory((Zotero as any).Profile.dir, "metaflow-custom-cache");
    const chooseBtn = data.querySelector<HTMLButtonElement>("#metaref-cache-choose-directory")!;
    const resetBtn = data.querySelector<HTMLButtonElement>("#metaref-cache-directory-row [data-reset-path='true']")!;
    try {
      const row = data.querySelector("#metaref-cache-directory-row")!;
      const waitForDirectory = async () => {
        for (let attempt = 0; attempt < 400 && row.hasAttribute("data-busy"); attempt++)
          await Zotero.Promise.delay(25);
        assert.isFalse(row.hasAttribute("data-busy"), "directory migration completed");
        assert.isFalse(row.hasAttribute("aria-busy"));
      };
      picker.open = async () => customCacheDir;
      chooseBtn.dispatchEvent(new win.Event("command", { bubbles: true }));
      await waitForDirectory();
      assert.equal(Zotero.Prefs.get(pref("cache.customDirectory"), true), customCacheDir);
      assert.equal(cacheInput.value, customCacheDir);
      assert.include(data.querySelector("#metaref-cache-folder-path")!.textContent!, customCacheDir);
      assert.equal(plugin.api.cache.runtimeData.cacheDirectory(), customCacheDir);
      await plugin.api.cache.runtimeData.flush();
      assert.isTrue(await IOUtils.exists(PathUtils.join(customCacheDir, "operation-history.json")), "runtime history writes to custom directory");
      resetBtn.dispatchEvent(new win.Event("command", { bubbles: true }));
      assert.isTrue(resetBtn.disabled && chooseBtn.disabled);
      assert.equal(row.getAttribute("aria-busy"), "true");
      await waitForDirectory();
      assert.isFalse(chooseBtn.disabled);
      assert.isTrue(resetBtn.disabled);
      assert.equal(Zotero.Prefs.get(pref("cache.customDirectory"), true), "");
      assert.include(cacheInput.value, "metaflow-data");
      assert.isTrue(await IOUtils.exists(PathUtils.join(cacheInput.value, "operation-history.json")));
      assert.include(data.querySelector("#metaref-cache-folder-path")!.textContent!, "metaflow-data");
    }
    finally {
      picker.open = originalOpen;
      Zotero.Prefs.set(pref("cache.customDirectory"), "", true);
      await IOUtils.remove(customCacheDir, { recursive: true, ignoreAbsent: true });
    }
    assert.lengthOf(pane.querySelectorAll("#metaref-clear-api-cache"), 1);
    const cards = [...pane.querySelectorAll<HTMLDetailsElement>(":scope > .metaref-section-card")];
    assert.isTrue(cards[0].open, "the first group opens initially");
    assert.isTrue(cards.slice(1).every(card => !card.open), "other groups wait for the user's choice");
    const rules = cards.find(card => card.querySelector(":scope > summary [data-l10n-id$='section-rules']"))!;
    assert.isFalse(rules.open, "advanced rules remain available without filling the initial screen");
    const card = data.closest("details") as HTMLDetailsElement;
    card.open = true;
    data.scrollIntoView({ block: "start" });
    await Zotero.Promise.delay(100);
    const rect = card.getBoundingClientRect();
    const canvas = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas") as HTMLCanvasElement;
    canvas.width = Math.ceil(rect.width);
    canvas.height = Math.min(Math.ceil(rect.height), win.innerHeight - Math.ceil(rect.top));
    (canvas.getContext("2d") as any).drawWindow(win, rect.left, rect.top, canvas.width, canvas.height, "rgb(245,245,245)");
    await IOUtils.write(PathUtils.join(PathUtils.tempDir, "metaref-global-data-settings.png"), Uint8Array.from(win.atob(canvas.toDataURL("image/png").split(",")[1]), char => char.charCodeAt(0)));
    card.open = false;
  });

  it("unifies command visibility and execution settings without duplicate bindings", async function () {
    const core = pane.querySelector<HTMLElement>("#metaref-core-workflows")!;
    const compact = find("menu.compact") as HTMLInputElement;
    const additional = core.querySelector<HTMLElement>("#metaref-additional-menu-options")!;
    const saved = new Map(["menu.compact", "menu.standard", "menu.tool-update-metadata"].map(key => [key, Zotero.Prefs.get(pref(key), true) as boolean]));
    const stages = ["workflow.updateBibliographic", "workflow.formatAfterUpdate"];
    const beforeStages = stages.map(key => Zotero.Prefs.get(pref(key), true));
    const cards = [...pane.querySelectorAll<HTMLDetailsElement>("details")];
    const opened = cards.map(card => card.open);
    try {
      assert.isTrue(core.contains(compact));
      assert.include(compact.closest(".metaref-check-option")!.textContent!, config.addonName);
      assert.isNull(pane.querySelector(":scope > .metaref-section-card > summary [data-l10n-id$='section-menu']"));
      for (const [key, id] of [["menu.standard", "metaref-workflow-settings"], ["menu.tool-update-metadata", "metaref-update-workflow-settings"]]) {
        const visible = find(key) as HTMLInputElement;
        assert.lengthOf(pane.querySelectorAll(`[preference='${pref(key)}']`), 1);
        assert.equal(visible.closest("[id^=metaref-][id$=-workflow-settings], #metaref-workflow-settings")!.id, id);
        visible.click();
        assert.equal(Zotero.Prefs.get(pref(key), true), visible.checked);
        assert.deepEqual(stages.map(key => Zotero.Prefs.get(pref(key), true)), beforeStages);
      }
      for (const enabled of [false, true]) {
        if (compact.checked !== enabled)
          compact.click();
        assert.equal(Zotero.Prefs.get(pref("menu.compact"), true), enabled);
        assert.equal(additional.hidden, enabled);
        for (const placement of pane.querySelectorAll<HTMLSelectElement>("[data-core-menu-command] select"))
          assert.equal(placement.hidden, enabled);
      }
      for (const [key, value] of saved) {
        if (key === "menu.compact")
          continue;
        const input = find(key) as HTMLInputElement;
        if (input.checked !== value)
          input.click();
      }
      cards.forEach(card => card.open = false);
      (core.closest("details") as HTMLDetailsElement).open = true;
      win.resizeTo(920, 900);
      core.scrollIntoView({ block: "start" });
      await Zotero.Promise.delay(100);
      const rect = core.closest("details")!.getBoundingClientRect();
      const canvas = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas") as HTMLCanvasElement;
      canvas.width = Math.ceil(rect.width);
      canvas.height = Math.ceil(rect.height);
      (canvas.getContext("2d") as any).drawWindow(win, rect.left, rect.top, canvas.width, canvas.height, "rgb(245,245,245)");
      await IOUtils.write(PathUtils.join(PathUtils.tempDir, "metaref-menu-workflow-unified.png"), Uint8Array.from(win.atob(canvas.toDataURL("image/png").split(",")[1]), char => char.charCodeAt(0)));
    }
    finally {
      for (const [key, value] of saved) {
        const input = find(key) as HTMLInputElement;
        if (input.checked !== value)
          input.click();
      }
      cards.forEach((card, index) => card.open = opened[index]);
    }
  });

  it("saves metadata update policy in preferences and never reopens the mode dialog", async function () {
    const modeKey = "rule.tool-update-metadata.option.mode";
    const typeKey = "rule.tool-update-metadata.option.allow-type-changed";
    const legacyKey = "rule.tool-update-metadata.option.slient";
    const previous = new Map([modeKey, typeKey, legacyKey].map(key => [key, Zotero.Prefs.get(pref(key), true)]));
    const mode = find(modeKey) as any;
    assert.isNull(find(typeKey), "retired type conversion is not a core command setting");
    const plugin = (Zotero as any)[config.addonInstance];
    const dialogs = plugin.data.dialogs.size;
    const rule = Rules.getByID("tool-update-metadata")!;
    assert.isNull(pane.querySelector(`[preference='${pref(legacyKey)}']`));
    try {
      Zotero.Prefs.set(pref(legacyKey), false, true);
      for (const value of ["blank", "all"]) {
        mode.value = value;
        mode.dispatchEvent(new win.Event("command", { bubbles: true }));
        await Zotero.Promise.delay(50);
        assert.equal(Zotero.Prefs.get(pref(modeKey), true), value);
        for (const enabled of [false, true]) {
          Zotero.Prefs.set(pref(typeKey), enabled, true);
          const options = await rule.prepare!({ items: [], debug() {} } as any);
          assert.include(options, { mode: value, allowTypeChanged: enabled, repairCreators: Zotero.Prefs.get(pref("metadata.repairCreators"), true) === true });
          assert.equal(plugin.data.dialogs.size, dialogs, "legacy prompt preference cannot reopen the mode dialog");
        }
      }
    }
    finally {
      for (const [key, value] of previous)
        Zotero.Prefs.set(pref(key), value as string | boolean, true);
      mode.value = previous.get(modeKey);
    }
  });

  it("preserves workflow and field dependencies after unrelated settings change", function () {
    const keys = ["workflow.updateBibliographic", "easyscholar.fields.jcr"];
    const before = new Map(keys.map(key => [key, Zotero.Prefs.get(pref(key), true)]));
    const set = (key: string, checked: boolean) => {
      const input = find(key) as HTMLInputElement;
      input.checked = checked;
      input.dispatchEvent(new win.Event("change", { bubbles: true }));
    };
    try {
      for (const key of keys)
        set(key, false);
      const versions = pane.querySelector<HTMLInputElement>("#metaref-workflow-update-versions")!;
      const pdf = pane.querySelector<HTMLInputElement>("#metaref-workflow-scan-pdf")!;
      const title = pane.querySelector<HTMLInputElement>("#metaref-workflow-search-title")!;
      assert.isNull(pane.querySelector("[preference$='.easyscholar.columns.jcr']"));
      pane.dispatchEvent(new win.Event("command", { bubbles: true }));
      for (const input of [versions, pdf, title])
        assert.isTrue(input.disabled, input.id);
      set("workflow.updateBibliographic", true);
      set("easyscholar.fields.jcr", true);
      assert.isFalse(versions.disabled);
      assert.isFalse(pdf.disabled);
      assert.isFalse(title.disabled);
    }
    finally {
      for (const [key, value] of before)
        set(key, value as boolean);
    }
  });

  it("resynchronizes dependent controls after external preference changes", async function () {
    for (const [parentKey, childKey] of [["lint.onAdded", "metadata.autoUpdateOnAdded"], ["workflow.updateBibliographic", "workflow.updateVersions"]]) {
      const key = pref(parentKey);
      const original = Zotero.Prefs.get(key, true) as boolean;
      const auto = find(parentKey) as HTMLInputElement;
      const child = find(childKey) as HTMLInputElement;
      try {
        for (const enabled of [false, true, false]) {
          Zotero.Prefs.set(key, enabled, true);
          for (let i = 0; i < 100 && (auto.checked !== enabled || child.disabled !== !enabled); i++)
            await Zotero.Promise.delay(20);
          assert.equal(auto.checked, enabled, parentKey);
          assert.equal(child.disabled, !enabled, childKey);
          assert.equal(child.closest(".metaref-check-option")?.classList.contains("is-disabled"), !enabled, childKey);
        }
      }
      finally {
        Zotero.Prefs.set(key, original, true);
      }
    }
  });

  it("persists every bound boolean control and exports a live control inventory", async function () {
    const controls = [...pane.querySelectorAll<HTMLInputElement>("input[type='checkbox'][preference]")];
    assert.isAtLeast(controls.length, 150);
    const inventory = [];
    for (const input of controls) {
      const key = input.getAttribute("preference")!;
      const before = Zotero.Prefs.get(key, true) as boolean;
      assert.isBoolean(before, key);
      inventory.push({ id: input.id, preference: key, disabled: input.disabled, value: before });
      try {
        for (const value of [!before, before]) {
          input.checked = value;
          input.dispatchEvent(new win.Event("change", { bubbles: true }));
          assert.equal(Zotero.Prefs.get(key, true), value, key);
        }
      }
      finally {
        input.checked = before;
        input.dispatchEvent(new win.Event("change", { bubbles: true }));
      }
    }
    const allControls = [...pane.querySelectorAll<HTMLInputElement>("[preference]")].map(input => ({ id: input.id, preference: input.getAttribute("preference"), element: input.localName, type: input.type, disabled: input.disabled }));
    for (const select of pane.querySelectorAll<HTMLSelectElement>("select[data-abbr-option], select[data-index-policy]")) {
      const key = select.dataset.abbrOption ? `rule.require-journal-abbr.${select.dataset.abbrOption}` : `insights.${select.dataset.indexPolicy}SourcePriority`;
      allControls.push({ id: select.id, preference: pref(key), element: "select", type: select.type, disabled: select.disabled });
    }
    await IOUtils.writeUTF8(PathUtils.join(PathUtils.tempDir, "metaflow-live-setting-controls.json"), JSON.stringify({ booleanControlsChecked: inventory, controls: allControls }, null, 2));
  });

  it("persists all abbreviation and journal-index source choices", function () {
    const controls = [...pane.querySelectorAll<HTMLSelectElement>("select[data-abbr-option], select[data-index-policy]")];
    assert.lengthOf(controls, 7);
    for (const input of controls) {
      const key = pref(input.dataset.abbrOption ? `rule.require-journal-abbr.${input.dataset.abbrOption}` : `insights.${input.dataset.indexPolicy}SourcePriority`);
      const before = Zotero.Prefs.get(key, true);
      try {
        const values = [...input.querySelectorAll("option[value], menuitem[value]")].map(option => option.getAttribute("value")!);
        assert.isNotEmpty(values, key);
        for (const value of values) {
          input.value = value;
          input.dispatchEvent(new win.Event("change", { bubbles: true }));
          input.dispatchEvent(new win.Event("command", { bubbles: true }));
          assert.equal(String(Zotero.Prefs.get(key, true)), value, key);
        }
      }
      finally {
        input.value = String(before);
        input.dispatchEvent(new win.Event("change", { bubbles: true }));
        input.dispatchEvent(new win.Event("command", { bubbles: true }));
      }
    }
  });

  it("redraws the duplicate collection when its statistics display switch changes", async function () {
    const input = find("duplicates.showStats") as HTMLInputElement;
    const before = input.checked;
    let redraws = 0;
    let requested = 0;
    let changed = 0;
    const onChange = () => changed++;
    input.addEventListener("change", onChange);
    const trigger = Zotero.Notifier.trigger;
    Zotero.Notifier.trigger = function (...args: Parameters<typeof trigger>) {
      if (args[0] === "redraw" && args[1] === "collection")
        requested++;
      return trigger.apply(this, args);
    };
    const observer = Zotero.Notifier.registerObserver({ notify(event: string) {
      if (event === "redraw")
        redraws++;
    } }, ["collection"], "metaflow-show-stats-setting-test", 1);
    try {
      input.click();
      for (let attempt = 0; attempt < 50; attempt++) {
        if (redraws)
          break;
        await Zotero.Promise.delay(10);
      }
      assert.equal(input.checked, !before);
      assert.isAtLeast(requested, 1, JSON.stringify({ connected: input.isConnected, disabled: input.disabled, changed, requested }));
      assert.isAtLeast(redraws, 1, JSON.stringify({ connected: input.isConnected, disabled: input.disabled, checked: input.checked, changed, requested, preference: Zotero.Prefs.get(pref("duplicates.showStats"), true) }));
    }
    finally {
      Zotero.Notifier.unregisterObserver(observer);
      Zotero.Notifier.trigger = trigger;
      input.removeEventListener("change", onChange);
      input.checked = before;
      input.dispatchEvent(new win.Event("change", { bubbles: true }));
    }
  });

  it("tests EasyScholar connections inline, prevents duplicate requests and redacts keys", async function () {
    const input = pane.querySelector<HTMLInputElement>("#metaref-easyscholar-key")!;
    const button = pane.querySelector<HTMLButtonElement>("#metaref-easyscholar-test")!;
    const status = pane.querySelector<HTMLElement>("#metaref-easyscholar-test-status")!;
    const previousValue = input.value;
    const previousKey = Zotero.Prefs.get(pref("easyscholar.secretKey"), true);
    const request = Zotero.HTTP.request;
    let requests = 0;
    let accepted = true;
    try {
      Zotero.HTTP.request = (async (method: string, url: string, options: any) => {
        if (new URL(url).hostname !== "www.easyscholar.cc")
          return request.call(Zotero.HTTP, method, url, options);
        requests++;
        assert.equal(new URL(url).searchParams.get("publicationName"), "Nature");
        await Zotero.Promise.delay(50);
        return { responseText: JSON.stringify(accepted ? { code: 200 } : { code: 403, msg: "Rejected connection-fixture-key" }) };
      }) as any;
      const run = async (key = "connection-fixture-key") => {
        input.value = key;
        input.dispatchEvent(new win.Event("input", { bubbles: true }));
        input.dispatchEvent(new win.Event("change", { bubbles: true }));
        button.dispatchEvent(new win.Event("command", { bubbles: true }));
        assert.isTrue(button.disabled);
        button.dispatchEvent(new win.Event("command", { bubbles: true }));
        for (let attempt = 0; attempt < 200 && button.disabled; attempt++)
          await Zotero.Promise.delay(25);
        assert.isFalse(button.disabled);
        assert.isNotEmpty(status.textContent!.trim());
      };
      await run();
      const success = status.textContent;
      assert.equal(requests, 1);
      accepted = false;
      await run();
      assert.equal(requests, 2);
      assert.notEqual(status.textContent, success);
      assert.notInclude(status.textContent!, "connection-fixture-key");
      assert.include(status.textContent!, "[redacted]");
      await run("");
      assert.equal(requests, 2, "an empty key makes no request");
    }
    finally {
      Zotero.HTTP.request = request;
      if (previousKey === undefined)
        Zotero.Prefs.clear(pref("easyscholar.secretKey"), true);
      else
        Zotero.Prefs.set(pref("easyscholar.secretKey"), previousKey as string, true);
      input.value = previousValue;
    }
  });

  it("links the hidden menu location to visibility and preserves the last visible location", function () {
    const key = "tool-update-easyscholar";
    const visible = Zotero.Prefs.get(pref(`menu.${key}`), true);
    const primary = Zotero.Prefs.get(pref(`menu.primary.${key}`), true);
    const checkbox = find(`menu.${key}`) as HTMLInputElement;
    const select = checkbox.closest(".metaref-menu-placement-row")!.querySelector("select")!;
    const initial = select.value;
    try {
      assert.isNotNull(select.querySelector("option[value='none']"));
      select.value = "primary";
      select.dispatchEvent(new win.Event("change", { bubbles: true }));
      assert.isTrue(checkbox.checked);
      select.value = "none";
      select.dispatchEvent(new win.Event("change", { bubbles: true }));
      assert.isFalse(Zotero.Prefs.get(pref(`menu.${key}`), true));
      assert.isFalse(checkbox.checked);
      checkbox.click();
      assert.equal(select.value, "primary");
      checkbox.click();
      assert.equal(select.value, "none");
      select.value = "nested";
      select.dispatchEvent(new win.Event("change", { bubbles: true }));
      assert.isTrue(Zotero.Prefs.get(pref(`menu.${key}`), true));
      assert.isFalse(Zotero.Prefs.get(pref(`menu.primary.${key}`), true));
      assert.isTrue(checkbox.checked);
    }
    finally {
      for (const [name, value] of [[`menu.${key}`, visible], [`menu.primary.${key}`, primary]] as const) {
        if (value === undefined)
          Zotero.Prefs.clear(pref(name), true);
        else
          Zotero.Prefs.set(pref(name), value as boolean, true);
      }
      checkbox.checked = visible as boolean;
      select.value = initial;
    }
  });

  it("keeps identifier controls inset from card edges at both window widths", async function () {
    const input = find("rule.no-doi-prefix");
    const card = input.closest(".metaref-section-card")!;
    const states = new Map<HTMLDetailsElement, boolean>();
    for (let ancestor: Element | null = card; ancestor; ancestor = ancestor.parentElement) {
      if (ancestor.localName === "details") {
        states.set(ancestor as HTMLDetailsElement, (ancestor as HTMLDetailsElement).open);
        (ancestor as HTMLDetailsElement).open = true;
      }
    }
    try {
      assert.isNotNull(input.closest("groupbox[data-task=rules]"));
      for (const width of [920, 780]) {
        win.resizeTo(width, 800);
        for (const overview of pane.querySelectorAll(".metaref-collapsible-card > p"))
          assert.equal(win.getComputedStyle(overview)?.marginInlineStart, "0px", "level-one overview starts at the card content edge");
        card.scrollIntoView({ block: "center" });
        await Zotero.Promise.delay(100);
        const rect = card.getBoundingClientRect();
        const control = input.getBoundingClientRect();
        assert.isAtLeast(control.left - rect.left, 13, "checkbox clears the border");
        const heading = card.querySelector(":scope > summary label")!.firstElementChild!.getBoundingClientRect();
        assert.closeTo(control.left, heading.left, 1, "checkbox aligns with its heading");
        assert.isAtLeast(rect.right - control.right, 13);
        assert.isAtMost(pane.scrollWidth, pane.clientWidth + 1);
      }
      const rect = card.getBoundingClientRect();
      const canvas = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas") as HTMLCanvasElement;
      canvas.width = Math.ceil(rect.width);
      canvas.height = Math.ceil(rect.height);
      (canvas.getContext("2d") as any).drawWindow(win, rect.left, rect.top, rect.width, rect.height, "rgb(245,245,245)");
      await IOUtils.write(PathUtils.join(PathUtils.tempDir, "metaref-card-inset.png"), Uint8Array.from(win.atob(canvas.toDataURL("image/png").split(",")[1]), char => char.charCodeAt(0)));
    }
    finally {
      for (const [detail, open] of states)
        detail.open = open;
    }
  });

  it("retains warnings without an automatic report and opens details only on request", async function () {
    const plugin = (Zotero as any)[config.addonInstance];
    const keys = ["lint.notify", "lint.onAdded"];
    const previous = new Map(keys.map(key => [key, Zotero.Prefs.get(pref(key), true)]));
    const item = new Zotero.Item("journalArticle");
    const dialogs = new Set(plugin.data.dialogs.keys());
    try {
      keys.forEach(key => Zotero.Prefs.set(pref(key), false, true));
      item.setField("title", "Quiet feedback fixture");
      await item.saveTx();
      await plugin.runner.add({ items: [item], rules: [{ id: "tool-update-metadata", scope: "item", apply({ report }: any) {
        report({ level: "warning", message: "Retained warning fixture" });
      } }] });
      assert.equal(plugin.data.dialogs.size, dialogs.size, "warnings do not automatically open detailed reports");
      assert.equal(plugin.runner.lastResult.warnings, 1);
      assert.isNotEmpty(pane.querySelector("#metaref-last-batch-status")!.textContent!);
      const button = pane.querySelector<HTMLButtonElement>("#metaref-last-batch-report")!;
      assert.isFalse(button.disabled);
      button.dispatchEvent(new win.Event("command", { bubbles: true }));
      for (let attempt = 0; attempt < 100 && plugin.data.dialogs.size === dialogs.size; attempt++)
        await Zotero.Promise.delay(25);
      const report = [...plugin.data.dialogs.entries()].find(([key]: any) => !dialogs.has(key))?.[1] as Window;
      assert.isDefined(report, "an explicit request opens the retained details");
      assert.include(report.document.body!.textContent!, "Retained warning fixture");
      report.close();
    }
    finally {
      for (const [key, value] of previous)
        Zotero.Prefs.set(pref(key), value as boolean, true);
      if (item.id)
        await item.eraseTx();
      for (const [key, dialog] of plugin.data.dialogs) {
        if (!dialogs.has(key))
          (dialog as Window).close();
      }
    }
  });

  it("persists independent ESI and Nature Index source priorities", async function () {
    for (const kind of ["esi", "nature"]) {
      const key = pref(`insights.${kind}SourcePriority`);
      const previous = Zotero.Prefs.get(key, true);
      const select = pane.querySelector<HTMLSelectElement>(`select[data-index-policy='${kind}']`)!;
      const initial = select.value;
      try {
        assert.lengthOf(select.options, 4);
        assert.isNotEmpty(win.document.getElementById(select.getAttribute("aria-labelledby")!)!.textContent!.trim());
        for (const value of ["api-first", "local-first", "api-only", "local-only"]) {
          select.value = value;
          select.dispatchEvent(new win.Event("change", { bubbles: true }));
          assert.equal(Zotero.Prefs.get(key, true), value);
        }
      }
      finally {
        Zotero.Prefs.set(key, previous as string, true);
        select.value = initial;
      }
    }
    const card = pane.querySelector("select[data-index-policy]")!.closest("details") as HTMLDetailsElement;
    const states = new Map<HTMLDetailsElement, boolean>();
    for (let ancestor: Element | null = card; ancestor; ancestor = ancestor.parentElement) {
      if (ancestor.localName === "details") {
        states.set(ancestor as HTMLDetailsElement, (ancestor as HTMLDetailsElement).open);
        (ancestor as HTMLDetailsElement).open = true;
      }
    }
    try {
      win.resizeTo(920, 800);
      card.scrollIntoView({ block: "center" });
      await Zotero.Promise.delay(100);
      assert.isAtMost(pane.scrollWidth, pane.clientWidth + 1);
      const rect = card.getBoundingClientRect();
      const canvas = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas") as HTMLCanvasElement;
      canvas.width = Math.ceil(rect.width);
      canvas.height = Math.ceil(rect.height);
      (canvas.getContext("2d") as any).drawWindow(win, rect.left, rect.top, rect.width, rect.height, "rgb(245,245,245)");
      await IOUtils.write(PathUtils.join(PathUtils.tempDir, "metaref-index-source-priority.png"), Uint8Array.from(win.atob(canvas.toDataURL("image/png").split(",")[1]), char => char.charCodeAt(0)));
    }
    finally {
      for (const [detail, open] of states)
        detail.open = open;
    }
  });

  it("validates custom files before activation, rejects edits at the same path, and keeps paths on cancellation", async function () {
    const plugin = (Zotero as any)[config.addonInstance];
    const picker = plugin.data.ztoolkit.FilePicker.prototype;
    const originalOpen = picker.open;
    const paths: string[] = [];
    const previous = new Map<string, unknown>();
    const choices: (string | undefined)[] = [];
    picker.open = async function () {
      assert.strictEqual(this.window, win, "the native picker belongs to the settings window");
      return choices.shift();
    };
    try {
      for (const [kind, rule, key, content, broken] of [
        ["abbr", "rule.require-journal-abbr", "rule.require-journal-abbr.customDataPath", "{\"QA Journal\":\"QA J.\"}", "broken JSON"],
        ["title", "rule.correct-title-sentence-case", "rule.correct-title-sentence-case.custom-term-path", "mos2,MoS2\n", "/[/g,invalid\n"],
      ]) {
        for (const name of [rule, key])
          previous.set(pref(name), Zotero.Prefs.get(pref(name), true));
        const control = find(rule) as HTMLInputElement;
        control.checked = true;
        control.dispatchEvent(new win.Event("command", { bubbles: true }));
        const path = PathUtils.join(PathUtils.tempDir, `metaref-settings-${Date.now()}-${kind}.${kind === "abbr" ? "json" : "csv"}`);
        paths.push(path);
        await Zotero.File.putContentsAsync(path, content);
        const input = find(key) as HTMLInputElement;
        const row = input.parentElement!;
        const button = row.querySelector(`#metaref-${kind}-choose-custom-data-button`)!;
        const status = row.querySelector(".metaref-custom-data-status")!;
        const choose = async (value: string | undefined) => {
          choices.push(value);
          button.dispatchEvent(new win.Event("command", { bubbles: true }));
          assert.equal(row.getAttribute("aria-busy"), "true");
          button.dispatchEvent(new win.Event("command", { bubbles: true }));
          for (let attempt = 0; attempt < 200 && row.hasAttribute("data-busy"); attempt++)
            await Zotero.Promise.delay(25);
          assert.isFalse(row.hasAttribute("data-busy"));
          assert.isFalse((button as HTMLButtonElement).disabled);
          assert.isEmpty(choices, "a repeated command must not open another picker");
        };
        await choose(path);
        assert.equal(Zotero.Prefs.get(pref(key), true), path);
        assert.equal(input.value, path);
        Zotero.Prefs.set(pref(key), `${path}.external`, true);
        await Zotero.Promise.delay(25);
        assert.equal(input.value, `${path}.external`, "the path display follows authoritative preference changes");
        Zotero.Prefs.set(pref(key), path, true);
        assert.include(status.textContent!, "1");
        const acceptedStatus = status.textContent;
        await Zotero.File.putContentsAsync(path, broken);
        await choose(path);
        assert.equal(Zotero.Prefs.get(pref(key), true), path, "failed validation preserves the previous choice");
        assert.notEqual(status.textContent, acceptedStatus, "edited contents must be revalidated rather than read from the old cache");
        assert.isNotEmpty(status.textContent!.trim());
        await choose(undefined);
        assert.equal(input.value, path);
        assert.equal(status.textContent, "");
        row.querySelector("[data-reset-path='true']")!.dispatchEvent(new win.Event("command", { bubbles: true }));
        if (kind === "abbr") {
          const builtin = row.querySelector("#metaref-abbr-use-builtin-button")!;
          builtin.dispatchEvent(new win.Event("command", { bubbles: true }));
          for (let attempt = 0; attempt < 200 && row.hasAttribute("data-busy"); attempt++)
            await Zotero.Promise.delay(25);
          assert.isTrue(input.value.endsWith("journal-abbr.json"));
          const data = await IOUtils.readJSON(input.value) as Record<string, string>;
          assert.equal(data["Nano Letters"], "Nano Lett.");
          assert.isAbove(Object.keys(data).length, 44000);
        }
        else { assert.equal(input.value, ""); }
        assert.equal(Zotero.Prefs.get(pref(key), true), kind === "abbr" ? input.value : "");
      }
    }
    finally {
      picker.open = originalOpen;
      for (const [key, value] of previous) {
        if (value === undefined)
          Zotero.Prefs.clear(key, true);
        else
          Zotero.Prefs.set(key, value as string | boolean, true);
      }
      for (const path of paths)
        await IOUtils.remove(path, { ignoreAbsent: true });
    }
  });

  it("persists every abbreviation source option in its independent collapsible card", async function () {
    const group = pane.querySelector("#metaref-journal-abbreviation-settings")!;
    const card = group.closest("details.metaref-section-card") as HTMLDetailsElement;
    assert.equal(card.parentElement, pane);
    card.open = true;
    const selects = [...group.querySelectorAll<HTMLSelectElement>("select[data-abbr-option]")];
    assert.lengthOf(selects, 5);
    assert.lengthOf(group.querySelectorAll("select[data-abbr-option='profile'] option"), 19);
    for (const select of selects) {
      const key = pref(`rule.require-journal-abbr.${select.dataset.abbrOption}`);
      const previous = Zotero.Prefs.get(key, true);
      try {
        for (const option of select.options) {
          select.value = option.value;
          select.dispatchEvent(new win.Event("change", { bubbles: true }));
          assert.equal(Zotero.Prefs.get(key, true), option.value);
          assert.isNotEmpty(option.textContent!.trim());
        }
      }
      finally {
        Zotero.Prefs.set(key, previous as string, true);
        select.value = previous as string;
      }
    }
    group.scrollIntoView({ block: "start" });
    await Zotero.Promise.delay(100);
    assert.isAtMost(group.scrollWidth, group.clientWidth + 1);
    const canvas = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas") as HTMLCanvasElement;
    canvas.width = win.innerWidth;
    canvas.height = win.innerHeight;
    (canvas.getContext("2d") as any).drawWindow(win, 0, 0, canvas.width, canvas.height, "rgb(245,245,245)");
    await IOUtils.write(PathUtils.join(PathUtils.tempDir, "metaref-abbreviation-settings.png"), Uint8Array.from(win.atob(canvas.toDataURL("image/png").split(",")[1]), char => char.charCodeAt(0)));
    card.open = false;
  });

  it("keeps invalid numeric values out of preferences and labels all input controls", async function () {
    const input = find("lint.numConcurrent") as HTMLInputElement;
    for (const value of ["4", "16", "1"]) {
      input.value = value;
      input.dispatchEvent(new win.Event("input", { bubbles: true }));
      assert.equal(Zotero.Prefs.get(pref("lint.numConcurrent"), true), Number(value));
    }
    for (const value of ["", "0", "17", "1.5"]) {
      input.value = value;
      input.dispatchEvent(new win.Event("input", { bubbles: true }));
      input.dispatchEvent(new win.Event("change", { bubbles: true }));
      assert.equal(input.getAttribute("aria-invalid"), "true");
      assert.equal(Zotero.Prefs.get(pref("lint.numConcurrent"), true), 1);
      input.dispatchEvent(new win.Event("blur"));
      assert.equal(input.value, "1");
      assert.isFalse(input.hasAttribute("aria-invalid"));
    }
    for (const control of pane.querySelectorAll<HTMLElement>("input[preference], radiogroup[preference]")) {
      const labelID = control.getAttribute("aria-labelledby");
      assert.isNotNull(labelID, `${control.getAttribute("preference")} has an accessible label`);
      for (const id of labelID!.trim().split(/\s+/))
        assert.isNotNull(win.document.getElementById(id), id);
    }
    win.resizeTo(780, 720);
    await Zotero.Promise.delay(100);
    const rect = pane.getBoundingClientRect();
    assert.isAtMost(pane.scrollWidth, pane.clientWidth + 1, "the settings panel fits its available width");
    const canvas = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas") as HTMLCanvasElement;
    canvas.width = Math.ceil(rect.width);
    canvas.height = Math.min(600, Math.ceil(rect.height));
    const context = canvas.getContext("2d")!;
    (context as any).drawWindow(win, rect.left, rect.top, canvas.width, canvas.height, "rgb(245,245,245)");
    const bytes = Uint8Array.from(win.atob(canvas.toDataURL("image/png").split(",")[1]), char => char.charCodeAt(0));
    await IOUtils.write(PathUtils.join(PathUtils.tempDir, `metaref-settings-${Zotero.locale}.png`), bytes);
  });

  it("restores a disabled module and keeps dependent preprint choices intact", async function () {
    const master = find("subsystem.enrichment") as HTMLInputElement;
    const versions = find("workflow.updateVersions") as HTMLInputElement;
    const mode = pane.querySelector<HTMLSelectElement>("#metaref-preprint-mode-select")!;
    const original = [master.checked, versions.checked];
    const value = mode.value;
    try {
      if (master.checked)
        master.click();
      await Zotero.Promise.delay(60);
      pane.querySelector<HTMLButtonElement>("#metaref-tab-online")!.click();
      const banner = pane.querySelector<HTMLElement>("#metaref-disabled-subsystem-banner")!;
      assert.isFalse(banner.hidden);
      assert.isTrue(pane.querySelector<HTMLElement>("#metaref-pdf-si-settings")!.inert);
      pane.querySelector<HTMLButtonElement>("#metaref-enable-subsystem-btn")!.click();
      await Zotero.Promise.delay(60);
      assert.isTrue(master.checked);
      assert.isTrue(banner.hidden);
      assert.isFalse(pane.querySelector<HTMLElement>("#metaref-pdf-si-settings")!.inert);
      assert.isFalse(versions.disabled);
      versions.click();
      assert.equal(mode.disabled, !versions.checked);
      versions.click();
      assert.equal(mode.disabled, !versions.checked);
      assert.equal(mode.value, value);
    }
    finally {
      Zotero.Prefs.set(pref("subsystem.enrichment"), original[0], true);
      Zotero.Prefs.set(pref("workflow.updateVersions"), original[1], true);
      pane.querySelector<HTMLButtonElement>("#metaref-tab-overview")!.click();
      await Zotero.Promise.delay(60);
    }
  });

  it("pairs each subsystem switch with its own accessible destination and exposes online policies", async function () {
    assert.isNotNull(find("rule.no-item-duplication").closest("details[data-task=duplicates]"));
    assert.isNotNull(find("workflow.tldrEnabled").closest("#metaref-tldr-settings"));
    const rows = [...pane.querySelectorAll<HTMLElement>("#metaref-subsystems-settings .metaref-module-row")];
    assert.lengthOf(rows, 7);
    for (const row of rows) {
      const link = row.querySelector("[data-metaref-jump]") as HTMLButtonElement;
      const input = row.querySelector("input") as HTMLInputElement;
      assert.equal(input.getAttribute("preference"), pref(`subsystem.${link.dataset.metarefSubsystem}`));
      assert.equal(input.getAttribute("aria-describedby"), row.querySelector(".metaref-module-hint")!.id);
      const before = input.checked;
      link.click();
      assert.equal(pane.dataset.activeTab, link.dataset.metarefJump);
      assert.equal(win.document.activeElement?.id, `metaref-tab-${link.dataset.metarefJump}`);
      assert.equal(input.checked, before);
      pane.querySelector<HTMLButtonElement>("#metaref-tab-overview")!.click();
    }
    pane.querySelector<HTMLButtonElement>("#metaref-tab-online")!.click();
    for (const id of ["integrity-oa-settings", "pdf-si-settings", "preprint-mode-select", "metadata-provider-options"]) {
      const control = pane.querySelector<HTMLElement>(`#metaref-${id}`)!;
      const card = control.closest("details[data-task=online]") as HTMLDetailsElement;
      assert.isNotNull(card, id);
      const before = card.open;
      card.open = true;
      assert.isAbove(control.getBoundingClientRect().height, 0, id);
      card.open = before;
    }
    assert.isNull(pane.querySelector("#metaref-update-staging :is(input, select, button)"));
    pane.querySelector<HTMLButtonElement>("#metaref-tab-overview")!.click();
    await Zotero.Promise.delay(50);
  });

  it("captures the nine task pages and verifies their live task boundaries", async function () {
    win.resizeTo(815, 900);
    const tabs = [...pane.querySelectorAll<HTMLButtonElement>("button[data-metaref-tab]")];
    const cards = [...pane.querySelectorAll<HTMLDetailsElement>(":scope > details")];
    assert.lengthOf(tabs, 9);
    await Zotero.Promise.delay(100);
    tabs[0].click();
    const columns = tabs.findIndex(tab => tab.offsetTop !== tabs[0].offsetTop);
    if (columns > 0) {
      tabs[0].dispatchEvent(new win.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      assert.equal(pane.dataset.activeTab, tabs[columns].dataset.metarefTab);
      tabs[columns].dispatchEvent(new win.KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
      assert.equal(pane.dataset.activeTab, "overview");
    }
    for (const button of tabs) {
      const task = button.dataset.metarefTab!;
      button.click();
      const visible = cards.filter(card => card.dataset.task === task);
      assert.isNotEmpty(visible, task);
      for (const card of cards)
        card.open = card === visible[0];
      pane.scrollIntoView({ block: "start" });
      await Zotero.Promise.delay(200);
      assert.equal(pane.dataset.activeTab, task);
      const subtitle = pane.querySelector(".metaref-subtitle")!;
      const guide = task === "overview" ? "settings-header-subtitle" : `settings-guide-${task}`;
      assert.equal(subtitle.getAttribute("data-l10n-id"), `metaref-${guide}`);
      assert.isNotEmpty(subtitle.textContent!.trim());
      assert.notInclude(subtitle.textContent!, guide);
      assert.isAtMost(pane.scrollWidth, pane.clientWidth + 1, task);
      assert.isTrue(tabs.every(tab => tab.scrollWidth <= tab.clientWidth + 1), task);
      assert.isAbove(visible[0].getBoundingClientRect().height, 0, task);
      const body = visible[0].querySelector(":scope > .metaref-card-body, :scope > groupbox")!;
      const style = win.getComputedStyle(body)!;
      // Measure the content edges, including spacing supplied by the outer card.
      const cardRect = visible[0].getBoundingClientRect();
      const cardStyle = win.getComputedStyle(visible[0])!;
      const bodyRect = body.getBoundingClientRect();
      const left = bodyRect.left + Number.parseFloat(style.borderLeftWidth) + Number.parseFloat(style.paddingLeft);
      const right = bodyRect.right - Number.parseFloat(style.borderRightWidth) - Number.parseFloat(style.paddingRight);
      assert.closeTo(left - cardRect.left - Number.parseFloat(cardStyle.borderLeftWidth), 16, 0.5, task);
      assert.closeTo(cardRect.right - right - Number.parseFloat(cardStyle.borderRightWidth), 16, 0.5, task);
      if (task === "online") {
        const box = body.querySelector("input[type=checkbox]")!.getBoundingClientRect();
        assert.closeTo(box.left - visible[0].getBoundingClientRect().left, 17, 1, task);
      }
      for (const other of cards.filter(card => !visible.includes(card)))
        assert.equal(other.getBoundingClientRect().height, 0, other.dataset.task);
      const rect = pane.getBoundingClientRect();
      const canvas = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas") as HTMLCanvasElement;
      canvas.width = Math.ceil(rect.width);
      const captureHeight = task === "overview" ? visible[0].getBoundingClientRect().bottom - rect.top + 9 : rect.height;
      canvas.height = Math.min(Math.ceil(captureHeight), Math.floor(win.innerHeight - rect.top), 800);
      (canvas.getContext("2d") as any).drawWindow(win, rect.left, rect.top, canvas.width, canvas.height, "rgb(245,245,245)");
      const bytes = Uint8Array.from(win.atob(canvas.toDataURL("image/png").split(",")[1]), char => char.charCodeAt(0));
      await IOUtils.write(PathUtils.join(PathUtils.tempDir, `metaflow-preview-${task}.png`), bytes);
    }
  });
});
