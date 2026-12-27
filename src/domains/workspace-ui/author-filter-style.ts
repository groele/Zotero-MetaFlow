export const authorFilterStyle = `
#metaflow-dashboard .author-filter-row{
  display:flex;align-items:center;flex-wrap:wrap;gap:7px 16px;
  border-top:1px solid var(--rule);padding-top:9px;min-width:0;
}
#metaflow-dashboard .author-filter-row[hidden],
#metaflow-dashboard .author-controls-card [hidden],
#metaflow-dashboard .author-vis-grid[hidden],
#metaflow-dashboard .author-empty-box[hidden]{display:none!important}
#metaflow-dashboard .author-filter-options{
  display:flex;align-items:center;flex-wrap:wrap;gap:3px;min-width:0;
}
#metaflow-dashboard .author-filter-option{
  --identity-color:var(--accent);
  font:inherit;font-size:13px;font-weight:520;color:var(--text);background:transparent;
  border:1px solid transparent;border-radius:7px;display:inline-flex;align-items:center;
  padding:4px 7px;gap:7px;cursor:pointer;min-height:29px;box-shadow:none;white-space:nowrap;
}
#metaflow-dashboard [data-identity="review"]{--identity-color:var(--warn)}
#metaflow-dashboard [data-identity="verified"]{--identity-color:var(--ok)}
#metaflow-dashboard [data-identity="name"]{--identity-color:var(--muted)}
#metaflow-dashboard .author-filter-option strong{
  font-size:12px;font-weight:630;line-height:1.5;padding-inline:5px;border-radius:5px;
  background:color-mix(in srgb,var(--identity-color) 9%,transparent);
  font-variant-numeric:tabular-nums;
}
#metaflow-dashboard .author-filter-option:hover:not(:disabled){background:var(--surface)}
#metaflow-dashboard .author-filter-option[aria-pressed="true"]{
  background:color-mix(in srgb,var(--identity-color) 9%,var(--paper));
  border-color:color-mix(in srgb,var(--identity-color) 35%,var(--rule));
  color:color-mix(in srgb,var(--identity-color) 72%,var(--text));font-weight:630;
}
#metaflow-dashboard .author-filter-option:disabled{opacity:.48;cursor:default}
#metaflow-dashboard .author-filter-note{flex:1 1 235px;color:var(--muted);font-size:12.5px;line-height:1.5}
#metaflow-dashboard .author-controls-card .sample-search{
  flex:1 1 248px;min-width:0;max-width:430px;font-size:13px;
}
#metaflow-dashboard .author-table .author-name-wrap{min-width:160px;max-width:285px;gap:9px}
#metaflow-dashboard .author-filter-byline{display:grid;gap:3px;min-width:0;text-align:start}
#metaflow-dashboard .author-filter-name{font-size:13px;font-weight:610;overflow-wrap:anywhere;color:var(--text)}
#metaflow-dashboard .author-filter-evidence{
  font-size:11.8px;color:color-mix(in srgb,var(--identity-color) 72%,var(--text));
  font-variant-numeric:tabular-nums;display:flex;align-items:center;gap:5px;line-height:1.4;white-space:nowrap;
}
#metaflow-dashboard .author-filter-evidence::before{
  content:"";width:6px;height:6px;background:currentColor;border-radius:50%;flex:none;
}
#metaflow-dashboard .author-filter-secondary{
  white-space:nowrap;text-overflow:ellipsis;overflow:hidden;color:var(--muted);font-size:12px;
}
#metaflow-dashboard .author-filter-sort{
  background:none;border:0;appearance:none;padding:3px 1px;font:inherit;line-height:1.3;
  color:inherit;box-shadow:none;min-width:0;cursor:pointer;white-space:nowrap;
}
#metaflow-dashboard :is(.author-filter-option,.author-filter-sort):focus-visible{
  outline:2px solid var(--accent);outline-offset:1px;
}
@media(max-width:700px){
  #metaflow-dashboard .author-filter-option{padding:4px 5px;gap:4px}
  #metaflow-dashboard .author-controls-card .sample-search{max-width:none;flex-basis:100%}
  #metaflow-dashboard .author-filter-note{flex-basis:100%}
}
`;
