export const analysisStyle = `
.submission-charts{display:grid;grid-template-columns:minmax(0,12fr) minmax(0,7fr);gap:24px;margin-top:6px;container-type:inline-size}
.calendar-group{min-width:0;overflow-x:auto;font-size:13px}
.cal-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
.cal-head strong{font-size:12.5px;font-weight:640;color:var(--text)}
.cal-peak{font-size:11px;font-weight:600;padding:2px 9px;border-radius:999px;background:var(--tint);color:var(--accent);white-space:nowrap}
.calendar-group:last-child .cal-peak{background:var(--ok-soft);color:var(--accent-2)}
.calendar-group .hist-cols{gap:4px;height:142px}
.calendar-group:first-child .hist-chart{min-width:360px}
.calendar-group:last-child .hist-chart{min-width:224px}
.submission-charts .hist-col:not([role]) .hist-val{color:var(--subtle);font-weight:450}
.calendar-group:last-child .hist-col.is-peak .hist-val,.calendar-group:last-child .hist-col.is-peak .hist-label{color:var(--accent-2)}
.calendar-group:last-child .hist-col[role]:hover .hist-val{color:var(--accent-2)}
.calendar-group:last-child .hist-col[role]:hover .hist-bar{background:var(--accent-2)}

.comp-bar{display:flex;height:8px;border-radius:999px;overflow:hidden;gap:2.5px;background:var(--surface-2);margin-bottom:13px}
.comp-ok{background:linear-gradient(90deg,var(--accent-2),var(--ok));border-radius:4px}
.comp-warn{background:linear-gradient(90deg,var(--warn),var(--star));border-radius:4px}
.comp-bad{background:var(--danger);border-radius:4px}
.quality-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.q-tile{
  display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;
  background:var(--surface);border:1px solid var(--rule);border-radius:11px;padding:11px 13px;text-align:left;
}
.q-tile:hover{background:var(--paper);border-color:var(--tint-border);box-shadow:var(--shadow-sm);transform:translateY(-1px)}
.q-label{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted);min-width:0}
.q-dot{width:7px;height:7px;border-radius:50%;flex:none;background:var(--subtle)}
.q-dot.ok{background:var(--ok);box-shadow:0 0 0 3px var(--ok-soft)}
.q-dot.warn{background:var(--warn);box-shadow:0 0 0 3px var(--soft)}
.q-dot.accent{background:var(--accent);box-shadow:0 0 0 3px var(--tint)}
.q-dot.bad{background:var(--danger);box-shadow:0 0 0 3px var(--danger-soft)}
.q-val{display:inline-flex;align-items:baseline;gap:5px;white-space:nowrap}
.q-tile strong{font-size:15px;font-weight:700;color:var(--text)}
.q-pct{font-size:11px;color:var(--subtle);font-weight:520}

.rev-list{display:flex;flex-direction:column;gap:2px}
.rev-list .line{display:grid;grid-template-columns:64px 1fr minmax(72px,auto);gap:10px;width:100%;border:0;background:transparent;text-align:left}
.rev-list .rev-btn:hover{background:var(--tint);border-color:transparent}
.src-pills{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px;padding-top:11px;border-top:1px dashed var(--rule-strong)}
.src-pill{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:520;padding:3.5px 10px;border-radius:999px;background:var(--surface);border:1px solid var(--rule);color:var(--muted)}
.src-dot{width:6px;height:6px;border-radius:50%}.src-pdf{background:var(--accent)}.src-online{background:var(--accent-2)}.src-manual{background:var(--ok)}.src-fulltext{background:var(--accent-3)}

.year-scroll{overflow-x:auto;scrollbar-width:thin}
.year-plot{padding:28px 34px 70px 46px}
.year-plane{position:relative;height:clamp(128px,16vh,206px)}
.year-plane svg{position:absolute;inset:0;pointer-events:none;overflow:visible}
.year-rule{position:absolute;left:0;right:0;border-top:1px dashed var(--rule)}
.year-rule span{position:absolute;right:calc(100% + 10px);transform:translateY(-50%);color:var(--subtle);font-size:11px}
.year-gap{position:absolute;inset-block:0;display:flex;align-items:flex-end;justify-content:center;background:repeating-linear-gradient(-45deg,transparent 0 7px,color-mix(in srgb,var(--rule-strong) 22%,transparent) 7px 8px);border-inline:1px dashed color-mix(in srgb,var(--rule-strong) 55%,transparent);border-radius:4px}
.year-gap-break{margin-bottom:-8px;padding:0 5px;background:var(--paper);color:var(--subtle);font-size:11px;font-weight:700;letter-spacing:1px;line-height:14px}
.year-gap-tick{color:var(--subtle);font-size:11px}
.year-gap-tick small{color:var(--subtle);font-size:10px;opacity:.85}
.year-collapsed-note{margin-right:auto;font-size:11.5px;color:var(--subtle);padding:2px 8px;border-radius:999px;background:var(--surface);border:1px dashed var(--rule-strong)}
.year-guide{position:absolute;bottom:0;border-left:1px dashed var(--tint-border);pointer-events:none}
.year-tick{position:absolute;top:calc(100% + 9px);transform:translateX(-50%);text-align:center;white-space:nowrap;color:var(--subtle);font-size:12px}
.year-tick small{display:block;font-size:11px;margin-top:2px;color:var(--muted)}
.year-tick.has-year{cursor:pointer;font-weight:580;color:var(--text)}
.year-tick.has-year:hover{color:var(--accent)}
.year-tick .annual-change{color:var(--muted);font-size:10.5px;display:block;font-weight:560;margin-top:2px}
.year-tick .annual-change.is-faster{color:var(--ok)}
.year-tick .annual-change.is-slower{color:var(--warn)}
.year-point{position:absolute;transform:translate(-50%,-50%);width:24px;height:24px;padding:0;background:none;border:0;border-radius:50%;display:grid;place-items:center}
.year-point:hover{background:none;border-color:transparent}
.year-point::after{content:"";width:9px;height:9px;background:var(--paper);border:2.2px solid var(--accent);border-radius:50%;transition:transform .16s ease,box-shadow .16s ease,background .16s ease}
.year-point strong{position:absolute;bottom:23px;font-size:12px;line-height:18px;font-weight:660;color:var(--text);background:var(--paper);padding:1px 7px;border-radius:6px;border:1px solid var(--rule);box-shadow:var(--shadow-xs);transition:border-color .16s ease,color .16s ease,transform .16s ease}
.year-point:hover::after,.year-point[aria-pressed=true]::after{background:var(--accent);transform:scale(1.2);box-shadow:0 0 0 5px var(--tint)}
.year-point:hover strong,.year-point[aria-pressed=true] strong{border-color:var(--tint-border);color:var(--accent);transform:translateY(-2px)}
.year-tick.chosen{color:var(--accent)}
.year-missing{display:flex;align-items:center;gap:8px;border-top:1px solid var(--rule);padding-top:10px;margin-top:6px;flex-wrap:wrap;font-size:12px;color:var(--muted)}
.year-missing button{border:1px solid var(--rule);background:var(--surface);font-size:11.5px;padding:3px 10px;border-radius:999px}
.year-missing button[aria-pressed=true]{background:var(--tint);border-color:var(--tint-border);color:var(--accent)}

.cmp-head,.cmp-row{display:grid;grid-template-columns:1.4fr 1.3fr 68px 76px 76px;align-items:center;gap:12px;width:100%;text-align:left}
.cmp-head{padding:8px 14px;font-size:11.5px;font-weight:600;color:var(--muted);background:var(--surface);border-radius:9px;margin-bottom:4px;border:1px solid var(--rule)}
.cmp-head>*:nth-child(n+3),.cmp-num{text-align:right}
.cmp-sort{padding:1px 0;border:0;border-radius:4px;background:transparent;color:var(--muted);font-size:11.5px;font-weight:600;text-align:left;white-space:nowrap}
.cmp-sort:hover{color:var(--text);background:transparent}
.cmp-sort:not([data-direction=""]){color:var(--accent);font-weight:680}
.cmp-sort::after{content:attr(data-direction)}
.cmp-list{display:flex;flex-direction:column}
.cmp-row{padding:11px 14px;border:0;border-bottom:1px solid var(--rule);border-radius:0;background:transparent}
.cmp-row:last-child{border-bottom:0}
.cmp-row:hover,.cmp-row.is-active{background:linear-gradient(90deg,var(--tint),color-mix(in srgb,var(--tint) 35%,transparent));border-radius:10px;border-bottom-color:transparent}
.cmp-name{display:flex;flex-direction:column;gap:2px;min-width:0}
.cmp-name strong{font-size:13px;font-weight:630;overflow-wrap:anywhere}
.cmp-track{position:relative;height:14px;background:var(--surface-2);border-radius:999px;display:block;box-shadow:inset 0 1px 2px rgba(15,23,42,.05)}
.cmp-band{position:absolute;top:2px;height:10px;border-radius:999px;background:linear-gradient(90deg,var(--tint-strong),color-mix(in srgb,var(--accent-sky) 28%,transparent));border:1px solid var(--tint-border)}
.cmp-dot{position:absolute;top:50%;width:10px;height:10px;border-radius:50%;background:var(--accent);border:2px solid var(--paper);box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 22%,transparent);transform:translate(-50%,-50%)}
.cmp-num{font-size:12.5px;color:var(--muted);font-weight:580}
.cmp-num.is-accent{color:var(--accent);font-weight:700}

.interval-head,.interval{width:100%;display:grid;grid-template-columns:minmax(100px,26%) 1fr 78px 64px;align-items:center;gap:12px;text-align:left}
.interval-head{padding:8px 14px;margin-top:8px;font-size:11.5px;font-weight:600;color:var(--muted);background:var(--surface);border-radius:9px;border:1px solid var(--rule)}
.interval-axis{display:flex;justify-content:space-between;font-size:11px;color:var(--subtle);font-weight:520}
.interval-col-r{text-align:right}
.interval-list{display:flex;flex-direction:column;margin:3px 0 14px}
.interval{padding:11px 14px;border:0;border-bottom:1px solid var(--rule);border-radius:0;background:transparent;font-size:12.5px}
.interval:last-child{border-bottom:0}
.interval:hover{background:linear-gradient(90deg,var(--tint),color-mix(in srgb,var(--tint) 35%,transparent));border-radius:10px;border-bottom-color:transparent}
.interval-name{font-weight:600;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.interval-med{text-align:right;font-size:12.5px;font-weight:700;color:var(--accent);white-space:nowrap}
.interval-n{text-align:right;font-size:12.5px;font-weight:580;color:var(--muted);white-space:nowrap}
.rail{position:relative;height:18px;display:block;border-radius:999px;background:linear-gradient(to bottom,transparent 6px,var(--surface-2) 6px,var(--surface-2) 12px,transparent 12px)}
.rail span{position:absolute;min-width:2px;background:var(--accent)}
.range{top:8px;height:2px;opacity:.6;border-radius:2px}
.quart{top:3px;height:12px;border-radius:5px;background:linear-gradient(90deg,var(--tint-strong),color-mix(in srgb,var(--accent-sky) 25%,transparent))!important;border:1.5px solid var(--accent)}
.rail .mid{top:1px;height:16px;width:3.5px!important;border-radius:999px;background:var(--accent-2);box-shadow:0 0 0 1.5px var(--paper)}
.analysis-subcard{margin-top:14px;padding:16px 18px;background:var(--surface);border:1px solid var(--rule);border-radius:12px}
.analysis-subcard h3{margin:0 0 4px}
.analysis-subcard>p{margin:0 0 8px}
.analysis-plot{display:block;max-height:260px}
.analysis-plot circle{cursor:pointer;transition:opacity .15s ease,transform .15s ease}
.analysis-plot circle:hover{opacity:1}
.legend-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.legend-key{display:inline-flex;align-items:center;gap:5px;padding:3.5px 10px;border-radius:999px;background:var(--paper);border:1px solid var(--rule);font-size:11.5px;font-weight:580;box-shadow:var(--shadow-xs)}

.records .card-head{justify-content:flex-start}
.records .card-head-left{margin-right:auto}
.reset-samples{background:var(--tint);border-color:var(--tint-border);color:var(--accent);font-weight:600;font-size:12px;padding:4px 10px}
.records .audit-controls{display:flex;justify-content:space-between;gap:9px;margin-bottom:10px}
.records .sample-search{min-width:160px;flex:1;background:var(--surface);padding:7px 12px;border-radius:9px}
.records .sample-search:focus{background:var(--paper)}
.audit-filters{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.audit-chip{display:inline-flex;align-items:center;gap:6px;padding:4.5px 11px;border-radius:999px;font-size:12px;font-weight:540;background:var(--surface);border:1px solid var(--rule);color:var(--muted)}
.audit-chip[aria-pressed=true]{background:var(--tint);border-color:var(--tint-border);color:var(--accent);font-weight:650}
.audit-count{font-variant-numeric:tabular-nums;background:var(--surface-2);color:var(--muted);border-radius:999px;padding:1px 6.5px;font-size:11px}
.audit-chip[aria-pressed=true] .audit-count{background:var(--accent);color:#fff}
.audit-chip:disabled{opacity:.48;cursor:default}
.records .audit-chip:focus-visible,.records .sample-search:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.sample-badge.is-missing{background:var(--surface);color:var(--muted);border:1px dashed var(--rule-strong)}
.sample-head,.sample{display:grid;width:100%;grid-template-columns:minmax(0,1fr) minmax(82px,.44fr) 158px 146px;align-items:center;gap:10px;text-align:left}
.sample-head{padding:8px 13px;font-size:11.5px;font-weight:600;color:var(--muted);background:var(--surface);border-radius:9px;border:1px solid var(--rule)}
.sample-head span:last-child{text-align:end}
.audit-list{max-height:560px;overflow:auto;margin-top:4px;scrollbar-width:thin}
.sample-item{border-top:1px solid var(--rule);border-left:2.5px solid transparent;transition:background .15s ease}.sample-item:first-child{border-top:none}
.sample-item.is-invalid{border-left-color:var(--warn)}
.sample{padding:11px 13px;font-size:12.5px;overflow-wrap:anywhere}
.sample:hover{background:var(--surface)}
.sample-main{display:flex;flex-direction:column;gap:3px;min-width:0}
.sample-title{font-weight:610;color:var(--text);line-height:1.42}
.sample-id{display:flex;align-items:center;gap:6px;flex-wrap:wrap;overflow-wrap:anywhere}
.journal-inline{display:none}
.sample-dates{font-size:12px;color:var(--muted)}
.sample-actions{display:flex;align-items:center;justify-content:flex-end;gap:5px;flex-wrap:wrap}
.sample-badge{font-size:11.5px;font-weight:650;padding:2.5px 9.5px;border-radius:999px;background:var(--tint);color:var(--accent);white-space:nowrap}
.sample-badge.is-pending{background:var(--soft);color:var(--warn)}
.tag-rev{font-size:10px;font-weight:680;padding:1.5px 6.5px;border-radius:999px;background:var(--tint);color:var(--accent)}
.tag-src{font-size:10px;font-weight:580;padding:1.5px 6.5px;border-radius:999px;background:var(--surface-2);color:var(--muted)}
.mini-btn{padding:4px 9px;font-size:11.5px;border-radius:7px;background:var(--paper);border-color:var(--rule-strong)}
.mini-btn[aria-expanded=true]{background:var(--tint);border-color:var(--tint-border);color:var(--accent);font-weight:620}
.mini-btn.is-primary{color:var(--accent);border-color:var(--tint-border);background:var(--tint)}
.evidence-drawer{padding:13px 17px 15px;background:var(--surface);border-top:1px dashed var(--rule-strong);box-shadow:inset 0 6px 12px -10px rgba(15,23,42,.12);display:flex;flex-direction:column;gap:10px}
.ev-reason{font-size:12px;font-weight:560;color:var(--warn);background:var(--soft);border:1px solid var(--soft-border);border-radius:8px;padding:7px 11px}
.ev-list{position:relative;padding-left:15px;display:flex;flex-direction:column;gap:7px}
.ev-list::before{content:"";position:absolute;left:3.5px;top:6px;bottom:6px;width:1.5px;background:var(--rule-strong);border-radius:2px}
.ev-line{position:relative;display:flex;align-items:baseline;gap:8px;font-size:12px;flex-wrap:wrap}
.ev-dot{position:absolute;left:-14.5px;top:5px;width:8px;height:8px;border-radius:50%;background:var(--accent);border:1.5px solid var(--surface);box-shadow:0 0 0 2.5px var(--tint)}
.ev-dot[data-kind=revision]{background:var(--accent-3);box-shadow:0 0 0 2.5px color-mix(in srgb,var(--accent-3) 18%,transparent)}
.ev-dot[data-kind=accepted]{background:var(--ok);box-shadow:0 0 0 2.5px var(--ok-soft)}
.ev-dot[data-kind=online],.ev-dot[data-kind=published]{background:var(--accent-2);box-shadow:0 0 0 2.5px color-mix(in srgb,var(--accent-2) 18%,transparent)}
.ev-editor{padding-top:10px;border-top:1px dashed var(--rule-strong);display:flex;flex-direction:column;gap:8px}
.ev-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}
.ev-field{display:flex;flex-direction:column;gap:3px;font-size:11px;color:var(--muted)}
.ev-field input{padding:5px 8px;font-size:12px;border-radius:7px;background:var(--paper)}
.ev-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ev-notice{font-size:11.5px;color:var(--danger);margin-right:auto}
.empty-state{padding:32px 12px;text-align:center;color:var(--muted);font-size:12.5px}

.journals{
  position:sticky;top:68px;display:flex;flex-direction:column;
  width:clamp(306px,25vw,390px);min-width:292px;max-width:42vw;
  height:calc(100vh - 88px);max-height:calc(100vh - 88px);
  border:1px solid var(--rule);background:var(--paper);border-radius:14px;
  overflow:hidden;resize:horizontal;container-type:inline-size;box-shadow:var(--shadow-sm);
}
.journal-heading{display:flex;align-items:center;justify-content:flex-start;gap:7px;padding:14px 14px 10px}
.journal-heading h2{font-size:14.5px;margin:0;font-weight:680;letter-spacing:-.01em}
.journal-heading .pill-count{font-size:11.5px;font-weight:600;padding:1px 7.5px;border:0;border-radius:999px;background:var(--surface-2);color:var(--muted);margin-right:auto}
.journal-head-right{display:flex;align-items:center;gap:4px;margin-left:auto}
.choose-many,.valid-toggle{padding:4.5px 9px;border-radius:7.5px;border:1px solid transparent;font-size:11.5px;font-weight:560;background:transparent;color:var(--muted)}
.valid-toggle:hover{background:var(--surface-2);color:var(--text)}
.valid-toggle[aria-pressed=true]{background:var(--tint);border-color:var(--tint-border);color:var(--accent);font-weight:620}
.choose-many{color:var(--accent);background:var(--tint);border-color:transparent}
.choose-many:hover{background:var(--tint-strong);border-color:var(--tint-border)}
.selecting .choose-many{color:#fff;background:var(--accent)}

.find-wrap{position:relative;margin:0 14px 8px}
.find-icon{position:absolute;left:11px;top:50%;transform:translateY(-50%);width:13px;height:13px;color:var(--subtle);pointer-events:none}
.find-journal{
  width:100%;min-width:0;background:var(--surface);border:1px solid var(--rule);
  padding:7.5px 11px 7.5px 31px;border-radius:9px;font-size:12.5px;
  box-shadow:inset 0 1px 2px rgba(15,23,42,.03);
}
.find-journal:hover{border-color:var(--rule-strong)}
.find-journal:focus{background:var(--paper);box-shadow:0 0 0 3px var(--tint)}

.publisher-nav{
  margin:0 14px 9px;display:grid;grid-template-columns:1fr 1fr;gap:2px;
  background:var(--surface-2);padding:2.5px;border-radius:9px;border:1px solid var(--rule);
}
.publisher-nav .year-preset{padding:4.5px 6px;border-radius:6.5px;border:0;text-align:center;font-size:12px}
.publisher-nav .year-preset[aria-pressed=true]{background:var(--paper);box-shadow:var(--shadow-xs);color:var(--accent);font-weight:650}
.publisher-nav[hidden]{display:none}

.library-nav:not(.publisher-nav){
  margin:0 14px;display:grid;grid-template-columns:repeat(3,1fr);gap:0;
  background:transparent;padding:0;border-radius:0;
}
.library-nav:not(.publisher-nav) .year-preset{
  padding:6px 4px 7.5px;border:0;border-bottom:2px solid transparent;border-radius:0;
  background:transparent;box-shadow:none;text-align:center;font-size:12px;color:var(--muted);
}
.library-nav:not(.publisher-nav) .year-preset:hover{color:var(--text);background:transparent}
.library-nav:not(.publisher-nav) .year-preset[aria-pressed=true]{
  color:var(--accent);font-weight:650;border-bottom-color:var(--accent);background:transparent;box-shadow:none;
}

.journal-columns,.journal-item .journal-row{
  display:grid;grid-template-columns:minmax(0,1fr) 58px 54px;align-items:center;gap:6px;
  text-align:right;padding:8px 14px 8px 26px;margin:0;border:0;border-radius:0;
}
.journal-columns{
  color:var(--subtle);background:var(--surface);font-size:11px;line-height:1.4;
  white-space:nowrap;padding-block:6.5px;border-top:1px solid var(--rule);border-bottom:1px solid var(--rule);
}
.sort-col{line-height:16px;padding:2px 0;border:none;border-radius:3px;font-size:11px;font-weight:560;background:none;color:var(--muted);white-space:nowrap;text-align:right}
.sort-col:first-child{text-align:left}
.sort-col:hover{color:var(--text);background:none}
.sort-col:not([data-direction=""]){color:var(--accent);font-weight:660}
.sort-col::after{content:attr(data-direction)}
.col-count{display:flex;align-items:center;justify-content:end;gap:2px}

.journal-list{overflow:auto;min-height:0;flex:1;padding:4px 0 8px;position:relative;scrollbar-width:thin}
.journal-item{position:relative}
.journal-item+.journal-item::before{position:absolute;content:"";left:26px;right:14px;height:1px;background:var(--rule);opacity:.5;pointer-events:none}
.journal-item.publisher-row+.journal-item::before,.journal-item+.journal-item.publisher-row::before{left:14px;right:14px;opacity:.75}
.journal-item .journal-row{width:100%;min-height:40px;line-height:1.36;background:transparent}
.journal-item .journal-row:hover{background:var(--surface)}
.selecting .journal-row:hover{background:var(--tint)}
.journal-item .journal-name{
  font:480 12.75px/1.38 "Segoe UI Variable Text","Segoe UI","Microsoft YaHei UI",system-ui,sans-serif;
  text-align:left;overflow-wrap:break-word;text-wrap:pretty;color:var(--text);
}
.journal-meta{color:var(--muted);font-size:11.5px;white-space:nowrap}
.ratio-total{color:var(--subtle);margin-left:1px}
.journal-days{font-size:12.75px;font-weight:640;color:var(--text);justify-self:end}

.journal-item.publisher-row .journal-row{
  background:color-mix(in srgb,var(--publisher-color) 4%,var(--surface));
  padding-inline-start:32px;min-height:41px;
}
.journal-item.publisher-row .journal-row:hover{background:color-mix(in srgb,var(--publisher-color) 9%,var(--surface))}
.journal-item.publisher-row .journal-name{
  position:relative;font-weight:650;font-size:12.75px;padding-inline-start:12px;color:var(--text);
}
.journal-item.publisher-row .journal-name::before{
  content:"";position:absolute;left:0;top:50%;transform:translateY(-50%);
  width:3.5px;height:13px;border-radius:999px;background:var(--publisher-color);
}
.journal-item.publisher-child .journal-row{padding-inline-start:44px}
.journal-item.publisher-child::after{
  content:"";position:absolute;left:33.5px;top:0;bottom:0;width:1px;background:var(--rule);pointer-events:none;
}
.publisher-child .fav{left:6px}
.publisher-row .publisher-toggle{
  position:absolute;left:3px;top:0;bottom:0;margin:auto 0;width:28px;height:32px;z-index:2;
  padding:0;border:0;border-radius:7px;background:transparent;color:var(--muted);
  display:grid;place-items:center;
}
.publisher-row .publisher-toggle:active,.journal-item .journal-row:active,.fav:active{transform:none}
.publisher-row .publisher-toggle .toggle-icon{width:14px;height:14px;transition:transform .16s ease}
.publisher-row .publisher-toggle[aria-expanded=true] .toggle-icon{transform:rotate(90deg)}
.publisher-row .publisher-toggle:hover{background:var(--surface-2);color:var(--text)}
.publisher-nav button:focus-visible,.publisher-toggle:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}

.journal-item .journal-row[aria-pressed=true]{
  background:linear-gradient(90deg,var(--tint),color-mix(in srgb,var(--tint) 30%,transparent));
  box-shadow:inset 3px 0 0 var(--accent);
}
.journal-item .journal-row[aria-pressed=true] .journal-name{font-weight:650;color:var(--accent)}
.journal-item .journal-row[aria-pressed=true] .journal-days{
  color:var(--accent);font-weight:720;background:transparent;border:0;padding:0;
}
.journal-item .journal-row[data-journal=""]{background:transparent}
.journal-item .journal-row[data-journal=""] .journal-name{font-weight:640}
.journal-item .journal-row[data-journal=""][aria-pressed=true]{background:linear-gradient(90deg,var(--tint),color-mix(in srgb,var(--tint) 30%,transparent))}

.fav,.pick{position:absolute;top:50%;transform:translateY(-50%);left:4px;z-index:1}
.fav{display:grid;place-items:center;width:20px;height:24px;opacity:0;padding:0;border:none;background:none;color:var(--subtle);transition:opacity .15s ease,transform .15s ease,color .15s ease}
.fav:hover,.starred .fav{color:var(--star);background:none}.fav:hover{transform:translateY(-50%) scale(1.12)}.starred .fav svg{fill:currentColor}
.journal-item:hover .fav,.fav:focus-visible,.starred .fav{opacity:1}
.pick{display:none;accent-color:var(--accent)}
.selecting .pick{display:block}.selecting .fav{display:none}
.picked .journal-row{background:var(--tint)}
.load-more{width:calc(100% - 28px);margin:8px 14px;border-radius:8px;background:var(--surface);border-color:var(--rule);font-size:12px;color:var(--accent);font-weight:600}

@container(max-width:310px){.journal-columns,.journal-item .journal-row{grid-template-columns:minmax(0,1fr) 54px 48px;gap:4px}}
@container(max-width:760px){.metric{padding:14px 14px}.metric-val b{font-size:22px}.right section{padding:14px}.layout{gap:12px}.stages .line{font-size:12px;gap:6px;grid-template-columns:minmax(90px,120px) 1fr minmax(82px,auto)}.distribution .hist-label{font-size:9.5px}}
@container(max-width:745px){.journal-inline{display:block;font-size:11.5px;color:var(--muted)}.sample-head,.sample{grid-template-columns:minmax(0,1fr) 136px 142px}.sample-head span:nth-child(2),.sample>span:nth-child(2){display:none}.sample-dates{font-size:11px}}
@container(max-width:610px){.layout{grid-template-columns:1fr}.kpi{grid-template-columns:1fr 1fr;row-gap:12px}.metric:nth-child(3){border-left:0}.forecast-bar{grid-template-columns:1fr 1fr}.context-bottom .status-bar{display:none}}
@container(max-width:585px){.sample-head,.cmp-head{display:none}.sample,.cmp-row{grid-template-columns:1fr 1fr}.sample-main{grid-column:1/-1}.sample-actions{justify-content:flex-start}.cmp-row .cmp-num{display:none}.cmp-row .cmp-num.is-accent{display:block;text-align:left}}
@media(min-width:871px){header{display:grid;grid-template-columns:1fr auto 1fr}.tools{justify-content:flex-end}}
@media(max-width:1160px){.submission-charts{grid-template-columns:1fr}}
@media(max-width:1100px){main{padding:0 16px 28px}.split{gap:16px}.tools{gap:3px}.tools button{padding-inline:7px}}
@media(max-width:870px){header{gap:6px}.view-tabs{order:3;width:100%}.split{margin-top:12px}.journals{height:calc(100vh - 125px)}}
@media(max-width:740px){.split{grid-template-columns:1fr}.journals{position:static;width:100%;max-width:none;height:280px;resize:none}.quality-grid,.forecast-bar{grid-template-columns:1fr}}
`;
