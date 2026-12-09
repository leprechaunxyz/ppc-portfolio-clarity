function value(value) {
  return value === null || value === undefined || value === "" ? null : String(value);
}

function list(value) {
  if (value === null || value === undefined || value === "") return null;
  if (Array.isArray(value)) return [...new Set(value.map(item => String(item).trim()).filter(Boolean))].sort();
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed === null ? null : list(parsed);
    } catch {
      return value.split(",").map(item => item.trim()).filter(Boolean).sort();
    }
  }
  return null;
}

function percentChange(previous, current) {
  if (previous === null || previous === undefined || previous === "" || current === null || current === undefined || current === "") return null;
  const before = Number(previous), after = Number(current);
  if (!Number.isFinite(before) || !Number.isFinite(after) || before <= 0) return null;
  return ((after - before) / before) * 100;
}

export function indexMarketPairsByAddress(pairs, fetchedAt = null) {
  const byAddress = new Map();
  for (const pair of Array.isArray(pairs) ? pairs : []) {
    const address = String(pair?.address || "").toLowerCase();
    if (!/^0x[a-f0-9]{40}$/.test(address)) continue;
    const normalized = {
      ...pair,
      address,
      fetchedAt: value(pair?.fetchedAt) ?? value(fetchedAt),
    };
    const existing = byAddress.get(address);
    if (!existing || Number(normalized.liquidityUsd || 0) > Number(existing.liquidityUsd || 0)) {
      byAddress.set(address, normalized);
    }
  }
  return byAddress;
}

export function normalizeTokenRegistrySnapshot(token, market = null, checkedAt = new Date().toISOString()) {
  const address = String(token?.address || token?.contract_address || "").toLowerCase();
  if (!/^0x[a-f0-9]{40}$/.test(address)) throw new Error("A verified token contract address is required.");
  return {
    address,
    symbol: String(token.symbol || "").toUpperCase(),
    totalSupply: value(token.totalSupply ?? token.total_supply),
    decimals: Number.isInteger(Number(token.decimals)) && token.decimals !== null && token.decimals !== undefined && token.decimals !== "" && Number(token.decimals) >= 0 && Number(token.decimals) <= 36 ? Number(token.decimals) : null,
    pausedFeatures: list(token.pausedFeatures ?? token.paused_features),
    navPrice: value(token.navPrice ?? token.nav_price),
    navUpdatedAt: value(token.navUpdatedAt ?? token.nav_price_updated_at),
    multiplier: value(token.multiplier),
    marketPriceUsd: value(market?.priceUsd),
    liquidityUsd: value(market?.liquidityUsd),
    marketObservedAt: value(market?.fetchedAt),
    lastCheckedAt: checkedAt,
  };
}

export function compareTokenRegistrySnapshots(previous, current) {
  if (!previous || !current) return [];
  const changes = [];
  const beforeSupply = value(previous.totalSupply ?? previous.total_supply);
  const afterSupply = value(current.totalSupply);
  if (beforeSupply !== null && afterSupply !== null && beforeSupply !== afterSupply) {
    changes.push({
      type: "Token supply change",
      priority: "Standard review",
      oldValue: beforeSupply,
      newValue: afterSupply,
      title: "Registry-reported token supply changed from " + beforeSupply + " to " + afterSupply + ". Review the issuer disclosure and token multiplier before interpreting exposure.",
    });
  }

  const beforePaused = list(previous.pausedFeatures ?? previous.paused_features);
  const afterPaused = list(current.pausedFeatures);
  // Unknown issuer metadata is not evidence that a pause was cleared or enabled.
  const addedPaused = beforePaused !== null && afterPaused !== null
    ? afterPaused.filter(item => !beforePaused.includes(item))
    : [];
  const removedPaused = beforePaused !== null && afterPaused !== null
    ? beforePaused.filter(item => !afterPaused.includes(item))
    : [];
  if (addedPaused.length) {
    changes.push({
      type: "Issuer control change",
      priority: "Elevated review focus",
      oldValue: beforePaused.join(","),
      newValue: afterPaused.join(","),
      title: "The token registry reports newly paused feature(s): " + addedPaused.join(", ") + ". Verify transfer and eligibility restrictions before considering any transaction.",
    });
  }
  if (removedPaused.length) {
    changes.push({
      type: "Issuer control change",
      priority: "Standard review",
      oldValue: beforePaused.join(","),
      newValue: afterPaused.join(","),
      title: "The token registry reports paused feature(s) cleared: " + removedPaused.join(", ") + ". Re-check issuer rules and venue support; do not assume trading is enabled.",
    });
  }

  const beforeMultiplier = value(previous.multiplier);
  const afterMultiplier = value(current.multiplier);
  if (beforeMultiplier !== null && afterMultiplier !== null && beforeMultiplier !== afterMultiplier) {
    changes.push({
      type: "Asset multiplier change",
      priority: "Elevated review focus",
      oldValue: beforeMultiplier,
      newValue: afterMultiplier,
      title: "The token multiplier changed from " + beforeMultiplier + " to " + afterMultiplier + ". Recalculate share-equivalent exposure using the current issuer multiplier.",
    });
  }

  const beforeNav = value(previous.navPrice ?? previous.nav_price);
  const afterNav = value(current.navPrice);
  if (beforeNav !== null && afterNav !== null && beforeNav !== afterNav) {
    changes.push({
      type: "Issuer reference value update",
      priority: "Standard review",
      oldValue: beforeNav,
      newValue: afterNav,
      title: "The issuer reference value changed from " + beforeNav + " to " + afterNav + ". This is not a DEX market price or an executable quote.",
    });
  }

  const liquidityChange = percentChange(previous.liquidityUsd ?? previous.liquidity_usd, current.liquidityUsd);
  if (liquidityChange !== null && Math.abs(liquidityChange) >= 20) {
    changes.push({
      type: "DEX liquidity observation",
      priority: liquidityChange <= -20 ? "Elevated review focus" : "Standard review",
      oldValue: value(previous.liquidityUsd ?? previous.liquidity_usd),
      newValue: value(current.liquidityUsd),
      title: "Observed DEX liquidity changed by " + liquidityChange.toFixed(1) + "%, from $" + Number(previous.liquidityUsd ?? previous.liquidity_usd).toFixed(0) + " to $" + Number(current.liquidityUsd).toFixed(0) + ". This is a pool observation, not an executable quote.",
    });
  }

  const priceChange = percentChange(previous.marketPriceUsd ?? previous.market_price_usd, current.marketPriceUsd);
  if (priceChange !== null && Math.abs(priceChange) >= 5) {
    changes.push({
      type: "DEX market price observation",
      priority: "Standard review",
      oldValue: value(previous.marketPriceUsd ?? previous.market_price_usd),
      newValue: value(current.marketPriceUsd),
      title: "The observed DEX market price moved by " + priceChange.toFixed(1) + "%. This observation is distinct from issuer NAV and an executable quote.",
    });
  }
  return changes;
}
