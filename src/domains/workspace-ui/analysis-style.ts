export const analysisStyle = `
.submission-charts{display:grid;grid-template-columns:minmax(0,12fr) minmax(0,7fr);gap:24px;margin-top:8px;container-type:inline-size}
.calendar-group{min-width:0;overflow-x:auto;font-size:13px}
.cal-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px}
.cal-head strong{font-size:12.5px;font-weight:660;color:var(--text)}
.cal-peak{font-size:11px;font-weight:600;padding:1px 8px;border-radius:999px;background:var(--tint);color:var(--accent);white-space:nowrap}
.calendar-group:last-child .cal-peak{background:var(--ok-soft);color:var(--accent-2)}
.calendar-group .hist-cols{gap:3px;height:142px}
.calendar-group:first-child .hist-chart{min-width:360px}
.calendar-group:last-child .hist-chart{min-width:224px}
.submission-charts .hist-col:not([role]) .hist-val{color:var(--subtle);font-weight:450}
.calendar-group:last-child .hist-col.is-peak .hist-val,.calendar-group:last-child .hist-col.is-peak .hist-label{color:var(--accent-2)}
.calendar-group:last-child .hist-col[role]:hover .hist-val{color:var(--accent-2)}
.calendar-group:last-child .hist-col[role]:hover .hist-bar{background:var(--accent-2)}

.comp-bar{display:flex;height:8px;border-radius:999px;overflow:hidden;gap:2px;background:var(--surface-2);margin-bottom:11px}
.comp-ok{background:var(--ok)}.comp-warn{background:var(--warn)}.comp-bad{background:var(--danger)}
.quality-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.q-tile{
  display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;
  background:var(--surface);border:1px solid var(--rule);border-radius:9px;padding:9px 12px;text-align:left;
}
.q-tile:hover{background:var(--tint);border-color:var(--tint-border);transform:translateY(-1px)}
.q-label{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--muted);min-width:0}
.q-dot{width:7px;height:7px;border-radius:50%;flex:none;background:var(--subtle)}
.q-dot.ok{background:var(--ok)}.q-dot.warn{background:var(--warn)}.q-dot.accent{background:var(--accent)}.q-dot.bad{background:var(--danger)}
.q-val{display:inline-flex;align-items:baseline;gap:5px;white-space:nowrap}
.q-tile strong{font-size:14px;font-weight:700}
.q-pct{font-size:11px;color:var(--subtle);font-weight:500}

.rev-list{display:flex;flex-direction:column;gap:2px}
.rev-list .line{display:grid;grid-template-columns:64px 1fr minmax(72px,auto);gap:10px;width:100%;border:0;background:transparent;text-align:left}
.rev-list .rev-btn:hover{background:var(--tint);border-color:transparent}
.src-pills{display:flex;flex-wrap:wrap;gap:6px;margin-top:11px;padding-top:10px;border-top:1px dashed var(--rule)}
.src-pill{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:520;padding:3px 9px;border-radius:999px;background:var(--surface);border:1px solid var(--rule);color:var(--muted)}
.src-dot{width:6px;height:6px;border-radius:50%}.src-pdf{background:var(--accent)}.src-online{background:var(--accent-2)}.src-manual{background:var(--ok)}.src-fulltext{background:var(--accent-3)}

.year-scroll{overflow-x:auto;scrollbar-width:thin}
.year-plot{padding:26px 10px 68px 44px}
.year-plane{position:relative;height:clamp(128px,16vh,206px)}
.year-plane svg{position:absolute;inset:0;pointer-events:none;overflow:visible}
.year-rule{position:absolute;left:0;right:0;border-top:1px dashed var(--rule)}
.year-rule span{position:absolute;right:calc(100% + 10px);transform:translateY(-50%);color:var(--muted);font-size:11px}
.year-gap{position:absolute;inset-block:0;display:grid;place-items:center;background:repeating-linear-gradient(-45deg,transparent 0 6px,color-mix(in srgb,var(--rule) 38%,transparent) 6px 7px);border-radius:6px}
.year-gap span{background:var(--paper);padding:2px 6px;border-radius:4px;color:var(--muted);font-size:11px;text-align:center}
.year-guide{position:absolute;bottom:0;border-left:1px dashed var(--tint-border);pointer-events:none}
.year-tick{position:absolute;top:calc(100% + 9px);transform:translateX(-50%);text-align:center;white-space:nowrap;color:var(--subtle);font-size:12px}
.year-tick small{display:block;font-size:11px;margin-top:2px;color:var(--muted)}
.year-tick.has-year{cursor:pointer;font-weight:580;color:var(--text)}
.year-tick.has-year:hover{color:var(--accent)}
.year-tick .annual-change{color:var(--muted);font-size:10.5px;display:block;font-weight:580;margin-top:2px}
.year-tick .annual-change.is-faster{color:var(--ok)}
.year-tick .annual-change.is-slower{color:var(--warn)}
.year-point{position:absolute;transform:translate(-50%,-50%);width:24px;height:24px;padding:0;background:none;border:0;border-radius:50%;display:grid;place-items:center}
.year-point:hover{background:none;border-color:transparent}
.year-point::after{content:"";width:9px;height:9px;background:var(--paper);border:2.2px solid var(--accent);border-radius:50%;transition:transform .15s ease,box-shadow .15s ease,background .15s ease}
.year-point strong{position:absolute;bottom:22px;font-size:12.5px;line-height:18px;font-weight:680;color:var(--text);background:var(--paper);padding:1px 5px;border-radius:5px;border:1px solid transparent;transition:border-color .15s ease,color .15s ease}
.year-point:hover::after,.year-point[aria-pressed=true]::after{background:var(--accent);transform:scale(1.15);box-shadow:0 0 0 5px var(--tint)}
.year-point:hover strong,.year-point[aria-pressed=true] strong{border-color:var(--tint-border);color:var(--accent)}
.year-tick.chosen{color:var(--accent)}
.year-missing{display:flex;align-items:center;gap:8px;border-top:1px solid var(--rule);padding-top:9px;margin-top:6px;flex-wrap:wrap;font-size:12px;color:var(--muted)}
.year-missing button{border:1px solid transparent;background:var(--surface);font-size:11.5px;padding:3px 9px;border-radius:999px}
.year-missing button[aria-pressed=true]{background:var(--tint);border-color:var(--tint-border);color:var(--accent)}

.cmp-head,.cmp-row{display:grid;grid-template-columns:1.4fr 1.3fr 68px 76px 76px;align-items:center;gap:10px;width:100%;text-align:left}
.cmp-head{padding:7px 12px;font-size:11.5px;font-weight:620;color:var(--muted);background:var(--surface);border-radius:7px;margin-bottom:4px}
.cmp-head>*:nth-child(n+3),.cmp-num{text-align:right}
.cmp-sort{padding:1px 0;border:0;border-radius:4px;background:transparent;color:var(--muted);font-size:11.5px;font-weight:620;text-align:left;white-space:nowrap}
.cmp-sort:hover{color:var(--text);background:transparent}
.cmp-sort:not([data-direction=""]){color:var(--accent);font-weight:700}
.cmp-sort::after{content:attr(data-direction)}
.cmp-list{display:flex;flex-direction:column}
.cmp-row{padding:10px 12px;border:0;border-bottom:1px solid var(--rule);border-radius:0;background:transparent}
.cmp-row:last-child{border-bottom:0}
.cmp-row:hover,.cmp-row.is-active{background:var(--tint);border-radius:8px;border-bottom-color:transparent}
.cmp-name{display:flex;flex-direction:column;gap:2px;min-width:0}
.cmp-name strong{font-size:13px;overflow-wrap:anywhere}
.cmp-track{position:relative;height:14px;background:var(--surface-2);border-radius:999px;display:block}
.cmp-band{position:absolute;top:2px;height:10px;border-radius:999px;background:var(--tint-border)}
.cmp-dot{position:absolute;top:50%;width:10px;height:10px;border-radius:50%;background:var(--accent);border:2px solid var(--paper);transform:translate(-50%,-50%)}
.cmp-num{font-size:12.5px;color:var(--muted);font-weight:600}
.cmp-num.is-accent{color:var(--accent);font-weight:740}

.interval-head,.interval{width:100%;display:grid;grid-template-columns:minmax(100px,26%) 1fr 78px 64px;align-items:center;gap:12px;text-align:left}
.interval-head{padding:7px 12px;margin-top:8px;font-size:11.5px;font-weight:620;color:var(--muted);background:var(--surface);border-radius:7px}
.interval-axis{display:flex;justify-content:space-between;font-size:11px;color:var(--subtle);font-weight:520}
.interval-col-r{text-align:right}
.interval-list{display:flex;flex-direction:column;margin:2px 0 14px}
.interval{padding:10px 12px;border:0;border-bottom:1px solid var(--rule);border-radius:0;background:transparent;font-size:12.5px}
.interval:last-child{border-bottom:0}
.interval:hover{background:var(--tint);border-radius:8px;border-bottom-color:transparent}
.interval-name{font-weight:600;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.interval-med{text-align:right;font-size:12.5px;font-weight:740;color:var(--accent);white-space:nowrap}
.interval-n{text-align:right;font-size:12.5px;font-weight:600;color:var(--muted);white-space:nowrap}
.rail{position:relative;height:18px;display:block;border-radius:999px;background:linear-gradient(to bottom,transparent 6px,var(--surface-2) 6px,var(--surface-2) 12px,transparent 12px)}
.rail span{position:absolute;min-width:2px;background:var(--accent)}
.range{top:8px;height:2px;opacity:.65;border-radius:2px}
.quart{top:3px;height:12px;border-radius:4px;background:var(--tint-border)!important;border:1.5px solid var(--accent)}
.rail .mid{top:1px;height:16px;width:3px!important;border-radius:2px;background:var(--accent-2);box-shadow:0 0 0 1.5px var(--paper)}
.analysis-subcard{margin-top:14px;padding:14px 16px;background:var(--surface);border:1px solid var(--rule);border-radius:10px}
.analysis-subcard h3{margin:0 0 4px}
.analysis-subcard>p{margin:0 0 8px}
.analysis-plot{display:block;max-height:260px}
.analysis-plot circle{cursor:pointer;transition:opacity .15s ease}
.analysis-plot circle:hover{opacity:1}
.legend-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.legend-key{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;background:var(--paper);border:1px solid var(--rule);font-size:11.5px;font-weight:600}

.records .card-head{justify-content:flex-start}
.records .card-head-left{margin-right:auto}
.reset-samples{background:var(--tint);border-color:var(--tint-border);color:var(--accent);font-weight:600;font-size:12px;padding:4px 10px}
.records .audit-controls{display:flex;justify-content:space-between;gap:9px;margin-bottom:10px}
.records .sample-search{min-width:160px;flex:1;background:var(--surface);padding:6px 11px}
.audit-filters{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
.audit-chip{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:7px;font-size:12px;font-weight:560;background:var(--surface);border:1px solid var(--rule);color:var(--muted)}
.audit-chip[aria-pressed=true]{background:var(--tint);border-color:var(--accent);color:var(--accent);font-weight:680}
.audit-count{font-variant-numeric:tabular-nums;background:var(--soft);border-radius:12px;padding:1px 6px}
.audit-chip[aria-pressed=true] .audit-count{background:var(--accent);color:white}
.audit-chip:disabled{opacity:.55;cursor:default}
.records .audit-chip:focus-visible,.records .sample-search:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.sample-badge.is-missing{background:var(--surface);color:var(--muted);border:1px dashed var(--rule)}
.sample-head,.sample{display:grid;width:100%;grid-template-columns:minmax(0,1fr) minmax(82px,.44fr) 158px 146px;align-items:center;gap:10px;text-align:left}
.sample-head{padding:7px 12px;font-size:11.5px;font-weight:620;color:var(--muted);background:var(--surface);border-radius:7px}
.sample-head span:last-child{text-align:end}
.audit-list{max-height:560px;overflow:auto;margin-top:4px;scrollbar-width:thin}
.sample-item{border-top:1px solid var(--rule);border-left:2.5px solid transparent;transition:background .15s ease}.sample-item:first-child{border-top:none}
.sample-item.is-invalid{border-left-color:var(--warn)}
.sample{padding:10px 12px;font-size:12.5px;overflow-wrap:anywhere}
.sample:hover{background:var(--surface)}
.sample-main{display:flex;flex-direction:column;gap:3px;min-width:0}
.sample-title{font-weight:620;color:var(--text);line-height:1.38}
.sample-id{display:flex;align-items:center;gap:6px;flex-wrap:wrap;overflow-wrap:anywhere}
.journal-inline{display:none}
.sample-dates{font-size:12px;color:var(--muted)}
.sample-actions{display:flex;align-items:center;justify-content:flex-end;gap:5px;flex-wrap:wrap}
.sample-badge{font-size:11.5px;font-weight:680;padding:2px 9px;border-radius:999px;background:var(--tint);color:var(--accent);white-space:nowrap}
.sample-badge.is-pending{background:var(--soft);color:var(--warn)}
.tag-rev{font-size:10px;font-weight:700;padding:1px 6px;border-radius:5px;background:var(--tint);color:var(--accent)}
.tag-src{font-size:10px;font-weight:600;padding:1px 6px;border-radius:5px;background:var(--surface-2);color:var(--muted)}
.mini-btn{padding:4px 8px;font-size:11.5px;border-radius:6px;background:var(--surface)}
.mini-btn[aria-expanded=true]{background:var(--tint);border-color:var(--accent);color:var(--accent);font-weight:620}
.mini-btn.is-primary{color:var(--accent);border-color:var(--tint-border);background:var(--tint)}
.evidence-drawer{padding:11px 16px 13px;background:var(--surface);border-top:1px dashed var(--rule);display:flex;flex-direction:column;gap:9px}
.ev-reason{font-size:12px;font-weight:580;color:var(--warn);background:var(--soft);border:1px solid var(--soft-border);border-radius:7px;padding:6px 10px}
.ev-list{position:relative;padding-left:14px;display:flex;flex-direction:column;gap:7px}
.ev-list::before{content:"";position:absolute;left:3.5px;top:6px;bottom:6px;width:2px;background:var(--rule);border-radius:2px}
.ev-line{position:relative;display:flex;align-items:baseline;gap:8px;font-size:12px;flex-wrap:wrap}
.ev-dot{position:absolute;left:-13.5px;top:5px;width:8px;height:8px;border-radius:50%;background:var(--accent);border:1.5px solid var(--surface)}
.ev-dot[data-kind=revision]{background:var(--accent-3)}
.ev-dot[data-kind=accepted]{background:var(--ok)}
.ev-dot[data-kind=online],.ev-dot[data-kind=published]{background:var(--accent-2)}
.ev-editor{padding-top:9px;border-top:1px dashed var(--rule);display:flex;flex-direction:column;gap:8px}
.ev-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}
.ev-field{display:flex;flex-direction:column;gap:3px;font-size:11px;color:var(--muted)}
.ev-field input{padding:4px 8px;font-size:12px;border-radius:6px;background:var(--paper)}
.ev-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ev-notice{font-size:11.5px;color:var(--danger);margin-right:auto}
.empty-state{padding:28px 12px;text-align:center;color:var(--muted);font-size:12.5px}

.journals{
  position:sticky;top:68px;display:flex;flex-direction:column;
  width:clamp(306px,25vw,395px);min-width:290px;max-width:42vw;
  height:calc(100vh - 88px);max-height:calc(100vh - 88px);
  border:1px solid var(--rule);background:var(--paper);border-radius:12px;
  overflow:hidden;resize:horizontal;container-type:inline-size;box-shadow:var(--shadow-sm);
}
.journal-heading{display:flex;align-items:center;justify-content:flex-start;gap:7px;padding:13px 13px 11px}
.journal-heading h2{font-size:15px;margin:0}
.journal-heading .pill-count{font-size:12px;font-weight:550;padding:0;border:0;background:none;margin-right:auto}
.journal-head-right{display:flex;align-items:center;gap:4px;margin-left:auto}
.choose-many,.valid-toggle{padding:4px 8px;border-radius:6px;border:0;font-size:11.5px;font-weight:580;background:transparent;color:var(--muted)}
.valid-toggle:hover{background:var(--surface-2);color:var(--text)}
.valid-toggle[aria-pressed=true]{background:var(--tint);color:var(--accent)}
.choose-many{color:var(--accent);background:var(--tint)}
.choose-many:hover{background:var(--tint-border)}
.selecting .choose-many{color:#fff;background:var(--accent)}
.find-wrap{position:relative;margin:0 13px 10px}
.find-icon{position:absolute;left:11px;top:50%;transform:translateY(-50%);width:13px;height:13px;color:var(--subtle);pointer-events:none}
.find-journal{width:100%;min-width:0;background:var(--surface);padding:7px 12px 7px 32px;border-radius:8px;font-size:13px}
.library-nav{margin:0 13px 11px;display:grid;grid-template-columns:1.25fr 1fr 1fr;gap:2px;background:var(--surface-2);padding:3px;border-radius:8px}
.library-nav .year-preset{padding:4px 2px;border-radius:6px;border:0;text-align:center}
.library-nav .year-preset[aria-pressed=true]{background:var(--paper);box-shadow:var(--shadow-sm);color:var(--accent)}
.journal-columns,.journal-item .journal-row{display:grid;grid-template-columns:minmax(0,1fr) 60px 62px;align-items:center;gap:4px;text-align:right;padding:9px 15px 9px 27px;margin:0;border:0;border-radius:0}
.journal-columns{color:var(--muted);background:var(--surface);font-size:11px;line-height:1.5;white-space:nowrap;padding-block:6px;border-top:1px solid var(--rule);border-bottom:1px solid var(--rule)}
.sort-col{line-height:16px;padding:2px 0;border:none;border-radius:3px;font-size:11.5px;font-weight:560;background:none;color:var(--muted);white-space:nowrap;text-align:right}
.sort-col:first-child{text-align:left}
.sort-col:hover{color:var(--text);background:none}
.sort-col:not([data-direction=""]){color:var(--accent);font-weight:680}
.sort-col::after{content:attr(data-direction)}
.col-count{display:flex;align-items:center;justify-content:end;gap:2px}
.journal-list{overflow:auto;min-height:0;flex:1;padding:0;position:relative;scrollbar-width:thin}
.publisher-nav{grid-template-columns:1fr 1fr;margin-bottom:8px}
.publisher-nav[hidden]{display:none}
.journal-item{position:relative}
.journal-item.publisher-row .journal-row{background:color-mix(in srgb,var(--publisher-color) 8%,var(--paper));padding-inline-start:30px}
.journal-item.publisher-row .journal-name{font-weight:660;border-inline-start:3px solid var(--publisher-color);padding-inline-start:7px}
.journal-item.publisher-row .journal-row:hover{background:color-mix(in srgb,var(--publisher-color) 15%,var(--paper))}
.journal-item.publisher-child .journal-row{padding-inline-start:40px}
.publisher-child .fav{left:13px}
.publisher-row .publisher-toggle{position:absolute;left:3px;top:50%;transform:translateY(-50%);width:25px;height:29px;padding:0;border:0;background:transparent;color:inherit;font-size:15px}
.publisher-row .publisher-toggle:hover{background:var(--surface-2)}
.publisher-nav button:focus-visible,.publisher-toggle:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.journal-item+.journal-item::before{position:absolute;content:"";left:25px;right:15px;height:1px;background:var(--rule);opacity:.6;pointer-events:none}
.journal-item .journal-row{width:100%;min-height:43px;line-height:1.4;background:transparent}
.journal-item .journal-row:hover{background:var(--surface-2)}
.selecting .journal-row:hover{background:var(--tint)}
.journal-item .journal-name{font:500 13px/1.42 system-ui,"Microsoft YaHei UI",sans-serif;text-align:left;overflow-wrap:break-word;text-wrap:pretty}
.journal-meta{color:var(--muted);font-size:12px;white-space:nowrap}
.ratio-total{color:var(--subtle);margin-left:2px}
.journal-days{font-size:13px;font-weight:640;justify-self:end}
.journal-item .journal-row[aria-pressed=true]{box-shadow:inset 3px 0 var(--accent);background:var(--tint)}
.journal-item .journal-row[aria-pressed=true] .journal-name{font-weight:660;color:var(--accent)}
.journal-item [aria-pressed=true] .journal-days{color:var(--accent);background:var(--paper);padding:1px 7px;border-radius:999px;border:1px solid var(--tint-border)}
.journal-item .journal-row[data-journal=""]{background:var(--surface)}
.journal-item .journal-row[data-journal=""] .journal-name{font-weight:660}
.fav,.pick{position:absolute;top:50%;transform:translateY(-50%);left:4px;z-index:1}
.fav{display:grid;place-items:center;width:21px;height:26px;opacity:0;padding:0;border:none;background:none;color:var(--muted);transition:opacity .15s ease,transform .15s ease,color .15s ease}
.fav:hover,.starred .fav{color:var(--star);background:none}.fav:hover{transform:translateY(-50%) scale(1.15)}.starred .fav svg{fill:currentColor}
.journal-item:hover .fav,.fav:focus-visible,.starred .fav{opacity:1}
.pick{display:none;accent-color:var(--accent)}
.selecting .pick{display:block}.selecting .fav{display:none}
.picked .journal-row{background:var(--tint)}
.load-more{width:calc(100% - 24px);margin:8px 12px;border-radius:8px;background:var(--surface);font-size:12px;color:var(--accent);font-weight:600}

@container(max-width:310px){.journal-columns,.journal-item .journal-row{grid-template-columns:minmax(0,1fr) 58px 54px;gap:3px}}
@container(max-width:760px){.metric{padding:0 12px}.metric-val b{font-size:21px}.right section{padding:13px}.layout{gap:11px}.stages .line{font-size:12px;gap:6px;grid-template-columns:minmax(90px,120px) 1fr minmax(82px,auto)}.distribution .hist-label{font-size:9.5px}}
@container(max-width:745px){.journal-inline{display:block;font-size:11.5px;color:var(--muted)}.sample-head,.sample{grid-template-columns:minmax(0,1fr) 136px 142px}.sample-head span:nth-child(2),.sample>span:nth-child(2){display:none}.sample-dates{font-size:11px}}
@container(max-width:610px){.layout{grid-template-columns:1fr}.kpi{grid-template-columns:1fr 1fr;row-gap:14px}.metric:nth-child(3){border-left:0}.forecast-bar{grid-template-columns:1fr 1fr}.context-bottom .status-bar{display:none}}
@container(max-width:585px){.sample-head,.cmp-head{display:none}.sample,.cmp-row{grid-template-columns:1fr 1fr}.sample-main{grid-column:1/-1}.sample-actions{justify-content:flex-start}.cmp-row .cmp-num{display:none}.cmp-row .cmp-num.is-accent{display:block;text-align:left}}
@media(min-width:871px){header{display:grid;grid-template-columns:1fr auto 1fr}.tools{justify-content:flex-end}}
@media(max-width:1160px){.submission-charts{grid-template-columns:1fr}}
@media(max-width:1100px){main{padding:0 14px 26px}.split{gap:14px}.tools{gap:3px}.tools button{padding-inline:7px}}
@media(max-width:870px){header{gap:6px}.view-tabs{order:3;width:100%}.split{margin-top:10px}.journals{height:calc(100vh - 125px)}}
@media(max-width:740px){.split{grid-template-columns:1fr}.journals{position:static;width:100%;max-width:none;height:280px;resize:none}.quality-grid,.forecast-bar{grid-template-columns:1fr}}
`;
