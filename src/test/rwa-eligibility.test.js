import test from "node:test";
import assert from "node:assert/strict";
import { evaluateRwaEligibility, getRwaCountryFromRequest, isEligibilityPolicyConfigured, validateRwaAssetEligibilityPolicy } from "../lib/rwa-eligibility.js";

const TOKEN = "0x1111111111111111111111111111111111111111";

function makeAssetPolicy(assetAddress, allowedCountries = ["GB", "CA"], excludedCountries = ["CA"]) {
  const now = Date.now();
  return {
    version: 1,
    policyId: "policy-test-1",
    issuerId: "issuer-test-1",
    assetAddress,
    chainId: 8453,
    status: "active",
    allowedCountries,
    excludedCountries,
    sourceUrl: "https://issuer.example/legal/token-eligibility",
    sourceReviewedAt: new Date(now - 3 * 86400000).toISOString(),
    reviewedAt: new Date(now - 2 * 86400000).toISOString(),
    approvedBy: "owner-approval-reference",
    approvedAt: new Date(now - 86400000).toISOString(),
    expiresAt: new Date(now + 30 * 86400000).toISOString(),
  };
}

const validEnv = {
  RWA_ALLOWED_COUNTRIES: "GB,CA",
  RWA_BLOCKED_COUNTRIES: "",
  RWA_ASSET_RULES: JSON.stringify({ [TOKEN]: makeAssetPolicy(TOKEN) }),
};

test("allows a country only when platform and issuer both explicitly allow it", () => {
  const result = evaluateRwaEligibility({ countryHeader: "GB", assetAddress: TOKEN, env: validEnv });
  assert.equal(result.allowed, true);
  assert.equal(result.code, "ELIGIBLE");
});

test("the United States remains blocked even if platform and asset rules allow it", () => {
  const permissiveEnv = {
    RWA_ALLOWED_COUNTRIES: "US,GB",
    RWA_BLOCKED_COUNTRIES: "",
    RWA_ASSET_RULES: JSON.stringify({
      [TOKEN]: { allowedCountries: ["US", "GB"], excludedCountries: [] },
    }),
  };
  const result = evaluateRwaEligibility({ countryHeader: "US", assetAddress: TOKEN, env: permissiveEnv });
  assert.equal(result.allowed, false);
  assert.equal(result.code, "RESTRICTED_JURISDICTION");
});

test("issuer country rules are bound to exact token contract addresses", () => {
  const otherToken = "0x2222222222222222222222222222222222222222";
  const result = evaluateRwaEligibility({ countryHeader: "GB", assetAddress: otherToken, env: validEnv });
  assert.equal(result.allowed, false);
  assert.equal(result.code, "ASSET_RULES_MISSING");
});

test("blocks the United States and comprehensively restricted country blocks", () => {
  for (const country of ["US", "CU", "IR", "KP"]) {
    const result = evaluateRwaEligibility({ countryHeader: country, assetAddress: TOKEN, env: validEnv });
    assert.equal(result.allowed, false, country);
    assert.equal(result.code, "RESTRICTED_JURISDICTION", country);
  }
});

test("blocks all Ukraine traffic because region-level geolocation is unavailable", () => {
  const result = evaluateRwaEligibility({ countryHeader: "UA", assetAddress: TOKEN, env: validEnv });
  assert.equal(result.allowed, false);
  assert.equal(result.code, "REGION_LEVEL_SCREENING_UNAVAILABLE");
});

test("blocks unknown or missing geolocation", () => {
  for (const countryHeader of ["", "XX", "T1", "ZZ", undefined]) {
    const result = evaluateRwaEligibility({ countryHeader, assetAddress: TOKEN, env: validEnv });
    assert.equal(result.allowed, false);
    assert.equal(result.code, "GEOLOCATION_UNAVAILABLE");
  }
});

test("blocks countries outside the platform allowlist", () => {
  const result = evaluateRwaEligibility({ countryHeader: "NG", assetAddress: TOKEN, env: validEnv });
  assert.equal(result.allowed, false);
  assert.equal(result.code, "PLATFORM_COUNTRY_NOT_ALLOWED");
});

test("blocks issuer-excluded countries even when platform allows them", () => {
  const result = evaluateRwaEligibility({ countryHeader: "CA", assetAddress: TOKEN, env: validEnv });
  assert.equal(result.allowed, false);
  assert.equal(result.code, "ISSUER_COUNTRY_EXCLUDED");
});

