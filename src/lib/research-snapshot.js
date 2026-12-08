function clean(value, limit = 500) {
  return String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, limit);
}
function safeHttpsUrl(value) {
  try { const url = new URL(String(value || "")); return url.protocol === "https:" && !url.username && !url.password && url.toString().length <= 500 ? url.toString() : ""; }
  catch { return ""; }
}
export function createResearchSnapshot({ asset = {}, brief = {}, filings = [], items = [], monitoringFindings = [], agentAnalysis = null, fetchedAt = null, partial = false, now = new Date().toISOString() } = {}) {
  const symbol = clean(asset.symbol, 20).toUpperCase();
  const address = String(asset.address || asset.contractAddress || "").toLowerCase();
  const evidence = [
    ...(Array.isArray(filings) ? filings : []).slice(0, 4).map((item, index) => ({
      id: "F" + (index + 1), kind: "SEC filing", title: clean(item.title || ((item.company || item.ticker || symbol || "Issuer") + " · " + (item.form || "SEC filing")), 240),
      source: "SEC EDGAR", publishedAt: clean(item.filedAt || item.filingDate, 60), url: safeHttpsUrl(item.url), excerpt: clean(item.description, 1000),
    })),
    ...(Array.isArray(items) ? items : []).slice(0, 4).map((item, index) => ({
      id: "N" + (index + 1), kind: "Publisher discovery lead", title: clean(item.title || "Publisher item", 240),
      source: clean(item.source || item.publisher || "Publisher", 100), publishedAt: clean(item.publishedAt, 60),
      url: safeHttpsUrl(item.url), excerpt: clean(item.description || item.excerpt, 1000),
    })),
    ...(Array.isArray(monitoringFindings) ? monitoringFindings : []).slice(0, 4).map((item, index) => ({
      id: "M" + (index + 1), kind: "Scheduled monitoring finding", title: clean(item.title || item.event_type || "Monitoring finding", 240),
      source: "PPC Base Monitor · " + clean(item.event_type || "Scheduled finding", 80),
      publishedAt: clean(item.published_at || item.created_at, 60), url: safeHttpsUrl(item.source_url),
      excerpt: clean([item.event_type, item.priority].filter(Boolean).join(" · "), 500),
    })),
  ].filter(item => item.title && item.url).slice(0, 12);
  const modelEvidence = Array.isArray(agentAnalysis?.evidence) ? agentAnalysis.evidence : [];
  const localEvidenceById = new Map(evidence.map(item => [item.id, item]));
  const localEvidencePriority = [...evidence].sort((a, b) => {
    const rank = (item) => ({ F:0, N:1, M:2 }[String(item.id).charAt(0)] ?? 3);
    const sequence = (item) => Number(String(item.id).slice(1)) || 0;
    return sequence(a) - sequence(b) || rank(a) - rank(b);
  });
  const persistedEvidence = [...modelEvidence.slice(0, 8), ...localEvidencePriority].map(item => {
    const id = clean(item.id, 40);
    const local = localEvidenceById.get(id);
    if (local) return local;
    return {
      id,
      kind: clean(item.kind || "Agent research tool", 80),
      title: clean(item.title, 240),
      source: clean(item.publisher || item.source, 120),
      publishedAt: clean(item.publishedAt, 60),
      retrievedAt: clean(item.retrievedAt, 60),
      url: safeHttpsUrl(item.url),
      excerpt: clean(item.excerpt, 1000),
    };
  }).filter(item => item.title && item.url).filter((item, index, list) => !item.id || list.findIndex(candidate => candidate.id === item.id) === index).slice(0, 12);
  const modelAnalysis = agentAnalysis?.status === "complete" && agentAnalysis.analysis ? agentAnalysis.analysis : null;
  const evidenceIds = new Set(persistedEvidence.map(item => item.id));
  const interpretation = modelAnalysis ? {
    model: clean(agentAnalysis.model, 80),
    summary: clean(modelAnalysis.summary, 1200),
    whatChanged: clean(modelAnalysis.whatChanged, 1200),
    whyItMatters: clean(modelAnalysis.whyItMatters, 1200),
    affectedPositions: (Array.isArray(modelAnalysis.affectedPositions) ? modelAnalysis.affectedPositions : []).slice(0, 20).map(item => ({
      symbol: clean(item.symbol, 20).toUpperCase(),
      contractAddress: /^0x[0-9a-f]{40}$/i.test(String(item.contractAddress || "")) ? String(item.contractAddress).toLowerCase() : "",
      chainId: Number(item.chainId) === 8453 ? 8453 : null,
      reason: clean(item.reason, 400),
    })).filter(item => item.symbol && item.contractAddress && item.chainId === 8453 && item.reason),
    supportingEvidenceIds: (Array.isArray(modelAnalysis.supportingEvidenceIds) ? modelAnalysis.supportingEvidenceIds : []).filter(id => evidenceIds.has(id)).slice(0, 12),
    contraryEvidenceIds: (Array.isArray(modelAnalysis.contraryEvidenceIds) ? modelAnalysis.contraryEvidenceIds : []).filter(id => evidenceIds.has(id)).slice(0, 12),
    uncertainties: (Array.isArray(modelAnalysis.uncertainties) ? modelAnalysis.uncertainties : []).slice(0, 6).map(item => clean(item, 400)),
    invalidationConditions: (Array.isArray(modelAnalysis.invalidationConditions) ? modelAnalysis.invalidationConditions : []).slice(0, 6).map(item => clean(item, 400)),
    nextStep: ["monitor","investigate","human_review"].includes(modelAnalysis.nextStep) ? modelAnalysis.nextStep : "investigate",
    caveat: clean(modelAnalysis.caveat, 500),
  } : null;
  const scenarios = (Array.isArray(brief.scenarios) ? brief.scenarios : []).slice(0, 3).map(item => ({
    label: clean(item.label, 60), condition: clean(item.condition, 500), verify: clean(item.verify, 500),
  }));
  return {
    id: "research-" + String(now) + "-" + (symbol || "general"),
    type: "research_snapshot", name: clean(asset.name || symbol || "General research", 100), symbol,
    address: /^0x[0-9a-f]{40}$/.test(address) ? address : "",
    body: clean(brief.summary || "Research snapshot saved without a generated summary.", 1800),
    createdAt: now, freshness: clean(brief.freshness, 80), sourceFetchedAt: clean(fetchedAt, 60),
    partial: partial === true, evidence: persistedEvidence, interpretation, scenarios, limitation: clean(brief.limitation, 500),
  };
}
