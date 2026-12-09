import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { buildHolding, partitionRegistryTokens, parseRegistryPage, assertBatchResultCount } = require("../lib/portfolio-core.cjs");

test("builds a wallet holding using token decimals and multiplier", () => {
  const holding = buildHolding({
    address: "0x0000000000000000000000000000000000000001",
    symbol: "TESTc", name: "Test Company", decimals: 8, multiplier: 2,
    navPrice: 10, navUpdatedAt: "2026-12-05T09:00:00.000Z",
  }, "0x" + (125000000n).toString(16), Date.parse("2026-12-05T10:00:00.000Z"));
  assert.equal(holding.balance, 1.25);
  assert.equal(holding.shares, 2.5);
  assert.equal(holding.referenceValue, 25);
  assert.equal(holding.navStale, false);
});

test("withholds valuation for stale or missing NAV and ignores zero balances", () => {
  assert.equal(buildHolding({ decimals: 8 }, "0x0"), null);
  const holding = buildHolding({ decimals: 8, navPrice: 12, navUpdatedAt: "2026-12-01T00:00:00.000Z" }, "0x" + (100000000n).toString(16), Date.parse("2026-12-05T00:00:00.000Z"));
  assert.equal(holding.referenceValue, null);
  assert.equal(holding.navStale, true);
});

test("rejects invalid balance results and decimal metadata", () => {
  assert.throws(() => buildHolding({}, "not-hex"), /balance/i);
  assert.throws(() => buildHolding({ decimals: 99 }, "0x1"), /decimals/i);
});

test("marks malformed registry entries as unscannable instead of silently dropping them", () => {
  const result = partitionRegistryTokens([
    { contract_address: "0x0000000000000000000000000000000000000001", decimals: 8, symbol: "GOOD" },
    { contract_address: "not-an-address", decimals: 8, symbol: "BAD_ADDRESS" },
    { contract_address: "0x0000000000000000000000000000000000000002", decimals: 99, symbol: "BAD_DECIMALS" },
  ]);
  assert.equal(result.valid.length, 1);
  assert.equal(result.invalid.length, 2);
  assert.equal(result.invalid[0].symbol, "BAD_ADDRESS");
  assert.equal(result.invalid[1].symbol, "BAD_DECIMALS");
});


test("rejects malformed Coinbase registry page shapes instead of treating them as an empty registry", () => {
  assert.deepEqual(parseRegistryPage({ tokens: [{ symbol: "AAA" }], next_page_token: " next " }), {
    tokens: [{ symbol: "AAA" }],
    nextPageToken: "next",
  });
  assert.deepEqual(parseRegistryPage({ tokens: [] }), { tokens: [], nextPageToken: null });
  for (const payload of [null, [], "not-json-object", {}, { tokens: null }, { tokens: "not-an-array" }]) {
    assert.throws(() => parseRegistryPage(payload), /tokens must be an array/);
  }
  assert.throws(() => parseRegistryPage({ tokens: [], next_page_token: 42 }), /pagination token/);
});

test("rejects truncated or oversized Multicall balance batches", () => {
  const complete = [{ success: true, returnData: "0x" + "0".repeat(64) }, { success: false, returnData: "0x" }];
  assert.equal(assertBatchResultCount(complete, 2), complete);
  assert.throws(() => assertBatchResultCount(complete.slice(0, 1), 2), /incomplete balance result batch/);
  assert.throws(() => assertBatchResultCount([...complete, complete[0]], 2), /incomplete balance result batch/);
  assert.throws(() => assertBatchResultCount(null, 2), /incomplete balance result batch/);
  assert.throws(() => assertBatchResultCount(complete, -1), /incomplete balance result batch/);
});
