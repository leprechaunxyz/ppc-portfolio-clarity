import test from "node:test";
import assert from "node:assert/strict";
import { collectAgentReadOnlyEvidence, collectAgentMonitoringEvidence, collectAgentTransferMonitoringEvidence, collectAgentB20PolicyEvidence } from "../lib/agent-readonly-tools.js";

const ADDRESS = "0x1111111111111111111111111111111111111111";
const OTHER = "0x2222222222222222222222222222222222222222";
const PAIR = "0x3333333333333333333333333333333333333333";
const ASSET = { name: "Example Corp", symbol: "EXMc", chainId: 8453, contractAddress: ADDRESS };
const NOW = Date.parse("2026-12-08T17:00:00.000Z");

function registryResponse(tokens = [{ contract_address: ADDRESS, symbol: "EXMc", name: "Example Corp", decimals: 18, multiplier: 1, nav_price: 100, nav_price_updated_at: "2026-12-08T16:59:00.000Z" }]) {
  return new Response(JSON.stringify({ tokens }), { status: 200, headers: { "content-type": "application/json" } });
}
function dexResponse(pairs) {
  return new Response(JSON.stringify({ pairs }), { status: 200, headers: { "content-type": "application/json" } });
}
function pair({ address = ADDRESS, chainId = "base", liquidity = 1000, pairAddress = PAIR } = {}) {
  return {
    chainId, dexId: "example-dex", pairAddress,
    baseToken: { address, symbol: "EXMc" },
    quoteToken: { address: OTHER, symbol: "USDC" },
    priceUsd: "100.25",
    liquidity: { usd: liquidity },
    volume: { h24: 5000 },
    priceChange: { h24: 1.5 },
  };
}

test("resolves the exact Base registry contract before querying its DEX observations", async () => {
  const calls = [];
  const result = await collectAgentReadOnlyEvidence({
    asset: ASSET, now: NOW,
    fetchImpl: async (url) => {
      calls.push(String(url));
      if (String(url).includes("tokenized-stocks")) return registryResponse();
      if (String(url).includes("dexscreener")) return dexResponse([pair()]);
      throw new Error("unexpected tool");
    },
  });
  assert.equal(calls.length, 2);
  assert.match(calls[0], /api\.coinbase\.com\/v1\/tokenized-stocks/);
  assert.match(calls[1], new RegExp("dexscreener.*" + ADDRESS));
  assert.deepEqual(result.tools, { registry: "success", market: "success" });
  assert.equal(result.evidence.length, 2);
  assert.equal(result.evidence[0].id, "TREG1");
  assert.equal(result.evidence[1].id, "TDEX1");
  assert.equal(result.evidence[0].retrievedAt, "2026-12-08T17:00:00.000Z");
  assert.match(result.evidence[0].excerpt, /not a DEX price or executable quote/);
  assert.match(result.evidence[1].excerpt, /not an executable quote or issuer NAV/);
  assert.equal(result.evidence[1].url, "https://dexscreener.com/base/" + PAIR);
});

test("does not query market data when the exact contract is absent from the issuer registry", async () => {
  let marketCalls = 0;
  const result = await collectAgentReadOnlyEvidence({
    asset: ASSET,
    fetchImpl: async url => {
      if (String(url).includes("tokenized-stocks")) return registryResponse([{ contract_address: OTHER, symbol: "OTHER" }]);
      marketCalls++;
      return dexResponse([pair()]);
    },
  });
  assert.equal(marketCalls, 0);
  assert.deepEqual(result.tools, { registry: "asset_not_found", market: "skipped_asset_not_found" });
  assert.deepEqual(result.evidence, []);
});

