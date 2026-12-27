export function ensureJournalPaneStyles(doc?: Document | null) {
  if (!doc)
    return;
  const styleID = "metaref-journal-pane-styles";
  if (doc.getElementById(styleID))
    return;
  const style = doc.createElementNS("http://www.w3.org/1999/xhtml", "style");
  style.id = styleID;
  style.textContent = `
    item-pane-custom-section[data-pane*="metaref-journal-insights"],
    item-pane-custom-section[data-pane*="metaref-journal-insights"] > collapsible-section,
    item-pane-custom-section[data-pane*="metaref-journal-insights"] [data-type="body"],
    collapsible-section[data-pane*="metaref-journal-insights"],
    collapsible-section[data-pane*="metaref-journal-insights"] > [data-type="body"] {
      min-width: 0;
      max-width: 100%;
      box-sizing: border-box;
      padding: 0 !important;
      margin: 0 !important;
    }
    item-pane-custom-section[data-pane*="metaref-journal-insights"] collapsible-section:not([open]) [data-type="body"],
    collapsible-section[data-pane*="metaref-journal-insights"]:not([open]) [data-type="body"],
    collapsible-section:not([open]) > [data-type="body"]:has(> .metaref-journal-pane-wrap) {
      max-height: 0 !important;
      padding: 0 !important;
      margin: 0 !important;
      overflow: hidden !important;
    }
    item-pane-custom-section[data-pane*="metaref-journal-insights"] .head .title-box .summary:empty,
    item-pane-custom-section[data-pane*="metaref-journal-insights"] collapsible-section > .head .title-box .summary:empty,
    item-pane-custom-section[data-pane*="metaref-journal-insights"] .summary:empty,
    collapsible-section[data-pane*="metaref-journal-insights"] .summary:empty {
      display: none !important;
    }
    item-pane-sidenav .btn[data-pane*="metaref-journal-insights"] {
      width: 28px !important;
      height: 28px !important;
      min-width: 28px !important;
      padding: 4px !important;
      overflow: hidden !important;
      font-size: 0 !important;
      line-height: 0 !important;
      color: transparent !important;
      white-space: nowrap !important;
      box-sizing: border-box !important;
    }
    .metaref-journal-pane-wrap {
      padding: 10px 12px 12px;
      line-height: 1.5;
      overflow-wrap: anywhere;
      color: var(--fill-primary);
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      width: 100%;
      min-width: 0;
      max-width: 100%;
    }
    .metaref-journal-pane-wrap * {
      box-sizing: border-box;
    }
    .metaref-journal-pane-wrap .mf-journal-cycle {
      --mf-ink:light-dark(#245792,#a8cfff);
      --mf-line:color-mix(in srgb,currentColor 12%,transparent);
      display:grid; gap:3px; min-width:0; margin:0 0 13px; padding:9px 10px;
      border:1px solid var(--mf-line); border-radius:8px;
      background:color-mix(in srgb,var(--mf-ink) 5%,transparent);
      font:13px/1.45 system-ui,"Microsoft YaHei UI",sans-serif; font-variant-numeric:tabular-nums;
    }
    .metaref-journal-pane-wrap .mf-journal-cycle[role=button] { cursor:pointer; }
    .metaref-journal-pane-wrap .mf-journal-cycle[role=button]:hover {
      background:color-mix(in srgb,var(--mf-ink) 10%,transparent);
      border-color:color-mix(in srgb,var(--mf-ink) 40%,transparent);
    }
    .metaref-journal-pane-wrap .mf-journal-cycle:focus-visible { outline:2px solid var(--mf-ink); outline-offset:2px; }
    .metaref-journal-pane-wrap .mf-cycle-head, .metaref-journal-pane-wrap .mf-cycle-coverage {
      display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between; gap:2px 8px; min-width:0;
    }
    .metaref-journal-pane-wrap .mf-cycle-label { font-weight:600; }
    .metaref-journal-pane-wrap .mf-cycle-days { color:var(--mf-ink); font-weight:650; font-size:16px; }
    .metaref-journal-pane-wrap .mf-journal-cycle[role=button] .mf-cycle-days::after {
      content:""; display:inline-block; margin-inline:6px 2px; width:5px; height:5px; vertical-align:3px;
      border-block-start:1.5px solid currentColor; border-inline-end:1.5px solid currentColor; transform:rotate(45deg);
    }
    .metaref-journal-pane-wrap .mf-cycle-coverage,.metaref-journal-pane-wrap .mf-cycle-detail,
    .metaref-journal-pane-wrap .mf-journal-cycle[data-incomplete] .mf-cycle-days {
      font-size:13px; color:var(--fill-secondary,inherit);
    }
    .metaref-journal-pane-wrap .mf-cycle-small { font-weight:500; color:light-dark(#855000,#f2c681); }
    .metaref-journal-pane-wrap .mf-cycle-compare { border-top:1px solid var(--mf-line); padding-top:5px; margin-top:2px; }
    @media (forced-colors:active) {
      .metaref-journal-pane-wrap .mf-journal-cycle { border-color:CanvasText; }
      .metaref-journal-pane-wrap .mf-journal-cycle[role=button] .mf-cycle-days { color:LinkText; }
    }
    [data-journal-share]:hover { background:color-mix(in srgb,currentColor 8%,transparent)!important;color:var(--fill-primary)!important; }
    [data-journal-share][data-share-success] { color:var(--accent-green,#16803c)!important; }
    @media(prefers-color-scheme:dark) {
      [data-journal-share][data-share-success] { color:var(--accent-green,#6ee7b7)!important; }
    }
    [data-journal-share]:focus-visible { outline:2px solid var(--fill-primary);outline-offset:2px; }
    [data-journal-share]:disabled { cursor:progress;opacity:.7; }
    @media(prefers-reduced-motion:no-preference) {
      [data-journal-share] { transition:color 160ms ease,background-color 160ms ease,transform 160ms ease; }
      [data-journal-share]:active { transform:scale(.94); }
    }
  `;
  (doc.head || doc.documentElement)?.append(style);
}
