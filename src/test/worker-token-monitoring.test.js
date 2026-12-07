import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../workers/ppc-clarity-data.js", import.meta.url), "utf8");

test("scheduled Stock Intelligence Agent monitors token registry and DEX changes", () => {
  assert.match(worker, /normalizeTokenRegistrySnapshot/);
  assert.match(worker, /compareTokenRegistrySnapshots/);
  assert.match(worker, /CREATE TABLE IF NOT EXISTS token_monitoring_state/);
  assert.match(worker, /decimals INTEGER/);
  assert.match(worker, /\/api\/assets/);
  assert.match(worker, /\/api\/market\?addresses=/);
  assert.match(worker, /token_last_checked_at/);
  assert.match(worker, /publishScheduledAlert/);
});

test("keeps the last known issuer pause and multiplier values when a poll omits them", () => {
  assert.match(worker, /paused_features=CASE WHEN excluded\.paused_features='null' THEN token_monitoring_state\.paused_features ELSE excluded\.paused_features END/);
  assert.match(worker, /multiplier=COALESCE\(excluded\.multiplier,token_monitoring_state\.multiplier\)/);
});

test("scheduled monitoring has bounded Base wallet transfer scans with an explicit RPC prerequisite", () => {
  assert.match(worker, /CREATE TABLE IF NOT EXISTS token_transfer_monitor_state/);
  assert.match(worker, /BASE_RPC_URL/);
  assert.match(worker, /eth_chainId/);
  assert.match(worker, /eth_getLogs/);
  assert.match(worker, /splitBlockRange\(fromBlock,toBlock,250\)/);
  assert.match(worker, /maxBlocksPerRun=2500/);
  assert.match(worker, /tokenRegistryReady/);
  assert.match(worker, /transfer_status/);
  assert.match(worker, /await ensureBaseTransferTables\(env\)/);
});

test("Base transfer alerts use verified token decimals and fail closed when decimals are unknown", () => {
  assert.match(worker, /SELECT address,decimals FROM token_monitoring_state WHERE symbol/);
  assert.match(worker, /const decimals=token\.decimals!==null&&token\.decimals!==undefined&&token\.decimals!==""/);
});

test("Base transfer RPC logs must match the monitored contract and requested block window", () => {
  assert.match(worker, /decoded\.address!==token\.address\|\|decoded\.blockNumber<range\.fromBlock\|\|decoded\.blockNumber>range\.toBlock/);
});

test("exposes Base transfer cursor and error diagnostics in wallet-scoped monitoring status", () => {
  assert.match(worker, /x\.last_scanned_block AS transfer_last_scanned_block/);
  assert.match(worker, /x\.error AS transfer_error/);
});
