const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const HEX_DATA = /^0x(?:[a-fA-F0-9]{2})+$/;
const INTEGER = /^(?:0|[1-9][0-9]*)$/;
const BASE_CHAIN_ID = 8453;
export const UNISWAP_PERMIT2 = "0x000000000022d473030f116ddee9f6b43ac78ba3";
const APPROVE_SELECTOR = "0x095ea7b3";
const MAX_UINT256 = (1n << 256n) - 1n;
const MAX_UINT160 = (1n << 160n) - 1n;

function validAmount(value, allowZero = false) {
  const text = String(value ?? "");
  if (text.length > 78 || !INTEGER.test(text)) return false;
  const amount = BigInt(text);
  return amount <= MAX_UINT256 && (allowZero || amount > 0n);
}

function normalizeTransaction(tx, { wallet, token, allowZeroValue = true } = {}) {
  if (!tx || typeof tx !== "object" || Array.isArray(tx)) throw new Error("Uniswap returned an invalid transaction.");
  const to = String(tx.to || "").toLowerCase();
  const from = String(tx.from || "").toLowerCase();
  const data = String(tx.data || "");
  const chainId = Number(tx.chainId);
  const valueText = String(tx.value ?? "0");
  let value;
  try { value = BigInt(valueText); } catch { throw new Error("Uniswap returned an invalid transaction value."); }
  if (!ADDRESS.test(to) || from !== wallet || chainId !== BASE_CHAIN_ID || !HEX_DATA.test(data) || data.length > 120000 || value < 0n || value > MAX_UINT256 || (!allowZeroValue && value !== 0n)) {
    throw new Error("Uniswap transaction does not match the connected Base wallet and supported transaction bounds.");
  }
  if (token && to !== token) throw new Error("Uniswap approval transaction targets a different token contract.");
  const gasLimit = tx.gasLimit == null ? null : String(tx.gasLimit);
  const gasPrice = tx.gasPrice == null ? null : String(tx.gasPrice);
  const maxFeePerGas = tx.maxFeePerGas == null ? null : String(tx.maxFeePerGas);
  const maxPriorityFeePerGas = tx.maxPriorityFeePerGas == null ? null : String(tx.maxPriorityFeePerGas);
  for (const fee of [gasLimit, gasPrice, maxFeePerGas, maxPriorityFeePerGas].filter(Boolean)) {
    if (!validAmount(fee)) throw new Error("Uniswap transaction contains invalid gas parameters.");
  }
  return { to, from, data, value: value.toString(), chainId, gasLimit, gasPrice, maxFeePerGas, maxPriorityFeePerGas };
}

function decodeApprove(data) {
  const normalized = String(data || "").toLowerCase();
  if (!normalized.startsWith(APPROVE_SELECTOR) || normalized.length !== 2 + 8 + 64 + 64) {
    throw new Error("Uniswap approval is not a standard ERC-20 approve call.");
  }
  const spender = "0x" + normalized.slice(10 + 24, 10 + 64);
  const amount = BigInt("0x" + normalized.slice(74, 138));
  if (!ADDRESS.test(spender)) throw new Error("Uniswap approval contains an invalid spender.");
  return { spender, amount: amount.toString() };
}

export function normalizeUniswapApprovalResponse(payload, request) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Uniswap returned an invalid approval response.");
  const wallet = String(request.walletAddress || "").toLowerCase();
  const token = String(request.token || "").toLowerCase();
  const amount = String(request.amount || "");
  if (!ADDRESS.test(wallet) || !ADDRESS.test(token) || !validAmount(amount) || Number(request.chainId) !== BASE_CHAIN_ID) {
    throw new Error("The Uniswap approval request is not bound to a valid Base wallet, token and amount.");
  }
  const cancel = payload.cancel == null ? null : normalizeTransaction(payload.cancel, { wallet, token, allowZeroValue:true });
  const approval = payload.approval == null ? null : normalizeTransaction(payload.approval, { wallet, token, allowZeroValue:true });
  for (const [kind, transaction] of [["cancel", cancel], ["approval", approval]]) {
    if (!transaction) continue;
    if (transaction.value !== "0") throw new Error("Uniswap approval transactions cannot transfer native value.");
    if (transaction.gasLimit && BigInt(transaction.gasLimit) > 10000000n) throw new Error("Uniswap approval gas limit exceeds the supported safety bound.");
    const decoded = decodeApprove(transaction.data);
    if (decoded.spender !== UNISWAP_PERMIT2 || (kind === "cancel" ? decoded.amount !== "0" : decoded.amount !== amount)) {
      throw new Error("Uniswap approval calldata does not match the exact Permit2 allowance request.");
    }
  }
  return {
    requestId: String(payload.requestId || "").slice(0, 120),
    approval,
    cancel,
    gasFee: payload.gasFee == null ? null : String(payload.gasFee),
    cancelGasFee: payload.cancelGasFee == null ? null : String(payload.cancelGasFee),
    approvalRequired: Boolean(approval || cancel),
    permit2: UNISWAP_PERMIT2,
    wallet,
    token,
    amount,
    chainId: BASE_CHAIN_ID,
  };
}

