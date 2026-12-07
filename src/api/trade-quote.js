import { evaluateRwaEligibility, getRwaCountryFromRequest } from "../lib/rwa-eligibility.js";

const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

function parseUnits(value, decimals) {
  const text = String(value ?? "").trim();
  if (text.length > 80 || !/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(text)) {
    throw new Error("Enter a positive decimal amount.");
  }
  const [whole, fraction = ""] = text.split(".");
  if (fraction.length > decimals) throw new Error("Amount has more decimal places than this token supports.");
  const scale = 10n ** BigInt(decimals);
  const fractional = fraction.padEnd(decimals, "0");
  const units = BigInt(whole) * scale + BigInt(fractional || "0");
  if (units <= 0n) throw new Error("Amount must be greater than zero.");
  return units.toString();
}

async function readBaseContract(to, data) {
  const rpcs = ["https://mainnet.base.org", "https://base-rpc.publicnode.com"];
  let lastError;
  for (const rpc of rpcs) {
    try {
      const response = await fetch(rpc, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] }),
      });
      if (!response.ok) throw new Error("Base RPC returned HTTP " + response.status);
      const payload = await response.json();
      if (payload.error || typeof payload.result !== "string") throw new Error(payload.error?.message || "Base RPC returned no contract data");
      return payload.result;
    } catch (error) { lastError = error; }
  }
  throw new Error("Base Mainnet contract verification failed: " + (lastError?.message || "RPC unavailable"));
}

export function validateFirmQuote(payload, expected) {
  if (!payload || typeof payload !== "object") throw new Error("The execution provider returned an invalid quote.");
  if (!ADDRESS.test(String(payload.sellToken || "")) || String(payload.sellToken).toLowerCase() !== expected.sellToken.toLowerCase()) {
    throw new Error("The execution provider returned a quote for a different sell token.");
  }
  if (!ADDRESS.test(String(payload.buyToken || "")) || String(payload.buyToken).toLowerCase() !== expected.buyToken.toLowerCase()) {
    throw new Error("The execution provider returned a quote for a different buy token.");
  }
  if (String(payload.sellAmount || "") !== String(expected.sellAmount)) {
    throw new Error("The execution provider returned a quote for a different sell amount.");
  }
  if (payload.taker && String(payload.taker).toLowerCase() !== expected.taker.toLowerCase()) {
    throw new Error("The execution provider returned a quote for a different wallet.");
  }
  return true;
}

function formatWad(value) {
  const scale = 10n ** 18n;
  const whole = value / scale;
  const fraction = (value % scale).toString().padStart(18, "0").replace(/0+$/, "");
  return fraction ? whole.toString() + "." + fraction : whole.toString();
}

