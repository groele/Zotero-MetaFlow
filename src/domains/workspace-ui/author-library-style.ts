export const libraryWorksStyle = `
.author-library-works{display:grid;min-width:0;gap:8px;font-size:13px;container-type:inline-size}
.author-library-works [hidden]{display:none!important}
.author-library-tools{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.author-library-tools button{white-space:normal;line-height:1.4}
.author-library-tools .sample-search{flex:1 1 200px;min-width:0;max-width:none;width:auto}
.author-library-year{min-width:88px;max-width:100%;font:inherit;color:var(--text);background:var(--paper);border:1px solid var(--rule-strong);border-radius:6px;padding:3px 6px}
.author-library-tools [aria-pressed="true"]{color:var(--accent);background:var(--tint);border-color:var(--tint-border);font-weight:630}
.author-library-count{margin-inline-end:auto;font-variant-numeric:tabular-nums}
.author-library-note{font-size:12.5px;line-height:1.5}
.author-library-list{min-width:0;display:grid;gap:0;max-height:clamp(200px,44vh,480px);overflow:auto;scrollbar-gutter:stable}
.author-library-row{display:grid;grid-template-columns:4ch minmax(0,1fr) auto;min-width:0;align-items:baseline;gap:4px 12px;padding:10px 2px;border-top:1px solid var(--rule)}
.author-library-date{font-size:12px;font-weight:630;font-variant-numeric:tabular-nums;color:var(--muted)}
.author-library-detail{min-width:0;display:grid;gap:4px}
.author-library-works .author-library-title{
  text-align:start;display:block;white-space:normal;overflow-wrap:anywhere;line-height:1.45;
  background:none;border:0;border-radius:3px;padding:0;margin:0;min-width:0;min-height:0;
  font-size:13px;font-weight:570;color:var(--text);box-shadow:none;cursor:pointer;
}
.author-library-works .author-library-title:hover:not(:disabled){color:var(--accent);text-decoration:underline;background:transparent}
.author-library-meta{font-size:12px;line-height:1.45;overflow-wrap:anywhere}
.author-library-tag{font-size:12px;color:var(--muted)}
.author-library-row[data-kind="candidate"] .author-library-tag,.author-library-works .author-library-candidates{color:var(--warn)}
.author-library-row[data-kind="linked"] .author-library-tag{color:var(--ok)}
.author-library-more{justify-self:center}
.author-library-works :is(button,select,input):focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@container(max-width:460px){
  .author-library-list{max-height:255px}
  .author-library-tools .sample-search{flex:1 1 65%}
  .author-library-row{grid-template-columns:4ch minmax(0,1fr)}
  .author-library-tag{grid-column:2}
}
`;
