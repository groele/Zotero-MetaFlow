// A lower-cased, punctuation-free title cannot tell a phase, charge or element
// apart. Only inspect these signals when either title may contain one.
const SCIENTIFIC_SIGNAL = /[′’⁺⁻+−₀₁₂₃₄₅₆₇₈₉]|<su[bp]\b|&(?:prime|minus|#)|\d[-‐‑–]|[123][thr]['\s]*[-‐‑–]|\bco\b|[a-z]{2}\d/i;
const MARKUP = /<(?:sub|sup|i|em|b|strong|span|nc)\b/i;
const UNICODE_SUB_OR_SUP = /[₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/;
const PHASE = /(?:^|[^a-z0-9])([123][thr])(?:\s*([′'’]))?(?:\s*[-‐‑–]\s*|\s+)([a-z]+\d[a-z0-9]*)/gi;
const CHARGE = /(?:^|[^a-zA-Z0-9])([A-Z][a-z]?)(\d{0,2})([+−-])(?=$|[^a-zA-Z0-9])/g;
const CASE_PAIR = /(?:^|[^a-zA-Z])(Co|CO)(?=$|[^a-zA-Z])/g;
const FORMULA = /(?:^|[^a-zA-Z0-9])([A-Z][a-z]?\d{0,3}(?:[A-Z][a-z]?\d{0,3}){1,8})(?=$|[^a-zA-Z0-9])/g;

function plainTitle(value: string): string {
  return value.replace(/<(?:[\w-]+:)?(sub|sup)\b[^>]*>([^<]*)<\/(?:[\w-]+:)?\1>/gi, (_, tag, content: string) => content.trim())
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:prime|#8242|#x2032);/gi, "′")
    .replace(/&(?:minus|#8722|#x2212);/gi, "−")
    .normalize("NFKC");
}

function signals(title: string) {
  const plain = plainTitle(title);
  const phases = Array.from(plain.matchAll(PHASE), m => [m[3].toLowerCase(), m[1].toLowerCase() + (m[2] ? "′" : "")] as const);
  const charges = Array.from(plain.matchAll(CHARGE), m => [m[1], m[2] + (m[3] === "+" ? "+" : "-")] as const);
  const cases = Array.from(plain.matchAll(CASE_PAIR), m => m[1]);
  const formulas = Array.from(plain.matchAll(FORMULA), m => m[1]).filter(x => /\d/.test(x));
  return { phases, charges, cases, formulas };
}

function conflict(a: readonly (readonly [string, string])[], b: readonly (readonly [string, string])[]) {
  if (!a.length || !b.length)
    return false;
  const lhs = new Set(a.map(([name]) => name));
  const rhs = new Set(b.map(([name]) => name));
  const left = a.filter(([name]) => rhs.has(name));
  const right = b.filter(([name]) => lhs.has(name));
  return left.length !== right.length || left.some(([name, value], i) => name !== right[i][0] || value !== right[i][1]);
}

/** A conflict vetoes an automatic match. Absence of a conflict is not proof of identity. */
export function hasScientificTitleConflict(a: string, b: string): boolean {
  if (!a || !b || a === b || (!SCIENTIFIC_SIGNAL.test(a) && !SCIENTIFIC_SIGNAL.test(b)))
    return false;
  const left = signals(a);
  const right = signals(b);
  if (conflict(left.phases, right.phases) || conflict(left.charges, right.charges))
    return true;
  if (left.cases.length && right.cases.length && left.cases.join("/") !== right.cases.join("/"))
    return true;
  if (!left.formulas.length || !right.formulas.length)
    return false;
  const lhs = new Set(left.formulas);
  const rhs = new Set(right.formulas);
  return left.formulas.some(x => !rhs.has(x)) && right.formulas.some(x => !lhs.has(x));
}

/** Guard against replacing local typesetting with a flattened export of the same title. */
export function wouldFlattenTitle(before: string, after: string): boolean {
  return Boolean(before && after && before !== after
    && !MARKUP.test(after) && (MARKUP.test(before) || (UNICODE_SUB_OR_SUP.test(before) && !UNICODE_SUB_OR_SUP.test(after)))
    && plainTitle(before).toLowerCase() === plainTitle(after).toLowerCase());
}
