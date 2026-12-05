import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { buildHolding } = require("../lib/portfolio-core.cjs");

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
