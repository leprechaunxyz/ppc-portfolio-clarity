const BROADLY_RESTRICTED_COUNTRIES = new Set(["CU", "IR", "KP"]);
// OFAC restrictions also cover specified Ukrainian regions. Cloudflare country-only
// geolocation cannot identify those regions, so UA is separately over-blocked as a
// conservative screening limitation, not classified as a comprehensively sanctioned country.
const INVALID_COUNTRY_CODES = new Set(["", "XX", "T1", "ZZ"]);

function parseCountryList(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((entry) => String(entry || "").trim().toUpperCase()).filter((entry) => /^[A-Z]{2}$/.test(entry)))];
}

function parseCountryCodes(value) {
  const entries = String(value || "").split(",").map((entry) => entry.trim().toUpperCase()).filter(Boolean);
  if (!entries.every((entry) => /^[A-Z]{2}$/.test(entry))) return null;
  return [...new Set(entries)];
}

function isCountryArray(value, allowEmpty = true) {
  return Array.isArray(value) && (allowEmpty || value.length > 0) && value.every((entry) => /^[A-Z]{2}$/.test(String(entry || "").trim().toUpperCase()));
}

function readAssetRules(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isEligibilityPolicyConfigured(env = process.env) {
  const platformCountries = parseCountryCodes(env.RWA_ALLOWED_COUNTRIES);
  const operatorBlockedCountries = parseCountryCodes(env.RWA_BLOCKED_COUNTRIES);
  const rules = readAssetRules(env.RWA_ASSET_RULES);
  if (!platformCountries?.length || operatorBlockedCountries === null || !rules) return false;
  return Object.entries(rules).some(([address, rule]) =>
    /^0x[a-f0-9]{40}$/i.test(address) &&
    rule && typeof rule === "object" && !Array.isArray(rule) &&
    isCountryArray(rule.allowedCountries, false) &&
    isCountryArray(rule.excludedCountries, true)
  );
}

export function evaluateRwaEligibility({ countryHeader, assetAddress, env = process.env }) {
  const country = String(countryHeader || "").trim().toUpperCase();
  if (INVALID_COUNTRY_CODES.has(country)) {
    return { allowed: false, code: "GEOLOCATION_UNAVAILABLE", reason: "Your jurisdiction could not be verified. RWA access is unavailable." };
  }

  const operatorBlockedCountries = parseCountryCodes(env.RWA_BLOCKED_COUNTRIES);
  if (operatorBlockedCountries === null) {
    return { allowed: false, code: "BLOCKLIST_POLICY_INVALID", reason: "RWA access is disabled because the operator jurisdiction blocklist is invalid." };
  }
  if (country === "US" || BROADLY_RESTRICTED_COUNTRIES.has(country) || operatorBlockedCountries.includes(country)) {
    return { allowed: false, code: "RESTRICTED_JURISDICTION", reason: "RWA access is unavailable in this jurisdiction." };
  }
  if (country === "UA") {
    return { allowed: false, code: "REGION_LEVEL_SCREENING_UNAVAILABLE", reason: "RWA access is unavailable because this service cannot verify whether the request originates from a restricted Ukrainian region." };
  }

  const platformCountries = parseCountryCodes(env.RWA_ALLOWED_COUNTRIES);
  if (platformCountries === null) {
    return { allowed: false, code: "PLATFORM_POLICY_INVALID", reason: "RWA access is disabled because the platform jurisdiction allowlist is invalid." };
  }
  if (!platformCountries.length) {
    return { allowed: false, code: "PLATFORM_POLICY_NOT_CONFIGURED", reason: "RWA access is disabled until the platform jurisdiction policy is configured." };
  }
  if (!platformCountries.includes(country)) {
    return { allowed: false, code: "PLATFORM_COUNTRY_NOT_ALLOWED", reason: "RWA access is not enabled in your detected jurisdiction." };
  }

  const rules = readAssetRules(env.RWA_ASSET_RULES);
  if (!rules) {
    return { allowed: false, code: "ASSET_RULES_NOT_CONFIGURED", reason: "RWA access is disabled until issuer and asset-specific geographic rules are configured." };
  }

  const key = String(assetAddress || "").toLowerCase();
  const rule = rules[key];
  if (!rule || typeof rule !== "object" || Array.isArray(rule)) {
    return { allowed: false, code: "ASSET_RULES_MISSING", reason: "This asset is not enabled because its issuer geographic restrictions have not been configured." };
  }

  if (!isCountryArray(rule.allowedCountries, false) || !isCountryArray(rule.excludedCountries, true)) {
    return { allowed: false, code: "ASSET_RULES_INVALID", reason: "This asset is disabled because its issuer geographic policy is incomplete or invalid." };
  }

  const issuerExcluded = parseCountryList(rule.excludedCountries);
  if (issuerExcluded.includes(country)) {
    return { allowed: false, code: "ISSUER_COUNTRY_EXCLUDED", reason: "The issuer does not permit this asset to be offered in your jurisdiction." };
  }

  const assetAllowed = parseCountryList(rule.allowedCountries);
  if (!assetAllowed.length || !assetAllowed.includes(country)) {
    return { allowed: false, code: "ASSET_COUNTRY_NOT_ALLOWED", reason: "This asset is not approved for offering in your jurisdiction." };
  }

  return { allowed: true, country, code: "ELIGIBLE" };
}

export function applyTrustedCountryHeader(requestHeaders, edgeCountry) {
  const headers = new Headers(requestHeaders);
  // Never accept a caller-supplied copy of this internal header.
  headers.delete("x-ppc-edge-country");
  const country = String(edgeCountry || "").trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(country)) headers.set("x-ppc-edge-country", country);
  return headers;
}

export function getRwaCountryFromRequest(requestHeaders) {
  // The API adapter supplies this value only from Cloudflare Workers request.cf.country.
  // Do not trust browser-supplied headers, query parameters, or client-side assertions.
  return String(requestHeaders?.["cf-ipcountry"] || "").trim().toUpperCase();
}
