function formatUnitsExact(raw, decimals) {
  const digits = raw.toString().padStart(decimals + 1, "0");
  if (decimals === 0) return digits;
  const whole = digits.slice(0, -decimals);
  const fraction = digits.slice(-decimals).replace(/0+$/, "");
  return fraction ? whole + "." + fraction : whole;
}

function buildHolding(token, rawBalance, nowMs = Date.now()) {
  if (typeof rawBalance !== "string" || !/^0x[0-9a-f]+$/i.test(rawBalance)) throw new Error("Invalid token balance result");
  const raw = BigInt(rawBalance);
  if (raw === 0n) return null;
  const decimals = Number(token.decimals ?? 8);
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) throw new Error("Unsupported token decimals");
  const balanceExact = formatUnitsExact(raw, decimals);
  const balance = Number(balanceExact);
  if (!Number.isFinite(balance)) throw new Error("Token balance exceeds supported numeric range");
  const multiplierText = String(token.multiplier ?? "1");
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/.test(multiplierText) || Number(multiplierText) <= 0 || !Number.isFinite(Number(multiplierText))) {
    throw new Error("Invalid token share multiplier");
  }
  const multiplierValue = Number(multiplierText);
  const multiplier = multiplierValue;
  const multiplierParts = multiplierText.split(".");
  const multiplierScale = 10n ** BigInt((multiplierParts[1] || "").length);
  const multiplierNumerator = BigInt(multiplierParts.join(""));
  const sharesNumerator = raw * multiplierNumerator;
  const sharesScale = 10n ** BigInt(decimals) * multiplierScale;
  const sharesWhole = sharesNumerator / sharesScale;
  const sharesRemainder = sharesNumerator % sharesScale;
  const sharesExact = sharesRemainder === 0n
    ? sharesWhole.toString()
    : sharesWhole.toString() + "." + sharesRemainder.toString().padStart(decimals + (multiplierParts[1] || "").length, "0").replace(/0+$/, "");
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
    balanceExact,
    balanceRaw: raw.toString(),
    shares,
    sharesExact,
    multiplier,
    navPrice,
    navUpdatedAt,
    navStale,
    referenceValue: navPrice !== null && !navStale ? shares * navPrice : null,
    icon: token.icon ?? token.icon_url ?? null,
    pausedFeatures: token.pausedFeatures ?? token.paused_features ?? [],
  };
}

function parseRegistryPage(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !Array.isArray(payload.tokens)) {
    throw new Error("Invalid Coinbase token registry page: tokens must be an array");
  }
  const rawNextPageToken = payload.next_page_token;
  if (rawNextPageToken !== undefined && rawNextPageToken !== null && typeof rawNextPageToken !== "string") {
    throw new Error("Invalid Coinbase token registry pagination token");
  }
  return {
    tokens: payload.tokens,
    nextPageToken: typeof rawNextPageToken === "string" && rawNextPageToken.trim() ? rawNextPageToken.trim() : null,
  };
}

function assertBatchResultCount(results, expectedCount) {
  if (!Array.isArray(results) || !Number.isInteger(expectedCount) || expectedCount < 0 || results.length !== expectedCount) {
    throw new Error("Base Multicall returned an incomplete balance result batch");
  }
  return results;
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

module.exports = { buildHolding, partitionRegistryTokens, parseRegistryPage, assertBatchResultCount };
