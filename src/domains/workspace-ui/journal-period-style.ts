export const periodStyle = `
#metaflow-dashboard .src-dot.src-unknown{background:currentColor;opacity:.55}
#metaflow-dashboard .journal-period-brief{
  --period-ink:var(--accent);
  grid-column:1/-1;display:flex;align-items:center;flex-wrap:wrap;gap:10px 18px;
  padding:13px 18px;border-top:1px solid var(--rule);
  background:color-mix(in srgb,var(--period-ink) 4%,var(--paper));
  font-variant-numeric:tabular-nums;
}
#metaflow-dashboard .journal-period-brief[data-evidence="limited"]{--period-ink:var(--warn)}
.journal-period-reading{flex:1 1 260px;min-width:0;padding-inline-start:12px;border-inline-start:3px solid var(--period-ink)}
.journal-period-reading strong{font-size:14px;line-height:1.45;font-weight:650;color:var(--text)}
.journal-period-reading .muted,.journal-period-caption{font-size:12px;line-height:1.55;color:var(--muted);overflow-wrap:anywhere}
.journal-period-reading .muted{margin-top:3px}
.journal-period-links{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0}
button.journal-period-link{display:inline-flex;align-items:baseline;flex-wrap:wrap;gap:3px 8px;padding:6px 9px;
  font-size:12px;line-height:1.4;font-weight:500;border:1px solid var(--rule-strong);border-radius:7px;
  background:var(--paper);color:var(--muted);max-width:100%;white-space:normal;text-align:start}
.journal-period-link b{color:var(--text);font-size:12.5px;line-height:1.25;font-weight:650}
button.journal-period-link:hover,.src-pills button.src-pill:hover{border-color:var(--tint-border);color:var(--accent);background:var(--tint)}
.journal-period-missing{margin-top:12px;padding-top:11px;border-top:1px solid var(--rule)}
.journal-period-missing button{background:var(--surface)}
.journal-period-caption{margin:0 0 10px}
.rev-list + .journal-period-caption{margin:10px 0 5px;padding-top:10px;border-top:1px solid var(--rule)}
.journal-period-empty{font-size:13px;line-height:1.65;color:var(--muted);padding:16px;margin:12px 0;
  border-radius:9px;background:var(--surface);border:1px dashed var(--rule-strong)}
.stages button.journal-period-stage{
  --period-track:var(--accent-2);
  display:grid;width:100%;align-items:center;gap:10px;min-width:0;min-height:34px;
  grid-template-columns:minmax(0,1.22fr) minmax(32px,1fr) auto;
  text-align:start;border:0;box-shadow:none;background:transparent;
  font-weight:450;line-height:1.4;white-space:normal;font-variant-numeric:tabular-nums}
.stages .journal-period-stage .journal-period-stage-label{color:var(--text)}
.stages .journal-period-stage:is([data-stage=first],[data-stage=last],[data-stage=cycle]){--period-track:var(--accent)}
.stages .journal-period-stage.is-lead{background:var(--tint);border:0;margin-bottom:4px;padding-block:8px}
.stages .journal-period-stage.is-lead strong{color:var(--accent)}
.stages .journal-period-stage:hover{background:var(--surface-2);border-color:transparent}
.stages .journal-period-stage .n-meta{min-width:46px;text-align:end;font-size:11.5px;color:var(--muted);font-weight:500}
.journal-period-track{background:var(--surface-2);position:relative;border-radius:3px;height:4px;margin-inline:5px}
.journal-period-iqr,.journal-period-dot{position:absolute;top:50%;border-radius:4px;background:var(--period-track)}
.journal-period-iqr{height:9px;transform:translateY(-50%);opacity:.38}
.journal-period-dot{width:9px;height:9px;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 0 0 2px var(--paper)}
.journal-period-stage[data-empty] .journal-period-track,.cmp-track[data-empty]{
  background:none;box-shadow:none;height:0;border-top:1px dashed var(--rule-strong);border-radius:0}
.journal-period-compare .cmp-num small{display:block;color:var(--muted);font-size:11.5px;font-weight:450;margin-top:3px}
.journal-period-compare .cmp-num small.journal-period-thin{color:var(--warn)}
.journal-period-compare .cmp-head,.journal-period-compare .cmp-row{
  grid-template-columns:minmax(100px,1.4fr) minmax(60px,1fr) repeat(3,minmax(76px,auto))}
.journal-period-compare .cmp-row{font-variant-numeric:tabular-nums}
.journal-period-compare .cmp-num{overflow-wrap:anywhere;white-space:normal}
.journal-period-compare .cmp-track{margin-inline:4px}
.journal-period-compare .cmp-num small{overflow-wrap:anywhere}
#metaflow-dashboard .forecast-bar{grid-template-columns:auto repeat(auto-fit,minmax(154px,1fr))}
.forecast-bar .fc-item{min-width:0}
.forecast-bar .fc-item strong{white-space:normal}
@container (max-width:740px){
  .journal-period-compare .cmp-head,.journal-period-compare .cmp-row{
    grid-template-columns:minmax(68px,1.2fr) repeat(3,minmax(56px,1fr));gap:6px;padding-inline:5px}
  .journal-period-compare .cmp-head>:nth-child(2),.journal-period-compare .cmp-row .cmp-track{display:none}
  .journal-period-compare .cmp-head .cmp-sort{white-space:normal;overflow-wrap:anywhere}
  #metaflow-dashboard .forecast-bar{grid-template-columns:repeat(auto-fit,minmax(145px,1fr));padding:12px}
  .forecast-bar .forecast-title{grid-column:1/-1}
}
@container (max-width:490px){
  #metaflow-dashboard .journal-period-brief{padding:12px}
  .stages button.journal-period-stage{grid-template-columns:minmax(0,1fr) auto;gap:6px 9px}
  .journal-period-stage .journal-period-track{grid-row:2;grid-column:1/-1;margin-block:3px}
  .journal-period-compare .cmp-head,.journal-period-compare .cmp-row{
    grid-template-columns:repeat(3,minmax(0,1fr));gap:5px 10px;padding:9px}
  .journal-period-compare .cmp-row .cmp-name,.journal-period-compare .cmp-head>:first-child{grid-column:1/-1}
  .journal-period-compare .cmp-row .cmp-num,.journal-period-compare .cmp-head .cmp-sort{text-align:start}
  .journal-period-compare .cmp-name{flex-direction:row;justify-content:space-between;flex-wrap:wrap;gap:5px}
}
`;
