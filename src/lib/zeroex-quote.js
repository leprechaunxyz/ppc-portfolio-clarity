const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const INTEGER = /^[0-9]+$/;

function positiveInteger(value) {
  return typeof value === "string" && INTEGER.test(value) && BigInt(value) > 0n;
}

function normalizeBalanceIssue(issue) {
  if (!issue || typeof issue !== "object" || !positiveInteger(String(issue.expected || "")) || !INTEGER.test(String(issue.actual ?? ""))) return null;
  const actual = String(issue.actual);
  const expected = String(issue.expected);
  return {
    token: ADDRESS.test(String(issue.token || "")) ? String(issue.token).toLowerCase() : null,
    actual,
    expected,
    sufficient: BigInt(actual) >= BigInt(expected),
  };
}

export function normalizeZeroExPrice(payload, requested) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("The routing provider returned an invalid quote response.");
  if (payload.liquidityAvailable !== true) throw new Error("No executable liquidity was reported for this token pair and amount.");

  const sellToken = String(payload.sellToken || "").toLowerCase();
  const buyToken = String(payload.buyToken || "").toLowerCase();
  const requestedSell = String(requested.sellToken || "").toLowerCase();
  const requestedBuy = String(requested.buyToken || "").toLowerCase();
  if (sellToken !== requestedSell || buyToken !== requestedBuy) throw new Error("The routing provider returned a quote for a different token pair.");
  if (!positiveInteger(payload.sellAmount) || !positiveInteger(payload.buyAmount) || !positiveInteger(payload.minBuyAmount)) throw new Error("The routing provider returned invalid token amounts.");
  if (!Array.isArray(payload.route?.fills) || !payload.route.fills.length) throw new Error("The routing provider returned no route details.");

  const fills = payload.route.fills.map((fill) => ({
    from: String(fill.from || "").toLowerCase(),
    to: String(fill.to || "").toLowerCase(),
    source: String(fill.source || "Unknown source").slice(0, 80),
    proportionBps: String(fill.proportionBps || "0"),
  })).filter((fill) => ADDRESS.test(fill.from) && ADDRESS.test(fill.to));
  if (!fills.length) throw new Error("The routing provider returned malformed route details.");

  const sources = [...new Set(fills.map((fill) => fill.source))];
  const balanceCheck = normalizeBalanceIssue(payload.issues?.balance);
  const minOutputShortfallBps = ((BigInt(payload.buyAmount) - BigInt(payload.minBuyAmount)) * 10000n / BigInt(payload.buyAmount)).toString();
  const gas = positiveInteger(String(payload.gas || "")) ? String(payload.gas) : null;
  const totalNetworkFee = positiveInteger(String(payload.totalNetworkFee || "")) ? String(payload.totalNetworkFee) : null;
  const tokenMetadata = payload.tokenMetadata && typeof payload.tokenMetadata === "object" ? {
    buyTaxBps: String(payload.tokenMetadata.buyToken?.buyTaxBps ?? "0"),
    sellTaxBps: String(payload.tokenMetadata.sellToken?.sellTaxBps ?? "0"),
  } : null;

  return {
    provider: "0x Swap API",
    quoteType: "indicative",
    chainId: 8453,
    sellToken,
    buyToken,
    sellAmount: payload.sellAmount,
    buyAmount: payload.buyAmount,
    minBuyAmount: payload.minBuyAmount,
    minOutputShortfallBps,
    gasEstimate: gas,
    gasPriceWei: positiveInteger(String(payload.gasPrice || "")) ? String(payload.gasPrice) : null,
    totalNetworkFeeWei: totalNetworkFee,
    fees: payload.fees && typeof payload.fees === "object" ? payload.fees : {},
    route: { sources, fills },
    liquidityAvailable: true,
    balanceCheck,
    approvalRequired: Boolean(payload.issues?.allowance),
    simulationIncomplete: payload.issues?.simulationIncomplete === true,
    invalidSourcesPassed: Array.isArray(payload.issues?.invalidSourcesPassed) ? payload.issues.invalidSourcesPassed.map(String).slice(0, 20) : [],
    tokenMetadata,
    fetchedAt: new Date().toISOString(),
    notExecutable: true,
  };
}
