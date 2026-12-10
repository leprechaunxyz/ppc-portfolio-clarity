const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

/**
 * Keep manually edited constituent weights fixed and split the remaining
 * investable allocation equally across every untouched constituent.
 * Hundredths of a percentage point are used so the generated split sums
 * exactly to the available budget.
 */
export function rebalanceUntouchedWeights(constituents, manuallyAdjusted = new Set(), cashReserve = 0) {
  const items = Array.isArray(constituents) ? constituents : [];
  const locked = manuallyAdjusted instanceof Set ? manuallyAdjusted : new Set(manuallyAdjusted || []);
  const budgetCents = Math.round((100 - Number(cashReserve || 0)) * 100);
  const fixedCents = items.reduce((sum, item) => locked.has(String(item.address).toLowerCase())
    ? sum + Math.round(Number(item.weight || 0) * 100) : sum, 0);
  const untouched = items.filter(item => !locked.has(String(item.address).toLowerCase()));
  const availableCents = Math.max(0, budgetCents - fixedCents);
  const baseCents = untouched.length ? Math.floor(availableCents / untouched.length) : 0;
  let remainderCents = untouched.length ? availableCents - baseCents * untouched.length : 0;
  return items.map(item => {
    if (locked.has(String(item.address).toLowerCase())) return item;
    const extra = remainderCents > 0 ? 1 : 0;
    if (remainderCents > 0) remainderCents -= 1;
    return { ...item, weight: (baseCents + extra) / 100 };
  });
}

/**
 * Rescale every constituent proportionally when the cash reserve changes.
 * The existing relative mix is preserved while the invested budget changes.
 * Integer basis points and largest-remainder distribution keep the total exact.
 */
