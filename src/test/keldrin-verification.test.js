import test from "node:test";
import assert from "node:assert/strict";
import { fetchKeldrinAssetCheck, fetchKeldrinAssetRegistry, normalizeKeldrinCheck } from "../lib/keldrin-verification.js";

const address = "0x1234567890123456789012345678901234567890";
const passing = { data: { token: address, symbol: "NVDAc", status: "all_checks_passed", checked_at: "2026-12-10T12:00:00.000Z", checks: [
  { id: "identity", result: "pass", code: "identity_verified", detail: "Identity matches." },
  { id: "issuance", result: "pass", code: "issued", detail: "Supply exists." },
  { id: "nav", result: "pass", code: "nav_fresh", detail: "NAV is fresh." },
] } };

test("accepts a pass only when Keldrin explicitly passes the exact contract identity", () => {
  const result = normalizeKeldrinCheck(passing, address);
  assert.equal(result.status, "all_checks_passed");
  assert.equal(result.identityResult, "pass");
  assert.equal(result.counts.pass, 3);
});

test("never upgrades an overall pass when identity is missing or unknown", () => {
  const payload = structuredClone(passing);
  payload.data.checks = payload.data.checks.filter(item => item.id !== "identity");
  assert.equal(normalizeKeldrinCheck(payload, address).status, "insufficient_information");
});

test("preserves review, fail and unknown outcomes without treating them as passes", () => {
  for (const [status, result] of [["review_required", "review"], ["verification_failed", "fail"], ["insufficient_information", "unknown"]]) {
    const payload = structuredClone(passing);
    payload.data.status = status;
    payload.data.checks[1].result = result;
    const normalized = normalizeKeldrinCheck(payload, address);
    assert.equal(normalized.status, status);
    assert.equal(normalized.counts[result], 1);
  }
});

test("rejects a response for a different contract", () => {
  const result = normalizeKeldrinCheck(passing, "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  assert.equal(result.status, "verification_failed");
  assert.equal(result.identityResult, "fail");
});

test("maps provider errors to insufficient information, never a pass", async () => {
  const result = await fetchKeldrinAssetCheck(address, async () => ({
    ok: false, status: 404, json: async () => ({ error: { code: "UNKNOWN_ASSET" } }),
  }));
  assert.equal(result.status, "insufficient_information");
  assert.equal(result.identityResult, "unknown");
  assert.match(result.error, /not present/);
});

test("individual evidence checks override an inconsistent provider aggregate pass", () => {
  const payload = structuredClone(passing);
  payload.data.checks[1].result = "unknown";
  const result = normalizeKeldrinCheck(payload, address);
  assert.equal(result.status, "insufficient_information");
  assert.equal(result.counts.unknown, 1);
});

test("loads only Base Keldrin registry records and preserves unknown identity states", async () => {
  const result = await fetchKeldrinAssetRegistry(async () => ({
    ok: true,
    json: async () => ({ meta: { as_of: "2026-12-10T12:00:00.000Z" }, data: [
      { chain_id: 8453, contract_address: address, identity_state: "verified", coverage_level: "full", supply_state: "issued" },
      { chain_id: 1, contract_address: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", identity_state: "verified" },
      { chain_id: 8453, contract_address: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", identity_state: "future_value" },
    ] }),
  }));
  assert.equal(result.assets[address].identityState, "verified");
  assert.equal(result.assets["0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"].identityState, "unknown");
  assert.equal(result.assets["0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"].supplyState, "unknown");
  assert.equal(result.assets["0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"], undefined);
  assert.equal(result.asOf, "2026-12-10T12:00:00.000Z");
});
