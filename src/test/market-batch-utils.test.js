import test from "node:test";
import assert from "node:assert/strict";
import { mergeMarketBatchResults } from "../lib/market-batch-utils.js";

const address = "0x1111111111111111111111111111111111111111";

test("merges successful market batches and keeps the deepest observed pool", () => {
  const result = mergeMarketBatchResults([
    { status: "fulfilled", value: { fetchedAt: "2026-12-07T10:00:00Z", pairs: [{ address, liquidityUsd: 100, priceUsd: 10 }] } },
    { status: "fulfilled", value: { fetchedAt: "2026-12-07T11:00:00Z", pairs: [{ address, liquidityUsd: 200, priceUsd: 11 }] } },
  ]);
  assert.equal(result.successfulCount, 2);
  assert.equal(result.failedCount, 0);
  assert.equal(result.market[address].liquidityUsd, 200);
  assert.equal(result.fetchedAt, "2026-12-07T11:00:00Z");
});

test("preserves successful batches when one upstream batch fails", () => {
  const result = mergeMarketBatchResults([
    { status: "fulfilled", value: { fetchedAt: "2026-12-07T10:00:00Z", pairs: [{ address, liquidityUsd: 100 }] } },
    { status: "rejected", reason: new Error("DexScreener unavailable") },
  ]);
  assert.equal(result.successfulCount, 1);
  assert.equal(result.failedCount, 1);
  assert.equal(result.market[address].liquidityUsd, 100);
});

test("reports when every market batch fails without fabricating observations", () => {
  const result = mergeMarketBatchResults([
    { status: "rejected", reason: new Error("timeout") },
    { status: "rejected", reason: new Error("upstream unavailable") },
  ]);
  assert.equal(result.successfulCount, 0);
  assert.equal(result.failedCount, 2);
  assert.deepEqual(result.market, {});
});

test("retains prior per-asset observations only for failed batches", () => {
  const prior = { [address]: { address, priceUsd: 10, retrievedAt: "2026-12-07T09:00:00Z" } };
  const failedBatches = [[{ address }]];
  const result = mergeMarketBatchResults([{ status: "rejected", reason: new Error("timeout") }], prior, failedBatches);
  assert.equal(result.market[address].priceUsd, 10);
  assert.equal(result.failedCount, 1);
});
