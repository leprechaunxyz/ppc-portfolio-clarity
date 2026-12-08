export async function fetchCoinbaseTokenRegistry(fetchImpl = fetch) {
  const tokens = [];
  let pageToken = null;
  let pagesRead = 0;

  for (let page = 0; page < 10; page++) {
    const url = new URL("https://api.coinbase.com/v1/tokenized-stocks");
    url.searchParams.set("include_zero_supply", "false");
    url.searchParams.set("page_size", "500");
    if (pageToken) url.searchParams.set("page_token", pageToken);

    const response = await fetchImpl(url);
    if (!response.ok) throw new Error("Coinbase token registry returned HTTP " + response.status);
    const payload = await response.json();
    if (!Array.isArray(payload.tokens)) throw new Error("Coinbase token registry returned an unexpected response shape.");

    tokens.push(...payload.tokens);
    pagesRead++;
    pageToken = payload.next_page_token || null;
    if (!pageToken) break;
  }

  if (pageToken) throw new Error("Coinbase token registry pagination did not complete within the safety limit.");
  const normalized = [...new Map(tokens.map((token) => {
    const address = String(token.contract_address || "").toLowerCase();
    return [address, {
      address,
      symbol: token.symbol,
      name: token.name,
      decimals: token.decimals,
      icon: token.icon_url ?? null,
      isin: token.isin ?? null,
      multiplier: token.multiplier ?? null,
      navPrice: token.nav_price ?? null,
      navUpdatedAt: token.nav_price_updated_at ?? null,
      totalSupply: token.total_supply ?? null,
      // Missing issuer pause metadata is unknown, never equivalent to an unpaused asset.
      pausedFeatures: Array.isArray(token.paused_features) ? token.paused_features : null,
    }];
  })).values()].filter((token) => /^0x[a-f0-9]{40}$/.test(token.address) && token.symbol);

  if (!normalized.length) throw new Error("Coinbase token registry returned no valid Base token records.");
  return { tokens: normalized, pagesRead, paginationComplete: !pageToken };
}
