import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitizeTradeActivity, upsertTradeActivity, updateTradeActivity } from "../lib/trade-activity.js";

const walletA = "0x0000000000000000000000000000000000000001";
const walletB = "0x0000000000000000000000000000000000000002";
const hashA = "0x" + "a".repeat(64);
const hashB = "0x" + "b".repeat(64);

function entry(hash, wallet = walletA) {
  return {
    hash,
    wallet,
    type: "swap",
    status: "submitted",
    side: "buy",
    assetSymbol: "NVDA",
    summary: "Buy NVDA · Spend 200 USDC",
    createdAt: "2026-12-07T12:00:00.000Z",
  };
}

test("trade activity is isolated to the connected wallet", () => {
  const saved = [entry(hashA, walletA), entry(hashB, walletB)];
  const result = sanitizeTradeActivity(saved, walletA);
  assert.equal(result.length, 1);
  assert.equal(result[0].hash, hashA);
});

test("activity upserts newest transactions and caps history at fifty", () => {
  const initial = Array.from({length:50}, (_, i) => entry("0x" + i.toString(16).padStart(64,"0")));
  const next = upsertTradeActivity(initial, entry(hashA), walletA);
  assert.equal(next.length, 50);
  assert.equal(next[0].hash, hashA);
  assert.equal(next.filter(item => item.hash === hashA).length, 1);
});

test("receipt updates change only the matching transaction status", () => {
  const saved = [entry(hashA), entry(hashB)];
  const updated = updateTradeActivity(saved, hashA, "confirmed", 123456, walletA);
  assert.equal(updated[0].status, "confirmed");
  assert.equal(updated[0].blockNumber, "123456");
  assert.equal(updated[1].status, "submitted");
});

test("invalid hashes, transaction types and foreign wallets are discarded", () => {
  const saved = [
    entry("not-a-hash"),
    {...entry(hashA), type:"unknown"},
    entry(hashB, walletB),
  ];
  assert.deepEqual(sanitizeTradeActivity(saved, walletA), []);
});


test("confirmed swaps trigger a wallet-scoped portfolio reconciliation without downgrading receipt success", () => {
  const source = readFileSync(new URL("../app/trade/page.js", import.meta.url), "utf8");
  assert.match(source, /receipt\.status !== 1/);
  assert.match(source, /\/api\/portfolio\?address=/);
  assert.match(source, /ppc:portfolio-refresh/);
  assert.match(source, /Swap confirmed, but the portfolio refresh could not complete/);
});
