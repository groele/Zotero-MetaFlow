export const dashboardStyle = `
:host{
  color-scheme:light dark;
  --bg:#f3f6fa;
  --paper:#ffffff;
  --surface:#f8fafc;
  --surface-2:#eef2f7;
  --text:#0f172a;
  --muted:#64748b;
  --subtle:#94a3b8;
  --rule:#e2e8f0;
  --accent:#2563eb;
  --accent-hover:#1d4ed8;
  --accent-2:#0d9488;
  --accent-3:#7c3aed;
  --tint:#eff6ff;
  --tint-border:#bfdbfe;
  --warn:#b45309;
  --soft:#fffbeb;
  --soft-border:#fde68a;
  --ok:#059669;
  --ok-soft:#ecfdf5;
  --danger:#dc2626;
  --danger-soft:#fef2f2;
  --star:#d97706;
  --shadow-sm:0 1px 2px rgba(15,23,42,.04),0 1px 3px rgba(15,23,42,.025);
  --shadow-md:0 8px 22px -6px rgba(15,23,42,.1),0 2px 6px -2px rgba(15,23,42,.04);
  margin:0;
  background:var(--bg);
  color:var(--text);
  font:13.5px/1.5 system-ui,"Microsoft YaHei UI",sans-serif;
  font-variant-numeric:tabular-nums;
}
@media(prefers-color-scheme:dark){
  :host{
    --bg:#0b1019;
    --paper:#121824;
    --surface:#192233;
    --surface-2:#222e44;
    --text:#f1f5f9;
    --muted:#94a3b8;
    --subtle:#64748b;
    --rule:#233046;
    --accent:#60a5fa;
    --accent-hover:#3b82f6;
    --accent-2:#2dd4bf;
    --accent-3:#a78bfa;
    --tint:rgba(59,130,246,.16);
    --tint-border:rgba(96,165,250,.34);
    --warn:#fbbf24;
    --soft:rgba(245,158,11,.13);
    --soft-border:rgba(251,191,36,.28);
    --ok:#34d399;
    --ok-soft:rgba(16,185,129,.15);
    --danger:#f87171;
    --danger-soft:rgba(248,113,113,.14);
    --star:#fbbf24;
    --shadow-sm:0 1px 2px rgba(0,0,0,.32);
    --shadow-md:0 10px 26px -6px rgba(0,0,0,.5);
  }
}
*{box-sizing:border-box}
main{max-width:1680px;margin:auto;padding:0 22px 34px;font-variant-numeric:tabular-nums}
header,.filters,.tools,.line,.card-head,.audit-controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header,.line,.card-head{justify-content:space-between}
header{
  position:sticky;top:0;z-index:30;min-height:58px;padding:10px 0;gap:12px;
  border-bottom:1px solid var(--rule);
  background:color-mix(in srgb,var(--bg) 88%,transparent);
  backdrop-filter:blur(10px);
}
.identity{display:flex;flex-direction:row;align-items:center;gap:9px}
.identity h1{font-size:17px;line-height:1.25;margin:0;font-weight:720;letter-spacing:-.01em}
.mark{display:grid;place-items:center;border-radius:8px;background:linear-gradient(135deg,var(--accent),var(--accent-hover));width:27px;height:27px;color:#fff;box-shadow:0 2px 6px color-mix(in srgb,var(--accent) 32%,transparent)}
.identity button{padding:6px;display:flex;background:transparent;border:none;border-radius:7px;color:var(--muted)}
.identity button:hover{background:var(--surface-2);color:var(--text)}
.identity .btn-icon{width:16px;height:16px}
h2{font-size:14px;margin:0;font-weight:680;letter-spacing:-.01em}
h3{font-size:13px;margin:14px 0 6px;font-weight:660;color:var(--text)}
.muted{font-size:12px;color:var(--muted)}
.status-bar{font-size:11.5px;color:var(--muted);margin:0}
select,input,button{
  background:var(--paper);border:1px solid var(--rule);border-radius:8px;
  padding:6px 11px;color:inherit;font:inherit;font-size:12.5px;max-width:100%;
  transition:background .15s ease,border-color .15s ease,box-shadow .15s ease,color .15s ease,transform .15s ease;
}
input:focus,select:focus,button:focus-visible,summary:focus-visible,[role=button]:focus-visible{
  outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--tint);
}
button,select,[role=button]{cursor:pointer}
button:hover,[role=button]:hover{background:var(--tint);border-color:var(--tint-border)}
button:disabled{opacity:.48;cursor:default;pointer-events:none}
.btn-icon{width:14px;height:14px;flex:none}

.view-tabs{display:inline-flex;align-items:center;gap:6px;padding:0;background:none;border:0}
.view-tabs .view-tab{
  position:relative;border:0;border-radius:7px 7px 0 0;background:none;
  font-size:13px;font-weight:560;color:var(--muted);padding:8px 11px;
  border-bottom:2px solid transparent;
}
.view-tabs .view-tab:hover{color:var(--text);background:var(--surface-2)}
.view-tabs .view-tab[aria-pressed=true]{color:var(--accent);font-weight:680;border-bottom-color:var(--accent);background:none}

.tools{gap:6px}
.tools [hidden]{display:none!important}
.tools button,.exports summary{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:580;padding:6px 10px;border-radius:7px;white-space:nowrap}
.tools button{border-color:transparent;background:none;color:var(--muted)}
.tools button:hover{background:var(--surface-2);border-color:transparent;color:var(--text)}
.tools button.is-copied{color:var(--ok);background:var(--ok-soft)}
.exports{position:relative;z-index:20}
.exports summary{
  background:var(--accent);color:#fff;border:1px solid transparent;cursor:pointer;list-style:none;
  box-shadow:0 1px 3px color-mix(in srgb,var(--accent) 30%,transparent);
}
.exports summary:hover{background:var(--accent-hover)}
.exports summary::-webkit-details-marker{display:none}
.export-list{
  display:grid;gap:2px;position:absolute;top:calc(100% + 6px);right:0;min-width:158px;
  padding:5px;background:var(--paper);border-radius:10px;border:1px solid var(--rule);box-shadow:var(--shadow-md);
}
.tools .export-list button{color:var(--text);background:none;border:0;text-align:left;padding:7px 10px;border-radius:6px;justify-content:flex-start}
.tools .export-list button:hover{background:var(--tint);color:var(--accent)}
.tools .export-list button[hidden]{display:none}

.split{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:start;gap:20px;margin-top:16px}
.split.folded{display:block}.folded .journals{display:none}
.right{min-width:0;container-type:inline-size}

.context-bar{display:flex;flex-direction:column;gap:8px;margin-bottom:14px}
.context-top,.context-bottom{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.current-wrap{display:flex;align-items:center;gap:9px;min-width:0;flex:1 1 220px;flex-wrap:wrap}
.current{margin:0;min-width:0;overflow-wrap:anywhere;font-size:22px;line-height:1.3;font-weight:740;letter-spacing:-.02em}
.pill-count{font-size:11.5px;font-weight:600;padding:2px 9px;border-radius:999px;background:var(--surface);border:1px solid var(--rule);color:var(--muted);white-space:nowrap}
.hint-pill{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:580;padding:3px 9px;border-radius:999px;color:var(--warn);background:var(--soft);border:1px solid var(--soft-border)}
.filters{gap:8px}
.filters select{padding:5px 10px;background:var(--paper);border-radius:7px;font-weight:540}
.year-presets{display:inline-flex;align-items:center;gap:3px;flex-wrap:wrap}
.year-preset{padding:4px 9px;border:1px solid transparent;border-radius:6px;background:transparent;font-size:12px;font-weight:550;color:var(--muted)}
.year-preset:hover{color:var(--text);background:var(--surface-2);border-color:transparent}
.year-preset[aria-pressed=true]{background:var(--tint);border-color:var(--tint-border);color:var(--accent);font-weight:660}

.layout{display:grid;gap:14px;grid-template-columns:repeat(2,minmax(0,1fr))}
.wide{grid-column:1/-1}
.right section,.kpi{
  background:var(--paper);border:1px solid var(--rule);border-radius:12px;
  padding:16px 18px;min-width:0;box-shadow:var(--shadow-sm);
}
.card-head{margin-bottom:13px}
.card-head-left{display:flex;align-items:center;gap:8px;min-width:0}

.kpi{display:grid;grid-template-columns:1.35fr 1fr 1.05fr 1fr;gap:0;padding:0;overflow:hidden;order:-6}
.metric{position:relative;padding:15px 18px;display:flex;flex-direction:column;justify-content:center;gap:5px;border-left:1px solid var(--rule)}
.metric:first-child{border-left:0;background:linear-gradient(95deg,color-mix(in srgb,var(--tint) 70%,transparent),transparent 78%)}
.metric:first-child::before{content:"";position:absolute;left:0;top:12px;bottom:12px;width:3px;border-radius:0 3px 3px 0;background:var(--accent)}
.metric-val{white-space:nowrap;display:flex;align-items:baseline;gap:5px}
.metric-val b{font-size:24px;line-height:1.15;font-weight:720;letter-spacing:-.025em}
.metric:first-child .metric-val b{color:var(--accent)}
.metric-val .denominator{font-size:15px;color:var(--muted);font-weight:520}
.metric-sub{font-size:11.5px;color:var(--muted);line-height:1.35}
.kpi-bar{height:5px;border-radius:999px;background:var(--surface-2);overflow:hidden;margin-top:2px;max-width:160px}
.kpi-bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,var(--accent),var(--accent-2));transition:width .3s ease}

.forecast-bar{
  order:-5;
  display:grid;grid-template-columns:auto repeat(3,minmax(0,1fr));align-items:center;gap:12px;
  background:linear-gradient(95deg,var(--tint) 0%,var(--paper) 46%);
  border:1px solid var(--tint-border);border-radius:12px;padding:11px 16px;box-shadow:var(--shadow-sm);
}
.forecast-title{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:700;color:var(--accent);white-space:nowrap;flex-wrap:wrap}
.forecast-date{padding:2px 7px;font-size:11.5px;font-weight:600;border-radius:6px;background:var(--paper);border:1px solid var(--tint-border);color:var(--text);cursor:pointer}
.fc-item{position:relative;display:flex;flex-direction:column;gap:2px;padding-left:16px;border-left:1px solid var(--tint-border)}
.fc-item::before{content:"";position:absolute;left:-4px;top:50%;transform:translateY(-50%);width:7px;height:7px;border-radius:50%;background:var(--accent);border:1.5px solid var(--paper)}
.fc-item:nth-child(3)::before{background:var(--accent-3)}
.fc-item:nth-child(4)::before{background:var(--accent-2)}
.fc-item span{font-size:11px;color:var(--muted)}
.fc-item strong{font-size:13.5px;font-weight:700;color:var(--text)}

.distribution{order:-4}.stages{order:-3}.submission-block{order:-2}.annual{order:-1}.method{order:3}
.method{color:var(--muted);padding:4px 2px;font-size:12px}
.method summary{cursor:pointer;font-weight:580;padding:4px 6px;border-radius:6px;display:inline-block}
.method summary:hover{color:var(--text);background:var(--surface-2)}
.method p{margin:6px 6px 2px;line-height:1.6}

.stage-seg-wrap{margin-bottom:11px;padding:9px 11px;background:var(--surface);border:1px solid var(--rule);border-radius:9px}
.stage-seg-bar{display:flex;height:8px;border-radius:999px;overflow:hidden;gap:2px;background:var(--surface-2)}
.stage-seg{height:100%;border-radius:3px;transition:width .25s ease}
.seg-a{background:var(--accent)}.seg-b{background:var(--accent-3)}.seg-c{background:var(--accent-2)}
.stage-seg-legend{display:flex;flex-wrap:wrap;gap:10px;margin-top:7px;font-size:11px;color:var(--muted)}
.seg-legend-item{display:inline-flex;align-items:center;gap:5px}
.seg-dot{width:7px;height:7px;border-radius:50%;display:inline-block}

.line{font-size:12.5px;padding:5px 4px;flex-wrap:nowrap;min-height:29px;border-radius:7px;gap:10px}
.line:hover{background:var(--surface)}
.line span{color:var(--muted);overflow-wrap:anywhere}
.line strong{font-weight:650;white-space:nowrap;display:inline-flex;align-items:baseline;gap:5px;justify-content:flex-end}
.n-meta{font-size:11px;font-weight:500;color:var(--subtle)}
.line.is-lead{padding-bottom:7px;margin-bottom:3px;border-bottom:1px dashed var(--rule);border-radius:7px 7px 0 0}
.line.is-lead span{color:var(--text);font-weight:660}
.track{flex:1;min-width:20px;height:6px;background:var(--surface-2);border-radius:999px;overflow:hidden}
.bar{background:linear-gradient(90deg,var(--accent),color-mix(in srgb,var(--accent) 68%,var(--paper)));height:100%;border-radius:999px;transition:width .25s ease}
.bar.bar-post{background:linear-gradient(90deg,var(--accent-2),color-mix(in srgb,var(--accent-2) 68%,var(--paper)))}
.stages .line{display:grid;grid-template-columns:minmax(108px,142px) 1fr minmax(92px,auto);gap:10px}
.stages .line .n-meta{min-width:34px;text-align:right}

.hist-chart{position:relative;padding-top:8px}
.hist-grid{position:absolute;inset:22px 0 24px;display:flex;flex-direction:column;justify-content:space-between;pointer-events:none}
.hist-grid-line{border-top:1px dashed var(--rule);opacity:.75}
.hist-cols{position:relative;z-index:1;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;align-items:end;height:152px}
.hist-col{display:flex;flex-direction:column;align-items:center;height:100%;gap:5px;padding:2px 0;border-radius:6px;border:1px solid transparent}
.hist-col[role]{cursor:pointer}
.hist-col[role]:hover{background:color-mix(in srgb,var(--tint) 55%,transparent);border-color:transparent}
.hist-val{font-size:11px;font-weight:640;color:var(--muted);transition:color .15s ease}
.hist-col.is-peak .hist-val,.hist-col.is-peak .hist-label{color:var(--accent);font-weight:740}
.hist-col[role]:hover .hist-val{color:var(--accent)}
.hist-bar-wrap{flex:1;width:100%;display:flex;align-items:flex-end;justify-content:center}
.hist-bar{width:min(30px,72%);border-radius:5px 5px 2px 2px;background:color-mix(in srgb,var(--accent) 36%,var(--surface-2));transition:height .25s ease,transform .15s ease,background .15s ease}
.hist-col.is-peak .hist-bar{background:linear-gradient(180deg,var(--accent),var(--accent-hover))}
.hist-col[role]:hover .hist-bar{transform:translateY(-2px);background:var(--accent)}
.hist-bar.is-zero{background:var(--rule);opacity:.65}
.hist-label{font-size:10.5px;color:var(--muted);white-space:nowrap}

.boxplot{margin-top:10px;padding:8px 10px 6px;background:var(--surface);border:1px solid var(--rule);border-radius:9px}
.bp-track{position:relative;height:20px;display:flex;align-items:center}
.bp-whisker{position:absolute;left:0;right:0;height:2px;background:var(--subtle);opacity:.6;border-radius:2px}
.bp-whisker::before,.bp-whisker::after{content:"";position:absolute;top:-3px;width:2px;height:8px;background:var(--subtle);border-radius:1px}
.bp-whisker::before{left:0}.bp-whisker::after{right:0}
.bp-iqr{position:absolute;height:12px;background:var(--tint);border:1.5px solid var(--accent);border-radius:4px}
.bp-median{position:absolute;width:3px;height:18px;background:var(--accent);border-radius:2px;transform:translateX(-50%);box-shadow:0 0 0 1.5px var(--paper)}
.bp-ticks{display:flex;justify-content:space-between;gap:6px;margin-top:4px;font-size:11px;color:var(--muted);flex-wrap:wrap}
.bp-iqr-text{color:var(--accent);font-weight:640}
`;