test("rejects non-Base or malformed asset identity before making any tool call", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; throw new Error("must not call"); };
  const nonBase = await collectAgentReadOnlyEvidence({ asset: { ...ASSET, chainId: 1 }, fetchImpl });
  const missingChain = await collectAgentReadOnlyEvidence({ asset: { name: ASSET.name, contractAddress: ADDRESS }, fetchImpl });
  const malformed = await collectAgentReadOnlyEvidence({ asset: { ...ASSET, contractAddress: "AAPL" }, fetchImpl });
  assert.equal(calls, 0);
  assert.equal(nonBase.tools.registry, "skipped_invalid_asset");
  assert.equal(missingChain.tools.registry, "skipped_invalid_asset");
  assert.equal(malformed.tools.registry, "skipped_invalid_asset");
});

test("stops the sequence if registry retrieval fails or is incomplete", async () => {
  let calls = 0;
  const failed = await collectAgentReadOnlyEvidence({
    asset: ASSET,
    fetchImpl: async () => { calls++; throw new Error("private provider detail"); },
  });
  assert.equal(calls, 1);
  assert.deepEqual(failed.tools, { registry: "unavailable", market: "skipped_registry_unavailable" });
  const incomplete = await collectAgentReadOnlyEvidence({
    asset: ASSET,
    fetchImpl: async () => new Response(JSON.stringify({ tokens: [], next_page_token: "unfinished" }), { status: 200 }),
  });
  assert.equal(incomplete.tools.registry, "unavailable");
  assert.equal(incomplete.evidence.length, 0);
});

test("retains verified registry evidence when market observations fail", async () => {
  const result = await collectAgentReadOnlyEvidence({
    asset: ASSET,
    fetchImpl: async url => {
      if (String(url).includes("tokenized-stocks")) return registryResponse();
      return new Response("unavailable", { status: 503 });
    },
  });
  assert.deepEqual(result.tools, { registry: "success", market: "unavailable" });
  assert.equal(result.evidence.length, 1);
  assert.equal(result.evidence[0].id, "TREG1");
});

test("filters DEX results to Base pools for the exact contract and chooses the deepest pool", async () => {
  const result = await collectAgentReadOnlyEvidence({
    asset: ASSET,
    fetchImpl: async url => String(url).includes("tokenized-stocks")
      ? registryResponse()
      : dexResponse([
          pair({ chainId: "ethereum", liquidity: 999999 }),
          pair({ address: OTHER, liquidity: 888888 }),
          pair({ liquidity: 100 }),
          pair({ liquidity: 5000, pairAddress: "0x4444444444444444444444444444444444444444" }),
        ]),
  });
  assert.equal(result.tools.market, "success");
  assert.equal(result.evidence.length, 2);
  assert.match(result.evidence[1].url, /4444444444444444444444444444444444444444$/);
  assert.match(result.evidence[1].excerpt, /Reported pool liquidity: \$5,000/);
});

test("rejects non-positive DEX price, liquidity and volume while preserving signed price change", async () => {
  const result = await collectAgentReadOnlyEvidence({
    asset: ASSET,
    fetchImpl: async url => String(url).includes("tokenized-stocks")
      ? registryResponse()
      : dexResponse([{
          ...pair({ liquidity: -5000 }),
          priceUsd: "-100.25",
          volume: { h24: -9000 },
          priceChange: { h24: -2.5 },
        }]),
  });
  const excerpt = result.evidence[1].excerpt;
  assert.doesNotMatch(excerpt, /Observed USD price/);
  assert.doesNotMatch(excerpt, /Reported pool liquidity/);
  assert.doesNotMatch(excerpt, /Reported 24-hour pool volume/);
  assert.match(excerpt, /Reported 24-hour price change: -2.5%/);
});

test("does not rank a pool with negative liquidity above a valid lower-liquidity pool", async () => {
  const result = await collectAgentReadOnlyEvidence({
    asset: ASSET,
    fetchImpl: async url => String(url).includes("tokenized-stocks")
      ? registryResponse()
      : dexResponse([
          pair({ liquidity: -999999, pairAddress: "0x5555555555555555555555555555555555555555" }),
          pair({ liquidity: 250, pairAddress: "0x6666666666666666666666666666666666666666" }),
        ]),
  });
  assert.match(result.evidence[1].url, /6666666666666666666666666666666666666666$/);
});

