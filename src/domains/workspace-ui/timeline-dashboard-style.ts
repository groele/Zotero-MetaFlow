export const dashboardStyle = `
:host{
  color-scheme:light dark;
  --bg:#f1f5f9;
  --paper:#ffffff;
  --surface:#f8fafc;
  --surface-2:#f1f5f9;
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
  --shadow-sm:0 1px 2px rgba(15,23,42,.04),0 1px 3px rgba(15,23,42,.02);
  --shadow-md:0 6px 18px -4px rgba(15,23,42,.07),0 2px 6px -2px rgba(15,23,42,.03);
  margin:0;
  background:var(--bg);
  color:var(--text);
  font:13.5px/1.5 system-ui,"Microsoft YaHei UI",sans-serif;
  font-variant-numeric:tabular-nums;
}
@media(prefers-color-scheme:dark){
  :host{
    --bg:#0b0f17;
    --paper:#131924;
    --surface:#1a2232;
    --surface-2:#222c3f;
    --text:#f1f5f9;
    --muted:#94a3b8;
    --subtle:#64748b;
    --rule:#253045;
    --accent:#60a5fa;
    --accent-hover:#3b82f6;
    --accent-2:#2dd4bf;
    --accent-3:#a78bfa;
    --tint:rgba(59,130,246,.15);
    --tint-border:rgba(96,165,250,.32);
    --warn:#fbbf24;
    --soft:rgba(245,158,11,.13);
    --soft-border:rgba(251,191,36,.26);
    --ok:#34d399;
    --ok-soft:rgba(16,185,129,.14);
    --danger:#f87171;
    --shadow-sm:0 1px 2px rgba(0,0,0,.28);
    --shadow-md:0 8px 22px -6px rgba(0,0,0,.42);
  }
}
*{box-sizing:border-box}
main{max-width:1680px;margin:auto;padding:18px 24px 28px}
header,.filters,.tools,.line,.card-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header,.line,.card-head{justify-content:space-between}
header{padding-bottom:14px;border-bottom:1px solid var(--rule)}
.identity{display:flex;flex-direction:column;gap:2px}
.brand{display:inline-flex;align-items:center;gap:6px;font-size:10.5px;font-weight:750;letter-spacing:1.6px;color:var(--accent)}
.brand-dot{width:6px;height:6px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 3px var(--tint)}
h1{font-size:21px;line-height:1.25;margin:2px 0;font-weight:750;letter-spacing:-.015em}
h2{font-size:14px;margin:0;font-weight:680;letter-spacing:-.01em}
.muted{font-size:12px;color:var(--muted)}
.status-bar{margin-top:2px;font-size:12px;color:var(--muted)}
select,input,button{
  background:var(--paper);border:1px solid var(--rule);border-radius:8px;
  padding:6px 11px;color:inherit;font:inherit;font-size:12.5px;max-width:100%;
  transition:background .15s ease,border-color .15s ease,box-shadow .15s ease,color .15s ease;
}
input:focus,select:focus,button:focus-visible{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--tint)}
button,select,[role=button]{cursor:pointer}
button:hover,[role=button]:hover{background:var(--tint);border-color:var(--tint-border)}
.tools button{display:inline-flex;align-items:center;gap:6px;font-weight:580;padding:7px 13px;box-shadow:var(--shadow-sm)}
.tools button:last-child{color:#fff;background:var(--accent);border-color:var(--accent)}
.tools button:last-child:hover{background:var(--accent-hover);border-color:var(--accent-hover)}
button:disabled{opacity:.5;cursor:default;pointer-events:none}
.btn-icon{width:14px;height:14px;flex:none}

.split{display:grid;grid-template-columns:clamp(270px,23vw,340px) minmax(0,1fr);align-items:start;gap:16px;margin-top:16px}
.right{min-width:0}

.context-bar{
  display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
  background:var(--paper);border:1px solid var(--rule);border-radius:14px;
  padding:10px 16px;margin-bottom:14px;box-shadow:var(--shadow-sm);
}
.current-wrap{display:flex;align-items:center;gap:8px;min-width:0;flex:1;flex-wrap:wrap}
.current{margin:0;min-width:0;overflow-wrap:anywhere;font-size:16px;font-weight:750;letter-spacing:-.01em}
.pill-count{font-size:11.5px;font-weight:600;padding:2px 9px;border-radius:999px;background:var(--surface);border:1px solid var(--rule);color:var(--muted);white-space:nowrap}
.hint-pill{
  display:inline-flex;align-items:center;gap:5px;
  font-size:11.5px;font-weight:550;padding:3px 10px;border-radius:999px;
  color:var(--warn);background:var(--soft);border:1px solid var(--soft-border);
}
.filters{gap:8px}
.filters select{padding:5px 10px;background:var(--surface);font-weight:500}
.year-presets{display:inline-flex;align-items:center;gap:2px;padding:2px;background:var(--surface);border:1px solid var(--rule);border-radius:9px}
.year-preset{padding:4px 9px;border:0;border-radius:7px;background:transparent;font-size:12px;font-weight:550;color:var(--muted)}
.year-preset:hover{color:var(--text);background:var(--surface-2)}
.year-preset[aria-pressed=true]{background:var(--paper);color:var(--accent);font-weight:680;box-shadow:var(--shadow-sm)}

.layout,.kpi{display:grid;gap:14px;grid-template-columns:repeat(2,minmax(0,1fr))}
.wide{grid-column:1/-1}
.kpi{grid-template-columns:repeat(5,minmax(0,1fr))}
section{background:var(--paper);padding:16px 18px;border:1px solid var(--rule);border-radius:14px;min-width:0;box-shadow:var(--shadow-sm)}
.card-head{margin-bottom:12px}
.card-head-left{display:flex;align-items:center;gap:8px;min-width:0}

.kpi section{padding:13px 15px;display:flex;flex-direction:column;justify-content:space-between;gap:6px}
.kpi-top{display:flex;align-items:center;justify-content:space-between;gap:6px}
.kpi-icon{width:14px;height:14px;color:var(--subtle);flex:none}
.kpi b{display:block;font-size:23px;line-height:1.15;font-weight:780;letter-spacing:-.025em}
.kpi .kpi-sub{font-size:11.5px;color:var(--muted);line-height:1.35}
.kpi section.kpi-primary{
  background:linear-gradient(145deg,var(--accent),#1d4ed8);
  border-color:transparent;color:#fff;box-shadow:var(--shadow-md);
}
.kpi section.kpi-primary .muted,.kpi section.kpi-primary .kpi-sub,.kpi section.kpi-primary .kpi-icon{color:rgba(255,255,255,.82)}
.kpi section.kpi-primary b{color:#fff}
.kpi-bar{height:5px;border-radius:999px;background:var(--surface-2);overflow:hidden}
.kpi-bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,var(--accent),var(--accent-2))}

.stage-seg-wrap{margin-bottom:12px;padding:10px 12px;background:var(--surface);border:1px solid var(--rule);border-radius:10px}
.stage-seg-bar{display:flex;height:9px;border-radius:999px;overflow:hidden;gap:2px;background:var(--surface-2)}
.stage-seg{height:100%;border-radius:3px}
.seg-a{background:var(--accent)}.seg-b{background:var(--accent-3)}.seg-c{background:var(--accent-2)}
.stage-seg-legend{display:flex;flex-wrap:wrap;gap:10px;margin-top:8px;font-size:11.5px;color:var(--muted)}
.seg-legend-item{display:inline-flex;align-items:center;gap:5px}
.seg-dot{width:7px;height:7px;border-radius:50%;display:inline-block}

.line{font-size:12.5px;padding:5px 2px;flex-wrap:nowrap;min-height:28px;border-radius:7px;gap:10px}
.line span{color:var(--muted);min-width:86px;overflow-wrap:anywhere;max-width:46%}
.line strong{font-weight:650;white-space:nowrap;display:inline-flex;align-items:baseline;gap:5px}
.line .n-meta{font-size:11px;font-weight:500;color:var(--subtle)}
.line.is-lead{padding-bottom:7px;margin-bottom:3px;border-bottom:1px dashed var(--rule)}
.line.is-lead span{color:var(--text);font-weight:650}
.track{flex:1;min-width:16px;height:7px;background:var(--surface-2);border-radius:999px;overflow:hidden}
.bar{background:linear-gradient(90deg,var(--accent),#60a5fa);height:100%;border-radius:999px;transition:width .25s ease}
.bar.bar-post{background:linear-gradient(90deg,var(--accent-2),#2dd4bf)}

.hist-chart{position:relative;padding-top:10px}
.hist-grid{position:absolute;inset:24px 0 26px;display:flex;flex-direction:column;justify-content:space-between;pointer-events:none}
.hist-grid-line{border-top:1px dashed var(--rule);opacity:.75}
.hist-cols{position:relative;z-index:1;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;align-items:end;height:186px}
.hist-col{display:flex;flex-direction:column;align-items:center;height:100%;gap:6px}
.hist-val{font-size:11.5px;font-weight:650;color:var(--muted)}
.hist-col.is-peak .hist-val,.hist-col.is-peak .hist-label{color:var(--accent);font-weight:750}
.hist-bar-wrap{flex:1;width:100%;display:flex;align-items:flex-end;justify-content:center}
.hist-bar{width:min(34px,74%);border-radius:7px 7px 3px 3px;background:linear-gradient(180deg,#60a5fa,var(--accent));transition:height .25s ease,transform .15s ease}
.hist-col.is-peak .hist-bar{background:linear-gradient(180deg,var(--accent),#1d4ed8);box-shadow:0 4px 12px -2px rgba(37,99,235,.38)}
.hist-col:hover .hist-bar{transform:translateY(-2px)}
.hist-bar.is-zero{background:var(--surface-2);opacity:.7}
.hist-label{font-size:11px;color:var(--muted);white-space:nowrap}

.boxplot{margin-bottom:12px;padding:12px 14px;background:var(--surface);border:1px solid var(--rule);border-radius:10px}
.bp-track{position:relative;height:20px;display:flex;align-items:center}
.bp-whisker{position:absolute;left:0;right:0;height:2px;background:var(--subtle);opacity:.55;border-radius:2px}
.bp-iqr{position:absolute;height:12px;background:var(--tint);border:1.5px solid var(--accent);border-radius:5px}
.bp-median{position:absolute;width:3px;height:18px;background:var(--accent);border-radius:2px;transform:translateX(-50%)}
.bp-ticks{display:flex;justify-content:space-between;gap:8px;margin-top:6px;font-size:11.5px;color:var(--muted);flex-wrap:wrap}
.bp-iqr-text{color:var(--accent);font-weight:600}

.comp-bar{display:flex;height:7px;border-radius:999px;overflow:hidden;gap:2px;background:var(--surface-2);margin-bottom:12px}
.comp-ok{background:var(--ok)}.comp-warn{background:var(--warn)}.comp-bad{background:var(--danger)}
.quality-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.q-tile{display:flex;align-items:center;justify-content:space-between;gap:8px;background:var(--surface);border:1px solid var(--rule);border-radius:9px;padding:9px 12px}
.q-label{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--muted);min-width:0}
.q-dot{width:7px;height:7px;border-radius:50%;flex:none;background:var(--subtle)}
.q-dot.ok{background:var(--ok)}.q-dot.warn{background:var(--warn)}.q-dot.accent{background:var(--accent)}.q-dot.bad{background:var(--danger)}
.q-tile strong{font-size:13.5px;font-weight:700;white-space:nowrap}

.trend-svg-wrap{background:var(--surface);border:1px solid var(--rule);border-radius:10px;padding:6px 6px 2px;margin-bottom:10px}
.trend-svg{display:block;width:100%;height:112px;overflow:visible}
.trend-area{fill:var(--accent);opacity:.11}
.trend-line{fill:none;stroke:var(--accent);stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.trend-dot{fill:var(--paper);stroke:var(--accent);stroke-width:2.2;cursor:pointer;transition:r .15s ease}
.trend-dot.is-active{fill:var(--accent);stroke:var(--paper);stroke-width:2}
.trend-val{font-size:11px;font-weight:650;fill:var(--muted);text-anchor:middle}
.trend-val.is-active{fill:var(--accent);font-weight:750}
.trend-year{font-size:11px;fill:var(--muted);text-anchor:middle}
.trend-year.is-active{fill:var(--accent);font-weight:700}
.trend-chips{display:flex;flex-wrap:wrap;gap:7px}
.trend-chip{
  display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:8px;
  background:var(--surface);border:1px solid var(--rule);font-size:12px;
}
.trend-chip.is-active{background:var(--tint);border-color:var(--accent);color:var(--accent)}
.chip-year{color:var(--muted);font-weight:550}.trend-chip.is-active .chip-year{color:var(--accent)}
.chip-n{font-size:11px;color:var(--subtle)}

.sample-search{min-width:210px;max-width:300px;width:100%;background:var(--surface);padding:5px 11px}
.sample-head,.sample{display:grid;width:100%;grid-template-columns:1.35fr 1fr 1.15fr .55fr;align-items:center;gap:12px;text-align:left}
.sample-head{padding:7px 12px;font-size:11.5px;font-weight:600;color:var(--muted);background:var(--surface);border-radius:8px;border:1px solid var(--rule)}
.sample-head span:last-child{text-align:end}
.scroll{overflow:auto;max-height:270px;margin-top:4px;scrollbar-width:thin}
.sample{padding:8px 12px;border:none;border-top:1px solid var(--rule);border-radius:0;font-size:12.5px;overflow-wrap:anywhere;background:transparent}
.sample:first-child{border-top:none}
.sample:hover{background:var(--tint)}
.sample-id{display:flex;align-items:center;gap:6px;min-width:0;font-weight:550}
.sample-dates{font-size:12px;color:var(--muted);white-space:nowrap}
.sample-badge{justify-self:end;font-size:11.5px;font-weight:650;padding:2px 9px;border-radius:999px;background:var(--tint);color:var(--accent);white-space:nowrap}
.sample-badge.is-pending{background:var(--soft);color:var(--warn)}
.tag-mini{font-size:10px;font-weight:650;padding:1px 6px;border-radius:5px;background:var(--ok-soft);color:var(--ok);white-space:nowrap;flex:none}
.empty-state{padding:24px 12px;text-align:center;color:var(--muted);font-size:12.5px}

.journals{position:sticky;top:12px;display:flex;flex-direction:column;border:1px solid var(--rule);background:var(--paper);border-radius:14px;max-height:calc(100vh - 110px);overflow:hidden;box-shadow:var(--shadow-sm)}
.journal-heading{display:flex;justify-content:space-between;align-items:center;padding:13px 14px 9px}
.journal-heading h2{margin:0}
.find-wrap{position:relative;margin:0 12px 10px}
.find-icon{position:absolute;left:9px;top:50%;transform:translateY(-50%);width:13px;height:13px;color:var(--subtle);pointer-events:none}
.find-journal{width:100%;min-width:0;background:var(--surface);padding:6px 10px 6px 28px}
.journal-list{overflow:auto;min-height:0;padding:4px 6px 8px;position:relative;scrollbar-width:thin;scrollbar-gutter:stable}
.journal-row{
  display:grid;grid-template-columns:minmax(0,1fr) 36px 36px 54px;align-items:center;text-align:right;gap:4px;
  width:100%;padding:8px 10px;margin:2px 0;border:1px solid transparent;border-radius:9px;font-size:12px;background:transparent;
}
.journal-row:hover{background:var(--surface);border-color:var(--rule)}
.journal-name{font-size:12.5px;text-align:left;overflow-wrap:anywhere;font-weight:520}
.journal-row[aria-pressed=true]{background:var(--tint);border-color:var(--tint-border);color:var(--accent)}
.journal-row[aria-pressed=true] .journal-name{font-weight:700}
.j-med-cell{display:flex;flex-direction:column;align-items:flex-end;gap:3px}
.j-spark{width:42px;height:3px;border-radius:999px;background:var(--surface-2);overflow:hidden}
.j-spark-fill{height:100%;border-radius:999px;background:var(--accent)}
.labels{padding:6px 16px;margin:0;border-radius:0;background:var(--surface);border-top:1px solid var(--rule);border-bottom:1px solid var(--rule)}
.labels button{padding:1px 0;font-size:11px;font-weight:600;background:transparent;border:0;color:var(--muted);text-align:end}
.labels button:first-child{text-align:start}
.labels button:hover{color:var(--accent);background:transparent}
.journal-row strong{font-variant-numeric:tabular-nums;font-weight:680}
.load-more{width:100%;margin-top:4px;border-radius:8px;background:var(--surface);font-size:12px;color:var(--accent);font-weight:600}

@media(max-width:1160px){main{padding:14px}.split{gap:12px}.layout,.kpi{gap:10px}.kpi b{font-size:19px}}
@media(max-width:960px){.layout{grid-template-columns:1fr}.kpi{grid-template-columns:repeat(auto-fit,minmax(130px,1fr))}.sample-head{display:none}.sample{grid-template-columns:1fr 1fr}}
@media(max-width:680px){.split{grid-template-columns:1fr}.journals{position:static;max-height:300px}.quality-grid{grid-template-columns:1fr}}
`;
