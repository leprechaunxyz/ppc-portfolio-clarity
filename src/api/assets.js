export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  try {
    const tokens = [];
    let pageToken = null;
    let pagesRead = 0;
    for (let page = 0; page < 10; page++) {
      const url = new URL("https://api.coinbase.com/v1/tokenized-stocks");
      url.searchParams.set("include_zero_supply", "false");
      url.searchParams.set("page_size", "500");
      if (pageToken) url.searchParams.set("page_token", pageToken);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Coinbase token registry returned HTTP " + response.status);
      const payload = await response.json();
      tokens.push(...(Array.isArray(payload.tokens) ? payload.tokens : []));
      pagesRead++;
      pageToken = payload.next_page_token || null;
      if (!pageToken) break;
    }
    const normalized = tokens.map((token) => ({
      address: token.contract_address,
      symbol: token.symbol,
      name: token.name,
      decimals: token.decimals,
      icon: token.icon_url ?? null,
      isin: token.isin ?? null,
      multiplier: token.multiplier ?? 1,
      navPrice: token.nav_price ?? null,
      navUpdatedAt: token.nav_price_updated_at ?? null,
      totalSupply: token.total_supply ?? null,
      pausedFeatures: token.paused_features || [],
    }));
    return res.status(200).json({
      chainId: 8453,
      pagesRead,
      paginationComplete: !pageToken,
      source: "Coinbase Tokenized Stocks API",
      sourceUrl: "https://api.coinbase.com/v1/tokenized-stocks",
      fetchedAt: new Date().toISOString(),
      tokens: normalized,
    });
  } catch (error) {
    return res.status(502).json({ error: "Could not load verified token registry", detail: error.message });
  }
}
