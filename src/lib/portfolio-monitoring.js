const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const SYMBOL = /^[A-Z0-9.]{1,12}$/;

function normalizeAddress(value) {
  const address = String(value || "").trim().toLowerCase();
  return ADDRESS.test(address) ? address : "";
}

export function buildPortfolioMonitoringPlan({ walletAddress, session, holdings, registryAssets, registryComplete, scanComplete, demoMode }) {
  if (demoMode) return { eligible:false, reason:"demo-mode", wallet:null, symbols:[], assets:[] };
  if (scanComplete !== true) return { eligible:false, reason:"incomplete-scan", wallet:null, symbols:[], assets:[] };
  if (registryComplete !== true) return { eligible:false, reason:"registry-incomplete", wallet:null, symbols:[], assets:[] };
  const wallet = normalizeAddress(walletAddress);
  const sessionWallet = normalizeAddress(session?.address);
  if (!session?.authenticated || !sessionWallet) return { eligible:false, reason:"cloud-sync-not-authenticated", wallet:null, symbols:[], assets:[] };
  if (!wallet || wallet !== sessionWallet) return { eligible:false, reason:"wallet-session-mismatch", wallet:null, symbols:[], assets:[] };

  const registry = Array.isArray(registryAssets) ? registryAssets : [];
  const registryBySymbol = new Map();
  for (const item of registry) {
    const symbol = String(item?.symbol || "").trim().toUpperCase();
    const address = normalizeAddress(item?.address || item?.contract_address);
    if (!address || !SYMBOL.test(symbol)) continue;
    if (!registryBySymbol.has(symbol)) registryBySymbol.set(symbol, []);
    registryBySymbol.get(symbol).push(address);
  }

  const assetsByAddress = new Map();
  for (const item of Array.isArray(holdings) ? holdings : []) {
    const address = normalizeAddress(item?.address || item?.tokenAddress);
    const symbol = String(item?.symbol || "").trim().toUpperCase();
    if (!address || !SYMBOL.test(symbol)) continue;
    const registryMatches = registryBySymbol.get(symbol) || [];
    // Current alert subscriptions are ticker keyed. Enroll only if the ticker is
    // unique in the verified registry and resolves to this exact held contract.
    if (registryMatches.length !== 1 || registryMatches[0] !== address) continue;
    assetsByAddress.set(address, { address, symbol });
  }
  const assets = [...assetsByAddress.values()].sort((a,b) => a.symbol.localeCompare(b.symbol) || a.address.localeCompare(b.address));
  const symbols = [...new Set(assets.map(item => item.symbol))];
  return { eligible:true, reason:assets.length ? "ready" : "no-verified-registry-holdings", wallet, symbols, assets };
}
