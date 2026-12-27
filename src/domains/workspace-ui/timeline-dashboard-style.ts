export const dashboardStyle = `
:host{
  container:mf-frame / inline-size;
  color-scheme:light dark;
  --bg:#f5f7fa;
  --paper:#ffffff;
  --surface:#f8fafc;
  --surface-2:#edf2fa;
  --text:#111827;
  --muted:#556275;
  --subtle:#626e80;
  --rule:rgba(15,23,42,.075);
  --rule-strong:rgba(15,23,42,.13);
  --accent:#1d5aba;
  --accent-hover:#1f5bd6;
  --accent-2:#087f73;
  --accent-3:#8b5cf6;
  --accent-sky:#38bdf8;
  --tint:rgba(47,111,237,.085);
  --tint-strong:rgba(47,111,237,.16);
  --tint-border:rgba(47,111,237,.28);
  --warn:#9e540d;
  --soft:rgba(245,158,11,.1);
  --soft-border:rgba(245,158,11,.28);
  --ok:#067862;
  --ok-soft:rgba(16,185,129,.11);
  --danger:#ef4444;
  --danger-soft:rgba(239,68,68,.1);
  --star:#f59e0b;
  --shadow-xs:0 1px 2px rgba(15,23,42,.04);
  --shadow-sm:0 1px 2px rgba(15,23,42,.035),0 6px 20px -6px rgba(30,64,175,.075);
  --shadow-md:0 14px 30px -8px rgba(15,23,42,.13),0 3px 8px -2px rgba(15,23,42,.04);
  margin:0;
  background:var(--bg);
  color:var(--text);
  font:14px/1.52 "Segoe UI Variable Text","Segoe UI","Microsoft YaHei UI",system-ui,sans-serif;
  font-variant-numeric:tabular-nums;
  -webkit-font-smoothing:antialiased;
  scrollbar-color:rgba(100,116,139,.28) transparent;
}
@media(prefers-color-scheme:dark){
  :host{
    --bg:#121821;
    --paper:#1b222d;
    --surface:#202935;
    --surface-2:#293646;
    --text:#f1f5f9;
    --muted:#b4c3d6;
    --subtle:#a1b1c7;
    --rule:rgba(241,245,249,.085);
    --rule-strong:rgba(241,245,249,.16);
    --accent:#60a5fa;
    --accent-hover:#93c5fd;
    --accent-2:#2dd4bf;
    --accent-3:#a78bfa;
    --accent-sky:#38bdf8;
    --tint:rgba(96,165,250,.14);
    --tint-strong:rgba(96,165,250,.22);
    --tint-border:rgba(96,165,250,.34);
    --warn:#fbbf24;
    --soft:rgba(251,191,36,.13);
    --soft-border:rgba(251,191,36,.28);
    --ok:#34d399;
    --ok-soft:rgba(52,211,153,.14);
    --danger:#f87171;
    --danger-soft:rgba(248,113,113,.14);
    --star:#fbbf24;
    --shadow-xs:0 1px 2px rgba(0,0,0,.28);
    --shadow-sm:0 1px 2px rgba(0,0,0,.32),0 8px 22px -6px rgba(0,0,0,.38);
    --shadow-md:0 16px 34px -8px rgba(0,0,0,.55);
    background:var(--bg);
  }
}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
*{box-sizing:border-box}
main{max-width:1660px;margin:auto;padding:0 24px 40px;font-variant-numeric:tabular-nums}
header,.filters,.tools,.line,.card-head,.audit-controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header,.line,.card-head{justify-content:space-between}
header{
  position:sticky;top:0;z-index:30;min-height:56px;padding:0;gap:12px;
  border-bottom:1px solid var(--rule);
  background:var(--bg);
}
.identity{display:flex;flex-direction:row;align-items:center;gap:10px}
.identity h1{font-size:15.5px;line-height:1.25;margin:0;font-weight:680;letter-spacing:-.015em}
.mark{
  display:grid;place-items:center;border-radius:9px;width:30px;height:30px;
  background:var(--paper);border:1px solid var(--rule-strong);
  box-shadow:var(--shadow-xs);
}
.mark-svg{width:19px;height:19px;display:block}
.identity button{padding:6px;display:flex;background:transparent;border:none;border-radius:8px;color:var(--muted)}
.identity button:hover{background:var(--surface-2);color:var(--text)}
.identity .btn-icon{width:16px;height:16px}
h2{font-size:14px;margin:0;font-weight:660;letter-spacing:-.012em}
h3{font-size:13px;margin:14px 0 6px;font-weight:640;color:var(--text)}
.muted{font-size:12px;color:var(--muted)}
.status-bar{font-size:12px;color:var(--subtle);margin:0;letter-spacing:.01em}
select,input,button{
  background:var(--paper);border:1px solid var(--rule-strong);border-radius:8px;
  padding:6px 11px;color:inherit;font:inherit;font-size:12.5px;max-width:100%;
  transition:background .16s ease,border-color .16s ease,box-shadow .16s ease,color .16s ease,transform .14s ease;
}
input:focus,select:focus,button:focus-visible,summary:focus-visible,[role=button]:focus-visible{
  outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--tint);
}
button,select,[role=button]{cursor:pointer}
button:hover,[role=button]:hover{background:var(--tint);border-color:var(--tint-border)}
button:disabled{opacity:.42;cursor:default;pointer-events:none}
.btn-icon{width:14px;height:14px;flex:none}

.view-tabs{
  display:flex;align-items:stretch;gap:4px;max-width:100%;min-width:0;
  align-self:stretch;flex-wrap:wrap;
}
.view-tabs .view-tab{
  position:relative;border:0;border-radius:0;background:transparent;
  font-size:14px;font-weight:530;color:var(--muted);padding:9px 13px;
}
.view-tabs .view-tab-sep{width:1px;height:18px;margin:auto 5px;background:var(--rule-strong);flex:none}
.view-tabs .view-tab:hover{color:var(--text);background:var(--surface-2)}
.view-tabs .view-tab[aria-pressed=true]{color:var(--accent);font-weight:650}
.view-tabs .view-tab[aria-pressed=true]::after{
  content:"";position:absolute;inset:auto 10px 0;height:3px;background:currentColor;border-radius:2px 2px 0 0;
}

.tools{gap:5px}
.tools [hidden]{display:none!important}
.tools button,.exports summary{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:560;padding:6px 11px;border-radius:8px;white-space:nowrap}
.tools button{border-color:transparent;background:none;color:var(--muted)}
.tools button:hover{background:var(--surface-2);border-color:transparent;color:var(--text)}
.tools button.is-copied{color:var(--ok);background:var(--ok-soft)}
.exports{position:relative;z-index:20}
.exports summary{
  background:#205cba;color:white;border:1px solid transparent;cursor:pointer;list-style:none;
}
.exports summary:hover{background:#184990}
.exports summary::-webkit-details-marker{display:none}
.export-list{
  display:grid;gap:2px;position:absolute;top:calc(100% + 6px);right:0;min-width:166px;
  padding:5px;background:var(--paper);border-radius:12px;border:1px solid var(--rule-strong);box-shadow:var(--shadow-md);
}
.tools .export-list button{color:var(--text);background:none;border:0;text-align:left;padding:7px 10px;border-radius:7px;justify-content:flex-start}
.tools .export-list button:hover{background:var(--tint);color:var(--accent)}
.tools .export-list button[hidden]{display:none}

.split{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:start;gap:18px;margin-top:16px}
.split.folded{display:block}.folded .journals{display:none}
.right{min-width:0;container-type:inline-size}

.context-bar{display:flex;flex-direction:column;gap:8px;margin-bottom:14px}
.context-top,.context-bottom{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.current-wrap{display:flex;align-items:center;gap:10px;min-width:0;flex:1 1 220px;flex-wrap:wrap}
.current{margin:0;min-width:0;overflow-wrap:anywhere;font-size:21px;line-height:1.25;font-weight:670;letter-spacing:-.012em}
.pill-count{font-size:12px;font-weight:580;padding:2px 10px;border-radius:999px;background:var(--paper);border:1px solid var(--rule-strong);color:var(--muted);white-space:nowrap}
.hint-pill{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:560;padding:3px 10px;border-radius:999px;color:var(--warn);background:var(--soft);border:1px solid var(--soft-border)}
.filters{gap:8px}
.filters select{padding:5px 11px;background:var(--paper);border-radius:8px;font-weight:540;box-shadow:var(--shadow-xs)}
.filters select:hover{border-color:var(--tint-border)}
.year-presets{display:inline-flex;align-items:center;gap:2px;flex-wrap:wrap}
.year-preset{padding:4px 10px;border:1px solid transparent;border-radius:7px;background:transparent;font-size:12px;font-weight:540;color:var(--muted)}
.year-preset:hover{color:var(--text);background:var(--surface-2);border-color:transparent}
.year-preset[aria-pressed=true]{background:var(--paper);border-color:var(--tint-border);color:var(--accent);font-weight:640;box-shadow:var(--shadow-xs)}

.layout{display:grid;gap:16px;grid-template-columns:repeat(2,minmax(0,1fr))}
.wide{grid-column:1/-1}
.right section,.kpi{
  background:var(--paper);border:1px solid var(--rule);border-radius:11px;
  padding:18px 20px;min-width:0;box-shadow:var(--shadow-xs);
  transition:border-color .18s ease,box-shadow .18s ease;
}
.right section:hover{border-color:color-mix(in srgb,var(--accent) 18%,var(--rule))}
.card-head{margin-bottom:14px;padding-bottom:10px;border-bottom:1px solid var(--rule)}
.card-head-left{display:flex;align-items:center;gap:8px;min-width:0}

.kpi{display:grid;grid-template-columns:1.35fr 1fr 1.05fr 1fr;gap:0;padding:0;overflow:hidden;order:-6}
.metric{position:relative;min-width:0;padding:17px 18px;display:flex;flex-direction:column;justify-content:flex-start;gap:7px;border-left:1px solid var(--rule);transition:background .18s ease}
.metric:hover{background:var(--surface)}
.metric:first-child{border-left:0;background:color-mix(in srgb,var(--accent) 4%,var(--paper))}
.metric .muted{font-size:12px;font-weight:580;letter-spacing:.02em;color:var(--muted)}
.metric-val{white-space:nowrap;display:flex;align-items:baseline;gap:5px}
.metric-val b{font-size:26px;line-height:1.12;font-weight:670;letter-spacing:-.03em}
.metric:first-child .metric-val b{color:var(--accent);font-size:28px}
.metric-val .denominator{font-size:15px;color:var(--subtle);font-weight:500}
.metric-sub{font-size:12px;color:var(--muted);line-height:1.35}
.kpi-bar{height:6px;border-radius:999px;background:var(--surface-2);overflow:hidden;margin-top:3px;max-width:168px;box-shadow:inset 0 1px 2px rgba(15,23,42,.06)}
.kpi-bar-fill{height:100%;border-radius:999px;background:var(--accent-2);transition:width .35s cubic-bezier(.22,1,.36,1)}

.forecast-bar{
  order:-5;position:relative;overflow:hidden;
  display:grid;grid-template-columns:auto repeat(3,minmax(0,1fr));align-items:center;gap:14px;
  background:var(--paper);border:1px solid var(--rule);border-radius:11px;padding:13px 18px;box-shadow:var(--shadow-xs);
}
.forecast-title{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:660;color:var(--text);flex-wrap:wrap}
.forecast-title .btn-icon{color:var(--accent)}
.forecast-date{padding:3.5px 9px;font-size:12px;font-weight:580;border-radius:7px;background:var(--surface);border:1px solid var(--rule-strong);color:var(--text);cursor:pointer}
.forecast-date:hover{border-color:var(--tint-border);background:var(--paper)}
.fc-item{position:relative;display:flex;flex-direction:column;gap:2px;padding-left:18px;border-left:1px solid var(--rule)}
.fc-item::before{
  content:"";position:absolute;left:-4.5px;top:50%;transform:translateY(-50%);width:8px;height:8px;
  border-radius:50%;background:var(--accent);border:2px solid var(--paper);
  box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 18%,transparent);
}
.fc-item:nth-child(3)::before{background:var(--accent-3);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent-3) 18%,transparent)}
.fc-item:nth-child(4)::before{background:var(--accent-2);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent-2) 18%,transparent)}
.fc-item span{font-size:12px;color:var(--muted)}
.fc-item strong{font-size:13.5px;font-weight:680;color:var(--text);letter-spacing:-.01em}

.distribution{order:-4}.stages{order:-3}.submission-block{order:-2}.annual{order:-1}.method{order:3}
.method{color:var(--muted);padding:4px 2px;font-size:12px}
.method summary{cursor:pointer;font-weight:560;padding:4px 8px;border-radius:7px;display:inline-block}
.method summary:hover{color:var(--text);background:var(--surface-2)}
.method p{margin:6px 8px 2px;line-height:1.65}

.stage-seg-wrap{margin-bottom:13px;padding:11px 13px;background:var(--surface);border:1px solid var(--rule);border-radius:11px}
.stage-seg-bar{display:flex;height:8px;border-radius:999px;overflow:hidden;gap:2.5px;background:var(--surface-2)}
.stage-seg{height:100%;border-radius:4px;transition:width .3s ease}
.seg-a{background:linear-gradient(90deg,var(--accent),var(--accent-sky))}
.seg-b{background:linear-gradient(90deg,var(--accent-3),color-mix(in srgb,var(--accent-3) 68%,#c4b5fd))}
.seg-c{background:linear-gradient(90deg,var(--accent-2),var(--ok))}
.stage-seg-legend{display:flex;flex-wrap:wrap;gap:12px;margin-top:8px;font-size:12px;color:var(--muted)}
.seg-legend-item{display:inline-flex;align-items:center;gap:5px}
.seg-dot{width:7px;height:7px;border-radius:50%;display:inline-block}

.line{font-size:12.5px;padding:6px 7px;flex-wrap:nowrap;min-height:31px;border-radius:8px;gap:10px;transition:background .15s ease}
.line:hover{background:var(--surface)}
.line:hover .bar{filter:brightness(1.06)}
.line span{color:var(--muted);overflow-wrap:anywhere}
.line strong{font-weight:640;white-space:nowrap;display:inline-flex;align-items:baseline;gap:5px;justify-content:flex-end}
.n-meta{font-size:11px;font-weight:500;color:var(--subtle)}
.line.is-lead{padding-bottom:9px;margin-bottom:4px;border-bottom:1px dashed var(--rule-strong);border-radius:8px 8px 0 0}
.line.is-lead span{color:var(--text);font-weight:650}
.track{flex:1;min-width:20px;height:7px;background:var(--surface-2);border-radius:999px;overflow:hidden}
.bar{background:linear-gradient(90deg,var(--accent),var(--accent-sky));height:100%;border-radius:999px;transition:width .3s ease,filter .15s ease}
.bar.bar-post{background:linear-gradient(90deg,var(--accent-2),var(--ok))}
.stages .line{display:grid;grid-template-columns:minmax(108px,142px) 1fr minmax(92px,auto);gap:10px}
.stages .line .n-meta{min-width:34px;text-align:right}

.hist-chart{position:relative;padding-top:8px}
.hist-grid{position:absolute;inset:22px 0 24px;display:flex;flex-direction:column;justify-content:space-between;pointer-events:none}
.hist-grid-line{border-top:1px dashed var(--rule);opacity:.9}
.hist-cols{position:relative;z-index:1;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:7px;align-items:end;height:158px}
.hist-col{display:flex;flex-direction:column;align-items:center;height:100%;gap:5px;padding:3px 0;border-radius:9px;border:1px solid transparent;transition:background .16s ease}
.hist-col[role]{cursor:pointer}
.hist-col[role]:hover{background:var(--tint);border-color:transparent}
.hist-val{font-size:11px;font-weight:620;color:var(--muted);transition:color .15s ease}
.hist-col.is-peak .hist-val,.hist-col.is-peak .hist-label{color:var(--accent);font-weight:700}
.hist-col[role]:hover .hist-val{color:var(--accent)}
.hist-bar-wrap{flex:1;width:100%;display:flex;align-items:flex-end;justify-content:center}
.hist-bar{
  width:min(30px,72%);border-radius:7px 7px 3px 3px;
  background:linear-gradient(180deg,color-mix(in srgb,var(--accent) 44%,var(--paper)),color-mix(in srgb,var(--accent-sky) 28%,var(--surface-2)));
  transition:height .28s ease,transform .16s ease,background .16s ease,box-shadow .16s ease;
}
.hist-col.is-peak .hist-bar{background:linear-gradient(180deg,var(--accent-sky),var(--accent));box-shadow:0 5px 14px color-mix(in srgb,var(--accent) 30%,transparent)}
.hist-col[role]:hover .hist-bar{transform:translateY(-3px);background:linear-gradient(180deg,var(--accent-sky),var(--accent));box-shadow:0 5px 12px color-mix(in srgb,var(--accent) 24%,transparent)}
.hist-bar.is-zero{background:var(--rule-strong);opacity:.45;border-radius:2px}
.hist-label{font-size:10.5px;color:var(--muted);white-space:nowrap}

.boxplot{margin-top:12px;padding:10px 13px 8px;background:var(--surface);border:1px solid var(--rule);border-radius:11px}
.bp-track{position:relative;height:22px;display:flex;align-items:center}
.bp-whisker{position:absolute;left:0;right:0;height:1.5px;background:var(--subtle);opacity:.65;border-radius:2px}
.bp-whisker::before,.bp-whisker::after{content:"";position:absolute;top:-3.5px;width:1.5px;height:8.5px;background:var(--subtle);border-radius:1px}
.bp-whisker::before{left:0}.bp-whisker::after{right:0}
.bp-iqr{position:absolute;height:12px;background:linear-gradient(90deg,var(--tint-strong),color-mix(in srgb,var(--accent-sky) 24%,transparent));border:1.5px solid var(--accent);border-radius:5px}
.bp-median{position:absolute;width:3.5px;height:18px;background:var(--accent);border-radius:999px;transform:translateX(-50%);box-shadow:0 0 0 2px var(--paper),0 1px 4px color-mix(in srgb,var(--accent) 35%,transparent)}
.bp-ticks{display:flex;justify-content:space-between;gap:6px;margin-top:5px;font-size:12px;color:var(--muted);flex-wrap:wrap}
.bp-iqr-text{color:var(--accent);font-weight:650}
`;
