const FORM_GUIDANCE = {
  "8-K": { label: "Current report", review: "Review promptly", note: "This report may describe an important company event. Read the details and attached documents before deciding what it means." },
  "10-K": { label: "Annual report", review: "Company report", note: "Read the company's yearly financial results, risks, management's explanation and important changes." },
  "10-Q": { label: "Quarterly report", review: "Company report", note: "Compare the latest three-month results, available cash, company outlook and risks with earlier reports." },
  "4": { label: "Report about company insiders' trades", review: "Read the trade details", note: "Check what was bought or sold, how much, the price and the notes. The filing alone does not explain why the person made the trade." },
  "SC 13D": { label: "Report about large shareholdings", review: "Read the shareholding details", note: "Check how many shares the person or group reports owning, why they say they own them and whether the report was updated." },
  "SC 13G": { label: "Report about large shareholdings", review: "Read the shareholding details", note: "Check the reported shareholding and why the form was filed. Do not guess the person's intentions." },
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
  const freshness = latest === null ? "Timestamp unavailable" : ageHours <= 24 ? "Sources checked within the last 24 hours" : ageHours <= 72 ? "Sources checked within the last 3 days" : "The latest source is more than 3 days old";
  const findings = [
    ...orderedFilings.map(item => {
      const form = String(item.form || "").toUpperCase();
      const guidance = FORM_GUIDANCE[form] || { label: "Official company filing", review: "Read the original document", note: "Open the original filing and any attached documents before deciding what it means." };
      return {
        kind: "filing",
        title: item.title || ((item.company || item.ticker || "Issuer") + " · " + form),
        date: item.filedAt || item.filingDate || null,
        url: item.url || null,
        source: item.source || "U.S. company filing database",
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
      label: "News story to check",
      review: "Check the original company source",
      note: "This headline is a starting point for research, not proof that the claim is true or that the token's value has changed.",
    })),
  ].sort((a,b) => (timestamp(b.date) || 0) - (timestamp(a.date) || 0)).slice(0,5);
  const name = asset?.name || asset?.symbol || "";
  const symbol = asset?.symbol || "";
  const summary = safeFilings.length || safeItems.length
    ? "Found " + safeFilings.length + " official company filing(s) and " + safeItems.length + " news story/stories to check" + (name ? " for " + name + (symbol ? " (" + symbol + ")" : "") : "") + ". Start with the official company documents. News stories still need to be checked."
    : "No information was found for this search. Try the company's full name or stock code.";
  return {
    summary,
    freshness,
    findings,
    scenarios: safeFilings.length || safeItems.length ? [
      { label: "What could go well", condition: "An official company update confirms good news, such as a stronger outlook, better results, more cash coming in or an improved business position.", verify: "Compare the update with earlier company reports. Separately check how easy the token is to trade and whether your wallet is allowed to transfer it." },
      { label: "What may stay the same", condition: "New information does not significantly change the company's outlook, results or known risks.", verify: "Compare with earlier company updates and check the next company report." },
      { label: "What could go wrong", condition: "Official information shows a weaker outlook, money problems, legal or regulatory trouble, more shares or tokens being created, or new limits on token transfers.", verify: "Read the original documents and company notices. Check whether token transfers are paused or limited and whether there is enough trading activity to sell." },
    ] : [],
    scenarioNote: "These are possible outcomes to investigate, not predictions. PPC does not assign odds, set price targets or tell you what to trade.",
    verificationSteps: [
      "Open the original company filing or announcement and read the relevant sections and attachments.",
      "Compare the update with earlier company outlooks, financial reports and known risks.",
      "Before considering a trade, check the token's status, whether your wallet can transfer it, whether transfers are paused and whether there is enough trading activity.",
    ],
    limitation: "This summary helps you review the available sources. It does not prove what caused a change, predict prices or recommend a trade.",
  };
}
