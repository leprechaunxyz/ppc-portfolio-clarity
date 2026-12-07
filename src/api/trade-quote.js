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
  const supplyResponse = await fetch("https://api.coinbase.com/v1/tokenized-stocks/total-supply/" + encodeURIComponent(token.contract_address));
  if (!supplyResponse.ok) throw new Error("Token supply could not be verified; trading is disabled.");
  const supply = Number((await supplyResponse.text()).trim());
  if (!Number.isFinite(supply) || supply <= 0) throw new Error("This registered token has no verified positive supply and is not tradeable.");
  return token;
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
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
  const allowedCountries = String(process.env.RWA_ALLOWED_COUNTRIES || "").split(",").map(value => value.trim().toUpperCase()).filter(Boolean);
  const country = String(req.headers?.["cf-ipcountry"] || req.headers?.["x-vercel-ip-country"] || "").trim().toUpperCase();
  if (!allowedCountries.length) return res.status(503).json({ error: "Trading is disabled until the operator configures an issuer-reviewed jurisdiction allowlist." });
  if (!country || country === "XX" || country === "T1") return res.status(403).json({ error: "Your region could not be verified. Trading is unavailable." });
  if (country === "US" || !allowedCountries.includes(country)) return res.status(403).json({ error: "This tokenized security is not enabled for trading in your detected jurisdiction." });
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
    return res.status(200).json({
      chainId: 8453,
      side,
      asset: { address: token.contract_address, symbol: token.symbol, name: token.name, decimals: Number(token.decimals) },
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
      executionNote: "This is a firm unsigned quote. No approval or swap has been submitted. The wallet owner must review and sign each transaction.",
    });
  } catch (error) {
    return res.status(400).json({ error: error instanceof Error ? error.message : "Could not prepare a trade quote." });
  }
}
