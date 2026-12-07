const INTEGER = /^[0-9]+$/;
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

function collectProviderFees(value, path = "provider", depth = 0, output = []) {
  if (!value || typeof value !== "object" || Array.isArray(value) || depth > 3) return output;
  const amount = String(value.amount ?? "");
  const token = String(value.token || "").toLowerCase();
  if (INTEGER.test(amount) && BigInt(amount) > 0n && ADDRESS.test(token)) {
    output.push({ type:path, amount, token });
    return output;
  }
  for (const [key, child] of Object.entries(value)) {
    if (child && typeof child === "object" && !Array.isArray(child)) {
      collectProviderFees(child, path === "provider" ? key : path + "." + key, depth + 1, output);
    }
  }
  return output;
}

export function normalizeRouteEconomics(quote, options = {}) {
  const networkFeeWei = INTEGER.test(String(quote?.totalNetworkFeeWei ?? "")) && BigInt(quote.totalNetworkFeeWei) > 0n
    ? String(quote.totalNetworkFeeWei) : null;
  const gasUsd = /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(String(quote?.estimatedGasUsd ?? ""))
    ? String(quote.estimatedGasUsd) : null;
  const providerFees = collectProviderFees(options.providerFees || quote?.fees || {});
  return {
    networkFee: networkFeeWei ? { amount:networkFeeWei, unit:"wei", asset:"ETH", source:quote.providerId || "provider" } : null,
    estimatedGasUsd:gasUsd,
    providerFees,
    outputAmount:String(quote?.buyAmount || ""),
    minimumOutputAmount:String(quote?.minBuyAmount || ""),
    outputToken:String(quote?.buyToken || "").toLowerCase(),
    netOutputComparable:false,
    comparisonLimitation:"Provider costs are retained in their original denominations. A verified output-token price and consistent fee valuation are required before calculating net output across providers."
  };
}

export function compareIndicativeRoutes(quotes) {
  const valid = (Array.isArray(quotes) ? quotes : [])
    .filter((quote) => quote && quote.quoteType === "indicative" && /^\d+$/.test(String(quote.buyAmount || "")) && /^\d+$/.test(String(quote.minBuyAmount || "")) && BigInt(quote.buyAmount) > 0n && BigInt(quote.minBuyAmount) > 0n && BigInt(quote.minBuyAmount) <= BigInt(quote.buyAmount))
    .slice(0, 10);
  if (valid.length > 1) {
    const first = valid[0];
    const consistent = valid.filter((quote) =>
      Number(quote.chainId) === Number(first.chainId) &&
      String(quote.sellToken).toLowerCase() === String(first.sellToken).toLowerCase() &&
      String(quote.buyToken).toLowerCase() === String(first.buyToken).toLowerCase() &&
      String(quote.sellAmount) === String(first.sellAmount)
    );
    valid.splice(0, valid.length, ...consistent);
  }
  return valid.sort((a, b) => {
    const left = BigInt(a.buyAmount);
    const right = BigInt(b.buyAmount);
    if (left !== right) return left > right ? -1 : 1;
    const leftMin = BigInt(a.minBuyAmount);
    const rightMin = BigInt(b.minBuyAmount);
    return leftMin === rightMin ? String(a.provider).localeCompare(String(b.provider)) : leftMin > rightMin ? -1 : 1;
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
    comparisonBasis: "Routes are ordered by quoted output, then minimum output. Gas and provider fees are shown in source denominations; net output is not comparable until fee values can be reliably converted into the output token. This is not a best-execution guarantee.",
  };
}
