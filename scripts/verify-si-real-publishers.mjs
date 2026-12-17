/**
 * Manual live-network verification matrix for Zotero MetaFlow's Supplementary Material (SI) Engine.
 * Run with: node scripts/verify-si-real-publishers.mjs
 */

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const SAMPLES = [
  { publisher: "Nature (Springer CDN)", doi: "10.1038/s41467-024-47136-4" },
  { publisher: "PLOS ONE (PMC + Direct)", doi: "10.1371/journal.pone.0261498" },
  { publisher: "Elsevier (CrossRef PII -> CDN)", doi: "10.1016/j.cell.2023.02.025" },
  { publisher: "Europe PMC OA (ZIP)", doi: "10.1038/s41586-020-2649-2" },
  { publisher: "ACS (WAF/HTML Check)", doi: "10.1021/jacs.3c00001" },
  { publisher: "Wiley (WAF/HTML Check)", doi: "10.1002/adma.202300001" },
];

async function safeFetch(url, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    return await fetch(url, {
      ...opts,
      signal: ctrl.signal,
      headers: { "User-Agent": UA, ...(opts.headers || {}) },
    });
  }
  finally {
    clearTimeout(timer);
  }
}

async function checkSample(sample) {
  const row = {
    publisher: sample.publisher,
    doi: sample.doi,
    pmcid: "-",
    crossrefPii: "-",
    cdnStatus: "-",
    epmcSuppl: "-",
    htmlStatus: "-",
  };

  try {
    const idRes = await safeFetch(`https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/?ids=${encodeURIComponent(sample.doi)}&format=json`);
    if (idRes.ok) {
      const json = await idRes.json();
      row.pmcid = json?.records?.[0]?.pmcid || "-";
    }
  }
  catch {
    row.pmcid = "ERR";
  }

  try {
    const crRes = await safeFetch(`https://api.crossref.org/works/${encodeURIComponent(sample.doi)}`);
    if (crRes.ok) {
      const json = await crRes.json();
      const url = json?.message?.resource?.primary?.URL || json?.message?.URL || "";
      const piiMatch = url.match(/\/pii\/([SB]\d{15,17}[X\d]?)/i);
      if (piiMatch) {
        row.crossrefPii = piiMatch[1];
        const cdnRes = await safeFetch(`https://ars.els-cdn.com/content/image/1-s2.0-${piiMatch[1]}-mmc1.pdf`, { method: "HEAD" });
        row.cdnStatus = `els-cdn:${cdnRes.status}`;
      }
    }
  }
  catch {
    row.crossrefPii = "ERR";
  }

  const springerMatch = sample.doi.match(/^10\.(?:1038|1007|1186)\/s(\d{4,5})-(\d{3})-(\d+)-/i);
  if (springerMatch) {
    const fn = `${springerMatch[1]}_${2000 + Number(springerMatch[2])}_${springerMatch[3]}_MOESM1_ESM.pdf`;
    try {
      const spRes = await safeFetch(`https://static-content.springer.com/esm/art%3A${encodeURIComponent(sample.doi)}/MediaObjects/${encodeURIComponent(fn)}`, { method: "HEAD" });
      row.cdnStatus = `springer-cdn:${spRes.status}`;
    }
    catch {
      row.cdnStatus = "springer-cdn:ERR";
    }
  }

  try {
    const epRes = await safeFetch(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=DOI:%22${encodeURIComponent(sample.doi)}%22&format=json&resultType=core`);
    if (epRes.ok) {
      const json = await epRes.json();
      const first = json?.resultList?.result?.[0];
      row.epmcSuppl = first?.hasSuppl === "Y" ? `Y (${first.pmcid || row.pmcid})` : "N";
    }
  }
  catch {
    row.epmcSuppl = "ERR";
  }

  try {
    const htmlRes = await safeFetch(`https://doi.org/${encodeURI(sample.doi)}`, { redirect: "follow" });
    const text = htmlRes.ok ? (await htmlRes.text()).slice(0, 1024) : "";
    const challenge = /<title[^>]*>\s*(?:client challenge|just a moment|attention required|access denied)/i.test(text);
    row.htmlStatus = challenge ? `${htmlRes.status} (challenge)` : `${htmlRes.status}`;
  }
  catch (err) {
    row.htmlStatus = `ERR (${err?.name || "fetch"})`;
  }

  return row;
}

const results = [];
for (const sample of SAMPLES)
  results.push(await checkSample(sample));

console.table(results);
