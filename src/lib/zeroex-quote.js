const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const INTEGER = /^[0-9]+$/;
const HEX_DATA = /^0x(?:[a-fA-F0-9]{2})+$/;
export const BASE_ALLOWANCE_HOLDER = "0x0000000000001ff3684f28c67538d4d072c22734";

const MAX_UINT256 = (1n << 256n) - 1n;

function validUint256(value, allowZero = false) {
  if (typeof value !== "string" || value.length > 78 || !INTEGER.test(value)) return false;
  const parsed = BigInt(value);
  return parsed <= MAX_UINT256 && (allowZero || parsed > 0n);
}

function positiveInteger(value) {
  return validUint256(value);
}

function normalizeBalanceIssue(issue) {
  if (!issue || typeof issue !== "object" || !positiveInteger(String(issue.expected || "")) || !validUint256(String(issue.actual ?? ""), true)) return null;
  const actual = String(issue.actual);
  const expected = String(issue.expected);
  return {
    token: ADDRESS.test(String(issue.token || "")) ? String(issue.token).toLowerCase() : null,
    actual,
    expected,
    sufficient: BigInt(actual) >= BigInt(expected),
  };
}

function normalizeRoute(payload, requested) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("The routing provider returned an invalid quote response.");
  if (payload.liquidityAvailable !== true) throw new Error("No executable liquidity was reported for this token pair and amount.");

  const sellToken = String(payload.sellToken || "").toLowerCase();
  const buyToken = String(payload.buyToken || "").toLowerCase();
  const requestedSell = String(requested.sellToken || "").toLowerCase();
  const requestedBuy = String(requested.buyToken || "").toLowerCase();
  if (sellToken !== requestedSell || buyToken !== requestedBuy) throw new Error("The routing provider returned a quote for a different token pair.");
  const exactOutput = Boolean(requested.buyAmount);
  const effectiveSellAmount = String(exactOutput ? (payload.maxSellAmount || payload.sellAmount || "") : (payload.sellAmount || ""));
  const effectiveBuyAmount = String(payload.buyAmount || "");
  const effectiveMinBuyAmount = exactOutput ? effectiveBuyAmount : String(payload.minBuyAmount || "");
  if (exactOutput && effectiveBuyAmount !== String(requested.buyAmount)) throw new Error("The routing provider did not return the exact requested USDC output.");
  if (!exactOutput && requested.sellAmount && effectiveSellAmount !== String(requested.sellAmount)) throw new Error("The routing provider changed the requested sell amount.");
  if (!positiveInteger(effectiveSellAmount) || !positiveInteger(effectiveBuyAmount) || !positiveInteger(effectiveMinBuyAmount)) throw new Error("The routing provider returned invalid token amounts.");
  if (BigInt(effectiveMinBuyAmount) > BigInt(effectiveBuyAmount)) throw new Error("The routing provider returned a minimum output above its quoted output.");
  if (!Array.isArray(payload.route?.fills) || !payload.route.fills.length) throw new Error("The routing provider returned no route details.");

  const fills = payload.route.fills.map((fill) => {
    const proportionBps = String(fill?.proportionBps ?? "");
    if (!fill || typeof fill !== "object" || Array.isArray(fill) ||
        !ADDRESS.test(String(fill.from || "")) || !ADDRESS.test(String(fill.to || "")) ||
        typeof fill.source !== "string" || !fill.source.trim() ||
        !INTEGER.test(proportionBps) || proportionBps.length > 5 ||
        Number(proportionBps) < 1 || Number(proportionBps) > 10000) {
      throw new Error("The routing provider returned malformed route details.");
    }
    return {
      from: String(fill.from).toLowerCase(),
      to: String(fill.to).toLowerCase(),
      source: fill.source.slice(0, 80),
      proportionBps,
    };
  });
  if (!fills.length || fills.reduce((total, fill) => total + Number(fill.proportionBps), 0) !== 10000) {
    throw new Error("The routing provider returned incomplete route proportions.");
  }

  const allowanceTarget = ADDRESS.test(String(payload.allowanceTarget || "")) ? String(payload.allowanceTarget).toLowerCase() : null;
  const allowanceIssue = payload.issues?.allowance || null;
  let approvalSpender = null;
  if (allowanceIssue) {
    const spender = String(allowanceIssue.spender || "").toLowerCase();
    if (!allowanceTarget || spender !== allowanceTarget) throw new Error("The provider allowance spender does not match its AllowanceHolder target.");
    if (spender !== BASE_ALLOWANCE_HOLDER) throw new Error("The provider returned an unrecognized Base AllowanceHolder address.");
    approvalSpender = spender;
  }

  const sources = [...new Set(fills.map((fill) => fill.source))];
  const balanceCheck = normalizeBalanceIssue(payload.issues?.balance);
  if (balanceCheck && balanceCheck.token !== sellToken) throw new Error("The provider balance check refers to a different token than the requested sell asset.");
  if (balanceCheck && balanceCheck.expected !== effectiveSellAmount) throw new Error("The provider balance check refers to a different sell amount (maximum input) than the quoted trade.");
  const outputShortfall = BigInt(effectiveBuyAmount) - BigInt(effectiveMinBuyAmount);
  const minOutputShortfallBps = ((outputShortfall * 10000n + BigInt(payload.buyAmount) - 1n) / BigInt(payload.buyAmount)).toString();
  const gas = positiveInteger(String(payload.gas || "")) ? String(payload.gas) : null;
  const totalNetworkFee = positiveInteger(String(payload.totalNetworkFee || "")) ? String(payload.totalNetworkFee) : null;
  const tokenMetadata = payload.tokenMetadata && typeof payload.tokenMetadata === "object" ? {
    // Missing tax data is unknown, not proof of a zero-tax token.
    buyTaxBps: payload.tokenMetadata.buyToken?.buyTaxBps == null ? null : String(payload.tokenMetadata.buyToken.buyTaxBps),
    sellTaxBps: payload.tokenMetadata.sellToken?.sellTaxBps == null ? null : String(payload.tokenMetadata.sellToken.sellTaxBps),
  } : null;

  return {
    provider: "0x Swap API",
    quoteType: "indicative",
    chainId: 8453,
    sellToken,
    buyToken,
    sellAmount: effectiveSellAmount,
    maxSellAmount: exactOutput ? effectiveSellAmount : null,
    buyAmount: effectiveBuyAmount,
    minBuyAmount: effectiveMinBuyAmount,
    exactOutput,
    minOutputShortfallBps,
    gasEstimate: gas,
    gasPriceWei: positiveInteger(String(payload.gasPrice || "")) ? String(payload.gasPrice) : null,
    totalNetworkFeeWei: totalNetworkFee,
    fees: payload.fees && typeof payload.fees === "object" ? payload.fees : {},
    providerFees: payload.fees && typeof payload.fees === "object" ? payload.fees : {},
    route: { sources, fills },
    liquidityAvailable: true,
    balanceCheck,
    approvalRequired: Boolean(allowanceIssue),
    approvalSpender,
    allowanceTarget,
    simulationIncomplete: payload.issues?.simulationIncomplete === true,
    invalidSourcesPassed: Array.isArray(payload.issues?.invalidSourcesPassed) ? payload.issues.invalidSourcesPassed.map(String).slice(0, 20) : [],
    tokenMetadata,
    fetchedAt: new Date().toISOString(),
    notExecutable: true,
    executionSupported: !exactOutput,
  };
}

