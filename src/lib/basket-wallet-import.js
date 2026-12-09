const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

export function buildWalletCurrentAllocation({ holdings, marketPairs = [] }) {
  if (!Array.isArray(holdings) || holdings.length === 0) {
    throw new Error("No supported holdings were found in this wallet.");
  }
  const prices = new Map();
  for (const pair of Array.isArray(marketPairs) ? marketPairs : []) {
    const address = String(pair?.address || "").toLowerCase();
    const price = Number(pair?.priceUsd);
    const liquidity = Number(pair?.liquidityUsd);
    if (ADDRESS.test(address) && Number.isFinite(price) && price > 0 && Number.isFinite(liquidity) && liquidity > 0 && !prices.has(address)) {
      prices.set(address, price);
    }
  }

  const seen = new Set();
  const valued = holdings.map((holding) => {
    const address = String(holding?.address || holding?.tokenAddress || "").toLowerCase();
    const symbol = String(holding?.symbol || "Unknown asset").trim().slice(0, 20);
    const balance = Number(holding?.balance);
    if (!ADDRESS.test(address)) throw new Error("A wallet holding has no verified Base contract address. No current weights were imported.");
    if (seen.has(address)) throw new Error("The wallet scan returned a duplicate token holding. No current weights were imported.");
    seen.add(address);
    if (!Number.isFinite(balance) || balance <= 0) throw new Error("A wallet holding has an invalid token balance. No current weights were imported.");

    const marketPrice = prices.get(address);
    const referenceValue = Number(holding?.referenceValue);
    const valueUsd = marketPrice !== undefined
      ? balance * marketPrice
      : Number.isFinite(referenceValue) && referenceValue > 0
        ? referenceValue
        : null;
    if (!Number.isFinite(valueUsd) || valueUsd <= 0) {
      throw new Error("A current value is unavailable for " + symbol + ". We did not import partial portfolio weights.");
    }
    return {
      address,
      symbol,
      name: String(holding?.name || symbol).trim().slice(0, 100),
      decimals: Number(holding?.decimals ?? 18),
      icon: holding?.icon || null,
      balance,
      valueUsd,
      source: marketPrice !== undefined ? "DEX market observation" : "fresh issuer reference value",
    };
  });

  const totalValue = valued.reduce((sum, holding) => sum + holding.valueUsd, 0);
  if (!Number.isFinite(totalValue) || totalValue <= 0) {
    throw new Error("The wallet holdings do not have a usable estimated total value.");
  }
  let assigned = 0;
  const weights = {};
  valued.forEach((holding, index) => {
    const weight = index === valued.length - 1
      ? Math.max(0, 100 - assigned)
      : holding.valueUsd / totalValue * 100;
    weights[holding.address] = weight;
    assigned += weight;
  });
  return {
    holdings: valued,
    weights,
    totalValue,
    dexPricedCount: valued.filter((holding) => holding.source === "DEX market observation").length,
    referencePricedCount: valued.filter((holding) => holding.source === "fresh issuer reference value").length,
  };
}
