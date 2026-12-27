export const AUTHOR_STYLE = `
.author-scope-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 13px;border-radius:11px;background:var(--paper);border:1px solid var(--rule);box-shadow:var(--shadow-xs)}
.author-scope-left{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.author-scope-select{padding:4px 10px;font-size:12px;border-radius:8px;max-width:260px}
.author-controls-card{display:flex;flex-direction:column;gap:8px;padding:12px 16px!important}
.author-kpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr));gap:10px}
.author-kpi{position:relative;overflow:hidden;background:var(--paper);border:1px solid var(--rule);border-radius:12px;padding:11px 13px;display:flex;flex-direction:column;gap:3px;box-shadow:var(--shadow-xs)}
.author-kpi:first-child{background:var(--surface);border-color:var(--tint-border)}
.author-kpi:first-child .author-kpi-value{color:var(--accent)}
.author-kpi-label,.author-kpi-sub{font-size:12px;color:var(--muted)}
.author-kpi-value{font-size:22px;font-weight:660;letter-spacing:-.025em;color:var(--text);line-height:1.15}
.author-coverage-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-top:10px}
.author-cov-card{background:var(--surface);border:1px solid var(--rule);border-radius:10px;padding:9px 11px;display:flex;flex-direction:column;gap:4px}
.author-cov-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px}
.author-cov-val{font-weight:700;color:var(--text);font-variant-numeric:tabular-nums}
.author-cov-bar{height:5px;border-radius:999px;background:var(--surface-2);overflow:hidden}
.author-cov-fill{display:block;height:100%;border-radius:999px;background:var(--cov-color,var(--accent))}
.author-cov-meta{font-size:11px;color:var(--muted);line-height:1.4;display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.author-cov-link{border:1px solid var(--soft-border);background:var(--paper);border-radius:999px;padding:1px 8px;font-size:11px;font-weight:600;color:var(--warn)}
.author-cov-link:hover{background:var(--tint);border-color:var(--tint-border);color:var(--accent)}
.author-audit-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 13px;border-radius:10px;background:var(--soft);border:1px solid var(--soft-border)}
.author-audit-left{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.author-audit-pill{border:1px solid var(--soft-border);background:var(--paper);border-radius:999px;padding:3px 10px;font-size:12px;font-weight:600;color:var(--warn)}
.author-audit-pill:hover{background:var(--tint);border-color:var(--tint-border);color:var(--text)}
.author-detail-drawer{border-color:var(--tint-border)!important;background:linear-gradient(180deg,color-mix(in srgb,var(--tint) 42%,var(--paper)),var(--paper))!important}
.author-detail-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--rule)}
.author-detail-id{display:flex;align-items:center;gap:10px;min-width:0;flex:1 1 260px}
.author-detail-avatar{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;font-size:13px;font-weight:660;color:#fff;flex:none}
.author-detail-meta{display:flex;flex-direction:column;gap:4px;min-width:0}
.author-detail-name-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.author-detail-name{font-size:15.5px;font-weight:700;color:var(--text)}
.author-detail-badges{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.author-badge{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:620;border:1px solid var(--rule);background:var(--surface);color:var(--muted)}
.author-country-badge{margin-left:6px}
.author-badge-verified{background:var(--ok-soft);border-color:color-mix(in srgb,var(--ok) 32%,transparent);color:var(--ok)}
.author-badge-warn{background:var(--soft);border-color:var(--soft-border);color:var(--warn)}
.author-badge-btn{cursor:pointer}
.author-badge-btn:hover{background:var(--tint);border-color:var(--tint-border);color:var(--accent)}
.author-detail-grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:14px}
@container(max-width:770px){.author-detail-grid{grid-template-columns:1fr}}
.author-detail-box{background:var(--surface);border:1px solid var(--rule);border-radius:11px;padding:12px 14px;display:flex;flex-direction:column;gap:9px;min-width:0}
.author-detail-box-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.author-detail-box-title{font-size:12.5px;font-weight:660;color:var(--text)}
.author-annual-cols{display:grid;gap:6px;align-items:end;height:132px;padding-top:4px}
.author-year-col{display:flex;flex-direction:column;align-items:center;height:100%;gap:4px;padding:3px 2px;border:1px solid transparent;border-radius:8px;background:transparent;color:inherit}
.author-year-col:hover{background:var(--tint);border-color:var(--tint-border)}
.author-year-val{font-size:12px;font-weight:600;color:var(--text);font-variant-numeric:tabular-nums}
.author-year-track{flex:1;width:100%;display:flex;align-items:flex-end;justify-content:center}
.author-year-stack{width:min(24px,76%);display:flex;flex-direction:column-reverse;border-radius:5px 5px 2px 2px;overflow:hidden;gap:1px}
.author-year-seg{width:100%;min-height:3px}
.author-year-lbl{font-size:10.5px;color:var(--muted);white-space:nowrap}
.author-year-col.is-peak .author-year-val,.author-year-col.is-peak .author-year-lbl{color:var(--accent);font-weight:700}
.author-collab-split{display:flex;flex-direction:column;gap:5px}
.author-collab-bar{height:8px;border-radius:999px;background:var(--surface-2);overflow:hidden;display:flex;gap:1px}
.author-collab-list{display:flex;flex-direction:column;gap:4px}
.author-collab-row{display:grid;grid-template-columns:minmax(90px,140px) 1fr 48px;align-items:center;gap:8px;border:0;background:transparent;padding:3px 6px;border-radius:7px;text-align:left;color:inherit;font-size:12px}
.author-collab-row:hover{background:var(--tint)}
.author-collab-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:540}
.author-collab-track{height:7px;background:var(--surface-2);border-radius:999px;overflow:hidden}
.author-collab-fill{display:block;height:100%;border-radius:999px;background:var(--accent-3)}
.author-cycle-box{padding-top:8px;border-top:1px dashed var(--rule-strong);display:flex;flex-direction:column;gap:6px}
.author-cycle-pills{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px}
.author-vis-grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:14px}
@container(max-width:770px){.author-vis-grid{grid-template-columns:1fr}}
.author-legend{display:flex;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--muted)}
.author-legend-item,.author-name-wrap{display:inline-flex;align-items:center;gap:6px;min-width:0}
.author-dot{width:8px;height:8px;border-radius:3px;display:inline-block}
.author-bars{display:flex;flex-direction:column;gap:4px;margin-top:6px}
.author-bar-head,.author-bar-row{display:grid;grid-template-columns:24px minmax(110px,170px) 1fr 48px 46px;align-items:center;gap:8px}
.author-bar-head{padding:2px 7px 6px;font-size:11px;font-weight:640;color:var(--muted);border-bottom:1px solid var(--rule)}
.author-bar-row{border:1px solid transparent;background:transparent;padding:4px 7px;border-radius:8px;text-align:left;color:inherit}
.author-bar-row:hover,.author-bar-row.is-selected{background:var(--tint);border-color:var(--tint-border)}
.author-corr-col{display:flex;justify-content:flex-end;align-items:center}
.author-rank{font-size:11px;font-weight:700;color:var(--subtle);text-align:center}
.author-rank-1{color:#d97706}.author-rank-2{color:#64748b}.author-rank-3{color:#b45309}
.author-avatar{width:22px;height:22px;border-radius:7px;display:grid;place-items:center;font-size:10px;font-weight:700;color:#fff;flex:none}
.author-bar-name{font-size:12.5px;font-weight:540;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.author-stack-track{height:11px;background:var(--surface-2);border-radius:6px;overflow:hidden;display:flex;gap:1px}
.author-seg{height:100%}.author-seg-first{background:var(--accent)}.author-seg-last{background:var(--accent-3)}.author-seg-co{background:var(--accent-2)}.author-seg-solo{background:var(--subtle)}
.author-bar-count,.author-num{font-size:12px;font-weight:640;text-align:right!important;white-space:nowrap;font-variant-numeric:tabular-nums}
.author-heat-wrap,.author-table-wrap{overflow:auto;margin-top:6px}
.author-heat-table{width:100%;border-collapse:separate;border-spacing:3px;font-size:12px}
.author-heat-table th{font-size:11px;font-weight:640;color:var(--muted);padding:4px 5px;text-align:center;white-space:nowrap}
.author-heat-name-col{text-align:left!important;min-width:130px;max-width:200px}
.author-heat-yr-col{min-width:40px}
.author-heat-td{padding:0;text-align:center}
.author-heat-total-row th,.author-heat-total-row td{border-bottom:1px solid var(--rule-strong);padding-bottom:6px}
.author-heat-total-btn{width:100%;min-width:34px;height:24px;padding:0 4px;border-radius:6px;border:1px solid var(--rule-strong);background:var(--surface);font-size:11px;font-weight:700;color:var(--text)}
.author-heat-total-btn:hover:not(:disabled){background:var(--tint);border-color:var(--tint-border);color:var(--accent)}
.author-heat-author-btn{border:0;background:transparent;padding:3px 6px;border-radius:6px;font-size:12px;font-weight:560;color:var(--text);text-align:left;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}
.author-heat-author-btn:hover,.author-heat-table tr.is-selected .author-heat-author-btn{background:var(--tint);color:var(--accent)}
.author-heat-cell{width:100%;min-width:34px;height:24px;padding:0;border-radius:6px;border:1px solid transparent;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--text);background:var(--surface-2)}
.author-heat-cell[data-level="0"]{opacity:.45}
.author-heat-cell[data-level="1"]{background:color-mix(in srgb,var(--accent) 22%,var(--surface-2))}
.author-heat-cell[data-level="2"]{background:color-mix(in srgb,var(--accent) 44%,var(--surface-2))}
.author-heat-cell[data-level="3"]{background:#4373ad;color:white}
.author-heat-cell[data-level="4"]{background:#20599b;color:white}
.author-heat-cell:hover:not(:disabled){border-color:var(--text);transform:translateY(-1px)}
.author-group-cov{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 11px;border-radius:9px;background:var(--surface);border:1px solid var(--rule);font-size:12px;margin-bottom:8px}
.author-group-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:8px}
.author-net-wrap{margin-top:10px;padding-top:10px;border-top:1px solid var(--rule)}
.author-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.author-table{width:100%;border-collapse:collapse;font-size:12.5px}
.author-table th{position:sticky;top:0;z-index:2;background:var(--paper);border-bottom:1px solid var(--rule-strong);padding:7px 9px;text-align:left;font-weight:640;color:var(--muted);white-space:nowrap}
.author-th-sort{cursor:pointer;user-select:none}
.author-th-sort:hover,.author-th-sort[aria-sort]{color:var(--accent)}
.author-table td{padding:7px 9px;border-bottom:1px solid var(--rule);vertical-align:middle}
.author-table tr:hover td,.author-table tr.is-selected td{background:var(--surface)}
.author-table tr.is-selected td:first-child{box-shadow:inset 3px 0 0 var(--accent)}
.author-role-pills{display:inline-flex;gap:3px;align-items:center}
.author-rpill{padding:1px 5px;border-radius:6px;font-size:11px;font-weight:650;min-width:19px;text-align:center}
.author-rpill-s{background:var(--surface-2);color:var(--muted)}.author-rpill-f{background:var(--tint);color:var(--accent)}.author-rpill-l{background:rgba(139,92,246,.14);color:var(--accent-3)}.author-rpill-c{background:var(--ok-soft);color:var(--accent-2)}.author-rpill-v{background:var(--ok-soft);color:var(--ok)}
.author-journal,.author-journal-col{max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted)}
.author-journal-col{color:var(--text);font-weight:540}
.author-cycle-sub{font-size:10.5px;font-weight:500;color:var(--muted);display:block}
.author-actions{display:inline-flex;align-items:center;flex-wrap:wrap;min-width:0;gap:4px}
.author-detail-grid>:only-child{grid-column:1/-1}
.author-detail-grid:empty{display:none}
.author-detail-head,.author-evidence-sources{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px}
.author-detail-head>*,.author-evidence-sources>*{min-width:0;overflow-wrap:anywhere}
.author-detail-head .author-detail-avatar{flex:none}
.author-identification{border:1px solid var(--rule);background:var(--surface);border-radius:9px;padding:8px 12px;overflow-wrap:anywhere}
.author-identification summary{cursor:pointer;font-size:13px;font-weight:600;color:var(--accent)}
.author-identification[data-status="review"] summary{color:var(--warn)}
.author-identification p{margin:5px 0;color:var(--muted)}
.author-identification .signature{padding:7px 0;border-block-start:1px solid var(--rule);display:flex;flex-wrap:wrap;gap:3px 14px;align-items:baseline}
.author-identification .signature .muted{margin-inline-start:auto}
.author-profile-evidence{display:grid;gap:10px;min-width:0;margin-block:8px 14px;font-size:13px;line-height:1.5}
.author-evidence-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(290px,100%),1fr));gap:10px}
.author-evidence-panel{min-width:0;border:1px solid var(--rule);border-radius:10px;padding:12px 14px;background:var(--paper)}
.author-profile-evidence .author-detail-box-title{display:block;margin-block-end:6px;color:var(--text);font-size:13px}
.author-profile-evidence button{font:inherit;white-space:normal;overflow-wrap:anywhere;text-align:start;cursor:pointer;box-sizing:border-box;border:0;border-radius:4px;background:transparent}
.author-profile-evidence .author-evidence-link{color:var(--accent);font-weight:600;padding:2px 0}
.author-profile-evidence .is-warning,.author-evidence-warning{color:var(--warn)}
.author-profile-evidence .author-evidence-record{display:block;width:100%;min-width:0;color:var(--text);padding:8px 3px;border-block-start:1px solid var(--rule)}
.author-profile-evidence .author-evidence-record span{display:block;font-size:12px;line-height:1.5;margin-block-start:1px}
.author-profile-evidence .author-evidence-record:hover{background:var(--tint);color:var(--accent)}
.author-profile-evidence .author-evidence-link:hover{text-decoration:underline;text-underline-offset:3px}
.author-coverage summary{font-size:13px;color:var(--muted);cursor:pointer;padding-block:4px;line-height:1.55;overflow-wrap:anywhere}
.author-coverage summary:hover,.author-coverage[open] summary{color:var(--text)}
.author-coverage summary:focus-visible,.author-profile-evidence button:focus-visible,.coauthor-th-sort:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.author-annual-cols{overflow-x:auto;overflow-y:hidden;min-width:0}
@container(max-width:630px){.author-detail-head{align-items:flex-start}.author-evidence-panel{padding:10px}.author-coverage-grid{grid-template-columns:minmax(0,1fr)}}
.author-view-btn{padding:3px 7px;font-size:12px;border-radius:7px}
.author-view-primary{background:var(--tint);border-color:var(--tint-border);color:var(--accent);font-weight:600}
.author-empty-box{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 12px;border-radius:10px;background:var(--surface);border:1px solid var(--rule);margin-top:8px}
.author-team-box{margin-top:12px;overflow-wrap:anywhere}
.author-team-note{font-size:12px;line-height:1.5}
.author-team-meta{gap:6px}
.author-team-group{border:1px solid var(--rule);border-radius:10px;background:var(--paper);padding:8px 11px}
.author-team-summary{display:flex;align-items:center;gap:8px;flex-wrap:wrap;cursor:pointer;list-style:none}
.author-team-body{display:flex;flex-direction:column;gap:10px;margin-top:10px;padding-top:9px;border-top:1px solid var(--rule)}
.author-team-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:12px}
@container(max-width:770px){.author-team-grid{grid-template-columns:1fr}}
.author-team-pane{background:var(--surface);border:1px solid var(--rule);border-radius:9px;padding:10px 12px;display:flex;flex-direction:column;gap:8px;min-width:0}
.author-team-list{display:flex;flex-direction:column;gap:6px}
.author-team-row{display:flex;flex-direction:column;align-items:stretch;gap:4px;padding:7px 9px;border-radius:8px;border:1px solid var(--rule);background:var(--paper);text-align:start;color:inherit;white-space:normal;height:auto}
.author-team-row:hover{background:var(--tint);border-color:var(--tint-border)}
.author-team-row-top{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;font-size:12px}
.author-team-row-name{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.author-team-row-sub{font-size:12px;color:var(--muted);line-height:1.45}
.author-team-shift{display:flex;flex-direction:column;gap:3px;padding:7px 9px;border-radius:8px;background:var(--paper);border:1px dashed var(--rule-strong);font-size:12px}
.author-team-tags{display:flex;flex-wrap:wrap;gap:4px}
.author-team-chip{padding:1px 7px;border-radius:999px;font-size:11px;background:var(--surface-2);color:var(--text);border:1px solid var(--rule)}
.author-team-chip-new{background:var(--tint);border-color:var(--tint-border);color:var(--accent);font-weight:600}
`;

