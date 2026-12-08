import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../workers/ppc-clarity-data.js", import.meta.url), "utf8");

test("scheduled Stock Intelligence Agent monitors token registry and DEX changes", () => {
  assert.match(worker, /normalizeTokenRegistrySnapshot/);
  assert.match(worker, /compareTokenRegistrySnapshots/);
  assert.match(worker, /CREATE TABLE IF NOT EXISTS token_monitoring_state/);
  assert.match(worker, /paginationComplete!==true/);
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
  assert.match(worker, /alchemy_getAssetTransfers/);
  assert.match(worker, /const safeHead=Math\.max\(0,head-1500\)/);
  assert.match(worker, /const pageBudget=Math\.max\(1,Math\.min\(5/);
  assert.match(worker, /pending_from_block/);
  assert.match(worker, /page_key_updated_at/);
  assert.match(worker, /await ensureBaseTransferTables\(env\)/);
});

test("Base transfer alerts use verified token decimals and fail closed when decimals are unknown", () => {
  assert.match(worker, /SELECT address,decimals,last_checked_at FROM token_monitoring_state WHERE symbol=\? AND status='success'/);
  assert.match(worker, /formatTokenAmount\(decoded\.amountRaw,token\.decimals!==null/);
});

test("Base transfer API records are normalized against the exact token and requested block window", () => {
  assert.match(worker, /normalizeAlchemyAssetTransfer\(transfer,\{tokenAddress:token\.address,fromBlock:scanFrom,toBlock:scanTo\}\)/);
});

test("exposes Base transfer cursor and error diagnostics in wallet-scoped monitoring status", () => {
  assert.match(worker, /x\.last_scanned_block AS transfer_last_scanned_block/);
  assert.match(worker, /x\.error AS transfer_error/);
});

test("pauses registry and Base transfer monitoring when token pagination is incomplete", () => {
  assert.match(worker, /payload\.paginationComplete!==true/);
  assert.match(worker, /Token registry pagination is incomplete; transfer monitoring is paused/);
});

test("preserves the last successful Base transfer cursor when RPC is not configured", () => {
  assert.ok(worker.includes("SELECT last_scanned_block,last_checked_at,status,pending_from_block,pending_to_block,page_key,page_key_updated_at FROM token_transfer_monitor_state WHERE address=?"));
  assert.ok(worker.includes('await setTransferMonitorState(env,token.address,token.symbol,Number(token.state?.last_scanned_block)||0,checkedAt,"not_configured"'));
  assert.ok(worker.includes('state.status==="not_configured"||state.status==="error")&&Number(state.last_scanned_block)===0'));
});

test("monitoring subscriptions persist and enforce the exact verified token contract", () => {
  assert.match(worker, /ALTER TABLE alert_subscriptions ADD COLUMN token_address TEXT/);
  assert.match(worker, /s\.token_address/);
  assert.match(worker, /token_address=COALESCE\(excluded\.token_address,alert_subscriptions\.token_address\)/);
  assert.match(worker, /item\.tokenAddress===address/);
  assert.match(worker, /subscription\.tokenAddress&&subscription\.tokenAddress!==address/);
  assert.match(worker, /validateAssetSubscription/);
});

test("consumes Cloud Sync sign-in challenges atomically to prevent concurrent nonce replay", () => {
  assert.match(worker, /DELETE FROM auth_challenges WHERE nonce=\? AND address=\? AND expires_at>\? RETURNING nonce/);
  assert.doesNotMatch(worker, /SELECT nonce FROM auth_challenges WHERE nonce=\? AND address=\? AND expires_at>\?/);
});


test("Base transfer schema migration checks D1 columns before issuing ALTER statements", () => {
  assert.match(worker, /PRAGMA table_info\(token_transfer_monitor_state\)/);
  assert.match(worker, /if\(!existing\.has\(name\)\)await env\.DB\.prepare\("ALTER TABLE token_transfer_monitor_state ADD COLUMN /);
});

test("Base transfer request budget counts failed Alchemy page attempts", () => {
  assert.ok(worker.indexOf("pageCalls++;\n     const result=await baseRpcRequest") > -1);
});

test("monitoring status reports the five-minute transfer scan cadence separately", () => {
  assert.ok(worker.includes("intervalHours:1,transferIntervalMinutes:5"));
});


test("queued immediate email delivery runs on every five-minute schedule, even without active subscriptions", () => {
  assert.match(worker, /if\(!subs\.length\)\{\s*await deliverQueuedPushes\(env\);\s*await deliverQueuedEmails\(env\);\s*return;/);
  assert.match(worker, /await monitorBaseTransfers\(env,symbols,bySymbol,checkedAt,hourly\?4:5\);[\s\S]*?await deliverQueuedEmails\(env\);/);
  assert.doesNotMatch(worker, /if\(hourly\)await deliverQueuedEmails\(env\)/);
});
