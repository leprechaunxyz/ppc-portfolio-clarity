import newsCore from "../lib/news-core.cjs";
import { buildLegacyTargetUrl, buildForwardHeaders } from "../lib/legacy-proxy.js";
const { resolveCompanies, normalizeFilings } = newsCore;
const SEC_HEADERS = { "user-agent": process.env.SEC_USER_AGENT || "PPC Portfolio Clarity research contact support@ppc.example", "accept-encoding": "gzip, deflate" };
async function loadSecFilings(symbols, query) {
  const indexResponse = await fetch("https://www.sec.gov/files/company_tickers.json", { headers: SEC_HEADERS });
  if (!indexResponse.ok) throw new Error("SEC ticker directory returned HTTP " + indexResponse.status);
  const companies = resolveCompanies(await indexResponse.json(), symbols, query);
  const results = await Promise.all(companies.map(async (company) => {
    const cik = String(company.cik_str).padStart(10, "0");
    const response = await fetch("https://data.sec.gov/submissions/CIK" + cik + ".json", { headers: SEC_HEADERS });
    if (!response.ok) throw new Error("SEC submissions returned HTTP " + response.status + " for " + company.ticker);
    return normalizeFilings(await response.json(), company);
  }));
  return { companiesMatched: companies.length, filings: results.flat().sort((a,b) => b.filedAt.localeCompare(a.filedAt)).slice(0, 60) };
}
async function loadLegacyNews(req) {
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (!secret) return { items: [], available: false };
  const target = buildLegacyTargetUrl(req.url, "news");
  const response = await fetch(target, { method: "GET", headers: buildForwardHeaders(req.headers, secret), redirect: "manual" });
  if (!response.ok) return { items: [], available: false };
  const payload = await response.json().catch(() => ({}));
  return { items: Array.isArray(payload.items) ? payload.items : [], available: true };
}
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const symbols = String(req.query?.symbols || "").split(",").map((v) => v.trim()).filter(Boolean).slice(0, 8);
  const query = String(req.query?.q || "").trim().slice(0, 120);
  if (!symbols.length && !query) return res.status(200).json({ items: [], filings: [], fetchedAt: new Date().toISOString(), source: "SEC EDGAR + PPC news discovery", diagnostics: { symbolsRequested: 0, companiesMatched: 0 } });
  try {
    const [sec, news] = await Promise.allSettled([loadSecFilings(symbols, query), loadLegacyNews(req)]);
    const filings = sec.status === "fulfilled" ? sec.value.filings : [];
    const items = news.status === "fulfilled" ? news.value.items : [];
    const secError = sec.status === "rejected" ? sec.reason?.message || "SEC unavailable" : null;
    const newsAvailable = news.status === "fulfilled" && news.value.available;
    const partial = Boolean(secError || !newsAvailable);
    return res.status(200).json({
      items, filings, fetchedAt: new Date().toISOString(), source: "SEC EDGAR + PPC news discovery",
      diagnostics: {
        symbolsRequested: symbols.length, companiesMatched: sec.status === "fulfilled" ? sec.value.companiesMatched : 0,
        secFailures: secError ? 1 : 0, secError, newsDiscoveryAvailable: newsAvailable,
      },
      note: "SEC records are primary-source filings. News items are discovery leads; verify claims against the linked original source.",
      partial,
    });
  } catch (error) {
    return res.status(502).json({ items: [], filings: [], fetchedAt: new Date().toISOString(), error: "Research sources are temporarily unavailable", detail: error.message });
  }
}