export const COAUTHOR_STYLE = `
.coauthor-kpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr));gap:10px}
.coauthor-kpi{position:relative;overflow:hidden;background:var(--paper);border:1px solid var(--rule);border-radius:12px;padding:11px 13px;display:flex;flex-direction:column;gap:3px;box-shadow:var(--shadow-xs)}
.coauthor-kpi::before{content:"";position:absolute;top:0;left:0;right:0;height:3px;background:var(--kpi-color,var(--accent-3))}
.coauthor-kpi-label,.coauthor-kpi-sub{font-size:12px;color:var(--muted)}
.coauthor-kpi-value{font-size:22px;font-weight:660;letter-spacing:-.025em;color:var(--text);line-height:1.15}
.coauthor-vis-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:14px}
@container(max-width:770px){.coauthor-vis-grid{grid-template-columns:1fr}}
.coauthor-net-svg{width:100%;height:auto;max-height:310px;display:block;margin-top:4px}
.coauthor-net-compact{max-height:250px}
.coauthor-net-edge,.coauthor-net-node,.coauthor-net-label{cursor:pointer}
.coauthor-net-edge:focus-visible,.coauthor-net-node:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.coauthor-donut-wrap{display:flex;align-items:center;justify-content:center;gap:18px;flex-wrap:wrap;margin-top:10px}
.coauthor-donut-svg{width:160px;height:160px;flex:none}
.coauthor-donut-legend{display:flex;flex-direction:column;gap:6px;min-width:150px}
.coauthor-legend-row,.coauthor-legend-left{display:flex;align-items:center;gap:6px;font-size:12.5px}
.coauthor-legend-row{justify-content:space-between}
.coauthor-dot{width:10px;height:10px;border-radius:3px;display:inline-block;flex:none}
.coauthor-compare-strip{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:12px;padding:8px 11px;border-radius:9px;background:var(--surface);border:1px solid var(--rule);font-size:12px}
.coauthor-speed{padding:1px 6px;border-radius:999px;font-size:11px;font-weight:600}
.coauthor-speed-fast{background:var(--ok-soft);color:var(--ok)}.coauthor-speed-mid{background:var(--tint);color:var(--accent)}.coauthor-speed-slow{background:var(--soft);color:var(--warn)}
.coauthor-clusters{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:9px;margin-top:6px}
.coauthor-cluster{border:1px solid var(--rule);border-radius:11px;background:var(--surface);padding:10px 12px;text-align:left;display:flex;flex-direction:column;gap:6px;color:inherit}
.coauthor-cluster:hover{background:var(--tint);border-color:var(--tint-border)}
.coauthor-cluster-top,.coauthor-cluster-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%}
.coauthor-cluster-badge{padding:2px 8px;border-radius:999px;font-size:12px;font-weight:600;background:rgba(139,92,246,.14);color:var(--accent-3)}
.coauthor-member-chips{display:flex;flex-wrap:wrap;gap:4px}
.coauthor-mchip{padding:2px 7px;border-radius:6px;font-size:11px;background:var(--paper);border:1px solid var(--rule);color:var(--text)}
.coauthor-toolbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:8px}
.coauthor-toolbar-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.coauthor-tags{display:flex;gap:4px;flex-wrap:wrap;margin-top:3px}
.coauthor-tag{padding:1px 6px;border-radius:999px;font-size:10.5px;background:var(--surface-2);color:var(--muted)}
.coauthor-table-wrap{overflow:auto;margin-top:10px}
.coauthor-table{width:100%;border-collapse:collapse;font-size:12.5px}
.coauthor-table th{position:sticky;top:0;z-index:2;background:var(--paper);border-bottom:1px solid var(--rule-strong);padding:8px 10px;text-align:left;font-weight:640;color:var(--muted);white-space:nowrap}
.coauthor-th-sort{cursor:pointer;user-select:none}
.coauthor-th-sort:hover,.coauthor-th-sort[aria-sort]{color:var(--accent)}
.coauthor-table td{padding:8px 10px;border-bottom:1px solid var(--rule);vertical-align:middle}
.coauthor-table tr:hover td{background:var(--surface)}
.coauthor-num{text-align:right!important;font-variant-numeric:tabular-nums;white-space:nowrap}
.coauthor-sub{font-size:10.5px;color:var(--muted);display:block}
.coauthor-journal{max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted)}
.coauthor-view-btn{padding:3px 9px;font-size:12px;border-radius:7px;background:var(--tint);border-color:var(--tint-border);color:var(--accent);font-weight:600}
`;
