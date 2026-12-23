export const ITEM_REPORT_CSS = `
.metaref-item-report {
  color: var(--fill-primary, CanvasText); font: 13px/1.5 system-ui, "Microsoft YaHei UI", sans-serif;
  border-block-start: 1px solid var(--color-border, color-mix(in srgb, currentColor 13%, transparent));
  padding-top: 5px; min-width: 0;
}
.metaref-item-report > summary { cursor:pointer; padding: 3px 0; font-weight: 600; }
.metaref-item-report > summary::marker { font-size: 11px; color: var(--fill-secondary); }
.metaref-item-report > summary span { margin-inline-start: 8px; font-weight: 400; color: var(--fill-secondary); }
.metaref-item-report > summary:focus-visible, .metaref-item-report button:focus-visible { outline: 2px solid var(--accent-blue, Highlight); outline-offset: 1px; }
.metaref-item-report .mf-batch-details { padding-block: 3px; }
.metaref-item-report .mf-batch-line { display: block; margin-block: 4px; padding: 5px 8px; border-radius: 5px; background: var(--fill-quinary, color-mix(in srgb, currentColor 5%, transparent)); overflow-wrap: anywhere; user-select: text; }
.metaref-item-report .mf-batch-line strong { font-weight: 600; margin-inline-end: 6px; }
.metaref-item-report [data-level="warning"] strong { color: light-dark(#8b5700, #ffda87); }
.metaref-item-report [data-level="error"] strong { color: light-dark(#b42332, #ff8791); }
.metaref-item-report .mf-batch-line span { display:block; white-space:pre-wrap; }
.metaref-item-report .mf-batch-before { color:var(--fill-secondary); }
.metaref-item-report .mf-batch-footer { display:flex; align-items:center; flex-wrap:wrap; gap:4px; color:var(--fill-secondary); }
.metaref-item-report .mf-batch-footer button {
  appearance:none; background:transparent; border:0; margin:0 0 0 auto; padding:4px 2px; color:var(--accent-blue, LinkText);
  font:inherit; cursor:pointer; height:auto; max-height:none;
}
.metaref-item-report .mf-batch-footer button:hover { text-decoration: underline; }
`;
