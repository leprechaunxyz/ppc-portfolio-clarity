import newsCore from "../lib/news-core.cjs";
const { normalizeSymbol, resolveCompanies, normalizeFilings, parseNewsRss } = newsCore;
const SEC_HEADERS = { "user-agent": process.env.SEC_USER_AGENT || "PPC Portfolio Clarity research contact support@ppc.example", "accept-encoding": "gzip, deflate" };
async function loadSecFilings(companies) {
  const results = await Promise.all(companies.map(async (company) => {
    const cik = String(company.cik_str).padStart(10, "0");
    const response = await fetch("https://data.sec.gov/submissions/CIK" + cik + ".json", { headers: SEC_HEADERS, signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error("SEC submissions returned HTTP " + response.status + " for " + company.ticker);
    return normalizeFilings(await response.json(), company);
  }));
  return results.flat().sort((a,b) => b.filedAt.localeCompare(a.filedAt)).slice(0, 60);
}
export function hasNewsDiscoveryCoverage(result) {
  const diagnostics = Array.isArray(result?.searchDiagnostics) ? result.searchDiagnostics : [];
  const successful = diagnostics.filter((item) => item?.status === "success").length;
  return diagnostics.length > 0 && successful > 0;
}
function normalizeNewsFailure(result) {
  const message = String(result?.reason?.message || "");
  const status = message.match(/\bHTTP\s+(\d{3})\b/i);
  if (status) return "http_" + status[1];
  if (/timeout|timed out|abort/i.test(message)) return "timeout";
  return "network_error";
}
export async function loadNewsDiscovery(companies, symbols, query, {
  fetchImpl = (...args) => fetch(...args),
  sleep = (milliseconds) => new Promise(resolve => setTimeout(resolve, milliseconds)),
  maxConcurrency = 1,
  now = Date.now(),
  lookbackDays = 30,
} = {}) {
  // One combined company-name/ticker query avoids parallel duplicate requests
  // to Google News RSS, which can trigger upstream throttling for the same issuer.
  const searches = companies.length
    ? companies.map((company) => ({
        symbol: company.ticker,
        query: '"' + company.title + '" OR ' + String(company.ticker),
      }))
    : (symbols.length ? symbols : [query]).map((symbol) => ({
        symbol,
        query: String(symbol),
      }));
  const unique = [...new Map(searches.map((item) => [item.query.toLowerCase(), item])).values()].slice(0, 8);
  const safeLookbackDays = Math.min(30, Math.max(7, Math.floor(Number(lookbackDays) || 30)));
  const suppliedNow = typeof now === "number" ? now : Date.parse(now);
  const nowMs = Number.isFinite(suppliedNow) ? suppliedNow : Date.now();
  const afterDate = new Date(nowMs - safeLookbackDays * 86400000).toISOString().slice(0,10);
  const batches = new Array(unique.length);
  let nextIndex = 0;
  async function runSearch(search) {
    const params = new URLSearchParams({ q: search.query + " after:" + afterDate, hl: "en-US", gl: "US", ceid: "US:en" });
    const url = "https://news.google.com/rss/search?" + params.toString();
    const headers = { "user-agent": "PPC Portfolio Clarity/1.0 (+research discovery)", accept: "application/rss+xml, application/xml, text/xml" };
    let attempts = 0, response;
    const startedAt = Date.now();
    do {
      attempts++;
      response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(10000), cache: "no-store" });
      if (response.status !== 503 || attempts >= 2) break;
      // A single bounded retry is reserved for transient 503s. Never retry a 429.
      await sleep(750);
    } while (attempts < 2);
    if (!response.ok) {
      const error = new Error("News RSS returned HTTP " + response.status);
      error.upstreamStatus = response.status;
      error.attempts = attempts;
      throw error;
    }
    return {
      items: parseNewsRss(await response.text(), search.symbol, 20),
      attempts,
      durationMs: Math.max(0, Date.now() - startedAt),
    };
  }
  async function worker() {
    while (true) {
      const index = nextIndex++;
      if (index >= unique.length) return;
      try {
        batches[index] = { status: "fulfilled", value: await runSearch(unique[index]) };
      } catch (reason) {
        batches[index] = { status: "rejected", reason, attempts: Number(reason?.attempts) || 1 };
      }
    }
  }
  const concurrency = Math.min(unique.length, Math.max(1, Math.min(3, Math.floor(Number(maxConcurrency) || 2))));
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const items = batches.flatMap((result) => result.status === "fulfilled" ? result.value.items : []);
  const deduped = [...new Map(items.map((item) => [item.url, item])).values()];
  const failureCodes = batches.filter((result) => result.status === "rejected").map(normalizeNewsFailure);
  const searchDiagnostics = batches.map((result, index) => ({
    symbol: unique[index].symbol,
    status: result.status === "fulfilled" ? "success" : "failed",
    attempts: result.status === "fulfilled" ? result.value.attempts : result.attempts,
    ...(result.status === "rejected" && result.reason?.upstreamStatus ? { httpStatus: result.reason.upstreamStatus } : {}),
    ...(result.status === "fulfilled" ? { durationMs: result.value.durationMs, items: result.value.items.length } : {}),
  }));
  return {
    items: deduped.sort((a,b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 60),
    failures: failureCodes.length,
    failureCodes,
    searchDiagnostics,
    concurrency,
    lookbackDays: safeLookbackDays,
    afterDate,
  };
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
      const registryResponse = await fetch("https://www.sec.gov/files/company_tickers.json", { headers: SEC_HEADERS, signal: AbortSignal.timeout(10000) });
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
    const partial = Boolean(secError || newsFailures);
    if (partial) res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=120");
    return res.status(200).json({
      items, filings, fetchedAt: new Date().toISOString(), source: "SEC EDGAR + Google News RSS",
      diagnostics: {
        symbolsRequested: symbols.length,
        companiesMatched: companies.length,
        secFailures: secError ? 1 : 0,
        secError,
        newsProvider: "Google News RSS",
        newsLookbackDays: news.status === "fulfilled" ? news.value.lookbackDays : 30,
        newsAfterDate: news.status === "fulfilled" ? news.value.afterDate : null,
        newsSearchFailures: newsFailures,
        newsFailureCodes: news.status === "fulfilled" ? news.value.failureCodes : ["network_error"],
        newsSearches: news.status === "fulfilled" ? news.value.searchDiagnostics : [],
        newsConcurrency: news.status === "fulfilled" ? news.value.concurrency : 0,
        newsDiscoveryAvailable: news.status === "fulfilled" && hasNewsDiscoveryCoverage(news.value),
      },
      newsLookbackDays: news.status === "fulfilled" ? news.value.lookbackDays : 30,
      note: "SEC records are primary-source filings. News RSS results are discovery leads; verify claims against the linked publisher source.",
      partial,
    });
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ items: [], filings: [], fetchedAt: new Date().toISOString(), error: "Research sources are temporarily unavailable", detail: error.message });
  }
}
