export function describeResearchNewsFailure(diagnostics = {}) {
  const codes = new Set(Array.isArray(diagnostics?.failureCodes) ? diagnostics.failureCodes.map(String) : []);
  const provider = String(diagnostics?.newsProvider || "");
  const providerLabel = /gdelt/i.test(provider) ? "GDELT" : "The publisher-news provider";
  if (codes.has("http_429") || codes.has("rate_limited")) {
    return providerLabel + " is temporarily rate-limited (HTTP 429). Publisher-news coverage is unavailable; only retrieved evidence is used.";
  }
  if (codes.has("timeout")) {
    return providerLabel + " did not respond before the request timeout. Publisher-news coverage is unavailable; only retrieved evidence is used.";
  }
  if (codes.has("invalid_query")) {
    return providerLabel + " rejected the search terms. Publisher-news coverage is unavailable; only retrieved evidence is used.";
  }
  if (Number(diagnostics?.newsSearchFailures || 0) > 0) {
    return "Publisher-news coverage is incomplete. Only retrieved evidence is used.";
  }
  return "";
}
