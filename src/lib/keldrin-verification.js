const ADDRESS = /^0x[a-f0-9]{40}$/i;
const STATUSES = new Set(["all_checks_passed", "review_required", "insufficient_information", "verification_failed"]);
const RESULTS = new Set(["pass", "review", "fail", "unknown", "info"]);

export function normalizeKeldrinCheck(payload, expectedAddress, checkedAt = new Date().toISOString()) {
  const data = payload?.data;
  const address = String(expectedAddress || "").toLowerCase();
  if (!ADDRESS.test(address)) throw new Error("A valid Base contract address is required.");

  if (!data || !Array.isArray(data.checks)) {
    return { address, status: "insufficient_information", identityResult: "unknown", counts: { pass: 0, review: 0, fail: 0, unknown: 1, info: 0 }, checks: [], checkedAt, error: "Keldrin returned an incomplete verification response." };
  }

  if (String(data.token || "").toLowerCase() !== address) {
    return {
      address, status: "verification_failed", identityResult: "fail",
      counts: { pass: 0, review: 0, fail: 1, unknown: 0, info: 0 },
      checks: [{ id: "identity", result: "fail", code: "response_contract_mismatch", detail: "The verification response did not match the requested contract address.", observed_at: checkedAt, evidence: null }],
      checkedAt, error: "Keldrin response contract did not match the requested address.",
    };
  }

  const checks = data.checks.filter(item => item && typeof item.id === "string" && RESULTS.has(item.result)).map(item => ({
    id: item.id, result: item.result, code: typeof item.code === "string" ? item.code : "unknown",
    detail: typeof item.detail === "string" ? item.detail : "",
    observed_at: typeof item.observed_at === "string" ? item.observed_at : null,
    evidence: item.evidence && typeof item.evidence === "object" ? item.evidence : null,
  }));
  const counts = Object.fromEntries([...RESULTS].map(result => [result, checks.filter(item => item.result === result).length]));
  const identityResult = checks.find(item => item.id === "identity")?.result || "unknown";
  const providerStatus = STATUSES.has(data.status) ? data.status : "insufficient_information";
  // Re-derive the summary from the individual results as a second consistency check.
  // The provider's aggregate label can never override a failing or missing component check.
  const status = counts.fail > 0 ? "verification_failed"
    : counts.unknown > 0 ? "insufficient_information"
    : counts.review > 0 ? "review_required"
    : providerStatus === "all_checks_passed" && identityResult === "pass" && checks.length > 0
      ? "all_checks_passed" : "insufficient_information";

  return {
    address, symbol: typeof data.symbol === "string" ? data.symbol : null,
    status, identityResult, counts, checks,
    checkedAt: typeof data.checked_at === "string" ? data.checked_at : checkedAt,
    coverageLevel: typeof data.coverage_level === "string" ? data.coverage_level : null,
    statusRule: typeof data.status_rule === "string" ? data.status_rule : null,
    error: null,
  };
}

export async function fetchKeldrinAssetCheck(address, fetchImpl = fetch) {
  const normalized = String(address || "").toLowerCase();
  if (!ADDRESS.test(normalized)) throw new Error("Invalid Base contract address.");
  const response = await fetchImpl("https://usekeldrin.co/v1/assets/" + normalized + "/check", {
    method: "GET", headers: { Accept: "application/json" }, cache: "no-store",
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const code = payload?.error?.code || "KELDRIN_UNAVAILABLE";
    return {
      address: normalized, status: "insufficient_information", identityResult: "unknown",
      counts: { pass: 0, review: 0, fail: 0, unknown: 1, info: 0 },
      checks: [], checkedAt: new Date().toISOString(), coverageLevel: null,
      error: response.status === 404 ? "This contract is not present in Keldrin's verified asset records." :
        response.status === 429 ? "Keldrin rate limit reached. Retry later." :
        "Keldrin verification is temporarily unavailable (" + code + ").",
    };
  }
  return normalizeKeldrinCheck(payload, normalized);
}

export async function fetchKeldrinAssetRegistry(fetchImpl = fetch) {
  const response = await fetchImpl("https://usekeldrin.co/v1/assets", {
    method: "GET", headers: { Accept: "application/json" }, cache: "no-store",
  });
  if (!response.ok) throw new Error("Keldrin asset registry returned HTTP " + response.status);
  const payload = await response.json();
  if (!Array.isArray(payload?.data)) throw new Error("Keldrin asset registry returned an unexpected response.");
  const assets = {};
  for (const item of payload.data) {
    const address = String(item?.contract_address || "").toLowerCase();
    if (item?.chain_id !== 8453 || !ADDRESS.test(address)) continue;
    assets[address] = {
      identityState: ["verified", "mismatch", "incomplete"].includes(item.identity_state) ? item.identity_state : "unknown",
      coverageLevel: typeof item.coverage_level === "string" ? item.coverage_level : null,
      supplyState: ["issued", "registered_not_issued", "unknown"].includes(item.supply_state) ? item.supply_state : "unknown",
    };
  }
  return { assets, asOf: typeof payload.meta?.as_of === "string" ? payload.meta.as_of : null };
}
