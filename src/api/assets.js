import { fetchCoinbaseTokenRegistry } from "../lib/token-registry.js";
import { fetchKeldrinAssetRegistry } from "../lib/keldrin-verification.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=300");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  try {
    const [registry, keldrin] = await Promise.all([
      fetchCoinbaseTokenRegistry(),
      fetchKeldrinAssetRegistry().catch(() => null),
    ]);
    const tokens = registry.tokens.map(token => {
      const independent = keldrin?.assets?.[String(token.address || "").toLowerCase()] || null;
      return {
        ...token,
        keldrinIdentityState: independent?.identityState || "unknown",
        keldrinCoverageLevel: independent?.coverageLevel || null,
        keldrinSupplyState: independent?.supplyState || "unknown",
      };
    });
    return res.status(200).json({
      chainId: 8453,
      pagesRead: registry.pagesRead,
      paginationComplete: registry.paginationComplete,
      source: "Coinbase Tokenized Stocks API",
      sourceUrl: "https://api.coinbase.com/v1/tokenized-stocks",
      fetchedAt: new Date().toISOString(),
      tokens,
      keldrinRegistryAvailable: Boolean(keldrin),
      keldrinRegistryAsOf: keldrin?.asOf || null,
    });
  } catch (error) {
    return res.status(502).json({ error: "Could not load verified token registry", detail: error.message });
  }
}