export function normalizeZeroExPrice(payload, requested) {
  return normalizeRoute(payload, requested);
}

export function normalizeZeroExFirmQuote(payload, requested) {
  if (requested?.buyAmount) throw new Error("Exact-USDC-output sell quotes are indicative only until the maximum-input execution adapter is enabled.");
  const indicative = normalizeRoute(payload, requested);
  if (BigInt(indicative.minOutputShortfallBps) > 100n) throw new Error("The provider's minimum output exceeds the initial 100 bps slippage limit.");
  if (indicative.approvalRequired) throw new Error("A token allowance is still required before a firm quote can be used.");
  if (indicative.balanceCheck?.sufficient !== true) throw new Error("The wallet balance could not be verified as sufficient for this trade.");
  if (indicative.simulationIncomplete) throw new Error("The provider could not complete transaction simulation.");
  if (!indicative.tokenMetadata) throw new Error("Token transfer-tax metadata is unavailable.");
  const buyTax = indicative.tokenMetadata.buyTaxBps;
  const sellTax = indicative.tokenMetadata.sellTaxBps;
  if (!INTEGER.test(String(buyTax ?? "")) || !INTEGER.test(String(sellTax ?? "")) || buyTax !== "0" || sellTax !== "0") {
    throw new Error("Non-zero or invalid token transfer-tax metadata is not supported in the initial trading flow.");
  }

  const allowanceTarget = String(payload.allowanceTarget || "").toLowerCase();
  const transaction = payload.transaction;
  if (allowanceTarget !== BASE_ALLOWANCE_HOLDER || !transaction || typeof transaction !== "object") {
    throw new Error("The firm quote is missing a valid AllowanceHolder target or transaction.");
  }
  const to = String(transaction.to || "").toLowerCase();
  const data = String(transaction.data || "");
  const value = String(transaction.value ?? "0");
  const gas = String(transaction.gas || "");
  const gasPrice = String(transaction.gasPrice || "");
  if (to !== allowanceTarget) throw new Error("The firm quote transaction target does not match the API-indicated AllowanceHolder.");
  if (!HEX_DATA.test(data) || data.length > 120000) throw new Error("The firm quote contains invalid transaction data.");
  if (!validUint256(value, true) || BigInt(value) !== 0n) throw new Error("Native-token value transfers are not supported in the initial USDC trading flow.");
  if (!positiveInteger(gas) || !positiveInteger(gasPrice)) throw new Error("The firm quote is missing valid gas parameters.");
  if (!payload.zid || typeof payload.zid !== "string") throw new Error("The provider did not return a firm quote identifier.");

  return {
    ...indicative,
    quoteType: "firm",
    quoteId: String(payload.zid).slice(0, 100),
    allowanceTarget,
    transaction: { to, data, value, gas, gasPrice },
    issuedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 30000).toISOString(),
    validityBasis: "PPC local freshness cap; provider response does not expose a verified expiry timestamp.",
    requiresUserSignature: true,
    notSubmitted: true,
    notExecutableByAgent: true,
  };
}
