import newsCore from "../lib/news-core.cjs";

const { filingText, extract8KSections, isLikelyCompanyNews, xml, containsExactPhrase } = newsCore;
const companies = {
  AAPL: { name: "Apple", cik: "0000320193" },
  MSFT: { name: "Microsoft", cik: "0000789019" },
  NVDA: { name: "NVIDIA", cik: "0001045810" },
  META: { name: "Meta Platforms", cik: "0001326801" },
  GOOGL: { name: "Alphabet", cik: "0001652044" },
  AMZN: { name: "Amazon", cik: "0001018724" },
  TSLA: { name: "Tesla", cik: "0001318605" },
  MSTR: { name: "Strategy", cik: "0001050446" },
  COIN: { name: "Coinbase", cik: "0001679788" },
  CRCL: { name: "Circle", cik: "0001876042" },
  INTC: { name: "Intel", cik: "0000050863" },
  ORCL: { name: "Oracle", cik: "0001341439" },
  SNDK: { name: "SanDisk", cik: "0002023554" },
  SPCX: { name: "SpaceX", cik: null }
};
const NEWS_HEADERS = { "User-Agent": "PPC Portfolio Intelligence/1.0", "Accept": "application/rss+xml, application/xml, text/xml" };
const SEC_USER_AGENT = String(process.env.SEC_USER_AGENT || "").trim();
const SEC_HEADERS = { "User-Agent": SEC_USER_AGENT, "Accept": "application/json, text/html" };
const NEWS_ANGLES = [
  { suffix: "stock", angle: "general coverage" },
  { suffix: "(lawsuit OR investigation OR recall OR breach OR delay OR regulatory OR downgrade OR impairment OR loss)", angle: "potential downside context" },
  { suffix: "(guidance OR contract OR launch OR approval OR growth OR expansion OR results)", angle: "potential upside or operating cont��󞀀