import { fetchCoinbaseTokenRegistry } from "./token-registry.js";
import { readB20TransferPolicyState } from "./b20-transfer-policy.js";

const BASE_CHAIN_ID = 8453;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const COINBASE_REGISTRY_URL = "https://api.coinbase.com/v1/tokenized-stocks";

function finiteNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized)) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function metric(value, digits = 4) {
  const number = finiteNumber(value);
  if (number == null) return null;
  return number.toLocaleString("en-US", { maximumFractionDigits: digits });
}

function positiveMetric(value) {
  const number = finiteNumber(value);
  return number != null && number > 0 ? number : null;
}

function marketEvidence(pair, address, retrievedAt, index) {
  const base = pair.baseToken || {};
  const quote = pair.quoteToken || {};
  const baseIsAsset = String(base.address || "").toLowerCase() === address;
  const asset = baseIsAsset ? base : quote;
  const counter = baseIsAsset ? quote : base;
  const pairAddress = String(pair.pairAddress || "").toLowerCase();
  if (!ADDRESS.test(pairAddress)) return null;
  const details = [
    "Retrieved at " + retrievedAt + ".",
    "DEX market observation only; not an executable quote or issuer NAV.",
    baseIsAsset && positiveMetric(pair.priceUsd) != null ? "Observed base-token USD price: $" + metric(positiveMetric(pair.priceUsd), 8) + "." : "",
    positiveMetric(pair.liquidity?.usd) != null ? "Reported pool liquidity: $" + metric(positiveMetric(pair.liquidity.usd), 2) + "." : "",
    positiveMetric(pair.volume?.h24) != null ? "Reported 24-hour pool volume: $" + metric(positiveMetric(pair.volume.h24), 2) + "." : "",
    finiteNumber(pair.priceChange?.h24) != null ? "Reported 24-hour price change: " + metric(pair.priceChange.h24, 2) + "%." : "",
  ].filter(Boolean).join(" ");
  return {
    id: "TDEX" + index,
    kind: "market_observation",
    title: String(pair.dexId || "Base DEX") + " pool · " + String(asset.symbol || "Asset") + "/" + String(counter.symbol || "Pair"),
    source: "DexScreener",
    publishedAt: "",
    retrievedAt,
    url: "https://dexscreener.com/base/" + pairAddress,
    excerpt: details.slice(0, 1200),
  };
}


function decodeUint256Hex(value) {
  const raw = String(value || "");
  if (!/^0x[0-9a-f]{64}$/i.test(raw)) return null;
  try { return BigInt(raw); } catch { return null; }
}

function formatTokenUnits(rawAmount, decimals) {
  const scale = 10n ** BigInt(decimals);
  const whole = rawAmount / scale;
  const remainder = rawAmount % scale;
  if (decimals === 0 || remainder === 0n) return whole.toString();
  const fraction = remainder.toString().padStart(decimals, "0").replace(/0+$/, "");
  return whole.toString() + "." + fraction;
}

async function collectDirectErc20State({ provider, address, symbol, retrievedAt }) {
  try {
    const [supplyRaw, decimalsRaw] = await Promise.all([
      provider.call({ to: address, data: "0x18160ddd" }),
      provider.call({ to: address, data: "0x313ce567" }),
    ]);
    const totalSupply = decodeUint256Hex(supplyRaw);
    const decimalsValue = decodeUint256Hex(decimalsRaw);
    if (totalSupply == null || decimalsValue == null || decimalsValue > 36n) return null;
    const decimals = Number(decimalsValue);
    return {
      id: "TSTATE1",
      kind: "token_contract_state",
      title: (symbol || "Token") + " direct Base ERC-20 contract state",
      source: "Base token contract · read-only eth_call",
      publishedAt: "",
      retrievedAt,
      url: "https://basescan.org/address/" + address,
      excerpt: [
        "Read directly from the exact verified Base contract at " + retrievedAt + ".",
        "ERC-20 totalSupply(): " + formatTokenUnits(totalSupply, decimals) + " tokens using on-chain decimals " + decimals + ".",
        "Raw totalSupply integer: " + totalSupply.toString() + ".",
        "This is direct contract state, not issuer NAV, circulating supply, holder concentration, or an executable quote.",
      ].join(" ").slice(0, 1000),
    };
  } catch {
    return null;
  }
}

