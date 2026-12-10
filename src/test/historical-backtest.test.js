import test from "node:test";
import assert from "node:assert/strict";
import { runHistoricalBacktest } from "../lib/historical-backtest.js";

const a = "0x1111111111111111111111111111111111111111";
const b = "0x2222222222222222222222222222222222222222";
const observations = [
  { date: "2025-01-01", prices: { [a]: 100, [b]: 100 } },
  { date: "2025-02-01", prices: { [a]: 110, [b]: 90 } },
  { date: "2025-03-01", prices: { [a]: 121, [b]: 81 } },
];

test("backtest is deterministic and discloses source, period and assumptions", () => {
  const input = { constituents: [{ address: a, weight: 50 }, { address: b, weight: 50 }], observations, source: "Fixture: explicitly supplied daily closes", rebalance: "never" };
  const first = runHistoricalBacktest(input);
  const second = runHistoricalBacktest(input);
  assert.deepEqual(first, second);
  assert.equal(first.coverage.usedObservations, 3);
  assert.equal(first.provenance, input.source);
  assert.equal(first.assumptions.rebalance, "never");
  assert.equal(first.curve.length, 3);
});

test("incomplete dates are excluded and reported rather than interpolated", () => {
  const result = runHistoricalBacktest({
    constituents: [{ address: a, weight: 100 }],
    observations: [observations[0], { date: "2025-01-15", prices: {} }, observations[1]],
    source: "Fixture",
    rebalance: "never",
  });
  assert.equal(result.coverage.requestedObservations, 3);
  assert.equal(result.coverage.usedObservations, 2);
  assert.deepEqual(result.coverage.skippedDates, ["2025-01-15"]);
});

test("rejects ungrounded weights, addresses, dates and provenance", () => {
  assert.throws(() => runHistoricalBacktest({ constituents: [{ address: "AAPL", weight: 100 }], observations, source: "Fixture" }), /exact Base contract/);
  assert.throws(() => runHistoricalBacktest({ constituents: [{ address: a, weight: 80 }], observations, source: "Fixture" }), /total 100/);
  assert.throws(() => runHistoricalBacktest({ constituents: [{ address: a, weight: 100 }], observations, source: "" }), /provenance/);
  assert.throws(() => runHistoricalBacktest({ constituents: [{ address: a, weight: 100 }], observations: [{ date: "not-a-date", prices: {} }, observations[1]], source: "Fixture" }), /valid date/);
});

test("reports explicit fee and slippage costs when monthly rebalancing occurs", () => {
  const result = runHistoricalBacktest({
    constituents: [{ address: a, weight: 50 }, { address: b, weight: 50 }],
    observations: [
      { date: "2025-01-01", prices: { [a]: 100, [b]: 100 } },
      { date: "2025-02-01", prices: { [a]: 120, [b]: 80 } },
      { date: "2025-03-01", prices: { [a]: 121, [b]: 81 } },
    ],
    source: "Fixture",
    rebalance: "monthly",
    feeBps: 10,
    slippageBps: 5,
  });
  assert.ok(result.estimatedCosts >= 0);
  assert.ok(result.grossTurnover >= 0);
  assert.equal(result.assumptions.feeBps, 10);
  assert.equal(result.assumptions.slippageBps, 5);
});

test("cash reserve remains uninvested and earns zero return", () => {
  const result = runHistoricalBacktest({
    constituents: [{ address: a, weight: 50 }],
    cashReserve: 50,
    observations: [
      { date: "2025-01-01", prices: { [a]: 100 } },
      { date: "2025-02-01", prices: { [a]: 200 } },
    ],
    source: "Fixture",
    rebalance: "never",
  });
  assert.equal(result.finalValue, 15000);
});

test("drift-triggered rebalancing uses the configured allocation threshold", () => {
  const result = runHistoricalBacktest({
    constituents: [{ address: a, weight: 50 }, { address: b, weight: 50 }],
    observations: [
      { date: "2025-01-01", prices: { [a]: 100, [b]: 100 } },
      { date: "2025-02-01", prices: { [a]: 150, [b]: 100 } },
    ],
    source: "Fixture",
    rebalance: "drift",
    driftThreshold: 5,
    feeBps: 100,
  });
  assert.equal(result.assumptions.rebalance, "drift");
  assert.equal(result.assumptions.driftThreshold, 5);
  assert.ok(result.grossTurnover > 0);
  assert.ok(result.estimatedCosts > 0);
});
