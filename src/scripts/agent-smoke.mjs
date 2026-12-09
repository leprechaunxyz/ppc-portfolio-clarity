const base = String(process.env.PREVIEW_URL || "").replace(/\/$/, "");
if (!base) throw new Error("PREVIEW_URL is required");

const registryResponse = await fetch(base + "/api/assets", { signal: AbortSignal.timeout(15000) });
if (!registryResponse.ok) throw new Error("Preview token registry returned HTTP " + registryResponse.status);
const registry = await registryResponse.json();
const tokens = Array.isArray(registry.tokens) ? registry.tokens : [];
const asset = tokens.find(item => String(item.symbol || "").toUpperCase() === "AAPLC") || tokens[0];
if (!asset || !/^0x[0-9a-f]{40}$/i.test(String(asset.address || ""))) {
  throw new Error("Preview registry returned no exact Base token contract for the AI smoke test.");
}

const symbol = String(asset.symbol || "").toUpperCase();
const name = String(asset.name || symbol);
const contractAddress = String(asset.address).toLowerCase();
const evidence = [{
  id: "SMOKE_REGISTRY",
  kind: "issuer_registry",
  title: "Live Coinbase token registry identity · " + symbol,
  source: "Coinbase Tokenized Stocks API",
  publishedAt: "",
  url: registry.sourceUrl || "https://api.coinbase.com/v1/tokenized-stocks",
  excerpt: "The live registry response retrieved at " + String(registry.fetchedAt || "the current request") +
    " lists " + name + " (" + symbol + ") at exact Base contract " + contractAddress +
    ". This confirms token identity only; it does not establish an issuer event, market value, eligibility, or an executable quote."
}];

const response = await fetch(base + "/api/agent-analysis", {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "origin": base
  },
  body: JSON.stringify({
    asset: { name, symbol, contractAddress, chainId: 8453 },
    portfolio: { positions: [] },
    evidence
  }),
  signal: AbortSignal.timeout(120000)
});
const result = await response.json().catch(() => null);
if (!response.ok || !result || result.mode !== "workers_ai_agent" ||
    result.investigation?.status !== "complete" ||
    !Array.isArray(result.investigation?.steps) ||
    !result.investigation.steps.some(step => step.tool && step.status === "success" && (step.evidenceIds || []).length > 0) ||
    result.evidenceCount <= evidence.length ||
    result.model !== "@cf/zai-org/glm-4.7-flash" ||
    result.investigation.executionAllowed !== false ||
    result.analysis?.recommendation?.requiresUserReview !== true ||
    result.analysis?.recommendation?.executionAllowed !== false ||
    !Array.isArray(result.analysis?.supportingEvidenceIds) ||
    result.analysis.supportingEvidenceIds.length === 0) {
  throw new Error("Live AI agent smoke test failed: " + JSON.stringify({
    httpStatus: response.status,
    mode: result?.mode || null,
    status: result?.status || null,
    investigation: result?.investigation?.status || null,
    steps: (result?.investigation?.steps || []).map(step => ({ tool: step.tool, status: step.status, reason: step.reason })),
    reason: result?.reason || result?.investigation?.reason || null,
    detail: result?.detail || null
  }));
}

console.log(JSON.stringify({
  status: "PASS",
  mode: result.mode,
  model: result.model,
  asset: symbol,
  toolTrace: result.investigation.steps.map(step => ({ tool: step.tool, status: step.status, evidenceCount: (step.evidenceIds || []).length })),
  evidenceCount: result.evidenceCount,
  executionAllowed: result.investigation.executionAllowed === true
}));
