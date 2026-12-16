/**
 * Academic Journal & Index Systems Unified Facade
 * 集中归口与聚合导出所有学术期刊数据库、排名索引、指标查询与卡片分享能力。
 */

// 1. EasyScholar 学术指标与 61 项权威分区系统
export * from "../../services/journals/easyscholar";

// 2. 学科核心数据库（ESI 与 Nature Index）
export * from "../../services/journals/esi";
// 4. ISO 4 期刊缩写推断与本地反查
export * from "../../services/journals/journal-abbreviation";

export * from "../../services/journals/journal-abbreviation-iso";

// 3. 期刊卡片分享与绘图系统
export * from "../../services/journals/journal-card-share";
export * from "../../services/journals/journal-column-sort";

export * from "../../services/journals/journal-database-error";
// 6. 期刊数据库存储与自定义数据集
export * from "../../services/journals/journal-database-file";
export * from "../../services/journals/journal-datasets";
export * from "../../services/journals/journal-feedback";
// 5. 期刊详情与洞察数据流（Journal Insights & Presentation）
export * from "../../services/journals/journal-insights";
export * from "../../services/journals/journal-insights-presentation";
export * from "../../services/journals/journal-permissions";

export * from "../../services/journals/journal-ranking-index";
export * from "../../services/journals/journal-ranking-rows";
export * from "../../services/journals/journal-source";
export * from "../../services/journals/nature-index";
export * from "../../services/journals/supplemental-journals";
