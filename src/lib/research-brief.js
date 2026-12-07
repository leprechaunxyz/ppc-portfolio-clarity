const FORM_GUIDANCE = {
  "8-K": { label: "Current report", review: "Review promptly", note: "A current report can disclose a significant company event. Read the relevant item and exhibits before assessing impact." },
  "10-K": { label: "Annual report", review: "Periodic disclosure", note: "Review annual financial statements, risk factors, management discussion and any material changes." },
  "10-Q": { label: "Quarterly report", review: "Periodic disclosure", note: "Compare quarterly financial statements, liquidity, guidance and risk disclosures with prior periods." },
  "4": { label: "Insider ownership filing", review: "Inspect transaction details", note: "Read the transaction code, quantity, price and footnotes. A Form 4 alone does not establish an insider's rationale." },
  "SC 13D": { label: "Beneficial ownership filing", review: "Inspect ownership change", note: "Review reported beneficial ownership, stated purpose and any amendments." },
  "SC 13G": { label: "Beneficial ownership filing", review: "Inspect ownership change", note: "Review reported beneficial ownership and filing basis; do not infer intent from the form alone." },
};

function timestamp(value) {
  const parsed = Date.parse(value || "");
  return Number.isFinite(parsed) ? parsed : null;
}

export function buildResearchBrief({ asset = null, items = [], filings = [], now = Date.now() } = {}) {
  const safeItems = (Array.isArray(items) ? items : []).filter(item => item && item.title);
  const safeFilings = (Array.isArray(filings) ? filings : []).filter(item => item && (item.form || item.title));
  const orderedFilings = [...safeFilings].sort((a,b) => (timestamp(b.filedAt || b.filingDate) || 0) - (timestamp(a.filedAt || a.filingDate) || 0));
  const orderedItems = [...safeItems].sort((a,b) => (timestamp(b.publishedAt) || 0) - (timestamp(a.publishedAt) || 0));
  const latestTimes = [
    ...orderedFilings.map(item => timestamp(item.filedAt || item.filingDate)),
    ...orderedItems.map(item => timestamp(item.publishedAt)),
  ].filter(value => value !== null);
  const latest = latestTimes.length ? Math.max(...latestTimes) : null;
  const ageHours = latest === null ? null : Math.max(0, (now - latest) / 3600000);
  const freshness = latest === null ? "Timestamp unavailable" : ageHours <= 24 ? "Evidence updated within 24 hours" : ageHours <= 72 ? "Evidence updated within 3 days" : "Latest evidence is older than 3 days";
  const findings = [
    ...orderedFilings.map(item => {
      const form = String(item.form || "").toUpperCase();
      const guidance = FORM_GUIDANCE[form] || { label: "SEC filing", review: "Read primary source", note: "Inspect the original filing and supporting exhibits before drawing conclusions." };
      return {
        kind: "filing",
        title: item.title || ((item.company || item.ticker || "Issuer") + " · " + form),
        date: item.filedAt || item.filingDate || null,
        url: item.url || null,
        source: item.source || "SEC EDGAR",
        label: guidance.label,
        review: guidance.review,
        note: guidance.note,
      };
    }),
    ...orderedItems.map(item => ({
      kind: "news",
      title: item.title,
      date: item.publishedAt || null,
      url: item.url || null,
      source: item.source || item.publisher || "Publisher",
      label: "News discovery lead",
      review: "Verify against primary source",
      note: "Treat this headline as a discovery lead, not a verified conclusion about company or token value.",
    })),
  ].sort((a,b) => (timestamp(b.date) || 0) - (timestamp(a.date) || 0)).slice(0,5);
  const name = asset?.name || asset?.symbol || "";
  const symbol = asset?.symbol || "";
  const summary = safeFilings.length || safeItems.length
    ? "Research found " + safeFilings.length + " SEC filing(s) and " + safeItems.length + " publisher lead(s)" + (name ? " for " + name + (symbol ? " (" + symbol + ")" : "") : "") + ". Review primary disclosures first; publisher headlines remain unverified leads."
    : "No source material was returned for this query. Try the issuer's full name or ticker.";
  return {
    summary,
    freshness,
    findings,
    scenarios: safeFilings.length || safeItems.length ? [
{ label: "Upside conditions", condition: "A verified issuer disclosure confirms a catalyst and indicates improving business outlook, earnings, cash flow or strategic position.", verify: "Compare the disclosure with prior guidance and financial statements; separately verify token liquidity and transfer eligibility." },
      { label: "Base conditions", condition: "New information does not materially change disclosed guidance, operating performance or known risks.", verify: "Compare with prior disclosures and monitor the next issuer reporting milestone." },
      { label: "Downside conditions", condition: "Primary evidence shows weaker outlook, liquidity stress, legal or regulatory exposure, dilution, or token transfer/eligibility restrictions.", verify: "Read the filing and exhibits; check issuer notices, contract pause/transfer controls and executable market depth." },
    ],

    ] : [],
    scenarioNote: "Conditional paths for investigation only. No probabilities, target prices or trade instructions are generated.",
    verificationSteps: [
      "Open the original SEC filing or issuer announcement and inspect relevant sections and exhibits.",
      "Compare the development with prior guidance, financial statements and previously disclosed risks.",
      "Check token contract status, transfer eligibility, pause controls and executable liquidity separately before considering a trade.",
    ],
    limitation: "This evidence synthesis ranks sources for review. It does not establish causation, predict price movement or make a personalized trade recommendation.",
  };
}
