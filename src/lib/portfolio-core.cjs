function buildHolding(token, rawBalance, nowMs = Date.now()) {
  if (typeof rawBalance !== "string" || !/^0x[0-9a-f]+$/i.test(rawBalance)) throw new Error("Invalid token balance result");
  const raw = BigInt(rawBalance);
  if (raw === 0n) return null;
  const decimals = Number(token.decimals ?? 8);
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) throw new Error("Unsupported token decimals");
  const balance = Number(raw) / Math.pow(10, decimals);
  if (!Number.isFinite(balance)) throw new Error("Token balance exceeds supported numeric range");
  const multiplierValue = Number(token.multiplier ?? 1);
  const multiplier = Number.isFinite(multiplierValue) && multiplierValue > 0 ? multiplierValue : 1;
  const navValue = Number(token.navPrice ?? token.nav_price ?? 0);
  const navPrice = Number.isFinite(navValue) && navValue > 0 ? navValue : null;
  const navUpdatedAt = token.navUpdatedAt ?? token.nav_price_updated_at ?? null;
  const updated = navUpdatedAt ? new Date(navUpdatedAt) : null;
  const age = updated && !Number.isNaN(updated.getTime()) ? nowMs - updated.getTime() : null;
  const navStale = age === null || age < 0 || age > 24 * 60 * 60 * 1000;
  const shares = balance * multiplier;
  return {
    address: token.address ?? token.contract_address,
    symbol: token.symbol,
    name: token.name,
    decimals,
    balance,
    shares,
    multiplier,
    navPrice,
    navUpdatedAt,
    navStale,
    referenceValue: navPrice !== null && !navStale ? shares * navPrice : null,
    icon: token.icon ?? token.icon_url ?? null,
    pausedFeatures: token.pausedFeatures ?? token.paused_features ?? [],
  };
}

function partitionRegistryTokens(tokens) {
  const valid = [];
  const invalid = [];
  for (const token of Array.isArray(tokens) ? tokens : []) {
    const address = String(token?.contract_address || "");
    const decimals = Number(token?.decimals);
    if (!/^0x[a-fA-F0-9]{40}$/.test(address) || !Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
      invalid.push({ address: /^0x[a-fA-F0-9]{40}$/.test(address) ? address : null, symbol: token?.symbol || null });
    } else {
      valid.push(token);
    }
  }
  return { valid, invalid };
}

module.exports = { buildHolding, partitionRegistryTokens };
