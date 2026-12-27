// A Zotero tab may occupy just part of a wide window. Adapt to the tab and
// the resizable results column independently, including when the rail is hidden.
export const statisticsLayout = `
main{--side-start:72px}
main [hidden]{display:none!important}
header{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr)}
.journal-rail-toggle span{display:none}
.identity,.tools,.filters,.context-bottom,.card-head,.card-head-left{min-width:0}
.tools{justify-content:flex-end}
header .tools button,.tools summary{font-size:13px}
.tools .export-list button{white-space:normal;overflow-wrap:anywhere}
.view-tab:focus-visible{outline-offset:-3px}
.journals{border-radius:11px;box-shadow:var(--shadow-xs)}
.journal-heading{flex-wrap:wrap}
.journal-heading :is(.valid-toggle,.choose-many),.journal-columns,.year-preset,.status-bar,.q-pct{font-size:12px}
.journal-item .journal-row{min-height:41px}
.context-bottom .status-bar{max-width:100%;overflow-wrap:anywhere}
.right .card-head{align-items:baseline;row-gap:5px}
.card-head h2{font-size:15px;font-weight:640}
.metric .muted,.metric-sub,.fc-item span,.q-label{font-size:12.5px}
.metric-val{flex-wrap:wrap}
.metric-sub{line-height:1.5}
:where(.current-wrap,.card-head,.right section,.forecast-bar,.metric){overflow-wrap:anywhere}
:is(main,.right) :is(select,input){min-width:0}
.right section{scroll-margin-block-start:calc(var(--side-start) + 8px)}
:is(.hist-col,.q-tile,.journal-row,.view-tab,summary,.sample,[role=button]):focus-visible{
  outline:2px solid var(--accent);outline-offset:-2px
}
@container mf-frame (max-width:1240px){
  main{padding:0 16px 32px}
  .split{gap:15px}
  header{grid-template-columns:auto minmax(0,1fr) auto;gap:8px}
  .view-tabs{justify-content:center}
  .view-tabs .view-tab{font-size:13px;padding-inline:9px}
  .tools{gap:2px}
  header .tools button,.tools summary{padding-inline:7px}
}
@container mf-frame (max-width:1100px){
  main{--side-start:105px}
  header{grid-template-columns:minmax(0,1fr) auto;padding-top:9px;gap:5px}
  .view-tabs{order:3;grid-column:1/-1;justify-content:flex-start;column-gap:10px}
  .view-tabs .view-tab{font-size:14px}
  .split{margin-top:12px}
}
@container mf-frame (max-width:810px){
  .split{grid-template-columns:minmax(0,1fr);gap:14px}
  .journals{position:static;width:100%!important;max-width:100%;min-width:0;max-height:none;height:265px;resize:none}
  .journal-heading{padding-block:9px 6px}
  .view-tabs{column-gap:4px}
  .view-tabs .view-tab{padding-inline:8px}
  .identity{gap:6px}
  .identity .mark{display:none}
  .identity .journal-rail-toggle{gap:5px;align-items:center;background:var(--paper);border:1px solid var(--rule-strong);color:var(--accent);padding:5px 8px}
  .journal-rail-toggle span{display:inline;font-size:12px;font-weight:600}
  .identity h1{font-size:14px}
}
@container mf-frame (max-width:610px){
  main{padding:0 12px 30px;--side-start:0px}
  header{display:flex;position:relative;padding-top:8px}
  .view-tabs{flex-basis:100%;gap:2px}
  .view-tabs .view-tab{font-size:13px;padding-inline:6px;flex:1 1 auto}
  .view-tabs .view-tab-sep{display:none}
  .tools{margin-inline-start:auto}
  .tools .btn-icon{display:none}
  .tools .export-list{max-width:80cqi}
  .filters{max-width:100%;flex-wrap:wrap}
  .current{font-size:18px}
  .year-preset{padding-inline:7px}
  .context-bar{gap:6px}
}
@container mf-frame (max-width:450px){
  .identity h1{display:none}
  header .tools button,.tools summary{font-size:12px;padding-inline:6px}
}
@container(max-width:835px){
  .submission-charts{grid-template-columns:minmax(0,1fr);gap:18px}
  .forecast-bar{grid-template-columns:repeat(3,minmax(0,1fr))}
  .forecast-title{grid-column:1/-1}
  .kpi{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:0}
  .metric:nth-child(3){border-left:0}
  .metric:nth-child(n+3){border-top:1px solid var(--rule)}
  .metric{padding:14px 16px}
}
@container(max-width:740px){
  .layout{grid-template-columns:minmax(0,1fr)}
  .distribution .hist-label{font-size:11px}
}
@container(max-width:525px){
  .quality-grid,.forecast-bar{grid-template-columns:minmax(0,1fr)}
  .forecast-bar{padding:13px 14px;gap:9px}
  .fc-item{margin-left:5px;flex-flow:row wrap;align-items:baseline;justify-content:space-between;gap:4px 12px}
  .metric{padding:12px;gap:5px}
  .metric-val b,.metric:first-child .metric-val b{font-size:21px}
  .metric .muted,.metric-sub{font-size:12px}
  .metric-val{white-space:normal}
  .right .card-head{margin-bottom:10px}
  .analysis-subcard{padding:12px}
  .interval-head,.interval{padding-inline:4px;grid-template-columns:minmax(72px,1fr) minmax(34px,1fr) auto auto;gap:6px}
  .interval-name{white-space:normal}
  .distribution .hist-cols{gap:2px}
  .distribution .hist-label{font-size:10px;white-space:normal}
  .distribution .hist-col{text-align:center}
  .year-presets{row-gap:4px}
}
@media(forced-colors:active){
  .view-tab[aria-pressed=true],.journal-row[aria-pressed=true],.year-preset[aria-pressed=true]{outline:2px solid Highlight;outline-offset:-2px}
  .hist-bar,.kpi-bar-fill,.rail span,.comp-bar span{background:CanvasText!important}
}
`;
