/**
 * Most of this code is from Zotero team's official Make It Red example[1]
 * or the Zotero 7 documentation[2].
 * [1] https://github.com/zotero/make-it-red
 * [2] https://www.zotero.org/support/dev/zotero_7_for_developers
 */

function install(data, reason) {}

// Zotero reuses this sandbox across disables. A new enable can arrive
// while the old instance is still flushing and owns the global slot.
let shutdownPending;
let activation = 0;
let activeRuntime;

function retireRuntime(runtime) {
  if (!runtime)
    return;
  if (activeRuntime === runtime)
    activeRuntime = undefined;
  runtime.retired = true;
  // A cancelled startup can still resume inside its original script scope.
  // Release that scope's addon binding only after both hooks have returned.
  if (!runtime.starting)
    delete runtime.ctx.addon;
}

function setDefaultPrefs(rootURI) {
  try {
    const branch = Services.prefs.getDefaultBranch("");
    Services.scriptloader.loadSubScript(`${rootURI}prefs.js`, {
      pref(pref, value) {
        switch (typeof value) {
          case "boolean":
            branch.setBoolPref(pref, value);
            break;
          case "string":
            branch.setStringPref(pref, value);
            break;
          case "number":
            branch.setIntPref(pref, value);
            break;
          default:
            break;
        }
      },
    });
  }
  catch (e) {
    dump(`[Zotero MetaFlow] Error loading default prefs: ${e}\n`);
  }
}

async function startup({ id, version, resourceURI, rootURI }, reason) {
  const current = ++activation;
  if (shutdownPending) {
    await shutdownPending;
    if (current !== activation)
      return;
  }
  /**
   * Global variables for plugin code.
   * The `_globalThis` is the global root variable of the plugin sandbox environment
   * and all child variables assigned to it is globally accessible.
   * See `src/index.ts` for details.
   */
  const ctx = {
    rootURI,
  };
  ctx._globalThis = ctx;
  setDefaultPrefs(rootURI);

  const runtime = { ctx, starting: true, closing: false, retired: false };
  activeRuntime = runtime;
  try {
    Services.scriptloader.loadSubScript(`${rootURI}/content/scripts/__addonRef__.js`, ctx);
    await Zotero.__addonInstance__.hooks.onStartup();
  }
  catch (error) {
    if (!runtime.closing)
      retireRuntime(runtime);
    throw error;
  }
  finally {
    runtime.starting = false;
    if (runtime.retired)
      delete ctx.addon;
  }
}

async function onMainWindowLoad({ window }, reason) {
  await Zotero.__addonInstance__?.hooks.onMainWindowLoad(window);
}

async function onMainWindowUnload({ window }, reason) {
  await Zotero.__addonInstance__?.hooks.onMainWindowUnload(window);
}

function shutdown({ id, version, resourceURI, rootURI }, reason) {
  if (reason === APP_SHUTDOWN) {
    return;
  }

  activation++;
  if (!shutdownPending && Zotero.__addonInstance__) {
    const runtime = activeRuntime;
    if (runtime)
      runtime.closing = true;
    shutdownPending = Promise.resolve(Zotero.__addonInstance__.hooks.onShutdown()).finally(() => {
      retireRuntime(runtime);
      shutdownPending = undefined;
    });
  }
  return shutdownPending;
}

function uninstall(data, reason) {}
