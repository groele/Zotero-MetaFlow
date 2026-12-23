// Keep the controls in the same order and on the same grid when a tool is hidden.
export const QUICK_CHIP_CSS = `
  .metaref-quick-chips { display:flex; flex-wrap:wrap; gap:6px; width:100%; min-width:0; }
  .metaref-quick-chip[data-rule-id="tool-download-supplementary"] {
    --mf-chip-tone:#3984ef; --mf-chip-ink:light-dark(#2256a2, #aacfff);
  }
  .metaref-quick-chip[data-rule-id="tool-extract-publication-timeline"] {
    --mf-chip-tone:#8961e0; --mf-chip-ink:light-dark(#6341a8, #d3baff);
  }
  .metaref-quick-chip[data-rule-id="tool-audit-attachment-hygiene"] {
    --mf-chip-tone:#14ad91; --mf-chip-ink:light-dark(#086b5e, #83e3cf);
  }
  .metaref-actions-pane-wrap .metaref-quick-chip {
    appearance:none; display:inline-flex; flex:1 1 0; align-items:center; justify-content:center; gap:5px;
    box-sizing:border-box; min-width:min-content; height:auto !important; min-height:31px !important; max-height:none !important;
    margin:0 !important; padding:5px 6px !important; border-radius:7px !important;
    border:1px solid color-mix(in srgb, var(--fill-primary, currentColor) 13%, transparent) !important;
    background:color-mix(in srgb, var(--mf-chip-tone) var(--mf-chip-tint, 10%), var(--material-background, #fff)) padding-box !important;
    box-shadow:0 1px 2px rgb(0 0 0 / 4%) !important;
    color:var(--mf-chip-ink, var(--fill-primary)) !important;
    font:inherit; font-size:12px; font-weight:550; line-height:1.35; text-align:center;
    cursor:pointer; transition:background-color 120ms ease;
  }
  .metaref-quick-chip svg {
    width:15px; height:15px; flex:none; fill:none; stroke:currentColor; stroke-width:1.8;
    stroke-linecap:round; stroke-linejoin:round;
  }
  .metaref-quick-chip span { white-space:nowrap; }
  .metaref-quick-chip:hover:enabled { --mf-chip-tint:16%; }
  .metaref-quick-chip[data-selected] { --mf-chip-tint:20%; font-weight:600; }
  .metaref-quick-chip:active:enabled { --mf-chip-tint:25%; }
  .metaref-quick-chip:focus-visible { outline:2px solid var(--accent-blue,#245ac7); outline-offset:1px; }
  .metaref-quick-chip:disabled { opacity:.55; cursor:default; }
  @container (max-width:270px) { .metaref-quick-chip svg { display:none; } }
  @media (forced-colors:active) {
    .metaref-actions-pane-wrap .metaref-quick-chip {
      background:ButtonFace !important; color:ButtonText !important; border-color:ButtonText !important;
    }
    .metaref-quick-chip[data-selected] span { text-decoration:underline; }
  }
`;
