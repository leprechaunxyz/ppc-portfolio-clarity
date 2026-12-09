import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { buildHolding, partitionRegistryTokens } = require("../lib/portfolio-core.cjs");
const now = Date.parse("2026-12-09T12:00:00.000Z");

test("preserves exact raw token balance and decimal quantity alongside display number", () => {
  const holding = buildHolding({
    address: "0x0000000000000000000000000000000000000001",
    symbol: "TST",
    decimals: 18,
    multiplier: "0.01",
    navPrice: "123.45",
    navUpdatedAt: new Date(now).toISOString(),
  }, "0x" + (123456789012345678901234567890n).toString(16), now);

  assert.equal(holding.balanceRaw, "123456789012345678901234567890");
  assert.equal(holding.balanceExact, "123456789012.34567890123456789");
  assert.equal(holding.sharesExact, "1234567890.1234567890123456789");
  assert.equal(holding.multiplier, 0.01);
  assert.equal(holding.navStale, false);
  assert.equal(typeof holding.balance, "number");
});

test("rejects malformed or non-positive issuer share multipliers instead of silently assuming one", () => {
  for (const multiplier of ["0", "-1", "not-a-number", "Infinity", "1e3", "0.0000000000000000001"]) {
    assert.throws(() => buildHolding({ decimals: 6, multiplier }, "0xf4240", now), /Invalid token share multiplier/);
  }
});

test("defaults an omitted multiplier to one and keeps zero balances out of holdings", () => {
  const holding = buildHolding({ decimals: 6 }, "0xf4240", now);
  assert.equal(holding.multiplier, 1);
  assert.equal(holding.balanceExact, "1");
  assert.equal(holding.sharesExact, "1");
  assert.equal(buildHolding({ decimals: 6 }, "0x0", now), null);
});

test("rejects invalid token decimals and malformed balance results", () => {
  assert.throws(() => buildHolding({ decimals: 37 }, "0x1", now), /Unsupported token decimals/);
  assert.throws(() => buildHolding({ decimals: 6 }, "100"), /Invalid token balance result/);
});

test("partitions invalid registry addresses and decimals instead of scanning them", () => {
  const result = partitionRegistryTokens([
    { contract_address: "0x0000000000000000000000000000000000000001", decimals: 18, symbol: "OK" },
    { contract_address: "not-an-address", decimals: 18, symbol: "BAD" },
    { contract_address: "0x0000000000000000000000000000000000000002", decimals: 37, symbol: "BAD2" },
  ]);
  assert.equal(result.valid.length, 1);
  assert.deepEqual(result.invalid.map((item) => item.symbol), ["BAD", "BAD2"]);
});
