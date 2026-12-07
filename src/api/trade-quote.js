import { fetchCoinbaseTokenRegistry } from "../lib/token-registry.js";
import { evaluateRwaEligibility, getRwaCountryFromRequest, isEligibilityPolicyConfigured } from "../lib/rwa-eligibility.js";
import { BASE_ALLOWANCE_HOLDER, normalizeZeroExPrice, normalizeZeroExFirmQuote } from "../lib/zeroex-quote.js";
import { verifyZeroExSignedResponse } from "../lib/zeroex-signature.js";

const BASE_CHAIN_ID = 8453;
const BASE_USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bdA02913".toLowerCase();
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const INTEGER = /^[0-9]+$/;

function policyStatus() {
  const eligibilityPolicyConfigured = isEligibilityPolicyConfigured(process.env);
  const routingConfigured = Boolean(process.env.ZERO_EX_API_KEY);
  return { routingConfigured, eligibilityPolicyConfigured, tradingEnabled: routingConfigured && eligibilityPolicyConfigured };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") {
    return res.status(200).json({
      chainId: BASE_CHAIN_ID,
      provider: "0x Swap API",
      ...policyStatus(),
      supportedSpendTokens: [{ address: BASE_USDC, symbol: "USDC", decimals: 6 }],
    });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!process.env.ZERO_EX_API_KEY) {
    return res.status(503).json({ error: "DEX routing is not configured. Add ZERO_EX_API_KEY as a server-side Worker secret." });
  }

  const body = req.body || {};
  const mode = String(body.mode || "price");
  if (!["price", "firm"].includes(mode)) return res.status(400).json({ error: "Unsupported quote mode." });
  const chainId = Number(body.chainId || BASE_CHAIN_ID);
  const sellToken = String(body.sellToken || "").toLowerCase();
  const buyToken = String(body.buyToken || "").toLowerCase();
  const sellAmount = String(body.sellAmount || "");
  const taker = String(body.taker || "").toLowerCase();
  const assetAddress = String(body.assetAddress || "").toLowerCase();

  if (chainId !== BASE_CHAIN_ID || !ADDRESS.test(sellToken) || !ADDRESS.test(buyToken) || sellToken === buyToken || !INTEGER.test(sellAmount) || sellAmount.length > 78 || BigInt(sellAmount) <= 0n || !ADDRESS.test(taker)) {
    return res.status(400).json({ error: "A valid Base token pair, positive base-unit sell amount and connected wallet address are required." });
  }
  if (![sellToken, buyToken].includes(assetAddress)) {
    return res.status(400).json({ error: "The tokenized-equity asset address must match one side of the requested pair." });
  }
  if (body.nonUsPersonAttested !== true) {
    return res.status(403).json({ error: "The issuer requires eligible non-U.S.-person status. Confirm the required eligibility attestation before requesting a trade route." });
  }

  try {
    const registry = await fetchCoinbaseTokenRegistry();
    const asset = registry.tokens.find((token) => token.address === assetAddress);
    if (!asset) return res.status(403).json({ error: "This token is not present in the verified Coinbase Base tokenized-stock registry." });
    if (!Number.isInteger(Number(asset.decimals)) || Number(asset.decimals) < 0 || Number(asset.decimals) > 36) {
      return res.status(403).json({ error: "The token's decimal metadata is unavailable or invalid." });
    }
    if (!Array.isArray(asset.pausedFeatures) || asset.pausedFeatures.length > 0) {
      return res.status(403).json({ error: "The issuer has paused one or more features for this asset. Trading is disabled until the issuer status is reviewed." });
    }

    const paymentToken = sellToken === assetAddress ? buyToken : sellToken;
    if (paymentToken !== BASE_USDC) {
      return res.status(400).json({ error: "The initial Base trading route supports native USDC as the payment asset." });
    }

    const eligibility = evaluateRwaEligibility({
      countryHeader: getRwaCountryFromRequest(req.headers),
      assetAddress,
      env: process.env,
    });
    if (!eligibility.allowed) {
      return res.status(403).json({ error: eligibility.reason, code: eligibility.code });
    }

    const params = new URLSearchParams({ chainId: String(BASE_CHAIN_ID), sellToken, buyToken, sellAmount, taker, slippagePpm: "10000" });
    const endpoint = mode === "firm" ? "quote" : "price";
    const providerUrl = "https://api.0x.org/swap/allowance-holder/" + endpoint + "?" + params.toString();
    const providerResponse = await fetch(providerUrl, {
      headers: { "0x-api-key": process.env.ZERO_EX_API_KEY, "0x-version": "v2", accept: "application/json", "accept-signature": "sig=()" },
      cache: "no-store",
    });
    const providerBody = new Uint8Array(await providerResponse.arrayBuffer());
    let providerPayload = {};
    if (providerBody.length) {
      try { providerPayload = JSON.parse(new TextDecoder().decode(providerBody)); } catch {}
    }
    if (!providerResponse.ok) {
      return res.status(502).json({ error: "The DEX routing provider could not return a " + (mode === "firm" ? "firm quote" : "price") + ".", providerStatus: providerResponse.status, providerMessage: String(providerPayload.reason || providerPayload.message || "Provider request failed").slice(0, 240) });
    }
    await verifyZeroExSignedResponse({
      requestUrl: providerUrl,
      method: "GET",
      status: providerResponse.status,
      headers: providerResponse.headers,
      body: providerBody,
    });

    if (mode === "firm" && providerPayload.issues?.allowance) {
      const target = String(providerPayload.allowanceTarget || "").toLowerCase();
      const spender = String(providerPayload.issues.allowance.spender || "").toLowerCase();
      if (!ADDRESS.test(target) || spender !== target || target !== BASE_ALLOWANCE_HOLDER) {
        return res.status(502).json({ error: "The provider allowance spender did not match the official Base AllowanceHolder." });
      }
      return res.status(409).json({
        error: "The exact token allowance is still required before a firm quote can be prepared.",
        approvalRequired: true,
        approvalSpender: target,
        approvalAmount: sellAmount,
        sellToken,
      });
    }

    if (mode === "firm") {
      const firmQuote = normalizeZeroExFirmQuote(providerPayload, { sellToken, buyToken, sellAmount });
      return res.status(200).json({
        firmQuote,
        asset: { address: asset.address, symbol: asset.symbol, name: asset.name, decimals: asset.decimals },
        paymentToken: { address: BASE_USDC, symbol: "USDC", decimals: 6 },
        eligibility: { allowed: true, country: eligibility.country },
        sourceCoverage: { providerCount: 1, providers: ["0x Swap API"], routeSources: firmQuote.route.sources },
      });
    }

    const quote = normalizeZeroExPrice(providerPayload, { sellToken, buyToken, sellAmount });
    return res.status(200).json({
      quote,
      asset: { address: asset.address, symbol: asset.symbol, name: asset.name, decimals: asset.decimals },
      paymentToken: { address: BASE_USDC, symbol: "USDC", decimals: 6 },
      eligibility: { allowed: true, country: eligibility.country },
      sourceCoverage: { providerCount: 1, providers: ["0x Swap API"], routeSources: quote.route.sources },
    });
  } catch (error) {
    return res.status(502).json({ error: error?.message || "Could not prepare the DEX quote." });
  }
}