export function normalizeUniswapClassicQuote(payload, request) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !payload.quote || typeof payload.quote !== "object" || Array.isArray(payload.quote)) {
    throw new Error("Uniswap returned an invalid Classic quote response.");
  }
  if (String(payload.routing || "").toUpperCase() !== "CLASSIC") throw new Error("Only Uniswap Classic V2/V3/V4 routes are supported for execution.");
  const quote = payload.quote;
  const input = quote.input || {};
  const output = quote.output || {};
  const wallet = String(request.swapper || "").toLowerCase();
  const sellToken = String(input.token || "").toLowerCase();
  const buyToken = String(output.token || "").toLowerCase();
  const sellAmount = String(input.amount || "");
  const buyAmount = String(output.amount || "");
  const minBuyAmount = String(output.minimumAmount || "");
  const recipient = output.recipient == null ? wallet : String(output.recipient).toLowerCase();
  const chainIds = [quote.chainId, input.chainId, output.chainId].filter(value => value != null).map(Number);
  const chainId = chainIds[0] ?? BASE_CHAIN_ID;
  if (!ADDRESS.test(wallet) || chainId !== BASE_CHAIN_ID || chainIds.some(value => value !== BASE_CHAIN_ID) ||
      sellToken !== String(request.tokenIn || "").toLowerCase() ||
      buyToken !== String(request.tokenOut || "").toLowerCase() ||
      !ADDRESS.test(recipient) || recipient !== wallet ||
      sellAmount !== String(request.amount || "") ||
      !validAmount(sellAmount) || !validAmount(buyAmount) || !validAmount(minBuyAmount) ||
      BigInt(minBuyAmount) > BigInt(buyAmount) ||
      (quote.swapper && String(quote.swapper).toLowerCase() !== wallet)) {
    throw new Error("Uniswap Classic quote does not match the exact Base wallet, token pair and input amount.");
  }
  let permitData = null;
  if (payload.permitData != null) {
    const permit = payload.permitData;
    if (!permit || typeof permit !== "object" || !permit.domain || !permit.values || !permit.types ||
        Number(permit.domain.chainId) !== BASE_CHAIN_ID ||
        String(permit.domain.verifyingContract || "").toLowerCase() !== UNISWAP_PERMIT2 ||
        String(permit.values.details?.token || "").toLowerCase() !== sellToken ||
        String(permit.values.details?.amount || "") !== sellAmount ||
        BigInt(sellAmount) > MAX_UINT160 ||
        !ADDRESS.test(String(permit.values.spender || ""))) {
      throw new Error("Uniswap returned Permit2 data that does not match the requested Base token and exact amount.");
    }
    permitData = permit;
  }
  const swapTransaction = payload.swapTransaction == null ? null : normalizeTransaction(payload.swapTransaction, { wallet, allowZeroValue:true });
  const quoteId = String(payload.requestId || "").slice(0, 120);
  return {
    provider: "Uniswap Trading API",
    providerId: "uniswap",
    routing: "CLASSIC",
    chainId: BASE_CHAIN_ID,
    swapper: wallet,
    sellToken,
    buyToken,
    sellAmount,
    buyAmount,
    minBuyAmount,
    quote,
    permitData,
    swapTransaction,
    requestId: quoteId,
    issuedAt: new Date().toISOString(),
    indicativeOnly: false,
    executionSupported: true,
    requiresPermitSignature: Boolean(permitData),
  };
}

export function buildUniswapSwapRequest(quoteState, signature) {
  if (!quoteState || quoteState.providerId !== "uniswap" || quoteState.routing !== "CLASSIC" || quoteState.chainId !== BASE_CHAIN_ID || !quoteState.quote) {
    throw new Error("A verified Uniswap Classic quote is required.");
  }
  if (quoteState.permitData) {
    if (typeof signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(signature)) throw new Error("A fresh Permit2 signature from this exact quote is required.");
    return { quote: quoteState.quote, permitData: quoteState.permitData, signature, simulateTransaction:true };
  }
  if (signature) throw new Error("A Permit2 signature must not be attached to a quote that did not request one.");
  return { quote: quoteState.quote, simulateTransaction:true };
}

