function normalizeMarketPairs(pairList, requested, observedAt = new Date().toISOString()) {
  const wanted = new Set(requested.map((value) => String(value).toLowerCase()));
  const pairs = [];
  const numeric = (value) => value == null || value === "" ? null : Number.isFinite(Number(value)) ? Number(value) : null;
  for (const pair of Array.isArray(pairList) ? pairList : []) {
    if (String(pair.chainId || "").toLowerCase() !== "base") continue;
    const base = pair.baseToken || {};
    const quote = pair.quoteToken || {};
    const baseAddress = String(base.address || "").toLowerCase();
    const quoteAddress = String(quote.address || "").toLowerCase();
    const basePrice = numeric(pair.priceUsd);
    const nativePrice = numeric(pair.priceNative);
    const common = {
      pairAddress: pair.pairAddress || null,
      dexId: pair.dexId || null,
      url: pair.url || null,
      liquidityUsd: numeric(pair.liquidity?.usd),
      volume24h: numeric(pair.volume?.h24),
      fdv: numeric(pair.fdv),
      observedAt,
      retrievedAt: observedAt,
    };
    if (wanted.has(baseAddress)) pairs.push({
      ...common, address: baseAddress, symbol: base.symbol || null,
      priceUsd: basePrice !== null && basePrice > 0 ? basePrice : null,
      priceChange24h: numeric(pair.priceChange?.h24), tokenSide: "base",
    });
    if (wanted.has(quoteAddress)) {
      const quotePrice = basePrice !== null && basePrice > 0 && nativePrice !== null && nativePrice > 0 ? basePrice / nativePrice : null;
      pairs.push({
        ...common, address: quoteAddress, symbol: quote.symbol || null,
        priceUsd: quotePrice !== null && Number.isFinite(quotePrice) && quotePrice > 0 ? quotePrice : null,
        priceChange24h: null, priceChangeBasis: "unavailable_for_quote_side", tokenSide: "quote",
      });
    }
  }
  const requestOrder = new Map([...wanted].map((address, index) => [address, index]));
  pairs.sort((a, b) => {
    const order = (requestOrder.get(a.address) ?? Number.MAX_SAFE_INTEGER) - (requestOrder.get(b.address) ?? Number.MAX_SAFE_INTEGER);
    if (order) return order;
    const priceRank = Number(b.priceUsd != null) - Number(a.priceUsd != null);
    if (priceRank) return priceRank;
    const liquidityA = Number.isFinite(a.liquidityUsd) && a.liquidityUsd > 0 ? a.liquidityUsd : 0;
    const liquidityB = Number.isFinite(b.liquidityUsd) && b.liquidityUsd > 0 ? b.liquidityUsd : 0;
    return liquidityB - liquidityA;
  });
  return pairs;
}
module.exports = { normalizeMarketPairs };
