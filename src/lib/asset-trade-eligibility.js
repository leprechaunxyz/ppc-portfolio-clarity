const ADDRESS = /^0x[a-f0-9]{40}$/;
const POSITIVE_DECIMAL = /^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/;
const MAX_NAV_AGE_MS = 24 * 60 * 60 * 1000;

function positiveDecimal(value) {
  const text = String(value ?? "");
  if (!POSITIVE_DECIMAL.test(text)) return false;
  const number = Number(text);
  return Number.isFinite(number) && number > 0;
}

export function evaluateRegistryAssetForTrade(asset, now = Date.now()) {
  if (!asset || typeof asset !== "object" || !ADDRESS.test(String(asset.address || "").toLowerCase())) {
    return { allowed:false, code:"ASSET_IDENTITY_INVALID", reason:"The issuer registry did not provide a valid contract address for this asset." };
  }
  if (!/^[0-9]+$/.test(String(asset.decimals ?? "")) || !Number.isInteger(Number(asset.decimals)) || Number(asset.decimals) < 0 || Number(asset.decimals) > 36) {
    return { allowed:false, code:"ASSET_DECIMALS_INVALID", reason:"The token's decimal metadata is unavailable or invalid." };
  }
  if (!Array.isArray(asset.pausedFeatures)) {
    return { allowed:false, code:"ISSUER_STATUS_UNKNOWN", reason:"The issuer pause status is unavailable. Trading is disabled until the registry confirms the asset status." };
  }
  if (asset.pausedFeatures.length > 0) {
    return { allowed:false, code:"ISSUER_FEATURE_PAUSED", reason:"The issuer has paused one or more features for this asset. Trading is disabled until the issuer status is reviewed." };
  }
  if (!positiveDecimal(asset.multiplier)) {
    return { allowed:false, code:"ASSET_MULTIPLIER_INVALID", reason:"The issuer's token multiplier is missing or invalid. Trading is disabled until registry metadata is verified." };
  }
  if (!positiveDecimal(asset.navPrice)) {
    return { allowed:false, code:"ISSUER_NAV_INVALID", reason:"The issuer NAV reference is missing or invalid. Trading is disabled until a valid reference is available." };
  }
  const navTimestamp = Date.parse(String(asset.navUpdatedAt || ""));
  const navAge = now - navTimestamp;
  if (!Number.isFinite(navTimestamp) || navAge < 0 || navAge > MAX_NAV_AGE_MS) {
    return { allowed:false, code:"ISSUER_NAV_STALE", reason:"The issuer NAV reference is missing, future-dated, or older than 24 hours. Trading is disabled until it is refreshed." };
  }
  return { allowed:true, code:"REGISTRY_ASSET_ELIGIBLE" };
}