export function normalizeUniswapSwapResponse(payload, quoteState) {
  const wallet = String(quoteState?.swapper || "").toLowerCase();
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Uniswap returned an invalid swap response.");
  const transaction = normalizeTransaction(payload.swap, { wallet, allowZeroValue:true });
  if (transaction.value !== "0") throw new Error("Native-value transfers are not supported for the initial tokenized-stock swap flow.");
  return {
    transaction,
    requestId: String(payload.requestId || "").slice(0, 120),
    gasFee: payload.gasFee == null ? null : String(payload.gasFee),
    providerId: "uniswap",
    quoteRequestId: quoteState.requestId,
    chainId: BASE_CHAIN_ID,
    swapper: wallet,
    sellToken: quoteState.sellToken,
    buyToken: quoteState.buyToken,
    sellAmount: quoteState.sellAmount,
    buyAmount: quoteState.buyAmount,
    minBuyAmount: quoteState.minBuyAmount,
    issuedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 30000).toISOString(),
    validityBasis: "PPC local freshness cap; Uniswap response does not expose a verified expiry timestamp.",
    requiresUserSignature: true,
    notSubmitted: true,
  };
}


async function postUniswap(endpoint, body, apiKey, fetchImpl, timeoutMs) {
  if (!apiKey) throw new Error("Uniswap API key is not configured.");
  const response = await fetchImpl("https://trade-api.gateway.uniswap.org/v1/" + endpoint, {
    method:"POST",
    headers:{
      "x-api-key":apiKey,
      "Content-Type":"application/json",
      "Accept":"application/json",
      "x-universal-router-version":"2.2.0",
      "x-permit2-disabled":"false",
    },
    body:JSON.stringify(body),
    cache:"no-store",
    signal:AbortSignal.timeout(Number.isInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 30000 ? timeoutMs : 8000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error("Uniswap " + endpoint + " request failed (" + response.status + "): " + String(payload.detail || payload.message || payload.error || "Provider request failed").slice(0, 180));
  }
  return payload;
}

export async function fetchUniswapApproval({ request, apiKey, fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const payload = await postUniswap("check_approval", {
    walletAddress:String(request.walletAddress || "").toLowerCase(),
    token:String(request.token || "").toLowerCase(),
    amount:String(request.amount || ""),
    chainId:BASE_CHAIN_ID,
    tokenOut:String(request.tokenOut || "").toLowerCase(),
    tokenOutChainId:BASE_CHAIN_ID,
    includeGasInfo:true,
  }, apiKey, fetchImpl, timeoutMs);
  return normalizeUniswapApprovalResponse(payload, { ...request, chainId:BASE_CHAIN_ID });
}

export async function fetchUniswapClassicQuote({ request, apiKey, fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const payload = await postUniswap("quote", {
    type:"EXACT_INPUT",
    amount:String(request.sellAmount || ""),
    tokenInChainId:BASE_CHAIN_ID,
    tokenOutChainId:BASE_CHAIN_ID,
    tokenIn:String(request.sellToken || "").toLowerCase(),
    tokenOut:String(request.buyToken || "").toLowerCase(),
    swapper:String(request.taker || "").toLowerCase(),
    slippageTolerance:1,
    routingPreference:"BEST_PRICE",
    protocols:["V2","V3","V4"],
    permitAmount:"EXACT",
  }, apiKey, fetchImpl, timeoutMs);
  return normalizeUniswapClassicQuote(payload, {
    swapper:request.taker,
    tokenIn:request.sellToken,
    tokenOut:request.buyToken,
    amount:request.sellAmount,
  });
}

export async function fetchUniswapClassicSwap({ quoteState, signature, request, apiKey, fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const validatedQuote = normalizeUniswapClassicQuote({
    routing:quoteState?.routing,
    quote:quoteState?.quote,
    permitData:quoteState?.permitData,
    requestId:quoteState?.requestId,
  }, {
    swapper:request?.taker,
    tokenIn:request?.sellToken,
    tokenOut:request?.buyToken,
    amount:request?.sellAmount,
  });
  const body = buildUniswapSwapRequest(validatedQuote, signature);
  const payload = await postUniswap("swap", body, apiKey, fetchImpl, timeoutMs);
  return normalizeUniswapSwapResponse(payload, validatedQuote);
}
