const FORMS = new Set(["10-K","10-Q","8-K","20-F","6-K","S-1","S-3","DEF 14A"]);
function normalizeSymbol(value) { return String(value || "").trim().toUpperCase().replace(/\.\w+$/, "").replace(/C$/, ""); }
function resolveCompanies(registry, symbols, query) {
  const entries = Object.values(registry || {}).filter((entry) => entry && entry.cik_str && entry.ticker);
  const wanted = new Set((symbols || []).map(normalizeSymbol).filter(Boolean));
  if (query) {
    const q = String(query).trim().toLowerCase();
    const normalizeCompanyName = (value) => String(value || "").toLowerCase().replace(/\b(incorporated|inc|corporation|corp|company|co|limited|ltd)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
    const exactName = entries.filter((entry) => normalizeCompanyName(entry.title) === normalizeCompanyName(q));
    const exact = entries.filter((entry) => String(entry.ticker).toLowerCase() === q || String(entry.title || "").toLowerCase() === q);
    const normalizeWords = (value) => " " + String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " ";
    const phrase = " " + q.replace(/[^a-z0-9]+/g, " ").trim() + " ";
    const partial = exact.length ? exact : exactName.length ? exactName : entries.filter((entry) => normalizeWords(entry.title).includes(phrase) || String(entry.ticker).toLowerCase() === q);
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
    results.push({ symbol: normalizeSymbol(company.ticker), company: company.title || company.ticker, title: company.title + " filed " + form, form, filedAt, url: "https://www.sec.gov/Archives/edgar/data/" + Number(cik) + "/" + accession + "/" + primary, source: "SEC EDGAR", sourceType: "official_filing" });
  }
  return results;
}
function decodeXml(value) {
  return String(value || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).trim();
}
function tagValue(xml, tag) {
  const source = String(xml || "");
  const closed = source.match(new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "i"));
  if (closed) return decodeXml(closed[1]);
  // RSS 2.0 permits link elements to be serialized as bare text nodes.
  if (String(tag).toLowerCase() === "link") {
    const bare = source.match(/<link(?:\\s[^>]*)?>([^<\\s][^<]*)/i);
    return bare ? decodeXml(bare[1]) : "";
  }
  return "";
}
function parseNewsRss(xml, symbol, limit = 12, provider = "GDELT DOC 2.0") {
  const items = [];
  const blocks = String(xml || "").match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) || [];
  for (const block of blocks) {
    const title = tagValue(block, "title"), rawLink = tagValue(block, "link");
    const publishedAt = tagValue(block, "pubDate"), source = tagValue(block, "source");
    let url;
    try { url = new URL(rawLink); } catch { continue; }
    if (url.protocol !== "https:" || !title || !publishedAt || Number.isNaN(Date.parse(publishedAt))) continue;
    if (items.some((item) => item.url === url.toString())) continue;
    items.push({ symbol: normalizeSymbol(symbol), title, url: url.toString(), publishedAt: new Date(publishedAt).toISOString(), source: source || url.hostname.replace(/^www\./, ""), sourceType: "news_discovery", provider });
    if (items.length >= limit) break;
  }
  return items;
}
module.exports = { normalizeSymbol, resolveCompanies, normalizeFilings, parseNewsRss };