test("fails closed when platform allowlist is absent or malformed", () => {
  for (const value of ["", "GB,NOT_A_COUNTRY"]) {
    const result = evaluateRwaEligibility({
      countryHeader: "GB",
      assetAddress: TOKEN,
      env: { ...validEnv, RWA_ALLOWED_COUNTRIES: value },
    });
    assert.equal(result.allowed, false);
    assert.ok(["PLATFORM_POLICY_NOT_CONFIGURED", "PLATFORM_POLICY_INVALID"].includes(result.code));
  }
});

test("fails closed when issuer policy is missing or incomplete", () => {
  for (const rules of ["{}", JSON.stringify({ [TOKEN]: { allowedCountries: ["GB"] } })]) {
    const result = evaluateRwaEligibility({
      countryHeader: "GB",
      assetAddress: TOKEN,
      env: { ...validEnv, RWA_ASSET_RULES: rules },
    });
    assert.equal(result.allowed, false);
    assert.ok(["ASSET_RULES_MISSING", "ASSET_POLICY_VERSION_UNSUPPORTED", "ASSET_POLICY_COUNTRIES_INVALID"].includes(result.code));
  }
});

test("fails closed when the operator blocklist is malformed", () => {
  const result = evaluateRwaEligibility({
    countryHeader: "GB",
    assetAddress: TOKEN,
    env: { ...validEnv, RWA_BLOCKED_COUNTRIES: "GB,NOT_A_COUNTRY" },
  });
  assert.equal(result.allowed, false);
  assert.equal(result.code, "BLOCKLIST_POLICY_INVALID");
});

test("fails closed when an issuer policy is stale, unapproved or bound to a different chain", () => {
  const stale = makeAssetPolicy(TOKEN);
  stale.reviewedAt = new Date(Date.now() - 120 * 86400000).toISOString();
  const unapproved = makeAssetPolicy(TOKEN);
  unapproved.approvedBy = "";
  const wrongChain = makeAssetPolicy(TOKEN);
  wrongChain.chainId = 1;

  for (const policy of [stale, unapproved, wrongChain]) {
    const env = { ...validEnv, RWA_ASSET_RULES: JSON.stringify({ [TOKEN]: policy }) };
    assert.equal(isEligibilityPolicyConfigured(env), false);
    const result = evaluateRwaEligibility({ countryHeader: "GB", assetAddress: TOKEN, env });
    assert.equal(result.allowed, false);
    assert.ok(result.code.startsWith("ASSET_POLICY_"));
  }
});

test("reads geolocation only from the server-provided header map", () => {
  assert.equal(getRwaCountryFromRequest({ "cf-ipcountry": "GB" }), "GB");
  assert.equal(getRwaCountryFromRequest({ "cf-ipcountry": "" }), "");
  assert.equal(getRwaCountryFromRequest({ "x-country": "GB" }), "");
});

test("eligibility readiness requires valid country lists and at least one valid issuer asset rule", () => {
  const base = {
    RWA_ALLOWED_COUNTRIES: "NG,GB",
    RWA_BLOCKED_COUNTRIES: "",
    RWA_ASSET_RULES: JSON.stringify({
      "0x0000000000000000000000000000000000000001": makeAssetPolicy(
        "0x0000000000000000000000000000000000000001",
        ["NG"],
        ["GB"],
      ),
    }),
  };
  assert.equal(isEligibilityPolicyConfigured(base), true);
  assert.equal(isEligibilityPolicyConfigured({ ...base, RWA_ASSET_RULES: "{}" }), false);
  assert.equal(isEligibilityPolicyConfigured({ ...base, RWA_ALLOWED_COUNTRIES: "NG,invalid" }), false);
  assert.equal(isEligibilityPolicyConfigured({ ...base, RWA_BLOCKED_COUNTRIES: "bad" }), false);
  assert.equal(isEligibilityPolicyConfigured({ ...base, RWA_ASSET_RULES: JSON.stringify({
    "0x0000000000000000000000000000000000000001": makeAssetPolicy(
      "0x0000000000000000000000000000000000000001",
      [],
      [],
    ),
  }) }), false);
});


