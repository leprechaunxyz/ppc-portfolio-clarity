const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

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
  const currentTotal = currentWeights.reduce((sum, item) => sum + Number(item.weight || 0), 0);
  if (Math.abs(currentTotal - 100) > 0.01) throw new Error("Current portfolio weights must total 100% before simulating.");
  const currentByAddress = new Map(currentWeights.map((item) => [String(item.address).toLowerCase(), Number(item.weight)]));
  const targetAddresses = new Set(targetWeights.map((target) => String(target.address).toLowerCase()));
  const targetTrades = targetWeights.map((target) => {
    const currentWeight = currentByAddress.get(String(target.address).toLowerCase()) || 0;
    const deltaWeight = Number(target.weight) - currentWeight;
    const amountUsd = value * deltaWeight / 100;
    return { address: target.address, symbol: target.symbol, name: target.name, targetWeight: Number(target.weight), currentWeight, deltaWeight, amountUsd, side: amountUsd > 0.005 ? "BUY" : amountUsd < -0.005 ? "SELL" : "HOLD" };
  });
  // Positions omitted from the target basket still need to be represented as
  // proposed exits; otherwise the simulation silently leaves them invested.
  const exitTrades = currentWeights
    .filter((item) => String(item.address).toLowerCase() !== "cash-reserve" && !targetAddresses.has(String(item.address).toLowerCase()))
    .map((item) => {
      const currentWeight = Number(item.weight || 0);
      const deltaWeight = -currentWeight;
      const amountUsd = value * deltaWeight / 100;
      return { address: item.address, symbol: item.symbol, name: item.name, targetWeight: 0, currentWeight, deltaWeight, amountUsd, side: currentWeight > 0.005 ? "SELL" : "HOLD" };
    });
  const trades = [...targetTrades, ...exitTrades].filter((trade) => trade.side !== "HOLD");
  const currentCashWeight = Number(currentWeights.find((item) => String(item.address).toLowerCase() === "cash-reserve")?.weight || 0);
  const cashDrift = Number(targetCashReserve || 0) - currentCashWeight;
  const cashAdjustmentUsd = value * cashDrift / 100;
  const maxDrift = Math.max(Math.abs(cashDrift), ...trades.map((trade) => Math.abs(trade.deltaWeight)), 0);
  const rebalanceRequired = maxDrift >= Number(driftThreshold || 5);
  const outOfScope = [...currentByAddress.keys()].filter((address) => address !== "cash-reserve" && !targetWeights.some((target) => String(target.address).toLowerCase() === address));
  return { totalValue: value, trades, outOfScope, cashAdjustmentUsd, targetCashReserve: Number(targetCashReserve || 0), currentCashWeight, maxDrift, driftThreshold: Number(driftThreshold || 5), rebalanceRequired, grossTurnoverUsd: trades.reduce((sum, trade) => sum + Math.abs(trade.amountUsd), 0), withinTradeLimit: trades.every((trade) => Math.abs(trade.amountUsd) <= maxTradeUsd) };
}