function safeStoredMetric(value) {
  if (typeof value !== "number" && typeof value !== "string") return "";
  const normalized = String(value).trim();
  if (!/^[+]?(?:\d+\.?\d*|\.\d+)(?:e[+]?\d+)?$/i.test(normalized)) return "";
  const number = Number(normalized);
  return Number.isFinite(number) && number > 0 ? normalized.slice(0, 80) : "";
}

function safePausedFeatures(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed) || parsed.some(item => typeof item !== "string")) return null;
    return parsed.map(item => item.trim().slice(0, 60)).filter(Boolean).slice(0, 8);
  } catch {
    return null;
  }
}

/**
 * Reads the latest scheduled monitor snapshot for one exact Base contract.
 * It never creates tables, updates cursors, or reads wallet-scoped alert records.
 */
export async function collectAgentMonitoringEvidence({ db, asset = {}, now = Date.now() } = {}) {
  const address = String(asset.contractAddress || asset.address || "").toLowerCase();
  if (Number(asset.chainId) !== BASE_CHAIN_ID || !ADDRESS.test(address)) {
    return { evidence: [], status: "skipped_invalid_asset", retrievedAt: new Date(now).toISOString() };
  }
  if (!db || typeof db.prepare !== "function") {
    return { evidence: [], status: "unavailable", retrievedAt: new Date(now).toISOString() };
  }

  const retrievedAt = new Date(now).toISOString();
  try {
    const row = await db.prepare(
      "SELECT address,symbol,total_supply,paused_features,nav_price,nav_updated_at,multiplier,market_price_usd,liquidity_usd,market_observed_at,last_checked_at,status,error FROM token_monitoring_state WHERE address=? LIMIT 1"
    ).bind(address).first();
    if (!row) return { evidence: [], status: "not_found", retrievedAt };

    const checkedAt = Date.parse(String(row.last_checked_at || ""));
    const ageMs = Number.isFinite(checkedAt) ? now - checkedAt : Number.POSITIVE_INFINITY;
    const fresh = row.status === "success" && ageMs >= 0 && ageMs <= 2 * 60 * 60 * 1000;
    const symbol = /^[A-Z0-9.]{1,12}$/.test(String(row.symbol || "").toUpperCase())
      ? String(row.symbol).toUpperCase()
      : String(asset.symbol || "ASSET").toUpperCase().slice(0, 12);
    const checkedLabel = Number.isFinite(checkedAt) ? new Date(checkedAt).toISOString() : "unknown";
    const ageLabel = Number.isFinite(ageMs) && ageMs >= 0 ? Math.round(ageMs / 60000) + " minutes" : "unknown";
    const status = fresh ? "fresh" : row.status === "success" ? "stale" : "error";
    const paused = fresh ? safePausedFeatures(row.paused_features) : [];
    const issuerDetails = [
      "Scheduled monitor status: " + status + ".",
      "Last checked: " + checkedLabel + " (" + ageLabel + " ago).",
      fresh && safeStoredMetric(row.total_supply) ? "Reported token supply: " + safeStoredMetric(row.total_supply) + "." : "",
      fresh ? (paused === null ? "Paused features: unknown (issuer metadata missing or malformed)." : "Paused features: " + (paused.length ? paused.join(", ") : "none reported") + ".") : "",
      fresh && safeStoredMetric(row.multiplier) ? "Token-to-share multiplier: " + safeStoredMetric(row.multiplier) + "." : "",
      fresh && safeStoredMetric(row.nav_price) ? "Issuer NAV/reference value: " + safeStoredMetric(row.nav_price) + (row.nav_updated_at ? " updated at " + String(row.nav_updated_at).slice(0, 60) : "") + "; not a DEX price or executable quote." : "",
      status === "error" && row.error ? "Latest monitor error: " + String(row.error).replace(/\s+/g, " ").slice(0, 180) + "." : "",
      !fresh ? "Cached issuer values are omitted because the latest monitor result is not fresh and successful." : "",
    ].filter(Boolean).join(" ");
    const evidence = [{
      id: "TMON1",
      kind: "issuer_monitor_snapshot",
      title: symbol + " scheduled issuer monitor snapshot",
      source: "PPC scheduled Base token monitor",
      publishedAt: "",
      retrievedAt,
      url: COINBASE_REGISTRY_URL,
      excerpt: issuerDetails.slice(0, 1200),
    }];

    if (fresh) {
      const marketPrice = safeStoredMetric(row.market_price_usd);
      const liquidity = safeStoredMetric(row.liquidity_usd);
      const marketObservedAt = String(row.market_observed_at || "").slice(0, 60);
      const marketObservedMs = Date.parse(marketObservedAt);
      const marketFresh = Number.isFinite(marketObservedMs) && now - marketObservedMs >= 0 && now - marketObservedMs <= 2 * 60 * 60 * 1000;
      if (marketFresh && (marketPrice || liquidity)) {
        evidence.push({
          id: "TMON2",
          kind: "market_monitor_snapshot",
          title: symbol + " scheduled Base market monitor snapshot",
          source: "PPC scheduled monitor · DexScreener",
          publishedAt: "",
          retrievedAt,
          url: "https://api.dexscreener.com/latest/dex/tokens/" + address,
          excerpt: [
            "Scheduled market monitor status: fresh.",
            marketObservedAt ? "Market observation timestamp: " + marketObservedAt + "." : "",
            marketPrice ? "Observed market USD price: $" + marketPrice + "." : "",
            liquidity ? "Reported pool liquidity: $" + liquidity + "." : "",
            "Cached market observations are not executable quotes.",
          ].filter(Boolean).join(" ").slice(0, 1000),
        });
      }
    }
    return { evidence, status, retrievedAt };
  } catch {
    return { evidence: [], status: "unavailable", retrievedAt };
  }
}