test("rejects booleans, arrays and objects as DEX numeric metrics", async () => {
  const result = await collectAgentReadOnlyEvidence({
    asset: ASSET,
    fetchImpl: async url => String(url).includes("tokenized-stocks")
      ? registryResponse()
      : dexResponse([{
          ...pair(),
          priceUsd: true,
          liquidity: { usd: [999999] },
          volume: { h24: {} },
          priceChange: { h24: [-2.5] },
        }]),
  });
  const excerpt = result.evidence[1].excerpt;
  assert.doesNotMatch(excerpt, /Observed base-token USD price/);
  assert.doesNotMatch(excerpt, /Reported pool liquidity/);
  assert.doesNotMatch(excerpt, /Reported 24-hour pool volume/);
  assert.doesNotMatch(excerpt, /Reported 24-hour price change/);
});

test("does not rank an array-coerced liquidity value above a valid numeric pool", async () => {
  const result = await collectAgentReadOnlyEvidence({
    asset: ASSET,
    fetchImpl: async url => String(url).includes("tokenized-stocks")
      ? registryResponse()
      : dexResponse([
          pair({ liquidity: [999999], pairAddress: "0x5555555555555555555555555555555555555555" }),
          pair({ liquidity: "250", pairAddress: "0x6666666666666666666666666666666666666666" }),
        ]),
  });
  assert.match(result.evidence[1].url, /6666666666666666666666666666666666666666$/);
  assert.ok(result.evidence[1].excerpt.includes("Reported pool liquidity: $250"));
});

test("does not mislabel the DEX base-token USD price when the researched asset is the quote token", async () => {
  const result = await collectAgentReadOnlyEvidence({
    asset: ASSET,
    fetchImpl: async url => String(url).includes("tokenized-stocks")
      ? registryResponse()
      : dexResponse([{
          ...pair({ address: OTHER }),
          baseToken: { address: OTHER, symbol: "OTHER" },
          quoteToken: { address: ADDRESS, symbol: "EXMc" },
          priceUsd: "42.50",
        }]),
  });
  const excerpt = result.evidence[1].excerpt;
  assert.doesNotMatch(excerpt, /Observed base-token USD price/);
  assert.match(result.evidence[1].title, /EXMc\/OTHER/);
  assert.match(excerpt, /Reported pool liquidity/);
  assert.match(excerpt, /Reported 24-hour pool volume/);
});

test("reports no pool without inventing a price or quote", async () => {
  const result = await collectAgentReadOnlyEvidence({
    asset: ASSET,
    fetchImpl: async url => String(url).includes("tokenized-stocks") ? registryResponse() : dexResponse([pair({ chainId: "ethereum" })]),
  });
  assert.deepEqual(result.tools, { registry: "success", market: "no_base_pool" });
  assert.equal(result.evidence.length, 1);
});


test("reads exact-address scheduled monitor state as bounded evidence", async () => {
  const queries = [];
  const row = {
    address: ADDRESS,
    symbol: "EXMC",
    total_supply: "1250000",
    paused_features: '["transfers"]',
    nav_price: "100.25",
    nav_updated_at: "2026-12-08T16:59:00.000Z",
    multiplier: "1",
    market_price_usd: "101.5",
    liquidity_usd: "250000",
    market_observed_at: "2026-12-08T16:58:00.000Z",
    last_checked_at: new Date(NOW - 5 * 60 * 1000).toISOString(),
    status: "success",
    error: null,
  };
  const db = {
    prepare(sql) {
      queries.push(sql);
      return {
        bind(address) {
          assert.equal(address, ADDRESS);
          return { first: async () => row };
        },
      };
    },
  };
  const result = await collectAgentMonitoringEvidence({ db, asset: ASSET, now: NOW });
  assert.equal(result.status, "fresh");
  assert.deepEqual(result.evidence.map(item => item.id), ["TMON1", "TMON2"]);
  assert.match(result.evidence[0].excerpt, /Issuer NAV\/reference value: 100\.25/);
  assert.match(result.evidence[0].excerpt, /Paused features: transfers/);
  assert.match(result.evidence[1].excerpt, /Observed market USD price: \$101\.5/);
  assert.match(result.evidence[1].url, new RegExp(ADDRESS));
  assert.equal(queries.length, 1);
  assert.match(queries[0], /^SELECT /);
  assert.match(queries[0], /WHERE address=\? LIMIT 1$/);
});

