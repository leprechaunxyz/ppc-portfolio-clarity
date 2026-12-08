import newsCore from "../lib/news-core.cjs";
const { normalizeSymbol, resolveCompanies, normalizeFilings, parseNewsRss } = newsCore;
const SEC_HEADERS = { "user-agent": process.env.SEC_USER_AGENT || "PPC Portfolio Clarity research contact support@ppc.example", "accept-encoding": "gzip, deflate" };
async function loadSecFilings(companies) {
  const results = await Promise.all(companies.map(async (company) => {
    const cik = String(company.cik_str).padStart(10, "0");
    const response = await fetch("https://data.sec.gov/submissions/CIK" + cik + ".json", { headers: SEC_HEADERS });
    if (!response.ok) throw new Error("SEC submissions returned HTTP " + response.status + " for " + company.ticker);
    return normalizeFilings(await response.json(), company);
  }));
  return results.flat().sort((a,b) => b.filedAt.localeCompare(a.filedAt)).slice(0, 60);
}
function normalizeNewsFailure(result) {
  const message = String(result?.reason?.message || "");
  const status = message.match(/\bHTTP\s+(\d{3})\b/i);
  if (status) return "http_" + status[1];
  if (/timeout|timed out|abort/i.test(message)) return "timeout";
  return "network_error";
}
async function loadNewsDiscovery(companies, symbols, query) {
  const searches = companies.length
    ? companies.flatMap((company) => [
        { symbol: company.ticker, query: '"' + company.title + '"' },
        { symbol: company.ticker, query: String(company.ticker) },
      ])
    : (symbols.length ? symbols : [query]).flatMap((symbol) => [
        { symbol, query: String(symbol) },
        { symbol, query: '"' + String(symbol) + '"' },
      ]);
  const unique = [...new Map(searches.map((item) => [item.query.toLowerCase(), item])).values()].slice(0, 8);
  const batches = await Promise.allSettled(unique.map(async (search) => {
    const params = new URLSearchParams({ q: search.query, hl: "en-US", gl: "US", ceid: "US:en" });
    const url = "https://news.google.com/rss/search?" + params.toString();
    const headers = { "user-agent": "PPC Portfolio Clarity/1.0 (+research discovery)", accept: "application/rss+xml, application/xml, text/xml" };
    let response = await fetch(url, { headers });
    // Google News occasionally returns transient 503s to edge egress; retry once, without hiding persistent failures.
    if (response.status === 503) {
      await new Promise((resolve) => setTimeout(resolve, 750));
      response = await fetch(url, { headers });
    }
    if (!response.ok) throw new Error("News RSS returned HTTP " + response.status);
    return parseNewsRss(await response.text(), search.symbol, 12);
  }));
  const items = batches.flatMap((result) => result.status === "fulfilled" ? result.value : []);
  const deduped = [...new Map(items.map((item) => [item.url, item])).values()];
  const failureCodes = batches.filter((result) => result.status === "rejected").map(normalizeNewsFailure);
  return { items: deduped.sort((a,b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 60), failures: failureCodes.length, failureCodes };
}
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  // Normalize query access across Node/Vercel and edge-compatible request adapters.
  const requestUrl = new URL(req.url || "/", "https://ppc.local");
  const queryValue = (key) => {
    const supplied = req.query && typeof req.query === "object" ? req.query[key] : undefined;
    if (Array.isArray(supplied)) return supplied[0] ?? "";
    if (supplied !== undefined && supplied !== null) return String(supplied);
    return requestUrl.searchParams.get(key) || "";
  };
  const symbols = String(queryValue("symbols")).split(",").map((v) => v.trim()).filter(Boolean).slice(0, 8);
  const query = String(queryValue("q")).trim().slice(0, 120);
  if (!symbols.length && !query) return res.status(200).json({ items: [], filings: [], fetchedAt: new Date().toISOString(), source: "SEC EDGAR + Google News RSS", diagnostics: { symbolsRequested: 0, companiesMatched: 0 } });
  try {
    let companies = [], registryError = null;
    try {
      const registryResponse = await fetch("https://www.sec.gov/files/company_tickers.json", { headers: SEC_HEADERS });
      if (!registryResponse.ok) throw new Error("SEC ticker directory returned HTTP " + registryResponse.status);
      companies = resolveCompanies(await registryResponse.json(), symbols, query);
    } catch (error) {
      // SEC outages must not prevent independent publisher-news discovery.
      registryError = error?.message || "SEC ticker directory unavailable";
    }
    const secTask = companies.length ? loadSecFilings(companies) : Promise.resolve([]);
    const [sec, news] = await Promise.allSettled([secTask, loadNewsDiscovery(companies, symbols.map(normalizeSymbol), query)]);
    const filings = sec.status === "fulfilled" ? sec.value : [];
    const items = news.status === "fulfilled" ? news.value.items : [];
    const secError = registryError || (sec.status === "rejected" ? sec.reason?.message || "SEC unavailable" : null);
    const newsFailures = news.status === "fulfilled" ? news.value.failures : 1;
    return res.status(200).json({
      items, filings, fetchedAt: new Date().toISOString(), source: "SEC EDGAR + Google News RSS",
      diagnostics: { symbolsRequested: symbols.length, companiesMatched: companies.length, secFailures: secError ? 1 : 0, secError, newsSearchFailures: newsFailures, newsFailureCodes: news.status === "fulfilled" ? news.value.failureCodes : ["network_error"], newsDiscoveryAvailable: news.status === "fulfilled" && newsFailures < Math.max(1, companies.length || symbols.length) },
      note: "SEC records are primary-source filings. News RSS results are discovery leads; verify claims against the linked publisher source.",
      partial: Boolean(secError || newsFailures),
    });
  } catch (error) {
    return res.status(502).json({ items: [], filings: [], fetchedAt: new Date().toISOString(), error: "Research sources are temporarily unavailable", detail: error.message });
  }
}
