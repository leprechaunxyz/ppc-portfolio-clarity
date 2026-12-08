const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const SYMBOL = /^[A-Z0-9.]{1,12}$/;

export function validateAssetSubscription({ symbol, tokenAddress, registryPayload } = {}) {
  const normalizedSymbol = String(symbol || "").trim().toUpperCase();
  const normalizedAddress = String(tokenAddress || "").trim().toLowerCase();
  if (!SYMBOL.test(normalizedSymbol) || !ADDRESS.test(normalizedAddress)) {
    return { ok: false, code: "INVALID_ASSET_SUBSCRIPTION" };
  }
  if (Number(registryPayload?.chainId) !== 8453 || registryPayload?.paginationComplete !== true) {
    return { ok: false, code: "TOKEN_REGISTRY_INCOMPLETE" };
  }
  const tokens = Array.isArray(registryPayload?.tokens)
    ? registryPayload.tokens
    : Array.isArray(registryPayload?.assets) ? registryPayload.assets : [];
  const symbolMatches = tokens.filter(item =>
    String(item?.symbol || "").trim().toUpperCase() === normalizedSymbol &&
    ADDRESS.test(String(item?.address || item?.contract_address || ""))
  );
  if (symbolMatches.length !== 1) return { ok: false, code: "TOKEN_SYMBOL_NOT_UNIQUE" };
  const registryAddress = String(symbolMatches[0].address || symbolMatches[0].contract_address).toLowerCase();
  if (registryAddress !== normalizedAddress) return { ok: false, code: "TOKEN_ADDRESS_MISMATCH" };
  return { ok: true, symbol: normalizedSymbol, tokenAddress: normalizedAddress, chainId: 8453 };
}