function safeBlockNumber(value) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const normalized = String(value).trim();
  if (!/^\d{1,16}$/.test(normalized)) return null;
  const number = Number(normalized);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

/**
 * Reads the latest global token-level Base Transfer scan checkpoint.
 * This is not wallet-specific and never reads transfer event payloads or mutates the cursor.
 */
export async function collectAgentTransferMonitoringEvidence({ db, asset = {}, now = Date.now() } = {}) {
  const address = String(asset.contractAddress || asset.address || "").toLowerCase();
  if (Number(asset.chainId) !== BASE_CHAIN_ID || !ADDRESS.test(address)) {
    return { evidence: [], status: "skipped_invalid_asset", retrievedAt: new Date(now).toISOString() };
  }
  if (!db || typeof db.prepare !== "function") {
    return { evidence: [], status: "unavailable", retrievedAt: new Date(now).toISOString() };
  }
  const retrievedAt = new Date(now).toISOString();
  try {
    const row = await db.prepare(
      "SELECT address,symbol,last_scanned_block,last_checked_at,status,error,pending_from_block,pending_to_block FROM token_transfer_monitor_state WHERE address=? LIMIT 1"
    ).bind(address).first();
    if (!row) return { evidence: [], status: "not_found", retrievedAt };

    const checkedAt = Date.parse(String(row.last_checked_at || ""));
    const ageMs = Number.isFinite(checkedAt) ? now - checkedAt : Number.POSITIVE_INFINITY;
    const fresh = ageMs >= 0 && ageMs <= 15 * 60 * 1000;
    const status = fresh ? String(row.status || "unknown").slice(0, 30) : "stale";
    const cursor = safeBlockNumber(row.last_scanned_block);
    const pendingFrom = safeBlockNumber(row.pending_from_block);
    const pendingTo = safeBlockNumber(row.pending_to_block);
    const pendingRange = pendingFrom != null && pendingTo != null && pendingFrom <= pendingTo
      ? "Pending range: blocks " + pendingFrom + "–" + pendingTo + "."
      : "";
    const details = [
      "Scheduled Base Transfer scan status: " + status + ".",
      "Latest completed block cursor: " + (cursor == null ? "unknown" : cursor) + ".",
      "Last checked: " + (Number.isFinite(checkedAt) ? new Date(checkedAt).toISOString() : "unknown") + ".",
      Number.isFinite(ageMs) && ageMs >= 0 ? "Checkpoint age: " + Math.round(ageMs / 60000) + " minutes." : "Checkpoint age: unknown.",
      pendingRange,
      fresh && row.status === "error" && row.error ? "Latest scan error: " + String(row.error).replace(/\s+/g, " ").slice(0, 180) + "." : "",
      !fresh ? "This scan checkpoint is stale; do not assume transfer monitoring is current." : "",
      "This is global token-level scan health, not evidence of a specific holder transfer or buy/sell action.",
    ].filter(Boolean).join(" ");
    return {
      status: fresh ? String(row.status || "unknown").slice(0, 30) : "stale",
      retrievedAt,
      evidence: [{
        id: "TMON3",
        kind: "transfer_monitor_status",
        title: String(row.symbol || asset.symbol || "Asset").toUpperCase() + " Base Transfer monitor checkpoint",
        source: "PPC scheduled Base Transfer monitor",
        publishedAt: "",
        retrievedAt,
        url: "https://basescan.org/token/" + address,
        excerpt: details.slice(0, 1000),
      }],
    };
  } catch {
    return { evidence: [], status: "unavailable", retrievedAt };
  }
}

