const HASH = /^0x[a-fA-F0-9]{64}$/;
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const TYPES = new Set(["approval", "swap"]);
const STATUSES = new Set(["submitted", "confirmed", "failed"]);

export function sanitizeTradeActivity(items, walletAddress) {
  const wallet = String(walletAddress || "").toLowerCase();
  if (!ADDRESS.test(wallet) || !Array.isArray(items)) return [];
  return items.filter(item =>
    item && typeof item === "object" &&
    String(item.wallet || "").toLowerCase() === wallet &&
    HASH.test(String(item.hash || "")) &&
    TYPES.has(item.type) &&
    STATUSES.has(item.status) &&
    Number.isFinite(Date.parse(String(item.createdAt || "")))
  ).slice(0, 50).map(item => ({
    hash: String(item.hash),
    wallet,
    type: item.type,
    status: item.status,
    side: item.side === "sell" ? "sell" : "buy",
    assetSymbol: String(item.assetSymbol || "").slice(0, 24),
    summary: String(item.summary || "").slice(0, 180),
    createdAt: String(item.createdAt || ""),
    blockNumber: item.blockNumber == null ? null : String(item.blockNumber),
  }));
}

export function upsertTradeActivity(items, entry, walletAddress) {
  const wallet = String(walletAddress || "").toLowerCase();
  const current = sanitizeTradeActivity(items, wallet);
  const next = sanitizeTradeActivity([{
    ...entry,
    wallet,
    status: STATUSES.has(entry?.status) ? entry.status : "submitted",
  }, ...current.filter(item => item.hash !== entry?.hash)], wallet);
  return next.slice(0, 50);
}

export function updateTradeActivity(items, hash, status, blockNumber, walletAddress) {
  if (!STATUSES.has(status)) return sanitizeTradeActivity(items, walletAddress);
  return sanitizeTradeActivity(items, walletAddress).map(item =>
    item.hash.toLowerCase() === String(hash || "").toLowerCase()
      ? { ...item, status, blockNumber: blockNumber == null ? item.blockNumber : String(blockNumber) }
      : item
  );
}