test("does not expose cached issuer or market values from stale or failed monitor rows", async () => {
  for (const status of ["success", "error"]) {
    const db = {
      prepare(sql) {
        assert.match(sql, /^SELECT /);
        return { bind: () => ({ first: async () => ({
          address: ADDRESS, symbol: "EXMC", total_supply: "1250000",
          paused_features: '["transfers"]', nav_price: "100.25",
          market_price_usd: "101.5", liquidity_usd: "250000",
          last_checked_at: new Date(NOW - 3 * 60 * 60 * 1000).toISOString(),
          status, error: status === "error" ? "provider unavailable" : null,
        }) }) };
      },
    };
    const result = await collectAgentMonitoringEvidence({ db, asset: ASSET, now: NOW });
    assert.equal(result.status, status === "error" ? "error" : "stale");
    assert.equal(result.evidence.length, 1);
    assert.match(result.evidence[0].excerpt, /Cached issuer values are omitted/);
    assert.doesNotMatch(result.evidence[0].excerpt, /100\.25|101\.5|1250000|transfers/);
  }
});

test("skips monitor queries for invalid or non-Base asset identity", async () => {
  let calls = 0;
  const db = { prepare: () => { calls++; throw new Error("must not query"); } };
  const result = await collectAgentMonitoringEvidence({ db, asset: { ...ASSET, chainId: 1 }, now: NOW });
  assert.equal(result.status, "skipped_invalid_asset");
  assert.equal(calls, 0);
});


test("matches optional portfolio context only by exact verified Base contract and symbol", async () => {
  const portfolio = { positions: [
    { symbol: "EXMC", name: "User supplied name", contractAddress: ADDRESS, chainId: 8453 },
    { symbol: "EXMC", name: "Ticker spoof", contractAddress: OTHER, chainId: 8453 },
    { symbol: "WRONG", name: "Wrong symbol", contractAddress: ADDRESS, chainId: 8453 },
    { symbol: "EXMC", name: "Wrong chain", contractAddress: ADDRESS, chainId: 1 },
    { symbol: "EXMC", name: "Ticker only" },
  ] };
  const result = await collectAgentReadOnlyEvidence({
    asset: ASSET,
    portfolio,
    fetchImpl: async url => String(url).includes("tokenized-stocks")
      ? registryResponse()
      : dexResponse([]),
  });
  assert.deepEqual(result.verifiedPortfolio, [{
    symbol: "EXMC",
    name: "Example Corp",
    contractAddress: ADDRESS,
    chainId: 8453,
  }]);
});


test("reads the global Base Transfer monitor checkpoint with a read-only exact-address query", async () => {
  const queries = [];
  const row = {
    address: ADDRESS,
    symbol: "EXMC",
    last_scanned_block: 67905254,
    last_checked_at: new Date(NOW - 5 * 60 * 1000).toISOString(),
    status: "success",
    error: null,
    pending_from_block: null,
    pending_to_block: null,
  };
  const db = {
    prepare(sql) {
      queries.push(sql);
      return { bind(address) {
        assert.equal(address, ADDRESS);
        return { first: async () => row };
      }};
    },
  };
  const result = await collectAgentTransferMonitoringEvidence({ db, asset: ASSET, now: NOW });
  assert.equal(result.status, "success");
  assert.equal(result.evidence[0].id, "TMON3");
  assert.match(result.evidence[0].excerpt, /status: success/);
  assert.match(result.evidence[0].excerpt, /completed block cursor: 67905254/);
  assert.match(result.evidence[0].excerpt, /not evidence of a specific holder transfer/);
  assert.equal(queries.length, 1);
  assert.match(queries[0], /^SELECT /);
  assert.match(queries[0], /WHERE address=\? LIMIT 1$/);
});

