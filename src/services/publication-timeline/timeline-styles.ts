export function ensureTimelineStyles(doc: Document) {
  const host = doc.head || doc.documentElement;
  if (!host || doc.getElementById?.("metaflow-history-style"))
    return;
  const style = doc.createElementNS("http://www.w3.org/1999/xhtml", "style");
  style.id = "metaflow-history-style";
  style.textContent = `
    .mf-history { --mf-accent:var(--accent-blue,#2865e7); --mf-line:color-mix(in srgb,currentColor 12%,transparent);
      width:100%; min-width:0; flex:1 0 100%; box-sizing:border-box; border:1px solid var(--mf-line);
      border-radius:9px; background:var(--material-background,transparent); font:12px/1.5 system-ui,"Microsoft YaHei UI",sans-serif;
      color:var(--fill-primary,inherit); overflow-wrap:anywhere; }
    .mf-history[data-metaflow-timeline-card] { margin-top:10px; }
    .mf-history>.mf-heading { display:flex; gap:7px; align-items:center; padding:8px 10px; cursor:pointer;
      font-size:13px; font-weight:600; list-style:none; user-select:none; border-radius:8px; }
    .mf-history>.mf-heading:hover { background:color-mix(in srgb,currentColor 4%,transparent); }
    .mf-history>.mf-heading::after { content:""; width:6px; height:6px; border:solid currentColor; border-width:0 1.5px 1.5px 0;
      margin-inline: auto 3px; transform:rotate(45deg); opacity:.62; flex:none; }
    .mf-history[open]>.mf-heading::after { transform:rotate(225deg); }
    .mf-history .mf-duration { margin-inline-start:auto; color:var(--mf-accent); background:color-mix(in srgb,var(--mf-accent) 10%,transparent);
      border-radius:20px; padding:1px 8px; white-space:nowrap; font-size:12px; font-variant-numeric:tabular-nums; }
    .mf-history>.mf-heading:has(.mf-duration)::after { margin-inline-start:3px; }
    .mf-history .mf-content { padding:0 10px 9px; }
    .mf-history .mf-events { border-block:1px solid var(--mf-line); padding-block:5px; margin-bottom:5px; }
    .mf-history .mf-event { display:grid; grid-template-columns:minmax(0,1fr) max-content minmax(45px,auto); align-items:center; gap:6px;
      position:relative; min-height:26px; padding-inline-start:15px; font-variant-numeric:tabular-nums; }
    .mf-history .mf-event:not(:last-child)::before { content:""; position:absolute; inset-inline-start:4px; top:50%; height:100%; width:1px;
      background:color-mix(in srgb,var(--mf-accent) 30%,transparent); }
    .mf-history .mf-event::after { content:""; position:absolute; inset-inline-start:1px; width:7px; height:7px; border-radius:50%; background:var(--mf-accent); }
    .mf-history .mf-event[data-kind=accepted]::after { background:var(--accent-green,#13996b); }
    .mf-history .mf-date { white-space:nowrap; font-weight:500; }
    .mf-history .mf-gap { text-align:end; color:var(--fill-secondary); white-space:nowrap; }
    .mf-history .mf-evidence { margin:4px 0; }
    .mf-history .mf-evidence summary { color:var(--fill-secondary); cursor:pointer; font-size:12px; }
    .mf-history .mf-note { user-select:text; white-space:pre-line; color:var(--fill-secondary); padding:3px 0; }
    .mf-history .mf-file { padding-block:7px; border-top:1px solid var(--mf-line); }
    .mf-history .mf-choice,.mf-history .mf-field { display:flex; gap:6px; align-items:baseline; margin:5px 0; }
    .mf-history .mf-choice input { flex:none; margin:0; }
    .mf-history .mf-field input { flex:1; min-width:0; }
    .mf-history .mf-small { appearance:none; cursor:pointer; color:inherit; padding:3px 8px; margin:5px 5px 0 0; min-width:0; height:auto;
      background:transparent; border-radius:6px; border:1px solid var(--mf-line); font:inherit; }
    .mf-history .mf-small:hover:not(:disabled) { border-color:var(--mf-accent); color:var(--mf-accent); }
    .mf-history .mf-small:disabled { opacity:.5; cursor:default; }
    .mf-history .mf-apply { color:var(--mf-accent); font-weight:600; }
    .metaref-quick-chips svg { width:14px; height:14px; fill:none; stroke:currentColor; stroke-width:1.55; stroke-linecap:round; stroke-linejoin:round; flex:none; }
    .metaref-quick-chips .mf-heading svg { color:var(--mf-accent); }
    .metaref-quick-chips [data-level=error] .mf-heading svg { color:var(--accent-red,#d94242); }
    .metaref-quick-chips [data-level=warning] .mf-heading svg { color:var(--accent-orange,#cb7900); }
    .metaref-actions-pane-wrap .metaref-quick-chips .metaref-quick-chip { display:inline-flex; justify-content:center; gap:4px; align-items:center; }
    .metaref-actions-pane-wrap .metaref-quick-chips .metaref-quick-chip[data-selected] { color:var(--accent-blue,#2865e7)!important;
      background:color-mix(in srgb,var(--accent-blue,#2865e7) 8%,transparent)!important; border-color:color-mix(in srgb,var(--accent-blue,#2865e7) 30%,transparent)!important; }
    @container (max-width:270px) { .metaref-quick-chip svg { display:none; } }
  `;
  host.append(style);
}