function matchVerifiedPortfolioPositions(positions, registryTokens) {
  const seen = new Set();
  return (Array.isArray(positions) ? positions : []).slice(0, 20).flatMap(position => {
    const address = String(position?.contractAddress || "").toLowerCase();
    const symbol = String(position?.symbol || "").trim().toUpperCase();
    if (Number(position?.chainId) !== BASE_CHAIN_ID || !ADDRESS.test(address) || !/^[A-Z0-9.]{1,12}$/.test(symbol) || seen.has(address)) return [];
    const token = registryTokens.find(item => String(item.address || "").toLowerCase() === address);
    if (!token || String(token.symbol || "").trim().toUpperCase() !== symbol) return [];
    seen.add(address);
    return [{
      symbol: String(token.symbol).trim().toUpperCase(),
      name: String(token.name || token.symbol).slice(0, 100),
      contractAddress: address,
      chainId: BASE_CHAIN_ID,
    }];
  });
}

/**
 * Bounded, read-only agent tools:
 * 1) resolve the exact Base contract in the complete issuer registry;
 * 2) only after that exact match, inspect Base DEX observations for the same contract.
 * No wallet, portfolio balances, D1 writes, provider quotes or transaction methods are available here.
 */
export async function collectAgentReadOnlyEvidence({ asset = {}, portfolio = {}, fetchImpl = fetch, now = Date.now() } = {}) {
  const address = String(asset.contractAddress || asset.address || "").toLowerCase();
  if (Number(asset.chainId) !== BASE_CHAIN_ID || !ADDRESS.test(address)) {
    return { evidence: [], verifiedPortfolio: [], tools: { registry: "skipped_invalid_asset", market: "skipped_invalid_asset" }, retrievedAt: new Date(now).toISOString() };
  }

  const retrievedAt = new Date(now).toISOString();
  const boundedFetch = (input, init = {}) => fetchImpl(input, { ...init, signal: init.signal || AbortSignal.timeout(8000) });
  let registry;
  try {
    registry = await fetchCoinbaseTokenRegistry(boundedFetch);
  } catch {
    return { evidence: [], verifiedPortfolio: [], tools: { registry: "unavailable", market: "skipped_registry_unavailable" }, retrievedAt };
  }

  if (registry.paginationComplete !== true) {
    return { evidence: [], verifiedPortfolio: [], tools: { registry: "incomplete", market: "skipped_registry_incomplete" }, retrievedAt };
  }
  const token = registry.tokens.find(item => String(item.address || "").toLowerCase() === address);
  if (!token) {
    return { evidence: [], verifiedPortfolio: [], tools: { registry: "asset_not_found", market: "skipped_asset_not_found" }, retrievedAt };
  }
  const verifiedPortfolio = matchVerifiedPortfolioPositions(portfolio.positions, registry.tokens);

  const evidence = [{
    id: "TREG1",
    kind: "issuer_registry",
    title: String(token.name || token.symbol || "Tokenized stock") + " · verified Base issuer registry record",
    source: "Coinbase Tokenized Stocks API",
    publishedAt: "",
    retrievedAt,
    url: COINBASE_REGISTRY_URL,
    excerpt: [
      "Retrieved at " + retrievedAt + ".",
      "Exact Base contract match: " + address + ".",
      "Token symbol: " + String(token.symbol || "unknown") + "; decimals: " + String(token.decimals ?? "unknown") + ".",
      token.multiplier == null ? "Share multiplier is unavailable." : "Current token-to-share multiplier: " + String(token.multiplier) + ".",
      token.navPrice == null ? "Issuer NAV/reference value is unavailable." : "Issuer NAV/reference value: " + String(token.navPrice) + (token.navUpdatedAt ? " updated at " + String(token.navUpdatedAt) : "") + "; this is not a DEX price or executable quote.",
      Array.isArray(token.pausedFeatures) ? "Issuer paused features: " + token.pausedFeatures.join(", ") + "." : "Issuer pause metadata is not supplied in this record.",
    ].join(" ").slice(0, 1200),
  }];

  try {
    const url = "https://api.dexscreener.com/latest/dex/tokens/" + address;
    const response = await boundedFetch(url, { cache: "no-store" });
    if (!response.ok) {
      return { evidence, verifiedPortfolio, tools: { registry: "success", market: "unavailable" }, retrievedAt };
    }
    const payload = await response.json();
    const pairs = (Array.isArray(payload?.pairs) ? payload.pairs : [])
      .filter(pair => String(pair?.chainId || "").toLowerCase() === "base")
      .filter(pair => [pair?.baseToken?.address, pair?.quoteToken?.address].some(value => String(value || "").toLowerCase() === address))
      .sort((left, right) => (positiveMetric(right?.liquidity?.usd) || 0) - (positiveMetric(left?.liquidity?.usd) || 0))
      .slice(0, 100);
    const bestPair = pairs[0];
    const market = bestPair ? marketEvidence(bestPair, address, retrievedAt, 1) : null;
    if (market) evidence.push(market);
    return { evidence, verifiedPortfolio, tools: { registry: "success", market: market ? "success" : "no_base_pool" }, retrievedAt };
  } catch {
    return { evidence, verifiedPortfolio, tools: { registry: "success", market: "unavailable" }, retrievedAt };
  }
}