export function scaleConstituentWeights(constituents, cashReserve = 0) {
  const items = Array.isArray(constituents) ? constituents : [];
  if (!items.length) return items;
  const budgetCents = Math.max(0, Math.min(10000, Math.round((100 - Number(cashReserve || 0)) * 100)));
  const totalWeight = items.reduce((sum, item) => sum + Math.max(0, Number(item.weight) || 0), 0);
  const sourceWeights = totalWeight > 0 ? items.map(item => Math.max(0, Number(item.weight) || 0)) : items.map(() => 1);
  const sourceTotal = sourceWeights.reduce((sum, weight) => sum + weight, 0);
  const allocations = sourceWeights.map((weight, index) => {
    const exact = budgetCents * weight / sourceTotal;
    return { index, cents: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  let centsLeft = budgetCents - allocations.reduce((sum, item) => sum + item.cents, 0);
  allocations.sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (let i = 0; i < centsLeft; i += 1) allocations[i].cents += 1;
  allocations.sort((a, b) => a.index - b.index);
  return items.map((item, index) => ({ ...item, weight: allocations[index].cents / 100 }));
}

export function normalizeIndexConstituents(items) {
  if (!Array.isArray(items)) throw new Error("Choose at least one supported asset.");
  const seen = new Set();
  return items.map((item) => {
    const address = String(item?.address || "").toLowerCase();
    const weight = Number(item?.weight);
    const maxWeight = Number(item?.maxWeight ?? 100);
    if (!ADDRESS.test(address)) throw new Error("Every constituent must have a verified Base contract address.");
    if (seen.has(address)) throw new Error("An asset can only appear once in an index.");
    seen.add(address);
    if (!Number.isFinite(weight) || weight < 0 || weight > 100) throw new Error("Allocation weights must be between 0 and 100%.");
    if (!Number.isFinite(maxWeight) || maxWeight <= 0 || maxWeight > 100 || weight > maxWeight) throw new Error("A constituent allocation cannot exceed its maximum weight.");
    return { ...item, address, weight, maxWeight };
  });
}

export function validateProgrammableIndex({ name, constituents, cashReserve = 0, maxConcentration = 100, driftThreshold = 5 }) {
  const cleanName = String(name || "").trim();
  if (cleanName.length < 2 || cleanName.length > 48) throw new Error("Give your index a name between 2 and 48 characters.");
  const assets = normalizeIndexConstituents(constituents);
  if (!assets.length) throw new Error("Choose at least one supported asset.");
  const reserve = Number(cashReserve);
  const cap = Number(maxConcentration);
  const drift = Number(driftThreshold);
  if (!Number.isFinite(drift) || drift < 0.5 || drift > 50) throw new Error("Rebalance drift threshold must be between 0.5 and 50 percentage points.");
  if (!Number.isFinite(reserve) || reserve < 0 || reserve > 100) throw new Error("Cash reserve must be between 0 and 100%.");
  if (!Number.isFinite(cap) || cap <= 0 || cap > 100) throw new Error("Maximum concentration must be between 0 and 100%.");
  const total = assets.reduce((sum, item) => sum + item.weight, 0) + reserve;
  if (Math.abs(total - 100) > 0.01) throw new Error("Asset weights plus cash reserve must total exactly 100%.");
  if (assets.some((item) => item.weight > cap)) throw new Error("A constituent exceeds the index maximum concentration.");
  return { name: cleanName, constituents: assets, cashReserve: reserve, maxConcentration: cap, driftThreshold: drift, totalWeight: total };
}

export function calculateRebalance({ totalValue, targetWeights, currentWeights, targetCashReserve = 0, driftThreshold = 5, maxTradeUsd = Infinity }) {
  const value = Number(totalValue);
  if (!Number.isFinite(value) || value <= 0) throw new Error("Enter a portfolio value greater than zero.");
  if (!Array.isArray(targetWeights) || !targetWeights.length) throw new Error("No target allocations are configured.");
  if (!Array.isArray(currentWeights) || !currentWeights.length) throw new Error("Current portfolio weights are unavailable.");

  const targetReserve = Number(targetCashReserve);
  const threshold = Number(driftThreshold);
  const tradeLimit = Number(maxTradeUsd);
  if (!Number.isFinite(targetReserve) || targetReserve < 0 || targetReserve > 100) throw new Error("Target cash reserve must be between 0 and 100%.");
  if (!Number.isFinite(threshold) || threshold < 0.5 || threshold > 50) throw new Error("Rebalance drift threshold must be between 0.5 and 50 percentage points.");
  if (!(tradeLimit === Infinity || (Number.isFinite(tradeLimit) && tradeLimit >= 0))) throw new Error("Maximum trade value must be zero or greater.");

  const targetByAddress = new Map();
  const normalizedTargets = targetWeights.map((item) => {
    const address = String(item?.address || "").toLowerCase();
    const weight = Number(item?.weight);
    if (!ADDRESS.test(address)) throw new Error("Every target allocation must have a verified Base contract address.");
    if (targetByAddress.has(address)) throw new Error("A target asset can only appear once.");
    if (!Number.isFinite(weight) || weight < 0 || weight > 100) throw new Error("Target allocation weights must be between 0 and 100%.");
    targetByAddress.set(address, weight);
    return { ...item, address, weight };
  });
  const targetTotal = normalizedTargets.reduce((sum, item) => sum + item.weight, 0) + targetReserve;
  if (Math.abs(targetTotal - 100) > 0.01) throw new Error("Target allocations plus cash reserve must total 100%.");

  const currentByAddress = new Map();
  const normalizedCurrent = currentWeights.map((item) => {
    const address = String(item?.address || "").toLowerCase();
    const weight = Number(item?.weight);
    if (address !== "cash-reserve" && !ADDRESS.test(address)) throw new Error("Every current holding must have a verified Base contract address.");
    if (currentByAddress.has(address)) throw new Error("A current holding can only appear once.");
    if (!Number.isFinite(weight) || weight < 0 || weight > 100) throw new Error("Current holding weights must be between 0 and 100%.");
    currentByAddress.set(address, weight);
    return { ...item, address, weight };
  });
  const currentTotal = normalizedCurrent.reduce((sum, item) => sum + item.weight, 0);
  if (Math.abs(currentTotal - 100) > 0.01) throw new Error("Current portfolio weights must total 100% before simulating.");

  const targetTrades = normalizedTargets.map((target) => {
    const currentWeight = currentByAddress.get(target.address) || 0;
    const deltaWeight = target.weight - currentWeight;
    const amountUsd = value * deltaWeight / 100;
    return { address: target.address, symbol: target.symbol, name: target.name, targetWeight: target.weight, currentWeight, deltaWeight, amountUsd, side: amountUsd > 0.005 ? "BUY" : amountUsd < -0.005 ? "SELL" : "HOLD" };
  });
  // Positions omitted from the target basket still need to be represented as
  // proposed exits; otherwise the simulation silently leaves them invested.
  const exitTrades = normalizedCurrent
    .filter((item) => item.address !== "cash-reserve" && !targetByAddress.has(item.address))
    .map((item) => {
      const deltaWeight = -item.weight;
      const amountUsd = value * deltaWeight / 100;
      return { address: item.address, symbol: item.symbol, name: item.name, targetWeight: 0, currentWeight: item.weight, deltaWeight, amountUsd, side: item.weight > 0.005 ? "SELL" : "HOLD" };
    });
  const trades = [...targetTrades, ...exitTrades].filter((trade) => trade.side !== "HOLD");
  const currentCashWeight = currentByAddress.get("cash-reserve") || 0;
  const cashDrift = targetReserve - currentCashWeight;
  const cashAdjustmentUsd = value * cashDrift / 100;
  const maxDrift = Math.max(Math.abs(cashDrift), ...trades.map((trade) => Math.abs(trade.deltaWeight)), 0);
  const rebalanceRequired = maxDrift >= threshold;
  const outOfScope = [...currentByAddress.keys()].filter((address) => address !== "cash-reserve" && !targetByAddress.has(address));
  return { totalValue: value, trades, outOfScope, cashAdjustmentUsd, targetCashReserve: targetReserve, currentCashWeight, maxDrift, driftThreshold: threshold, rebalanceRequired, grossTurnoverUsd: trades.reduce((sum, trade) => sum + Math.abs(trade.amountUsd), 0), withinTradeLimit: trades.every((trade) => Math.abs(trade.amountUsd) <= tradeLimit) };
}


// Evidence-based portfolio risk and DEX liquidity diagnostics. Missing provider
// observations remain unavailable; they are never replaced with synthetic values.
export function assessIndexRisk({ constituents = [], marketPairs = [], fetchedAt = null, now = Date.now(), maxAgeMs = 15 * 60 * 1000 } = {}) {
  const valid = normalizeIndexConstituents(constituents);
  const invested = valid.reduce((sum, item) => sum + item.weight, 0);
  const weights = valid.map(item => item.weight);
  const largestWeight = weights.length ? Math.max(...weights) : 0;
  const hhi = weights.reduce((sum, weight) => sum + (weight / 100) ** 2, 0);
  const sectorWeights = new Map();
  for (const item of valid) {
    const sector = String(item.sector || "").trim();
    if (sector) sectorWeights.set(sector, (sectorWeights.get(sector) || 0) + item.weight);
  }
  const byAddress = new Map();
  for (const pair of Array.isArray(marketPairs) ? marketPairs : []) {
    const address = String(pair?.address || "").toLowerCase();
    if (!ADDRESS.test(address) || !valid.some(item => item.address === address)) continue;
    const liquidity = Number(pair.liquidityUsd);
    const volume = Number(pair.volume24h);
    const observed = Date.parse(pair.observedAt || pair.retrievedAt || "");
    const previous = byAddress.get(address);
    if (!previous || (Number.isFinite(liquidity) && liquidity > (previous.liquidityUsd || 0))) {
      byAddress.set(address, {
        liquidityUsd: Number.isFinite(liquidity) && liquidity >= 0 ? liquidity : null,
        volume24h: Number.isFinite(volume) && volume >= 0 ? volume : null,
        observedAt: Number.isFinite(observed) ? new Date(observed).toISOString() : null,
      });
    }
  }
  const pricedWeight = valid.reduce((sum, item) => sum + (byAddress.has(item.address) ? item.weight : 0), 0);
  const liquidWeight = valid.reduce((sum, item) => sum + (Number.isFinite(byAddress.get(item.address)?.liquidityUsd) ? item.weight : 0), 0);
  const pools = valid.map(item => ({ ...item, market: byAddress.get(item.address) || null }));
  const knownLiquidity = pools.filter(item => Number.isFinite(item.market?.liquidityUsd));
  const weightedPoolLiquidity = knownLiquidity.reduce((sum, item) => sum + item.market.liquidityUsd * item.weight / 100, 0);
  const observations = [...byAddress.values()].map(item => Date.parse(item.observedAt || "")).filter(Number.isFinite);
  const latestObservation = observations.length ? Math.max(...observations) : null;
  const snapshotTime = Date.parse(fetchedAt || "");
  const ageMs = Number.isFinite(snapshotTime) ? Math.max(0, now - snapshotTime) : latestObservation == null ? null : Math.max(0, now - latestObservation);
  return {
    constituentCount: valid.length,
    investedWeight: invested,
    largestConstituentWeight: largestWeight,
    hhi,
    effectiveConstituentCount: hhi > 0 ? 1 / hhi : 0,
    sectorExposure: [...sectorWeights.entries()].map(([sector, weight]) => ({ sector, weight })).sort((a, b) => b.weight - a.weight),
    sectorCoverageWeight: valid.reduce((sum, item) => sum + (String(item.sector || "").trim() ? item.weight : 0), 0),
    marketCoverageWeight: pricedWeight,
    liquidityCoverageWeight: liquidWeight,
    weightedPoolLiquidityUsd: weightedPoolLiquidity,
    lowestPoolLiquidityUsd: knownLiquidity.length ? Math.min(...knownLiquidity.map(item => item.market.liquidityUsd)) : null,
    observedAssets: byAddress.size,
    snapshotAgeMs: ageMs,
    snapshotFresh: ageMs != null && ageMs <= maxAgeMs,
    assets: pools.map(item => ({ address: item.address, symbol: item.symbol, weight: item.weight, liquidityUsd: item.market?.liquidityUsd ?? null, volume24h: item.market?.volume24h ?? null })),
  };
}

// Canonical definitions provide stable, reproducible version comparisons.
// This FNV-1a fingerprint is an integrity identifier for local version history,
// not a cryptographic commitment or an onchain registry hash.
export function canonicalizeIndexDefinition(definition) {
  const valid = validateProgrammableIndex(definition);
  return {
    name: valid.name,
    constituents: valid.constituents.map((item) => ({
      address: item.address.toLowerCase(),
      symbol: String(item.symbol || ""),
      name: String(item.name || ""),
      weight: Number(item.weight),
      maxWeight: Number(item.maxWeight),
    })).sort((a, b) => a.address.localeCompare(b.address)),
    cashReserve: valid.cashReserve,
    maxConcentration: valid.maxConcentration,
    driftThreshold: valid.driftThreshold,
  };
}

export function fingerprintIndexDefinition(definition) {
  const canonical = canonicalizeIndexDefinition(definition);
  const input = JSON.stringify(canonical);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (let index = 0; index < input.length; index += 1) {
    const code = input.charCodeAt(index);
    hash ^= BigInt(code & 0xff);
    hash = BigInt.asUintN(64, hash * prime);
    if (code > 0xff) {
      hash ^= BigInt(code >>> 8);
      hash = BigInt.asUintN(64, hash * prime);
    }
  }
  return "fnv1a64:" + hash.toString(16).padStart(16, "0");
}

export function diffIndexDefinitions(fromDefinition, toDefinition) {
  const from = canonicalizeIndexDefinition(fromDefinition);
  const to = canonicalizeIndexDefinition(toDefinition);
  const changes = [];
  if (from.name !== to.name) changes.push({ field: "name", before: from.name, after: to.name });
  for (const field of ["cashReserve", "maxConcentration", "driftThreshold"]) {
    if (from[field] !== to[field]) changes.push({ field, before: from[field], after: to[field] });
  }
  const before = new Map(from.constituents.map((item) => [item.address, item]));
  const after = new Map(to.constituents.map((item) => [item.address, item]));
  const addresses = [...new Set([...before.keys(), ...after.keys()])].sort();
  for (const address of addresses) {
    const previous = before.get(address);
    const next = after.get(address);
    if (!previous) changes.push({ field: "constituent", address, change: "added", after: next });
    else if (!next) changes.push({ field: "constituent", address, change: "removed", before: previous });
    else {
      for (const field of ["symbol", "name", "weight", "maxWeight"]) {
        if (previous[field] !== next[field]) changes.push({ field: "constituent." + field, address, before: previous[field], after: next[field] });
      }
    }
  }
  return changes;
}
