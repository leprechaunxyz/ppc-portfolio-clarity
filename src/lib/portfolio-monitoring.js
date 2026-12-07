const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const SYMBOL = /^[A-Z0-9.]{1,12}$/;

function normalizeAddress(value) {
  const address = String(value || "").trim().toLowerCase();
  return ADDRESS.test(address) ? address : "";
}

export function buildPortfolioMonitoringPlan({ walletAddress, session, holdings, scanComplete, demoMode }) {
  if (demoMode) return { eligible:false, reason:"demo-mode", wallet:null, symbols:[] };
  if (scanComplete !== true) return { eligible:false, reason:"incomplete-scan", wallet:null, symbols:[] };
  const wallet = normalizeAddress(walletAddress);
  const sessionWallet = normalizeAddress(session?.address);
  if (!session?.authenticated || !sessionWallet) return { eligible:false, reason:"cloud-sync-not-authenticated", wallet:null, symbols:[] };
  if (!wallet || wallet !== sessionWallet) return { eligible:false, reason:"wallet-session-mismatch", wallet:null, symbols:[] };

  const rows = Array.isArray(holdings) ? holdings : [];
  const symbols = [...new Set(rows.filter((item) => {
    const address = normalizeAddress(item?.address || item?.tokenAddress);
    const symbol = String(item?.symbol || "").trim().toUpperCase();
    return Boolean(address && SYMBOL.test(symbol));
  }).map((item) => String(item.symbol).trim().toUpperCase()))];

  return { eligible:true, reason:symbols.length ? "ready" : "no-supported-holdings", wallet, symbols };
}
