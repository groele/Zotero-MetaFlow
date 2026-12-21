import type { ResearchTeamAnnualTopic, ResearchTeamPaperEvidence, ResearchTeamTopicShift, ResearchTeamTopicTerm } from "./research-team-types";

const EN_STOPWORDS = new Set(
  "with from using based into their that this between through under over via and the for are its was were can how non per new high low two one study studies analysis effect effects properties property investigation approach method methods model models system systems review paper performance application applications behavior mechanism characterization synthesis evaluation comparison development influence impact role towards toward".split(" "),
);
const ZH_STOPWORDS = new Set(
  "基于 研究 分析 综述 探讨 进展 影响 机制 性能 应用 制备 表征 方法 系统 模型 设计 优化 评估 对比 及其 以及 中的 下的 与其 用于 针对 面向 一种 新型 高效 问题 过程 结果 条件 特点 特性 特征 规律 实验 理论 模拟 仿真 预测 检测 识别 技术 策略".split(" "),
);
const ZH_PARTICLE_SPLIT_RE = /[的与和及在中对为于了下上从向用以之其等性]+/g;
const HAN_RUN_RE = /\p{Script=Han}{2,}/gu;
const NON_HAN_WORD_RE = /[\p{L}\p{N}]+(?:[-‐][\p{L}\p{N}]+)*/gu;
const HAS_LETTER_RE = /\p{L}/u;
const KEEP_SHORT_TOKEN_RE = /^[A-Z0-9]{2}$/;
const PRESERVE_CASE_RE = /\d|[A-Z].*[A-Z]/;

const ZH_SEGMENTER: { segment: (input: string) => Iterable<{ segment: string; isWordLike?: boolean }> } | null = (() => {
  const IntlAny = globalThis.Intl as {
    Segmenter?: new (locale: string, opts: { granularity: string }) => {
      segment: (input: string) => Iterable<{ segment: string; isWordLike?: boolean }>;
    };
  } | undefined;
  if (typeof IntlAny?.Segmenter !== "function")
    return null;
  try {
    return new IntlAny.Segmenter("zh-CN", { granularity: "word" });
  }
  catch {
    return null;
  }
})();

export function extractTitleTerms(title: string): string[] {
  const normalized = String(title || "").normalize("NFKC").trim();
  if (!normalized)
    return [];
  const out = new Set<string>();
  for (const run of normalized.match(HAN_RUN_RE) ?? []) {
    if (ZH_SEGMENTER) {
      for (const part of ZH_SEGMENTER.segment(run)) {
        const word = part.isWordLike ? part.segment.trim() : "";
        if (word.length >= 2 && word.length <= 12 && !ZH_STOPWORDS.has(word))
          out.add(word);
      }
    }
    else {
      for (const chunk of run.split(ZH_PARTICLE_SPLIT_RE)) {
        const word = chunk.trim();
        if (word.length >= 2 && word.length <= 8 && !ZH_STOPWORDS.has(word))
          out.add(word);
      }
    }
  }
  for (const word of normalized.replace(HAN_RUN_RE, " ").match(NON_HAN_WORD_RE) ?? []) {
    if (word.length < 2 || word.length > 32 || !HAS_LETTER_RE.test(word))
      continue;
    const lower = word.toLowerCase();
    if (EN_STOPWORDS.has(lower) || (word.length === 2 && !KEEP_SHORT_TOKEN_RE.test(word)))
      continue;
    out.add(PRESERVE_CASE_RE.test(word) ? word : lower);
  }
  return [...out];
}

export function summarizeAnnualTopicsAndShift(byYear: ReadonlyMap<string, ResearchTeamPaperEvidence[]>): {
  annual: ResearchTeamAnnualTopic[];
  topicShift: ResearchTeamTopicShift | null;
} {
  const seenTermsBefore = new Set<string>();
  const seenPeersBefore = new Set<string>();
  const termYearCounts = new Map<string, { years: number; papers: number }>();
  let priorTitledYears = 0;

  const annual: ResearchTeamAnnualTopic[] = [...byYear.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([year, papers]) => {
    const counts = new Map<string, number>();
    const yearPeers = new Set<string>();
    const yearAffs = new Map<string, string>();
    let titledPaperCount = 0;
    for (const paper of papers) {
      for (const aff of paper.affiliations) yearAffs.set(aff.toLowerCase(), aff);
      for (const peer of paper.peers) yearPeers.add(peer.key);
      const docTerms = extractTitleTerms(paper.title);
      if (docTerms.length)
        titledPaperCount++;
      for (const term of docTerms) counts.set(term, (counts.get(term) ?? 0) + 1);
    }
    const terms: ResearchTeamTopicTerm[] = [...counts.entries()]
      .sort(([a, n], [b, m]) => m - n || a.localeCompare(b))
      .slice(0, 5)
      .map(([term, count]) => ({ term, count }));
    const emergingTerms = priorTitledYears > 0 ? terms.filter(x => !seenTermsBefore.has(x.term)).map(x => x.term) : [];
    const continuingTerms = priorTitledYears > 0 ? terms.filter(x => seenTermsBefore.has(x.term)).map(x => x.term) : [];
    const returningCollaboratorCount = [...yearPeers].filter(k => seenPeersBefore.has(k)).length;
    for (const [term, count] of counts) {
      const prev = termYearCounts.get(term) ?? { years: 0, papers: 0 };
      prev.years++;
      prev.papers += count;
      termYearCounts.set(term, prev);
      seenTermsBefore.add(term);
    }
    if (titledPaperCount > 0)
      priorTitledYears++;
    for (const peerKey of yearPeers) seenPeersBefore.add(peerKey);
    return {
      year,
      paperCount: papers.length,
      titledPaperCount,
      collaboratorCount: yearPeers.size,
      returningCollaboratorCount,
      terms,
      emergingTerms,
      continuingTerms,
      affiliations: [...yearAffs.values()],
      itemKeys: papers.map(p => p.itemKey),
    };
  });

  const titledAnnual = annual.filter(a => a.terms.length > 0);
  if (titledAnnual.length < 2)
    return { annual, topicShift: null };
  const latest = titledAnnual[titledAnnual.length - 1];
  const latestSet = new Set(latest.terms.map(x => x.term));
  const earlierCounts = new Map<string, number>();
  for (const row of titledAnnual.slice(0, -1)) {
    for (const { term, count } of row.terms)
      earlierCounts.set(term, (earlierCounts.get(term) ?? 0) + count);
  }
  const stableTerms = [...termYearCounts.entries()]
    .filter(([, v]) => v.years >= 2)
    .sort((a, b) => b[1].years - a[1].years || b[1].papers - a[1].papers || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([term, v]) => ({ term, years: v.years, papers: v.papers }));
  const earlierOnlyTerms = [...earlierCounts.entries()]
    .filter(([term]) => !latestSet.has(term))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 4)
    .map(([term]) => term);
  return {
    annual,
    topicShift: {
      comparedYears: titledAnnual.length,
      stableTerms,
      recentEmergingTerms: latest.emergingTerms.slice(0, 4),
      earlierOnlyTerms,
    },
  };
}