const policyNow="2026-12-09T12:00:00.000Z";
const validAssetPolicy={
  version:1,policyId:"policy-example-1",issuerId:"issuer-example",assetAddress:TOKEN,chainId:8453,status:"active",
  allowedCountries:["GB","CA"],excludedCountries:["AU"],sourceUrl:"https://issuer.example/legal/token-eligibility",
  sourceReviewedAt:"2026-12-01T10:00:00.000Z",reviewedAt:"2026-12-02T10:00:00.000Z",
  approvedBy:"operator-approval-ref",approvedAt:"2026-12-03T10:00:00.000Z",expiresAt:"2027-06-01T00:00:00.000Z"
};

test("validates an owner-approved, fresh Base asset eligibility policy without activating trading",()=>{
 const result=validateRwaAssetEligibilityPolicy({policy:validAssetPolicy,expectedAssetAddress:TOKEN,now:policyNow});
 assert.equal(result.valid,true);
 assert.equal(result.code,"ASSET_POLICY_VALID");
 assert.equal(result.policy.chainId,8453);
 assert.deepEqual(result.policy.allowedCountries,["GB","CA"]);
 assert.equal(result.policy.assetAddress,TOKEN);
});

test("eligibility policy contract rejects mismatched assets, wrong chain and unsupported schema versions",()=>{
 assert.equal(validateRwaAssetEligibilityPolicy({policy:{...validAssetPolicy,assetAddress:"0x2222222222222222222222222222222222222222"},expectedAssetAddress:TOKEN,now:policyNow}).code,"ASSET_POLICY_IDENTITY_MISMATCH");
 assert.equal(validateRwaAssetEligibilityPolicy({policy:{...validAssetPolicy,chainId:1},expectedAssetAddress:TOKEN,now:policyNow}).code,"ASSET_POLICY_CHAIN_UNSUPPORTED");
 assert.equal(validateRwaAssetEligibilityPolicy({policy:{...validAssetPolicy,version:2},expectedAssetAddress:TOKEN,now:policyNow}).code,"ASSET_POLICY_VERSION_UNSUPPORTED");
});

test("eligibility policy contract rejects restricted, duplicate and conflicting country rules",()=>{
 assert.equal(validateRwaAssetEligibilityPolicy({policy:{...validAssetPolicy,allowedCountries:["GB","US"]},now:policyNow}).code,"ASSET_POLICY_RESTRICTED_COUNTRY_INCLUDED");
 assert.equal(validateRwaAssetEligibilityPolicy({policy:{...validAssetPolicy,allowedCountries:["GB","GB"]},now:policyNow}).code,"ASSET_POLICY_COUNTRIES_INVALID");
 assert.equal(validateRwaAssetEligibilityPolicy({policy:{...validAssetPolicy,excludedCountries:["GB"]},now:policyNow}).code,"ASSET_POLICY_COUNTRY_CONFLICT");
});

test("eligibility policy contract rejects reserved unknown country codes",()=>{
 assert.equal(validateRwaAssetEligibilityPolicy({policy:{...validAssetPolicy,allowedCountries:["GB","ZZ"]},now:policyNow}).code,"ASSET_POLICY_COUNTRIES_INVALID");
});

test("eligibility policy contract requires safe HTTPS provenance and fresh owner approval",()=>{
 assert.equal(validateRwaAssetEligibilityPolicy({policy:{...validAssetPolicy,sourceUrl:"http://issuer.example/policy"},now:policyNow}).code,"ASSET_POLICY_SOURCE_INVALID");
 assert.equal(validateRwaAssetEligibilityPolicy({policy:{...validAssetPolicy,sourceUrl:"https://user:secret@issuer.example/policy"},now:policyNow}).code,"ASSET_POLICY_SOURCE_INVALID");
 assert.equal(validateRwaAssetEligibilityPolicy({policy:{...validAssetPolicy,reviewedAt:"2026-01-01T00:00:00.000Z"},now:policyNow}).code,"ASSET_POLICY_REVIEW_STALE_OR_INVALID");
 assert.equal(validateRwaAssetEligibilityPolicy({policy:{...validAssetPolicy,approvedBy:""},now:policyNow}).code,"ASSET_POLICY_REVIEW_STALE_OR_INVALID");
 assert.equal(validateRwaAssetEligibilityPolicy({policy:{...validAssetPolicy,expiresAt:"2026-12-08T00:00:00.000Z"},now:policyNow}).code,"ASSET_POLICY_REVIEW_STALE_OR_INVALID");
});
