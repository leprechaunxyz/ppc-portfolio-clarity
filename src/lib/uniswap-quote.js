const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const INTEGER = /^[0-9]+$/;
const BASE_CHAIN_ID = 8453;
const MAX_UINT256 = (1n << 256n) - 1n;

function validAmount(value) {
  return typeof value === "string" && value.length <= 78 && INTEGER.test(value) && BigInt(value) > 0n && BigInt(value) <= MAX_UINT256;
}

export function normalizeUniswapIndicativeQuote(payload, requested) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !payload.quote || typeof payload.quote !== "object") {
    throw new Error("Uniswap returned an invalid quote response.");
  }
  if (String(payload.routing || "").toUpperCase() !== "CLASSIC") {
    throw new Error("Uniswap returned an unsupported route type: " + String(payload.routing || "unknown") + ".");
  }

  const quote = payload.quote;
  const input = quote.input || {};
  const output = quote.output || {};
  const sellToken = String(input.token || "").toLowerCase();
  const buyToken = String(output.token || "").toLowerCase();
  const exactOutput = Boolean(requested.buyAmount);
  const sellAmount = String(exactOutput ? (input.maximumAmount || input.amount || "") : (input.amount || ""));
  const buyAmount = String(output.amount || "");
  const minBuyAmount = exactOutput ? buyAmount : String(output.minimumAmount || "");

  if (!ADDRESS.test(sellToken) || !ADDRESS.test(buyToken) || sellToken !== String(requested.sellToken || "").toLowerCase() || buyToken !== String(requested.buyToken || "").toLowerCase()) {
    throw new Error("Uniswap returned a quote for a different token pair.");
  }
  if (!validAmount(sellAmount) || !validAmount(buyAmount) || !validAmount(minBuyAmount)) {
    throw new Error("Uniswap did not return valid input, output and minimum-output amounts.");
  }
  if (exactOutput ? buyAmount !== String(requested.buyAmount) : sellAmount !== String(requested.sellAmount || "")) {
    throw new Error(exactOutput ? "Uniswap did not return the exact requested USDC output." : "Uniswap changed the requested sell amount.");
  }
  if (BigInt(minBuyAmount) > BigInt(buyAmount)) {
    throw new Error("Uniswap returned a minimum output above its quoted output.");
  }
  const chainId = Number(quote.chainId ?? input.chainId ?? output.chainId ?? BASE_CHAIN_ID);
  if (chainId !== BASE_CHAIN_ID) throw new Error("Uniswap returned a quote for a chain other than Base.");

  const shortfall = BigInt(buyAmount) - BigInt(minBuyAmount);
  const minOutputShortfallBps = ((shortfall * 10000n + BigInt(buyAmount) - 1n) / BigInt(buyAmount)).toString();
  const route = Array.isArray(quote.route) ? quote.route : [];
  const routeSources = [...new Set(route.map((step) => String(step.protocol || step.source || step.type || "").trim()).filter(Boolean))];

  return {
    provider: "Uniswap Trading API",
    providerId: "uniswap",
    quoteType: "indicative",
    chainId: BASE_CHAIN_ID,
    sellToken,
    buyToken,
    sellAmount,
    maxSellAmount: exactOutput ? sellAmount : null,
    buyAmount,
    minBuyAmount,
    exactOutput,
    minOutputShortfallBps,
    gasEstimate: null,
    gasPriceWei: null,
    totalNetworkFeeWei: null,
    estimatedGasUsd: typeof payload.classicGasUseEstimateUSD === "string" ? payload.classicGasUseEstimateUSD : null,
    fees: {},
    routing: "CLASSIC",
    route: { sources: routeSources.length ? routeSources : ["Uniswap AMM"], fills: [] },
    liquidityAvailable: true,
    balanceCheck: null,
    approvalRequired: payload.isTokenApprovalApplicable !== false,
    approvalSpender: null,
    allowanceTarget: null,
    simulationIncomplete: Boolean(payload.txFailureReasons?.length || payload.txFailureReason),
    tokenMetadata: null,
    fetchedAt: new Date().toISOString(),
    indicativeOnly: true,
    executionSupported: false,
    notExecutable: true,
    requestId: String(payload.requestId || "").slice(0, 120) || null,
  };
}

export async function fetchUniswapIndicativeQuote({ request, apiKey, fetchImpl = fetch, timeoutMs = 8000 }) {
  if (!apiKey) throw new Error("Uniswap API key is not configured.");
  const response = await fetchImpl("https://trade-api.gateway.uniswap.org/v1/quote", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "Content-Type": "application/json",
      "Accept": "application/json",
      "x-universal-router-version": "2.2.0",
      "x-permit2-disabled": "false",
    },
    body: JSON.stringify({
      type: request.buyAmount ? "EXACT_OUTPUT" : "EXACT_INPUT",
      amount: String(request.buyAmount || request.sellAmount),
      tokenInChainId: BASE_CHAIN_ID,
      tokenOutChainId: BASE_CHAIN_ID,
      tokenIn: String(request.sellToken).toLowerCase(),
      tokenOut: String(request.buyToken).toLowerCase(),
      swapper: String(request.taker).toLowerCase(),
      slippageTolerance: 1,
      routingPreference: "BEST_PRICE",
      protocols: ["V2", "V3", "V4"],
      permitAmount: "EXACT",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(Number.isInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 30000 ? timeoutMs : 8000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error("Uniswap quote request failed (" + response.status + "): " + String(payload.detail || payload.message || payload.error || "Provider request failed").slice(0, 180));
  }
  return normalizeUniswapIndicativeQuote(payload, request);
}
