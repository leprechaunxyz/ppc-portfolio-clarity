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
  assert.equal(pairs[0].retrievedAt, "2026-12-05T00:00:00.000Z");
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


test("ranks valid priced pools before unpriced pools, then by liquidity", () => {
  const address = "0x" + "1".repeat(40);
  const pairs = normalizeMarketPairs([
    { chainId: "base", pairAddress: "0xlow", baseToken: { address, symbol: "AAA" }, quoteToken: {}, priceUsd: "10", liquidity: { usd: 100 } },
    { chainId: "base", pairAddress: "0xmissing", baseToken: { address, symbol: "AAA" }, quoteToken: {}, priceUsd: null, liquidity: { usd: 9000 } },
    { chainId: "base", pairAddress: "0xhigh", baseToken: { address, symbol: "AAA" }, quoteToken: {}, priceUsd: "11", liquidity: { usd: 500 } },
  ], [address]);
  assert.deepEqual(pairs.map((pair) => pair.pairAddress), ["0xhigh", "0xlow", "0xmissing"]);
  assert.equal(pairs[0].priceUsd, 11);
});

test("keeps requested token order while ranking pools independently per token", () => {
  const first = "0x" + "1".repeat(40);
  const second = "0x" + "2".repeat(40);
  const pairs = normalizeMarketPairs([
    { chainId: "base", pairAddress: "0xsecond", baseToken: { address: second }, quoteToken: {}, priceUsd: "2", liquidity: { usd: 100 } },
    { chainId: "base", pairAddress: "0xfirst-low", baseToken: { address: first }, quoteToken: {}, priceUsd: "1", liquidity: { usd: 10 } },
    { chainId: "base", pairAddress: "0xfirst-high", baseToken: { address: first }, quoteToken: {}, priceUsd: "1.1", liquidity: { usd: 1000 } },
  ], [first, second]);
  assert.deepEqual(pairs.map((pair) => pair.pairAddress), ["0xfirst-high", "0xfirst-low", "0xsecond"]);
});
