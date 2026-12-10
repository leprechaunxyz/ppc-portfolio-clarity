import test from "node:test";
import assert from "node:assert/strict";
import { fetchKeldrinAssetCheck, fetchKeldrinAssetRegistry, normalizeKeldrinCheck } from "../lib/keldrin-verification.js";

const address = "0x1234567890123456789012345678901234567890";
const passing = { data: { token: address, symbol: "NVDAc", status: "all_checks_passed", checked_at: "2026-12-10T12:00:00.000Z", checks: [
  { id: "identity", result: "pass", code: "identity_verified", detail: "Identity matches." },
  { id: "issuance", result: "pass", code: "issued", detail: "Supply exists." },
  { id: "nav", result: "pass", code: "nav_fresh", detail: "NAV is fresh." },
] } };

test("accepts a pass only when Keldrin explicitly passes the exact contract identity", () => {
  const result = normalizeKeldrinCheck(passing, address);
  assert.equal(result.status, "all_checks_passed");
  assert.equal(result.identityResult, "pass");
  assert.equal(result.counts.pass, 3);
});

test("never upgrades an overall pass when identity is missing or unknown", () => {
  const payload = structuredClone(passing);
  payload.data.checks = payload.data.checks.filter(item => item.id !== "identity");
  assert.equal(normalizeKeldrinCheck(payload, address).status, "insufficient_information");
});

test("preserves review, fail and unknown outcomes without treating them as passes", () => {
  for (const [status, result] of [["review_required", "review"], ["verification_failed", "fail"], ["insufficient_information", "unknown"]]) {
    const payload = structuredClone(passing);
    payload.data.status = status;
    payload.data.checks[1].result = result;
    const normalized = normalizeKeldrinCheck(payload, address);
    assert.equal(normalized.status, status);
    assert.equal(normalized.counts[result], 1);
  }
});

test("rejects a response for a different contract", () => {
  const result = normalizeKeldrinCheck(passing, "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  assert.equal(result.status, "verification_failed");
  assert.equal(result.identityResult, "fail");
});


function makeMcpFetch(toolResult, { toolStatus = 200 } = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (options.method === "DELETE") return new Response(null, { status: 405 });
    if (calls.length === 1) {
      return new Response(JSON.stringify({
        jsonrpc: "2.0", id: 1,
        result: { protocolVersion: "2025-11-25", capabilities: { tools: {} }, serverInfo: { name: "keldrin", version: "0.7.3" } },
      }), { status: 200, headers: { "content-type": "application/json", "Mcp-Session-Id": "test-session" } });
    }
    if (calls.length === 2) return new Response(null, { status: 202 });
    if (calls.length === 3) return new Response(JSON.stringify({ jsonrpc: "2.0", id: 2, result: { tools: [{ name: "check_asset" }, { name: "list_assets" }] } }), { status: 200, headers: { "content-type": "application/json" } });
    if (toolStatus !== 200) return new Response("provider unavailable", { status: toolStatus });
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 3, result: toolResult }), {
      status: 200, headers: { "content-type": "application/json" },
    });
  };
  return { fetchImpl, calls };
}

test("calls Keldrin check_asset through the hosted MCP Streamable HTTP session", async () => {
  const resultPayload = {
    token: address, symbol: "NVDAc", status: "all_checks_passed",
    checked_at: "2026-12-10T12:00:00.000Z",
    checks: [
      { id: "identity", result: "pass", code: "identity_verified", detail: "Identity matches." },
      { id: "issuance", result: "pass", code: "issued", detail: "Supply exists." },
    ],
  };
  const mock = makeMcpFetch({ content: [{ type: "text", text: JSON.stringify(resultPayload) }] });
  const result = await fetchKeldrinAssetCheck(address, mock.fetchImpl);
  assert.equal(result.status, "all_checks_passed");
  assert.equal(result.identityResult, "pass");
  assert.equal(mock.calls.length, 5);
  assert.equal(mock.calls[0].url, "https://usekeldrin.co/mcp");
  assert.equal(JSON.parse(mock.calls[0].options.body).method, "initialize");
  assert.equal(mock.calls[1].options.headers["Mcp-Session-Id"], "test-session");
  assert.equal(JSON.parse(mock.calls[1].options.body).method, "notifications/initialized");
  assert.equal(mock.calls[2].options.headers["Mcp-Session-Id"], "test-session");
  assert.equal(mock.calls[2].options.headers["MCP-Protocol-Version"], "2025-11-25");
  const discovery = JSON.parse(mock.calls[2].options.body);
  assert.equal(discovery.method, "tools/list");
  const call = JSON.parse(mock.calls[3].options.body);
  assert.equal(call.method, "tools/call");
  assert.equal(call.params.name, "check_asset");
  assert.deepEqual(call.params.arguments, { token: address });
  assert.equal(mock.calls[4].options.method, "DELETE");
  assert.equal(mock.calls[4].options.headers["Mcp-Session-Id"], "test-session");
});

test("maps MCP transport failures to insufficient information, never a pass", async () => {
  const mock = makeMcpFetch(null, { toolStatus: 503 });
  const result = await fetchKeldrinAssetCheck(address, mock.fetchImpl);
  assert.equal(result.status, "insufficient_information");
  assert.equal(result.identityResult, "unknown");
  assert.match(result.error, /MCP is unavailable/);
});

test("loads Keldrin assets through list_assets without inventing identity or supply verification", async () => {
  const mock = makeMcpFetch({
    content: [{ type: "text", text: JSON.stringify({ assets: [
      { chain_id: 8453, contract_address: address, symbol: "NVDAc", multiplier: "1000000000000000000", has_nav_feed: true },
      { chain_id: 1, contract_address: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", symbol: "OTHER" },
    ] }) }],
  });
  const result = await fetchKeldrinAssetRegistry(mock.fetchImpl);
  assert.equal(result.assets[address].symbol, "NVDAc");
  assert.equal(result.assets[address].identityState, "unknown");
  assert.equal(result.assets[address].supplyState, "unknown");
  assert.equal(result.assets[address].hasNavFeed, true);
  assert.equal(result.assets["0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"], undefined);
  const discovery = JSON.parse(mock.calls[2].options.body);
  assert.equal(discovery.method, "tools/list");
  const call = JSON.parse(mock.calls[3].options.body);
  assert.equal(call.params.name, "list_assets");
  assert.deepEqual(call.params.arguments, { with_nav_only: false });
});