test("labels stale and pending Base Transfer monitor checkpoints without inventing a completed scan", async () => {
  const db = {
    prepare(sql) {
      assert.match(sql, /^SELECT /);
      return { bind: () => ({ first: async () => ({
        address: ADDRESS, symbol: "EXMC", last_scanned_block: "67900000",
        last_checked_at: new Date(NOW - 30 * 60 * 1000).toISOString(),
        status: "catching_up", pending_from_block: "67900001", pending_to_block: "67901000",
      }) }) };
    },
  };
  const result = await collectAgentTransferMonitoringEvidence({ db, asset: ASSET, now: NOW });
  assert.equal(result.status, "stale");
  assert.match(result.evidence[0].excerpt, /status: stale/);
  assert.match(result.evidence[0].excerpt, /Pending range: blocks 67900001–67901000/);
  assert.match(result.evidence[0].excerpt, /checkpoint is stale/);
});

test("skips Base Transfer monitor reads for invalid chain and handles missing rows", async () => {
  let calls = 0;
  const db = { prepare: () => { calls++; return { bind: () => ({ first: async () => null }) }; } };
  const invalid = await collectAgentTransferMonitoringEvidence({ db, asset: { ...ASSET, chainId: 1 }, now: NOW });
  assert.equal(invalid.status, "skipped_invalid_asset");
  assert.equal(calls, 0);
  const missing = await collectAgentTransferMonitoringEvidence({ db, asset: ASSET, now: NOW });
  assert.equal(missing.status, "not_found");
  assert.deepEqual(missing.evidence, []);
  assert.equal(calls, 1);
});


test("collects direct Base ERC-20 total supply using exact integer arithmetic alongside B20 policy evidence", async () => {
  const tokenCalls = new (await import("ethers")).Interface([
    "function isPaused(uint8 feature) view returns (bool)",
    "function policyId(bytes32 policyScope) view returns (uint64)"
  ]);
  const registryCalls = new (await import("ethers")).Interface(["function policyExists(uint64 policyId) view returns (bool)"]);
  const totalSupply = 12345678901234567890123456789n;
  const calls = [];
  const provider = { call: async ({ to, data }) => {
    calls.push({ to, data });
    if (data === "0x18160ddd") return "0x" + totalSupply.toString(16).padStart(64, "0");
    if (data === "0x313ce567") return "0x" + (18n).toString(16).padStart(64, "0");
    if (to.toLowerCase() === ADDRESS) {
      const parsed = tokenCalls.parseTransaction({ data });
      if (parsed.name === "isPaused") return tokenCalls.encodeFunctionResult("isPaused", [false]);
      return tokenCalls.encodeFunctionResult("policyId", [0n]);
    }
    const parsed = registryCalls.parseTransaction({ data });
    return registryCalls.encodeFunctionResult("policyExists", [true]);
  }};
  const result = await collectAgentB20PolicyEvidence({ asset: ASSET, provider, now: NOW });
  assert.equal(result.status, "success");
  const direct = result.evidence.find(item => item.id === "TSTATE1");
  assert.ok(direct);
  assert.match(direct.excerpt, /12345678901\.234567890123456789 tokens/);
  assert.match(direct.excerpt, /Raw totalSupply integer: 12345678901234567890123456789/);
  assert.match(direct.excerpt, /not issuer NAV, circulating supply, holder concentration/);
  assert.ok(result.evidence.some(item => item.id === "TB20P1"));
  assert.equal(calls.filter(call => call.data === "0x18160ddd").length, 1);
  assert.equal(calls.filter(call => call.data === "0x313ce567").length, 1);
});


