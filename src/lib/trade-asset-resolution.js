export function normalizeAssetLookup(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\b(?:incorporated|inc|corporation|corp|company|co|limited|ltd|plc|stock|equity|token)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

export function resolveVerifiedTradeAsset(intent, tokens, selectedAddress) {
  const requested = normalizeAssetLookup(intent?.assetQuery);
  if (!requested) return { error: "Which verified tokenized stock do you want to trade?" };

  const registry = Array.isArray(tokens) ? tokens : [];
  const selected = registry.find(token => String(token.address || "").toLowerCase() === String(selectedAddress || "").toLowerCase());
  if (selected && [selected.name, selected.symbol].some(value => normalizeAssetLookup(value) === requested)) {
    return { asset: selected };
  }

  const matches = registry.filter(token =>
    normalizeAssetLookup(token.symbol) === requested || normalizeAssetLookup(token.name) === requested
  );
  if (matches.length !== 1) {
    return { error: matches.length > 1
      ? "That asset name matches more than one verified token. Please specify its exact ticker."
      : "I couldn't match that asset to the verified Base tokenized-stock registry. Please use its exact ticker or issuer name." };
  }
  return { asset: matches[0] };
}
