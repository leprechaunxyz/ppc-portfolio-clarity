import { fetchCoinbaseTokenRegistry } from "./token-registry.js";

const BASE_CHAIN_ID = 8453;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const COINBASE_REGISTRY_URL = "https://api.coinbase.com/v1/tokenized-stocks";

function finiteNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!/^[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?$/i.test(normalized)) return null;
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

/**
 * Bounded, read-only agent tools:
 * 1) resolve the exact Base contract in the complete issuer registry;
 * 2) only after that exact match, inspect Base DEX observations for the same contract.
 * No wallet, portfolio balances, D1 writes, provider quotes or transaction methods are available here.
 */
export async function collectAgentReadOnlyEvidence({ asset = {}, fetchImpl = fetch, now = Date.now() } = {}) {
  const address = String(asset.contractAddress || asset.address || "").toLowerCase();
  if (Number(asset.chainId) !== BASE_CHAIN_ID || !ADDRESS.test(address)) {
    return { evidence: [], tools: { registry: "skipped_invalid_asset", market: "skipped_invalid_asset" }, retrievedAt: new Date(now).toISOString() };
  }

  const retrievedAt = new Date(now).toISOString();
  const boundedFetch = (input, init = {}) => fetchImpl(input, { ...init, signal: init.signal || AbortSignal.timeout(8000) });
  let registry;
  try {
    registry = await fetchCoinbaseTokenRegistry(boundedFetch);
  } catch {
    return { evidence: [], tools: { registry: "unavailable", market: "skipped_registry_unavailable" }, retrievedAt };
  }

  if (registry.paginationComplete !== true) {
    return { evidence: [], tools: { registry: "incomplete", market: "skipped_registry_incomplete" }, retrievedAt };
  }
  const token = registry.tokens.find(item => String(item.address || "").toLowerCase() === address);
  if (!token) {
    return { evidence: [], tools: { registry: "asset_not_found", market: "skipped_asset_not_found" }, retrievedAt };
  }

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
      return { evidence, tools: { registry: "success", market: "unavailable" }, retrievedAt };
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
    return { evidence, tools: { registry: "success", market: market ? "success" : "no_base_pool" }, retrievedAt };
  } catch {
    return { evidence, tools: { registry: "success", market: "unavailable" }, retrievedAt };
  }
}
