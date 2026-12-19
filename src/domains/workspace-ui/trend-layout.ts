export interface TrendDatum {
  name: string;
  median: number | null;
  n: number;
  total: number;
}

export interface TrendYearSlot {
  kind: "year";
  year: number;
  datum: TrendDatum;
  weight: number;
  minPx: number;
  startRatio: number;
  endRatio: number;
  centerRatio: number;
}

export interface TrendGapSlot {
  kind: "gap";
  startYear: number;
  endYear: number;
  count: number;
  weight: number;
  minPx: number;
  startRatio: number;
  endRatio: number;
  centerRatio: number;
}

export type TrendSlot = TrendYearSlot | TrendGapSlot;

export interface TrendConnector {
  kind: "solid" | "dashed";
  from: TrendYearSlot;
  to: TrendYearSlot;
  gapCount: number;
}

export interface TrendScale {
  step: number;
  max: number;
  ticks: number[];
}

export interface TrendLayout {
  slots: TrendSlot[];
  yearSlots: TrendYearSlot[];
  connectors: TrendConnector[];
  scale: TrendScale;
  minWidthPx: number;
  collapsedYears: number;
  missingItems: TrendDatum[];
}

export function computeNiceScale(maxValue: number, intervals = 4): TrendScale {
  const safeMax = Math.max(1, maxValue);
  const rawStep = safeMax / intervals;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  let factor = 1;
  if (normalized > 5)
    factor = 10;
  else if (normalized > 4)
    factor = 5;
  else if (normalized > 3)
    factor = 4;
  else if (normalized > 2.5)
    factor = 3;
  else if (normalized > 2)
    factor = 2.5;
  else if (normalized > 1)
    factor = 2;
  const step = Math.max(1, factor * magnitude);
  const max = step * intervals;
  const ticks = Array.from({ length: intervals + 1 }, (_, i) => (intervals - i) * step);
  return { step, max, ticks };
}

export function buildTrendLayout(trends: readonly TrendDatum[]): TrendLayout {
  const valid = trends
    .filter(g => /^\d{4}$/.test(g.name) && g.median !== null && g.n > 0)
    .sort((a, b) => Number(a.name) - Number(b.name));
  const validSet = new Set(valid);
  const missingItems = trends.filter(g => !validSet.has(g));
  const top = Math.max(1, ...valid.map(g => g.median ?? 0));
  const scale = computeNiceScale(top, 4);

  if (valid.length < 2) {
    return {
      slots: [],
      yearSlots: [],
      connectors: [],
      scale,
      minWidthPx: 0,
      collapsedYears: 0,
      missingItems,
    };
  }

  const rawSlots: Array<Omit<TrendYearSlot, "startRatio" | "endRatio" | "centerRatio"> | Omit<TrendGapSlot, "startRatio" | "endRatio" | "centerRatio">> = [];
  let collapsedYears = 0;

  for (let i = 0; i < valid.length; i++) {
    const datum = valid[i];
    const year = Number(datum.name);
    if (i > 0) {
      const prevYear = Number(valid[i - 1].name);
      const gapCount = year - prevYear - 1;
      if (gapCount > 0) {
        collapsedYears += gapCount;
        rawSlots.push({
          kind: "gap",
          startYear: prevYear + 1,
          endYear: year - 1,
          count: gapCount,
          weight: gapCount > 1 ? 0.92 : 0.64,
          minPx: gapCount > 1 ? 76 : 48,
        });
      }
    }
    rawSlots.push({
      kind: "year",
      year,
      datum,
      weight: 1,
      minPx: 72,
    });
  }

  const totalWeight = rawSlots.reduce((sum, s) => sum + s.weight, 0);
  const totalMinPx = rawSlots.reduce((sum, s) => sum + s.minPx, 0);
  let cursor = 0;
  const slots: TrendSlot[] = rawSlots.map((slot) => {
    const startRatio = cursor / totalWeight;
    cursor += slot.weight;
    const endRatio = cursor / totalWeight;
    return {
      ...slot,
      startRatio,
      endRatio,
      centerRatio: (startRatio + endRatio) / 2,
    } as TrendSlot;
  });

  const yearSlots = slots.filter((s): s is TrendYearSlot => s.kind === "year");
  const connectors: TrendConnector[] = [];
  for (let i = 1; i < yearSlots.length; i++) {
    const from = yearSlots[i - 1];
    const to = yearSlots[i];
    const gapCount = to.year - from.year - 1;
    connectors.push({
      kind: gapCount === 0 ? "solid" : "dashed",
      from,
      to,
      gapCount,
    });
  }

  return {
    slots,
    yearSlots,
    connectors,
    scale,
    minWidthPx: totalMinPx + 84,
    collapsedYears,
    missingItems,
  };
}
