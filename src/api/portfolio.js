import portfolioCore from "../lib/portfolio-core.cjs";
import multicall from "../lib/multicall.cjs";

const { buildHolding, partitionRegistryTokens, parseRegistryPage, assertBatchResultCount } = portfolioCore;
const { MULTICALL3, encodeAggregate3, decodeAggregate3 } = multicall;
const RPCS = ["https://mainnet.base.org", "https://base-rpc.publicnode.com"];
const BALANCE_OF = "70a08231";
const WORD = (value) => BigInt(value).toString(16).padStart(64, "0");

async function readBatch(calls) {
  const data = encodeAggregate3(calls);
  let lastError;
  for (const rpc of RPCS) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await fetch(rpc, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: MULTICALL3, data }, "latest"] }),
        });
        if (response.status === 429) {
          lastError = new Error("Base RPC rate limited");
          if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 300 * (2 ** attempt)));
          continue;
        }
        if (!response.ok) throw new Error("Base RPC returned HTTP " + response.status);
        const payload = await response.json();
        if (payload.error) throw new Error(payload.error.message || "Base RPC call failed");
        return decodeAggregate3(payload.result);
      } catch (error) {
        lastError = error;
        if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 250 * (2 ** attempt)));
      }
    }
  }
  throw lastError || new Error("Base Multicall request failed");
}

async function loadRegistry() {
  const tokens = [];
  let pageToken = null;
  let pages = 0;
  for (let index = 0; index < 10; index++) {
    const url = new URL("https://api.coinbase.com/v1/tokenized-stocks");
    url.searchParams.set("include_zero_supply", "false");
    url.searchParams.set("page_size", "500");
    if (pageToken) url.searchParams.set("page_token", pageToken);
    const response = await fetch(url);
    if (!response.ok) throw new Error("Coinbase token registry returned HTTP " + response.status);
    const page = parseRegistryPage(await response.json());
    tokens.push(...page.tokens);
    pages++;
    pageToken = page.nextPageToken;
    if (!pageToken) break;
  }
  if (!tokens.length) throw new Error("Coinbase token registry returned no token records");
  return { tokens, complete: !pageToken, pages };
}

async function verifyBaseRpc() {
  let lastError;
  for (const rpc of RPCS) {
    try {
      const response = await fetch(rpc, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      });
      if (!response.ok) throw new Error("Base RPC returned HTTP " + response.status);
      const payload = await response.json();
      if (payload.error) throw new Error(payload.error.message || "Could not verify RPC chain");
      if (Number(BigInt(payload.result)) !== 8453) throw new Error("RPC endpoint is not Base Mainnet");
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("Could not verify Base Mainnet RPC");
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const address = String(req.query?.address || "").trim();
  if (!/^0x[a-fA-F0-9]{40}$/.test(address)) return res.status(400).json({ error: "A valid EVM wallet address is required" });

  let registry;
  try {
    registry = await loadRegistry();
  } catch (error) {
    return res.status(502).json({
      address, chainId: 8453, fetchedAt: new Date().toISOString(),
      registryCount: 0, scannableTokenCount: 0, invalidRegistryTokenCount: 0, registryPages: 0, registryComplete: false, registryError: error.message,
      scanComplete: false, scanStats: { tokensDiscovered: 0, successfulReads: 0, failedReads: 0, holdingsFound: 0 },
      failures: [], holdings: [], source: "Coinbase Tokenized Stocks API + Base Multicall3 eth_call",
      valuationNote: "A failed registry request is not evidence of zero exposure.",
    });
  }

  const { valid: validTokens, invalid: invalidTokens } = partitionRegistryTokens(registry.tokens);

  try {
    await verifyBaseRpc();
  } catch (error) {
    return res.status(502).json({
      address, chainId: 8453, fetchedAt: new Date().toISOString(),
      registryCount: registry.tokens.length, scannableTokenCount: validTokens.length, invalidRegistryTokenCount: invalidTokens.length, registryPages: registry.pages, registryComplete: registry.complete,
      registryError: null, scanComplete: false,
      scanStats: { tokensDiscovered: registry.tokens.length, successfulReads: 0, failedReads: validTokens.length, holdingsFound: 0 },
      failures: [
        ...invalidTokens.map((token) => ({ ...token, error: "Invalid contract address or unsupported token decimals in registry" })),
        { error: error.message },
      ], holdings: [],
      source: "Coinbase Tokenized Stocks API + Base Multicall3 eth_call",
      valuationNote: "Base Mainnet RPC verification failed. No wallet balance conclusion can be drawn.",
    });
  }

  const holdings = [];
  const failures = [];
  let successfulReads = 0;

  for (let offset = 0; offset < validTokens.length; offset += 100) {
    const batch = validTokens.slice(offset, offset + 100);
    const calls = batch.map((token) => ({
      target: token.contract_address,
      callData: "0x" + BALANCE_OF + WORD("0x" + address.slice(2)),
    }));
    try {
      const results = assertBatchResultCount(await readBatch(calls), batch.length);
      results.forEach((result, index) => {
        const token = batch[index];
        if (!result.success || !/^0x[0-9a-f]{64}$/i.test(result.returnData)) {
          failures.push({ address: token.contract_address, symbol: token.symbol, error: "balanceOf call failed" });
          return;
        }
        successfulReads++;
        try {
          const holding = buildHolding({
            address: token.contract_address,
            symbol: token.symbol,
            name: token.name,
            decimals: token.decimals,
            multiplier: token.multiplier,
            navPrice: token.nav_price,
            navUpdatedAt: token.nav_price_updated_at,
            icon: token.icon_url,
            pausedFeatures: token.paused_features,
          }, result.returnData);
          if (holding) holdings.push(holding);
        } catch (error) {
          failures.push({ address: token.contract_address, symbol: token.symbol, error: error.message });
        }
      });
    } catch (error) {
      for (const token of batch) failures.push({ address: token.contract_address, symbol: token.symbol, error: error.message });
    }
  }

  const registryComplete = registry.complete;
  const scanComplete = registryComplete && invalidTokens.length === 0 && failures.length === 0 && successfulReads === validTokens.length;
  return res.status(200).json({
    address,
    chainId: 8453,
    fetchedAt: new Date().toISOString(),
    registryCount: registry.tokens.length,
    scannableTokenCount: validTokens.length,
    invalidRegistryTokenCount: invalidTokens.length,
    registryPages: registry.pages,
    registryComplete,
    registryError: registryComplete ? null : "Coinbase registry pagination is incomplete",
    scanComplete,
    scanStats: {
      tokensDiscovered: registry.tokens.length,
      successfulReads,
      failedReads: failures.length,
      holdingsFound: holdings.length,
    },
    failures: [
      ...invalidTokens.map((token) => ({ ...token, error: "Invalid contract address or unsupported token decimals in registry" })),
      ...failures,
    ],
    holdings,
    source: "Coinbase Tokenized Stocks API + Base Multicall3 eth_call",
    valuationNote: "NAV is an issuer/Chainlink reference value, not an executable bid or ask. Values are withheld when the NAV timestamp is missing or older than 24 hours. A scan marked incomplete must not be interpreted as a zero-holdings result.",
  });
}
