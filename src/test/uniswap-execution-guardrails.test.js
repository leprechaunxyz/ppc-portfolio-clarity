import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  normalizeUniswapIndicativeQuote,
  fetchUniswapIndicativeQuote
} from "../lib/uniswap-quote.js";
import {
  listExecutionAdapters,
  bindFirmQuoteToExecutionAdapter
} from "../lib/trade-execution-adapters.js";

const sellToken = "0x0000000000000000000000000000000000000001";
const buyToken = "0x0000000000000000000000000000000000000002";
const taker = "0x0000000000000000000000000000000000000003";
const request = { chainId:8453, sellToken, buyToken, sellAmount:"1000000", taker };
const payload = {
  routing:"CLASSIC",
  requestId:"classic-guardrail-test",
  isTokenApprovalApplicable:true,
  quote:{
    chainId:8453,
    input:{ token:sellToken, amount:"1000000" },
    output:{ token:buyToken, amount:"200000000000000000", minimumAmount:"198000000000000000" },
    route:[{ protocol:"V3" }]
  }
};

test("Uniswap quote normalization rejects malformed uint256 values and zero amounts", () => {
  for (const amount of ["0", "-1", "1.2", "1e6", "not-a-number", "1" + "0".repeat(78)]) {
    const invalid = { ...payload, quote:{ ...payload.quote, input:{ ...payload.quote.input, amount } } };
    assert.throws(() => normalizeUniswapIndicativeQuote(invalid, request), /valid input, output and minimum-output amounts/);
  }
});

test("Uniswap quote normalization rejects missing minimum output and mismatched requested amount", () => {
  const missingMinimum = { ...payload, quote:{ ...payload.quote, output:{ ...payload.quote.output, minimumAmount:undefined } } };
  const mismatchedAmount = { ...payload, quote:{ ...payload.quote, input:{ ...payload.quote.input, amount:"999999" } } };
  assert.throws(() => normalizeUniswapIndicativeQuote(missingMinimum, request), /valid input, output and minimum-output amounts/);
  assert.throws(() => normalizeUniswapIndicativeQuote(mismatchedAmount, request), /changed the requested sell amount/);
});

test("Uniswap quote normalization rejects malformed response envelopes and non-Base chain IDs", () => {
  assert.throws(() => normalizeUniswapIndicativeQuote(null, request), /invalid quote response/);
  assert.throws(() => normalizeUniswapIndicativeQuote({ ...payload, quote:null }, request), /invalid quote response/);
  assert.throws(() => normalizeUniswapIndicativeQuote({ ...payload, quote:{ ...payload.quote, chainId:1 } }, request), /other than Base/);
});

test("Uniswap quote normalization never upgrades indicative or failed-simulation responses to executable", () => {
  const failed = normalizeUniswapIndicativeQuote({
    ...payload,
    txFailureReasons:[{ type:"SIMULATION_ERROR", detail:"provider simulation failed" }]
  }, request);
  assert.equal(failed.quoteType, "indicative");
  assert.equal(failed.indicativeOnly, true);
  assert.equal(failed.executionSupported, false);
  assert.equal(failed.notExecutable, true);
  assert.equal(failed.simulationIncomplete, true);
  assert.equal(failed.transaction, undefined);
});

test("Uniswap API key absence fails before making a provider request", async () => {
  let called = false;
  await assert.rejects(
    () => fetchUniswapIndicativeQuote({ request, apiKey:"", fetchImpl:async()=>{ called=true; } }),
    /API key is not configured/
  );
  assert.equal(called, false);
});

test("Uniswap provider HTTP errors are surfaced without exposing request credentials", async () => {
  await assert.rejects(
    () => fetchUniswapIndicativeQuote({
      request,
      apiKey:"private-test-key",
      fetchImpl:async(_url, options) => {
        assert.equal(options.headers["x-api-key"], "private-test-key");
        return { ok:false, status:429, json:async()=>({ detail:"rate limited" }) };
      }
    }),
    /Uniswap quote request failed \(429\): rate limited/
  );
});

test("Uniswap Classic stays out of the execution adapter registry until lifecycle validation exists", () => {
  const adapters = listExecutionAdapters({ ZERO_EX_API_KEY:"configured", UNISWAP_API_KEY:"configured" });
  assert.deepEqual(adapters.map(item=>item.id), ["0x"]);
  assert.throws(() => bindFirmQuoteToExecutionAdapter({
    providerId:"uniswap",
    quote:{ quoteType:"firm", chainId:8453, sellToken, buyToken, sellAmount:"1000000", allowanceTarget:sellToken, transaction:{to:sellToken,data:"0x1234",value:"0"} },
    request,
    env:{ ZERO_EX_API_KEY:"configured", UNISWAP_API_KEY:"configured" }
  }), /No configured, verified execution adapter/);
});

test("trade quote API explicitly rejects Uniswap firm-quote requests", () => {
  const source = readFileSync(new URL("../api/trade-quote.js", import.meta.url), "utf8");
  assert.match(source, /mode === "firm" && String\(body\.providerId \|\| ""\) !== "0x"/);
  assert.match(source, /selected quote source does not have a verified execution adapter/);
});