test("omits malformed direct ERC-20 supply reads without suppressing valid B20 policy evidence", async () => {
  const { Interface } = await import("ethers");
  const tokenCalls = new Interface([
    "function isPaused(uint8 feature) view returns (bool)",
    "function policyId(bytes32 policyScope) view returns (uint64)"
  ]);
  const registryCalls = new Interface(["function policyExists(uint64 policyId) view returns (bool)"]);
  const provider = { call: async ({ to, data }) => {
    if (data === "0x18160ddd") return "0x1234";
    if (data === "0x313ce567") return "0x" + (18n).toString(16).padStart(64, "0");
    if (to.toLowerCase() === ADDRESS) {
      const parsed = tokenCalls.parseTransaction({ data });
      if (parsed.name === "isPaused") return tokenCalls.encodeFunctionResult("isPaused", [false]);
      return tokenCalls.encodeFunctionResult("policyId", [0n]);
    }
    const parsed = registryCalls.parseTransaction({ data });
    return registryCalls.encodeFunctionResult("policyExists", [true]);
  }};
  const result = await collectAgentB20PolicyEvidence({ asset: ASSET, provider, now: NOW });
  assert.equal(result.status, "success");
  assert.equal(result.evidence.some(item => item.id === "TSTATE1"), false);
  assert.equal(result.evidence.some(item => item.id === "TB20P1"), true);
});


test("preserves standard ERC-20 supply evidence when the optional B20 policy interface is unavailable", async () => {
  const totalSupply = 98765432101234567890n;
  const provider = { call: async ({ data }) => {
    if (data === "0x18160ddd") return "0x" + totalSupply.toString(16).padStart(64, "0");
    if (data === "0x313ce567") return "0x" + (6n).toString(16).padStart(64, "0");
    throw new Error("B20 policy interface is not supported by this token");
  }};
  const result = await collectAgentB20PolicyEvidence({ asset: ASSET, provider, now: NOW });
  assert.notEqual(result.status, "success");
  assert.equal(result.evidence.length, 1);
  assert.equal(result.evidence[0].id, "TSTATE1");
  assert.match(result.evidence[0].excerpt, /98765432101234\.56789 tokens/);
  assert.match(result.evidence[0].excerpt, /not issuer NAV, circulating supply, holder concentration/);
});


test("does not treat missing or malformed scheduled pause metadata as an unpaused token", async () => {
  for (const pausedFeatures of [null, undefined, "", "null", "not-json", '{"transfers":false}', '[null]']) {
    const row = {
      address: ADDRESS,
      symbol: "EXMC",
      total_supply: "1250000",
      paused_features: pausedFeatures,
      last_checked_at: new Date(NOW - 5 * 60 * 1000).toISOString(),
      status: "success",
    };
    const db = { prepare: () => ({ bind: () => ({ first: async () => row }) }) };
    const result = await collectAgentMonitoringEvidence({ db, asset: ASSET, now: NOW });
    assert.equal(result.status, "fresh");
    assert.match(result.evidence[0].excerpt, /Paused features: unknown/);
    assert.doesNotMatch(result.evidence[0].excerpt, /Paused features: none reported/);
  }
});

test("reports no paused features only when the source explicitly supplies an empty list", async () => {
  const row = {
    address: ADDRESS,
    symbol: "EXMC",
    paused_features: "[]",
    last_checked_at: new Date(NOW - 5 * 60 * 1000).toISOString(),
    status: "success",
  };
  const db = { prepare: () => ({ bind: () => ({ first: async () => row }) }) };
  const result = await collectAgentMonitoringEvidence({ db, asset: ASSET, now: NOW });
  assert.match(result.evidence[0].excerpt, /Paused features: none reported/);
});
