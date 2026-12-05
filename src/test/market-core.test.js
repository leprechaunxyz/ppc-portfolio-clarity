import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { normalizeMarketPairs } = require("../lib/market-core.cjs");

test("keeps only Base pools and matches both sides of a requested token", () => {
  const pairs = normalizeMarketPairs([
    { chainId: "base", baseToken: { address: "0x" + "1".repeat(40), symbol: "AAA" }, quoteToken: { address: "0x" + "2".repeat(40), symbol: "BBB" }, priceUsd: "10", priceNative: "2", priceChange: { h24: 4 }, liquidity: { usd: 1000 } },
    { chainId: "ethereum", baseToken: { address: "0x" + "1".repeat(40) }, quoteToken: {}, priceUsd: "99" },
  ], ["0x" + "1".repeat(40), "0x" + "2".repeat(40)], "2026-12-05T00:00:00.000Z");
  assert.equal(pairs.length, 2);
  assert.equal(pairs[0].priceUsd, 10);
  assert.equal(pairs[0].priceChange24h, 4);
  assert.equal(pairs[1].priceUsd, 5);
  assert.equal(pairs[1].priceChange24h, null);
  assert.equal(pairs[1].priceChangeBasis, "unavailable_for_quote_side");
});

test("returns null rather than inventing invalid prices", () => {
  const pairs = normalizeMarketPairs([
    { chainId: "base", baseToken: { address: "0x" + "1".repeat(40) }, quoteToken: {}, priceUsd: "NaN", priceNative: "0" },
  ], ["0x" + "1".repeat(40)]);
  assert.equal(pairs[0].priceUsd, null);
});

test("handles empty or malformed upstream pair lists", () => {
  assert.deepEqual(normalizeMarketPairs(null, ["0x" + "1".repeat(40)]), []);
});
