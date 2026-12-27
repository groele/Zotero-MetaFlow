/** Scoped to the per-article history. The journal and statistics views own their layouts. */
export const timelineSummaryStyle = `
  .mf-history:has(.mf-article-events) {
    container:mf-article / inline-size;
    --mf-article-ink:light-dark(#285893,#a5caff);
    --mf-article-alert:light-dark(#955212,#ffd59c);
    --mf-article-faint:color-mix(in srgb,currentColor 5%,transparent);
    font-variant-numeric:tabular-nums;
  }
  .mf-history:has(.mf-article-events)>.mf-heading { flex-wrap:wrap; gap:4px 6px; }
  .mf-history:has(.mf-article-events)>.mf-heading>span:first-of-type { min-width:0; }
  .mf-history:has(.mf-article-events)>.mf-heading .mf-duration {
    border-radius:5px; padding:2px 6px; margin-inline-start:auto; white-space:normal;
    color:var(--mf-article-ink); background:color-mix(in srgb,currentColor 8%,transparent);
    font-size:12px; font-weight:600;
  }
  .mf-history .mf-duration[data-kind=partial] { color:var(--fill-secondary,inherit)!important; }
  .mf-history .mf-duration[data-kind=review] { color:var(--mf-article-alert)!important; }
  .mf-history .mf-article-events { padding-block:6px; margin-block:0 5px; }
  .mf-history .mf-article-events .mf-event {
    min-height:29px; padding-inline-start:15px; padding-block:3px;
    grid-template-columns:minmax(0,1fr) max-content minmax(48px,auto);
    gap:1px 8px; line-height:1.4; font-size:13px;
  }
  .mf-history .mf-article-events .mf-name { font-weight:500; min-width:0; }
  .mf-history .mf-article-events .mf-date { font-weight:600; user-select:text; }
  .mf-history .mf-article-events .mf-gap { font-size:12px; }
  .mf-history .mf-article-events .mf-event::after { box-sizing:border-box; width:8px; height:8px; inset-inline-start:1px; top:calc(50% - 4px); }
  .mf-history .mf-article-events .mf-event[data-kind=revision]::after {
    background:var(--material-background,Canvas); border:2px solid var(--mf-article-ink);
  }
  .mf-history .mf-article-events .mf-event[data-kind=online]::after,
  .mf-history .mf-article-events .mf-event[data-kind=published]::after { background:var(--fill-secondary,currentColor); }
  .mf-history .mf-event-notes { color:var(--fill-secondary,inherit); line-height:1.55; padding:2px 0 4px; }
  .mf-history .mf-event-notes[data-kind=review] { color:var(--mf-article-alert); }
  .mf-history:has(.mf-article-events) .mf-evidence { margin:0; padding:2px 0; }
  .mf-history:has(.mf-article-events) .mf-evidence summary { font-size:13px; padding-block:2px; }
  .mf-history:has(.mf-article-events) .mf-evidence[open]>summary { font-weight:600; color:inherit; }
  .mf-history .mf-event-source { margin-block:4px; padding:5px 8px; border-radius:5px; background:var(--mf-article-faint); user-select:text; }
  .mf-history .mf-event-source>strong { font-size:12px; font-weight:600; }
  .mf-history .mf-event-source .mf-note { overflow-wrap:anywhere; max-height:8em; overflow:auto; }
  .mf-history:has(.mf-article-events) .mf-field { min-width:0; align-items:center; }
  .mf-history:has(.mf-article-events) .mf-field input { font:inherit; font-variant-numeric:tabular-nums; }
  .mf-history:has(.mf-article-events) :is(summary,button,input):focus-visible {
    outline:2px solid var(--mf-article-ink); outline-offset:1px;
  }
  @container mf-article (max-width:246px) {
    .mf-history .mf-article-events .mf-event { grid-template-columns:minmax(0,1fr) max-content; padding-block:4px; }
    .mf-history .mf-article-events .mf-name { grid-column:1/-1; color:var(--fill-secondary,inherit); font-size:12px; }
    .mf-history .mf-article-events .mf-gap { grid-column:2; }
    .mf-history .mf-article-events .mf-date { white-space:normal; }
    .mf-history:has(.mf-article-events)>.mf-heading .mf-duration { order:1; margin-inline-start:0; flex-basis:100%; text-align:start; }
    .mf-history:has(.mf-article-events)>.mf-heading::after { margin-inline-start:auto; }
    .mf-history:has(.mf-article-events) .mf-field { flex-direction:column; align-items:stretch; gap:2px; }
    .mf-history:has(.mf-article-events) .mf-field input { max-width:100%; box-sizing:border-box; margin-inline:0; }
  }
  @media (forced-colors:active) {
    .mf-history .mf-article-events .mf-event::after { border:2px solid CanvasText; }
    .mf-history .mf-article-events .mf-event::before { background:CanvasText; }
  }
`;
