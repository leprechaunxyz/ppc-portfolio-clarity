export function describeResearchNewsFailure(diagnostics = {}) {
  const codes = new Set(Array.isArray(diagnostics?.failureCodes) ? diagnostics.failureCodes.map(String) : []);
  if (codes.has("http_429") || codes.has("rate_limited")) {
    return "GDELT is temporarily rate-limited (HTTP 429). Publisher-news coverage is unavailable; only retrieved evidence is used.";
  }
  if (codes.has("timeout")) {
    return "GDELT did not respond before the request timeout. Publisher-news coverage is unavailable; only retrieved evidence is used.";
  }
  if (codes.has("invalid_query")) {
    return "GDELT rejected the search terms. Publisher-news coverage is unavailable; only retrieved evidence is used.";
  }
  if (Number(diagnostics?.newsSearchFailures || 0) > 0) {
    return "Publisher-news coverage is incomplete. Only retrieved evidence is used.";
  }
  return "";
}
