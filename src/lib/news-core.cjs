const FORMS = new Set(["10-K","10-Q","8-K","20-F","6-K","S-1","S-3","DEF 14A"]);
function normalizeSymbol(value) { return String(value || "").trim().toUpperCase().replace(/\.\w+$/, "").replace(/C$/, ""); }
function resolveCompanies(registry, symbols, query) {
  const entries = Object.values(registry || {}).filter((entry) => entry && entry.cik_str && entry.ticker);
  const wanted = new Set((symbols || []).map(normalizeSymbol).filter(Boolean));
  if (query) {
    const q = String(query).trim().toLowerCase();
    const exact = entries.filter((entry) => String(entry.ticker).toLowerCase() === q || String(entry.title || "").toLowerCase() === q);
    const escaped = q.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\const partial = exact.length ? exact : entries.filter((entry) => String(entry.title || "").toLowerCase().includes(q) || String(entry.ticker).toLowerCase().includes(q));");
    const phrase = new RegExp("(^|[^a-z0-9])" + escaped + "($|[^a-z0-9])", "i");
    const partial = exact.length ? exact : entries.filter((entry) => phrase.test(String(entry.title || "")) || String(entry.ticker).toLowerCase() === q);
    for (const entry of partial.slice(0, 8)) wanted.add(normalizeSymbol(entry.ticker));
  }
  return entries.filter((entry) => wanted.has(normalizeSymbol(entry.ticker))).slice(0, 8);
}
function normalizeFilings(payload, company, limit = 12) {
  const recent = payload?.filings?.recent || {};
  const forms = recent.form || [];
  const results = [];
  for (let i = 0; i < forms.length && results.length < limit; i++) {
    const form = String(forms[i] || "");
    if (!FORMS.has(form)) continue;
    const accession = String(recent.accessionNumber?.[i] || "").replace(/-/g, "");
    const primary = String(recent.primaryDocument?.[i] || "");
    const filedAt = String(recent.filingDate?.[i] || "");
    const cik = String(company.cik_str).padStart(10, "0");
    if (!accession || !/^\d{10}$/.test(cik) || !/^[A-Za-z0-9._-]+$/.test(primary)) continue;
    results.push({
      symbol: normalizeSymbol(company.ticker), company: company.title || company.ticker,
      title: company.title + " filed " + form, form, filedAt,
      url: "https://www.sec.gov/Archives/edgar/data/" + Number(cik) + "/" + accession + "/" + primary,
      source: "SEC EDGAR", sourceType: "official_filing",
    });
  }
  return results;
}
module.exports = { normalizeSymbol, resolveCompanies, normalizeFilings };
