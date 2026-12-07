export function mergeMarketBatchResults(results = [], previousMarket = {}, requestedBatches = []) {
  const successful = results.filter(result => result?.status === "fulfilled");
  const failedCount = results.length - successful.length;
  const market = {};
  for (const result of successful) {
    const payload = result.value || {};
    for (const pair of Array.isArray(payload.pairs) ? payload.pairs : []) {
      const key = String(pair.address || "").toLowerCase();
      if (!/^0x[a-f0-9]{40}$/.test(key)) continue;
      const current = market[key];
      const liquidity = Number(pair.liquidityUsd || 0);
      if (!current || liquidity > Number(current.liquidityUsd || 0)) market[key] = pair;
    }
  }
  results.forEach((result, index) => {
    if (result?.status !== "rejected") return;
    for (const asset of Array.isArray(requestedBatches[index]) ? requestedBatches[index] : []) {
      const key = String(asset?.address || "").toLowerCase();
      if (!market[key] && previousMarket[key]) market[key] = previousMarket[key];
    }
  });
  const fetchedAt = successful.map(result => result.value?.fetchedAt).filter(Boolean).sort().at(-1) || null;
  return { market, successfulCount: successful.length, failedCount, fetchedAt };
}
