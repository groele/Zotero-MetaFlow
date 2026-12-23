// Keep typography intact. A subscript is treated as a digit for lookup only.
const materials = [
  "MoS2",
  "MoSe2",
  "MoTe2",
  "WS2",
  "WSe2",
  "WTe2",
  "ReS2",
  "ReSe2",
  "SnS2",
  "SnSe2",
  "PtSe2",
  "TiSe2",
  "NbSe2",
  "TaS2",
  "TaSe2",
  "CrI3",
  "Fe3GeTe2",
  "Bi2Se3",
  "Bi2Te3",
  "SiO2",
  "Al2O3",
  "TiO2",
  "HfO2",
  "hBN",
  "h-BN",
  "GaAs",
  "GaN",
  "InSe",
  "GaSe",
  "SHG",
  "THG",
  "TRPL",
  "μPL",
  "AFM",
  "STM",
  "XPS",
  "XRD",
  "ARPES",
  "SERS",
  "FTIR",
  "HRTEM",
  "TEM",
  "DFT",
  "TDDFT",
  "FET",
  "CVD",
  "MOCVD",
  "Raman",
];
const digits = "₀₁₂₃₄₅₆₇₈₉";
const key = (s: string) => s.toLowerCase().replace(/[₀₁₂₃₄₅₆₇₈₉]/gu, c => String(digits.indexOf(c)));
const defaults = new Map(materials.map(s => [key(s), s]));
const plainWord = /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u;
let last = "";
let personal = new Map<string, string>();

function personalTerms(source: string) {
  if (source !== last) {
    const next = new Map<string, string>();
    for (const part of source.split(/[,，、;；\n]/u)) {
      const term = part.trim();
      if (term.length >= 2 && term.length <= 80 && plainWord.test(term))
        next.set(key(term), term);
    }
    personal = next;
    last = source;
  }
  return personal;
}

export function restoreResearchTerms(text: string, preset: boolean, source: string) {
  if (!preset && !source.trim())
    return text;
  const custom = personalTerms(source);
  function lookup(word: string) {
    const id = key(word);
    const match = custom.get(id) ?? (preset ? defaults.get(id) : undefined);
    if (!match || word.length !== match.length)
      return word;
    return match.replace(/[0-9₀₁₂₃₄₅₆₇₈₉]/gu, (_, i) => word[i]);
  }
  function compound(word: string) {
    if (custom.has(key(word)) || (preset && defaults.has(key(word))))
      return lookup(word);
    const parts = word.split("-");
    return parts.map((part, i) => {
      const phase = /^([123])([thr])([′'’]?)$/i.exec(part);
      if (preset && phase && defaults.has(key(parts[i + 1] || "")) && /\d/.test(key(parts[i + 1])))
        return part.toUpperCase();
      return lookup(part);
    }).join("-");
  }

  // Leave formatted spans, attributes, URLs and DOIs alone. Only change the letters
  // before a literal numeric subscript, never rewrite the subscript markup.
  return text.replace(/<(i|b|em|strong|span|nc|sup|sub)\b[^>]*>[\s\S]*?<\/\1>|<[^>]*>|(?:https?:\/\/|10\.\d{4,9}\/)\S+|[\p{L}\p{N}_]+(?:[′'’]?-[\p{L}\p{N}_]+)*(?:<sub>\d+<\/sub>)?/giu, (token) => {
    if (token.startsWith("<") || (token.includes("/") && !token.includes("<sub>")))
      return token;
    const sub = /<sub>(\d+)<\/sub>$/.exec(token);
    if (!sub)
      return compound(token);
    const stem = token.slice(0, sub.index);
    return compound(stem + sub[1]).slice(0, stem.length) + sub[0];
  });
}
