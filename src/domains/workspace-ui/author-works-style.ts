export const authorWorksStyle = `
.mf-author-works{--aw-accent:var(--accent,var(--accent-blue,LinkText));--aw-rule:var(--rule,color-mix(in srgb,currentColor 14%,transparent));--aw-muted:var(--muted,var(--fill-secondary,GrayText));--aw-bg:var(--paper,var(--material-background,Canvas));display:block;min-width:0;line-height:1.5;font-size:13px;margin-block:7px 10px;overflow-wrap:anywhere;container:author-works / inline-size}
.mf-author-works [hidden]{display:none!important}
.mf-author-works :is(button,input,select){box-sizing:border-box;max-width:100%;min-width:0;min-height:28px;border-radius:6px;border:1px solid var(--aw-rule);color:inherit;background:var(--aw-bg);font:inherit;line-height:1.4;padding:5px 9px}
.mf-author-works button{cursor:pointer;white-space:normal;text-align:start}
.mf-author-works button:hover:not(:disabled){border-color:var(--aw-accent);color:var(--aw-accent)}
.mf-author-works button:disabled{opacity:.55;cursor:default}
.mf-author-works :is(button,input,select):focus-visible{outline:2px solid var(--aw-accent);outline-offset:1px}
.mf-author-works .mf-work-toggle{font-weight:600;display:inline-flex;align-items:center;gap:9px;color:var(--aw-accent);border:0;padding-inline:4px;background:transparent}
.mf-work-toggle::before{content:"";width:6px;height:6px;flex:none;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(-45deg)}
.mf-work-toggle[aria-expanded=true]::before{transform:rotate(45deg)}
.mf-work-panel{border:1px solid var(--aw-rule);border-radius:9px;padding:12px;background:var(--aw-bg);margin-block:5px}
.mf-work-controls{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin-block:6px}
.mf-work-panel>.mf-work-controls:first-child{border-block-end:1px solid var(--aw-rule);margin-block:0 8px;padding-block-end:8px}
.mf-author-works .mf-work-action[aria-pressed=true]{background:color-mix(in srgb,var(--aw-accent) 8%,transparent);color:var(--aw-accent);border-color:color-mix(in srgb,var(--aw-accent) 33%,transparent);font-weight:600}
.mf-work-search{flex:1 1 210px}
.mf-work-hint{font-size:12px;color:var(--aw-muted);line-height:1.55}
.mf-work-count{margin-top:8px;font-weight:620;font-variant-numeric:tabular-nums}
.mf-work-warning{font-size:12px;color:var(--warn,var(--accent-orange,CanvasText));font-weight:600}
.mf-work-list{max-height:clamp(200px,44vh,480px);overflow:auto;margin-top:8px;scrollbar-gutter:stable}
.mf-work-row{padding-block:8px;border-block-start:1px solid var(--aw-rule)}
.mf-author-works .mf-work-title{min-height:0;padding:0;border:0;color:var(--aw-accent);font-weight:560;background:none}
.mf-author-works .mf-work-title:hover{text-decoration:underline}
.mf-work-row .mf-work-hint{margin-top:3px}
@container author-works (max-width:420px){
  .mf-work-panel{padding:8px}
  .mf-work-controls{gap:5px}
  .mf-author-works :is(button,input,select){font-size:12px;padding-inline:6px}
  .mf-author-works .mf-work-title{padding:0}
  .mf-work-list{max-height:255px}
}
`;
