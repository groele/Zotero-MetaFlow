export const REPORT_CSS = `
#metaref-report-body {
  --mf-line: var(--color-border, color-mix(in srgb, CanvasText 15%, transparent));
  --mf-blue: var(--accent-blue, #3367cb);
  --mf-muted: var(--fill-secondary, color-mix(in srgb, CanvasText 70%, transparent));
  --mf-hover: var(--fill-quinary, color-mix(in srgb, CanvasText 6%, transparent));
  line-height: 1.5;
}
#metaref-report-body > p { margin: 0; color: var(--mf-muted); font-size: 13px; }
#metaref-report-body :is(input, select, button, summary) { font: inherit; box-sizing: border-box; }
#metaref-report-body :is(input, select, button, summary):focus-visible { outline: 2px solid var(--mf-blue); outline-offset: 1px; }
#metaref-report-body :is(#metaref-report-filter-row, #metaref-report-actions) :is(button, select, input) {
  appearance: none; background: var(--color-button, Canvas); color: inherit; font-size: 13px;
  border: 1px solid var(--mf-line); border-radius: 5px; margin: 0; padding: 4px 10px; min-height: 29px;
}
#metaref-report-body #metaref-report-actions #metaref-report-open-tabs {
  order: -2; color: white; background: var(--mf-blue); border-color: transparent;
}
#metaref-report-actions #metaref-report-undo { order: 1; }
#metaref-report-actions #metaref-report-exports { order: 2; margin-inline-start: auto; font-size: 13px; }
#metaref-report-exports[open] { flex-basis: 100%; }
#metaref-report-exports summary { cursor: pointer; color: var(--mf-muted); padding: 4px 2px; }
#metaref-report-body #metaref-report-exports button { margin: 4px 6px 0 0; }
#metaref-report-body #metaref-report-filter-row { border-top: 1px solid var(--mf-line); padding-top: 10px; }
#metaref-report-body #metaref-report-filter-row select { appearance: auto; }
#metaref-report-body #metaref-report-filter-row input { flex: 1 1 200px; min-width: 130px; background: var(--mf-hover); }
#metaref-report-page { font-size: 13px; color: var(--mf-muted); font-variant-numeric: tabular-nums; }
#metaref-report-body button:disabled { opacity: .48; }
#metaref-report-body button:enabled:hover { cursor: pointer; box-shadow: inset 0 0 0 99px var(--mf-hover); }
#metaref-report-entries { overflow: auto; scrollbar-width: thin; padding: 2px; max-height: 410px; }
#metaref-report-entries > div > button:first-child { max-width: 100%; white-space: normal; overflow-wrap: anywhere; line-height: 1.45; }
#metaref-report-entries > div > button:first-child:hover { color: var(--mf-blue) !important; box-shadow: none; }
@media (forced-colors: active) { #metaref-report-body button { border: 1px solid ButtonText !important; } }
`;