async function loadToken(address) {
  const tokens = [];
  let pageToken = null;
  for (let page = 0; page < 10; page++) {
    const url = new URL("https://api.coinbase.com/v1/tokenized-stocks");
    url.searchParams.set("include_zero_supply", "false");
    url.searchParams.set("page_size", "500");
    if (pageToken) url.searchParams.set("page_token", pageToken);
    const response = await fetch(url);
    if (!response.ok) throw new Error("Verified token registry is temporarily unavailable.");
    const payload = await response.json();
    tokens.push(...(Array.isArray(payload.tokens) ? payload.tokens : []));
    pageToken = payload.next_page_token || null;
    if (!pageToken) break;
  }
  if (pageToken) throw new Error("Token registry pagination is incomplete; trading is disabled until verification completes.");
  const token = tokens.find(item => String(item.contract_address || "").toLowerCase() === address.toLowerCase());
  if (!token) throw new Error("This asset is not in the verified Coinbase tokenized-stock registry.");
  if (!Number.isInteger(Number(token.decimals)) || Number(token.decimals) < 0 || Number(token.decimals) > 36) {
    throw new Error("The token has unsupported decimal metadata.");
  }
  const [supplyResult, decimalsResult, multiplierResult, transferPausedResult] = await Promise.all([
    readBaseContract(token.contract_address, "0x18160ddd"),
    readBaseContract(token.contract_address, "0x313ce567"),
    readBaseContract(token.contract_address, "0x1b3ed722"),
    readBaseContract(token.contract_address, "0x165c44bc" + "0".repeat(64)),
  ]);
  if (!/^0x[0-9a-f]{64}$/i.test(supplyResult) || !/^0x[0-9a-f]{64}$/i.test(decimalsResult) || !/^0x[0-9a-f]{64}$/i.test(multiplierResult) || !/^0x[0-9a-f]{64}$/i.test(transferPausedResult)) {
    throw new Error("Onchain token metadata could not be verified; trading is disabled.");
  }
  const supply = BigInt(supplyResult);
  const onchainDecimals = Number(BigInt(decimalsResult));
  const onchainMultiplier = BigInt(multiplierResult);
  const transferPaused = BigInt(transferPausedResult) !== 0n;
  if (supply <= 0n) throw new Error("This registered token has no verified positive onchain supply and is not tradeable.");
  if (onchainDecimals !== Number(token.decimals)) throw new Error("Registry and onchain token decimals do not match. Trading is disabled.");
  if (onchainMultiplier <= 0n) throw new Error("The B20 share multiplier could not be verified. Trading is disabled.");
  if (transferPaused) throw new Error("Transfers are paused by the issuer for this token. Trading is disabled.");
  return { ...token, multiplier: formatWad(onchainMultiplier) };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const asset = String(req.query?.asset || "").trim();
  const side = String(req.query?.side || "").toLowerCase();
  const taker = String(req.query?.taker || "").trim();
  const amount = String(req.query?.amount || "").trim();
  if (!ADDRESS.test(asset) || !ADDRESS.test(taker)) return res.status(400).json({ error: "A valid Base token address and connected wallet address are required." });
  if (side !== "buy" && side !== "sell") return res.status(400).json({ error: "Trade side must be buy or sell." });
  if (!amount) return res.status(400).json({ error: "A trade amount is required." });
  const detectedCountry = getRwaCountryFromRequest(req.headers);
  const eligibility = evaluateRwaEligibility({
    countryHeader: detectedCountry,
    assetAddress: asset,
    env: process.env,
  });
  console.info("rwa_eligibility_decision", JSON.stringify({
    country: detectedCountry || "UNKNOWN",
    asset: asset.toLowerCase(),
    allowed: eligibility.allowed,
    code: eligibility.code,
    timestamp: new Date().toISOString(),
  }));
  if (!eligibility.allowed) {
    const status = ["PLATFORM_POLICY_NOT_CONFIGURED", "PLATFORM_POLICY_INVALID", "BLOCKLIST_POLICY_INVALID", "ASSET_RULES_NOT_CONFIGURED", "ASSET_RULES_MISSING", "ASSET_RULES_INVALID"].includes(eligibility.code) ? 503 : 403;
    return res.status(status).json({ error: eligibility.reason, code: eligibility.code });
  }
  if (!process.env.ZEROX_API_KEY) return res.status(503).json({ error: "Trading quotes are not configured yet. The 0x API key and RWA access must be configured by the app operator." });

  try {
    const token = await loadToken(asset);
    const sellToken = side === "buy" ? USDC_BASE : token.contract_address;
    const buyToken = side === "buy" ? token.contract_address : USDC_BASE;
    const sellDecimals = side === "buy" ? 6 : Number(token.decimals);
    const sellAmount = parseUnits(amount, sellDecimals);
    const params = new URLSearchParams({
      chainId: "8453",
      sellToken,
      buyToken,
      sellAmount,
      taker,
    });
    const response = await fetch("https://api.0x.org/swap/allowance-holder/quote?" + params.toString(), {
      headers: { "0x-api-key": process.env.ZEROX_API_KEY, "0x-version": "v2" },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = payload?.reason || payload?.message || payload?.validationErrors?.[0]?.reason;
      return res.status(response.status === 429 ? 503 : 502).json({
        error: "A firm trade quote could not be produced.",
        detail: typeof detail === "string" ? detail.slice(0, 240) : "The execution provider rejected this request. Check RWA access, asset eligibility and liquidity.",
      });
    }
    validateFirmQuote(payload, { sellToken, buyToken, sellAmount, taker });
    if (payload.liquidityAvailable !== true || !payload.transaction?.to || !payload.transaction?.data) {
      return res.status(409).json({ error: "No executable liquidity is currently available for this trade size." });
    }
    if (payload.issues?.balance) {
      return res.status(409).json({ error: "The connected wallet does not have enough of the sell token for this trade size." });
    }
    if (payload.issues?.simulationIncomplete === true) {
      return res.status(409).json({ error: "The provider could not complete transaction simulation. Trading is disabled for this quote." });
    }
    if (!payload.sellAmount || !payload.buyAmount || !payload.minBuyAmount) {
      return res.status(502).json({ error: "The execution provider returned an incomplete quote." });
    }
    const transaction = payload.transaction;
    if (!ADDRESS.test(String(transaction.to || "")) || !/^0x[0-9a-f]+$/i.test(String(transaction.data || "")) || String(transaction.data).length < 10) {
      return res.status(502).json({ error: "The execution provider returned malformed transaction data." });
    }
    if (transaction.from && String(transaction.from).toLowerCase() !== taker.toLowerCase()) {
      return res.status(502).json({ error: "The execution provider returned a transaction for a different wallet." });
    }
    if (transaction.chainId && Number(transaction.chainId) !== 8453) {
      return res.status(502).json({ error: "The execution provider returned a transaction for a different network." });
    }
    return res.status(200).json({
      chainId: 8453,
      side,
      asset: { address: token.contract_address, symbol: token.symbol, name: token.name, decimals: Number(token.decimals), multiplier: token.multiplier },
      quote: {
        sellToken: payload.sellToken,
        buyToken: payload.buyToken,
        sellAmount: payload.sellAmount,
        buyAmount: payload.buyAmount,
        minBuyAmount: payload.minBuyAmount,
        liquidityAvailable: payload.liquidityAvailable,
        gas: payload.gas,
        gasPrice: payload.gasPrice,
        fees: payload.fees || null,
        route: payload.route || null,
        issues: payload.issues || null,
      },
      transaction: payload.transaction,
      allowanceTarget: payload.issues?.allowance?.spender || payload.allowanceTarget || null,
      provider: "0x Swap API v2 · Base Mainnet",
      fetchedAt: new Date().toISOString(),
      expiresAt: Date.now() + 30_000,
      executionNote: "This is a firm unsigned quote. No approval or swap has been submitted. The wallet owner must review and sign each transaction.",
    });
  } catch (error) {
    return res.status(400).json({ error: error instanceof Error ? error.message : "Could not prepare a trade quote." });
  }
}
