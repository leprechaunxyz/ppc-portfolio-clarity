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

const POLICY_RESTRICTED_COUNTRIES = new Set(["US", "CU", "IR", "KP", "UA"]);
const POLICY_MAX_REVIEW_AGE_MS = 90 * 24 * 60 * 60 * 1000;
const POLICY_MAX_TERM_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * Validate one owner-approved, asset-specific issuer jurisdiction policy.
 * This is a schema/quality gate only; it does not decide which countries an
 * issuer permits, approve an issuer source, or activate the trade API.
 */
export function validateRwaAssetEligibilityPolicy({ policy, expectedAssetAddress, now = Date.now() } = {}) {
  const fail = (code, reason) => ({ valid: false, code, reason });
  if (!policy || typeof policy !== "object" || Array.isArray(policy)) {
    return fail("ASSET_POLICY_INVALID", "The asset eligibility policy must be an object.");
  }
  if (policy.version !== 1) return fail("ASSET_POLICY_VERSION_UNSUPPORTED", "The asset eligibility policy version is missing or unsupported.");
  const assetAddress = String(policy.assetAddress || "").trim().toLowerCase();
  if (!/^0x[a-f0-9]{40}$/.test(assetAddress) || (expectedAssetAddress && assetAddress !== String(expectedAssetAddress).trim().toLowerCase())) {
    return fail("ASSET_POLICY_IDENTITY_MISMATCH", "The policy must bind to the exact expected Base token contract address.");
  }
  if (Number(policy.chainId) !== 8453) return fail("ASSET_POLICY_CHAIN_UNSUPPORTED", "The policy must explicitly identify Base chain 8453.");
  if (!String(policy.policyId || "").trim() || !String(policy.issuerId || "").trim()) {
    return fail("ASSET_POLICY_ISSUER_MISSING", "The policy must identify its policy record and issuer.");
  }
  if (policy.status !== "active") return fail("ASSET_POLICY_NOT_ACTIVE", "The asset policy is not explicitly active.");
  const allowed = parseCountryList(policy.allowedCountries);
  const excluded = parseCountryList(policy.excludedCountries);
  if (!isCountryArray(policy.allowedCountries, false) || !isCountryArray(policy.excludedCountries, true)
    || allowed.length !== policy.allowedCountries.length || excluded.length !== policy.excludedCountries.length
    || [...allowed, ...excluded].some(country => INVALID_COUNTRY_CODES.has(country))) {
    return fail("ASSET_POLICY_COUNTRIES_INVALID", "Allowed and excluded country lists must contain unique two-letter country codes.");
  }
  if (allowed.some(country => POLICY_RESTRICTED_COUNTRIES.has(country))) {
    return fail("ASSET_POLICY_RESTRICTED_COUNTRY_INCLUDED", "The asset policy cannot allow a jurisdiction that PPC blocks at platform level.");
  }
  if (allowed.some(country => excluded.includes(country))) {
    return fail("ASSET_POLICY_COUNTRY_CONFLICT", "A country cannot be both allowed and excluded by the issuer policy.");
  }
  let source;
  try { source = new URL(String(policy.sourceUrl || "")); }
  catch { return fail("ASSET_POLICY_SOURCE_INVALID", "The policy must include a valid HTTPS issuer-policy source."); }
  if (source.protocol !== "https:" || source.username || source.password || source.toString().length > 500) {
    return fail("ASSET_POLICY_SOURCE_INVALID", "The policy source must be a public HTTPS URL without embedded credentials.");
  }
  const clock = typeof now === "number" ? now : Date.parse(now);
  const reviewedAt = Date.parse(policy.reviewedAt || "");
  const sourceReviewedAt = Date.parse(policy.sourceReviewedAt || "");
  const approvedAt = Date.parse(policy.approvedAt || "");
  const expiresAt = Date.parse(policy.expiresAt || "");
  if (![clock, reviewedAt, sourceReviewedAt, approvedAt, expiresAt].every(Number.isFinite)
    || reviewedAt > clock || sourceReviewedAt > reviewedAt || approvedAt < reviewedAt || approvedAt > clock
    || clock - reviewedAt > POLICY_MAX_REVIEW_AGE_MS || expiresAt <= clock
    || expiresAt <= approvedAt || expiresAt - reviewedAt > POLICY_MAX_TERM_MS
    || !String(policy.approvedBy || "").trim()) {
    return fail("ASSET_POLICY_REVIEW_STALE_OR_INVALID", "The policy must have a current source review, explicit owner approval and a future expiry within the permitted review term.");
  }
  return {
    valid: true,
    code: "ASSET_POLICY_VALID",
    policy: {
      version: 1, policyId: String(policy.policyId).trim(), issuerId: String(policy.issuerId).trim(),
      assetAddress, chainId: 8453, status: "active", allowedCountries: allowed,
      excludedCountries: excluded, sourceUrl: source.toString(),
      sourceReviewedAt: new Date(sourceReviewedAt).toISOString(),
      reviewedAt: new Date(reviewedAt).toISOString(),
      approvedBy: String(policy.approvedBy).trim(),
      approvedAt: new Date(approvedAt).toISOString(),
      expiresAt: new Date(expiresAt).toISOString(),
    },
  };
}

export function isEligibilityPolicyConfigured(env = process.env) {
  const platformCountries = parseCountryCodes(env.RWA_ALLOWED_COUNTRIES);
  const operatorBlockedCountries = parseCountryCodes(env.RWA_BLOCKED_COUNTRIES);
  const rules = readAssetRules(env.RWA_ASSET_RULES);
  if (!platformCountries?.length || operatorBlockedCountries === null || !rules) return false;
  return Object.entries(rules).some(([address, policy]) =>
    /^0x[a-f0-9]{40}$/i.test(address) &&
    validateRwaAssetEligibilityPolicy({ policy, expectedAssetAddress: address }).valid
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

  // Runtime eligibility must enforce the complete owner-approved policy schema,
  // not merely the presence of country arrays. This binds the policy to Base and
  // the exact token contract and checks issuer provenance, review, approval and expiry.
  const policyValidation = validateRwaAssetEligibilityPolicy({
    policy: rule,
    expectedAssetAddress: key,
  });
  if (!policyValidation.valid) {
    return { allowed: false, code: policyValidation.code, reason: policyValidation.reason };
  }

  const issuerExcluded = policyValidation.policy.excludedCountries;
  if (issuerExcluded.includes(country)) {
    return { allowed: false, code: "ISSUER_COUNTRY_EXCLUDED", reason: "The issuer does not permit this asset to be offered in your jurisdiction." };
  }

  const assetAllowed = policyValidation.policy.allowedCountries;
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
