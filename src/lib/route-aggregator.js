export function compareIndicativeRoutes(quotes) {
  const valid = (Array.isArray(quotes) ? quotes : [])
    .filter((quote) => quote && quote.quoteType === "indicative" && /^\\d+$/.test(String(quote.buyAmount || "")) && /^\\d+$/.test(String(quote.minBuyAmount || "")))
    .slice(0, 10);
  return valid.sort((a, b) => {
    const left = BigInt(a.buyAmount);
    const right = BigInt(b.buyAmount);
    return left === right ? String(a.provider).localeCompare(String(b.provider)) : left > right ? -1 : 1;
  });
}

export function buildRouteSourceCoverage(configuredProviders, results) {
  const configured = Array.isArray(configuredProviders) ? configuredProviders : [];
  const settled = Array.isArray(results) ? results : [];
  const providers = settled.map((item) => ({
    id: String(item.id || ""),
    name: String(item.name || item.id || ""),
    status: item.status === "fulfilled" ? "quoted" : "unavailable",
    reason: item.status === "rejected" ? String(item.reason?.message || "Quote unavailable").slice(0, 180) : null,
  }));
  const quoted = providers.filter((item) => item.status === "quoted");
  return {
    configuredProviderCount: configured.length,
    queriedProviderCount: providers.length,
    successfulProviderCount: quoted.length,
    complete: providers.length > 0 && providers.every((item) => item.status === "quoted") && providers.length === configured.length,
    providers,
    comparisonBasis: "Quoted token output is shown before cross-provider gas and fee normalization. This is not a best-execution guarantee.",
  };
}
