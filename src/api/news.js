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
  if (result?.reason?.code === "rate_limited") return "rate_limited";
  if (result?.reason?.code === "invalid_query") return "invalid_query";
  const status = message.match(/\bHTTP\s+(\d{3})\b/i);
  if (status) return "http_" + status[1];
  if (/timeout|timed out|abort/i.test(message)) return "timeout";
  return "network_error";
}
const DEFAULT_NEWS_STATE = { lastRequestAt: 0, queue: Promise.resolve(), cache: new Map() };
export function buildResearchSourceLabel(provider) {
  const normalized = String(provider || "").trim();
  return normalized ? "SEC EDGAR + " + normalized : "SEC EDGAR";
}
function normalizeGdeltCompanyTerm(value) {
  const original = String(value || "").replace(/["“”]/g, "").replace(/\s+/g, " ").trim();
  const withoutLegalSuffix = original
    .replace(/\s+(?:incorporated|inc|corporation|corp|company|co|limited|ltd|plc|llc|lp)\.?$/i, "")
    .replace(/^the\s+/i, "")
    .trim();
  return withoutLegalSuffix || original;
}
function toGdeltSearchTerm(value) {
  const normalized = normalizeGdeltCompanyTerm(value);
  if (!normalized) return "";
  return /\s/.test(normalized) ? '"' + normalized + '"' : normalized;
}
export async function loadNewsDiscovery(companies, symbols, query, {
  fetchImpl = (...args) => fetch(...args),
  sleep = (milliseconds) => new Promise(resolve => setTimeout(resolve, milliseconds)),
  clock = Date.now,
  state = DEFAULT_NEWS_STATE,
  now = Date.now(),
  lookbackDays = 30,
} = {}) {
  const safeLookbackDays = Math.min(30, Math.max(7, Math.floor(Number(lookbackDays) || 30)));
  const suppliedNow = typeof now === "number" ? now : Date.parse(now);
  const nowMs = Number.isFinite(suppliedNow) ? suppliedNow : Date.now();
  const afterDate = new Date(nowMs - safeLookbackDays * 86400000).toISOString().slice(0, 10);
  const terms = companies.length
    ? companies.flatMap((company) => [
        toGdeltSearchTerm(company.title),
        String(company.ticker || "").trim(),
      ])
    : (symbols.length ? symbols : [query]).map((value) => String(value || "").trim());
  const uniqueTerms = [...new Set(terms.filter(Boolean))].slice(0, 16);
  const searchQuery = (uniqueTerms.length > 1 ? "(" + uniqueTerms.join(" OR ") + ")" : uniqueTerms[0] || String(query || "").trim()) + " sourcelang:english";
  const cache = state.cache instanceof Map ? state.cache : (state.cache = new Map());
  const cacheKey = searchQuery.toLowerCase() + "|" + safeLookbackDays;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > clock()) return { ...cached.value, cacheHit: true };

  const previous = state.queue || Promise.resolve();
  let release;
  state.queue = new Promise((resolve) => { release = resolve; });
  await previous;
  try {
    // GDELT's DOC API is public/open but rate-limited. Keep one request per
    // search, serialize requests per Worker isolate, and cache results briefly.
    const elapsed = clock() - Number(state.lastRequestAt || 0);
    if (state.lastRequestAt && elapsed < 5000) await sleep(5000 - elapsed);
    state.lastRequestAt = clock();

    const params = new URLSearchParams({
      query: searchQuery,
      mode: "ArtList",
      format: "rss",
      timespan: safeLookbackDays + "d",
      maxrecords: "40",
      sort: "DateDesc",
    });
    const url = "https://api.gdeltproject.org/api/v2/doc/doc?" + params.toString();
    const startedAt = clock();
    const response = await fetchImpl(url, {
      headers: {
        "user-agent": "PPC Portfolio Clarity/1.0 (research discovery; https://www.gdeltproject.org/)",
        accept: "application/rss+xml, application/xml, text/xml",
      },
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
    if (!response.ok) {
      const error = new Error("GDELT DOC API returned HTTP " + response.status);
      error.upstreamStatus = response.status;
      throw error;
    }
    const xml = await response.text();
    if (!/<rss(?:\s|>)/i.test(xml)) {
      if (/please limit requests to one every 5 seconds|rate limit exceeded|too many requests/i.test(xml)) {
        const error = new Error("GDELT DOC API rate limited the request");
        error.code = "rate_limited";
        throw error;
      }
      if (/keywords were too short|too common|too long/i.test(xml)) {
        const error = new Error("GDELT DOC API rejected the query terms");
        error.code = "invalid_query";
        throw error;
      }
      throw new Error("GDELT DOC API returned a non-RSS response");
    }
    const fallbackSymbol = companies.length === 1 ? companies[0].ticker : symbols.length === 1 ? symbols[0] : "";
    const parsed = parseNewsRss(xml, fallbackSymbol, 60, "GDELT DOC 2.0");
    const items = parsed.map((item) => {
      if (companies.length <= 1) return item;
      const title = String(item.title || "").toLowerCase();
      const matches = companies.filter((company) =>
        title.includes(String(company.title || "").toLowerCase()) ||
        title.includes(String(company.ticker || "").toLowerCase())
      );
      return { ...item, symbol: matches.length === 1 ? normalizeSymbol(matches[0].ticker) : "" };
    });
    const value = {
      items: [...new Map(items.map((item) => [item.url, item])).values()]
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
        .slice(0, 60),
      failures: 0,
      failureCodes: [],
      searchDiagnostics: [{
        symbol: fallbackSymbol ? normalizeSymbol(fallbackSymbol) : "",
        status: "success",
        attempts: 1,
        durationMs: Math.max(0, clock() - startedAt),
        items: items.length,
      }],
      concurrency: 1,
      lookbackDays: safeLookbackDays,
      afterDate,
      provider: "GDELT DOC 2.0",
    };
    cache.set(cacheKey, { expiresAt: clock() + 300000, value });
    return value;
  } catch (reason) {
    const primaryFailure = normalizeNewsFailure({ reason });
    // GDELT can temporarily throttle shared Worker egress. Fall back to a
    // separate public RSS index rather than returning an empty news corpus.
    try {
      const fallbackQuery = uniqueTerms
        .map((term) => /\s/.test(term) ? '"' + term.replace(/"/g, "") + '"' : term)
        .join(" OR ") + " after:" + afterDate;
      const fallbackUrl = "https://news.google.com/rss/search?q=" + encodeURIComponent(fallbackQuery) + "&hl=en-US&gl=US&ceid=US:en";
      const fallbackStartedAt = clock();
      const fallbackResponse = await fetchImpl(fallbackUrl, {
        headers: { accept: "application/rss+xml, application/xml, text/xml" },
        signal: AbortSignal.timeout(12000),
        cache: "no-store",
      });
      if (!fallbackResponse.ok) throw new Error("Google News RSS returned HTTP " + fallbackResponse.status);
      const fallbackXml = await fallbackResponse.text();
      if (!/<rss(?:\s|>)/i.test(fallbackXml)) throw new Error("Google News RSS returned a non-RSS response");
      const fallbackSymbol = companies.length === 1 ? companies[0].ticker : symbols.length === 1 ? symbols[0] : "";
      const parsed = parseNewsRss(fallbackXml, fallbackSymbol, 60, "Google News RSS");
      const items = [...new Map(parsed.map((item) => [item.url, item])).values()]
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 60);
      const value = {
        items,
        failures: 1,
        failureCodes: [primaryFailure],
        searchDiagnostics: [
          { symbol: fallbackSymbol ? normalizeSymbol(fallbackSymbol) : "", provider: "GDELT DOC 2.0", status: "failed", attempts: 1, ...(reason?.upstreamStatus ? { httpStatus: reason.upstreamStatus } : {}) },
          { symbol: fallbackSymbol ? normalizeSymbol(fallbackSymbol) : "", provider: "Google News RSS", status: "success", attempts: 1, durationMs: Math.max(0, clock() - fallbackStartedAt), items: items.length },
        ],
        concurrency: 1,
        lookbackDays: safeLookbackDays,
        afterDate,
        provider: "Google News RSS (GDELT fallback)",
      };
      cache.set(cacheKey, { expiresAt: clock() + 120000, value });
      return value;
    } catch (fallbackReason) {
      const value = {
        items: [],
        failures: 2,
        failureCodes: [primaryFailure, normalizeNewsFailure({ reason: fallbackReason })],
        searchDiagnostics: [
          { symbol: companies.length === 1 ? normalizeSymbol(companies[0].ticker) : symbols.length === 1 ? normalizeSymbol(symbols[0]) : "", provider: "GDELT DOC 2.0", status: "failed", attempts: 1, ...(reason?.upstreamStatus ? { httpStatus: reason.upstreamStatus } : {}) },
          { symbol: companies.length === 1 ? normalizeSymbol(companies[0].ticker) : symbols.length === 1 ? normalizeSymbol(symbols[0]) : "", provider: "Google News RSS", status: "failed", attempts: 1 },
        ],
        concurrency: 1,
        lookbackDays: safeLookbackDays,
        afterDate,
        provider: "GDELT DOC 2.0 + Google News RSS",
      };
      cache.set(cacheKey, { expiresAt: clock() + 30000, value });
      return value;
    }
  } finally {
    release();
  }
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
  const requestedLookback = Number(queryValue("lookbackDays")) || 30;
  const lookbackDays = [7,30].includes(requestedLookback) ? requestedLookback : 30;
  if (!symbols.length && !query) return res.status(200).json({ items: [], filings: [], fetchedAt: new Date().toISOString(), source: "SEC EDGAR + GDELT DOC 2.0", diagnostics: { symbolsRequested: 0, companiesMatched: 0 } });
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
    const [sec, news] = await Promise.allSettled([secTask, loadNewsDiscovery(companies, symbols.map(normalizeSymbol), query, { lookbackDays })]);
    const filings = sec.status === "fulfilled" ? sec.value : [];
    const items = news.status === "fulfilled" ? news.value.items : [];
    const secError = registryError || (sec.status === "rejected" ? sec.reason?.message || "SEC unavailable" : null);
    const newsFailures = news.status === "fulfilled" ? news.value.failures : 1;
    const partial = Boolean(secError || newsFailures);
    if (partial) res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=120");
    return res.status(200).json({
      items, filings, fetchedAt: new Date().toISOString(), source: buildResearchSourceLabel(news.status === "fulfilled" ? news.value.provider : null),
      diagnostics: {
        symbolsRequested: symbols.length,
        companiesMatched: companies.length,
        secFailures: secError ? 1 : 0,
        secError,
        newsProvider: news.status === "fulfilled" ? news.value.provider : "GDELT DOC 2.0 + Google News RSS",
        newsLanguageScope: "English-language",
        newsLookbackDays: news.status === "fulfilled" ? news.value.lookbackDays : 30,
        newsAfterDate: news.status === "fulfilled" ? news.value.afterDate : null,
        newsSearchFailures: newsFailures,
        newsFailureCodes: news.status === "fulfilled" ? news.value.failureCodes : ["network_error"],
        newsSearches: news.status === "fulfilled" ? news.value.searchDiagnostics : [],
        newsConcurrency: news.status === "fulfilled" ? news.value.concurrency : 0,
        newsDiscoveryAvailable: news.status === "fulfilled" && hasNewsDiscoveryCoverage(news.value),
      },
      newsLookbackDays: news.status === "fulfilled" ? news.value.lookbackDays : 30,
      note: "English-language article metadata is used for publisher discovery. Open original publisher links to verify claims; index results are discovery leads, not endorsements. Providers: GDELT Project (https://www.gdeltproject.org/) and Google News RSS (https://news.google.com/).",
      partial,
    });
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ items: [], filings: [], fetchedAt: new Date().toISOString(), error: "Research sources are temporarily unavailable", detail: error.message });
  }
}