/**
 * Adds direct Base B20 token-wide pause/policy configuration evidence.
 * Call only after the exact contract has been matched in the complete issuer registry.
 * Wallet authorization remains route-specific and must be checked before signing.
 */
export async function collectAgentB20PolicyEvidence({ asset = {}, provider, now = Date.now() } = {}) {
  const address = String(asset.contractAddress || asset.address || "").toLowerCase();
  const retrievedAt = new Date(now).toISOString();
  if (Number(asset.chainId) !== BASE_CHAIN_ID || !ADDRESS.test(address)) {
    return { evidence:[], status:"skipped_invalid_asset", retrievedAt };
  }
  if (!provider || typeof provider.call !== "function") {
    return { evidence:[], status:"not_configured", retrievedAt };
  }
  // Standard ERC-20 state is independent of the optional B20 policy interface.
  // Preserve totalSupply evidence even when a token does not implement B20 reads.
  const directState = await collectDirectErc20State({ provider, address, symbol:String(asset.symbol || "Token").slice(0, 20), retrievedAt });
  const state = await readB20TransferPolicyState({ provider, tokenAddress:address });
  if (state.status !== "success") {
    return { evidence:directState ? [directState] : [], status:state.status, retrievedAt };
  }
  const policyText = state.policies.map(item =>
    item.role + ": policy ID " + item.policyId + (item.policyExists ? " exists in the Base Policy Registry" : " is not present in the Base Policy Registry")
  ).join("; ");
  return {
    status:"success",
    retrievedAt,
    evidence:[...(directState ? [directState] : []), {
      id:"TB20P1",
      kind:"token_contract_policy_state",
      title:String(asset.symbol || "Token") + " Base B20 transfer policy state",
      source:"Base token contract and canonical Policy Registry · read-only eth_call",
      publishedAt:"",
      retrievedAt,
      url:"https://basescan.org/address/" + address,
      excerpt:[
        "Read directly from Base at " + retrievedAt + ".",
        "Transfer pause feature: " + (state.transferPaused ? "PAUSED" : "not paused") + ".",
        policyText + ".",
        "This reports token-wide pause and policy configuration only; it does not establish that a wallet or route is authorized.",
        "Sender, receiver and execution-adapter authorization must be checked for the exact route before any wallet signature. Exact route simulation remains required."
      ].join(" ").slice(0,1200)
    }]
  };
}
