import test from "node:test";
import assert from "node:assert/strict";
import { getMarketFreshness } from "../lib/market-freshness.js";

const now = Date.parse("2026-12-07T12:00:00.000Z");

test("classifies recent per-asset market retrieval as fresh", () => {
  const result = getMarketFreshness({ retrievedAt: new Date(now - 60000).toISOString() }, now);
  assert.equal(result.tone, "fresh");
  assert.match(result.label, /Retrieved 1m ago/);
});

test("marks older cached observations stale and then outdated", () => {
  assert.equal(getMarketFreshness({ retrievedAt: new Date(now - 180000).toISOString() }, now).tone, "stale");
  assert.equal(getMarketFreshness({ retrievedAt: new Date(now - 600000).toISOString() }, now).tone, "unavailable");
});

test("does not fabricate freshness when there is no pool or timestamp", () => {
  assert.equal(getMarketFreshness(null, now).label, "No pool observation");
  assert.equal(getMarketFreshness({ retrievedAt: "invalid" }, now).tone, "unavailable");
  assert.equal(getMarketFreshness({ retrievedAt: new Date(now + 1000).toISOString() }, now).label, "Timestamp unavailable");
});

test("uses the explicit retrieval timestamp while retaining the older observedAt field", () => {
  const result = getMarketFreshness({ retrievedAt: new Date(now - 30000).toISOString(), observedAt: new Date(now - 900000).toISOString() }, now);
  assert.equal(result.tone, "fresh");
});
